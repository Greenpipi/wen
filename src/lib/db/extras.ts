import { decryptJson, decryptText, encryptJson, encryptText, uuid } from '@/lib/crypto';
import {
  db,
  type LocalBoardVersion,
  type LocalCharacterAlias,
  type LocalInspirationUsage,
  type LocalProjectLink,
  type LocalWritingPlanItem,
} from '@/lib/db';
import type { BoardScene } from '@/lib/db/library';

function nowIso(): string {
  return new Date().toISOString();
}

// ---------------------------------------------------------------
// 灵感使用记录
// ---------------------------------------------------------------
export async function recordInspirationUsage(
  key: CryptoKey,
  input: {
    inspirationId: string;
    userId: string;
    projectId: string | null;
    documentId: string | null;
    note?: string;
  },
): Promise<void> {
  const id = uuid();
  const row: LocalInspirationUsage = {
    id,
    inspiration_id: input.inspirationId,
    user_id: input.userId,
    project_id: input.projectId,
    document_id: input.documentId,
    used_at: nowIso(),
    note_ct: input.note ? await encryptText(key, input.note, `inspiration_usages:${id}`) : null,
    dirty: 1,
  };
  await db.inspirationUsages.put(row);
}

export async function listInspirationUsages(inspirationId: string): Promise<LocalInspirationUsage[]> {
  const rows = await db.inspirationUsages.where('inspiration_id').equals(inspirationId).toArray();
  return rows.sort((a, b) => b.used_at.localeCompare(a.used_at));
}

// ---------------------------------------------------------------
// 人物别名
// ---------------------------------------------------------------
export interface DecryptedAlias {
  id: string;
  characterId: string;
  alias: string;
}

export async function listCharacterAliases(key: CryptoKey, characterId: string): Promise<DecryptedAlias[]> {
  const rows = (await db.characterAliases.where('character_id').equals(characterId).toArray()).filter((row) => !row.deleted_at);
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      characterId: row.character_id,
      alias: await decryptText(key, row.alias_ct, `character_aliases:${row.id}`),
    })),
  );
}

export async function listProjectAliases(key: CryptoKey, projectId: string): Promise<DecryptedAlias[]> {
  const rows = (await db.characterAliases.where('project_id').equals(projectId).toArray()).filter((row) => !row.deleted_at);
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      characterId: row.character_id,
      alias: await decryptText(key, row.alias_ct, `character_aliases:${row.id}`),
    })),
  );
}

export async function createCharacterAlias(
  key: CryptoKey,
  input: { projectId: string; ownerId: string; characterId: string; alias: string },
): Promise<DecryptedAlias> {
  const id = uuid();
  const now = nowIso();
  const row: LocalCharacterAlias = {
    id,
    project_id: input.projectId,
    owner_id: input.ownerId,
    character_id: input.characterId,
    alias_ct: await encryptText(key, input.alias, `character_aliases:${id}`),
    kind_ct: null,
    is_primary: 0,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    dirty: 1,
  };
  await db.characterAliases.put(row);
  return { id, characterId: input.characterId, alias: input.alias };
}

export async function deleteCharacterAlias(id: string): Promise<void> {
  const row = await db.characterAliases.get(id);
  if (!row) return;
  await db.characterAliases.put({ ...row, deleted_at: nowIso(), updated_at: nowIso(), dirty: 1 });
}

// ---------------------------------------------------------------
// 出场索引（纯计算，不落库）
// ---------------------------------------------------------------
export interface AppearanceHit {
  documentId: string;
  title: string;
  count: number;
}
export interface AppearanceEntry {
  count: number;
  firstDocumentId: string | null;
  firstTitle: string;
  perDocument: AppearanceHit[];
}

export function buildAppearanceIndex(
  docs: { id: string; title: string; text: string }[],
  characters: { id: string; name: string; aliases: string[] }[],
): Map<string, AppearanceEntry> {
  const index = new Map<string, AppearanceEntry>();
  for (const character of characters) {
    const terms = [character.name, ...character.aliases].filter((term) => term.trim().length > 0);
    if (!terms.length) continue;
    const perDocument: AppearanceHit[] = [];
    let total = 0;
    for (const doc of docs) {
      let count = 0;
      for (const term of terms) {
        let from = 0;
        while (from < doc.text.length) {
          const found = doc.text.indexOf(term, from);
          if (found < 0) break;
          count += 1;
          from = found + term.length;
        }
      }
      if (count > 0) {
        perDocument.push({ documentId: doc.id, title: doc.title, count });
        total += count;
      }
    }
    index.set(character.id, {
      count: total,
      firstDocumentId: perDocument[0]?.documentId ?? null,
      firstTitle: perDocument[0]?.title ?? '',
      perDocument,
    });
  }
  return index;
}

// ---------------------------------------------------------------
// 写作计划项
// ---------------------------------------------------------------
export interface DecryptedPlanItem {
  id: string;
  planId: string;
  documentId: string | null;
  title: string;
  targetWords: number | null;
  dueDate: string | null;
  status: 'planned' | 'writing' | 'done' | 'skipped';
  sortOrder: number;
}

export async function listPlanItems(key: CryptoKey, projectId: string): Promise<DecryptedPlanItem[]> {
  const rows = await db.writingPlanItems.where('project_id').equals(projectId).toArray();
  const list = await Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      planId: row.plan_id,
      documentId: row.document_id,
      title: (await decryptText(key, row.title_ct, `writing_plan_items:${row.id}`)) || '未命名计划项',
      targetWords: row.target_words,
      dueDate: row.due_date,
      status: row.status,
      sortOrder: row.sort_order,
    })),
  );
  return list.sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
}

export async function createPlanItem(
  key: CryptoKey,
  input: {
    planId: string;
    projectId: string;
    ownerId: string;
    title: string;
    documentId?: string | null;
    targetWords?: number | null;
    dueDate?: string | null;
    sortOrder?: number;
  },
): Promise<DecryptedPlanItem> {
  const id = uuid();
  const now = nowIso();
  const row: LocalWritingPlanItem = {
    id,
    plan_id: input.planId,
    project_id: input.projectId,
    owner_id: input.ownerId,
    document_id: input.documentId ?? null,
    title_ct: await encryptText(key, input.title, `writing_plan_items:${id}`),
    target_words: input.targetWords ?? null,
    due_date: input.dueDate ?? null,
    status: 'planned',
    sort_order: input.sortOrder ?? 0,
    created_at: now,
    updated_at: now,
    dirty: 1,
  };
  await db.writingPlanItems.put(row);
  return {
    id,
    planId: row.plan_id,
    documentId: row.document_id,
    title: input.title,
    targetWords: row.target_words,
    dueDate: row.due_date,
    status: 'planned',
    sortOrder: row.sort_order,
  };
}

export async function updatePlanItem(
  id: string,
  patch: { status?: DecryptedPlanItem['status']; targetWords?: number | null; dueDate?: string | null },
): Promise<void> {
  const row = await db.writingPlanItems.get(id);
  if (!row) return;
  await db.writingPlanItems.put({
    ...row,
    status: patch.status ?? row.status,
    target_words: patch.targetWords !== undefined ? patch.targetWords : row.target_words,
    due_date: patch.dueDate !== undefined ? patch.dueDate : row.due_date,
    updated_at: nowIso(),
    dirty: 1,
  });
}

export async function deletePlanItem(id: string): Promise<void> {
  await db.writingPlanItems.delete(id);
}

// ---------------------------------------------------------------
// 番外关联
// ---------------------------------------------------------------
export interface DecryptedProjectLink {
  id: string;
  projectId: string;
  targetProjectId: string;
  linkType: 'story_time' | 'document';
  targetDocumentId: string | null;
  storyTime: string;
  note: string;
}

export async function listProjectLinks(key: CryptoKey, projectId: string): Promise<DecryptedProjectLink[]> {
  const rows = await db.projectLinks.where('project_id').equals(projectId).toArray();
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      projectId: row.project_id,
      targetProjectId: row.target_project_id,
      linkType: row.link_type,
      targetDocumentId: row.target_document_id,
      storyTime: await decryptText(key, row.story_time_ct, `project_links:${row.id}:time`),
      note: await decryptText(key, row.note_ct, `project_links:${row.id}:note`),
    })),
  );
}

export async function createProjectLink(
  key: CryptoKey,
  input: {
    projectId: string;
    targetProjectId: string;
    ownerId: string;
    linkType: 'story_time' | 'document';
    targetDocumentId?: string | null;
    storyTime?: string;
    note?: string;
  },
): Promise<DecryptedProjectLink> {
  const id = uuid();
  const now = nowIso();
  const row: LocalProjectLink = {
    id,
    project_id: input.projectId,
    target_project_id: input.targetProjectId,
    owner_id: input.ownerId,
    link_type: input.linkType,
    target_document_id: input.targetDocumentId ?? null,
    story_time_ct: input.storyTime ? await encryptText(key, input.storyTime, `project_links:${id}:time`) : null,
    note_ct: input.note ? await encryptText(key, input.note, `project_links:${id}:note`) : null,
    created_at: now,
    updated_at: now,
    dirty: 1,
  };
  await db.projectLinks.put(row);
  return {
    id,
    projectId: row.project_id,
    targetProjectId: row.target_project_id,
    linkType: row.link_type,
    targetDocumentId: row.target_document_id,
    storyTime: input.storyTime ?? '',
    note: input.note ?? '',
  };
}

export async function deleteProjectLink(id: string): Promise<void> {
  await db.projectLinks.delete(id);
}

// ---------------------------------------------------------------
// 画板版本快照
// ---------------------------------------------------------------
export async function snapshotBoard(
  key: CryptoKey,
  board: { id: string; projectId: string; ownerId: string; scene: BoardScene },
  label?: string,
): Promise<boolean> {
  const rows = await db.boardVersions.where('board_id').equals(board.id).toArray();
  if (rows.length) {
    const latest = rows.sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const prev = await decryptJson<BoardScene>(key, latest.scene_ct, `board_versions:${latest.id}`);
    if (prev && JSON.stringify(prev.elements) === JSON.stringify(board.scene.elements)) return false;
  }
  const id = uuid();
  const row: LocalBoardVersion = {
    id,
    board_id: board.id,
    project_id: board.projectId,
    owner_id: board.ownerId,
    label_ct: label ? await encryptText(key, label, `board_versions:${id}:label`) : null,
    scene_ct: await encryptJson(key, board.scene, `board_versions:${id}`),
    created_at: nowIso(),
    dirty: 1,
  };
  await db.boardVersions.put(row);
  const all = [...rows, row].sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (all.length > 20) await db.boardVersions.bulkDelete(all.slice(20).map((item) => item.id));
  return true;
}

export async function listBoardVersions(boardId: string): Promise<{ id: string; createdAt: string }[]> {
  const rows = await db.boardVersions.where('board_id').equals(boardId).toArray();
  return rows
    .map((row) => ({ id: row.id, createdAt: row.created_at }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getBoardVersionScene(key: CryptoKey, id: string): Promise<BoardScene | null> {
  const row = await db.boardVersions.get(id);
  if (!row) return null;
  return decryptJson<BoardScene>(key, row.scene_ct, `board_versions:${id}`);
}

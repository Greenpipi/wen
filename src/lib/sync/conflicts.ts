import {
  db,
  type LocalBoard,
  type LocalCharacter,
  type LocalDocument,
  type LocalForeshadow,
  type LocalLocation,
  type LocalRelationship,
  type RelationshipCategory,
} from '@/lib/db';
import { decryptJson, decryptText, encryptJson, encryptText, uuid } from '@/lib/crypto';
import { getSupabase } from '@/lib/supabase/client';
import { countWords } from '@/lib/text/wordCount';
import type { CharacterProfile, LocationProfile, RelationshipMetrics, BoardScene } from '@/lib/db/library';
import type { DocMeta } from '@/lib/db/repo';

function docAad(id: string, version: number): string {
  return `documents:${id}:${version}`;
}

function titleAad(id: string): string {
  return `documents:${id}:title`;
}

function stamp(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export interface ConflictResult {
  count: number;
  titles: string[];
}

/**
 * 多端同时改同一篇时，不直接覆盖云端：
 * 把云端的那一版复制成本地副本，主文档仍保留本机修改。
 * 需要项目密钥才能重加密副本，因此只在持有密钥的工作区调用。
 */
export async function preserveRemoteConflicts(
  key: CryptoKey,
  ownerId: string,
  projectId: string,
): Promise<ConflictResult> {
  const supabase = getSupabase();
  if (!supabase) return { count: 0, titles: [] };

  const locals = (await db.documents.where('project_id').equals(projectId).toArray()).filter(
    (row) => row.dirty === 1 && !row.deleted_at && row.base_updated_at,
  );
  if (!locals.length) return { count: 0, titles: [] };

  const { data, error } = await supabase
    .from('documents')
    .select('*')
    .in('id', locals.map((row) => row.id));
  if (error || !data?.length) return { count: 0, titles: [] };

  const remoteById = new Map(data.map((row) => [row.id as string, row as LocalDocument]));
  const siblings = await db.documents.where('project_id').equals(projectId).toArray();
  let nextSort = siblings.reduce((max, row) => Math.max(max, row.sort_order), 0) + 1;

  const titles: string[] = [];
  for (const local of locals) {
    const remote = remoteById.get(local.id);
    if (!remote || remote.deleted_at) continue;
    if (!local.base_updated_at || remote.updated_at <= local.base_updated_at) continue;

    const remoteAad = docAad(remote.id, remote.version);
    const remoteTitle =
      (await decryptText(key, remote.title_ct, titleAad(remote.id))) || '未命名';
    const remoteContent = (await decryptJson<string>(key, remote.content_ct, remoteAad)) ?? '';
    const remoteMeta = (await decryptJson<DocMeta>(key, remote.meta_ct, remoteAad)) ?? {};
    const now = new Date().toISOString();
    const copyId = uuid();

    const copy: LocalDocument = {
      id: copyId,
      project_id: local.project_id,
      owner_id: ownerId,
      parent_id: remote.parent_id,
      type: remote.type,
      title_ct: await encryptText(
        key,
        `${remoteTitle}（冲突副本 ${stamp(remote.updated_at)}）`,
        titleAad(copyId),
      ),
      content_ct: await encryptJson(key, remoteContent, docAad(copyId, 1)),
      synopsis_ct: null,
      notes_ct: null,
      meta_ct: await encryptJson(key, remoteMeta, docAad(copyId, 1)),
      word_count: countWords(remoteContent),
      sort_order: nextSort++,
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      dirty: 1,
    };
    await db.documents.put(copy);
    titles.push(remoteTitle);
  }

  return { count: titles.length, titles };
}

interface RemoteRow {
  id: string;
  updated_at: string;
  deleted_at?: string | null;
  [key: string]: unknown;
}

interface LocalSyncRow {
  id: string;
  updated_at: string;
  dirty: 0 | 1;
  deleted_at?: string | null;
  base_updated_at?: string | null;
}

function conflictLabel(text: string, iso: string): string {
  return `${text || '未命名'}（冲突副本 ${stamp(iso)}）`;
}

/**
 * 资料库表的冲突保护：本地有未推送修改、云端又被另一台设备改得更晚时，
 * 不静默覆盖，而是把云端那一版解密后复制成新的本地记录（带「冲突副本」后缀）。
 * 需要项目密钥，因此只在持有密钥的工作区调用。
 */
export async function preserveLibraryConflicts(
  key: CryptoKey,
  ownerId: string,
  projectId: string,
): Promise<ConflictResult> {
  const supabase = getSupabase();
  if (!supabase) return { count: 0, titles: [] };

  const titles: string[] = [];

  /** 按表拉取远端并返回「本地脏 + 远端更新」的配对。 */
  async function pairs<T extends LocalSyncRow>(
    table: string,
    locals: T[],
  ): Promise<{ local: T; remote: RemoteRow }[]> {
    const dirty = locals.filter((row) => row.dirty === 1 && !row.deleted_at && row.base_updated_at);
    if (!dirty.length) return [];
    const { data, error } = await supabase!
      .from(table)
      .select('*')
      .in('id', dirty.map((row) => row.id));
    if (error || !data?.length) return [];
    const remoteById = new Map((data as RemoteRow[]).map((row) => [row.id, row]));
    const result: { local: T; remote: RemoteRow }[] = [];
    for (const local of dirty) {
      const remote = remoteById.get(local.id);
      if (!remote || remote.deleted_at) continue;
      if (!local.base_updated_at || remote.updated_at <= local.base_updated_at) continue;
      result.push({ local, remote });
    }
    return result;
  }

  const now = () => new Date().toISOString();

  // ---- 人物 ----
  {
    const locals = await db.characters.where('project_id').equals(projectId).toArray();
    const matches = await pairs('characters', locals as unknown as LocalSyncRow[]);
    if (matches.length) {
      let nextSort = locals.reduce((max, row) => Math.max(max, row.sort_order), 0) + 1;
      for (const { local, remote } of matches) {
        const name = await decryptText(key, remote.name_ct as string, `characters:${remote.id}:name`);
        const profile =
          (await decryptJson<CharacterProfile>(key, remote.profile_ct as string | null, `characters:${remote.id}:profile`)) ?? {};
        const id = uuid();
        const at = now();
        const row: LocalCharacter = {
          id,
          project_id: projectId,
          owner_id: ownerId,
          name_ct: await encryptText(key, conflictLabel(name, remote.updated_at), `characters:${id}:name`),
          profile_ct: await encryptJson(key, profile, `characters:${id}:profile`),
          sort_order: nextSort++,
          created_at: at,
          updated_at: at,
          deleted_at: null,
          dirty: 1,
        };
        await db.characters.put(row);
        await db.characters.put({ ...(local as unknown as LocalCharacter), base_updated_at: remote.updated_at });
        titles.push(name || '未命名角色');
      }
    }
  }

  // ---- 地点 ----
  {
    const locals = await db.locations.where('project_id').equals(projectId).toArray();
    const matches = await pairs('locations', locals as unknown as LocalSyncRow[]);
    if (matches.length) {
      let nextSort = locals.reduce((max, row) => Math.max(max, row.sort_order), 0) + 1;
      for (const { local, remote } of matches) {
        const name = await decryptText(key, remote.name_ct as string, `locations:${remote.id}:name`);
        const profile =
          (await decryptJson<LocationProfile>(key, remote.profile_ct as string | null, `locations:${remote.id}:profile`)) ?? {};
        const id = uuid();
        const at = now();
        const row: LocalLocation = {
          id,
          project_id: projectId,
          owner_id: ownerId,
          name_ct: await encryptText(key, conflictLabel(name, remote.updated_at), `locations:${id}:name`),
          profile_ct: await encryptJson(key, profile, `locations:${id}:profile`),
          sort_order: nextSort++,
          created_at: at,
          updated_at: at,
          deleted_at: null,
          dirty: 1,
        };
        await db.locations.put(row);
        await db.locations.put({ ...(local as unknown as LocalLocation), base_updated_at: remote.updated_at });
        titles.push(name || '未命名地点');
      }
    }
  }

  // ---- 伏笔 ----
  {
    const locals = await db.foreshadows.where('project_id').equals(projectId).toArray();
    const matches = await pairs('foreshadows', locals as unknown as LocalSyncRow[]);
    for (const { local, remote } of matches) {
      const title = await decryptText(key, remote.title_ct as string, `foreshadows:${remote.id}:title`);
      const description = await decryptText(key, remote.description_ct as string | null, `foreshadows:${remote.id}:description`);
      const notes = await decryptText(key, remote.notes_ct as string | null, `foreshadows:${remote.id}:notes`);
      const id = uuid();
      const at = now();
      const row: LocalForeshadow = {
        id,
        project_id: projectId,
        owner_id: ownerId,
        title_ct: await encryptText(key, conflictLabel(title, remote.updated_at), `foreshadows:${id}:title`),
        description_ct: await encryptText(key, description, `foreshadows:${id}:description`),
        status: (remote.status as LocalForeshadow['status']) ?? 'planted',
        importance: (remote.importance as LocalForeshadow['importance']) ?? 'medium',
        planned_payoff_document_id: (remote.planned_payoff_document_id as string | null) ?? null,
        planted_document_id: (remote.planted_document_id as string | null) ?? null,
        notes_ct: notes ? await encryptText(key, notes, `foreshadows:${id}:notes`) : null,
        created_at: at,
        updated_at: at,
        deleted_at: null,
        dirty: 1,
      };
      await db.foreshadows.put(row);
      await db.foreshadows.put({ ...(local as unknown as LocalForeshadow), base_updated_at: remote.updated_at });
      titles.push(title || '未命名伏笔');
    }
  }

  // ---- 画板 ----
  {
    const locals = await db.boards.where('project_id').equals(projectId).toArray();
    const matches = await pairs('boards', locals as unknown as LocalSyncRow[]);
    if (matches.length) {
      let nextSort = locals.reduce((max, row) => Math.max(max, row.sort_order), 0) + 1;
      for (const { local, remote } of matches) {
        const title = await decryptText(key, remote.title_ct as string, `boards:${remote.id}:title`);
        const version = (remote.version as number) ?? 1;
        const scene =
          (await decryptJson<BoardScene>(key, remote.scene_ct as string, `boards:${remote.id}:scene:${version}`)) ?? {
            elements: [],
            appState: {},
          };
        const id = uuid();
        const at = now();
        const row: LocalBoard = {
          id,
          project_id: projectId,
          owner_id: ownerId,
          title_ct: await encryptText(key, conflictLabel(title, remote.updated_at), `boards:${id}:title`),
          kind: (remote.kind as LocalBoard['kind']) ?? 'freeform',
          scene_ct: await encryptJson(key, scene, `boards:${id}:scene:1`),
          version: 1,
          sort_order: nextSort++,
          created_at: at,
          updated_at: at,
          deleted_at: null,
          dirty: 1,
        };
        await db.boards.put(row);
        await db.boards.put({ ...(local as unknown as LocalBoard), base_updated_at: remote.updated_at });
        titles.push(title || '未命名画板');
      }
    }
  }

  // ---- 人物关系 ----
  {
    const locals = await db.relationships.where('project_id').equals(projectId).toArray();
    const matches = await pairs('relationships', locals as unknown as LocalSyncRow[]);
    if (matches.length) {
      const { data: relTypes } = await supabase
        .from('relationship_types')
        .select('id, category_ct')
        .eq('owner_id', ownerId);
      const categoryByType = new Map<string, string>(
        (relTypes ?? []).map((row) => [row.id as string, row.category_ct as string]),
      );
      for (const { local, remote } of matches) {
        const label = await decryptText(key, remote.label_ct as string, `relationships:${remote.id}:label`);
        const notes = await decryptText(key, remote.notes_ct as string | null, `relationships:${remote.id}:notes`);
        const metrics =
          (await decryptJson<RelationshipMetrics>(key, remote.metrics_ct as string | null, `relationships:${remote.id}:metrics`)) ?? {};
        const category =
          (remote.category_ct as string) ??
          categoryByType.get(remote.type_id as string) ??
          'other';
        const id = uuid();
        const at = now();
        const row: LocalRelationship = {
          id,
          project_id: projectId,
          owner_id: ownerId,
          from_character_id: remote.from_character_id as string,
          to_character_id: remote.to_character_id as string,
          label_ct: await encryptText(key, conflictLabel(label, remote.updated_at), `relationships:${id}:label`),
          category_ct: category as RelationshipCategory,
          notes_ct: notes ? await encryptText(key, notes, `relationships:${id}:notes`) : null,
          metrics_ct: await encryptJson(key, metrics, `relationships:${id}:metrics`),
          is_directed: remote.is_directed === false ? 0 : 1,
          created_at: at,
          updated_at: at,
          deleted_at: null,
          dirty: 1,
        };
        await db.relationships.put(row);
        await db.relationships.put({ ...(local as unknown as LocalRelationship), base_updated_at: remote.updated_at });
        titles.push(label || '未命名关系');
      }
    }
  }

  return { count: titles.length, titles };
}

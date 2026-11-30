import {
  decryptJson,
  decryptText,
  encryptJson,
  encryptText,
  projectKey,
  uuid,
  type KeyMaterial,
} from '@/lib/crypto';
import { countWords } from '@/lib/text/wordCount';
import { db, type DocType, type LocalDocument, type LocalProject } from '@/lib/db';

export interface DecryptedProject {
  id: string;
  kind: LocalProject['kind'];
  parentProjectId: string | null;
  title: string;
  subtitle: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocMeta {
  status?: string;
  /** 单个标签，值对应项目元数据配置里的 labels */
  label?: string;
  /** 自定义元数据字段，键对应项目配置里的 customFields[].id */
  custom?: Record<string, string | number | boolean>;
  pov?: string;
  location?: string;
  characters?: string;
  storyTime?: string;
  tags?: string[];
  synopsis?: string;
  notes?: string;
  povCharacterId?: string;
  locationId?: string;
  characterIds?: string[];
  sceneGoal?: string;
  sceneConflict?: string;
  sceneOutcome?: string;
}

export interface DecryptedDocument {
  id: string;
  projectId: string;
  parentId: string | null;
  type: DocType;
  title: string;
  wordCount: number;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  content: string;
  meta: DocMeta;
}

function projectAad(id: string): string {
  return `projects:${id}`;
}

function docAad(id: string, version: number): string {
  return `documents:${id}:${version}`;
}

/** 标题不随正文版本变化，单独使用稳定 AAD，避免正文保存后标题无法解密 */
function titleAad(id: string): string {
  return `documents:${id}:title`;
}

async function decryptProject(key: CryptoKey, row: LocalProject): Promise<DecryptedProject> {
  const aad = projectAad(row.id);
  return {
    id: row.id,
    kind: row.kind,
    parentProjectId: row.parent_project_id,
    title: (await decryptText(key, row.title_ct, aad)) || '未命名作品',
    subtitle: await decryptText(key, row.subtitle_ct, aad),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listProjects(mk: Uint8Array, ownerId: string): Promise<DecryptedProject[]> {
  const rows = await db.projects.where('owner_id').equals(ownerId).toArray();
  const alive = rows.filter((row) => !row.deleted_at);
  const projects = await Promise.all(
    alive.map(async (row) => {
      try {
        return await decryptProject(await projectKey(mk, row.id), row);
      } catch {
        // 单个作品密钥异常时不影响其它作品显示
        return {
          id: row.id,
          kind: row.kind,
          parentProjectId: row.parent_project_id,
          title: '未命名作品',
          subtitle: '',
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        } satisfies DecryptedProject;
      }
    }),
  );
  return projects.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function renameProject(mk: Uint8Array, id: string, title: string): Promise<void> {
  const row = await db.projects.get(id);
  if (!row) throw new Error('作品不存在');
  const key = await projectKey(mk, id);
  await db.projects.put({
    ...row,
    title_ct: await encryptText(key, title, projectAad(id)),
    updated_at: new Date().toISOString(),
    dirty: 1,
  });
}

export async function createProject(
  mk: Uint8Array,
  ownerId: string,
  title: string,
  options?: { kind?: LocalProject['kind']; parentProjectId?: string | null },
): Promise<DecryptedProject> {
  const now = new Date().toISOString();
  const id = uuid();
  const key = await projectKey(mk, id);
  const row: LocalProject = {
    id,
    owner_id: ownerId,
    kind: options?.kind ?? 'main',
    parent_project_id: options?.parentProjectId ?? null,
    title_ct: await encryptText(key, title, projectAad(id)),
    subtitle_ct: null,
    settings_ct: null,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    dirty: 1,
  };
  await db.projects.put(row);

  const partId = uuid();
  const chapterId = uuid();
  const sceneId = uuid();
  const scenesDoc: LocalDocument[] = [
    {
      id: partId,
      project_id: id,
      owner_id: ownerId,
      parent_id: null,
      type: 'part',
      title_ct: await encryptText(key, '第一卷', titleAad(partId)),
      content_ct: null,
      synopsis_ct: null,
      notes_ct: null,
      meta_ct: null,
      word_count: 0,
      sort_order: 0,
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      dirty: 1,
    },
    {
      id: chapterId,
      project_id: id,
      owner_id: ownerId,
      parent_id: partId,
      type: 'chapter',
      title_ct: await encryptText(key, '第一章', titleAad(chapterId)),
      content_ct: null,
      synopsis_ct: null,
      notes_ct: null,
      meta_ct: null,
      word_count: 0,
      sort_order: 0,
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      dirty: 1,
    },
    {
      id: sceneId,
      project_id: id,
      owner_id: ownerId,
      parent_id: chapterId,
      type: 'scene',
      title_ct: await encryptText(key, '场景一', titleAad(sceneId)),
      content_ct: null,
      synopsis_ct: null,
      notes_ct: null,
      meta_ct: null,
      word_count: 0,
      sort_order: 0,
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      dirty: 1,
    },
  ];
  await db.documents.bulkPut(scenesDoc);

  return decryptProject(key, row);
}

export async function listDocuments(key: CryptoKey, projectId: string): Promise<DecryptedDocument[]> {
  const rows = await db.documents.where('project_id').equals(projectId).toArray();
  const alive = rows.filter((row) => !row.deleted_at);
  const docs = await Promise.all(
    alive.map(async (row) => ({
      id: row.id,
      projectId: row.project_id,
      parentId: row.parent_id,
      type: row.type,
      title: (await decryptText(key, row.title_ct, titleAad(row.id))) || '未命名',
      wordCount: row.word_count,
      sortOrder: row.sort_order,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      content: '',
      meta: {},
    })),
  );
  return docs.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
}

/** 只读取目录结构，不解密任何标题；用于目录按需解密。 */
export async function listDocumentRows(projectId: string): Promise<DecryptedDocument[]> {
  const rows = await db.documents.where('project_id').equals(projectId).toArray();
  const alive = rows.filter((row) => !row.deleted_at);
  return alive
    .map((row) => ({
      id: row.id,
      projectId: row.project_id,
      parentId: row.parent_id,
      type: row.type,
      title: '',
      wordCount: row.word_count,
      sortOrder: row.sort_order,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      content: '',
      meta: {},
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
}

/** 按需解密指定文档的标题，返回 id → 标题。 */
export async function decryptDocumentTitles(key: CryptoKey, ids: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  await Promise.all(
    ids.map(async (id) => {
      const row = await db.documents.get(id);
      if (!row || row.deleted_at) return;
      let title = '未命名';
      try {
        title = (await decryptText(key, row.title_ct, titleAad(row.id))) || '未命名';
      } catch {
        title = '未命名';
      }
      result.set(id, title);
    }),
  );
  return result;
}

export async function loadDocument(key: CryptoKey, id: string): Promise<DecryptedDocument | null> {
  const row = await db.documents.get(id);
  if (!row || row.deleted_at) return null;
  const aad = docAad(row.id, row.version);
  return {
    id: row.id,
    projectId: row.project_id,
    parentId: row.parent_id,
    type: row.type,
    title: (await decryptText(key, row.title_ct, titleAad(row.id))) || '未命名',
    wordCount: row.word_count,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    content: (await decryptJson<string>(key, row.content_ct, aad)) ?? '',
    meta: (await decryptJson<DocMeta>(key, row.meta_ct, aad)) ?? {},
  };
}

export async function saveDocumentContent(
  key: CryptoKey,
  doc: { id: string; content: string; meta: DocMeta },
): Promise<{ version: number; wordCount: number; updatedAt: string }> {
  const row = await db.documents.get(doc.id);
  if (!row) throw new Error('文档不存在');
  const version = row.version + 1;
  const aad = docAad(row.id, version);
  const wordCount = countWords(doc.content);
  const updatedAt = new Date().toISOString();
  await db.documents.put({
    ...row,
    content_ct: await encryptJson(key, doc.content, aad),
    meta_ct: await encryptJson(key, doc.meta, aad),
    word_count: wordCount,
    version,
    updated_at: updatedAt,
    dirty: 1,
  });
  return { version, wordCount, updatedAt };
}

export async function createDocument(
  key: CryptoKey,
  input: { projectId: string; ownerId: string; parentId: string | null; type: DocType; title: string; sortOrder: number },
): Promise<DecryptedDocument> {
  const now = new Date().toISOString();
  const id = uuid();
  const row: LocalDocument = {
    id,
    project_id: input.projectId,
    owner_id: input.ownerId,
    parent_id: input.parentId,
    type: input.type,
    title_ct: await encryptText(key, input.title, titleAad(id)),
    content_ct: null,
    synopsis_ct: null,
    notes_ct: null,
    meta_ct: null,
    word_count: 0,
    sort_order: input.sortOrder,
    version: 1,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    dirty: 1,
  };
  await db.documents.put(row);
  return {
    id,
    projectId: row.project_id,
    parentId: row.parent_id,
    type: row.type,
    title: input.title,
    wordCount: 0,
    sortOrder: row.sort_order,
    createdAt: now,
    updatedAt: now,
    content: '',
    meta: {},
  };
}

export async function renameDocument(key: CryptoKey, id: string, title: string): Promise<string> {
  const row = await db.documents.get(id);
  if (!row) throw new Error('文档不存在');
  const version = row.version + 1;
  const aad = docAad(id, version);
  const updatedAt = new Date().toISOString();
  await db.documents.put({
    ...row,
    title_ct: await encryptText(key, title, titleAad(id)),
    // 标题与正文共用同一份密文版本，正文需按新 AAD 重新加密
    content_ct: row.content_ct ? await reencrypt(key, row.content_ct, docAad(id, row.version), aad) : null,
    meta_ct: row.meta_ct ? await reencrypt(key, row.meta_ct, docAad(id, row.version), aad) : null,
    version,
    updated_at: updatedAt,
    dirty: 1,
  });
  return updatedAt;
}

async function reencrypt(key: CryptoKey, value: string, oldAad: string, newAad: string): Promise<string> {
  const plain = await decryptJson<unknown>(key, value, oldAad);
  return encryptJson(key, plain, newAad);
}

export async function softDeleteDocument(id: string): Promise<void> {
  const row = await db.documents.get(id);
  if (!row) return;
  const now = new Date().toISOString();
  await db.documents.put({ ...row, deleted_at: now, updated_at: now, dirty: 1 });
  const children = await db.documents.where('parent_id').equals(id).toArray();
  for (const child of children) {
    if (!child.deleted_at) await softDeleteDocument(child.id);
  }
}

export async function placeDocument(
  id: string,
  parentId: string | null,
  orderedIds: string[],
): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction('rw', db.documents, async () => {
    await db.documents.update(id, { parent_id: parentId, updated_at: now, dirty: 1 });
    for (let index = 0; index < orderedIds.length; index += 1) {
      await db.documents.update(orderedIds[index], { sort_order: index, updated_at: now, dirty: 1 });
    }
  });
}

export async function softDeleteProject(id: string): Promise<void> {
  const row = await db.projects.get(id);
  if (!row) return;
  const now = new Date().toISOString();
  await db.projects.put({ ...row, deleted_at: now, updated_at: now, dirty: 1 });
  const docs = await db.documents.where('project_id').equals(id).toArray();
  const alive = docs.filter((doc) => !doc.deleted_at);
  if (alive.length) {
    await db.documents.bulkPut(
      alive.map((doc) => ({ ...doc, deleted_at: now, updated_at: now, dirty: 1 })),
    );
  }
}

export async function getProjectRow(projectId: string): Promise<LocalProject | undefined> {
  return db.projects.get(projectId);
}

export function isKeyMaterial(value: unknown): value is KeyMaterial {
  return Boolean(value && typeof value === 'object' && 'wrapped_mk' in value);
}

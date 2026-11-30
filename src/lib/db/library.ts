import {
  decryptJson,
  decryptText,
  encryptJson,
  encryptText,
  uuid,
} from '@/lib/crypto';
import {
  db,
  type AnnotationKind,
  type BoardKind,
  type LocalAnnotation,
  type LocalBoard,
  type LocalCharacter,
  type LocalDocumentVersion,
  type LocalForeshadow,
  type LocalInspiration,
  type LocalLocation,
  type LocalRelationship,
  type LocalWritingLog,
  type LocalWritingPlan,
  type RelationshipCategory,
} from '@/lib/db';

/**
 * 资料库仓储：人物、地点、注释（伏笔/补丁）、画板、灵感、写作计划。
 * 所有语义字段在客户端以 AES-GCM 加密后落库，结构字段保持明文。
 */

function nowIso(): string {
  return new Date().toISOString();
}

// ---------------------------------------------------------------
// 人物
// ---------------------------------------------------------------
export interface CharacterProfile {
  role?: string;
  template?: string;
  custom?: { label: string; value: string }[];
  age?: string;
  identity?: string;
  appearance?: string;
  personality?: string;
  desire?: string;
  fear?: string;
  arc?: string;
  secret?: string;
  speech?: string;
  notes?: string;
  tags?: string[];
}

export interface DecryptedCharacter {
  id: string;
  projectId: string;
  name: string;
  profile: CharacterProfile;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

const charNameAad = (id: string) => `characters:${id}:name`;
const charProfileAad = (id: string) => `characters:${id}:profile`;

async function decryptCharacter(key: CryptoKey, row: LocalCharacter): Promise<DecryptedCharacter> {
  return {
    id: row.id,
    projectId: row.project_id,
    name: (await decryptText(key, row.name_ct, charNameAad(row.id))) || '未命名角色',
    profile: (await decryptJson<CharacterProfile>(key, row.profile_ct, charProfileAad(row.id))) ?? {},
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listCharacters(key: CryptoKey, projectId: string): Promise<DecryptedCharacter[]> {
  const rows = (await db.characters.where('project_id').equals(projectId).toArray()).filter((row) => !row.deleted_at);
  const list = await Promise.all(rows.map((row) => decryptCharacter(key, row)));
  return list.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
}

export async function createCharacter(
  key: CryptoKey,
  input: { projectId: string; ownerId: string; name: string; profile?: CharacterProfile; sortOrder?: number },
): Promise<DecryptedCharacter> {
  const id = uuid();
  const now = nowIso();
  const row: LocalCharacter = {
    id,
    project_id: input.projectId,
    owner_id: input.ownerId,
    name_ct: await encryptText(key, input.name, charNameAad(id)),
    profile_ct: await encryptJson(key, input.profile ?? {}, charProfileAad(id)),
    sort_order: input.sortOrder ?? 0,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    dirty: 1,
  };
  await db.characters.put(row);
  return decryptCharacter(key, row);
}

export async function updateCharacter(
  key: CryptoKey,
  id: string,
  patch: { name?: string; profile?: CharacterProfile },
): Promise<void> {
  const row = await db.characters.get(id);
  if (!row) return;
  let name_ct = row.name_ct;
  if (patch.name !== undefined) name_ct = await encryptText(key, patch.name, charNameAad(id));
  let profile_ct = row.profile_ct;
  if (patch.profile !== undefined) profile_ct = await encryptJson(key, patch.profile, charProfileAad(id));
  await db.characters.put({ ...row, name_ct, profile_ct, updated_at: nowIso(), dirty: 1 });
}

export async function deleteCharacter(id: string): Promise<void> {
  const row = await db.characters.get(id);
  if (!row) return;
  await db.characters.put({ ...row, deleted_at: nowIso(), updated_at: nowIso(), dirty: 1 });
}

// ---------------------------------------------------------------
// 地点
// ---------------------------------------------------------------
export interface LocationProfile {
  type?: string;
  description?: string;
  notes?: string;
}

export interface DecryptedLocation {
  id: string;
  projectId: string;
  name: string;
  profile: LocationProfile;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

const locNameAad = (id: string) => `locations:${id}:name`;
const locProfileAad = (id: string) => `locations:${id}:profile`;

async function decryptLocation(key: CryptoKey, row: LocalLocation): Promise<DecryptedLocation> {
  return {
    id: row.id,
    projectId: row.project_id,
    name: (await decryptText(key, row.name_ct, locNameAad(row.id))) || '未命名地点',
    profile: (await decryptJson<LocationProfile>(key, row.profile_ct, locProfileAad(row.id))) ?? {},
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listLocations(key: CryptoKey, projectId: string): Promise<DecryptedLocation[]> {
  const rows = (await db.locations.where('project_id').equals(projectId).toArray()).filter((row) => !row.deleted_at);
  const list = await Promise.all(rows.map((row) => decryptLocation(key, row)));
  return list.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
}

export async function createLocation(
  key: CryptoKey,
  input: { projectId: string; ownerId: string; name: string; profile?: LocationProfile; sortOrder?: number },
): Promise<DecryptedLocation> {
  const id = uuid();
  const now = nowIso();
  const row: LocalLocation = {
    id,
    project_id: input.projectId,
    owner_id: input.ownerId,
    name_ct: await encryptText(key, input.name, locNameAad(id)),
    profile_ct: await encryptJson(key, input.profile ?? {}, locProfileAad(id)),
    sort_order: input.sortOrder ?? 0,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    dirty: 1,
  };
  await db.locations.put(row);
  return decryptLocation(key, row);
}

export async function updateLocation(
  key: CryptoKey,
  id: string,
  patch: { name?: string; profile?: LocationProfile },
): Promise<void> {
  const row = await db.locations.get(id);
  if (!row) return;
  let name_ct = row.name_ct;
  if (patch.name !== undefined) name_ct = await encryptText(key, patch.name, locNameAad(id));
  let profile_ct = row.profile_ct;
  if (patch.profile !== undefined) profile_ct = await encryptJson(key, patch.profile, locProfileAad(id));
  await db.locations.put({ ...row, name_ct, profile_ct, updated_at: nowIso(), dirty: 1 });
}

export async function deleteLocation(id: string): Promise<void> {
  const row = await db.locations.get(id);
  if (!row) return;
  await db.locations.put({ ...row, deleted_at: nowIso(), updated_at: nowIso(), dirty: 1 });
}

// ---------------------------------------------------------------
// 注释：补丁 / 伏笔锚点
// ---------------------------------------------------------------
export interface AnnotationBody {
  title?: string;
  note?: string;
}

export interface DecryptedAnnotation {
  id: string;
  projectId: string;
  documentId: string;
  kind: AnnotationKind;
  anchorStart: number | null;
  anchorEnd: number | null;
  quote: string;
  body: AnnotationBody;
  status: 'open' | 'resolved' | 'wontfix';
  priority: 'low' | 'medium' | 'high';
  createdAt: string;
  updatedAt: string;
}

const annQuoteAad = (id: string) => `annotations:${id}:quote`;
const annBodyAad = (id: string) => `annotations:${id}:body`;

async function decryptAnnotation(key: CryptoKey, row: LocalAnnotation): Promise<DecryptedAnnotation> {
  return {
    id: row.id,
    projectId: row.project_id,
    documentId: row.document_id,
    kind: row.kind,
    anchorStart: row.anchor_start,
    anchorEnd: row.anchor_end,
    quote: await decryptText(key, row.quote_ct, annQuoteAad(row.id)),
    body: (await decryptJson<AnnotationBody>(key, row.body_ct, annBodyAad(row.id))) ?? {},
    status: row.status,
    priority: row.priority,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listAnnotations(key: CryptoKey, projectId: string): Promise<DecryptedAnnotation[]> {
  const rows = (await db.annotations.where('project_id').equals(projectId).toArray()).filter((row) => !row.deleted_at);
  const list = await Promise.all(rows.map((row) => decryptAnnotation(key, row)));
  return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function listAnnotationsForDocument(
  key: CryptoKey,
  documentId: string,
): Promise<DecryptedAnnotation[]> {
  const rows = (await db.annotations.where('document_id').equals(documentId).toArray()).filter((row) => !row.deleted_at);
  return Promise.all(rows.map((row) => decryptAnnotation(key, row)));
}

export async function createAnnotation(
  key: CryptoKey,
  input: {
    projectId: string;
    ownerId: string;
    documentId: string;
    kind: AnnotationKind;
    quote?: string;
    body?: AnnotationBody;
    priority?: 'low' | 'medium' | 'high';
    anchorStart?: number | null;
    anchorEnd?: number | null;
  },
): Promise<DecryptedAnnotation> {
  const id = uuid();
  const now = nowIso();
  const row: LocalAnnotation = {
    id,
    project_id: input.projectId,
    owner_id: input.ownerId,
    document_id: input.documentId,
    kind: input.kind,
    anchor_start: input.anchorStart ?? null,
    anchor_end: input.anchorEnd ?? null,
    quote_ct: input.quote ? await encryptText(key, input.quote, annQuoteAad(id)) : null,
    body_ct: await encryptJson(key, input.body ?? {}, annBodyAad(id)),
    status: 'open',
    priority: input.priority ?? 'medium',
    created_at: now,
    updated_at: now,
    deleted_at: null,
    dirty: 1,
  };
  await db.annotations.put(row);
  return decryptAnnotation(key, row);
}

export async function updateAnnotation(
  key: CryptoKey,
  id: string,
  patch: {
    body?: AnnotationBody;
    status?: 'open' | 'resolved' | 'wontfix';
    priority?: 'low' | 'medium' | 'high';
  },
): Promise<void> {
  const row = await db.annotations.get(id);
  if (!row) return;
  await db.annotations.put({
    ...row,
    body_ct: patch.body !== undefined ? await encryptJson(key, patch.body, annBodyAad(id)) : row.body_ct,
    status: patch.status ?? row.status,
    priority: patch.priority ?? row.priority,
    updated_at: nowIso(),
    dirty: 1,
  });
}

export async function deleteAnnotation(id: string): Promise<void> {
  const row = await db.annotations.get(id);
  if (!row) return;
  await db.annotations.put({ ...row, deleted_at: nowIso(), updated_at: nowIso(), dirty: 1 });
}

// ---------------------------------------------------------------
// 伏笔
// ---------------------------------------------------------------
export interface DecryptedForeshadow {
  id: string;
  projectId: string;
  title: string;
  description: string;
  status: 'planted' | 'paid_off' | 'abandoned';
  importance: 'low' | 'medium' | 'high';
  plantedDocumentId: string | null;
  plannedPayoffDocumentId: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

const fsTitleAad = (id: string) => `foreshadows:${id}:title`;
const fsDescAad = (id: string) => `foreshadows:${id}:description`;
const fsNotesAad = (id: string) => `foreshadows:${id}:notes`;

async function decryptForeshadow(key: CryptoKey, row: LocalForeshadow): Promise<DecryptedForeshadow> {
  return {
    id: row.id,
    projectId: row.project_id,
    title: (await decryptText(key, row.title_ct, fsTitleAad(row.id))) || '未命名伏笔',
    description: await decryptText(key, row.description_ct, fsDescAad(row.id)),
    status: row.status,
    importance: row.importance,
    plantedDocumentId: row.planted_document_id ?? null,
    plannedPayoffDocumentId: row.planned_payoff_document_id,
    notes: await decryptText(key, row.notes_ct, fsNotesAad(row.id)),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listForeshadows(key: CryptoKey, projectId: string): Promise<DecryptedForeshadow[]> {
  const rows = (await db.foreshadows.where('project_id').equals(projectId).toArray()).filter((row) => !row.deleted_at);
  const list = await Promise.all(rows.map((row) => decryptForeshadow(key, row)));
  return list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function createForeshadow(
  key: CryptoKey,
  input: {
    projectId: string;
    ownerId: string;
    title: string;
    description?: string;
    importance?: 'low' | 'medium' | 'high';
    plantedDocumentId?: string | null;
    plannedPayoffDocumentId?: string | null;
  },
): Promise<DecryptedForeshadow> {
  const id = uuid();
  const now = nowIso();
  const row: LocalForeshadow = {
    id,
    project_id: input.projectId,
    owner_id: input.ownerId,
    title_ct: await encryptText(key, input.title, fsTitleAad(id)),
    description_ct: input.description ? await encryptText(key, input.description, fsDescAad(id)) : null,
    status: 'planted',
    importance: input.importance ?? 'medium',
    planted_document_id: input.plantedDocumentId ?? null,
    planned_payoff_document_id: input.plannedPayoffDocumentId ?? null,
    notes_ct: null,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    dirty: 1,
  };
  await db.foreshadows.put(row);
  return decryptForeshadow(key, row);
}

export async function updateForeshadow(
  key: CryptoKey,
  id: string,
  patch: {
    title?: string;
    description?: string;
    status?: 'planted' | 'paid_off' | 'abandoned';
    importance?: 'low' | 'medium' | 'high';
    plantedDocumentId?: string | null;
    plannedPayoffDocumentId?: string | null;
  },
): Promise<void> {
  const row = await db.foreshadows.get(id);
  if (!row) return;
  await db.foreshadows.put({
    ...row,
    title_ct: patch.title !== undefined ? await encryptText(key, patch.title, fsTitleAad(id)) : row.title_ct,
    description_ct:
      patch.description !== undefined
        ? await encryptText(key, patch.description, fsDescAad(id))
        : row.description_ct,
    status: patch.status ?? row.status,
    importance: patch.importance ?? row.importance,
    planted_document_id:
      patch.plantedDocumentId !== undefined ? patch.plantedDocumentId : row.planted_document_id ?? null,
    planned_payoff_document_id:
      patch.plannedPayoffDocumentId !== undefined
        ? patch.plannedPayoffDocumentId
        : row.planned_payoff_document_id,
    updated_at: nowIso(),
    dirty: 1,
  });
}

export async function deleteForeshadow(id: string): Promise<void> {
  const row = await db.foreshadows.get(id);
  if (!row) return;
  await db.foreshadows.put({ ...row, deleted_at: nowIso(), updated_at: nowIso(), dirty: 1 });
}

// ---------------------------------------------------------------
// 画板
// ---------------------------------------------------------------
export interface DecryptedBoard {
  id: string;
  projectId: string;
  title: string;
  kind: BoardKind;
  version: number;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface BoardScene {
  elements: unknown[];
  appState?: Record<string, unknown>;
  files?: Record<string, unknown>;
}

const boardTitleAad = (id: string) => `boards:${id}:title`;
const boardSceneAad = (id: string, version: number) => `boards:${id}:scene:${version}`;

async function decryptBoard(key: CryptoKey, row: LocalBoard): Promise<DecryptedBoard> {
  return {
    id: row.id,
    projectId: row.project_id,
    title: (await decryptText(key, row.title_ct, boardTitleAad(row.id))) || '未命名画板',
    kind: row.kind,
    version: row.version,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listBoards(key: CryptoKey, projectId: string): Promise<DecryptedBoard[]> {
  const rows = (await db.boards.where('project_id').equals(projectId).toArray()).filter((row) => !row.deleted_at);
  const list = await Promise.all(rows.map((row) => decryptBoard(key, row)));
  return list.sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
}

export async function createBoard(
  key: CryptoKey,
  input: { projectId: string; ownerId: string; title: string; kind?: BoardKind; sortOrder?: number },
): Promise<DecryptedBoard> {
  const id = uuid();
  const now = nowIso();
  const emptyScene: BoardScene = { elements: [], appState: {} };
  const row: LocalBoard = {
    id,
    project_id: input.projectId,
    owner_id: input.ownerId,
    title_ct: await encryptText(key, input.title, boardTitleAad(id)),
    kind: input.kind ?? 'freeform',
    scene_ct: await encryptJson(key, emptyScene, boardSceneAad(id, 1)),
    version: 1,
    sort_order: input.sortOrder ?? 0,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    dirty: 1,
  };
  await db.boards.put(row);
  return decryptBoard(key, row);
}

export async function loadBoardScene(key: CryptoKey, id: string): Promise<BoardScene | null> {
  const row = await db.boards.get(id);
  if (!row) return null;
  return decryptJson<BoardScene>(key, row.scene_ct, boardSceneAad(id, row.version));
}

export async function saveBoardScene(key: CryptoKey, id: string, scene: BoardScene): Promise<string> {
  const row = await db.boards.get(id);
  if (!row) throw new Error('画板不存在');
  const version = row.version + 1;
  const updatedAt = nowIso();
  await db.boards.put({
    ...row,
    scene_ct: await encryptJson(key, scene, boardSceneAad(id, version)),
    version,
    updated_at: updatedAt,
    dirty: 1,
  });
  return updatedAt;
}

export async function renameBoard(key: CryptoKey, id: string, title: string): Promise<void> {
  const row = await db.boards.get(id);
  if (!row) return;
  await db.boards.put({
    ...row,
    title_ct: await encryptText(key, title, boardTitleAad(id)),
    updated_at: nowIso(),
    dirty: 1,
  });
}

export async function deleteBoard(id: string): Promise<void> {
  const row = await db.boards.get(id);
  if (!row) return;
  await db.boards.put({ ...row, deleted_at: nowIso(), updated_at: nowIso(), dirty: 1 });
}

// ---------------------------------------------------------------
// 灵感（用户级，使用独立 ideas DEK）
// ---------------------------------------------------------------
export interface InspirationMeta {
  tags?: string[];
  projectId?: string;
  projectTitle?: string;
  characterIds?: string[];
  color?: string;
}

export interface DecryptedInspiration {
  id: string;
  title: string;
  body: string;
  status: 'active' | 'completed' | 'archived';
  capturedAt: string;
  completedAt: string | null;
  meta: InspirationMeta;
  createdAt: string;
  updatedAt: string;
}

const ideaTitleAad = (id: string) => `inspirations:${id}:title`;
const ideaBodyAad = (id: string) => `inspirations:${id}:body`;
const ideaMetaAad = (id: string) => `inspirations:${id}:meta`;

async function decryptInspiration(key: CryptoKey, row: LocalInspiration): Promise<DecryptedInspiration> {
  return {
    id: row.id,
    title: (await decryptText(key, row.title_ct, ideaTitleAad(row.id))) || '未命名灵感',
    body: await decryptText(key, row.body_ct, ideaBodyAad(row.id)),
    status: row.status,
    capturedAt: row.captured_at,
    completedAt: row.completed_at,
    meta: (await decryptJson<InspirationMeta>(key, row.meta_ct, ideaMetaAad(row.id))) ?? {},
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listInspirations(key: CryptoKey, userId: string): Promise<DecryptedInspiration[]> {
  const rows = await db.inspirations.where('user_id').equals(userId).toArray();
  const list = await Promise.all(rows.map((row) => decryptInspiration(key, row)));
  // 进行中在前，已完成/归档统一沉底；同组按记录时间倒序
  return list.sort((a, b) => {
    const rank = (s: string) => (s === 'active' ? 0 : 1);
    if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
    return b.capturedAt.localeCompare(a.capturedAt);
  });
}

export async function createInspiration(
  key: CryptoKey,
  input: { userId: string; title: string; body?: string; meta?: InspirationMeta; capturedAt?: string },
): Promise<DecryptedInspiration> {
  const id = uuid();
  const now = nowIso();
  const row: LocalInspiration = {
    id,
    user_id: input.userId,
    title_ct: await encryptText(key, input.title, ideaTitleAad(id)),
    body_ct: input.body ? await encryptText(key, input.body, ideaBodyAad(id)) : null,
    status: 'active',
    captured_at: input.capturedAt ?? now,
    completed_at: null,
    meta_ct: await encryptJson(key, input.meta ?? {}, ideaMetaAad(id)),
    created_at: now,
    updated_at: now,
    dirty: 1,
  };
  await db.inspirations.put(row);
  return decryptInspiration(key, row);
}

export async function updateInspiration(
  key: CryptoKey,
  id: string,
  patch: { title?: string; body?: string; status?: 'active' | 'completed' | 'archived'; meta?: InspirationMeta },
): Promise<void> {
  const row = await db.inspirations.get(id);
  if (!row) return;
  const nextStatus = patch.status ?? row.status;
  await db.inspirations.put({
    ...row,
    title_ct: patch.title !== undefined ? await encryptText(key, patch.title, ideaTitleAad(id)) : row.title_ct,
    body_ct: patch.body !== undefined ? await encryptText(key, patch.body, ideaBodyAad(id)) : row.body_ct,
    meta_ct: patch.meta !== undefined ? await encryptJson(key, patch.meta, ideaMetaAad(id)) : row.meta_ct,
    status: nextStatus,
    completed_at: nextStatus === 'completed' ? row.completed_at ?? nowIso() : null,
    updated_at: nowIso(),
    dirty: 1,
  });
}

export async function deleteInspiration(id: string): Promise<void> {
  await db.inspirations.delete(id);
}

// ---------------------------------------------------------------
// 写作计划与日志
// ---------------------------------------------------------------
export interface DecryptedPlan {
  id: string;
  title: string;
  dailyTarget: number | null;
  totalTarget: number | null;
  status: 'active' | 'paused' | 'done' | 'archived';
}

const planTitleAad = (id: string) => `writing_plans:${id}:title`;

export async function getActivePlan(key: CryptoKey, projectId: string): Promise<DecryptedPlan | null> {
  const rows = await db.writingPlans.where('project_id').equals(projectId).toArray();
  const row = rows.find((item) => item.status === 'active') ?? rows[0];
  if (!row) return null;
  return {
    id: row.id,
    title: (await decryptText(key, row.title_ct, planTitleAad(row.id))) || '写作计划',
    dailyTarget: row.daily_target,
    totalTarget: row.total_target,
    status: row.status,
  };
}

export async function savePlan(
  key: CryptoKey,
  input: {
    projectId: string;
    ownerId: string;
    dailyTarget: number | null;
    totalTarget: number | null;
    title?: string;
  },
): Promise<DecryptedPlan> {
  const rows = await db.writingPlans.where('project_id').equals(input.projectId).toArray();
  const existing = rows.find((item) => item.status === 'active') ?? rows[0];
  const now = nowIso();
  if (existing) {
    const row: LocalWritingPlan = {
      ...existing,
      daily_target: input.dailyTarget,
      total_target: input.totalTarget,
      status: 'active',
      updated_at: now,
      dirty: 1,
    };
    await db.writingPlans.put(row);
    return {
      id: row.id,
      title: (await decryptText(key, row.title_ct, planTitleAad(row.id))) || '写作计划',
      dailyTarget: row.daily_target,
      totalTarget: row.total_target,
      status: row.status,
    };
  }
  const id = uuid();
  const row: LocalWritingPlan = {
    id,
    project_id: input.projectId,
    owner_id: input.ownerId,
    title_ct: await encryptText(key, input.title ?? '写作计划', planTitleAad(id)),
    daily_target: input.dailyTarget,
    total_target: input.totalTarget,
    status: 'active',
    created_at: now,
    updated_at: now,
    dirty: 1,
  };
  await db.writingPlans.put(row);
  return {
    id,
    title: input.title ?? '写作计划',
    dailyTarget: input.dailyTarget,
    totalTarget: input.totalTarget,
    status: 'active',
  };
}

export function todayKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export async function recordWritingLog(
  projectId: string,
  ownerId: string,
  delta: number,
  total: number,
): Promise<void> {
  const logDate = todayKey();
  const id = `${ownerId}:${projectId}:${logDate}`;
  const existing = await db.writingLogs.get(id);
  const now = nowIso();
  const row: LocalWritingLog = existing
    ? {
        ...existing,
        words_added: Math.max(0, existing.words_added + delta),
        words_total: total,
        updated_at: now,
        dirty: 1,
      }
    : {
        id,
        project_id: projectId,
        owner_id: ownerId,
        log_date: logDate,
        words_added: Math.max(0, delta),
        words_total: total,
        created_at: now,
        updated_at: now,
        dirty: 1,
      };
  await db.writingLogs.put(row);
}

export async function getTodayLog(projectId: string): Promise<LocalWritingLog | null> {
  const logDate = todayKey();
  const rows = await db.writingLogs.where('project_id').equals(projectId).toArray();
  return rows.find((row) => row.log_date === logDate) ?? null;
}

export async function listWritingLogs(projectId: string, limitDays = 30): Promise<LocalWritingLog[]> {
  const rows = await db.writingLogs.where('project_id').equals(projectId).toArray();
  return rows.sort((a, b) => b.log_date.localeCompare(a.log_date)).slice(0, limitDays);
}

// ---------------------------------------------------------------
// 文档版本快照
// ---------------------------------------------------------------
export interface DecryptedVersion {
  id: string;
  documentId: string;
  createdAt: string;
  wordCount: number;
  label: string;
}

const versionContentAad = (id: string) => `document_versions:${id}:content`;
const versionMetaAad = (id: string) => `document_versions:${id}:meta`;
const versionTitleAad = (id: string) => `document_versions:${id}:title`;

const VERSION_LIMIT = 30;

export async function snapshotDocument(
  key: CryptoKey,
  doc: {
    id: string;
    projectId: string;
    ownerId: string;
    title: string;
    content: string;
    meta: unknown;
    wordCount: number;
  },
  label?: string,
): Promise<boolean> {
  if (!doc.content.trim()) return false;
  const rows = await db.documentVersions.where('document_id').equals(doc.id).toArray();
  const latest = rows.sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (latest && latest.word_count === doc.wordCount) {
    const prev = await decryptText(key, latest.content_ct, versionContentAad(latest.id));
    if (prev === doc.content) return false;
  }
  const id = uuid();
  const now = nowIso();
  const row: LocalDocumentVersion = {
    id,
    document_id: doc.id,
    project_id: doc.projectId,
    owner_id: doc.ownerId,
    title_ct: await encryptText(key, doc.title, versionTitleAad(id)),
    content_ct: await encryptText(key, doc.content, versionContentAad(id)),
    meta_ct: await encryptJson(key, doc.meta, versionMetaAad(id)),
    word_count: doc.wordCount,
    label_ct: label ? await encryptText(key, label, versionTitleAad(id)) : null,
    created_at: now,
    dirty: 1,
  };
  await db.documentVersions.put(row);

  const all = [...rows, row].sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (all.length > VERSION_LIMIT) {
    await db.documentVersions.bulkDelete(all.slice(VERSION_LIMIT).map((item) => item.id));
  }
  return true;
}

export async function listVersions(key: CryptoKey, documentId: string): Promise<DecryptedVersion[]> {
  const rows = await db.documentVersions.where('document_id').equals(documentId).toArray();
  const list = await Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      documentId: row.document_id,
      createdAt: row.created_at,
      wordCount: row.word_count,
      label: (await decryptText(key, row.label_ct, versionTitleAad(row.id))) || '自动快照',
    })),
  );
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getVersionContent(
  key: CryptoKey,
  id: string,
): Promise<{ content: string; title: string; meta: unknown } | null> {
  const row = await db.documentVersions.get(id);
  if (!row) return null;
  return {
    content: await decryptText(key, row.content_ct, versionContentAad(id)),
    title: await decryptText(key, row.title_ct, versionTitleAad(id)),
    meta: await decryptJson<unknown>(key, row.meta_ct, versionMetaAad(id)),
  };
}

export async function deleteVersion(id: string): Promise<void> {
  await db.documentVersions.delete(id);
}

// ---------------------------------------------------------------
// 人物关系
// ---------------------------------------------------------------
export interface RelationshipMetrics {
  intimacy?: number;
  conflict?: number;
}

export interface DecryptedRelationship {
  id: string;
  projectId: string;
  fromCharacterId: string;
  toCharacterId: string;
  label: string;
  category: RelationshipCategory;
  notes: string;
  metrics: RelationshipMetrics;
  isDirected: boolean;
  createdAt: string;
  updatedAt: string;
}

const relLabelAad = (id: string) => `relationships:${id}:label`;
const relNotesAad = (id: string) => `relationships:${id}:notes`;
const relMetricsAad = (id: string) => `relationships:${id}:metrics`;

async function decryptRelationship(key: CryptoKey, row: LocalRelationship): Promise<DecryptedRelationship> {
  return {
    id: row.id,
    projectId: row.project_id,
    fromCharacterId: row.from_character_id,
    toCharacterId: row.to_character_id,
    label: await decryptText(key, row.label_ct, relLabelAad(row.id)),
    category: (row.category_ct as RelationshipCategory) ?? 'other',
    notes: await decryptText(key, row.notes_ct, relNotesAad(row.id)),
    metrics: (await decryptJson<RelationshipMetrics>(key, row.metrics_ct, relMetricsAad(row.id))) ?? {},
    isDirected: row.is_directed === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listRelationships(key: CryptoKey, projectId: string): Promise<DecryptedRelationship[]> {
  const rows = (await db.relationships.where('project_id').equals(projectId).toArray()).filter((row) => !row.deleted_at);
  const list = await Promise.all(rows.map((row) => decryptRelationship(key, row)));
  return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function createRelationship(
  key: CryptoKey,
  input: {
    projectId: string;
    ownerId: string;
    fromCharacterId: string;
    toCharacterId: string;
    label: string;
    category?: RelationshipCategory;
    notes?: string;
    isDirected?: boolean;
    metrics?: RelationshipMetrics;
  },
): Promise<DecryptedRelationship> {
  const id = uuid();
  const now = nowIso();
  const row: LocalRelationship = {
    id,
    project_id: input.projectId,
    owner_id: input.ownerId,
    from_character_id: input.fromCharacterId,
    to_character_id: input.toCharacterId,
    label_ct: await encryptText(key, input.label, relLabelAad(id)),
    category_ct: input.category ?? 'other',
    notes_ct: input.notes ? await encryptText(key, input.notes, relNotesAad(id)) : null,
    metrics_ct: await encryptJson(key, input.metrics ?? {}, relMetricsAad(id)),
    is_directed: input.isDirected === false ? 0 : 1,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    dirty: 1,
  };
  await db.relationships.put(row);
  return decryptRelationship(key, row);
}

export async function updateRelationship(
  key: CryptoKey,
  id: string,
  patch: {
    label?: string;
    category?: RelationshipCategory;
    notes?: string;
    isDirected?: boolean;
    metrics?: RelationshipMetrics;
  },
): Promise<void> {
  const row = await db.relationships.get(id);
  if (!row) return;
  await db.relationships.put({
    ...row,
    label_ct: patch.label !== undefined ? await encryptText(key, patch.label, relLabelAad(id)) : row.label_ct,
    category_ct: patch.category ?? row.category_ct,
    notes_ct: patch.notes !== undefined ? await encryptText(key, patch.notes, relNotesAad(id)) : row.notes_ct,
    metrics_ct: patch.metrics !== undefined ? await encryptJson(key, patch.metrics, relMetricsAad(id)) : row.metrics_ct,
    is_directed: patch.isDirected === undefined ? row.is_directed : patch.isDirected ? 1 : 0,
    updated_at: nowIso(),
    dirty: 1,
  });
}

export async function deleteRelationship(id: string): Promise<void> {
  const row = await db.relationships.get(id);
  if (!row) return;
  await db.relationships.put({ ...row, deleted_at: nowIso(), updated_at: nowIso(), dirty: 1 });
}

import Dexie, { type EntityTable } from 'dexie';
import type { KeyMaterial } from '@/lib/crypto';

export type DocType = 'part' | 'chapter' | 'scene' | 'note' | 'research';

export interface LocalProject {
  id: string;
  owner_id: string;
  kind: 'main' | 'extra' | 'collection';
  parent_project_id: string | null;
  title_ct: string;
  subtitle_ct: string | null;
  settings_ct: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  dirty: 0 | 1;
}

export interface LocalDocument {
  id: string;
  project_id: string;
  owner_id: string;
  parent_id: string | null;
  type: DocType;
  title_ct: string;
  content_ct: string | null;
  synopsis_ct: string | null;
  notes_ct: string | null;
  meta_ct: string | null;
  word_count: number;
  sort_order: number;
  version: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  dirty: 0 | 1;
  /** 上次成功同步时云端对应的 updated_at；用于识别另一端已更新 */
  base_updated_at?: string;
}

export interface LocalCharacter {
  id: string;
  project_id: string;
  owner_id: string;
  name_ct: string;
  profile_ct: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  dirty: 0 | 1;
  /** 上次成功同步时云端对应的 updated_at；用于识别另一端已更新 */
  base_updated_at?: string;
}

export interface LocalLocation {
  id: string;
  project_id: string;
  owner_id: string;
  name_ct: string;
  profile_ct: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  dirty: 0 | 1;
  base_updated_at?: string;
}

export type AnnotationKind = 'note' | 'patch' | 'question' | 'foreshadow_setup' | 'foreshadow_payoff';

export interface LocalAnnotation {
  id: string;
  project_id: string;
  owner_id: string;
  document_id: string;
  kind: AnnotationKind;
  anchor_start: number | null;
  anchor_end: number | null;
  quote_ct: string | null;
  body_ct: string | null;
  status: 'open' | 'resolved' | 'wontfix';
  priority: 'low' | 'medium' | 'high';
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  dirty: 0 | 1;
}

export interface LocalForeshadow {
  id: string;
  project_id: string;
  owner_id: string;
  title_ct: string;
  description_ct: string | null;
  status: 'planted' | 'paid_off' | 'abandoned';
  importance: 'low' | 'medium' | 'high';
  planted_document_id: string | null;
  planned_payoff_document_id: string | null;
  notes_ct: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  dirty: 0 | 1;
  base_updated_at?: string;
}

export type BoardKind = 'freeform' | 'character_map' | 'timeline';

export interface LocalBoard {
  id: string;
  project_id: string;
  owner_id: string;
  title_ct: string;
  kind: BoardKind;
  scene_ct: string;
  version: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  dirty: 0 | 1;
  base_updated_at?: string;
}

export interface LocalInspiration {
  id: string;
  user_id: string;
  title_ct: string;
  body_ct: string | null;
  status: 'active' | 'completed' | 'archived';
  captured_at: string;
  completed_at: string | null;
  meta_ct: string | null;
  created_at: string;
  updated_at: string;
  dirty: 0 | 1;
}

export interface LocalWritingPlan {
  id: string;
  project_id: string;
  owner_id: string;
  title_ct: string;
  daily_target: number | null;
  total_target: number | null;
  status: 'active' | 'paused' | 'done' | 'archived';
  created_at: string;
  updated_at: string;
  dirty: 0 | 1;
}

export interface LocalWritingLog {
  id: string;
  project_id: string;
  owner_id: string;
  log_date: string;
  words_added: number;
  words_total: number;
  created_at: string;
  updated_at: string;
  dirty: 0 | 1;
}

export interface LocalDocumentVersion {
  id: string;
  document_id: string;
  project_id: string;
  owner_id: string;
  title_ct: string | null;
  content_ct: string;
  meta_ct: string | null;
  word_count: number;
  label_ct: string | null;
  created_at: string;
  dirty: 0 | 1;
}

export type RelationshipCategory =
  | 'family'
  | 'romance'
  | 'friendship'
  | 'rivalry'
  | 'mentorship'
  | 'alliance'
  | 'other';

export interface LocalRelationship {
  id: string;
  project_id: string;
  owner_id: string;
  from_character_id: string;
  to_character_id: string;
  label_ct: string | null;
  category_ct: string | null;
  notes_ct: string | null;
  metrics_ct: string | null;
  is_directed: 0 | 1;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  dirty: 0 | 1;
  base_updated_at?: string;
}

export interface LocalInspirationUsage {
  id: string;
  inspiration_id: string;
  user_id: string;
  project_id: string | null;
  document_id: string | null;
  used_at: string;
  note_ct: string | null;
  dirty: 0 | 1;
}

export interface LocalCharacterAlias {
  id: string;
  project_id: string;
  owner_id: string;
  character_id: string;
  alias_ct: string;
  kind_ct: string | null;
  is_primary: 0 | 1;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  dirty: 0 | 1;
}

export interface LocalWritingPlanItem {
  id: string;
  plan_id: string;
  project_id: string;
  owner_id: string;
  document_id: string | null;
  title_ct: string;
  target_words: number | null;
  due_date: string | null;
  status: 'planned' | 'writing' | 'done' | 'skipped';
  sort_order: number;
  created_at: string;
  updated_at: string;
  dirty: 0 | 1;
}

export interface LocalProjectLink {
  id: string;
  project_id: string;
  target_project_id: string;
  owner_id: string;
  link_type: 'story_time' | 'document';
  target_document_id: string | null;
  story_time_ct: string | null;
  note_ct: string | null;
  created_at: string;
  updated_at: string;
  dirty: 0 | 1;
}

export interface LocalBoardVersion {
  id: string;
  board_id: string;
  project_id: string;
  owner_id: string;
  label_ct: string | null;
  scene_ct: string;
  created_at: string;
  dirty: 0 | 1;
}

class WenDatabase extends Dexie {
  keyMaterial!: EntityTable<KeyMaterial, 'id'>;
  projects!: EntityTable<LocalProject, 'id'>;
  documents!: EntityTable<LocalDocument, 'id'>;
  characters!: EntityTable<LocalCharacter, 'id'>;
  locations!: EntityTable<LocalLocation, 'id'>;
  annotations!: EntityTable<LocalAnnotation, 'id'>;
  foreshadows!: EntityTable<LocalForeshadow, 'id'>;
  boards!: EntityTable<LocalBoard, 'id'>;
  inspirations!: EntityTable<LocalInspiration, 'id'>;
  writingPlans!: EntityTable<LocalWritingPlan, 'id'>;
  writingLogs!: EntityTable<LocalWritingLog, 'id'>;
  documentVersions!: EntityTable<LocalDocumentVersion, 'id'>;
  relationships!: EntityTable<LocalRelationship, 'id'>;
  inspirationUsages!: EntityTable<LocalInspirationUsage, 'id'>;
  characterAliases!: EntityTable<LocalCharacterAlias, 'id'>;
  writingPlanItems!: EntityTable<LocalWritingPlanItem, 'id'>;
  projectLinks!: EntityTable<LocalProjectLink, 'id'>;
  boardVersions!: EntityTable<LocalBoardVersion, 'id'>;

  constructor() {
    super('wen');
    this.version(1).stores({
      keyMaterial: '&id',
      projects: 'id, owner_id, updated_at, deleted_at',
      documents: 'id, project_id, parent_id, sort_order, updated_at, deleted_at',
    });
    this.version(2).stores({
      keyMaterial: '&id',
      projects: 'id, owner_id, updated_at, deleted_at',
      documents: 'id, project_id, parent_id, sort_order, updated_at, deleted_at',
      characters: 'id, project_id, owner_id, sort_order, updated_at, deleted_at',
      locations: 'id, project_id, owner_id, sort_order, updated_at, deleted_at',
      annotations: 'id, project_id, document_id, owner_id, kind, status, updated_at, deleted_at',
      foreshadows: 'id, project_id, owner_id, status, updated_at, deleted_at',
      boards: 'id, project_id, owner_id, updated_at, deleted_at',
      inspirations: 'id, user_id, status, captured_at, updated_at',
      writingPlans: 'id, project_id, owner_id, status',
      writingLogs: 'id, project_id, owner_id, log_date',
    });
    this.version(3).stores({
      keyMaterial: '&id',
      projects: 'id, owner_id, updated_at, deleted_at',
      documents: 'id, project_id, parent_id, sort_order, updated_at, deleted_at',
      characters: 'id, project_id, owner_id, sort_order, updated_at, deleted_at',
      locations: 'id, project_id, owner_id, sort_order, updated_at, deleted_at',
      annotations: 'id, project_id, document_id, owner_id, kind, status, updated_at, deleted_at',
      foreshadows: 'id, project_id, owner_id, status, updated_at, deleted_at',
      boards: 'id, project_id, owner_id, updated_at, deleted_at',
      inspirations: 'id, user_id, status, captured_at, updated_at',
      writingPlans: 'id, project_id, owner_id, status',
      writingLogs: 'id, project_id, owner_id, log_date',
      documentVersions: 'id, document_id, project_id, created_at',
      relationships: 'id, project_id, from_character_id, to_character_id, updated_at, deleted_at',
    });
    this.version(4).stores({
      inspirationUsages: 'id, inspiration_id, user_id, project_id, document_id',
      characterAliases: 'id, project_id, character_id, updated_at, deleted_at',
      writingPlanItems: 'id, plan_id, project_id, status, sort_order',
      projectLinks: 'id, project_id, target_project_id',
      boardVersions: 'id, board_id, project_id, created_at',
    });
    this.version(5).stores({
      characterAliases: 'id, project_id, owner_id, character_id, updated_at, deleted_at',
      writingPlanItems: 'id, plan_id, project_id, owner_id, status, sort_order',
      projectLinks: 'id, project_id, target_project_id, owner_id',
      relationships: 'id, project_id, owner_id, from_character_id, to_character_id, updated_at, deleted_at',
      documentVersions: 'id, document_id, project_id, owner_id, created_at',
      boardVersions: 'id, board_id, project_id, owner_id, created_at',
    });
    // 同步推送按 owner_id 查询文档；此前该字段没有索引，导致 pushDirty 直接抛错、云端永远收不到稿件
    this.version(6).stores({
      documents: 'id, project_id, owner_id, parent_id, sort_order, updated_at, deleted_at',
    });
  }
}

export const db = new WenDatabase();

export async function getKeyMaterial(id: string): Promise<KeyMaterial | undefined> {
  return db.keyMaterial.get(id);
}

export async function saveKeyMaterial(material: KeyMaterial): Promise<void> {
  await db.keyMaterial.put(material);
}

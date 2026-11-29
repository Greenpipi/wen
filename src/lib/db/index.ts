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
}

export interface BoardRow {
  id: string;
  project_id: string;
  owner_id: string;
  title_ct: string;
  kind: string;
  scene_ct: string;
  version: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  dirty: 0 | 1;
}

class WenDatabase extends Dexie {
  keyMaterial!: EntityTable<KeyMaterial, 'id'>;
  projects!: EntityTable<LocalProject, 'id'>;
  documents!: EntityTable<LocalDocument, 'id'>;

  constructor() {
    super('wen');
    this.version(1).stores({
      keyMaterial: '&id',
      projects: 'id, owner_id, updated_at, deleted_at',
      documents: 'id, project_id, parent_id, sort_order, updated_at, deleted_at',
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

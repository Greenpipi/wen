import { db, type LocalDocument, type LocalProject } from '@/lib/db';
import { getSupabase } from '@/lib/supabase/client';

/**
 * 密文同步骨架：只搬移结构字段与密文字段，服务端不可读。
 * 拉取以 updated_at 为准；本地有未推送修改时保留本地，稍后覆盖云端。
 */

function projectPayload(row: LocalProject) {
  return {
    id: row.id,
    owner_id: row.owner_id,
    kind: row.kind,
    parent_project_id: row.parent_project_id,
    title_ct: row.title_ct,
    subtitle_ct: row.subtitle_ct,
    settings_ct: row.settings_ct,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
  };
}

function documentPayload(row: LocalDocument) {
  return {
    id: row.id,
    project_id: row.project_id,
    owner_id: row.owner_id,
    parent_id: row.parent_id,
    type: row.type,
    title_ct: row.title_ct,
    content_ct: row.content_ct,
    synopsis_ct: row.synopsis_ct,
    notes_ct: row.notes_ct,
    meta_ct: row.meta_ct,
    word_count: row.word_count,
    sort_order: row.sort_order,
    version: row.version,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
  };
}

export async function pullProjects(ownerId: string): Promise<number> {
  const supabase = getSupabase();
  if (!supabase) return 0;
  const { data, error } = await supabase.from('projects').select('*').eq('owner_id', ownerId);
  if (error || !data) return 0;

  let changed = 0;
  for (const remote of data) {
    const local = await db.projects.get(remote.id);
    if (!local) {
      await db.projects.put({
        ...remote,
        parent_project_id: remote.parent_project_id ?? null,
        dirty: 0,
      } as LocalProject);
      changed += 1;
    } else if (local.dirty === 0 && remote.updated_at >= local.updated_at) {
      await db.projects.put({ ...local, ...remote, dirty: 0 } as LocalProject);
      changed += 1;
    }
  }
  return changed;
}

export async function pullProjectDocuments(ownerId: string, projectId: string): Promise<number> {
  const supabase = getSupabase();
  if (!supabase) return 0;
  const { data, error } = await supabase.from('documents').select('*').eq('project_id', projectId).eq('owner_id', ownerId);
  if (error || !data) return 0;

  let changed = 0;
  for (const remote of data) {
    const local = await db.documents.get(remote.id);
    if (!local) {
      await db.documents.put({ ...remote, dirty: 0 } as LocalDocument);
      changed += 1;
    } else if (local.dirty === 0 && remote.updated_at >= local.updated_at) {
      await db.documents.put({ ...local, ...remote, dirty: 0 } as LocalDocument);
      changed += 1;
    }
  }
  return changed;
}

export async function pushDirty(ownerId: string): Promise<number> {
  const supabase = getSupabase();
  if (!supabase) return 0;

  const projects = (await db.projects.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  const documents = (await db.documents.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (!projects.length && !documents.length) return 0;

  if (projects.length) {
    const { error } = await supabase.from('projects').upsert(projects.map(projectPayload));
    if (error) throw new Error(error.message);
    await db.projects.bulkPut(projects.map((row) => ({ ...row, dirty: 0 })));
  }

  if (documents.length) {
    const { error } = await supabase.from('documents').upsert(documents.map(documentPayload));
    if (error) throw new Error(error.message);
    await db.documents.bulkPut(documents.map((row) => ({ ...row, dirty: 0 })));
  }

  return projects.length + documents.length;
}

let pushTimer: number | null = null;

export function schedulePush(ownerId: string, onDone?: () => void): void {
  if (pushTimer) window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(async () => {
    try {
      await pushDirty(ownerId);
      onDone?.();
    } catch {
      onDone?.();
    }
  }, 1500);
}

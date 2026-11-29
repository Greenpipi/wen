import {
  db,
  type LocalAnnotation,
  type LocalBoard,
  type LocalBoardVersion,
  type LocalCharacter,
  type LocalCharacterAlias,
  type LocalDocument,
  type LocalDocumentVersion,
  type LocalForeshadow,
  type LocalInspiration,
  type LocalInspirationUsage,
  type LocalLocation,
  type LocalProject,
  type LocalProjectLink,
  type LocalRelationship,
  type LocalWritingLog,
  type LocalWritingPlan,
  type LocalWritingPlanItem,
} from '@/lib/db';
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

function characterPayload(row: LocalCharacter) {
  return {
    id: row.id,
    project_id: row.project_id,
    owner_id: row.owner_id,
    name_ct: row.name_ct,
    profile_ct: row.profile_ct,
    sort_order: row.sort_order,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
  };
}

function locationPayload(row: LocalLocation) {
  return {
    id: row.id,
    project_id: row.project_id,
    owner_id: row.owner_id,
    name_ct: row.name_ct,
    profile_ct: row.profile_ct,
    sort_order: row.sort_order,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
  };
}

function annotationPayload(row: LocalAnnotation) {
  return {
    id: row.id,
    project_id: row.project_id,
    owner_id: row.owner_id,
    document_id: row.document_id,
    kind: row.kind,
    anchor_start: row.anchor_start,
    anchor_end: row.anchor_end,
    quote_ct: row.quote_ct,
    body_ct: row.body_ct,
    status: row.status,
    priority: row.priority,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function foreshadowPayload(row: LocalForeshadow) {
  return {
    id: row.id,
    project_id: row.project_id,
    owner_id: row.owner_id,
    title_ct: row.title_ct,
    description_ct: row.description_ct,
    status: row.status,
    importance: row.importance,
    planned_payoff_document_id: row.planned_payoff_document_id,
    notes_ct: row.notes_ct,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function boardPayload(row: LocalBoard) {
  return {
    id: row.id,
    project_id: row.project_id,
    owner_id: row.owner_id,
    title_ct: row.title_ct,
    kind: row.kind,
    scene_ct: row.scene_ct,
    version: row.version,
    sort_order: row.sort_order,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
  };
}

function inspirationPayload(row: LocalInspiration) {
  return {
    id: row.id,
    user_id: row.user_id,
    title_ct: row.title_ct,
    body_ct: row.body_ct,
    status: row.status,
    captured_at: row.captured_at,
    completed_at: row.completed_at,
    meta_ct: row.meta_ct,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function planPayload(row: LocalWritingPlan) {
  return {
    id: row.id,
    project_id: row.project_id,
    owner_id: row.owner_id,
    title_ct: row.title_ct,
    daily_target: row.daily_target,
    total_target: row.total_target,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function logPayload(row: LocalWritingLog) {
  const { owner_id, ...rest } = row;
  return { ...rest, user_id: owner_id, source: 'editor' };
}

function relationshipPayload(row: LocalRelationship) {
  return {
    id: row.id,
    project_id: row.project_id,
    owner_id: row.owner_id,
    from_character_id: row.from_character_id,
    to_character_id: row.to_character_id,
    label_ct: row.label_ct,
    category_ct: row.category_ct,
    notes_ct: row.notes_ct,
    metrics_ct: row.metrics_ct,
    is_directed: row.is_directed === 1,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
  };
}

function aliasPayload(row: LocalCharacterAlias) {
  return {
    id: row.id,
    project_id: row.project_id,
    owner_id: row.owner_id,
    character_id: row.character_id,
    alias_ct: row.alias_ct,
    kind_ct: row.kind_ct,
    is_primary: row.is_primary === 1,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function planItemPayload(row: LocalWritingPlanItem) {
  return {
    id: row.id,
    plan_id: row.plan_id,
    project_id: row.project_id,
    owner_id: row.owner_id,
    document_id: row.document_id,
    title_ct: row.title_ct,
    target_words: row.target_words,
    due_date: row.due_date,
    status: row.status,
    sort_order: row.sort_order,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function projectLinkPayload(row: LocalProjectLink) {
  return {
    id: row.id,
    project_id: row.project_id,
    target_project_id: row.target_project_id,
    owner_id: row.owner_id,
    link_type: row.link_type,
    target_document_id: row.target_document_id,
    story_time_ct: row.story_time_ct,
    note_ct: row.note_ct,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function documentVersionPayload(row: LocalDocumentVersion) {
  return {
    id: row.id,
    document_id: row.document_id,
    project_id: row.project_id,
    owner_id: row.owner_id,
    title_ct: row.title_ct,
    content_ct: row.content_ct,
    meta_ct: row.meta_ct,
    word_count: row.word_count,
    label_ct: row.label_ct,
    created_at: row.created_at,
  };
}

function boardVersionPayload(row: LocalBoardVersion) {
  return {
    id: row.id,
    board_id: row.board_id,
    project_id: row.project_id,
    owner_id: row.owner_id,
    label_ct: row.label_ct,
    scene_ct: row.scene_ct,
    created_at: row.created_at,
  };
}

function usagePayload(row: LocalInspirationUsage) {
  return {
    id: row.id,
    inspiration_id: row.inspiration_id,
    user_id: row.user_id,
    project_id: row.project_id,
    document_id: row.document_id,
    used_at: row.used_at,
    note_ct: row.note_ct,
  };
}

interface SyncRow {
  id: string;
  updated_at: string;
  dirty?: 0 | 1;
}

/**
 * 合并远端行到本地：本地没有则直接写入；本地干净且远端更新则覆盖。
 */
async function mergeTable(localTable: string, remote: unknown[]): Promise<number> {
  const table = db.table(localTable);
  let changed = 0;
  for (const raw of remote) {
    const item = raw as SyncRow;
    const local = (await table.get(item.id)) as SyncRow | undefined;
    if (!local) {
      await table.put({ ...item, dirty: 0 });
      changed += 1;
    } else if ((local.dirty ?? 0) === 0 && item.updated_at >= local.updated_at) {
      await table.put({ ...local, ...item, dirty: 0 });
      changed += 1;
    }
  }
  return changed;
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

/** 拉取作品级的资料库（人物/地点/注释/伏笔/画板/计划/关系/别名/计划项/版本）与用户级数据。 */
export async function pullProjectLibrary(ownerId: string, projectId: string): Promise<number> {
  const supabase = getSupabase();
  if (!supabase) return 0;
  let changed = 0;

  const scoped: { local: string; remote: string }[] = [
    { local: 'characters', remote: 'characters' },
    { local: 'locations', remote: 'locations' },
    { local: 'annotations', remote: 'annotations' },
    { local: 'foreshadows', remote: 'foreshadows' },
    { local: 'boards', remote: 'boards' },
    { local: 'writingPlans', remote: 'writing_plans' },
    { local: 'relationships', remote: 'relationships' },
    { local: 'characterAliases', remote: 'character_aliases' },
    { local: 'writingPlanItems', remote: 'writing_plan_items' },
    { local: 'documentVersions', remote: 'document_versions' },
    { local: 'boardVersions', remote: 'board_versions' },
  ];

  for (const entry of scoped) {
    const { data, error } = await supabase
      .from(entry.remote)
      .select('*')
      .eq('project_id', projectId)
      .eq('owner_id', ownerId);
    if (error || !data) continue;
    changed += await mergeTable(entry.local, data);
  }

  // 番外关联：既能是主文，也能是番外，按 owner 全量拉取
  const { data: links } = await supabase.from('project_links').select('*').eq('owner_id', ownerId);
  if (links) {
    changed += await mergeTable('projectLinks', links);
  }

  const { data: logs } = await supabase.from('writing_logs').select('*').eq('project_id', projectId);
  if (logs) {
    changed += await mergeTable(
      'writingLogs',
      logs.map((row) => ({ ...row, owner_id: row.user_id })),
    );
  }

  const { data: ideas } = await supabase.from('inspirations').select('*').eq('user_id', ownerId);
  if (ideas) {
    changed += await mergeTable('inspirations', ideas);
  }

  const { data: usages } = await supabase.from('inspiration_usages').select('*').eq('user_id', ownerId);
  if (usages) {
    changed += await mergeTable('inspirationUsages', usages);
  }

  return changed;
}

async function pushRows<T extends { id: string }>(
  table: string,
  rows: T[],
  toPayload: (row: T) => Record<string, unknown>,
): Promise<number> {
  if (!rows.length) return 0;
  const supabase = getSupabase();
  if (!supabase) return 0;
  const { error } = await supabase.from(table).upsert(rows.map(toPayload));
  if (error) throw new Error(error.message);
  return rows.length;
}

export async function pushDirty(ownerId: string): Promise<number> {
  const supabase = getSupabase();
  if (!supabase) return 0;

  const projects = (await db.projects.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  const documents = (await db.documents.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);

  let pushed = 0;

  if (projects.length) {
    const { error } = await supabase.from('projects').upsert(projects.map(projectPayload));
    if (error) throw new Error(error.message);
    await db.projects.bulkPut(projects.map((row) => ({ ...row, dirty: 0 })));
    pushed += projects.length;
  }

  if (documents.length) {
    const { error } = await supabase.from('documents').upsert(documents.map(documentPayload));
    if (error) throw new Error(error.message);
    await db.documents.bulkPut(documents.map((row) => ({ ...row, dirty: 0 })));
    pushed += documents.length;
  }

  const characters = (await db.characters.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (characters.length) {
    await pushRows('characters', characters, characterPayload);
    await db.characters.bulkPut(characters.map((row) => ({ ...row, dirty: 0 })));
    pushed += characters.length;
  }

  const locations = (await db.locations.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (locations.length) {
    await pushRows('locations', locations, locationPayload);
    await db.locations.bulkPut(locations.map((row) => ({ ...row, dirty: 0 })));
    pushed += locations.length;
  }

  const annotations = (await db.annotations.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (annotations.length) {
    await pushRows('annotations', annotations, annotationPayload);
    await db.annotations.bulkPut(annotations.map((row) => ({ ...row, dirty: 0 })));
    pushed += annotations.length;
  }

  const foreshadows = (await db.foreshadows.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (foreshadows.length) {
    await pushRows('foreshadows', foreshadows, foreshadowPayload);
    await db.foreshadows.bulkPut(foreshadows.map((row) => ({ ...row, dirty: 0 })));
    pushed += foreshadows.length;
  }

  const boards = (await db.boards.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (boards.length) {
    await pushRows('boards', boards, boardPayload);
    await db.boards.bulkPut(boards.map((row) => ({ ...row, dirty: 0 })));
    pushed += boards.length;
  }

  const plans = (await db.writingPlans.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (plans.length) {
    await pushRows('writing_plans', plans, planPayload);
    await db.writingPlans.bulkPut(plans.map((row) => ({ ...row, dirty: 0 })));
    pushed += plans.length;
  }

  const inspirations = (await db.inspirations.where('user_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (inspirations.length) {
    await pushRows('inspirations', inspirations, inspirationPayload);
    await db.inspirations.bulkPut(inspirations.map((row) => ({ ...row, dirty: 0 })));
    pushed += inspirations.length;
  }

  const logs = (await db.writingLogs.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (logs.length) {
    await pushRows('writing_logs', logs, logPayload);
    await db.writingLogs.bulkPut(logs.map((row) => ({ ...row, dirty: 0 })));
    pushed += logs.length;
  }

  // 以下新表需要先执行 0002 迁移；迁移前推送失败时跳过，不阻塞其余同步。
  const aliases = (await db.characterAliases.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (aliases.length) {
    try {
      await pushRows('character_aliases', aliases, aliasPayload);
      await db.characterAliases.bulkPut(aliases.map((row) => ({ ...row, dirty: 0 })));
      pushed += aliases.length;
    } catch {
      /* 等待迁移 */
    }
  }

  const relationships = (await db.relationships.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (relationships.length) {
    try {
      await pushRows('relationships', relationships, relationshipPayload);
      await db.relationships.bulkPut(relationships.map((row) => ({ ...row, dirty: 0 })));
      pushed += relationships.length;
    } catch {
      /* 等待迁移 */
    }
  }

  const planItems = (await db.writingPlanItems.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (planItems.length) {
    try {
      await pushRows('writing_plan_items', planItems, planItemPayload);
      await db.writingPlanItems.bulkPut(planItems.map((row) => ({ ...row, dirty: 0 })));
      pushed += planItems.length;
    } catch {
      /* 等待迁移 */
    }
  }

  const projectLinks = (await db.projectLinks.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (projectLinks.length) {
    try {
      await pushRows('project_links', projectLinks, projectLinkPayload);
      await db.projectLinks.bulkPut(projectLinks.map((row) => ({ ...row, dirty: 0 })));
      pushed += projectLinks.length;
    } catch {
      /* 等待迁移 */
    }
  }

  const documentVersions = (await db.documentVersions.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (documentVersions.length) {
    try {
      await pushRows('document_versions', documentVersions, documentVersionPayload);
      await db.documentVersions.bulkPut(documentVersions.map((row) => ({ ...row, dirty: 0 })));
      pushed += documentVersions.length;
    } catch {
      /* 等待迁移 */
    }
  }

  const boardVersions = (await db.boardVersions.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (boardVersions.length) {
    try {
      await pushRows('board_versions', boardVersions, boardVersionPayload);
      await db.boardVersions.bulkPut(boardVersions.map((row) => ({ ...row, dirty: 0 })));
      pushed += boardVersions.length;
    } catch {
      /* 等待迁移 */
    }
  }

  const usages = (await db.inspirationUsages.where('user_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (usages.length) {
    try {
      await pushRows('inspiration_usages', usages, usagePayload);
      await db.inspirationUsages.bulkPut(usages.map((row) => ({ ...row, dirty: 0 })));
      pushed += usages.length;
    } catch {
      /* 等待迁移 */
    }
  }

  return pushed;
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

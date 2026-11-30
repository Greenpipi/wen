import {
  db,
  type LocalAnnotation,
  type LocalBoard,
  type LocalBoardVersion,
  type LocalCharacter,
  type LocalCharacterAlias,
  type LocalDocument,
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

/** 写作日志本地用「owner:project:date」当主键，云端是 uuid，这里做稳定映射。 */
function stableUuid(input: string): string {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < input.length; i += 1) {
    const k = input.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  const hex = [h1 ^ h2 ^ h3 ^ h4, h2 ^ h1, h3 ^ h1, h4 ^ h1]
    .map((n) => (n >>> 0).toString(16).padStart(8, '0'))
    .join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function logPayload(row: LocalWritingLog) {
  return {
    id: stableUuid(row.id),
    user_id: row.owner_id,
    project_id: row.project_id,
    log_date: row.log_date,
    words_added: row.words_added,
    words_total: row.words_total,
    created_at: row.created_at,
    updated_at: row.updated_at,
    source: 'editor',
  };
}

function relationshipTypeId(projectId: string, category: string) {
  return stableUuid(`${projectId}:reltype:${category}`);
}

function relationshipPayload(row: LocalRelationship) {
  return {
    id: row.id,
    project_id: row.project_id,
    owner_id: row.owner_id,
    from_character_id: row.from_character_id,
    to_character_id: row.to_character_id,
    type_id: relationshipTypeId(row.project_id, row.category_ct ?? 'other'),
    label_ct: row.label_ct,
    notes_ct: row.notes_ct,
    metrics_ct: row.metrics_ct,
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
      await table.put({ ...item, dirty: 0, base_updated_at: item.updated_at });
      changed += 1;
    } else if ((local.dirty ?? 0) === 0 && item.updated_at >= local.updated_at) {
      await table.put({ ...local, ...item, dirty: 0, base_updated_at: item.updated_at });
      changed += 1;
    }
  }
  return changed;
}

/** 画板历史快照是不可变记录：按 id 补齐，并按画板裁剪到最近 20 份。 */
async function mergeBoardVersions(remote: unknown[]): Promise<number> {
  let changed = 0;
  const touched = new Set<string>();
  for (const raw of remote) {
    const item = raw as LocalBoardVersion;
    const local = await db.boardVersions.get(item.id);
    if (!local) {
      await db.boardVersions.put({ ...item, dirty: 0 });
      changed += 1;
    }
    if (item.board_id) touched.add(item.board_id);
  }
  for (const boardId of touched) {
    const rows = await db.boardVersions.where('board_id').equals(boardId).toArray();
    if (rows.length > 20) {
      const sorted = rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
      await db.boardVersions.bulkDelete(sorted.slice(20).map((row) => row.id));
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
      await db.documents.put({ ...remote, dirty: 0, base_updated_at: remote.updated_at } as LocalDocument);
      changed += 1;
    } else if (local.dirty === 0 && remote.updated_at >= local.updated_at) {
      await db.documents.put({ ...local, ...remote, dirty: 0, base_updated_at: remote.updated_at } as LocalDocument);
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
    { local: 'characterAliases', remote: 'character_aliases' },
    { local: 'writingPlanItems', remote: 'writing_plan_items' },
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

  // 画板历史快照：云端没有 updated_at，按 created_at 记录，单独合并
  const { data: boardVersions } = await supabase
    .from('board_versions')
    .select('*')
    .eq('project_id', projectId)
    .eq('owner_id', ownerId);
  if (boardVersions) {
    changed += await mergeBoardVersions(boardVersions);
  }

  // 人物关系：云端用 type_id 关联关系类型，本地只有 category，需要按类型表映射回来
  const { data: relTypes } = await supabase
    .from('relationship_types')
    .select('id, category_ct')
    .eq('owner_id', ownerId);
  const categoryByType = new Map<string, string>((relTypes ?? []).map((row) => [row.id as string, row.category_ct as string]));
  const { data: rels, error: relError } = await supabase
    .from('relationships')
    .select('*')
    .eq('project_id', projectId)
    .eq('owner_id', ownerId);
  if (!relError && rels) {
    changed += await mergeTable(
      'relationships',
      rels.map((row) => ({
        ...row,
        category_ct: categoryByType.get(row.type_id as string) ?? 'other',
        is_directed: 1,
      })),
    );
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
      logs.map((row) => ({
        ...row,
        id: `${row.user_id}:${row.project_id}:${row.log_date}`,
        owner_id: row.user_id,
      })),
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

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function isNetworkError(error: unknown): boolean {
  const message = (error instanceof Error ? error.message : String(error)).toLowerCase();
  return /load failed|network|fetch|timeout|timed out|offline|aborted/.test(message);
}

/** iOS 上大请求或弱网经常直接抛 Load failed，这里分片 + 指数退避重试。 */
async function upsertWithRetry(table: string, rows: Record<string, unknown>[], attempts = 3): Promise<void> {
  const supabase = getSupabase();
  if (!supabase || !rows.length) return;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const { error } = await supabase.from(table).upsert(rows);
      if (!error) return;
      lastError = new Error(error.message);
      if (!isNetworkError(error.message)) throw lastError;
    } catch (error) {
      lastError = error;
      if (!isNetworkError(error)) throw error;
    }
    if (attempt < attempts - 1) await sleep(500 * (attempt + 1));
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

function chunked<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

async function pushRows<T extends { id: string }>(
  table: string,
  rows: T[],
  toPayload: (row: T) => Record<string, unknown>,
): Promise<number> {
  if (!rows.length) return 0;
  const payloads = rows.map(toPayload);
  for (const chunk of chunked(payloads, 40)) await upsertWithRetry(table, chunk);
  return rows.length;
}

export async function pushDirty(ownerId: string): Promise<number> {
  if (!getSupabase()) return 0;

  const projects = (await db.projects.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  const documents = (await db.documents.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);

  let pushed = 0;
  const failures: string[] = [];

  if (projects.length) {
    await upsertWithRetry('projects', projects.map(projectPayload));
    await db.projects.bulkPut(projects.map((row) => ({ ...row, dirty: 0 })));
    pushed += projects.length;
  }

  if (documents.length) {
    for (const chunk of chunked(documents.map(documentPayload), 20)) {
      await upsertWithRetry('documents', chunk);
    }
    await db.documents.bulkPut(documents.map((row) => ({ ...row, dirty: 0, base_updated_at: row.updated_at })));
    pushed += documents.length;
  }

  const characters = (await db.characters.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (characters.length) {
    await pushRows('characters', characters, characterPayload);
    await db.characters.bulkPut(characters.map((row) => ({ ...row, dirty: 0, base_updated_at: row.updated_at })));
    pushed += characters.length;
  }

  const locations = (await db.locations.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (locations.length) {
    await pushRows('locations', locations, locationPayload);
    await db.locations.bulkPut(locations.map((row) => ({ ...row, dirty: 0, base_updated_at: row.updated_at })));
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
    await db.foreshadows.bulkPut(foreshadows.map((row) => ({ ...row, dirty: 0, base_updated_at: row.updated_at })));
    pushed += foreshadows.length;
  }

  const boards = (await db.boards.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (boards.length) {
    await pushRows('boards', boards, boardPayload);
    await db.boards.bulkPut(boards.map((row) => ({ ...row, dirty: 0, base_updated_at: row.updated_at })));
    pushed += boards.length;
  }

  const boardVersions = (await db.boardVersions.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (boardVersions.length) {
    try {
      await pushRows('board_versions', boardVersions, boardVersionPayload);
      await db.boardVersions.bulkPut(boardVersions.map((row) => ({ ...row, dirty: 0 })));
      pushed += boardVersions.length;
    } catch (error) {
      failures.push(`board_versions: ${error instanceof Error ? error.message : String(error)}`);
    }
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
    try {
      await pushRows('writing_logs', logs, logPayload);
      await db.writingLogs.bulkPut(logs.map((row) => ({ ...row, dirty: 0 })));
      pushed += logs.length;
    } catch (error) {
      failures.push(`writing_logs: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  // 以下表单独失败时记录原因并继续，最后统一汇报，避免一张表卡死全部同步。
  const aliases = (await db.characterAliases.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (aliases.length) {
    try {
      await pushRows('character_aliases', aliases, aliasPayload);
      await db.characterAliases.bulkPut(aliases.map((row) => ({ ...row, dirty: 0 })));
      pushed += aliases.length;
    } catch (error) {
      failures.push(`character_aliases: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const relationships = (await db.relationships.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (relationships.length) {
    try {
      const types = new Map<string, { id: string; project_id: string; owner_id: string; category: string }>();
      for (const row of relationships) {
        const category = row.category_ct ?? 'other';
        const id = relationshipTypeId(row.project_id, category);
        types.set(id, { id, project_id: row.project_id, owner_id: row.owner_id, category });
      }
      await upsertWithRetry(
        'relationship_types',
        [...types.values()].map((type) => ({
          id: type.id,
          project_id: type.project_id,
          owner_id: type.owner_id,
          label_ct: type.category,
          category_ct: type.category,
          is_directed: true,
          updated_at: new Date().toISOString(),
        })),
      );
      await pushRows('relationships', relationships, relationshipPayload);
      await db.relationships.bulkPut(relationships.map((row) => ({ ...row, dirty: 0, base_updated_at: row.updated_at })));
      pushed += relationships.length;
    } catch (error) {
      failures.push(`relationships: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const planItems = (await db.writingPlanItems.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (planItems.length) {
    try {
      await pushRows('writing_plan_items', planItems, planItemPayload);
      await db.writingPlanItems.bulkPut(planItems.map((row) => ({ ...row, dirty: 0 })));
      pushed += planItems.length;
    } catch (error) {
      failures.push(`writing_plan_items: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const projectLinks = (await db.projectLinks.where('owner_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (projectLinks.length) {
    try {
      await pushRows('project_links', projectLinks, projectLinkPayload);
      await db.projectLinks.bulkPut(projectLinks.map((row) => ({ ...row, dirty: 0 })));
      pushed += projectLinks.length;
    } catch (error) {
      failures.push(`project_links: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const usages = (await db.inspirationUsages.where('user_id').equals(ownerId).toArray()).filter((row) => row.dirty === 1);
  if (usages.length) {
    try {
      await pushRows('inspiration_usages', usages, usagePayload);
      await db.inspirationUsages.bulkPut(usages.map((row) => ({ ...row, dirty: 0 })));
      pushed += usages.length;
    } catch (error) {
      failures.push(`inspiration_usages: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (failures.length) throw new Error(failures.join('；'));
  return pushed;
}

let pushTimer: number | null = null;

export function schedulePush(
  ownerId: string,
  onDone?: () => void,
  onError?: (error: Error) => void,
): void {
  if (pushTimer) window.clearTimeout(pushTimer);
  pushTimer = window.setTimeout(async () => {
    try {
      await pushDirty(ownerId);
      onDone?.();
    } catch (error) {
      onError?.(error instanceof Error ? error : new Error(String(error)));
    }
  }, 900);
}

import { db, type LocalDocument } from '@/lib/db';
import { decryptJson, decryptText, encryptJson, encryptText, uuid } from '@/lib/crypto';
import { getSupabase } from '@/lib/supabase/client';
import { countWords } from '@/lib/text/wordCount';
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

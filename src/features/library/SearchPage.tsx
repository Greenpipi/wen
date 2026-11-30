import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Anchor, FileText, Lightbulb, MapPin, Replace, Search, UserRound } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import { useVault } from '@/features/auth/VaultContext';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import {
  decryptDocumentTitles,
  listDocumentRows,
  listProjects,
  loadDocument,
  saveDocumentContent,
} from '@/lib/db/repo';
import { replaceHtmlText, replaceMetaText, replacePlainText } from '@/lib/text/replace';
import {
  listCharacters,
  listForeshadows,
  listInspirations,
  listLocations,
  type DecryptedCharacter,
  type DecryptedForeshadow,
  type DecryptedInspiration,
  type DecryptedLocation,
} from '@/lib/db/library';
import { EmptyState, ModuleBody, ModuleHeader } from '@/features/library/LibraryUI';

interface DocHit {
  id: string;
  title: string;
  snippet: string;
}

interface CrossHit {
  kind: 'doc' | 'character' | 'location' | 'foreshadow';
  id: string;
  title: string;
  snippet: string;
}

interface CrossGroup {
  projectId: string;
  projectTitle: string;
  hits: CrossHit[];
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function makeSnippet(text: string, query: string): string {
  const index = text.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) return text.slice(0, 80);
  const start = Math.max(0, index - 30);
  const end = Math.min(text.length, index + query.length + 50);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

function Highlight({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>;
  const index = text.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, index)}
      <mark className="rounded bg-[#f6e7b8] px-0.5 text-ink">{text.slice(index, index + query.length)}</mark>
      {text.slice(index + query.length)}
    </>
  );
}

export function SearchPage() {
  const { project, docs, key, ideasCryptoKey, selectDoc, metadataConfig, reloadDocs, markSyncing, renameDoc } =
    useWorkspace();
  const { ownerId } = useAuth();
  const { mk, getProjectKey } = useVault();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [replacing, setReplacing] = useState(false);
  const [replaceNotice, setReplaceNotice] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [docHits, setDocHits] = useState<DocHit[]>([]);
  const [crossGroups, setCrossGroups] = useState<CrossGroup[]>([]);
  const [crossBusy, setCrossBusy] = useState(false);
  const crossCacheRef = useRef<Map<string, { id: string; title: string; plain: string }[]>>(new Map());
  const crossLibraryCacheRef = useRef<
    Map<
      string,
      {
        characters: { id: string; text: string; name: string }[];
        locations: { id: string; text: string; name: string }[];
        foreshadows: { id: string; text: string; title: string }[];
      }
    >
  >(new Map());
  const [characters, setCharacters] = useState<DecryptedCharacter[]>([]);
  const [locations, setLocations] = useState<DecryptedLocation[]>([]);
  const [foreshadows, setForeshadows] = useState<DecryptedForeshadow[]>([]);
  const [ideas, setIdeas] = useState<DecryptedInspiration[]>([]);

  useEffect(() => {
    let active = true;
    if (!key || !project) return;
    (async () => {
      const [c, l, f] = await Promise.all([
        listCharacters(key, project.id),
        listLocations(key, project.id),
        listForeshadows(key, project.id),
      ]);
      if (active) {
        setCharacters(c);
        setLocations(l);
        setForeshadows(f);
      }
    })();
    return () => {
      active = false;
    };
  }, [key, project]);

  useEffect(() => {
    let active = true;
    if (!ideasCryptoKey) return;
    (async () => {
      const next = await listInspirations(ideasCryptoKey, ownerId);
      if (active) setIdeas(next);
    })();
    return () => {
      active = false;
    };
  }, [ideasCryptoKey, ownerId]);

  useEffect(() => {
    let active = true;
    const q = query.trim();
    if (!key || !q) {
      setDocHits([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      const hits: DocHit[] = [];
      for (const doc of docs) {
        const loaded = await loadDocument(key, doc.id);
        const plain = stripHtml(loaded?.content ?? '');
        const meta = loaded?.meta ?? {};
        const labelText = metadataConfig.labels.find((option) => option.value === meta.label)?.label ?? meta.label ?? '';
        const statusText =
          metadataConfig.statuses.find((option) => option.value === meta.status)?.label ?? meta.status ?? '';
        const customText = Object.entries(meta.custom ?? {})
          .map(([id, value]) => {
            const def = metadataConfig.customFields.find((field) => field.id === id);
            return `${def?.name ?? ''} ${String(value)}`;
          })
          .join(' ');
        const metaText = [labelText, statusText, meta.synopsis, ...(meta.tags ?? []), customText]
          .filter(Boolean)
          .join(' ');
        const haystack = `${doc.title} ${plain} ${metaText}`;
        if (haystack.toLowerCase().includes(q.toLowerCase())) {
          hits.push({ id: doc.id, title: doc.title, snippet: makeSnippet(plain, q) });
        }
      }
      if (active) setDocHits(hits);
    }, 260);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, docs, key, metadataConfig, refreshTick]);

  // 跨作品检索：逐个作品解密标题与正文，在本机完成匹配
  useEffect(() => {
    let active = true;
    const q = query.trim();
    if (!mk || !q) {
      setCrossGroups([]);
      setCrossBusy(false);
      return;
    }
    setCrossBusy(true);
    const timer = window.setTimeout(async () => {
      const all = await listProjects(mk, ownerId);
      const lower = q.toLowerCase();
      const groups: CrossGroup[] = [];
      for (const proj of all) {
        if (proj.id === project?.id) continue;
        let plainDocs = crossCacheRef.current.get(proj.id);
        if (!plainDocs) {
          const projKey = await getProjectKey(proj.id);
          const rows = (await listDocumentRows(proj.id)).filter((row) => row.type !== 'part');
          const titles = await decryptDocumentTitles(projKey, rows.map((row) => row.id));
          const loaded: { id: string; title: string; plain: string }[] = [];
          for (const row of rows) {
            const content = await loadDocument(projKey, row.id);
            loaded.push({
              id: row.id,
              title: titles.get(row.id) || '未命名',
              plain: stripHtml(content?.content ?? ''),
            });
          }
          plainDocs = loaded;
          crossCacheRef.current.set(proj.id, loaded);
        }
        let library = crossLibraryCacheRef.current.get(proj.id);
        if (!library) {
          const projKey = await getProjectKey(proj.id);
          const [chars, locs, fores] = await Promise.all([
            listCharacters(projKey, proj.id),
            listLocations(projKey, proj.id),
            listForeshadows(projKey, proj.id),
          ]);
          library = {
            characters: chars.map((item) => ({
              id: item.id,
              name: item.name,
              text: `${item.name} ${item.profile.identity ?? ''} ${item.profile.notes ?? ''}`,
            })),
            locations: locs.map((item) => ({
              id: item.id,
              name: item.name,
              text: `${item.name} ${item.profile.description ?? ''} ${item.profile.notes ?? ''}`,
            })),
            foreshadows: fores.map((item) => ({
              id: item.id,
              title: item.title,
              text: `${item.title} ${item.description}`,
            })),
          };
          crossLibraryCacheRef.current.set(proj.id, library);
        }
        const hits: CrossHit[] = [];
        for (const doc of plainDocs) {
          if (!`${doc.title} ${doc.plain}`.toLowerCase().includes(lower)) continue;
          hits.push({ kind: 'doc', id: doc.id, title: doc.title, snippet: makeSnippet(doc.plain, q) });
          if (hits.length >= 20) break;
        }
        for (const item of library.characters) {
          if (hits.length >= 20 || !item.text.toLowerCase().includes(lower)) continue;
          hits.push({ kind: 'character', id: item.id, title: item.name, snippet: makeSnippet(item.text, q) });
        }
        for (const item of library.locations) {
          if (hits.length >= 20 || !item.text.toLowerCase().includes(lower)) continue;
          hits.push({ kind: 'location', id: item.id, title: item.name, snippet: makeSnippet(item.text, q) });
        }
        for (const item of library.foreshadows) {
          if (hits.length >= 20 || !item.text.toLowerCase().includes(lower)) continue;
          hits.push({ kind: 'foreshadow', id: item.id, title: item.title, snippet: makeSnippet(item.text, q) });
        }
        if (hits.length) groups.push({ projectId: proj.id, projectTitle: proj.title, hits });
        if (groups.length >= 8) break;
      }
      if (!active) return;
      setCrossGroups(groups);
      setCrossBusy(false);
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, mk, ownerId, project?.id, getProjectKey]);

  const q = query.trim();
  const lower = q.toLowerCase();
  const charHits = useMemo(
    () => (q ? characters.filter((row) => `${row.name} ${row.profile.identity ?? ''} ${row.profile.notes ?? ''}`.toLowerCase().includes(lower)) : []),
    [characters, q, lower],
  );
  const locHits = useMemo(
    () => (q ? locations.filter((row) => `${row.name} ${row.profile.description ?? ''} ${row.profile.notes ?? ''}`.toLowerCase().includes(lower)) : []),
    [locations, q, lower],
  );
  const fsHits = useMemo(
    () => (q ? foreshadows.filter((row) => `${row.title} ${row.description}`.toLowerCase().includes(lower)) : []),
    [foreshadows, q, lower],
  );
  const ideaHits = useMemo(
    () => (q ? ideas.filter((row) => `${row.title} ${row.body}`.toLowerCase().includes(lower)) : []),
    [ideas, q, lower],
  );

  const crossTotal = crossGroups.reduce((sum, group) => sum + group.hits.length, 0);
  const total = docHits.length + charHits.length + locHits.length + fsHits.length + ideaHits.length + crossTotal;
  const canReplace = Boolean(q) && docHits.length > 0 && !replacing;

  const handleReplaceAll = async () => {
    if (!key || !q || !canReplace) return;
    const ok = await confirm({
      title: '全部替换',
      description: `将本作品文档中的「${q}」全部替换为「${replacement || '空'}」。范围包括正文、标题以及描述、标签等元数据，替换后可在版本历史中恢复。`,
      confirmLabel: '全部替换',
    });
    if (!ok) return;
    setReplacing(true);
    setReplaceNotice(null);
    let totalCount = 0;
    let changedDocs = 0;
    try {
      for (const doc of docs) {
        const loaded = await loadDocument(key, doc.id);
        if (!loaded) continue;
        const content = replaceHtmlText(loaded.content, q, replacement);
        const meta = replaceMetaText(loaded.meta, q, replacement);
        const title = replacePlainText(loaded.title, q, replacement);
        const titleCount = title.count > 0 && title.text.trim() && title.text !== loaded.title ? title.count : 0;
        if (content.count === 0 && meta.count === 0 && titleCount === 0) continue;
        if (titleCount > 0) await renameDoc(doc.id, title.text);
        if (content.count > 0 || meta.count > 0) {
          await saveDocumentContent(key, { id: doc.id, content: content.html, meta: meta.meta });
        }
        totalCount += content.count + meta.count + titleCount;
        changedDocs += 1;
      }
      if (changedDocs > 0) {
        await reloadDocs();
        markSyncing();
        setRefreshTick((tick) => tick + 1);
        setReplaceNotice(`已在 ${changedDocs} 篇文档中替换 ${totalCount} 处。`);
      } else {
        setReplaceNotice('没有可替换的内容。');
      }
    } catch {
      setReplaceNotice('替换失败，请稍后重试。');
    } finally {
      setReplacing(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <ModuleHeader title="搜索" subtitle={project ? `${project.title} · 跨作品本地检索` : undefined} />
      <ModuleBody>
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input
            autoFocus
            className="input h-11 pl-9 text-[14px]"
            placeholder="搜索正文、标签、状态、摘要、自定义字段、人物、地点…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setReplaceNotice(null);
            }}
          />
        </div>

        {q && (
          <div className="mt-2">
            <div className="flex items-center gap-2">
              <input
                className="input h-9 flex-1 text-[13px]"
                placeholder={`将「${q}」替换为…（留空即删除）`}
                value={replacement}
                disabled={replacing}
                onChange={(event) => {
                  setReplacement(event.target.value);
                  setReplaceNotice(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void handleReplaceAll();
                }}
              />
              <button
                type="button"
                className="btn h-9 shrink-0 px-3 text-[12px]"
                disabled={!canReplace}
                onClick={() => void handleReplaceAll()}
              >
                <Replace size={13} />
                {replacing ? '替换中…' : '全部替换'}
              </button>
            </div>
            {replaceNotice ? (
              <p className="mt-1.5 text-[11px] text-muted">{replaceNotice}</p>
            ) : (
              <p className="mt-1.5 text-[11px] text-faint">
                {docHits.length > 0
                  ? '仅替换当前作品的正文、标题与元数据中的匹配文字。'
                  : q
                    ? '正文中没有可替换的结果，可先调整关键词。'
                    : ''}
              </p>
            )}
          </div>
        )}

        {!q ? (
          <EmptyState
            icon={<Search size={20} />}
            title="搜索你的作品"
            hint="所有检索都在本机解密后进行，不会把关键词或正文发送到服务器。"
          />
        ) : total === 0 ? (
          <div className="mt-8 text-center text-[12px] text-faint">
            {crossBusy ? '正在搜索其他作品…' : `没有找到与「${q}」相关的内容。`}
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            {docHits.length > 0 && (
              <section>
                <h2 className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">正文 · {docHits.length}</h2>
                <div className="space-y-1.5">
                  {docHits.map((hit) => (
                    <button
                      key={hit.id}
                      type="button"
                      onClick={() => selectDoc(hit.id)}
                      className="flex w-full items-start gap-2 rounded-md border border-line bg-white px-3 py-2 text-left hover:border-line-strong"
                    >
                      <FileText size={14} className="mt-0.5 shrink-0 text-[#8a8378]" />
                      <span className="min-w-0">
                        <span className="block text-[13px] text-ink">{hit.title}</span>
                        <span className="mt-0.5 block text-[11px] leading-5 text-muted">
                          <Highlight text={hit.snippet} query={q} />
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {charHits.length > 0 && (
              <section>
                <h2 className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">人物 · {charHits.length}</h2>
                <div className="space-y-1.5">
                  {charHits.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => project && navigate(`/p/${project.id}/x/characters`)}
                      className="flex w-full items-center gap-2 rounded-md border border-line bg-white px-3 py-2 text-left text-[13px] hover:border-line-strong"
                    >
                      <UserRound size={14} className="shrink-0 text-[#8a8378]" />
                      <Highlight text={item.name} query={q} />
                      {item.profile.identity && <span className="truncate text-[11px] text-faint">{item.profile.identity}</span>}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {locHits.length > 0 && (
              <section>
                <h2 className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">地点 · {locHits.length}</h2>
                <div className="space-y-1.5">
                  {locHits.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => project && navigate(`/p/${project.id}/x/locations`)}
                      className="flex w-full items-center gap-2 rounded-md border border-line bg-white px-3 py-2 text-left text-[13px] hover:border-line-strong"
                    >
                      <MapPin size={14} className="shrink-0 text-[#8a8378]" />
                      <Highlight text={item.name} query={q} />
                      {item.profile.type && <span className="truncate text-[11px] text-faint">{item.profile.type}</span>}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {fsHits.length > 0 && (
              <section>
                <h2 className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">伏笔 · {fsHits.length}</h2>
                <div className="space-y-1.5">
                  {fsHits.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => project && navigate(`/p/${project.id}/x/foreshadows`)}
                      className="flex w-full items-center gap-2 rounded-md border border-line bg-white px-3 py-2 text-left text-[13px] hover:border-line-strong"
                    >
                      <Anchor size={14} className="shrink-0 text-[#8a8378]" />
                      <Highlight text={item.title} query={q} />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {ideaHits.length > 0 && (
              <section>
                <h2 className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">灵感 · {ideaHits.length}</h2>
                <div className="space-y-1.5">
                  {ideaHits.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => project && navigate(`/p/${project.id}/x/inspirations`)}
                      className="flex w-full items-start gap-2 rounded-md border border-line bg-white px-3 py-2 text-left hover:border-line-strong"
                    >
                      <Lightbulb size={14} className="mt-0.5 shrink-0 text-[#c2a45a]" />
                      <span className="min-w-0">
                        <span className="block text-[13px] text-ink">
                          <Highlight text={item.title} query={q} />
                        </span>
                        {item.body && (
                          <span className="mt-0.5 block text-[11px] leading-5 text-muted">
                            <Highlight text={makeSnippet(item.body, q)} query={q} />
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {crossGroups.length > 0 && (
              <section>
                <h2 className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">
                  其他作品 · {crossTotal}
                </h2>
                <div className="space-y-3">
                  {crossGroups.map((group) => (
                    <div key={group.projectId}>
                      <div className="mb-1 px-1 text-[11px] text-muted">{group.projectTitle}</div>
                      <div className="space-y-1.5">
                        {group.hits.map((hit) => {
                          const target =
                            hit.kind === 'doc'
                              ? `/p/${group.projectId}/d/${hit.id}`
                              : hit.kind === 'character'
                                ? `/p/${group.projectId}/x/characters`
                                : hit.kind === 'location'
                                  ? `/p/${group.projectId}/x/locations`
                                  : `/p/${group.projectId}/x/foreshadows`;
                          const kindLabel =
                            hit.kind === 'doc'
                              ? '正文'
                              : hit.kind === 'character'
                                ? '人物'
                                : hit.kind === 'location'
                                  ? '地点'
                                  : '伏笔';
                          const Icon =
                            hit.kind === 'doc'
                              ? FileText
                              : hit.kind === 'character'
                                ? UserRound
                                : hit.kind === 'location'
                                  ? MapPin
                                  : Anchor;
                          return (
                            <button
                              key={`${group.projectId}-${hit.kind}-${hit.id}`}
                              type="button"
                              onClick={() => navigate(target)}
                              className="flex w-full items-start gap-2 rounded-md border border-line bg-white px-3 py-2 text-left hover:border-line-strong"
                            >
                              <Icon size={14} className="mt-0.5 shrink-0 text-[#8a8378]" />
                              <span className="min-w-0">
                                <span className="block text-[13px] text-ink">
                                  <span className="mr-1.5 rounded bg-[#f2f0ec] px-1 py-0.5 text-[9px] text-muted">{kindLabel}</span>
                                  {hit.title}
                                </span>
                                <span className="mt-0.5 block text-[11px] leading-5 text-muted">
                                  <Highlight text={hit.snippet} query={q} />
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {crossBusy && crossGroups.length === 0 && (
              <p className="text-[11px] text-faint">正在搜索其他作品…</p>
            )}
          </div>
        )}
      </ModuleBody>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ClipboardList, ListTree, Repeat } from 'lucide-react';
import clsx from 'clsx';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { loadDocument } from '@/lib/db/repo';
import { listAnnotations, listForeshadows } from '@/lib/db/library';
import { ModuleBody, ModuleHeader } from '@/features/library/LibraryUI';

interface OutlineRow {
  id: string;
  title: string;
  type: string;
  wordCount: number;
  synopsis: string;
  goal: string;
  conflict: string;
  outcome: string;
  noteCount: number;
  content: string;
}

export function ChecksPage() {
  const { project, docs, key, selectDoc } = useWorkspace();
  const navigate = useNavigate();
  const [rows, setRows] = useState<OutlineRow[]>([]);
  const [openPatches, setOpenPatches] = useState(0);
  const [plantedForeshadows, setPlantedForeshadows] = useState(0);
  const [scanning, setScanning] = useState(true);

  useEffect(() => {
    let active = true;
    if (!key || !project) return;
    (async () => {
      setScanning(true);
      const [annotations, foreshadows] = await Promise.all([
        listAnnotations(key, project.id),
        listForeshadows(key, project.id),
      ]);
      const next: OutlineRow[] = [];
      for (const doc of docs) {
        if (doc.type === 'part') continue;
        const loaded = await loadDocument(key, doc.id);
        const meta = loaded?.meta ?? {};
        next.push({
          id: doc.id,
          title: doc.title,
          type: doc.type,
          wordCount: doc.wordCount,
          synopsis: meta.synopsis ?? '',
          goal: meta.sceneGoal ?? '',
          conflict: meta.sceneConflict ?? '',
          outcome: meta.sceneOutcome ?? '',
          noteCount: annotations.filter((item) => item.documentId === doc.id).length,
          content: loaded?.content ?? '',
        });
      }
      if (!active) return;
      setRows(next);
      setOpenPatches(annotations.filter((item) => item.kind === 'patch' && item.status === 'open').length);
      setPlantedForeshadows(foreshadows.filter((item) => item.status === 'planted').length);
      setScanning(false);
    })();
    return () => {
      active = false;
    };
  }, [key, project, docs]);

  const issues = useMemo(() => {
    const list: { id: string; level: 'error' | 'warn'; text: string; docId?: string }[] = [];
    const titles = new Map<string, number>();
    for (const row of rows) titles.set(row.title, (titles.get(row.title) ?? 0) + 1);
    for (const row of rows) {
      if (!row.title.trim() || row.title === '未命名') list.push({ id: `t-${row.id}`, level: 'error', text: '章节没有标题', docId: row.id });
      if (row.wordCount === 0) list.push({ id: `w-${row.id}`, level: 'error', text: `「${row.title}」还是空的`, docId: row.id });
      if ((titles.get(row.title) ?? 0) > 1) list.push({ id: `d-${row.id}`, level: 'warn', text: `标题重复：「${row.title}」`, docId: row.id });
      if (!row.synopsis) list.push({ id: `s-${row.id}`, level: 'warn', text: `「${row.title}」缺少场景摘要`, docId: row.id });
      if (!row.goal || !row.conflict || !row.outcome) list.push({ id: `c-${row.id}`, level: 'warn', text: `「${row.title}」场景卡不完整`, docId: row.id });
    }
    if (openPatches > 0) list.push({ id: 'patches', level: 'warn', text: `还有 ${openPatches} 条补丁未处理` });
    if (plantedForeshadows > 0) list.push({ id: 'foreshadow', level: 'warn', text: `还有 ${plantedForeshadows} 条伏笔未回收` });
    return list;
  }, [rows, openPatches, plantedForeshadows]);

  const repetition = useMemo(() => {
    const segmentMap = new Map<string, { count: number; docs: Set<string> }>();
    const phraseMap = new Map<string, number>();
    const runMap = new Map<string, number>();
    const suspicious = new Set('的了是在和就不都也我你他她它这那地得着过很又还');
    for (const row of rows) {
      const parsed = new DOMParser().parseFromString(row.content || '', 'text/html');
      const text = (parsed.body.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      for (const raw of text.split(/[。！？!?…；;\n]/)) {
        const segment = raw.trim().replace(/^[“”"'‘’「」『』（）()]+|[“”"'‘’「」『』（）()]+$/g, '');
        if (segment.length < 8) continue;
        const entry = segmentMap.get(segment) ?? { count: 0, docs: new Set<string>() };
        entry.count += 1;
        entry.docs.add(row.id);
        segmentMap.set(segment, entry);
      }
      for (let i = 0; i + 4 <= text.length; i += 1) {
        const gram = text.slice(i, i + 4);
        if (!/^[\u4e00-\u9fa5]{4}$/.test(gram)) continue;
        phraseMap.set(gram, (phraseMap.get(gram) ?? 0) + 1);
      }
      const runRegex = /([\u4e00-\u9fa5])\1/g;
      let match: RegExpExecArray | null;
      while ((match = runRegex.exec(text))) {
        if (!suspicious.has(match[1])) continue;
        runMap.set(match[0], (runMap.get(match[0]) ?? 0) + 1);
      }
    }
    const titleOf = new Map(rows.map((row) => [row.id, row.title]));
    const repeatedSegments = [...segmentMap.entries()]
      .filter(([, value]) => value.count >= 2)
      .map(([text, value]) => ({
        text,
        count: value.count,
        docs: [...value.docs].map((id) => titleOf.get(id) ?? '').filter(Boolean),
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
    const phrases = [...phraseMap.entries()]
      .filter(([gram, count]) => count >= 6 && ![...gram].every((ch) => suspicious.has(ch)))
      .map(([text, count]) => ({ text, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);
    const charRuns = [...runMap.entries()]
      .filter(([, count]) => count >= 2)
      .map(([text, count]) => ({ text, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
    return { repeatedSegments, phrases, charRuns };
  }, [rows]);

  const totalWords = rows.reduce((sum, row) => sum + row.wordCount, 0);
  const errorCount = issues.filter((item) => item.level === 'error').length;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <ModuleHeader
        title="体检"
        subtitle={project ? `${project.title} · 反向大纲与连续性` : undefined}
      />
      <ModuleBody>
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-lg border border-line bg-white px-4 py-3">
            <div className="text-[11px] text-faint">章节 / 场景</div>
            <div className="mt-1 font-serif text-[22px] text-ink">{rows.length}</div>
          </div>
          <div className="rounded-lg border border-line bg-white px-4 py-3">
            <div className="text-[11px] text-faint">全书字数</div>
            <div className="mt-1 font-serif text-[22px] text-ink">{totalWords.toLocaleString('zh-CN')}</div>
          </div>
          <div className="rounded-lg border border-line bg-white px-4 py-3">
            <div className="text-[11px] text-faint">硬性问题</div>
            <div className={clsx('mt-1 font-serif text-[22px]', errorCount ? 'text-danger' : 'text-ink')}>{errorCount}</div>
          </div>
        </div>

        <section className="mt-4 rounded-lg border border-line bg-white p-4">
          <h2 className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink">
            <AlertTriangle size={14} className="text-[#a07a4a]" /> 连续性与完整性
          </h2>
          {scanning ? (
            <p className="text-[12px] text-faint">正在检查…</p>
          ) : issues.length === 0 ? (
            <p className="inline-flex items-center gap-1.5 text-[12px] text-[#3f7d5c]">
              <CheckCircle2 size={14} /> 没有发现明显问题。
            </p>
          ) : (
            <div className="space-y-1">
              {issues.map((issue) => {
                const section = issue.id === 'patches' ? 'patches' : issue.id === 'foreshadow' ? 'foreshadows' : null;
                return (
                  <button
                    key={issue.id}
                    type="button"
                    disabled={!issue.docId && !section}
                    onClick={() => {
                      if (issue.docId) selectDoc(issue.docId);
                      else if (section && project) navigate(`/p/${project.id}/x/${section}`);
                    }}
                    className={clsx(
                      'flex w-full items-center gap-2 rounded-md border border-line bg-[#fbfaf8] px-2.5 py-1.5 text-left text-[12px]',
                      (issue.docId || section) && 'hover:border-line-strong',
                    )}
                  >
                    <span className={clsx('h-1.5 w-1.5 rounded-full', issue.level === 'error' ? 'bg-danger' : 'bg-[#c2a45a]')} />
                    <span className="min-w-0 flex-1 truncate text-muted">{issue.text}</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="mt-4 rounded-lg border border-line bg-white p-4">
          <h2 className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink">
            <Repeat size={14} className="text-[#8a8378]" /> 重复与口头禅
          </h2>
          {scanning ? (
            <p className="text-[12px] text-faint">正在扫描…</p>
          ) : (
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <div className="mb-1.5 text-[11px] font-medium text-muted">重复句段</div>
                {repetition.repeatedSegments.length ? (
                  <div className="space-y-1">
                    {repetition.repeatedSegments.map((item) => (
                      <div key={item.text} className="rounded-md border border-line bg-[#fbfaf8] px-2.5 py-1.5 text-[11px]">
                        <div className="line-clamp-2 break-all text-ink">{item.text}</div>
                        <div className="mt-0.5 text-[10px] text-faint">
                          ×{item.count}
                          {item.docs.length ? ` · ${item.docs.slice(0, 2).join('、')}` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-faint">没有发现整句重复。</p>
                )}
              </div>
              <div>
                <div className="mb-1.5 text-[11px] font-medium text-muted">高频四字短语</div>
                {repetition.phrases.length ? (
                  <div className="flex flex-wrap gap-1">
                    {repetition.phrases.map((item) => (
                      <span key={item.text} className="rounded border border-line bg-[#fbfaf8] px-1.5 py-0.5 text-[11px] text-ink">
                        {item.text}
                        <span className="ml-1 text-[10px] text-faint">×{item.count}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-faint">没有明显的高频短语。</p>
                )}
              </div>
              <div>
                <div className="mb-1.5 text-[11px] font-medium text-muted">疑似重复字</div>
                {repetition.charRuns.length ? (
                  <div className="flex flex-wrap gap-1">
                    {repetition.charRuns.map((item) => (
                      <span key={item.text} className="rounded border border-line bg-[#fbfaf8] px-1.5 py-0.5 text-[11px] text-ink">
                        {item.text}
                        <span className="ml-1 text-[10px] text-faint">×{item.count}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-faint">没有发现「的的、了了」这类重复字。</p>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="mt-4 rounded-lg border border-line bg-white p-4">
          <h2 className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink">
            <ListTree size={14} className="text-[#8a8378]" /> 反向大纲
          </h2>
          {rows.length === 0 ? (
            <p className="text-[12px] text-faint">还没有章节。</p>
          ) : (
            <div className="space-y-1.5">
              {rows.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => selectDoc(row.id)}
                  className="block w-full rounded-md border border-line px-3 py-2 text-left hover:border-line-strong"
                >
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] text-ink">{row.title}</span>
                    <span className="ml-auto shrink-0 text-[10px] text-faint">{row.wordCount.toLocaleString('zh-CN')} 字</span>
                  </div>
                  <div className="mt-0.5 text-[11px] leading-5 text-muted">
                    {row.synopsis || '（无摘要）'}
                    {row.goal || row.conflict || row.outcome ? (
                      <span className="text-faint"> · {[row.goal, row.conflict, row.outcome].filter(Boolean).join(' → ')}</span>
                    ) : null}
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="mt-4 rounded-lg border border-line bg-white p-4">
          <h2 className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-ink">
            <ClipboardList size={14} className="text-[#8a8378]" /> 发布检查清单
          </h2>
          <div className="space-y-1.5">
            {[
              { ok: Boolean(project?.title), text: '作品有标题' },
              { ok: rows.length > 0, text: '至少有一个章节' },
              { ok: errorCount === 0, text: '没有空章节 / 缺标题' },
              { ok: openPatches === 0, text: '补丁已处理完' },
              { ok: plantedForeshadows === 0, text: '伏笔已回收或标记放弃' },
            ].map((item) => (
              <div key={item.text} className="flex items-center gap-2 text-[12px]">
                {item.ok ? (
                  <CheckCircle2 size={13} className="text-[#3f7d5c]" />
                ) : (
                  <AlertTriangle size={13} className="text-[#c2a45a]" />
                )}
                <span className="text-muted">{item.text}</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[10px] leading-4 text-faint">导出前记得在 AO3 填写标题、摘要、tags、warnings 与字数。</p>
        </section>
      </ModuleBody>
    </div>
  );
}

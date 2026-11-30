import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Clock } from 'lucide-react';
import clsx from 'clsx';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { loadDocument } from '@/lib/db/repo';
import { listCharacters, listForeshadows, listRelationships, type DecryptedForeshadow } from '@/lib/db/library';
import { Pill } from '@/features/library/LibraryUI';

interface TimelineRow {
  id: string;
  title: string;
  type: string;
  wordCount: number;
  storyTime: string;
  pov: string;
}

function importanceClass(importance: DecryptedForeshadow['importance'], paid: boolean): string {
  if (paid) return 'bg-[#eef6f1] text-ok';
  if (importance === 'high') return 'bg-[#fbeeeb] text-danger';
  if (importance === 'low') return 'bg-[#f2f0ec] text-muted';
  return 'bg-[#fbf3e6] text-[#8a6420]';
}

export function TimelineView() {
  const { project, docs, key, selectDoc } = useWorkspace();
  const [rows, setRows] = useState<TimelineRow[]>([]);
  const [relations, setRelations] = useState<{ id: string; label: string; from: string; to: string }[]>([]);
  const [foreshadows, setForeshadows] = useState<DecryptedForeshadow[]>([]);
  const [mode, setMode] = useState<'narrative' | 'story'>('narrative');
  const [audience, setAudience] = useState<'author' | 'reader'>('author');

  useEffect(() => {
    let active = true;
    if (!key || !project) return;
    (async () => {
      const [characters, fores] = await Promise.all([
        listCharacters(key, project.id),
        listForeshadows(key, project.id),
      ]);
      const nameMap = new Map(characters.map((item) => [item.id, item.name]));
      const rels = await listRelationships(key, project.id);
      const timeline: TimelineRow[] = [];
      for (const doc of docs) {
        if (doc.type === 'part') continue;
        const loaded = await loadDocument(key, doc.id);
        const meta = loaded?.meta ?? {};
        timeline.push({
          id: doc.id,
          title: doc.title,
          type: doc.type,
          wordCount: doc.wordCount,
          storyTime: meta.storyTime ?? '',
          pov: meta.povCharacterId ? nameMap.get(meta.povCharacterId) ?? '' : '',
        });
      }
      if (!active) return;
      setRows(timeline);
      setForeshadows(fores);
      setRelations(
        rels.map((rel) => ({
          id: rel.id,
          label: rel.label,
          from: nameMap.get(rel.fromCharacterId) ?? '?',
          to: nameMap.get(rel.toCharacterId) ?? '?',
        })),
      );
    })();
    return () => {
      active = false;
    };
  }, [key, project, docs]);

  // 故事时间：有标记的按时间升序排在前面，未标时间的接在末尾
  const ordered = useMemo(() => {
    if (mode === 'narrative') return rows;
    return [...rows].sort((a, b) => {
      if (!a.storyTime && !b.storyTime) return 0;
      if (!a.storyTime) return 1;
      if (!b.storyTime) return -1;
      return a.storyTime.localeCompare(b.storyTime, 'zh-CN', { numeric: true });
    });
  }, [rows, mode]);

  // 伏笔同时挂到「埋设章」和「计划回收章」，两处都能在时间线上看到
  function badgesFor(id: string) {
    const badges: { key: string; item: DecryptedForeshadow; phase: 'planted' | 'payoff' }[] = [];
    for (const item of foreshadows) {
      if (audience === 'reader' && item.status !== 'paid_off') continue;
      if (item.plantedDocumentId === id) badges.push({ key: `p-${item.id}`, item, phase: 'planted' });
      if (item.plannedPayoffDocumentId === id) badges.push({ key: `y-${item.id}`, item, phase: 'payoff' });
    }
    return badges;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-5 py-2.5">
        <Pill active={mode === 'narrative'} onClick={() => setMode('narrative')}>
          叙事顺序
        </Pill>
        <Pill active={mode === 'story'} onClick={() => setMode('story')}>
          故事时间
        </Pill>
        <span className="mx-1 h-4 w-px bg-line" />
        <Pill active={audience === 'author'} onClick={() => setAudience('author')}>
          作者视角
        </Pill>
        <Pill active={audience === 'reader'} onClick={() => setAudience('reader')}>
          读者视角
        </Pill>
        <span className="ml-auto text-[10px] text-faint">
          {audience === 'reader' ? '读者视角会隐藏尚未回收的伏笔' : '按目录顺序 / 故事时间对照阅读'}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1100px] px-6 py-6">
          <div className="mb-3 text-[11px] text-faint">
            {mode === 'narrative' ? '按目录顺序排列的叙事时间线' : '按「故事时间」字段升序排列，未标注的排在最后'}
          </div>
          <div className="overflow-x-auto rounded-lg border border-line bg-white p-4">
            <div className="flex min-w-max items-stretch gap-0">
              {ordered.length === 0 && <span className="text-[12px] text-faint">还没有章节。</span>}
              {ordered.map((row, position) => {
                const badges = badgesFor(row.id);
                const narrativeIndex = rows.findIndex((item) => item.id === row.id) + 1;
                return (
                  <div key={row.id} className="flex items-center">
                    <button
                      type="button"
                      onClick={() => selectDoc(row.id)}
                      className="w-[188px] shrink-0 rounded-md border border-line bg-[#fbfaf8] p-3 text-left transition-colors hover:border-line-strong"
                    >
                      <div className="flex items-center gap-1 text-[10px] text-faint">
                        <Clock size={10} />
                        <span className="truncate">{row.storyTime || '未标时间'}</span>
                        {mode === 'story' && <span className="ml-auto shrink-0">#{position + 1}</span>}
                      </div>
                      <div className="mt-1 truncate text-[12px] font-medium text-ink">{row.title}</div>
                      <div className="mt-1 text-[10px] text-faint">
                        叙事第 {narrativeIndex} 篇 · {row.wordCount.toLocaleString('zh-CN')} 字
                        {row.pov ? ` · ${row.pov}` : ''}
                      </div>
                      {badges.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {badges.map(({ key, item, phase }) => (
                            <span
                              key={key}
                              className={clsx(
                                'max-w-full truncate rounded px-1.5 py-0.5 text-[9px]',
                                importanceClass(item.importance, phase === 'payoff' && item.status === 'paid_off'),
                              )}
                              title={item.description}
                            >
                              {phase === 'planted' ? '埋设 · ' : item.status === 'paid_off' ? '已回收 · ' : '回收 · '}
                              {item.title}
                            </span>
                          ))}
                        </div>
                      )}
                    </button>
                    {position < ordered.length - 1 && (
                      <div className="flex w-8 shrink-0 items-center justify-center text-line-strong">
                        <ArrowRight size={12} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-4 rounded-lg border border-line bg-white p-4">
            <div className="mb-2 text-[12px] font-medium text-ink">关系一览</div>
            {relations.length ? (
              <div className="space-y-1">
                {relations.map((rel) => (
                  <div
                    key={rel.id}
                    className="flex items-center gap-2 rounded-md border border-line bg-[#fbfaf8] px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="text-ink">{rel.from}</span>
                    <span className="text-faint">→</span>
                    <span className="text-ink">{rel.to}</span>
                    <span className="text-muted">· {rel.label}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-faint">还没有人物关系。去「人物」里添加。</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { ArrowRight, Clock } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { loadDocument } from '@/lib/db/repo';
import { listCharacters, listRelationships } from '@/lib/db/library';

interface TimelineRow {
  id: string;
  title: string;
  type: string;
  wordCount: number;
  storyTime: string;
  pov: string;
}

export function TimelineView() {
  const { project, docs, key, selectDoc } = useWorkspace();
  const [rows, setRows] = useState<TimelineRow[]>([]);
  const [relations, setRelations] = useState<{ id: string; label: string; from: string; to: string }[]>([]);

  useEffect(() => {
    let active = true;
    if (!key || !project) return;
    (async () => {
      const characters = await listCharacters(key, project.id);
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

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-[1000px] px-6 py-6">
        <div className="mb-3 text-[11px] text-faint">按目录顺序排列的故事时间线</div>
        <div className="overflow-x-auto rounded-lg border border-line bg-white p-4">
          <div className="flex min-w-max items-stretch gap-0">
            {rows.length === 0 && <span className="text-[12px] text-faint">还没有章节。</span>}
            {rows.map((row, index) => (
              <div key={row.id} className="flex items-center">
                <button
                  type="button"
                  onClick={() => selectDoc(row.id)}
                  className="w-[168px] shrink-0 rounded-md border border-line bg-[#fbfaf8] p-3 text-left transition-colors hover:border-line-strong"
                >
                  <div className="flex items-center gap-1 text-[10px] text-faint">
                    <Clock size={10} />
                    <span className="truncate">{row.storyTime || '未标时间'}</span>
                  </div>
                  <div className="mt-1 truncate text-[12px] font-medium text-ink">{row.title}</div>
                  <div className="mt-1 text-[10px] text-faint">
                    {row.wordCount.toLocaleString('zh-CN')} 字{row.pov ? ` · ${row.pov}` : ''}
                  </div>
                </button>
                {index < rows.length - 1 && (
                  <div className="flex w-8 shrink-0 items-center justify-center text-line-strong">
                    <ArrowRight size={12} />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-line bg-white p-4">
          <div className="mb-2 text-[12px] font-medium text-ink">关系一览</div>
          {relations.length ? (
            <div className="space-y-1">
              {relations.map((rel) => (
                <div key={rel.id} className="flex items-center gap-2 rounded-md border border-line bg-[#fbfaf8] px-2.5 py-1.5 text-[11px]">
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
  );
}

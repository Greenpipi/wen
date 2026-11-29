import { useEffect, useMemo, useState } from 'react';
import { Check, Lightbulb, RefreshCw } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import { listInspirations, updateInspiration, type DecryptedInspiration } from '@/lib/db/library';
import { recordInspirationUsage } from '@/lib/db/extras';

export function InspirationsPanel() {
  const { ideasCryptoKey, project, current, markSyncing } = useWorkspace();
  const { ownerId } = useAuth();
  const [ideas, setIdeas] = useState<DecryptedInspiration[]>([]);
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    let active = true;
    if (!ideasCryptoKey) return;
    (async () => {
      const list = await listInspirations(ideasCryptoKey, ownerId);
      if (active) setIdeas(list.filter((item) => item.status === 'active'));
    })();
    return () => {
      active = false;
    };
  }, [ideasCryptoKey, ownerId, current?.id]);

  const ordered = useMemo(() => {
    const projectId = project?.id;
    return [...ideas].sort((a, b) => {
      const aLinked = a.meta.projectId && a.meta.projectId === projectId ? 1 : 0;
      const bLinked = b.meta.projectId && b.meta.projectId === projectId ? 1 : 0;
      if (aLinked !== bLinked) return bLinked - aLinked;
      return b.capturedAt.localeCompare(a.capturedAt);
    });
  }, [ideas, project]);

  const visible = useMemo(() => {
    if (!ordered.length) return [];
    const rotated = [...ordered.slice(offset % ordered.length), ...ordered.slice(0, offset % ordered.length)];
    return rotated.slice(0, 4);
  }, [ordered, offset]);

  async function useIdea(item: DecryptedInspiration) {
    if (!ideasCryptoKey || !current) return;
    await updateInspiration(ideasCryptoKey, item.id, { status: 'completed' });
    await recordInspirationUsage(ideasCryptoKey, {
      inspirationId: item.id,
      userId: ownerId,
      projectId: project?.id ?? null,
      documentId: current.id,
    });
    setIdeas((prev) => prev.filter((row) => row.id !== item.id));
    markSyncing();
  }

  if (!ideas.length) {
    return (
      <div className="mt-5 border-t border-line pt-4">
        <div className="field-label">灵感</div>
        <p className="text-[10px] leading-4 text-faint">还没有未用的灵感。去「灵感堆」随手记一条，写作时这里会按关联推荐。</p>
      </div>
    );
  }

  return (
    <div className="mt-5 border-t border-line pt-4">
      <div className="mb-2 flex items-center justify-between">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink">
          <Lightbulb size={12} className="text-[#c2a45a]" /> 灵感
        </span>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-muted hover:bg-black/5"
          onClick={() => setOffset((value) => value + 1)}
        >
          <RefreshCw size={10} /> 换一批
        </button>
      </div>
      <div className="space-y-1.5">
        {visible.map((item) => (
          <div key={item.id} className="rounded-md border border-line bg-white px-2.5 py-2">
            <div className="text-[11px] leading-5 text-ink">{item.title}</div>
            <div className="mt-1 flex items-center justify-between">
              <span className="truncate text-[9px] text-faint">
                {item.meta.projectTitle ? `@${item.meta.projectTitle}` : '未关联'}
              </span>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[10px] text-[#3f7d5c] hover:bg-black/5"
                onClick={() => void useIdea(item)}
              >
                <Check size={10} /> 用上了
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { BookOpen, ChevronRight, History, Menu, SlidersHorizontal } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { SettingsPopover } from '@/features/settings/SettingsPopover';
import { VersionHistory } from '@/features/workspace/VersionHistory';
import { Tooltip } from '@/components/ui/Tooltip';

const TYPE_LABEL: Record<string, string> = {
  part: '卷',
  chapter: '章',
  scene: '场景',
  note: '笔记',
  research: '资料',
};

export function SaveBadge() {
  const { saveState } = useWorkspace();
  const map = {
    local: { text: '仅本地', color: '#b3ada3' },
    saving: { text: '保存中…', color: '#c2a45a' },
    saved: { text: '已保存', color: '#5c9a78' },
    syncing: { text: '同步中…', color: '#c2a45a' },
    synced: { text: '已同步', color: '#5c9a78' },
    syncError: { text: '同步失败（本地已保存）', color: '#c4553f' },
    error: { text: '保存失败', color: '#c4553f' },
  } as const;
  const item = map[saveState];
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-muted">
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: item.color }} />
      {item.text}
    </span>
  );
}

export function PageHeader({
  onOpenSidebar,
  onOpenProperties,
}: {
  onOpenSidebar: () => void;
  onOpenProperties?: () => void;
}) {
  const { project, current, docs, renameDoc } = useWorkspace();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => {
    setTitle(current?.title ?? '');
  }, [current?.id, current?.title]);

  const parent = docs.find((doc) => doc.id === current?.parentId);

  async function commit() {
    if (!current) return;
    const next = title.trim();
    if (!next || next === current.title) {
      setTitle(current.title);
      return;
    }
    await renameDoc(current.id, next);
  }

  return (
    <div className="relative shrink-0 border-b border-line">
      <div className="mx-auto max-w-[760px] px-6 py-2 md:px-10">
        <div className="page-column flex items-center gap-2">
          <button
            type="button"
            className="rounded p-1 text-muted hover:bg-[#f2f0ec] md:hidden"
            onClick={onOpenSidebar}
            aria-label="打开目录"
          >
            <Menu size={17} />
          </button>
          <div className="flex min-w-0 flex-1 items-center gap-1 text-[11px] text-faint">
            <span className="truncate">{project?.title ?? '作品'}</span>
            {parent && (
              <>
                <ChevronRight size={11} />
                <span className="truncate">{parent.title}</span>
              </>
            )}
            {current && (
              <>
                <ChevronRight size={11} />
                <span className="truncate text-muted">{current.title}</span>
              </>
            )}
          </div>
          <span className="hidden sm:inline-flex">
            <SaveBadge />
          </span>
          {current && (current.type === 'scene' || current.type === 'chapter') && (
            <button
              type="button"
              onClick={() => navigate(`/p/${current.projectId}/x/reading?doc=${current.id}`)}
              className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-1 text-[12px] text-muted hover:bg-[#f2f0ec]"
            >
              <BookOpen size={15} />
              阅读
            </button>
          )}
          {current && (
            <Tooltip label="历史版本">
              <button
                type="button"
                aria-label="历史版本"
                className="rounded p-1 text-muted hover:bg-[#f2f0ec]"
                onClick={() => setHistoryOpen(true)}
              >
                <History size={16} />
              </button>
            </Tooltip>
          )}
          {current && (
            <Tooltip label="场景属性">
              <button
                type="button"
                aria-label="场景属性"
                className="rounded p-1 text-muted hover:bg-[#f2f0ec] lg:hidden"
                onClick={onOpenProperties}
              >
                <SlidersHorizontal size={16} />
              </button>
            </Tooltip>
          )}
          <SettingsPopover />
        </div>
      </div>
      <VersionHistory open={historyOpen} onClose={() => setHistoryOpen(false)} />

      {current && (
        <div className="mx-auto max-w-[760px] px-6 pb-4 pt-2 md:px-10">
          <div className="page-column">
            <div className="mb-2 flex items-center gap-2 text-[11px] text-faint">
              <span className="rounded border border-line px-1.5 py-0.5">{TYPE_LABEL[current.type] ?? current.type}</span>
              <span>{current.wordCount.toLocaleString('zh-CN')} 字</span>
              <span>·</span>
              <span>
                {formatDistanceToNow(new Date(current.updatedAt), { addSuffix: true, locale: zhCN })}
              </span>
            </div>
            <input
              className="w-full bg-transparent font-serif text-[30px] font-semibold leading-tight text-ink outline-none placeholder:text-faint"
              value={title}
              placeholder="未命名"
              onChange={(event) => setTitle(event.target.value)}
              onBlur={() => void commit()}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  (event.target as HTMLInputElement).blur();
                }
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

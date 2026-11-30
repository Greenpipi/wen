import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { format } from 'date-fns';
import { Loader2, RotateCcw, Trash2, X } from 'lucide-react';
import clsx from 'clsx';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import { deleteVersion, getVersionContent, listVersions, type DecryptedVersion } from '@/lib/db/library';

interface PreviewState {
  id: string;
  content: string;
  title: string;
}

export function VersionHistory({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { current, key, restoreDocVersion } = useWorkspace();
  const confirm = useConfirm();
  const [list, setList] = useState<DecryptedVersion[]>([]);
  const [active, setActive] = useState<PreviewState | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !key || !current) return;
    let alive = true;
    setLoading(true);
    setActive(null);
    listVersions(key, current.id)
      .then((rows) => {
        if (alive) setList(rows);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, key, current?.id]);

  async function preview(version: DecryptedVersion) {
    if (!key) return;
    const data = await getVersionContent(key, version.id);
    if (data) setActive({ id: version.id, content: data.content, title: data.title });
  }

  async function restore() {
    if (!active) return;
    if (
      !(await confirm({
        title: '恢复到这个版本？',
        description: '当前内容会先存为一份「恢复前」快照。',
        confirmLabel: '恢复',
      }))
    )
      return;
    setBusy(true);
    try {
      await restoreDocVersion(active.id);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!(await confirm({ title: '删除这份快照？', confirmLabel: '删除', danger: true }))) return;
    await deleteVersion(id);
    setList((prev) => prev.filter((item) => item.id !== id));
    if (active?.id === id) setActive(null);
  }

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[80] flex justify-end bg-black/25" onClick={onClose}>
      <aside
        className="wen-fade flex h-full w-[92%] max-w-[420px] flex-col border-l border-line bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-ink">历史版本</div>
            <div className="mt-0.5 truncate text-[11px] text-faint">{current?.title ?? '当前文档'}</div>
          </div>
          <button
            type="button"
            aria-label="关闭历史版本"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-black/5"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-muted">
              <Loader2 size={16} className="animate-spin" />
            </div>
          ) : list.length === 0 ? (
            <div className="px-5 py-16 text-center text-[12px] leading-6 text-faint">
              还没有快照。
              <br />
              保存后每隔几分钟会自动留下一份。
            </div>
          ) : (
            <ul className="divide-y divide-line/70">
              {list.map((version) => (
                <li key={version.id}>
                  <button
                    type="button"
                    className={clsx(
                      'flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-[#f7f6f3]',
                      active?.id === version.id && 'bg-[#f2f0ec]',
                    )}
                    onClick={() => void preview(version)}
                  >
                    <span className="w-[86px] shrink-0 text-[11px] text-muted">
                      {format(new Date(version.createdAt), 'MM-dd HH:mm')}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[11px] text-faint">
                      {version.wordCount.toLocaleString('zh-CN')} 字
                    </span>
                    <span className="shrink-0 rounded border border-line px-1.5 py-0.5 text-[10px] text-faint">
                      {version.label}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {active && (
            <div className="border-t border-line px-4 py-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-muted">快照预览</span>
                <button
                  type="button"
                  aria-label="删除这份快照"
                  className="flex h-7 w-7 items-center justify-center rounded text-faint hover:bg-black/5 hover:text-danger"
                  onClick={() => void remove(active.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
              <pre className="max-h-[42vh] overflow-y-auto whitespace-pre-wrap break-words font-sans text-[12px] leading-6 text-ink/85">
                {active.content}
              </pre>
            </div>
          )}
        </div>

        {active && (
          <footer className="border-t border-line px-4 py-3">
            <button
              type="button"
              className="btn btn-primary flex h-9 w-full items-center justify-center gap-1.5 text-[12px] disabled:opacity-50"
              disabled={busy}
              onClick={() => void restore()}
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
              恢复到这个版本
            </button>
          </footer>
        )}
      </aside>
    </div>,
    document.body,
  );
}

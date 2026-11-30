import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { Check, List, Plus, RotateCcw, Table2, Trash2, Wrench } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import {
  createAnnotation,
  deleteAnnotation,
  listAnnotations,
  updateAnnotation,
  type DecryptedAnnotation,
} from '@/lib/db/library';
import { EmptyState, EncryptedTag, ModuleBody, ModuleHeader, Pill } from '@/features/library/LibraryUI';
import { Select } from '@/components/ui/Select';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import { Tooltip } from '@/components/ui/Tooltip';

const PRIORITY_LABEL = { low: '低', medium: '中', high: '高' } as const;
const PRIORITY_STYLE = { low: 'text-faint', medium: 'text-[#a07a4a]', high: 'text-danger' } as const;
const STATUS_LABEL: Record<DecryptedAnnotation['status'], string> = {
  open: '待处理',
  resolved: '已处理',
  wontfix: '不处理',
};

type Filter = 'open' | 'resolved' | 'wontfix' | 'all';

export function PatchesPage() {
  const { project, docs, key, markSyncing, selectDoc } = useWorkspace();
  const { ownerId } = useAuth();
  const confirm = useConfirm();
  const [list, setList] = useState<DecryptedAnnotation[]>([]);
  const [filter, setFilter] = useState<Filter>('open');
  const [view, setView] = useState<'list' | 'table'>('list');
  const [composer, setComposer] = useState(false);
  const [docId, setDocId] = useState('');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');

  const docTitle = useMemo(() => {
    const map = new Map(docs.map((doc) => [doc.id, doc.title]));
    return (id: string) => map.get(id) ?? '未知章节';
  }, [docs]);

  useEffect(() => {
    let active = true;
    if (!key || !project) return;
    (async () => {
      const next = await listAnnotations(key, project.id);
      if (active) setList(next.filter((row) => row.kind === 'patch' || row.kind === 'note' || row.kind === 'question'));
    })();
    return () => {
      active = false;
    };
  }, [key, project]);

  async function add() {
    if (!key || !project || !docId || !title.trim()) return;
    const created = await createAnnotation(key, {
      projectId: project.id,
      ownerId,
      documentId: docId,
      kind: 'patch',
      quote: '',
      body: { title: title.trim(), note: note.trim() },
      priority,
    });
    setList((prev) => [created, ...prev]);
    setTitle('');
    setNote('');
    setPriority('medium');
    setDocId('');
    setComposer(false);
    markSyncing();
  }

  async function setStatus(item: DecryptedAnnotation, status: DecryptedAnnotation['status']) {
    if (!key) return;
    await updateAnnotation(key, item.id, { status });
    setList((prev) => prev.map((row) => (row.id === item.id ? { ...row, status } : row)));
    markSyncing();
  }

  async function updateNote(item: DecryptedAnnotation, noteText: string) {
    if (!key) return;
    const body = { ...item.body, note: noteText };
    await updateAnnotation(key, item.id, { body });
    setList((prev) => prev.map((row) => (row.id === item.id ? { ...row, body } : row)));
    markSyncing();
  }

  async function remove(item: DecryptedAnnotation) {
    if (!(await confirm({ title: '删除这条补丁？', confirmLabel: '删除', danger: true }))) return;
    await deleteAnnotation(item.id);
    setList((prev) => prev.filter((row) => row.id !== item.id));
    markSyncing();
  }

  const filtered = filter === 'all' ? list : list.filter((row) => row.status === filter);
  const openCount = list.filter((row) => row.status === 'open').length;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <ModuleHeader
        title="补丁"
        subtitle={project ? `${project.title} · ${openCount} 条待修` : undefined}
        actions={
          <>
            <div className="flex overflow-hidden rounded-md border border-line">
              <Tooltip label="列表视图">
                <button
                  type="button"
                  aria-label="列表视图"
                  className={view === 'list' ? 'flex h-7 w-7 items-center justify-center bg-ink text-white' : 'flex h-7 w-7 items-center justify-center text-muted'}
                  onClick={() => setView('list')}
                >
                  <List size={13} />
                </button>
              </Tooltip>
              <Tooltip label="表格视图">
                <button
                  type="button"
                  aria-label="表格视图"
                  className={view === 'table' ? 'flex h-7 w-7 items-center justify-center bg-ink text-white' : 'flex h-7 w-7 items-center justify-center text-muted'}
                  onClick={() => setView('table')}
                >
                  <Table2 size={13} />
                </button>
              </Tooltip>
            </div>
            <EncryptedTag />
            <button className="btn" onClick={() => setComposer((open) => !open)}>
              <Plus size={14} /> 记一条补丁
            </button>
          </>
        }
      />
      <ModuleBody>
        {composer && (
          <div className="mb-5 rounded-lg border border-line bg-white p-4">
            <div className="mb-2 flex flex-wrap gap-2">
              <Select
                className="min-w-[160px]"
                value={docId}
                searchable
                searchPlaceholder="搜索章节…"
                options={[
                  { value: '', label: '选择所属章节' },
                  ...docs.map((doc) => ({ value: doc.id, label: doc.title })),
                ]}
                onChange={(value) => setDocId(value)}
              />
              <Select
                className="min-w-[120px]"
                value={priority}
                options={[
                  { value: 'low', label: '优先级：低' },
                  { value: 'medium', label: '优先级：中' },
                  { value: 'high', label: '优先级：高' },
                ]}
                onChange={(value) => setPriority(value as 'low' | 'medium' | 'high')}
              />
            </div>
            <input
              className="input mb-2 h-9 text-[13px]"
              placeholder="要修什么，例如：这里的时间线跟第三章冲突"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
            <textarea
              className="input mb-2 min-h-[60px] resize-y py-2 text-[12px] leading-5"
              placeholder="补充说明（可选）"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
            <div className="flex justify-end gap-2">
              <button className="btn" onClick={() => setComposer(false)}>
                取消
              </button>
              <button className="btn btn-primary" disabled={!docId || !title.trim()} onClick={() => void add()}>
                保存
              </button>
            </div>
          </div>
        )}

        {!list.length ? (
          <EmptyState
            icon={<Wrench size={20} />}
            title="还没有补丁"
            hint="先写完，再回头修。把想改的地方记成补丁，正文导出时不会被带出去。"
          />
        ) : (
          <>
            <div className="mb-4 flex gap-2">
              {(['open', 'resolved', 'wontfix', 'all'] as Filter[]).map((item) => (
                <Pill key={item} active={filter === item} onClick={() => setFilter(item)}>
                  {item === 'all' ? '全部' : STATUS_LABEL[item]}
                </Pill>
              ))}
            </div>

            {view === 'table' ? (
              <div className="overflow-x-auto rounded-lg border border-line bg-white">
                <table className="w-full text-left text-[12px]">
                  <thead className="border-b border-line text-[10px] uppercase tracking-wider text-faint">
                    <tr>
                      <th className="px-3 py-2 font-medium">标题</th>
                      <th className="px-3 py-2 font-medium">章节</th>
                      <th className="px-3 py-2 font-medium">优先级</th>
                      <th className="px-3 py-2 font-medium">状态</th>
                      <th className="px-3 py-2 font-medium">更新时间</th>
                      <th className="px-3 py-2 font-medium">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((item) => (
                      <tr key={item.id} className="border-b border-line last:border-0 hover:bg-[#f7f6f3]">
                        <td className="max-w-[220px] truncate px-3 py-2 text-ink">{item.body.title || '未命名补丁'}</td>
                        <td className="px-3 py-2">
                          <button type="button" className="text-brand hover:underline" onClick={() => selectDoc(item.documentId)}>
                            {docTitle(item.documentId)}
                          </button>
                        </td>
                        <td className={clsx('px-3 py-2', PRIORITY_STYLE[item.priority])}>{PRIORITY_LABEL[item.priority]}</td>
                        <td className="px-3 py-2 text-muted">{STATUS_LABEL[item.status]}</td>
                        <td className="px-3 py-2 text-faint">{new Date(item.updatedAt).toLocaleDateString('zh-CN')}</td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1">
                            {item.status === 'open' ? (
                              <Tooltip label="标记已处理">
                                <button type="button" aria-label="标记已处理" className="rounded p-1 text-[#5c9a78] hover:bg-black/5" onClick={() => void setStatus(item, 'resolved')}>
                                  <Check size={13} />
                                </button>
                              </Tooltip>
                            ) : (
                              <Tooltip label="重新打开">
                                <button type="button" aria-label="重新打开" className="rounded p-1 text-muted hover:bg-black/5" onClick={() => void setStatus(item, 'open')}>
                                  <RotateCcw size={13} />
                                </button>
                              </Tooltip>
                            )}
                            <Tooltip label="删除">
                              <button type="button" aria-label="删除" className="rounded p-1 text-[#9a9188] hover:bg-black/5 hover:text-danger" onClick={() => void remove(item)}>
                                <Trash2 size={12} />
                              </button>
                            </Tooltip>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
            <div className="space-y-2">
              {filtered.map((item) => (
                <div
                  key={item.id}
                  className={clsx(
                    'rounded-lg border border-line bg-white px-4 py-3',
                    item.status !== 'open' && 'opacity-70',
                  )}
                >
                  <div className="flex items-start gap-3">
                    <Wrench size={14} className="mt-0.5 shrink-0 text-[#8a8378]" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13px] font-medium text-ink">{item.body.title || '未命名补丁'}</span>
                        <span className={clsx('text-[10px]', PRIORITY_STYLE[item.priority])}>优先级 {PRIORITY_LABEL[item.priority]}</span>
                        <button
                          type="button"
                          className="text-[10px] text-brand hover:underline"
                          onClick={() => selectDoc(item.documentId)}
                        >
                          {docTitle(item.documentId)}
                        </button>
                        <span className="text-[10px] text-faint">{STATUS_LABEL[item.status]}</span>
                      </div>
                      {item.quote && (
                        <blockquote className="mt-1.5 border-l-2 border-line pl-2 text-[12px] italic text-muted">
                          {item.quote}
                        </blockquote>
                      )}
                      <input
                        className="mt-2 w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-[12px] text-muted outline-none hover:border-line focus:border-line focus:bg-white"
                        placeholder="补充说明…"
                        defaultValue={item.body.note ?? ''}
                        onBlur={(event) => void updateNote(item, event.target.value)}
                      />
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {item.status === 'open' ? (
                        <Tooltip label="标记已处理">
                          <button
                            type="button"
                            aria-label="标记已处理"
                            className="rounded p-1.5 text-[#5c9a78] hover:bg-black/5"
                            onClick={() => void setStatus(item, 'resolved')}
                          >
                            <Check size={14} />
                          </button>
                        </Tooltip>
                      ) : (
                        <Tooltip label="重新打开">
                          <button
                            type="button"
                            aria-label="重新打开"
                            className="rounded p-1.5 text-muted hover:bg-black/5"
                            onClick={() => void setStatus(item, 'open')}
                          >
                            <RotateCcw size={14} />
                          </button>
                        </Tooltip>
                      )}
                      <Tooltip label="删除">
                        <button
                          type="button"
                          aria-label="删除"
                          className="rounded p-1.5 text-[#9a9188] hover:bg-black/5 hover:text-danger"
                          onClick={() => void remove(item)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </Tooltip>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            )}
          </>
        )}
      </ModuleBody>
    </div>
  );
}

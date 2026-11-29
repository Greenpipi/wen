import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { Anchor, List, Plus, Table2, Trash2 } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import {
  createForeshadow,
  deleteForeshadow,
  listForeshadows,
  updateForeshadow,
  type DecryptedForeshadow,
} from '@/lib/db/library';
import { EmptyState, EncryptedTag, ModuleBody, ModuleHeader, Pill } from '@/features/library/LibraryUI';

const STATUS_LABEL: Record<DecryptedForeshadow['status'], string> = {
  planted: '已埋',
  paid_off: '已回收',
  abandoned: '已放弃',
};
const STATUS_STYLE: Record<DecryptedForeshadow['status'], string> = {
  planted: 'bg-[#fbf3e6] text-[#8a6420]',
  paid_off: 'bg-[#eef6f1] text-[#3f7d5c]',
  abandoned: 'bg-[#f1efec] text-[#8a8378]',
};
const IMPORTANCE_LABEL = { low: '低', medium: '中', high: '高' } as const;

type Filter = 'all' | DecryptedForeshadow['status'];

export function ForeshadowsPage() {
  const { project, docs, key, markSyncing, selectDoc } = useWorkspace();
  const { ownerId } = useAuth();
  const [list, setList] = useState<DecryptedForeshadow[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [view, setView] = useState<'list' | 'table'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [composer, setComposer] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [importance, setImportance] = useState<'low' | 'medium' | 'high'>('medium');
  const [payoffDoc, setPayoffDoc] = useState('');

  const docTitle = useMemo(() => {
    const map = new Map(docs.map((doc) => [doc.id, doc.title]));
    return (id: string | null) => (id ? map.get(id) ?? '未命名章节' : '');
  }, [docs]);

  useEffect(() => {
    let active = true;
    if (!key || !project) return;
    (async () => {
      const next = await listForeshadows(key, project.id);
      if (active) setList(next);
    })();
    return () => {
      active = false;
    };
  }, [key, project]);

  async function add() {
    if (!key || !project || !title.trim()) return;
    const created = await createForeshadow(key, {
      projectId: project.id,
      ownerId,
      title: title.trim(),
      description: description.trim(),
      importance,
      plannedPayoffDocumentId: payoffDoc || null,
    });
    setList((prev) => [created, ...prev]);
    setTitle('');
    setDescription('');
    setImportance('medium');
    setPayoffDoc('');
    setComposer(false);
    markSyncing();
  }

  async function update(id: string, patch: Parameters<typeof updateForeshadow>[2]) {
    if (!key) return;
    await updateForeshadow(key, id, patch);
    setList((prev) =>
      prev.map((row) =>
        row.id === id
          ? {
              ...row,
              ...patch,
              plannedPayoffDocumentId:
                patch.plannedPayoffDocumentId !== undefined ? patch.plannedPayoffDocumentId : row.plannedPayoffDocumentId,
            }
          : row,
      ),
    );
    markSyncing();
  }

  async function remove(id: string) {
    if (!window.confirm('删除这条伏笔？')) return;
    await deleteForeshadow(id);
    setList((prev) => prev.filter((row) => row.id !== id));
    markSyncing();
  }

  const filtered = filter === 'all' ? list : list.filter((row) => row.status === filter);
  const openCount = list.filter((row) => row.status === 'planted').length;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <ModuleHeader
        title="伏笔"
        subtitle={project ? `${project.title} · ${openCount} 条待回收` : undefined}
        actions={
          <>
            <div className="flex overflow-hidden rounded-md border border-line">
              <button
                type="button"
                title="列表视图"
                className={view === 'list' ? 'flex h-7 w-7 items-center justify-center bg-ink text-white' : 'flex h-7 w-7 items-center justify-center text-muted'}
                onClick={() => setView('list')}
              >
                <List size={13} />
              </button>
              <button
                type="button"
                title="表格视图"
                className={view === 'table' ? 'flex h-7 w-7 items-center justify-center bg-ink text-white' : 'flex h-7 w-7 items-center justify-center text-muted'}
                onClick={() => setView('table')}
              >
                <Table2 size={13} />
              </button>
            </div>
            <EncryptedTag />
            <button className="btn" onClick={() => setComposer((open) => !open)}>
              <Plus size={14} /> 新建伏笔
            </button>
          </>
        }
      />
      <ModuleBody>
        {composer && (
          <div className="mb-5 rounded-lg border border-line bg-white p-4">
            <input
              autoFocus
              className="input mb-2 h-9 text-[13px]"
              placeholder="伏笔标题，例如：母亲留下的半枚玉佩"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
            <textarea
              className="input mb-2 min-h-[70px] resize-y py-2 text-[12px] leading-5"
              placeholder="埋了什么、想在什么时候回收、回收时读者该有什么感觉"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="input h-8 w-auto py-0 text-[12px]"
                value={importance}
                onChange={(event) => setImportance(event.target.value as 'low' | 'medium' | 'high')}
              >
                <option value="low">重要度：低</option>
                <option value="medium">重要度：中</option>
                <option value="high">重要度：高</option>
              </select>
              <select
                className="input h-8 min-w-[140px] py-0 text-[12px]"
                value={payoffDoc}
                onChange={(event) => setPayoffDoc(event.target.value)}
              >
                <option value="">计划回收章节（可选）</option>
                {docs.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.title}
                  </option>
                ))}
              </select>
              <div className="ml-auto flex gap-2">
                <button className="btn" onClick={() => setComposer(false)}>
                  取消
                </button>
                <button className="btn btn-primary" disabled={!title.trim()} onClick={() => void add()}>
                  保存
                </button>
              </div>
            </div>
          </div>
        )}

        {!list.length ? (
          <EmptyState
            icon={<Anchor size={20} />}
            title="还没有伏笔"
            hint="伏笔是正文里的一个承诺。记下它埋在哪里、打算何时回收，导出时不会出现在正文里。"
          />
        ) : (
          <>
            <div className="mb-4 flex gap-2">
              {(['all', 'planted', 'paid_off', 'abandoned'] as Filter[]).map((item) => (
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
                      <th className="px-3 py-2 font-medium">状态</th>
                      <th className="px-3 py-2 font-medium">重要度</th>
                      <th className="px-3 py-2 font-medium">计划回收</th>
                      <th className="px-3 py-2 font-medium">更新时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((item) => (
                      <tr
                        key={item.id}
                        onClick={() => {
                          setEditingId(item.id);
                          setView('list');
                        }}
                        className="cursor-pointer border-b border-line last:border-0 hover:bg-[#f7f6f3]"
                      >
                        <td className="max-w-[240px] truncate px-3 py-2 text-ink">{item.title}</td>
                        <td className="px-3 py-2">
                          <span className={clsx('rounded px-1.5 py-0.5 text-[10px]', STATUS_STYLE[item.status])}>
                            {STATUS_LABEL[item.status]}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-muted">{IMPORTANCE_LABEL[item.importance]}</td>
                        <td className="px-3 py-2 text-muted">{item.plannedPayoffDocumentId ? docTitle(item.plannedPayoffDocumentId) : '—'}</td>
                        <td className="px-3 py-2 text-faint">{new Date(item.updatedAt).toLocaleDateString('zh-CN')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
            <div className="space-y-2">
              {filtered.map((item) => {
                const open = editingId === item.id;
                return (
                  <div key={item.id} className="rounded-lg border border-line bg-white">
                    <button
                      type="button"
                      className="flex w-full items-center gap-3 px-4 py-3 text-left"
                      onClick={() => setEditingId(open ? null : item.id)}
                    >
                      <Anchor size={14} className="shrink-0 text-[#8a8378]" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-ink">{item.title}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-faint">
                          <span className={clsx('rounded px-1.5 py-0.5', STATUS_STYLE[item.status])}>{STATUS_LABEL[item.status]}</span>
                          <span>重要度 {IMPORTANCE_LABEL[item.importance]}</span>
                          {item.plannedPayoffDocumentId && <span>计划回收于 {docTitle(item.plannedPayoffDocumentId)}</span>}
                        </span>
                      </span>
                    </button>

                    {open && (
                      <div className="border-t border-line px-4 py-3">
                        <textarea
                          className="input mb-2 min-h-[70px] resize-y py-2 text-[12px] leading-5"
                          placeholder="补充说明"
                          value={item.description}
                          onChange={(event) => void update(item.id, { description: event.target.value })}
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            className="input h-8 w-auto py-0 text-[12px]"
                            value={item.status}
                            onChange={(event) => void update(item.id, { status: event.target.value as DecryptedForeshadow['status'] })}
                          >
                            <option value="planted">已埋</option>
                            <option value="paid_off">已回收</option>
                            <option value="abandoned">已放弃</option>
                          </select>
                          <select
                            className="input h-8 w-auto py-0 text-[12px]"
                            value={item.importance}
                            onChange={(event) => void update(item.id, { importance: event.target.value as 'low' | 'medium' | 'high' })}
                          >
                            <option value="low">重要度：低</option>
                            <option value="medium">重要度：中</option>
                            <option value="high">重要度：高</option>
                          </select>
                          <select
                            className="input h-8 min-w-[140px] py-0 text-[12px]"
                            value={item.plannedPayoffDocumentId ?? ''}
                            onChange={(event) => void update(item.id, { plannedPayoffDocumentId: event.target.value || null })}
                          >
                            <option value="">计划回收章节（可选）</option>
                            {docs.map((doc) => (
                              <option key={doc.id} value={doc.id}>
                                {doc.title}
                              </option>
                            ))}
                          </select>
                          {item.plannedPayoffDocumentId && (
                            <button className="text-[11px] text-brand" onClick={() => selectDoc(item.plannedPayoffDocumentId as string)}>
                              跳到该章
                            </button>
                          )}
                          <button
                            type="button"
                            title="删除"
                            className="ml-auto rounded p-1.5 text-[#9a9188] hover:bg-black/5 hover:text-danger"
                            onClick={() => void remove(item.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            )}
          </>
        )}
      </ModuleBody>
    </div>
  );
}

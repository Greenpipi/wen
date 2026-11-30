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
import { Select } from '@/components/ui/Select';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import { Tooltip } from '@/components/ui/Tooltip';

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
  const confirm = useConfirm();
  const [list, setList] = useState<DecryptedForeshadow[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [view, setView] = useState<'list' | 'table'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [composer, setComposer] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [importance, setImportance] = useState<'low' | 'medium' | 'high'>('medium');
  const [plantedDoc, setPlantedDoc] = useState('');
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
      plantedDocumentId: plantedDoc || null,
      plannedPayoffDocumentId: payoffDoc || null,
    });
    setList((prev) => [created, ...prev]);
    setTitle('');
    setDescription('');
    setImportance('medium');
    setPlantedDoc('');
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
              plantedDocumentId:
                patch.plantedDocumentId !== undefined ? patch.plantedDocumentId : row.plantedDocumentId,
              plannedPayoffDocumentId:
                patch.plannedPayoffDocumentId !== undefined ? patch.plannedPayoffDocumentId : row.plannedPayoffDocumentId,
            }
          : row,
      ),
    );
    markSyncing();
  }

  async function remove(id: string) {
    if (!(await confirm({ title: '删除这条伏笔？', confirmLabel: '删除', danger: true }))) return;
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
              <Select
                className="min-w-[120px]"
                value={importance}
                options={[
                  { value: 'low', label: '重要度：低' },
                  { value: 'medium', label: '重要度：中' },
                  { value: 'high', label: '重要度：高' },
                ]}
                onChange={(value) => setImportance(value as 'low' | 'medium' | 'high')}
              />
              <Select
                className="min-w-[140px]"
                value={plantedDoc}
                searchable
                searchPlaceholder="搜索章节…"
                options={[
                  { value: '', label: '埋设章节（可选）' },
                  ...docs.map((doc) => ({ value: doc.id, label: doc.title })),
                ]}
                onChange={(value) => setPlantedDoc(value)}
              />
              <Select
                className="min-w-[140px]"
                value={payoffDoc}
                searchable
                searchPlaceholder="搜索章节…"
                options={[
                  { value: '', label: '计划回收章节（可选）' },
                  ...docs.map((doc) => ({ value: doc.id, label: doc.title })),
                ]}
                onChange={(value) => setPayoffDoc(value)}
              />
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
                      <th className="px-3 py-2 font-medium">埋设章</th>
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
                        <td className="px-3 py-2 text-muted">{item.plantedDocumentId ? docTitle(item.plantedDocumentId) : '—'}</td>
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
                          {item.plantedDocumentId && <span>埋设于 {docTitle(item.plantedDocumentId)}</span>}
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
                          <Select
                            className="min-w-[100px]"
                            value={item.status}
                            options={[
                              { value: 'planted', label: '已埋' },
                              { value: 'paid_off', label: '已回收' },
                              { value: 'abandoned', label: '已放弃' },
                            ]}
                            onChange={(value) => void update(item.id, { status: value as DecryptedForeshadow['status'] })}
                          />
                          <Select
                            className="min-w-[120px]"
                            value={item.importance}
                            options={[
                              { value: 'low', label: '重要度：低' },
                              { value: 'medium', label: '重要度：中' },
                              { value: 'high', label: '重要度：高' },
                            ]}
                            onChange={(value) => void update(item.id, { importance: value as 'low' | 'medium' | 'high' })}
                          />
                          <Select
                            className="min-w-[140px]"
                            value={item.plantedDocumentId ?? ''}
                            searchable
                            searchPlaceholder="搜索章节…"
                            options={[
                              { value: '', label: '埋设章节（可选）' },
                              ...docs.map((doc) => ({ value: doc.id, label: doc.title })),
                            ]}
                            onChange={(value) => void update(item.id, { plantedDocumentId: value || null })}
                          />
                          <Select
                            className="min-w-[140px]"
                            value={item.plannedPayoffDocumentId ?? ''}
                            searchable
                            searchPlaceholder="搜索章节…"
                            options={[
                              { value: '', label: '计划回收章节（可选）' },
                              ...docs.map((doc) => ({ value: doc.id, label: doc.title })),
                            ]}
                            onChange={(value) => void update(item.id, { plannedPayoffDocumentId: value || null })}
                          />
                          {item.plannedPayoffDocumentId && (
                            <button className="text-[11px] text-brand" onClick={() => selectDoc(item.plannedPayoffDocumentId as string)}>
                              跳到回收章
                            </button>
                          )}
                          {item.plantedDocumentId && (
                            <button className="text-[11px] text-brand" onClick={() => selectDoc(item.plantedDocumentId as string)}>
                              跳到埋设章
                            </button>
                          )}
                          <span className="ml-auto">
                            <Tooltip label="删除">
                              <button
                                type="button"
                                aria-label="删除"
                                className="rounded p-1.5 text-[#9a9188] hover:bg-black/5 hover:text-danger"
                                onClick={() => void remove(item.id)}
                              >
                                <Trash2 size={13} />
                              </button>
                            </Tooltip>
                          </span>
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

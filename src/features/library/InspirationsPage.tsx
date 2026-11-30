import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { format } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { Check, Lightbulb, List, Plus, RotateCcw, Search, Table2, Trash2 } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import {
  createInspiration,
  deleteInspiration,
  listCharacters,
  listInspirations,
  updateInspiration,
  type DecryptedCharacter,
  type DecryptedInspiration,
} from '@/lib/db/library';
import { EmptyState, EncryptedTag, ModuleBody, ModuleHeader, Pill } from '@/features/library/LibraryUI';
import { DateField } from '@/components/ui/DateField';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import { Tooltip } from '@/components/ui/Tooltip';

type Filter = 'active' | 'completed' | 'all';

function toLocalInput(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => `${n}`.padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function InspirationsPage() {
  const { project, key, ideasCryptoKey, markSyncing } = useWorkspace();
  const { ownerId } = useAuth();
  const confirm = useConfirm();
  const [list, setList] = useState<DecryptedInspiration[]>([]);
  const [characters, setCharacters] = useState<DecryptedCharacter[]>([]);
  const [filter, setFilter] = useState<Filter>('active');
  const [view, setView] = useState<'list' | 'table'>('list');
  const [query, setQuery] = useState('');
  const [composer, setComposer] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [capturedAt, setCapturedAt] = useState(() => toLocalInput(new Date().toISOString()));
  const [characterIds, setCharacterIds] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    if (!ideasCryptoKey) return;
    (async () => {
      const next = await listInspirations(ideasCryptoKey, ownerId);
      if (active) setList(next);
    })();
    return () => {
      active = false;
    };
  }, [ideasCryptoKey, ownerId]);

  useEffect(() => {
    let active = true;
    if (!key || !project) return;
    (async () => {
      const next = await listCharacters(key, project.id);
      if (active) setCharacters(next);
    })();
    return () => {
      active = false;
    };
  }, [key, project]);

  async function add() {
    if (!ideasCryptoKey || !title.trim()) return;
    const created = await createInspiration(ideasCryptoKey, {
      userId: ownerId,
      title: title.trim(),
      body: body.trim(),
      capturedAt: new Date(capturedAt).toISOString(),
      meta: {
        projectId: project?.id,
        projectTitle: project?.title,
        characterIds,
      },
    });
    setList((prev) => [created, ...prev]);
    setTitle('');
    setBody('');
    setCapturedAt(toLocalInput(new Date().toISOString()));
    setCharacterIds([]);
    setComposer(false);
    markSyncing();
  }

  async function setStatus(item: DecryptedInspiration, status: 'active' | 'completed') {
    if (!ideasCryptoKey) return;
    await updateInspiration(ideasCryptoKey, item.id, { status });
    setList((prev) => prev.map((row) => (row.id === item.id ? { ...row, status, completedAt: status === 'completed' ? new Date().toISOString() : null } : row)));
    markSyncing();
  }

  async function remove(item: DecryptedInspiration) {
    if (
      !(await confirm({
        title: '删除这条灵感？',
        description: `「${item.title}」删除后无法恢复。`,
        confirmLabel: '删除',
        danger: true,
      }))
    )
      return;
    await deleteInspiration(item.id);
    setList((prev) => prev.filter((row) => row.id !== item.id));
    markSyncing();
  }

  const characterName = useMemo(() => {
    const map = new Map(characters.map((row) => [row.id, row.name]));
    return (id: string) => map.get(id) ?? '';
  }, [characters]);

  const filtered = list.filter((row) => {
    if (filter === 'active' && row.status !== 'active') return false;
    if (filter === 'completed' && row.status !== 'completed') return false;
    if (query.trim()) {
      const q = query.trim();
      return row.title.includes(q) || row.body.includes(q);
    }
    return true;
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <ModuleHeader
        title="灵感堆"
        subtitle="跨作品收集 · 用上了就沉底"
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
              <Plus size={14} /> 捕捉灵感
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
              placeholder="一句就够，先抓住它"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
            <textarea
              className="input mb-2 min-h-[80px] resize-y py-2 text-[12px] leading-5"
              placeholder="展开写写：画面、台词、转折…"
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <label className="text-[11px] text-faint">记录时间</label>
              <DateField
                className="w-[176px] shrink-0"
                value={capturedAt}
                onChange={setCapturedAt}
                withTime
                placeholder="记录时间"
              />
              {project && <span className="chip">@ {project.title}</span>}
            </div>
            {characters.length > 0 && (
              <div className="mb-2">
                <div className="field-label">关联角色（可选）</div>
                <div className="flex flex-wrap gap-1.5">
                  {characters.map((row) => {
                    const on = characterIds.includes(row.id);
                    return (
                      <button
                        key={row.id}
                        type="button"
                        onClick={() =>
                          setCharacterIds((prev) =>
                            on ? prev.filter((id) => id !== row.id) : [...prev, row.id],
                          )
                        }
                        className={clsx(
                          'rounded-full border px-2 py-0.5 text-[11px]',
                          on ? 'border-transparent bg-ink text-white' : 'border-line text-muted',
                        )}
                      >
                        @{row.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button className="btn" onClick={() => setComposer(false)}>
                取消
              </button>
              <button className="btn btn-primary" disabled={!title.trim()} onClick={() => void add()}>
                收进灵感堆
              </button>
            </div>
          </div>
        )}

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="flex gap-2">
            {(['active', 'completed', 'all'] as Filter[]).map((item) => (
              <Pill key={item} active={filter === item} onClick={() => setFilter(item)}>
                {item === 'active' ? '进行中' : item === 'completed' ? '已完成' : '全部'}
              </Pill>
            ))}
          </div>
          <div className="relative ml-auto">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
            <input
              className="input h-8 w-[180px] py-0 pl-7 text-[12px]"
              placeholder="搜索灵感"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        </div>

        {!filtered.length ? (
          <EmptyState
            icon={<Lightbulb size={20} />}
            title="灵感堆是空的"
            hint="随时记下一句、一个画面、一段对话。它不进入正文，只在需要时被翻出来。"
          />
        ) : view === 'table' ? (
          <div className="overflow-x-auto rounded-lg border border-line bg-white">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-line text-[10px] uppercase tracking-wider text-faint">
                <tr>
                  <th className="px-3 py-2 font-medium">标题</th>
                  <th className="px-3 py-2 font-medium">状态</th>
                  <th className="px-3 py-2 font-medium">记录时间</th>
                  <th className="px-3 py-2 font-medium">关联</th>
                  <th className="px-3 py-2 font-medium">操作</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => (
                  <tr key={item.id} className="border-b border-line last:border-0 hover:bg-[#f7f6f3]">
                    <td className="max-w-[240px] truncate px-3 py-2 text-ink">{item.title}</td>
                    <td className="px-3 py-2 text-muted">{item.status === 'completed' ? '已用上' : item.status === 'archived' ? '已归档' : '进行中'}</td>
                    <td className="px-3 py-2 text-faint">{format(new Date(item.capturedAt), 'yyyy-MM-dd HH:mm')}</td>
                    <td className="px-3 py-2 text-muted">
                      {[item.meta.projectTitle, ...(item.meta.characterIds ?? []).map((id) => characterName(id)).filter(Boolean)]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1">
                        {item.status !== 'completed' ? (
                          <Tooltip label="用上了">
                            <button type="button" aria-label="用上了" className="rounded p-1 text-[#5c9a78] hover:bg-black/5" onClick={() => void setStatus(item, 'completed')}>
                              <Check size={13} />
                            </button>
                          </Tooltip>
                        ) : (
                          <Tooltip label="重新打开">
                            <button type="button" aria-label="重新打开" className="rounded p-1 text-muted hover:bg-black/5" onClick={() => void setStatus(item, 'active')}>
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
                  'rounded-lg border border-line bg-white px-4 py-3 transition-opacity',
                  item.status !== 'active' && 'opacity-65',
                )}
              >
                <div className="flex items-start gap-3">
                  <Lightbulb size={14} className="mt-0.5 shrink-0 text-[#c2a45a]" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-medium text-ink">{item.title}</span>
                      {item.status === 'completed' && (
                        <span className="rounded bg-[#eef6f1] px-1.5 py-0.5 text-[10px] text-[#3f7d5c]">已用上</span>
                      )}
                    </div>
                    {item.body && <p className="mt-1 whitespace-pre-wrap text-[12px] leading-5 text-muted">{item.body}</p>}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-faint">
                      <span>{format(new Date(item.capturedAt), 'yyyy-MM-dd HH:mm', { locale: zhCN })}</span>
                      {item.meta.projectTitle && <span className="chip">@ {item.meta.projectTitle}</span>}
                      {(item.meta.characterIds ?? []).map((id) => {
                        const name = characterName(id);
                        return name ? <span key={id} className="chip">@{name}</span> : null;
                      })}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {item.status !== 'completed' ? (
                      <Tooltip label="用上了">
                        <button
                          type="button"
                          aria-label="用上了"
                          className="rounded p-1.5 text-[#5c9a78] hover:bg-black/5"
                          onClick={() => void setStatus(item, 'completed')}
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
                          onClick={() => void setStatus(item, 'active')}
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
      </ModuleBody>
    </div>
  );
}

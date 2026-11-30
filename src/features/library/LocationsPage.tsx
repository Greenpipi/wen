import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { List, MapPin, Plus, Table2, Trash2 } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import {
  createLocation,
  deleteLocation,
  listLocations,
  updateLocation,
  type DecryptedLocation,
  type LocationProfile,
} from '@/lib/db/library';
import { EmptyState, EncryptedTag, ModuleBody, ModuleHeader, FieldRow } from '@/features/library/LibraryUI';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import { Tooltip } from '@/components/ui/Tooltip';

export function LocationsPage() {
  const { project, key, markSyncing } = useWorkspace();
  const { ownerId } = useAuth();
  const confirm = useConfirm();
  const [list, setList] = useState<DecryptedLocation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ name: string; profile: LocationProfile } | null>(null);
  const [view, setView] = useState<'list' | 'table'>('list');
  const timer = useRef<number | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selectedId;

  useEffect(() => {
    let active = true;
    if (!key || !project) return;
    (async () => {
      const next = await listLocations(key, project.id);
      if (!active) return;
      setList(next);
      setSelectedId((prev) => prev ?? next[0]?.id ?? null);
    })();
    return () => {
      active = false;
    };
  }, [key, project]);

  useEffect(() => {
    const item = list.find((row) => row.id === selectedId);
    setDraft(item ? { name: item.name, profile: { ...item.profile } } : null);
  }, [selectedId, list]);

  function scheduleSave() {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      void flushLocation();
    }, 500);
  }

  // 切换地点或离开页面前，把还在防抖窗口里的修改立即保存
  async function flushLocation() {
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    const current = draftRef.current;
    const id = selectedRef.current;
    if (!key || !current || !id) return;
    await updateLocation(key, id, current);
    setList((prev) => prev.map((row) => (row.id === id ? { ...row, name: current.name, profile: current.profile } : row)));
    markSyncing();
  }

  const flushRef = useRef(flushLocation);
  flushRef.current = flushLocation;

  useEffect(() => {
    return () => {
      void flushRef.current();
    };
  }, []);

  function patch(patchValue: Partial<LocationProfile>) {
    setDraft((prev) => (prev ? { ...prev, profile: { ...prev.profile, ...patchValue } } : prev));
    scheduleSave();
  }

  function patchName(name: string) {
    setDraft((prev) => (prev ? { ...prev, name } : prev));
    scheduleSave();
  }

  async function addLocation() {
    if (!key || !project) return;
    await flushLocation();
    const created = await createLocation(key, {
      projectId: project.id,
      ownerId,
      name: `新地点 ${list.length + 1}`,
      sortOrder: list.length,
    });
    setList((prev) => [...prev, created]);
    setSelectedId(created.id);
    markSyncing();
  }

  async function removeLocation(id: string) {
    if (!(await confirm({ title: '删除这个地点？', confirmLabel: '删除', danger: true }))) return;
    if (selectedRef.current === id) {
      if (timer.current) {
        window.clearTimeout(timer.current);
        timer.current = null;
      }
      draftRef.current = null;
    }
    await deleteLocation(id);
    setList((prev) => {
      const next = prev.filter((row) => row.id !== id);
      if (selectedId === id) setSelectedId(next[0]?.id ?? null);
      return next;
    });
    markSyncing();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <ModuleHeader
        title="地点"
        subtitle={project ? `${project.title} · 世界观地点` : undefined}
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
            <button className="btn" onClick={() => void addLocation()}>
              <Plus size={14} /> 新建地点
            </button>
          </>
        }
      />
      <ModuleBody>
        {!list.length ? (
          <EmptyState
            icon={<MapPin size={20} />}
            title="还没有地点"
            hint="记录城邦、宅院、要道与它们的气味。写场景时可以直接调用。"
            action={
              <button className="btn btn-primary" onClick={() => void addLocation()}>
                <Plus size={15} /> 新建地点
              </button>
            }
          />
        ) : view === 'table' ? (
          <div className="overflow-x-auto rounded-lg border border-line bg-white">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-line text-[10px] uppercase tracking-wider text-faint">
                <tr>
                  <th className="px-3 py-2 font-medium">名称</th>
                  <th className="px-3 py-2 font-medium">类型</th>
                  <th className="px-3 py-2 font-medium">描述</th>
                  <th className="px-3 py-2 font-medium">更新时间</th>
                </tr>
              </thead>
              <tbody>
                {list.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => {
                      if (item.id !== selectedId) void flushLocation();
                      setSelectedId(item.id);
                      setView('list');
                    }}
                    className="cursor-pointer border-b border-line last:border-0 hover:bg-[#f7f6f3]"
                  >
                    <td className="px-3 py-2 text-ink">{item.name}</td>
                    <td className="px-3 py-2 text-muted">{item.profile.type || '—'}</td>
                    <td className="max-w-[280px] truncate px-3 py-2 text-muted">{item.profile.description || '—'}</td>
                    <td className="px-3 py-2 text-faint">{new Date(item.updatedAt).toLocaleDateString('zh-CN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex flex-col gap-4 md:flex-row md:gap-5">
            <div className="flex gap-1 overflow-x-auto pb-1 md:w-[190px] md:shrink-0 md:flex-col md:space-y-1 md:overflow-visible md:pb-0">
              {list.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === selectedId) return;
                    void flushLocation();
                    setSelectedId(item.id);
                  }}
                  className={clsx(
                    'flex shrink-0 items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] transition-colors md:w-full',
                    selectedId === item.id ? 'bg-[#ece9e3] font-medium text-ink' : 'text-muted hover:bg-[#f2f0ec]',
                  )}
                >
                  <MapPin size={13} className="shrink-0 text-[#8a8378]" />
                  <span className="min-w-0 truncate whitespace-nowrap md:flex-1">{item.name}</span>
                </button>
              ))}
            </div>

            <div className="min-w-0 flex-1 rounded-lg border border-line bg-white p-5">
              {draft && (
                <>
                  <div className="mb-4 flex items-start gap-2">
                    <input
                      className="w-full bg-transparent font-serif text-[21px] font-semibold text-ink outline-none placeholder:text-faint"
                      placeholder="地点名称"
                      value={draft.name}
                      onChange={(event) => patchName(event.target.value)}
                    />
                    <Tooltip label="删除地点">
                      <button
                        type="button"
                        aria-label="删除地点"
                        className="rounded p-1.5 text-[#9a9188] hover:bg-black/5 hover:text-danger"
                        onClick={() => void removeLocation(selectedId as string)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </Tooltip>
                  </div>

                  <FieldRow label="类型">
                    <input
                      className="input h-8 py-0 text-[12px]"
                      placeholder="例如：城邦 / 宅院 / 战场 / 秘境"
                      value={draft.profile.type ?? ''}
                      onChange={(event) => patch({ type: event.target.value })}
                    />
                  </FieldRow>
                  <FieldRow label="描述">
                    <textarea
                      className="input min-h-[92px] resize-y py-2 text-[12px] leading-5"
                      placeholder="光线、声音、气味，以及人物在这里会有的动作"
                      value={draft.profile.description ?? ''}
                      onChange={(event) => patch({ description: event.target.value })}
                    />
                  </FieldRow>
                  <FieldRow label="笔记">
                    <textarea
                      className="input min-h-[72px] resize-y py-2 text-[12px] leading-5"
                      placeholder="历史、势力、可复用的细节"
                      value={draft.profile.notes ?? ''}
                      onChange={(event) => patch({ notes: event.target.value })}
                    />
                  </FieldRow>
                </>
              )}
            </div>
          </div>
        )}
      </ModuleBody>
    </div>
  );
}

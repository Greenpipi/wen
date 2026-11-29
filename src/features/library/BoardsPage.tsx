import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { PenTool, Plus, Trash2 } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import {
  createBoard,
  deleteBoard,
  listBoards,
  loadBoardScene,
  renameBoard,
  saveBoardScene,
  type BoardScene,
  type DecryptedBoard,
} from '@/lib/db/library';
import { EmptyState, EncryptedTag, ModuleBody, ModuleHeader } from '@/features/library/LibraryUI';

const Excalidraw = lazy(async () => {
  const mod = await import('@excalidraw/excalidraw');
  return { default: mod.Excalidraw };
});

export function BoardsPage() {
  const { project, key, markSyncing } = useWorkspace();
  const { ownerId } = useAuth();
  const [list, setList] = useState<DecryptedBoard[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [scene, setScene] = useState<BoardScene | null>(null);
  const [title, setTitle] = useState('');
  const [loadingScene, setLoadingScene] = useState(false);
  const sceneRef = useRef<BoardScene | null>(null);
  const boardIdRef = useRef<string | null>(null);
  const timer = useRef<number | null>(null);
  const dirtyRef = useRef(false);

  useEffect(() => {
    let active = true;
    if (!key || !project) return;
    (async () => {
      const next = await listBoards(key, project.id);
      if (!active) return;
      setList(next);
      setSelectedId((prev) => prev ?? next[0]?.id ?? null);
    })();
    return () => {
      active = false;
    };
  }, [key, project]);

  async function flush() {
    if (!key || !dirtyRef.current) return;
    const id = boardIdRef.current;
    const current = sceneRef.current;
    if (!id || !current) return;
    dirtyRef.current = false;
    await saveBoardScene(key, id, current);
    markSyncing();
  }

  useEffect(() => {
    let active = true;
    if (!key || !selectedId) {
      setScene(null);
      return;
    }
    setLoadingScene(true);
    boardIdRef.current = selectedId;
    (async () => {
      const loaded = await loadBoardScene(key, selectedId);
      if (!active) return;
      sceneRef.current = loaded;
      setScene(loaded);
      setTitle(list.find((row) => row.id === selectedId)?.title ?? '');
      setLoadingScene(false);
    })();
    return () => {
      active = false;
    };
  }, [key, selectedId, list]);

  useEffect(() => {
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
      void flush();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onChange(elements: readonly unknown[], appState: Record<string, unknown>, files: Record<string, unknown>) {
    const nextAppState = { ...appState } as Record<string, unknown>;
    delete nextAppState.collaborators;
    sceneRef.current = { elements: [...elements], appState: nextAppState, files };
    dirtyRef.current = true;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), 700);
  }

  async function addBoard() {
    if (!key || !project) return;
    await flush();
    const created = await createBoard(key, {
      projectId: project.id,
      ownerId,
      title: `画板 ${list.length + 1}`,
      sortOrder: list.length,
    });
    setList((prev) => [...prev, created]);
    setSelectedId(created.id);
    markSyncing();
  }

  async function removeBoard(id: string) {
    if (!window.confirm('删除这张画板？')) return;
    await deleteBoard(id);
    setList((prev) => {
      const next = prev.filter((row) => row.id !== id);
      if (selectedId === id) setSelectedId(next[0]?.id ?? null);
      return next;
    });
    markSyncing();
  }

  async function commitTitle(next: string) {
    setTitle(next);
    if (!key || !selectedId || !next.trim()) return;
    await renameBoard(key, selectedId, next.trim());
    setList((prev) => prev.map((row) => (row.id === selectedId ? { ...row, title: next.trim() } : row)));
    markSyncing();
  }

  const initialData = scene
    ? {
        elements: scene.elements,
        appState: { ...(scene.appState ?? {}), viewBackgroundColor: (scene.appState?.viewBackgroundColor as string) ?? '#F7F4EC' },
        files: scene.files ?? {},
        scrollToContent: true,
      }
    : { elements: [], appState: { viewBackgroundColor: '#F7F4EC' }, files: {} };

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <ModuleHeader
        title="画板"
        subtitle={project ? `${project.title} · 手绘关系与时间线` : undefined}
        actions={
          <>
            <EncryptedTag />
            <button className="btn" onClick={() => void addBoard()}>
              <Plus size={14} /> 新建画板
            </button>
          </>
        }
      />
      <div className="flex min-h-0 flex-1">
        {!list.length ? (
          <ModuleBody>
            <EmptyState
              icon={<PenTool size={20} />}
              title="还没有画板"
              hint="用无限画布整理人物关系、阵营与时间线，或用它随手画下场景草图。内容加密保存在本机。"
              action={
                <button className="btn btn-primary" onClick={() => void addBoard()}>
                  <Plus size={15} /> 新建画板
                </button>
              }
            />
          </ModuleBody>
        ) : (
          <>
            <div className="w-[168px] shrink-0 space-y-1 border-r border-line p-2">
              {list.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === selectedId) return;
                    void flush();
                    setSelectedId(item.id);
                  }}
                  className={clsx(
                    'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] transition-colors',
                    selectedId === item.id ? 'bg-[#ece9e3] font-medium text-ink' : 'text-muted hover:bg-[#f2f0ec]',
                  )}
                >
                  <PenTool size={12} className="shrink-0 text-[#8a8378]" />
                  <span className="min-w-0 flex-1 truncate">{item.title}</span>
                </button>
              ))}
            </div>

            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-2">
                <input
                  className="min-w-0 flex-1 bg-transparent text-[13px] font-medium text-ink outline-none"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  onBlur={(event) => void commitTitle(event.target.value)}
                />
                <span className="text-[10px] text-faint">自动保存</span>
                <button
                  type="button"
                  title="删除画板"
                  className="rounded p-1 text-[#9a9188] hover:bg-black/5 hover:text-danger"
                  onClick={() => selectedId && void removeBoard(selectedId)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
              <div className="relative min-h-0 flex-1">
                {loadingScene || !scene ? (
                  <div className="flex h-full items-center justify-center text-[12px] text-faint">正在解密画板…</div>
                ) : (
                  <Suspense fallback={<div className="flex h-full items-center justify-center text-[12px] text-faint">正在加载画布…</div>}>
                    <Excalidraw
                      key={selectedId ?? 'board'}
                      initialData={initialData as unknown as never}
                      onChange={onChange as unknown as never}
                      UIOptions={{
                        canvasActions: {
                          loadScene: false,
                          export: { saveFileToDisk: true },
                          saveToActiveFile: false,
                          toggleTheme: false,
                        },
                      }}
                    />
                  </Suspense>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Clock, PenTool, Plus, Trash2, Users } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import {
  createBoard,
  deleteBoard,
  listBoards,
  listCharacters,
  listRelationships,
  loadBoardScene,
  renameBoard,
  saveBoardScene,
  type BoardScene,
  type DecryptedBoard,
} from '@/lib/db/library';
import { EmptyState, EncryptedTag, ModuleBody, ModuleHeader } from '@/features/library/LibraryUI';
import { TimelineView } from '@/features/library/TimelineView';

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
  const [view, setView] = useState<'board' | 'timeline'>('board');
  const [characters, setCharacters] = useState<{ id: string; name: string }[]>([]);
  const excalidrawRef = useRef<unknown>(null);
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

  useEffect(() => {
    let active = true;
    if (!key || !project) return;
    (async () => {
      const list = await listCharacters(key, project.id);
      if (active) setCharacters(list.map((item) => ({ id: item.id, name: item.name })));
    })();
    return () => {
      active = false;
    };
  }, [key, project]);

  async function addCharacterCard(character: { id: string; name: string }) {
    if (!key || !selectedId || !sceneRef.current) return;
    const api = excalidrawRef.current as {
      getSceneElements?: () => unknown[];
      updateScene?: (data: { elements: unknown[] }) => void;
    } | null;
    const existing = (api?.getSceneElements?.() ?? sceneRef.current.elements) as unknown[];
    const index = existing.length;
    const x = 80 + (index % 3) * 280;
    const y = 80 + Math.floor(index / 3) * 160;
    const uid = Date.now();
    const skeletons = [
      {
        type: 'rectangle',
        id: `card-${character.id}-${uid}`,
        x,
        y,
        width: 180,
        height: 72,
        backgroundColor: '#ffffff',
        strokeColor: '#2f2d2a',
        roundness: { type: 3 },
        strokeWidth: 2,
        customData: { entityType: 'character', entityId: character.id },
      },
      {
        type: 'text',
        id: `label-${character.id}-${uid}`,
        text: character.name,
        x: x + 16,
        y: y + 24,
        width: 148,
        fontSize: 16,
        strokeColor: '#2f2d2a',
        textAlign: 'center',
        customData: { entityType: 'character', entityId: character.id },
      },
    ];
    try {
      const { convertToExcalidrawElements } = await import('@excalidraw/excalidraw');
      const created = convertToExcalidrawElements(skeletons as never, { regenerateIds: false });
      const nextElements = [...existing, ...created];
      api?.updateScene?.({ elements: nextElements });
      sceneRef.current = { ...sceneRef.current, elements: nextElements };
      setScene(sceneRef.current);
      dirtyRef.current = true;
      await flush();
    } catch {
      /* ignore */
    }
  }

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

  async function generateRelationsBoard() {
    if (!key || !project) return;
    const characters = await listCharacters(key, project.id);
    if (!characters.length) {
      window.alert('先在「人物」里建几个角色，再生成关系画板。');
      return;
    }
    const relationships = await listRelationships(key, project.id);
    const created = await createBoard(key, {
      projectId: project.id,
      ownerId,
      title: '人物关系图',
      kind: 'character_map',
      sortOrder: list.length,
    });

    const cols = 3;
    const cardW = 180;
    const cardH = 72;
    const positions = new Map<string, { x: number; y: number }>();
    characters.forEach((character, index) => {
      positions.set(character.id, {
        x: 80 + (index % cols) * 280,
        y: 80 + Math.floor(index / cols) * 200,
      });
    });

    const skeletons: Record<string, unknown>[] = [];
    characters.forEach((character) => {
      const point = positions.get(character.id)!;
      skeletons.push({
        type: 'rectangle',
        id: `card-${character.id}`,
        x: point.x,
        y: point.y,
        width: cardW,
        height: cardH,
        backgroundColor: '#ffffff',
        strokeColor: '#2f2d2a',
        roundness: { type: 3 },
        strokeWidth: 2,
        customData: { entityType: 'character', entityId: character.id },
      });
      skeletons.push({
        type: 'text',
        id: `label-${character.id}`,
        text: character.name,
        x: point.x + 16,
        y: point.y + 24,
        width: cardW - 32,
        fontSize: 16,
        strokeColor: '#2f2d2a',
        textAlign: 'center',
        customData: { entityType: 'character', entityId: character.id },
      });
    });

    const cardIds = new Set(characters.map((item) => item.id));
    relationships.forEach((rel) => {
      if (!cardIds.has(rel.fromCharacterId) || !cardIds.has(rel.toCharacterId)) return;
      const from = positions.get(rel.fromCharacterId)!;
      const to = positions.get(rel.toCharacterId)!;
      const x1 = from.x + cardW / 2;
      const y1 = from.y + cardH;
      const x2 = to.x + cardW / 2;
      const y2 = to.y;
      skeletons.push({
        type: 'arrow',
        id: `rel-${rel.id}`,
        x: x1,
        y: y1,
        width: x2 - x1,
        height: y2 - y1,
        strokeColor: '#6c5ce7',
        strokeWidth: 2,
        points: [
          [0, 0],
          [x2 - x1, y2 - y1],
        ],
        startBinding: { elementId: `card-${rel.fromCharacterId}`, focus: 0, gap: 6 },
        endBinding: { elementId: `card-${rel.toCharacterId}`, focus: 0, gap: 6 },
        endArrowhead: 'arrow',
        customData: { entityType: 'relationship', relationshipId: rel.id, label: rel.label },
      });
    });

    try {
      const { convertToExcalidrawElements } = await import('@excalidraw/excalidraw');
      const elements = convertToExcalidrawElements(skeletons as never, { regenerateIds: false });
      const scene: BoardScene = { elements: elements as unknown[], appState: { viewBackgroundColor: '#F7F4EC' } };
      await saveBoardScene(key, created.id, scene);
      setList((prev) => [...prev, created]);
      setSelectedId(created.id);
      markSyncing();
    } catch {
      await deleteBoard(created.id);
      window.alert('生成关系画板失败，请稍后再试。');
    }
  }

  async function removeBoard(id: string) {
    if (!window.confirm('删除这张画板？')) return;
    if (boardIdRef.current === id) {
      if (timer.current) {
        window.clearTimeout(timer.current);
        timer.current = null;
      }
      dirtyRef.current = false;
      sceneRef.current = null;
    }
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
            <div className="flex overflow-hidden rounded-md border border-line">
              <button
                type="button"
                title="画板"
                className={view === 'board' ? 'flex h-7 w-7 items-center justify-center bg-ink text-white' : 'flex h-7 w-7 items-center justify-center text-muted'}
                onClick={() => setView('board')}
              >
                <PenTool size={13} />
              </button>
              <button
                type="button"
                title="时间线"
                className={view === 'timeline' ? 'flex h-7 w-7 items-center justify-center bg-ink text-white' : 'flex h-7 w-7 items-center justify-center text-muted'}
                onClick={() => setView('timeline')}
              >
                <Clock size={13} />
              </button>
            </div>
            <EncryptedTag />
            <button className="btn" onClick={() => void generateRelationsBoard()}>
              <Users size={14} /> 从角色生成
            </button>
            <button className="btn" onClick={() => void addBoard()}>
              <Plus size={14} /> 新建画板
            </button>
          </>
        }
      />
      {view === 'timeline' ? (
        <TimelineView />
      ) : (
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {!list.length ? (
          <ModuleBody>
            <EmptyState
              icon={<PenTool size={20} />}
              title="还没有画板"
              hint="用无限画布整理人物关系、阵营与时间线，或用它随手画下场景草图。内容加密保存在本机。"
              action={
                <div className="flex gap-2">
                  <button className="btn btn-primary" onClick={() => void addBoard()}>
                    <Plus size={15} /> 新建画板
                  </button>
                  <button className="btn" onClick={() => void generateRelationsBoard()}>
                    <Users size={15} /> 从角色生成关系图
                  </button>
                </div>
              }
            />
          </ModuleBody>
        ) : (
          <>
            <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-line p-2 md:w-[168px] md:flex-col md:space-y-1 md:overflow-y-auto md:border-b-0 md:border-r">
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
                    'flex shrink-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] transition-colors md:w-full',
                    selectedId === item.id ? 'bg-[#ece9e3] font-medium text-ink' : 'text-muted hover:bg-[#f2f0ec]',
                  )}
                >
                  <PenTool size={12} className="shrink-0 text-[#8a8378]" />
                  <span className="min-w-0 truncate whitespace-nowrap md:flex-1">{item.title}</span>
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
              <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-4 py-1.5">
                <span className="text-[10px] text-faint">角色托盘</span>
                {characters.length ? (
                  characters.map((character) => (
                    <button
                      key={character.id}
                      type="button"
                      onClick={() => void addCharacterCard(character)}
                      className="rounded-full border border-line bg-white px-2 py-0.5 text-[10px] text-muted hover:border-line-strong"
                    >
                      + {character.name}
                    </button>
                  ))
                ) : (
                  <span className="text-[10px] text-faint">先在「人物」里建立角色</span>
                )}
              </div>
              <div className="relative min-h-0 flex-1">
                {loadingScene || !scene ? (
                  <div className="flex h-full items-center justify-center text-[12px] text-faint">正在解密画板…</div>
                ) : (
                  <Suspense fallback={<div className="flex h-full items-center justify-center text-[12px] text-faint">正在加载画布…</div>}>
                    <Excalidraw
                      key={selectedId ?? 'board'}
                      initialData={initialData as unknown as never}
                      excalidrawAPI={(api) => {
                        excalidrawRef.current = api;
                      }}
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
      )}
    </div>
  );
}

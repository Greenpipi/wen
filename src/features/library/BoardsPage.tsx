import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Clock, History, LayoutGrid, PenTool, Plus, RotateCcw, Trash2, Users, X } from 'lucide-react';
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
import { getBoardVersionScene, listBoardVersions, snapshotBoard } from '@/lib/db/extras';
import { EmptyState, EncryptedTag, ModuleBody, ModuleHeader } from '@/features/library/LibraryUI';
import { TimelineView } from '@/features/library/TimelineView';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import { Tooltip } from '@/components/ui/Tooltip';

const Excalidraw = lazy(async () => {
  const mod = await import('@excalidraw/excalidraw');
  return { default: mod.Excalidraw };
});

function formatVersionTime(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function BoardsPage() {
  const { project, key, markSyncing } = useWorkspace();
  const { ownerId } = useAuth();
  const confirm = useConfirm();
  const [list, setList] = useState<DecryptedBoard[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [scene, setScene] = useState<BoardScene | null>(null);
  const [title, setTitle] = useState('');
  const [loadingScene, setLoadingScene] = useState(false);
  const [view, setView] = useState<'board' | 'timeline'>('board');
  const [characters, setCharacters] = useState<{ id: string; name: string }[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<{ id: string; createdAt: string }[]>([]);
  const [restoring, setRestoring] = useState(false);
  const excalidrawRef = useRef<unknown>(null);
  const sceneRef = useRef<BoardScene | null>(null);
  const boardIdRef = useRef<string | null>(null);
  const timer = useRef<number | null>(null);
  const dirtyRef = useRef(false);
  const lastSnapshotRef = useRef<Map<string, number>>(new Map());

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
    // 每分钟最多存一份快照，避免拖拽过程中产生大量版本
    const boardProjectId = project?.id;
    if (boardProjectId && Date.now() - (lastSnapshotRef.current.get(id) ?? 0) > 60_000) {
      lastSnapshotRef.current.set(id, Date.now());
      await snapshotBoard(key, { id, projectId: boardProjectId, ownerId, scene: current }, '自动').catch(() => {});
    }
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
    if (!(await confirm({ title: '删除这张画板？', confirmLabel: '删除', danger: true }))) return;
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

  async function openHistory() {
    if (!selectedId) return;
    const items = await listBoardVersions(selectedId);
    setVersions(items);
    setHistoryOpen(true);
  }

  async function restoreVersion(versionId: string) {
    if (!key || !selectedId || !project) return;
    const target = await getBoardVersionScene(key, versionId);
    if (!target) return;
    if (
      !(await confirm({
        title: '恢复到这一版？',
        description: '恢复前会先把当前画板存一份快照。',
        confirmLabel: '恢复',
      }))
    )
      return;
    setRestoring(true);
    try {
      const current = sceneRef.current;
      if (current) {
        await snapshotBoard(
          key,
          { id: selectedId, projectId: project.id, ownerId, scene: current },
          '恢复前',
        ).catch(() => {});
      }
      const api = excalidrawRef.current as {
        updateScene?: (data: { elements: unknown[]; appState?: Record<string, unknown> }) => void;
      } | null;
      sceneRef.current = target;
      setScene(target);
      api?.updateScene?.({
        elements: target.elements as unknown[],
        appState: (target.appState ?? {}) as Record<string, unknown>,
      });
      dirtyRef.current = true;
      await flush();
      setVersions(await listBoardVersions(selectedId));
      setHistoryOpen(false);
    } finally {
      setRestoring(false);
    }
  }

  async function autoLayout() {
    const api = excalidrawRef.current as {
      getSceneElements?: () => unknown[];
      updateScene?: (data: { elements: unknown[] }) => void;
    } | null;
    type El = {
      id: string;
      type: string;
      x: number;
      y: number;
      width?: number;
      height?: number;
      points?: unknown;
      startBinding?: { elementId?: string } | null;
      endBinding?: { elementId?: string } | null;
      customData?: { entityId?: string } | null;
    };
    const elements = (api?.getSceneElements?.() ?? sceneRef.current?.elements ?? []) as El[];
    if (!elements.length) return;

    const groupMap = new Map<string, El[]>();
    for (const el of elements) {
      if (el.type === 'arrow') continue;
      const entityId = el.customData?.entityId;
      const key = entityId ? `entity:${entityId}` : `el:${el.id}`;
      const list = groupMap.get(key) ?? [];
      list.push(el);
      groupMap.set(key, list);
    }
    const groups = [...groupMap.values()].map((items) => {
      const minX = Math.min(...items.map((el) => el.x));
      const minY = Math.min(...items.map((el) => el.y));
      const maxX = Math.max(...items.map((el) => el.x + (el.width ?? 0)));
      const maxY = Math.max(...items.map((el) => el.y + (el.height ?? 0)));
      return { items, minX, minY, width: Math.max(maxX - minX, 40), height: Math.max(maxY - minY, 40) };
    });
    if (!groups.length) return;

    groups.sort((a, b) => a.minY - b.minY || a.minX - b.minX);
    const cols = Math.min(4, Math.max(1, Math.ceil(Math.sqrt(groups.length))));
    const cellW = Math.max(...groups.map((group) => group.width)) + 60;
    const cellH = Math.max(...groups.map((group) => group.height)) + 60;

    const moved = new Map<string, El>();
    const placements: { cx: number; cy: number; dx: number; dy: number }[] = [];
    groups.forEach((group, index) => {
      const dx = 80 + (index % cols) * cellW - group.minX;
      const dy = 80 + Math.floor(index / cols) * cellH - group.minY;
      placements.push({
        cx: (group.minX + group.minX + group.width) / 2,
        cy: (group.minY + group.minY + group.height) / 2,
        dx,
        dy,
      });
      for (const el of group.items) moved.set(el.id, { ...el, x: el.x + dx, y: el.y + dy });
    });
    const originalById = new Map(elements.map((el) => [el.id, el]));

    // 绑定的箭头按两端卡片的新位置重算；未绑定或只绑定一端的箭头跟随最近的卡片组位移
    const nextElements = elements.map((el) => {
      if (el.type !== 'arrow') return moved.get(el.id) ?? el;
      const start = el.startBinding?.elementId ? moved.get(el.startBinding.elementId) : undefined;
      const end = el.endBinding?.elementId ? moved.get(el.endBinding.elementId) : undefined;
      if (start && end) {
        const x1 = start.x + (start.width ?? 0) / 2;
        const y1 = start.y + (start.height ?? 0);
        const x2 = end.x + (end.width ?? 0) / 2;
        const y2 = end.y;
        return { ...el, x: x1, y: y1, width: x2 - x1, height: y2 - y1, points: [[0, 0], [x2 - x1, y2 - y1]] };
      }
      // 只有一端绑定：沿用那一端的实际位移
      const boundId = el.startBinding?.elementId ?? el.endBinding?.elementId;
      const boundMoved = boundId ? moved.get(boundId) : undefined;
      const boundOriginal = boundId ? originalById.get(boundId) : undefined;
      if (boundMoved && boundOriginal) {
        return { ...el, x: el.x + (boundMoved.x - boundOriginal.x), y: el.y + (boundMoved.y - boundOriginal.y) };
      }
      // 完全未绑定：按箭头中点找最近的卡片组，整体平移，保持与图的相对位置
      if (!placements.length) return el;
      const cx = el.x + (el.width ?? 0) / 2;
      const cy = el.y + (el.height ?? 0) / 2;
      let nearest = placements[0];
      let best = Number.POSITIVE_INFINITY;
      for (const placement of placements) {
        const dist = (placement.cx - cx) ** 2 + (placement.cy - cy) ** 2;
        if (dist < best) {
          best = dist;
          nearest = placement;
        }
      }
      return { ...el, x: el.x + nearest.dx, y: el.y + nearest.dy };
    });

    api?.updateScene?.({ elements: nextElements });
    sceneRef.current = { ...(sceneRef.current ?? { elements: [] }), elements: nextElements };
    setScene(sceneRef.current);
    dirtyRef.current = true;
    await flush();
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
              <Tooltip label="画板">
                <button
                  type="button"
                  aria-label="画板"
                  className={view === 'board' ? 'flex h-7 w-7 items-center justify-center bg-ink text-white' : 'flex h-7 w-7 items-center justify-center text-muted'}
                  onClick={() => setView('board')}
                >
                  <PenTool size={13} />
                </button>
              </Tooltip>
              <Tooltip label="时间线">
                <button
                  type="button"
                  aria-label="时间线"
                  className={view === 'timeline' ? 'flex h-7 w-7 items-center justify-center bg-ink text-white' : 'flex h-7 w-7 items-center justify-center text-muted'}
                  onClick={() => setView('timeline')}
                >
                  <Clock size={13} />
                </button>
              </Tooltip>
            </div>
            {view === 'board' && selectedId && (
              <button className="btn" onClick={() => void autoLayout()}>
                <LayoutGrid size={14} /> 自动布局
              </button>
            )}
            {view === 'board' && selectedId && (
              <button className="btn" onClick={() => void openHistory()}>
                <History size={14} /> 历史
              </button>
            )}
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
                <Tooltip label="删除画板">
                  <button
                    type="button"
                    aria-label="删除画板"
                    className="rounded p-1 text-[#9a9188] hover:bg-black/5 hover:text-danger"
                    onClick={() => selectedId && void removeBoard(selectedId)}
                  >
                    <Trash2 size={13} />
                  </button>
                </Tooltip>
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
      {historyOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
          onClick={() => setHistoryOpen(false)}
        >
          <div
            className="w-full max-w-[420px] rounded-xl border border-line bg-surface p-4 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <div className="text-[13px] font-medium text-ink">画板历史</div>
                <div className="mt-0.5 text-[10px] text-faint">每分钟最多一份，保留最近 20 个版本，会随作品同步到云端</div>
              </div>
              <button
                type="button"
                className="rounded p-1 text-faint hover:bg-black/5"
                onClick={() => setHistoryOpen(false)}
                aria-label="关闭"
              >
                <X size={14} />
              </button>
            </div>
            {versions.length ? (
              <div className="max-h-[320px] space-y-1 overflow-y-auto">
                {versions.map((version, index) => (
                  <div key={version.id} className="flex items-center gap-2 rounded-md border border-line px-2.5 py-1.5">
                    <span className="min-w-0 flex-1 text-[12px] text-ink">
                      {formatVersionTime(version.createdAt)}
                      {index === 0 && <span className="ml-1.5 text-[10px] text-faint">最新</span>}
                    </span>
                    <button
                      type="button"
                      className="btn px-2 py-1 text-[11px]"
                      disabled={restoring}
                      onClick={() => void restoreVersion(version.id)}
                    >
                      <RotateCcw size={12} /> 恢复
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-6 text-center text-[11px] text-faint">还没有历史版本，编辑后会自动生成快照。</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

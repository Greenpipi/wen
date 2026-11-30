import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import clsx from 'clsx';
import {
  Anchor,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  FileText,
  FolderClosed,
  Lightbulb,
  ListChecks,
  Lock,
  MapPin,
  Minus,
  MoreHorizontal,
  PenTool,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  StickyNote,
  Sun,
  Trash2,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import { useVault } from '@/features/auth/VaultContext';
import { createProject } from '@/lib/db/repo';
import type { DecryptedDocument } from '@/lib/db/repo';
import { schedulePush } from '@/lib/sync';
import { SettingsPopover } from '@/features/settings/SettingsPopover';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import { Tooltip } from '@/components/ui/Tooltip';

interface SidebarProps {
  mobileOpen: boolean;
  mobileMode?: 'more' | 'catalog' | null;
  onClose: () => void;
}

const NAV_GROUPS = [
  {
    label: '写作',
    items: [
      { icon: Sun, label: '今日', key: 'today' },
      { icon: Eye, label: '阅读', key: 'reading' },
      { icon: StickyNote, label: '软木板', key: 'corkboard' },
      { icon: Search, label: '搜索', key: 'search' },
      { icon: Lightbulb, label: '灵感', key: 'inspirations' },
    ],
  },
  {
    label: '设定',
    items: [
      { icon: Users, label: '人物', key: 'characters' },
      { icon: MapPin, label: '地点', key: 'locations' },
      { icon: Anchor, label: '伏笔', key: 'foreshadows' },
    ],
  },
  {
    label: '修订',
    items: [
      { icon: Wrench, label: '补丁', key: 'patches' },
      { icon: ListChecks, label: '体检', key: 'checks' },
    ],
  },
  {
    label: '工具',
    items: [
      { icon: PenTool, label: '画板', key: 'boards' },
      { icon: BookOpen, label: '番外', key: 'extras' },
      { icon: Download, label: '导入导出', key: 'io' },
      { icon: ShieldCheck, label: '账号与安全', key: 'account' },
    ],
  },
] as const;

function typeIcon(type: DecryptedDocument['type']) {
  if (type === 'part') return <FolderClosed size={14} className="shrink-0 text-[#8a8378]" />;
  if (type === 'chapter') return <FileText size={13} className="shrink-0 text-[#8a8378]" />;
  return <Minus size={13} className="shrink-0 text-[#b3ada3]" />;
}

interface DragState {
  id: string;
  title: string;
  x: number;
  y: number;
  overId: string | null;
  dropParentId: string | null;
  beforeId: string | null;
}

export function Sidebar({ mobileOpen, mobileMode, onClose }: SidebarProps) {
  const confirm = useConfirm();
  const { project, projects, docs, current, addDoc, removeDoc, moveDoc, renameDoc, switchProject, deleteProject, renameProject, selectDoc, loading, ensureDocsTitles } = useWorkspace();
  const { ownerId, session, signOut, leaveLocalMode, localMode } = useAuth();
  const { mk, lock } = useVault();
  const navigate = useNavigate();
  const { section } = useParams<{ section?: string }>();

  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [newProject, setNewProject] = useState(false);
  const [projectTitle, setProjectTitle] = useState('');
  const [renamingProjectId, setRenamingProjectId] = useState<string | null>(null);
  const [projectRenameDraft, setProjectRenameDraft] = useState('');
  const [projectMenuId, setProjectMenuId] = useState<string | null>(null);
  const renamingProjectRef = useRef<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(50);
  const switcherRef = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const draggedRef = useRef(false);

  function locateDrop(x: number, y: number, movingId: string): Pick<DragState, 'overId' | 'dropParentId' | 'beforeId'> {
    const empty = { overId: null, dropParentId: null, beforeId: null };
    const element = document.elementFromPoint(x, y)?.closest('[data-binder-id]') as HTMLElement | null;
    if (!element) return empty;
    const targetId = element.dataset.binderId ?? '';
    if (!targetId || targetId === movingId) return empty;
    const target = docs.find((item) => item.id === targetId);
    if (!target) return empty;
    if (target.type === 'chapter') return { overId: target.id, dropParentId: target.id, beforeId: null };
    if (target.type === 'scene' && target.parentId) {
      const rect = element.getBoundingClientRect();
      const after = y > rect.top + rect.height / 2;
      const siblings = docs
        .filter((item) => item.parentId === target.parentId && item.id !== movingId)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      const index = siblings.findIndex((item) => item.id === target.id);
      const next = siblings[after ? index + 1 : index];
      return { overId: target.id, dropParentId: target.parentId, beforeId: next ? next.id : null };
    }
    return empty;
  }

  useEffect(() => {
    if (!drag) return;
    function onMove(event: PointerEvent) {
      event.preventDefault();
      const current = dragRef.current;
      if (!current) return;
      const next = {
        ...current,
        ...locateDrop(event.clientX, event.clientY, current.id),
        x: event.clientX,
        y: event.clientY,
      };
      dragRef.current = next;
      setDrag(next);
    }
    function finish() {
      const current = dragRef.current;
      if (current?.overId) void moveDoc(current.id, current.dropParentId, current.beforeId);
      window.setTimeout(() => {
        draggedRef.current = false;
      }, 0);
      dragRef.current = null;
      setDrag(null);
      document.body.style.userSelect = '';
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        dragRef.current = null;
        setDrag(null);
        document.body.style.userSelect = '';
      }
    }
    const stopTouch = (event: TouchEvent) => event.preventDefault();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    window.addEventListener('touchmove', stopTouch, { passive: false });
    window.addEventListener('keydown', onKey);
    document.body.style.userSelect = 'none';
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      window.removeEventListener('touchmove', stopTouch);
      window.removeEventListener('keydown', onKey);
      document.body.style.userSelect = '';
    };
  }, [drag !== null]);

  function startPress(event: ReactPointerEvent<HTMLDivElement>, doc: DecryptedDocument) {
    if (doc.type !== 'scene') return;
    if ((event.target as HTMLElement).closest('button,input')) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const startX = event.clientX;
    const startY = event.clientY;
    let timer: number | undefined;
    let started = false;
    const cleanup = () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
    };
    const begin = () => {
      if (started) return;
      started = true;
      cleanup();
      draggedRef.current = true;
      navigator.vibrate?.(8);
      const state: DragState = {
        id: doc.id,
        title: doc.title,
        x: startX,
        y: startY,
        overId: null,
        dropParentId: doc.parentId,
        beforeId: null,
      };
      dragRef.current = state;
      setDrag(state);
    };
    const onMove = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) <= 8) return;
      if (ev.pointerType === 'touch' && !started) {
        cleanup();
        return;
      }
      begin();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
    if (event.pointerType === 'touch') timer = window.setTimeout(begin, 280);
  }

  useEffect(() => {
    if (!switcherOpen) return;
    function onOutside(event: MouseEvent) {
      if (switcherRef.current && !switcherRef.current.contains(event.target as Node)) {
        setSwitcherOpen(false);
        setNewProject(false);
      }
    }
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [switcherOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen, onClose]);

  const childrenMap = useMemo(() => {
    const map = new Map<string | null, DecryptedDocument[]>();
    for (const doc of docs) {
      const key = doc.parentId;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(doc);
    }
    for (const list of map.values()) list.sort((a, b) => a.sortOrder - b.sortOrder);
    return map;
  }, [docs]);

  // 目录按 50 条一页展示，只解密当前可见条目的标题
  const flatRows = useMemo(() => {
    const rows: { doc: DecryptedDocument; depth: number }[] = [];
    const walk = (parentId: string | null, depth: number) => {
      for (const doc of childrenMap.get(parentId) ?? []) {
        rows.push({ doc, depth });
        if (!collapsed.has(doc.id)) walk(doc.id, depth + 1);
      }
    };
    walk(null, 0);
    return rows;
  }, [childrenMap, collapsed]);

  useEffect(() => {
    setVisibleCount(50);
  }, [project?.id]);

  useEffect(() => {
    void ensureDocsTitles(flatRows.slice(0, visibleCount).map((row) => row.doc.id));
  }, [flatRows, visibleCount, ensureDocsTitles]);

  function startRename(doc: DecryptedDocument) {
    setEditingId(doc.id);
    setEditValue(doc.title);
  }

  async function commitRename() {
    if (!editingId) return;
    const id = editingId;
    const value = editValue.trim();
    setEditingId(null);
    if (value) await renameDoc(id, value);
  }

  async function createNewProject() {
    if (!mk || !projectTitle.trim()) return;
    const created = await createProject(mk, ownerId, projectTitle.trim());
    if (session) schedulePush(ownerId);
    setProjectTitle('');
    setNewProject(false);
    setSwitcherOpen(false);
    navigate(`/p/${created.id}`);
  }

  function startProjectRename(id: string, title: string) {
    renamingProjectRef.current = id;
    setRenamingProjectId(id);
    setProjectRenameDraft(title);
  }

  function cancelProjectRename() {
    renamingProjectRef.current = null;
    setRenamingProjectId(null);
  }

  async function commitProjectRename() {
    const id = renamingProjectRef.current;
    if (!id) return;
    renamingProjectRef.current = null;
    setRenamingProjectId(null);
    const title = projectRenameDraft.trim();
    if (title) await renameProject(id, title);
  }

  async function removeProject(id: string, title: string) {
    if (
      !(await confirm({
        title: `删除作品「${title}」？`,
        description: '其中的正文、设定和资料会一起删除，无法恢复。',
        confirmLabel: '删除',
        danger: true,
      }))
    )
      return;
    setSwitcherOpen(false);
    await deleteProject(id);
  }

  function toggle(id: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function renderRow(doc: DecryptedDocument, depth: number) {
    const hasChildren = (childrenMap.get(doc.id)?.length ?? 0) > 0;
    const isOpen = !collapsed.has(doc.id);
    const isEditing = editingId === doc.id;
    return (
      <div
        key={doc.id}
        data-binder-id={doc.id}
        data-binder-type={doc.type}
        className={clsx(
          'binder-row group',
          doc.type === 'scene' && 'md:cursor-grab',
          drag?.overId === doc.id && 'bg-[#eadfce]',
        )}
        data-active={current?.id === doc.id}
        data-type={doc.type}
        style={{ paddingLeft: 8 + depth * 14 }}
        onPointerDown={(event) => startPress(event, doc)}
        onClick={() => {
          if (isEditing || draggedRef.current) return;
          selectDoc(doc.id);
          onClose();
        }}
        title={doc.type === 'scene' ? '长按或拖动：排序、移到其他章' : undefined}
      >
        {hasChildren ? (
          <button
            type="button"
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded hover:bg-black/5"
            onClick={(event) => {
              event.stopPropagation();
              toggle(doc.id);
            }}
          >
            {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>
        ) : (
          <span className="w-4 shrink-0" />
        )}
        {typeIcon(doc.type)}
        {isEditing ? (
          <input
            autoFocus
            className="min-w-0 flex-1 rounded border border-line bg-white px-1 py-0.5 text-[13px] outline-none"
            value={editValue}
            onChange={(event) => setEditValue(event.target.value)}
            onBlur={commitRename}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void commitRename();
              if (event.key === 'Escape') setEditingId(null);
            }}
            onClick={(event) => event.stopPropagation()}
          />
        ) : (
          <span className="min-w-0 flex-1 truncate">{doc.title || '读取中…'}</span>
        )}
        {!isEditing && (
          <span className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
            {(doc.type === 'part' || doc.type === 'chapter') && (
              <Tooltip label={doc.type === 'part' ? '新建章节' : '新建场景'}>
                <button
                  type="button"
                  className="flex h-5 w-5 items-center justify-center rounded hover:bg-black/5"
                  onClick={(event) => {
                    event.stopPropagation();
                    void addDoc(doc.id, doc.type === 'part' ? 'chapter' : 'scene');
                  }}
                >
                  <Plus size={12} />
                </button>
              </Tooltip>
            )}
            <Tooltip label="重命名">
              <button
                type="button"
                className="flex h-5 w-5 items-center justify-center rounded hover:bg-black/5"
                onClick={(event) => {
                  event.stopPropagation();
                  startRename(doc);
                }}
              >
                <Pencil size={11} />
              </button>
            </Tooltip>
            <Tooltip label="删除">
              <button
                type="button"
                className="flex h-5 w-5 items-center justify-center rounded text-[#9a9188] hover:bg-black/5 hover:text-danger"
                onClick={async (event) => {
                  event.stopPropagation();
                  if (
                    await confirm({
                      title: `删除「${doc.title || '这一项'}」？`,
                      description: '该项下的子项也会一起删除。',
                      confirmLabel: '删除',
                      danger: true,
                    })
                  )
                    void removeDoc(doc.id);
                }}
              >
                <Trash2 size={11} />
              </button>
            </Tooltip>
          </span>
        )}
      </div>
    );
  }

  return (
    <>
      {mobileOpen && <div className="fixed inset-0 z-30 bg-black/20 md:hidden" onClick={onClose} />}
      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-40 flex w-[80%] max-w-[360px] shrink-0 flex-col rounded-r-2xl border-r border-line bg-sidebar shadow-xl transition-transform md:static md:w-[264px] md:max-w-none md:translate-x-0 md:rounded-none md:shadow-none',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        {mobileMode === 'more' && (
          <div className="flex items-center justify-between px-3 pb-2 pt-3 md:hidden">
            <span className="text-[13px] font-medium text-muted">更多</span>
            <button
              type="button"
              aria-label="关闭"
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted hover:bg-black/5"
              onClick={onClose}
            >
              <X size={16} />
            </button>
          </div>
        )}
        <div className={clsx('px-3 pb-2 pt-3', mobileMode === 'more' && 'hidden md:block')}>
          <div className="relative flex items-center gap-1" ref={switcherRef}>
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-black/5"
              onClick={() => setSwitcherOpen((open) => !open)}
            >
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-ink text-[10px] font-semibold text-white">
                闻语
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  <span className="truncate text-[13px] font-medium">{project?.title ?? '未命名作品'}</span>
                  <ChevronDown size={11} className="shrink-0 text-faint" />
                </div>
                <div className="truncate text-[10px] text-faint">
                  {project?.subtitle || (localMode ? '本地试用' : session?.user.email ?? '已加密')}
                </div>
              </div>
            </button>
            <button
              type="button"
              aria-label="关闭目录"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-black/5 md:hidden"
              onClick={onClose}
            >
              <X size={16} />
            </button>

            {switcherOpen && (
              <div className="wen-fade absolute -left-3 -right-3 top-full z-50 mt-1 max-h-[65vh] overflow-y-auto rounded-xl border border-line bg-white p-2 shadow-[0_12px_32px_rgba(30,25,20,0.14)]">
                <div className="px-2 pb-1 pt-1 text-[10px] uppercase tracking-wider text-faint">作品</div>
                {projects.map((item) => (
                  <div
                    key={item.id}
                    className={clsx(
                      'rounded-md',
                      item.id === project?.id && 'bg-[#f2f0ec]',
                    )}
                  >
                    <div className="flex items-center gap-1">
                      {renamingProjectId === item.id ? (
                        <div className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1">
                          <BookOpen size={13} className="shrink-0 text-muted" />
                          <input
                            autoFocus
                            className="input h-7 min-w-0 flex-1 px-2 py-0 text-[12px]"
                            value={projectRenameDraft}
                            onChange={(event) => setProjectRenameDraft(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') void commitProjectRename();
                              if (event.key === 'Escape') cancelProjectRename();
                            }}
                            onBlur={() => void commitProjectRename()}
                          />
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-2 text-left text-[12px] hover:bg-black/5"
                          onClick={() => {
                            setProjectMenuId(null);
                            setSwitcherOpen(false);
                            switchProject(item.id);
                          }}
                        >
                          <BookOpen size={13} className="shrink-0 text-muted" />
                          <span className="min-w-0 flex-1 truncate">{item.title}</span>
                          {item.id === project?.id && <span className="shrink-0 text-[10px] text-brand">当前</span>}
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`管理作品 ${item.title}`}
                        className="mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded text-[#a8a096] hover:bg-black/5 hover:text-ink"
                        onClick={() => setProjectMenuId((open) => (open === item.id ? null : item.id))}
                      >
                        <MoreHorizontal size={14} />
                      </button>
                    </div>
                    {projectMenuId === item.id && (
                      <div className="flex items-center gap-1 pb-2 pl-8 pr-2">
                        <button
                          type="button"
                          className="rounded px-2 py-1 text-[11px] text-muted hover:bg-black/5 hover:text-ink"
                          onClick={() => {
                            setProjectMenuId(null);
                            startProjectRename(item.id, item.title);
                          }}
                        >
                          重命名
                        </button>
                        <button
                          type="button"
                          className="rounded px-2 py-1 text-[11px] text-muted hover:bg-black/5 hover:text-danger"
                          onClick={() => {
                            setProjectMenuId(null);
                            void removeProject(item.id, item.title);
                          }}
                        >
                          删除
                        </button>
                      </div>
                    )}
                  </div>
                ))}
                <div className="my-1 h-px bg-line" />
                {newProject ? (
                  <div className="flex gap-1 p-1">
                    <input
                      autoFocus
                      className="input h-7 min-w-0 flex-1 px-2 py-0 text-[12px]"
                      placeholder="作品名"
                      value={projectTitle}
                      onChange={(event) => setProjectTitle(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') void createNewProject();
                        if (event.key === 'Escape') setNewProject(false);
                      }}
                    />
                    <button
                      type="button"
                      className="btn h-7 px-2 text-[11px] disabled:opacity-40"
                      disabled={!projectTitle.trim()}
                      onClick={() => void createNewProject()}
                    >
                      建
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-muted hover:bg-[#f2f0ec]"
                    onClick={() => setNewProject(true)}
                  >
                    <Plus size={13} />
                    新建作品
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <nav className={clsx('space-y-0.5 px-2 pt-1', mobileMode === 'more' && 'hidden md:block')}>
          <div className="flex items-center justify-between px-2 pb-1 pt-2">
            <span className="text-[10px] font-medium uppercase tracking-wider text-faint">正文</span>
            <Tooltip label="新建一卷">
              <button
                type="button"
                className="flex h-5 w-5 items-center justify-center rounded text-[#9a9188] hover:bg-black/5"
                onClick={() => void addDoc(null, 'part')}
              >
                <Plus size={12} />
              </button>
            </Tooltip>
          </div>
          <div
            className={clsx(
              'overflow-y-auto pb-1',
              mobileMode === 'catalog' ? 'max-h-[calc(100vh-9.5rem)] md:max-h-[44vh]' : 'max-h-[44vh]',
            )}
          >
            {loading ? (
              <div className="px-2 py-2 text-[12px] text-faint">正在加载目录…</div>
            ) : docs.length === 0 ? (
              <div className="px-2 py-3 text-[12px] leading-5 text-faint">
                还没有内容。
                <button className="ml-1 text-brand" onClick={() => void addDoc(null, 'part')}>
                  新建第一卷
                </button>
              </div>
            ) : (
              <>
                {flatRows.slice(0, visibleCount).map((row) => renderRow(row.doc, row.depth))}
                {flatRows.length > visibleCount && (
                  <button
                    type="button"
                    className="mt-1 w-full rounded-md px-2 py-1.5 text-left text-[12px] text-muted hover:bg-black/5"
                    onClick={() => setVisibleCount((count) => count + 50)}
                  >
                    展开显示剩余 {flatRows.length - visibleCount} 项
                  </button>
                )}
              </>
            )}
          </div>
        </nav>

        <div
          className={clsx(
            'mt-2 min-h-0 flex-1 overflow-y-auto px-2',
            mobileMode === 'catalog' && 'hidden md:block',
          )}
        >
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="pb-1">
              <div className="px-2 pb-1 pt-2 text-[10px] font-medium uppercase tracking-wider text-faint">{group.label}</div>
              {group.items.map(({ icon: Icon, label, key }) => (
                <button
                  key={key}
                  type="button"
                  className="binder-row text-muted"
                  data-active={section === key}
                  onClick={() => {
                    if (project) {
                      navigate(`/p/${project.id}/x/${key}`);
                      onClose();
                    }
                  }}
                >
                  <span className="w-4" />
                  <Icon size={14} className="shrink-0 text-[#8a8378]" />
                  <span className="flex-1">{label}</span>
                </button>
              ))}
            </div>
          ))}
        </div>

        <div
          className={clsx(
            'mt-auto px-3 pb-3 pt-3',
            mobileMode === 'catalog' && 'hidden md:block',
          )}
        >
          <SettingsPopover variant="sidebar" />
          <div className="flex items-center gap-2 rounded-md px-1 py-1 text-[11px] text-muted">
            <span className={clsx('h-1.5 w-1.5 rounded-full', session ? 'bg-[#5c9a78]' : 'bg-[#c2a45a]')} />
            <span className="min-w-0 flex-1 truncate">
              {session ? '端到端加密 · 云端同步' : '端到端加密 · 仅本地'}
            </span>
            <Tooltip label="锁定">
              <button type="button" className="rounded p-1 hover:bg-black/5" onClick={lock} aria-label="锁定">
                <Lock size={13} />
              </button>
            </Tooltip>
            <Tooltip label={localMode ? '退出本地试用' : '退出登录'}>
              <button
                type="button"
                className="rounded p-1 hover:bg-black/5"
                aria-label={localMode ? '退出本地试用' : '退出登录'}
                onClick={async () => {
                  if (localMode) {
                    leaveLocalMode();
                    return;
                  }
                  if (
                    await confirm({
                      title: '退出登录？',
                      description: '本机稿件仍保留，重新登录后可继续。',
                      confirmLabel: '退出',
                    })
                  ) {
                    void signOut();
                  }
                }}
              >
                <MoreHorizontal size={14} />
              </button>
            </Tooltip>
          </div>
          <div className="px-1 pt-1 text-[10px] text-faint">版本 {__BUILD_ID__}</div>
        </div>
      </aside>
      {drag && (
        <div
          className="pointer-events-none fixed z-[70] max-w-[220px] -translate-x-1/2 -translate-y-[130%] truncate rounded-md bg-ink/90 px-2.5 py-1 text-[11px] text-white shadow-lg"
          style={{ left: drag.x, top: drag.y }}
        >
          {drag.title || '场景'}
        </div>
      )}
    </>
  );
}

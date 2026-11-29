import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Anchor,
  Bold,
  Columns2,
  Heading2,
  Italic,
  List,
  Quote,
  Redo2,
  Rows3,
  Strikethrough,
  Undo2,
  Wrench,
} from 'lucide-react';
import clsx from 'clsx';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import { createDocument, loadDocument } from '@/lib/db/repo';
import { createAnnotation, createForeshadow, listAnnotationsForDocument, listCharacters, type DecryptedAnnotation, type DecryptedCharacter } from '@/lib/db/library';
import { buildSuggestItems, computeSuggest, SLASH_COMMANDS, type SuggestItem, type SuggestState } from '@/features/workspace/suggestions';
import { createAnnotationExtension } from '@/features/workspace/annotationExtension';
import { createPageLinkExtension } from '@/features/workspace/pageLinkExtension';
import { countWords, readingMinutes } from '@/lib/text/wordCount';
import { ContinuousEditor } from '@/features/workspace/ContinuousEditor';
import { SaveBadge } from '@/features/workspace/PageHeader';

interface EditorAnchor {
  scrollTop: number;
  from: number;
  to: number;
}

// v2：只记录用户主动滚动/编辑后的位置，旧版“自动跳到文末”留下的记录不再使用
const ANCHOR_PREFIX = 'wen.editorAnchor.v2.';

/** 读取上次离开该文档时的滚动位置与光标位置，切回应用或刷新后可回到原位。 */
function readStoredAnchor(id: string): EditorAnchor | null {
  try {
    const raw = localStorage.getItem(ANCHOR_PREFIX + id);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EditorAnchor>;
    if (typeof parsed.scrollTop !== 'number') return null;
    const from = typeof parsed.from === 'number' ? parsed.from : 1;
    const to = typeof parsed.to === 'number' ? parsed.to : from;
    return { scrollTop: parsed.scrollTop, from, to };
  } catch {
    return null;
  }
}

function storeAnchor(id: string, anchor: EditorAnchor): void {
  try {
    localStorage.setItem(ANCHOR_PREFIX + id, JSON.stringify(anchor));
  } catch {
    /* 隐私模式或存储已满时忽略 */
  }
}

function ToolButton({
  active,
  disabled,
  title,
  onClick,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={clsx(
        'flex h-7 w-7 items-center justify-center rounded text-[#6b655c] transition-colors hover:bg-[#efede8]',
        active && 'bg-[#ece9e3] text-ink',
        disabled && 'opacity-30',
      )}
    >
      {children}
    </button>
  );
}

export function EditorPane() {
  const { current, updateDraft, docs, selectDoc, addDoc, key, project, markSyncing, reloadDocs, docRevision } = useWorkspace();
  const { ownerId } = useAuth();
  const [toast, setToast] = useState<string | null>(null);
  const [selectionWords, setSelectionWords] = useState(0);
  const [showRef, setShowRef] = useState(false);
  const [continuous, setContinuous] = useState(false);
  const [refTitle, setRefTitle] = useState('');
  const [refContent, setRefContent] = useState('');
  const [suggest, setSuggest] = useState<SuggestState | null>(null);
  const [characters, setCharacters] = useState<DecryptedCharacter[]>([]);
  const charactersRef = useRef<DecryptedCharacter[]>([]);
  charactersRef.current = characters;
  const allDocsRef = useRef(docs);
  allDocsRef.current = docs;
  const pageLinkExtension = useMemo(
    () => createPageLinkExtension(() => allDocsRef.current.map((doc) => ({ id: doc.id, title: doc.title }))),
    [],
  );
  const toastTimer = useRef<number | null>(null);
  const draftRef = useRef(updateDraft);
  draftRef.current = updateDraft;
  const annRef = useRef<DecryptedAnnotation[]>([]);
  const annotationExtension = useMemo(() => createAnnotationExtension(() => annRef.current), []);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const anchorRef = useRef<Map<string, EditorAnchor>>(new Map());
  const lastStoredRef = useRef('');
  const lastActivityRef = useRef(0);
  const suppressScrollUntilRef = useRef(0);
  const restoreTimersRef = useRef<number[]>([]);
  const saveTimerRef = useRef<number | null>(null);
  const schedulePersistRef = useRef<() => void>(() => {});
  const currentIdRef = useRef<string | null>(null);
  currentIdRef.current = current?.id ?? null;

  function flash(message: string) {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2200);
  }

  async function captureSelection(kind: 'patch' | 'foreshadow') {
    if (!editor || !current || !key || !project) return;
    const { from, to } = editor.state.selection;
    const text = from === to ? '' : editor.state.doc.textBetween(from, to, ' ').trim();
    if (!text) {
      flash('先在正文里选中一段文字');
      return;
    }
    const title = text.length > 24 ? `${text.slice(0, 24)}…` : text;
    await createAnnotation(key, {
      projectId: project.id,
      ownerId,
      documentId: current.id,
      kind: kind === 'patch' ? 'patch' : 'foreshadow_setup',
      quote: text,
      body: { title: kind === 'patch' ? '待修' : '伏笔', note: '' },
      priority: 'medium',
    });
    if (kind === 'foreshadow') {
      await createForeshadow(key, { projectId: project.id, ownerId, title });
    }
    markSyncing();
    await refreshAnnotations();
    flash(kind === 'patch' ? '已记一条补丁，可在「补丁」里处理' : '已设为伏笔，可在「伏笔」里跟踪');
  }

  async function refreshAnnotations() {
    if (!key || !current || !editor) return;
    const list = await listAnnotationsForDocument(key, current.id);
    annRef.current = list.filter((item) => item.quote.trim().length > 0);
    editor.view.dispatch(editor.state.tr.setMeta('annRefresh', true));
  }

  // 点击未解析的 [[标题]]：就地新建同名场景，链接立刻生效，不打断当前写作
  async function createLinkedPage(title: string) {
    if (!key || !project || !title.trim()) return;
    const existing = docs.find((doc) => doc.title.trim() === title);
    if (existing) {
      selectDoc(existing.id);
      return;
    }
    if (!window.confirm(`还没有「${title}」这个页面，新建一个场景？`)) return;
    const siblings = docs.filter((doc) => doc.parentId === null);
    const sortOrder = siblings.length ? Math.max(...siblings.map((doc) => doc.sortOrder)) + 1 : 0;
    await createDocument(key, {
      projectId: project.id,
      ownerId,
      parentId: null,
      type: 'scene',
      title,
      sortOrder,
    });
    await reloadDocs();
    markSyncing();
    flash(`已新建场景「${title}」，链接已生效`);
  }

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] } }),
      Placeholder.configure({ placeholder: '从这里开始写。别急，先让文字落下来…' }),
      annotationExtension,
      pageLinkExtension,
    ],
    editorProps: {
      attributes: { class: 'tiptap' },
    },
    onUpdate: ({ editor: instance }) => {
      draftRef.current({ content: instance.getHTML() });
      setSuggest(computeSuggest(instance, charactersRef.current, allDocsRef.current));
    },
    onSelectionUpdate: ({ editor: instance }) => {
      const { from, to } = instance.state.selection;
      setSelectionWords(from === to ? 0 : countWords(instance.state.doc.textBetween(from, to, ' ')));
      setSuggest(computeSuggest(instance, charactersRef.current, allDocsRef.current));
      // 只有用户输入/点击造成的光标变化才算“上次编辑位置”，避免程序化定位覆盖记录
      if (Date.now() - lastActivityRef.current < 3000) {
        const id = currentIdRef.current;
        if (id) {
          const prev = anchorRef.current.get(id);
          anchorRef.current.set(id, { scrollTop: prev?.scrollTop ?? 0, from, to });
          schedulePersistRef.current();
        }
      }
    },
  });

  const readAnchor = useCallback((id: string): EditorAnchor | null => {
    const cached = anchorRef.current.get(id);
    if (cached) return cached;
    const stored = readStoredAnchor(id);
    if (stored) anchorRef.current.set(id, stored);
    return stored;
  }, []);

  const storeIfChanged = useCallback((id: string, anchor: EditorAnchor) => {
    const serialized = `${id}|${JSON.stringify(anchor)}`;
    if (serialized === lastStoredRef.current) return;
    lastStoredRef.current = serialized;
    storeAnchor(id, anchor);
  }, []);

  // 只保存内存里“用户真正造成的位置”，不在这里现读 DOM：
  // iOS 切后台瞬间滚动容器可能已被系统重排，现读会拿到 0 并覆盖正确位置。
  const saveAnchor = useCallback(
    (id: string) => {
      const anchor = anchorRef.current.get(id);
      if (anchor) storeIfChanged(id, anchor);
    },
    [storeIfChanged],
  );

  const persistCurrent = useCallback(() => {
    const id = currentIdRef.current;
    if (id) saveAnchor(id);
  }, [saveAnchor]);

  const schedulePersist = useCallback(() => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      persistCurrent();
    }, 250);
  }, [persistCurrent]);
  schedulePersistRef.current = schedulePersist;

  const clearRestoreTimers = useCallback(() => {
    for (const timer of restoreTimersRef.current) window.clearTimeout(timer);
    restoreTimersRef.current = [];
  }, []);

  // 切回/重开时多补几次；一旦在这次恢复开始之后用户有操作，就立刻让位
  const restoreAnchor = useCallback(
    (id: string) => {
      const anchor = readAnchor(id);
      if (!anchor) return;
      const startedAt = Date.now();
      const apply = () => {
        if (lastActivityRef.current > startedAt) return;
        const el = scrollRef.current;
        if (el) el.scrollTop = anchor.scrollTop;
      };
      clearRestoreTimers();
      apply();
      for (const delay of [60, 200, 500, 1000, 1800]) {
        restoreTimersRef.current.push(window.setTimeout(apply, delay));
      }
    },
    [readAnchor, clearRestoreTimers],
  );

  useEffect(() => {
    if (!editor || !current) return;
    const docId = current.id;
    const anchor = readAnchor(docId);
    suppressScrollUntilRef.current = Date.now() + 250;
    editor.commands.setContent(current.content || '', false);
    if (anchor) {
      // 回到上次离开时的光标与滚动位置
      const max = Math.max(1, editor.state.doc.content.size);
      const from = Math.min(Math.max(1, anchor.from), max);
      const to = Math.min(Math.max(from, anchor.to), max);
      editor.commands.setTextSelection({ from, to });
      editor.commands.focus();
      restoreAnchor(docId);
    } else {
      // 没有记录时从顶部开始，而不是自动落到文末
      editor.commands.focus('start');
      const el = scrollRef.current;
      if (el) el.scrollTop = 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, docRevision, editor]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !current) return;
    const onScroll = () => {
      if (Date.now() < suppressScrollUntilRef.current) return;
      // 3 秒内没有任何用户操作却发生的滚动，视为系统重置，直接忽略
      if (Date.now() - lastActivityRef.current > 3000) return;
      const id = currentIdRef.current;
      if (!id) return;
      const prev = anchorRef.current.get(id);
      anchorRef.current.set(id, {
        scrollTop: el.scrollTop,
        from: prev?.from ?? 1,
        to: prev?.to ?? 1,
      });
      schedulePersistRef.current();
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
    };
  }, [current?.id]);

  // 任意用户操作都记为“接管”：既用于识别真实滚动，也用于取消延迟恢复
  useEffect(() => {
    const mark = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener('keydown', mark);
    document.addEventListener('pointerdown', mark, { passive: true });
    document.addEventListener('pointermove', mark, { passive: true });
    document.addEventListener('touchstart', mark, { passive: true });
    document.addEventListener('touchmove', mark, { passive: true });
    document.addEventListener('wheel', mark, { passive: true });
    return () => {
      window.removeEventListener('keydown', mark);
      document.removeEventListener('pointerdown', mark);
      document.removeEventListener('pointermove', mark);
      document.removeEventListener('touchstart', mark);
      document.removeEventListener('touchmove', mark);
      document.removeEventListener('wheel', mark);
    };
  }, []);

  // 定时兜底落盘：只打字不滚动时，也能在 App 被直接回收后恢复光标位置
  useEffect(() => {
    if (!current) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') persistCurrent();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [current?.id, persistCurrent]);

  // 切走时保存、切回时恢复；iOS 常不派发 pagehide，用 blur/focus 兜底
  useEffect(() => {
    const save = () => persistCurrent();
    const restore = () => {
      const id = currentIdRef.current;
      if (id) restoreAnchor(id);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') save();
      else restore();
    };
    window.addEventListener('pagehide', save);
    window.addEventListener('pageshow', restore);
    window.addEventListener('blur', save);
    window.addEventListener('focus', restore);
    document.addEventListener('visibilitychange', onVisibility);
    const id = current?.id;
    return () => {
      if (id) saveAnchor(id);
      clearRestoreTimers();
      window.removeEventListener('pagehide', save);
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('blur', save);
      window.removeEventListener('focus', restore);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [current?.id, persistCurrent, saveAnchor, restoreAnchor, clearRestoreTimers]);

  // 加载当前文档的注释并刷新内联标记
  useEffect(() => {
    let active = true;
    if (!key || !current || !editor) return;
    (async () => {
      const list = await listAnnotationsForDocument(key, current.id);
      if (!active) return;
      annRef.current = list.filter((item) => item.quote.trim().length > 0);
      editor.view.dispatch(editor.state.tr.setMeta('annRefresh', true));
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, current?.id, editor]);

  // 文档标题变化时刷新 [[链接]] 的解析状态
  useEffect(() => {
    if (!editor) return;
    editor.view.dispatch(editor.state.tr.setMeta('linkRefresh', true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, docs]);

  // 分屏参考：加载上一篇正文
  useEffect(() => {
    let active = true;
    if (!showRef || !key || !current) return;
    const index = docs.findIndex((doc) => doc.id === current.id);
    const previous = index > 0 ? docs[index - 1] : null;
    if (!previous) {
      setRefTitle('');
      setRefContent('');
      return;
    }
    (async () => {
      const loaded = await loadDocument(key, previous.id);
      if (!active) return;
      setRefTitle(previous.title);
      setRefContent(loaded?.content ?? '');
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showRef, key, current?.id, docs]);

  useEffect(() => {
    let active = true;
    if (!key || !project) return;
    (async () => {
      const list = await listCharacters(key, project.id);
      if (active) setCharacters(list);
    })();
    return () => {
      active = false;
    };
  }, [key, project]);

  const suggestItems = useMemo(
    () => (suggest ? buildSuggestItems(suggest, characters, docs) : []),
    [suggest, characters, docs],
  );

  useEffect(() => {
    if (!suggest) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSuggest(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [suggest]);

  function applySuggest(item: SuggestItem) {
    if (!editor || !suggest) return;
    const { from, to, type } = suggest;
    if (type === 'slash') {
      const command = SLASH_COMMANDS.find((entry) => entry.id === item.id);
      editor.chain().focus().deleteRange({ from, to }).run();
      command?.run(editor);
    } else if (type === 'mention') {
      editor.chain().focus().insertContentAt({ from, to }, `@${item.label} `).run();
    } else {
      editor.chain().focus().insertContentAt({ from, to }, `[[${item.label}]]`).run();
    }
    setSuggest(null);
  }

  if (!current) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="max-w-[320px]">
          <h2 className="font-serif text-[22px] text-ink">选择一个场景开始写作</h2>
          <p className="mt-2 text-[13px] leading-6 text-muted">
            左侧目录里的章节与场景都已加密保存。也可以直接新建一个场景。
          </p>
          <div className="mt-5 flex flex-col gap-1.5">
            {docs.filter((doc) => doc.type === 'scene').slice(0, 5).map((doc) => (
              <button
                key={doc.id}
                type="button"
                onClick={() => selectDoc(doc.id)}
                className="rounded-md border border-line bg-white px-3 py-2 text-left text-[13px] hover:border-line-strong"
              >
                {doc.title}
              </button>
            ))}
            <button type="button" className="btn mt-2" onClick={() => void addDoc(null, 'scene')}>
              新建场景
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-0.5 overflow-x-auto border-b border-line px-4 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:px-8">
        <ToolButton title="粗体" active={editor?.isActive('bold')} onClick={() => editor?.chain().focus().toggleBold().run()}>
          <Bold size={15} />
        </ToolButton>
        <ToolButton title="斜体" active={editor?.isActive('italic')} onClick={() => editor?.chain().focus().toggleItalic().run()}>
          <Italic size={15} />
        </ToolButton>
        <ToolButton title="删除线" active={editor?.isActive('strike')} onClick={() => editor?.chain().focus().toggleStrike().run()}>
          <Strikethrough size={15} />
        </ToolButton>
        <span className="mx-1.5 h-4 w-px bg-line" />
        <ToolButton title="小标题" active={editor?.isActive('heading', { level: 2 })} onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}>
          <Heading2 size={15} />
        </ToolButton>
        <ToolButton title="列表" active={editor?.isActive('bulletList')} onClick={() => editor?.chain().focus().toggleBulletList().run()}>
          <List size={15} />
        </ToolButton>
        <ToolButton title="引用" active={editor?.isActive('blockquote')} onClick={() => editor?.chain().focus().toggleBlockquote().run()}>
          <Quote size={15} />
        </ToolButton>
        <span className="mx-1.5 h-4 w-px bg-line" />
        <ToolButton title="选中文字设为伏笔" onClick={() => void captureSelection('foreshadow')}>
          <Anchor size={15} />
        </ToolButton>
        <ToolButton title="选中文字记一条补丁" onClick={() => void captureSelection('patch')}>
          <Wrench size={15} />
        </ToolButton>
        <span className="mx-1.5 h-4 w-px bg-line" />
        <ToolButton title="撤销" disabled={!editor?.can().undo()} onClick={() => editor?.chain().focus().undo().run()}>
          <Undo2 size={15} />
        </ToolButton>
        <ToolButton title="重做" disabled={!editor?.can().redo()} onClick={() => editor?.chain().focus().redo().run()}>
          <Redo2 size={15} />
        </ToolButton>
        <span className="mx-1.5 h-4 w-px bg-line" />
        <ToolButton title="分屏参考" active={showRef} onClick={() => setShowRef((value) => !value)}>
          <Columns2 size={15} />
        </ToolButton>
        {(current.type === 'part' || current.type === 'chapter') && (
          <ToolButton title="多场景连写" active={continuous} onClick={() => setContinuous((value) => !value)}>
            <Rows3 size={15} />
          </ToolButton>
        )}
      </div>

      {continuous && (current.type === 'part' || current.type === 'chapter') ? (
        <ContinuousEditor rootDoc={current} />
      ) : (
      <div className="flex min-h-0 flex-1">
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
          <div
            className="wen-editor mx-auto max-w-[760px] px-6 pb-40 pt-7 md:px-10"
            onClick={(event) => {
              const link = (event.target as HTMLElement).closest('[data-doc-id]') as HTMLElement | null;
              if (!link) return;
              const id = link.getAttribute('data-doc-id');
              const title = link.getAttribute('data-doc-title') ?? '';
              event.preventDefault();
              event.stopPropagation();
              if (id) {
                selectDoc(id);
              } else if (title) {
                void createLinkedPage(title);
              }
            }}
          >
            <EditorContent editor={editor} />
          </div>
        </div>
        {showRef && (
          <aside className="hidden w-[280px] shrink-0 overflow-y-auto border-l border-line bg-[#fbfaf8] p-4 lg:block">
            <div className="field-label">当前场景</div>
            <p className="mb-1 text-[12px] text-ink">{current.title}</p>
            <p className="mb-3 text-[11px] leading-5 text-muted">
              {[
                current.meta.sceneGoal && `目标：${current.meta.sceneGoal}`,
                current.meta.sceneConflict && `冲突：${current.meta.sceneConflict}`,
                current.meta.sceneOutcome && `结果：${current.meta.sceneOutcome}`,
                current.meta.synopsis && `摘要：${current.meta.synopsis}`,
              ]
                .filter(Boolean)
                .join('\n') || '还没有填写场景卡与摘要。'}
            </p>
            <div className="field-label">上一篇</div>
            {refTitle ? (
              <>
                <p className="mb-1 text-[12px] text-ink">{refTitle}</p>
                <p className="whitespace-pre-wrap text-[11px] leading-6 text-muted">
                  {refContent.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(-1200) || '（空）'}
                </p>
              </>
            ) : (
              <p className="text-[11px] text-faint">这是第一篇，没有上一篇。</p>
            )}
          </aside>
        )}
      </div>
      )}

      <div className="flex items-center justify-between border-t border-line px-4 py-1.5 text-[11px] text-faint md:px-8">
        <span className="inline-flex items-center gap-2">
          <span>{current.wordCount.toLocaleString('zh-CN')} 字</span>
          <span className="text-line">·</span>
          <span>约 {readingMinutes(current.wordCount)} 分钟</span>
          {selectionWords > 0 && (
            <>
              <span className="text-line">·</span>
              <span className="text-brand">选中 {selectionWords.toLocaleString('zh-CN')} 字</span>
            </>
          )}
        </span>
        <SaveBadge />
      </div>

      {suggest && suggestItems.length > 0 && (
        <div
          className="fixed z-[70] w-[220px] overflow-hidden rounded-lg border border-line bg-surface shadow-[0_12px_32px_rgba(30,25,20,0.18)]"
          style={{ left: suggest.x, top: Math.min(suggest.y, window.innerHeight - 260) }}
        >
          <div className="border-b border-line px-2.5 py-1 text-[10px] text-faint">
            {suggest.type === 'slash' ? '插入' : suggest.type === 'mention' ? '提及角色' : '链接页面'}
          </div>
          <div className="max-h-[220px] overflow-y-auto p-1">
            {suggestItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onMouseDown={(event) => {
                  event.preventDefault();
                  applySuggest(item);
                }}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[12px] text-muted hover:bg-black/5"
              >
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                <span className="shrink-0 text-[10px] text-faint">{item.hint}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {toast && (
        <div className="wen-fade fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-4 py-1.5 text-[12px] text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

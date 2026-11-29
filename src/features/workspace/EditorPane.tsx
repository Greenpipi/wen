import { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Anchor,
  Bold,
  Heading2,
  Italic,
  List,
  Quote,
  Redo2,
  SpellCheck,
  Strikethrough,
  Undo2,
  Wrench,
} from 'lucide-react';
import clsx from 'clsx';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import { createAnnotation, createForeshadow, listAnnotationsForDocument, type DecryptedAnnotation } from '@/lib/db/library';
import { createAnnotationExtension } from '@/features/workspace/annotationExtension';
import { readingMinutes } from '@/lib/text/proofread';
import { countWords } from '@/lib/text/wordCount';
import { ProofreadPanel } from '@/features/workspace/ProofreadPanel';
import { SaveBadge } from '@/features/workspace/PageHeader';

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
  const { current, updateDraft, docs, selectDoc, addDoc, key, project, markSyncing, contentRevision } = useWorkspace();
  const { ownerId } = useAuth();
  const [toast, setToast] = useState<string | null>(null);
  const [showProof, setShowProof] = useState(false);
  const [selectionWords, setSelectionWords] = useState(0);
  const toastTimer = useRef<number | null>(null);
  const draftRef = useRef(updateDraft);
  draftRef.current = updateDraft;
  const annRef = useRef<DecryptedAnnotation[]>([]);
  const annotationExtension = useMemo(() => createAnnotationExtension(() => annRef.current), []);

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

  function locate(needle: string) {
    if (!editor) return;
    const cleaned = needle.replace(/…/g, '').trim();
    if (!cleaned) return;
    let found = -1;
    editor.state.doc.descendants((node, pos) => {
      if (found >= 0) return false;
      if (node.isText && node.text) {
        const index = node.text.indexOf(cleaned);
        if (index >= 0) {
          found = pos + index;
          return false;
        }
      }
      return undefined;
    });
    if (found >= 0) {
      editor.chain().focus().setTextSelection({ from: found, to: found + cleaned.length }).run();
      setShowProof(false);
    } else {
      flash('当前段落外，或已被修改，找不到原文');
    }
  }

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] } }),
      Placeholder.configure({ placeholder: '从这里开始写。别急，先让文字落下来…' }),
      annotationExtension,
    ],
    editorProps: {
      attributes: { class: 'tiptap' },
    },
    onUpdate: ({ editor: instance }) => {
      draftRef.current({ content: instance.getHTML() });
    },
    onSelectionUpdate: ({ editor: instance }) => {
      const { from, to } = instance.state.selection;
      setSelectionWords(from === to ? 0 : countWords(instance.state.doc.textBetween(from, to, ' ')));
    },
  });

  useEffect(() => {
    if (!editor || !current) return;
    editor.commands.setContent(current.content || '', false);
    editor.commands.focus('end');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, editor]);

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

  // 恢复版本后把新内容写入编辑器
  useEffect(() => {
    if (!editor || contentRevision === 0) return;
    editor.commands.setContent(current?.content ?? '', false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentRevision, editor]);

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
      <div className="flex items-center gap-0.5 border-b border-line px-4 py-1.5 md:px-8">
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
        <ToolButton title="校对" onClick={() => setShowProof(true)}>
          <SpellCheck size={15} />
        </ToolButton>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="wen-editor mx-auto max-w-[760px] px-6 pb-40 pt-7 md:px-10">
          <EditorContent editor={editor} />
        </div>
      </div>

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

      {showProof && (
        <ProofreadPanel
          text={editor?.state.doc.textBetween(0, editor.state.doc.content.size, '\n') ?? ''}
          onClose={() => setShowProof(false)}
          onLocate={locate}
        />
      )}

      {toast && (
        <div className="wen-fade fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-4 py-1.5 text-[12px] text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

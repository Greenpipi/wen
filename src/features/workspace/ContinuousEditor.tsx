import { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import { loadDocument, saveDocumentContent, type DocMeta } from '@/lib/db/repo';
import { recordWritingLog } from '@/lib/db/library';
import { countWords } from '@/lib/text/wordCount';
import { createPageLinkExtension } from '@/features/workspace/pageLinkExtension';
import type { DecryptedDocument } from '@/lib/db/repo';

function SceneBlock({
  doc,
  docs,
  cryptoKey,
  ownerId,
  onSaved,
}: {
  doc: DecryptedDocument;
  docs: DecryptedDocument[];
  cryptoKey: CryptoKey | null;
  ownerId: string;
  onSaved: () => void;
}) {
  const [words, setWords] = useState(doc.wordCount);
  const metaRef = useRef<DocMeta>({});
  const saveTimer = useRef<number | null>(null);
  const latestRef = useRef<string | null>(null);
  const savedContentRef = useRef<string | null>(null);
  const savedWordsRef = useRef(doc.wordCount);

  async function persist(html: string) {
    if (!cryptoKey) return;
    await saveDocumentContent(cryptoKey, { id: doc.id, content: html, meta: metaRef.current });
    savedContentRef.current = html;
    const nextWords = countWords(html);
    const delta = nextWords - savedWordsRef.current;
    savedWordsRef.current = nextWords;
    if (delta !== 0) {
      await recordWritingLog(doc.projectId, ownerId, delta, nextWords);
    }
    onSaved();
  }

  const docsRef = useRef(docs);
  docsRef.current = docs;
  const pageLinkExtension = useMemo(
    () => createPageLinkExtension(() => docsRef.current.map((item) => ({ id: item.id, title: item.title }))),
    [],
  );

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] } }),
      Placeholder.configure({ placeholder: '在这一场里继续写…' }),
      pageLinkExtension,
    ],
    editorProps: { attributes: { class: 'tiptap' } },
    onUpdate: ({ editor: instance }) => {
      const html = instance.getHTML();
      latestRef.current = html;
      setWords(countWords(html));
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        void persist(html);
      }, 700);
    },
  });

  useEffect(() => {
    let active = true;
    if (!editor || !cryptoKey) return;
    (async () => {
      const loaded = await loadDocument(cryptoKey, doc.id);
      if (!active || !loaded) return;
      metaRef.current = loaded.meta;
      savedContentRef.current = loaded.content;
      savedWordsRef.current = loaded.wordCount;
      editor.commands.setContent(loaded.content || '', false);
    })();
    return () => {
      active = false;
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      // 离开连写页时把最后一段未落盘的修改补存一次
      const pending = latestRef.current;
      if (pending !== null && cryptoKey && pending !== savedContentRef.current) {
        void saveDocumentContent(cryptoKey, { id: doc.id, content: pending, meta: metaRef.current }).then(onSaved);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, cryptoKey, doc.id]);

  // 目录标题变化时，刷新这一场里 [[链接]] 的解析状态
  useEffect(() => {
    if (!editor) return;
    editor.view.dispatch(editor.state.tr.setMeta('linkRefresh', true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, docs]);

  return (
    <section className="mb-8">
      <div className="mb-2 flex items-center gap-2 text-[11px] text-faint">
        <span className="h-px flex-1 bg-line" />
        <span className="rounded border border-line px-1.5 py-0.5 text-[10px]">{doc.title}</span>
        <span>{words.toLocaleString('zh-CN')} 字</span>
        <span className="h-px flex-1 bg-line" />
      </div>
      <EditorContent editor={editor} />
    </section>
  );
}

export function ContinuousEditor({ rootDoc }: { rootDoc: DecryptedDocument }) {
  const { docs, key, markSyncing, selectDoc, ensureDocsTitles } = useWorkspace();
  const { ownerId } = useAuth();

  const scenes = useMemo(() => {
    const children = new Map<string | null, DecryptedDocument[]>();
    for (const doc of docs) {
      const list = children.get(doc.parentId) ?? [];
      list.push(doc);
      children.set(doc.parentId, list);
    }
    for (const list of children.values()) list.sort((a, b) => a.sortOrder - b.sortOrder);
    const result: DecryptedDocument[] = [];
    const walk = (id: string) => {
      for (const child of children.get(id) ?? []) {
        if (child.type === 'scene') result.push(child);
        walk(child.id);
      }
    };
    walk(rootDoc.id);
    return result;
  }, [docs, rootDoc.id]);

  useEffect(() => {
    void ensureDocsTitles(scenes.map((scene) => scene.id));
  }, [scenes, ensureDocsTitles]);

  if (!scenes.length) {
    return (
      <div className="flex flex-1 items-center justify-center px-6 text-center text-[12px] text-faint">
        这一卷/章下还没有场景。先在左侧新建场景，再回到连写。
      </div>
    );
  }

  return (
    <div
      className="min-h-0 flex-1 overflow-y-auto"
      onClick={(event) => {
        const link = (event.target as HTMLElement).closest('[data-doc-id]') as HTMLElement | null;
        const id = link?.getAttribute('data-doc-id');
        if (!id) return;
        event.preventDefault();
        event.stopPropagation();
        selectDoc(id);
      }}
    >
      <div className="wen-editor mx-auto max-w-[760px] px-6 pb-40 pt-6 md:px-10">
        <div className="mb-6 text-[11px] text-faint">
          连写中 · {scenes.length} 个场景 · 每段自动保存
        </div>
        {scenes.map((scene) => (
          <SceneBlock key={scene.id} doc={scene} docs={docs} cryptoKey={key} ownerId={ownerId} onSaved={markSyncing} />
        ))}
      </div>
    </div>
  );
}

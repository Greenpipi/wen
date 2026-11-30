import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, FileText, List, Minus, Square, Volume2, X } from 'lucide-react';
import clsx from 'clsx';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useImmersiveChrome } from '@/features/workspace/ImmersiveChrome';
import { loadDocument, type DecryptedDocument } from '@/lib/db/repo';
import { readScroll, restoreScroll, writeScroll } from '@/lib/scrollMemory';
import { ModuleBody, ModuleHeader } from '@/features/library/LibraryUI';
import { Tooltip } from '@/components/ui/Tooltip';

interface ReadingUnit {
  id: string;
  title: string;
  type: 'chapter' | 'scene';
}

function buildUnits(docs: DecryptedDocument[], focusDocId?: string | null): ReadingUnit[] {
  const chapterIds = new Set(docs.filter((doc) => doc.type === 'chapter').map((doc) => doc.id));
  const units: ReadingUnit[] = [];
  for (const doc of docs) {
    if (doc.type === 'part') continue;
    if (doc.type === 'scene' && doc.parentId && chapterIds.has(doc.parentId)) continue;
    units.push({ id: doc.id, title: doc.title || '未命名', type: doc.type === 'chapter' ? 'chapter' : 'scene' });
  }
  // 从正文直接进来时，即使这一篇被章聚合掉了，也要能单独读它
  if (focusDocId && !units.some((unit) => unit.id === focusDocId)) {
    const doc = docs.find((item) => item.id === focusDocId);
    if (doc && (doc.type === 'scene' || doc.type === 'chapter')) {
      const unit: ReadingUnit = {
        id: doc.id,
        title: doc.title || '未命名',
        type: doc.type === 'chapter' ? 'chapter' : 'scene',
      };
      const parentIndex = doc.parentId ? units.findIndex((item) => item.id === doc.parentId) : -1;
      if (parentIndex >= 0) units.splice(parentIndex + 1, 0, unit);
      else units.push(unit);
    }
  }
  return units;
}

export function ReadingPage() {
  const { project, docs, key, selectDoc } = useWorkspace();
  const [searchParams] = useSearchParams();
  const focusDocId = searchParams.get('doc');
  const { hidden: chromeHidden, notifyScroll } = useImmersiveChrome();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const appliedFocusRef = useRef<string | null>(null);
  const [html, setHtml] = useState('');
  const [loading, setLoading] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const restoringScrollRef = useRef(false);
  const selectedRef = useRef<string | null>(null);
  const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const units = useMemo(() => buildUnits(docs, focusDocId), [docs, focusDocId]);
  const unitsRef = useRef(units);
  unitsRef.current = units;
  const docsRef = useRef(docs);
  docsRef.current = docs;
  const projectId = project?.id ?? null;
  const index = units.findIndex((unit) => unit.id === selectedId);
  const current = index >= 0 ? units[index] : null;
  selectedRef.current = selectedId;

  // 从正文进入时先读当前那一篇；否则回到上次读的那篇，再从第一篇开始
  useEffect(() => {
    if (!units.length) return;
    if (focusDocId && appliedFocusRef.current !== focusDocId && units.some((unit) => unit.id === focusDocId)) {
      appliedFocusRef.current = focusDocId;
      setSelectedId(focusDocId);
      return;
    }
    if (selectedId && units.some((unit) => unit.id === selectedId)) return;
    let stored: string | null = null;
    if (projectId) {
      try {
        stored = sessionStorage.getItem(`wen.read-sel:${projectId}`);
      } catch {
        stored = null;
      }
    }
    const target = stored && units.some((unit) => unit.id === stored) ? stored : units[0].id;
    setSelectedId(target);
  }, [units, selectedId, projectId, focusDocId]);

  useEffect(() => {
    if (!projectId || !selectedId) return;
    try {
      sessionStorage.setItem(`wen.read-sel:${projectId}`, selectedId);
    } catch {
      // 隐私模式下写入失败不影响阅读
    }
  }, [projectId, selectedId]);

  useEffect(() => {
    let active = true;
    if (!key || !selectedId) return;
    (async () => {
      setLoading(true);
      const unit = unitsRef.current.find((item) => item.id === selectedId);
      let next = '';
      if (unit?.type === 'chapter') {
        const chapter = await loadDocument(key, selectedId);
        next = chapter?.content ?? '';
        // 章本身没正文时，按顺序拼接下辖场景，保持与导出一致的阅读结果
        if (!next.trim()) {
          const scenes = docsRef.current
            .filter((doc) => doc.type === 'scene' && doc.parentId === selectedId)
            .sort((a, b) => a.sortOrder - b.sortOrder);
          const parts = await Promise.all(scenes.map((scene) => loadDocument(key, scene.id)));
          next = parts
            .map((part) => part?.content ?? '')
            .filter((text) => text.trim())
            .join('<hr />');
        }
      } else {
        const doc = await loadDocument(key, selectedId);
        next = doc?.content ?? '';
      }
      if (!active) return;
      setHtml(next);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [key, selectedId]);

  // 正文渲染出来后恢复这一篇的滚动位置
  useEffect(() => {
    if (loading || !selectedId) return;
    const el = scrollRef.current;
    if (!el) return;
    const saved = readScroll(`read:${selectedId}`) ?? 0;
    restoringScrollRef.current = true;
    const cancel = restoreScroll(el, saved);
    const timer = window.setTimeout(() => {
      restoringScrollRef.current = false;
    }, 90);
    return () => {
      cancel();
      window.clearTimeout(timer);
    };
  }, [loading, selectedId, html]);

  function stopSpeech() {
    if (!speechSupported) return;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }

  function toggleSpeech() {
    if (!speechSupported) return;
    if (speaking) {
      stopSpeech();
      return;
    }
    const doc = new DOMParser().parseFromString(html || '', 'text/html');
    const text = (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = 1;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  }

  useEffect(() => {
    return () => {
      if (speechSupported) window.speechSynthesis.cancel();
    };
  }, [speechSupported]);

  function openUnit(id: string) {
    stopSpeech();
    // 切换期间内容变短可能触发滚动钳制，先暂停记录，等恢复完成再继续
    restoringScrollRef.current = true;
    setSelectedId(id);
  }

  function go(step: number) {
    const next = units[index + step];
    if (next) openUnit(next.id);
  }

  const toc = (
    <nav className="space-y-0.5">
      {units.map((unit, i) => (
        <button
          key={unit.id}
          type="button"
          onClick={() => {
            openUnit(unit.id);
            setTocOpen(false);
          }}
          className={clsx(
            'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12px] transition-colors',
            unit.id === selectedId ? 'bg-[#e8e5df] font-medium text-ink' : 'text-muted hover:bg-[#f2f0ec]',
          )}
        >
          <span className="w-5 shrink-0 text-right font-mono text-[10px] text-faint">{i + 1}</span>
          {unit.type === 'scene' ? (
            <Minus size={12} className="shrink-0 text-faint" />
          ) : (
            <FileText size={12} className="shrink-0 text-[#8a8378]" />
          )}
          <span className="min-w-0 flex-1 truncate">{unit.title}</span>
        </button>
      ))}
    </nav>
  );

  if (!units.length) {
    return (
      <>
        <ModuleHeader title="阅读模式" subtitle={project?.title} />
        <ModuleBody>
          <div className="py-20 text-center text-[13px] text-muted">还没有可阅读的章节。先写一点吧。</div>
        </ModuleBody>
      </>
    );
  }

  return (
    <>
      <ModuleHeader
        title="阅读模式"
        subtitle={project?.title}
        actions={
          <>
            {speechSupported && (
              <button type="button" className="btn text-[12px]" onClick={toggleSpeech} disabled={loading}>
                {speaking ? <Square size={12} /> : <Volume2 size={14} />}
                {speaking ? '停止朗读' : '朗读'}
              </button>
            )}
            <button type="button" className="btn text-[12px] lg:hidden" onClick={() => setTocOpen((open) => !open)}>
              <List size={14} /> 目录
            </button>
            <Tooltip label="关闭阅读，回到这一篇的编辑">
              <button
                type="button"
                className="btn text-[12px]"
                aria-label="关闭阅读，回到这一篇的编辑"
                onClick={() => selectedId && selectDoc(selectedId)}
              >
                <X size={14} /> 关闭
              </button>
            </Tooltip>
          </>
        }
      />
      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-[220px] shrink-0 overflow-y-auto border-r border-line px-3 py-4 lg:block">
          <div className="mb-2 px-2 text-[10px] font-medium uppercase tracking-wider text-faint">
            目录 · {units.length} 篇
          </div>
          {toc}
        </aside>

        <div
          ref={scrollRef}
          data-immersive-scroll=""
          className="min-h-0 flex-1 overflow-y-auto"
          onScroll={(event) => {
            const el = event.currentTarget;
            if (restoringScrollRef.current) return;
            const id = selectedRef.current;
            if (id) writeScroll(`read:${id}`, el.scrollTop);
            notifyScroll(el);
          }}
        >
          {tocOpen && (
            <div className="border-b border-line bg-sidebar px-4 py-3 lg:hidden">
              <div className="mb-2 text-[10px] font-medium uppercase tracking-wider text-faint">目录 · {units.length} 篇</div>
              {toc}
            </div>
          )}

          <article className="mx-auto max-w-[760px] px-6 py-8 md:px-10 md:py-12">
            <div className="mb-6 border-b border-line pb-4">
              <div className="text-[11px] text-faint">
                第 {index + 1} / {units.length} 篇 · 只读
              </div>
              <h2 className="mt-1 font-serif text-[22px] leading-snug text-ink md:text-[26px]">
                {current?.title ?? '未命名'}
              </h2>
            </div>

            {loading ? (
              <p className="py-10 text-center text-[12px] text-faint">加载中…</p>
            ) : html.trim() ? (
              <div className="wen-editor">
                <div className="tiptap" dangerouslySetInnerHTML={{ __html: html }} />
              </div>
            ) : (
              <p className="py-10 text-center text-[12px] text-faint">这一篇还没有正文。</p>
            )}

            <div className="mt-10 flex items-center justify-between border-t border-line pt-5">
              <button
                type="button"
                className="btn text-[12px] disabled:opacity-40"
                disabled={index <= 0}
                onClick={() => go(-1)}
              >
                <ChevronLeft size={14} /> 上一篇
              </button>
              <button
                type="button"
                className="btn text-[12px] disabled:opacity-40"
                disabled={index >= units.length - 1}
                onClick={() => go(1)}
              >
                下一篇 <ChevronRight size={14} />
              </button>
            </div>
          </article>
        </div>
      </div>
      {chromeHidden && selectedId && (
        <button
          type="button"
          onClick={() => selectDoc(selectedId)}
          aria-label="关闭阅读，回到编辑"
          className="fixed right-4 top-3 z-30 flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface/95 text-ink shadow-md backdrop-blur transition-opacity"
        >
          <X size={16} />
        </button>
      )}
    </>
  );
}

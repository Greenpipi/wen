import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { Check, GripVertical, ImagePlus, Plus, Settings2, StickyNote } from 'lucide-react';
import clsx from 'clsx';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { loadDocument, placeDocument, saveDocumentContent, type DecryptedDocument } from '@/lib/db/repo';
import { ModuleHeader } from '@/features/library/LibraryUI';
import { Select } from '@/components/ui/Select';
import { Tooltip } from '@/components/ui/Tooltip';
import { MetadataSettingsDialog } from '@/features/workspace/MetadataSettingsDialog';

type CardSize = 's' | 'm' | 'l';

interface CardData {
  doc: DecryptedDocument;
  synopsis: string;
  status: string;
  label: string;
  tags: string[];
  storyTime: string;
}

type SortMode = 'manual' | 'label' | 'status' | 'storyTime';

const SIZE_CLASS: Record<CardSize, string> = {
  s: 'w-[150px]',
  m: 'w-[200px]',
  l: 'w-[268px]',
};

const SIZE_LABEL: Record<CardSize, string> = { s: '小', m: '中', l: '大' };

const CLAMP: Record<CardSize, string> = {
  s: 'line-clamp-2',
  m: 'line-clamp-4',
  l: 'line-clamp-6',
};

const BACKGROUNDS: { key: string; label: string; style: CSSProperties }[] = [
  {
    key: 'cork',
    label: '软木',
    style: {
      backgroundColor: '#c8a06a',
      backgroundImage:
        'radial-gradient(rgba(110,72,34,0.20) 1px, transparent 1.3px), radial-gradient(rgba(255,240,210,0.18) 1px, transparent 1.3px), linear-gradient(135deg, #cfa874, #b78c58)',
      backgroundSize: '7px 7px, 11px 11px, 100% 100%',
    },
  },
  {
    key: 'paper',
    label: '纸面',
    style: {
      backgroundColor: '#f3efe6',
      backgroundImage: 'radial-gradient(rgba(0,0,0,0.025) 1px, transparent 1px)',
      backgroundSize: '9px 9px',
    },
  },
  {
    key: 'dark',
    label: '深色',
    style: {
      backgroundColor: '#26231f',
      backgroundImage: 'radial-gradient(rgba(255,255,255,0.035) 1px, transparent 1px)',
      backgroundSize: '9px 9px',
    },
  },
];

function bySort(a: DecryptedDocument, b: DecryptedDocument): number {
  return a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt);
}

export function CorkboardPage() {
  const { project, docs, key, addDoc, moveDoc, selectDoc, ensureDocsTitles, reloadDocs, markSyncing, metadataConfig } =
    useWorkspace();
  const projectId = project?.id ?? '';

  const [containerId, setContainerId] = useState<string>('root');
  const [cards, setCards] = useState<CardData[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [editingCard, setEditingCard] = useState<CardData | null>(null);
  const [synopsisDraft, setSynopsisDraft] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropBeforeId, setDropBeforeId] = useState<string | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [size, setSize] = useState<CardSize>('m');
  const [background, setBackground] = useState('cork');
  const [bgImage, setBgImage] = useState<string | null>(null);
  const [filterLabel, setFilterLabel] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('manual');
  const [metaSettingsOpen, setMetaSettingsOpen] = useState(false);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // 每个作品单独记住卡片尺寸与背景
  useEffect(() => {
    if (!projectId) return;
    const savedSize = localStorage.getItem(`wen.cork.size.${projectId}`);
    if (savedSize === 's' || savedSize === 'm' || savedSize === 'l') setSize(savedSize);
    const savedBg = localStorage.getItem(`wen.cork.bg.${projectId}`);
    if (savedBg) setBackground(savedBg);
    const savedImage = localStorage.getItem(`wen.cork.image.${projectId}`);
    setBgImage(savedImage || null);
    setContainerId('root');
    setSelected(null);
    setFilterLabel('');
    setFilterStatus('');
    setSortMode('manual');
  }, [projectId]);

  useEffect(() => {
    if (!projectId) return;
    localStorage.setItem(`wen.cork.size.${projectId}`, size);
    localStorage.setItem(`wen.cork.bg.${projectId}`, background);
  }, [projectId, size, background]);

  const containers = useMemo(() => {
    const parts = docs.filter((doc) => doc.type === 'part').sort(bySort);
    const chapters = docs.filter((doc) => doc.type === 'chapter').sort(bySort);
    return [
      { id: 'root', label: '全部（顶层）' },
      ...parts.map((part) => ({ id: part.id, label: `卷 · ${part.title}` })),
      ...chapters.map((chapter) => ({ id: chapter.id, label: `章 · ${chapter.title}` })),
    ];
  }, [docs]);

  const children = useMemo(() => {
    const parentId = containerId === 'root' ? null : containerId;
    return docs.filter((doc) => doc.parentId === parentId).sort(bySort);
  }, [docs, containerId]);

  useEffect(() => {
    let active = true;
    if (!key || !children.length) {
      setCards([]);
      return;
    }
    void ensureDocsTitles(children.map((doc) => doc.id));
    (async () => {
      const next: CardData[] = [];
      for (const doc of children) {
        const loaded = await loadDocument(key, doc.id);
        const meta = loaded?.meta ?? {};
        next.push({
          doc,
          synopsis: meta.synopsis ?? '',
          status: meta.status ?? '',
          label: meta.label ?? '',
          tags: meta.tags ?? [],
          storyTime: meta.storyTime ?? '',
        });
      }
      if (active) setCards(next);
    })();
    return () => {
      active = false;
    };
  }, [key, children, ensureDocsTitles]);

  const containerType = containerId === 'root' ? null : docs.find((doc) => doc.id === containerId)?.type ?? null;
  const newType = containerType === 'chapter' ? 'scene' : 'chapter';
  const selectedCard = cards.find((card) => card.doc.id === selected) ?? null;
  // 筛选或非手动排序时，拖拽会导致顺序与视图不一致，先禁用拖动
  const canReorder = sortMode === 'manual' && !filterLabel && !filterStatus;
  const visibleCards = useMemo(() => {
    let list = cards;
    if (filterLabel) list = list.filter((card) => card.label === filterLabel);
    if (filterStatus) list = list.filter((card) => card.status === filterStatus);
    if (sortMode === 'manual') return list;
    const labelOrder = new Map(metadataConfig.labels.map((option, index) => [option.value, index]));
    const statusOrder = new Map(metadataConfig.statuses.map((option, index) => [option.value, index]));
    return [...list].sort((a, b) => {
      if (sortMode === 'label') {
        return (
          (labelOrder.get(a.label) ?? Number.MAX_SAFE_INTEGER) -
            (labelOrder.get(b.label) ?? Number.MAX_SAFE_INTEGER) ||
          a.doc.title.localeCompare(b.doc.title, 'zh-CN')
        );
      }
      if (sortMode === 'status') {
        return (
          (statusOrder.get(a.status) ?? Number.MAX_SAFE_INTEGER) -
            (statusOrder.get(b.status) ?? Number.MAX_SAFE_INTEGER) ||
          a.doc.title.localeCompare(b.doc.title, 'zh-CN')
        );
      }
      if (!a.storyTime) return b.storyTime ? 1 : 0;
      if (!b.storyTime) return -1;
      return a.storyTime.localeCompare(b.storyTime, 'zh-CN');
    });
  }, [cards, filterLabel, filterStatus, sortMode, metadataConfig]);
  // 已选卡片可移动的目标：场景 → 章；章 → 卷或顶层
  const destinations = useMemo(() => {
    if (!selectedCard) return [];
    if (selectedCard.doc.type === 'scene') {
      return docs
        .filter((doc) => doc.type === 'chapter' && doc.id !== selectedCard.doc.parentId)
        .sort(bySort)
        .map((doc) => ({ id: doc.id, label: doc.title || '未命名章' }));
    }
    if (selectedCard.doc.type === 'chapter') {
      return [
        ...docs
          .filter((doc) => doc.type === 'part' && doc.id !== selectedCard.doc.parentId)
          .sort(bySort)
          .map((doc) => ({ id: doc.id, label: `卷 · ${doc.title || '未命名'}` })),
        ...(selectedCard.doc.parentId ? [{ id: '__root__', label: '移到顶层' }] : []),
      ];
    }
    return [];
  }, [selectedCard, docs]);
  const bgStyle = useMemo<CSSProperties>(() => {
    if (background === 'image' && bgImage) {
      return {
        backgroundColor: '#2a2723',
        backgroundImage: `url(${bgImage})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      };
    }
    return BACKGROUNDS.find((item) => item.key === background)?.style ?? BACKGROUNDS[0].style;
  }, [background, bgImage]);

  /**
   * 根据指针位置算出“插到哪张卡前面”。
   * 按 flex 换行的阅读顺序判断：指针在某行内且位于卡片左半 → 插到这张卡前；
   * 指针在某行上方 → 插到这一行第一张卡前；都不满足则返回 null（排到最后）。
   */
  function computeDropBeforeId(clientX: number, clientY: number, draggedId: string): string | null {
    const nodes = gridRef.current
      ? Array.from(gridRef.current.querySelectorAll<HTMLElement>('[data-card-id]'))
      : [];
    for (const node of nodes) {
      const id = node.getAttribute('data-card-id');
      if (!id || id === draggedId) continue;
      const rect = node.getBoundingClientRect();
      if (clientY < rect.top) return id;
      if (clientY <= rect.bottom && clientX < rect.left + rect.width / 2) return id;
    }
    return null;
  }

  // 松手时按当前指针位置重排，而不是只认“正好落在某张卡上”
  async function applyDrop(id: string, clientX: number, clientY: number) {
    setDragId(null);
    setDropBeforeId(null);
    setDropActive(false);
    if (!id) return;
    const beforeId = computeDropBeforeId(clientX, clientY, id);
    const ids = cards.map((card) => card.doc.id).filter((cardId) => cardId !== id);
    const index = beforeId ? ids.indexOf(beforeId) : -1;
    if (index >= 0) ids.splice(index, 0, id);
    else ids.push(id);
    const parentId = containerId === 'root' ? null : containerId;
    await placeDocument(id, parentId, ids);
    await reloadDocs();
    markSyncing();
  }

  // 触屏没有原生 HTML5 drag，用 Pointer 事件模拟按住拖动
  function startPointerDrag(event: ReactPointerEvent<HTMLElement>, id: string) {
    if (!canReorder || event.pointerType === 'mouse') return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragId(id);
    setDropBeforeId(null);
    setDropActive(true);
  }

  function movePointerDrag(event: ReactPointerEvent<HTMLElement>) {
    if (!dragId || event.pointerType === 'mouse') return;
    setDropBeforeId(computeDropBeforeId(event.clientX, event.clientY, dragId));
    setDropActive(true);
  }

  function endPointerDrag(event: ReactPointerEvent<HTMLElement>) {
    if (!dragId || event.pointerType === 'mouse') return;
    void applyDrop(dragId, event.clientX, event.clientY);
  }

  // 软木板上原地新建卡片，不跳进编辑器
  async function createCardInPlace() {
    const parentId = containerId === 'root' ? null : containerId;
    const id = await addDoc(parentId, newType, { openEditor: false });
    if (id) setSelected(id);
  }

  // 直接在板上改标签 / 状态，写回文档元数据
  async function saveCardMeta(card: CardData, patch: { label?: string; status?: string }) {
    if (!key) return;
    const loaded = await loadDocument(key, card.doc.id);
    const meta = { ...(loaded?.meta ?? {}), ...patch };
    await saveDocumentContent(key, { id: card.doc.id, content: loaded?.content ?? '', meta });
    setCards((prev) =>
      prev.map((item) =>
        item.doc.id === card.doc.id
          ? {
              ...item,
              label: meta.label ?? '',
              status: meta.status ?? '',
            }
          : item,
      ),
    );
    markSyncing();
  }

  // 双击卡片编辑梗概：写回文档 meta.synopsis，不改动正文
  async function saveSynopsis() {
    const card = editingCard;
    if (!card || !key) return;
    const loaded = await loadDocument(key, card.doc.id);
    const meta = { ...(loaded?.meta ?? {}), synopsis: synopsisDraft.trim() };
    await saveDocumentContent(key, { id: card.doc.id, content: loaded?.content ?? '', meta });
    const nextSynopsis = meta.synopsis;
    setCards((prev) => prev.map((item) => (item.doc.id === card.doc.id ? { ...item, synopsis: nextSynopsis } : item)));
    setEditingCard(null);
    markSyncing();
  }

  function pickImage(file: File) {
    if (file.size > 1.6 * 1024 * 1024) {
      window.alert('背景图请小于 1.6MB，避免占满本机存储。');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const url = typeof reader.result === 'string' ? reader.result : null;
      if (!url) return;
      setBgImage(url);
      setBackground('image');
      try {
        localStorage.setItem(`wen.cork.image.${projectId}`, url);
      } catch {
        // 图片过大无法缓存时，本次仍然可用
      }
    };
    reader.readAsDataURL(file);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <ModuleHeader
        title="软木板"
        subtitle={project ? `${project.title} · 当前文件夹里的卡片` : undefined}
        actions={
          <>
            <Select
              className="w-[200px]"
              value={containerId}
              options={containers.map((item) => ({ value: item.id, label: item.label }))}
              onChange={(value) => {
                setContainerId(value);
                setSelected(null);
              }}
            />
            <div className="flex overflow-hidden rounded-md border border-line">
              {(['s', 'm', 'l'] as CardSize[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={clsx(
                    'flex h-7 w-7 items-center justify-center text-[11px]',
                    size === value ? 'bg-ink text-white' : 'text-muted',
                  )}
                  onClick={() => setSize(value)}
                  title={`卡片${SIZE_LABEL[value]}`}
                >
                  {SIZE_LABEL[value]}
                </button>
              ))}
            </div>
            <div className="flex overflow-hidden rounded-md border border-line">
              {BACKGROUNDS.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  title={item.label}
                  className={clsx('h-7 w-7 border-r border-line last:border-r-0', background === item.key && 'ring-2 ring-inset ring-brand')}
                  style={item.style}
                  onClick={() => setBackground(item.key)}
                />
              ))}
              <Tooltip label="自定义背景图">
                <button
                  type="button"
                  aria-label="自定义背景图"
                  className={clsx(
                    'flex h-7 w-7 items-center justify-center',
                    background === 'image' ? 'bg-ink text-white' : 'text-muted',
                  )}
                  onClick={() => fileRef.current?.click()}
                >
                  <ImagePlus size={13} />
                </button>
              </Tooltip>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) pickImage(file);
                event.target.value = '';
              }}
            />
            <Tooltip label="元数据设置">
              <button
                type="button"
                className="btn px-2"
                aria-label="元数据设置"
                onClick={() => setMetaSettingsOpen(true)}
              >
                <Settings2 size={14} />
              </button>
            </Tooltip>
            <button className="btn" onClick={() => void createCardInPlace()}>
              <Plus size={14} /> 新建{newType === 'scene' ? '场景' : '章节'}
            </button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-5 py-2 text-[11px] text-faint">
        <span>筛选</span>
        <Select
          size="sm"
          className="w-[128px]"
          value={filterLabel}
          options={[
            { value: '', label: '全部标签' },
            ...metadataConfig.labels.map((option) => ({ value: option.value, label: option.label })),
          ]}
          onChange={setFilterLabel}
          ariaLabel="筛选标签"
        />
        <Select
          size="sm"
          className="w-[128px]"
          value={filterStatus}
          options={[
            { value: '', label: '全部状态' },
            ...metadataConfig.statuses.map((option) => ({ value: option.value, label: option.label })),
          ]}
          onChange={setFilterStatus}
          ariaLabel="筛选状态"
        />
        <span className="ml-2">排序</span>
        <Select
          size="sm"
          className="w-[128px]"
          value={sortMode}
          options={[
            { value: 'manual', label: '手动顺序' },
            { value: 'label', label: '按标签' },
            { value: 'status', label: '按状态' },
            { value: 'storyTime', label: '按故事时间' },
          ]}
          onChange={(value) => setSortMode(value as SortMode)}
          ariaLabel="排序方式"
        />
        {(filterLabel || filterStatus || sortMode !== 'manual') && (
          <button
            type="button"
            className="rounded border border-line px-2 py-0.5 text-[10px] text-muted hover:border-line-strong"
            onClick={() => {
              setFilterLabel('');
              setFilterStatus('');
              setSortMode('manual');
            }}
          >
            重置
          </button>
        )}
        <span className="ml-auto">
          {visibleCards.length} / {cards.length} 张
        </span>
      </div>

      {selectedCard && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-5 py-2 text-[11px]">
          <span className="min-w-0 truncate text-muted">
            已选：<span className="text-ink">{selectedCard.doc.title || '未命名'}</span>
          </span>
          <button className="btn px-2 py-1 text-[11px]" onClick={() => selectDoc(selectedCard.doc.id)}>
            打开
          </button>
          <Select
            size="sm"
            className="w-[132px]"
            value={selectedCard.label}
            options={[
              { value: '', label: '无标签' },
              ...metadataConfig.labels.map((option) => ({ value: option.value, label: option.label })),
            ]}
            onChange={(value) => void saveCardMeta(selectedCard, { label: value })}
            ariaLabel="卡片标签"
          />
          <Select
            size="sm"
            className="w-[132px]"
            value={selectedCard.status}
            options={[
              { value: '', label: '无状态' },
              ...metadataConfig.statuses.map((option) => ({ value: option.value, label: option.label })),
            ]}
            onChange={(value) => void saveCardMeta(selectedCard, { status: value })}
            ariaLabel="卡片状态"
          />
          {destinations.length > 0 && (
            <label className="ml-auto flex items-center gap-1 text-faint">
              移动到
              <Select
                size="sm"
                className="w-[160px]"
                value=""
                placeholder="选择目标…"
                options={destinations.map((item) => ({ value: item.id, label: item.label }))}
                onChange={(next) => {
                  if (!next) return;
                  void moveDoc(selectedCard.doc.id, next === '__root__' ? null : next, null).then(() => setSelected(null));
                }}
              />
            </label>
          )}
        </div>
      )}

      <div
        className="min-h-0 flex-1 overflow-y-auto"
        style={bgStyle}
        onClick={() => setSelected(null)}
        onDragOver={(event) => {
          if (!dragId) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setDropActive(true);
          setDropBeforeId(computeDropBeforeId(event.clientX, event.clientY, dragId));
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) {
            setDropBeforeId(null);
            setDropActive(false);
          }
        }}
        onDrop={(event) => {
          if (!dragId) return;
          event.preventDefault();
          void applyDrop(dragId, event.clientX, event.clientY);
        }}
      >
        <div className="mx-auto max-w-[1180px] px-5 py-6">
          {cards.length === 0 ? (
            <div className="flex min-h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-white/40 bg-black/5 text-center backdrop-blur-sm">
              <StickyNote size={26} className="text-white/70" />
              <p className="mt-3 text-[13px] text-white/90">这个文件夹还没有卡片</p>
              <p className="mt-1 text-[11px] text-white/60">新建{newType === 'scene' ? '场景' : '章节'}，或切换到其他文件夹</p>
            </div>
          ) : visibleCards.length === 0 ? (
            <div className="flex min-h-[200px] flex-col items-center justify-center rounded-xl border border-dashed border-white/40 bg-black/5 text-center backdrop-blur-sm">
              <p className="text-[13px] text-white/90">没有符合筛选条件的卡片</p>
              <p className="mt-1 text-[11px] text-white/60">调整上方标签或状态筛选</p>
            </div>
          ) : (
            <div ref={gridRef} className="flex flex-wrap items-start gap-4">
              {visibleCards.map((card, index) => {
                const isSelected = selected === card.doc.id;
                const isDropBefore = canReorder && dropActive && dropBeforeId === card.doc.id;
                const labelOption = metadataConfig.labels.find((option) => option.value === card.label);
                const statusOption = metadataConfig.statuses.find((option) => option.value === card.status);
                return (
                  <div
                    key={card.doc.id}
                    data-card-id={card.doc.id}
                    draggable={canReorder}
                    onDragStart={(event) => {
                      if (!canReorder) return;
                      setDragId(card.doc.id);
                      setDropBeforeId(null);
                      setDropActive(false);
                      event.dataTransfer.setData('text/plain', card.doc.id);
                      event.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setDropBeforeId(null);
                      setDropActive(false);
                    }}
                    onClick={(event) => {
                      event.stopPropagation();
                      setSelected(card.doc.id);
                    }}
                    onDoubleClick={() => {
                      setEditingCard(card);
                      setSynopsisDraft(card.synopsis);
                    }}
                    className={clsx(
                      'group relative cursor-pointer select-none rounded-sm border bg-[#fffdf8] px-3 pb-2.5 pt-5 shadow-[0_2px_6px_rgba(60,40,15,0.28)] transition-all',
                      SIZE_CLASS[size],
                      isSelected ? 'border-brand ring-2 ring-brand/30' : 'border-black/10 hover:-translate-y-0.5',
                      isDropBefore && 'ring-2 ring-brand ring-offset-1',
                      dragId === card.doc.id && 'opacity-50',
                    )}
                    style={labelOption ? { backgroundColor: `${labelOption.color}1f` } : undefined}
                  >
                    <span
                      className="absolute left-1/2 top-1.5 h-2.5 w-2.5 -translate-x-1/2 rounded-full shadow-[inset_0_-1px_2px_rgba(0,0,0,0.35),0_1px_1px_rgba(0,0,0,0.25)]"
                      style={{ backgroundColor: labelOption?.color ?? '#b94b3d' }}
                    />
                    <div className="flex items-center gap-1.5 text-[10px] text-[#a49a89]">
                      <span className="font-mono">#{index + 1}</span>
                      <span className="truncate">{card.doc.type === 'scene' ? '场景' : card.doc.type === 'part' ? '卷' : '章节'}</span>
                      <span className="ml-auto shrink-0">{card.doc.wordCount.toLocaleString('zh-CN')} 字</span>
                    </div>
                    <div className="mt-1 line-clamp-2 font-serif text-[13px] leading-5 text-[#33302b]">{card.doc.title || '未命名'}</div>
                    <p className={clsx('mt-1.5 text-[11px] leading-[1.55] text-[#7b7468]', CLAMP[size])}>
                      {card.synopsis || '（暂无摘要）'}
                    </p>
                    {(card.label || card.status || card.tags.length > 0) && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        {labelOption && (
                          <span
                            className="inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[9px]"
                            style={{ backgroundColor: `${labelOption.color}22`, color: labelOption.color }}
                          >
                            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: labelOption.color }} />
                            {labelOption.label}
                          </span>
                        )}
                        {statusOption && (
                          <span
                            className="rounded-sm px-1.5 py-0.5 text-[9px]"
                            style={{ backgroundColor: `${statusOption.color}22`, color: statusOption.color }}
                          >
                            {statusOption.label}
                          </span>
                        )}
                        {card.tags.slice(0, 3).map((tag) => (
                          <span key={tag} className="rounded-sm bg-[#e6ecf3] px-1.5 py-0.5 text-[9px] text-[#5d6f80]">
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                    {canReorder && (
                      <button
                        type="button"
                        aria-label="拖动排序"
                        className="absolute right-1.5 top-1.5 touch-none rounded bg-black/5 p-1 text-[#7b7468] opacity-60 transition-opacity group-hover:opacity-100 focus:opacity-100"
                        style={{ cursor: 'grab' }}
                        onPointerDown={(event) => startPointerDrag(event, card.doc.id)}
                        onPointerMove={movePointerDrag}
                        onPointerUp={endPointerDrag}
                        onPointerCancel={endPointerDrag}
                        onClick={(event) => event.stopPropagation()}
                      >
                        <GripVertical size={11} />
                      </button>
                    )}
                    {isSelected && (
                      <Tooltip label="打开编辑器">
                        <button
                          type="button"
                          aria-label="打开编辑器"
                          className="absolute right-1.5 top-7 rounded bg-black/5 p-1 text-[#7b7468] opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                          onClick={(event) => {
                            event.stopPropagation();
                            selectDoc(card.doc.id);
                          }}
                        >
                          <Check size={11} />
                        </button>
                      </Tooltip>
                    )}
                  </div>
                );
              })}

              <div
                className={clsx(
                  'pointer-events-none flex min-h-[96px] items-center justify-center rounded-sm border border-dashed border-white/45 text-[11px] text-white/70',
                  SIZE_CLASS[size],
                  dropActive && dropBeforeId === null && 'bg-white/15',
                )}
              >
                {dragId ? '松手可排到最后' : canReorder ? '拖动卡片调整顺序' : '清除筛选并切回手动顺序后可拖动'}
              </div>
            </div>
          )}
        </div>
      </div>

      {editingCard && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 p-4"
          onClick={() => setEditingCard(null)}
        >
          <div
            className="w-full max-w-[420px] rounded-xl border border-line bg-surface p-4 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="text-[12px] text-faint">梗概 · {editingCard.doc.title || '未命名'}</div>
            <textarea
              className="mt-2 h-40 w-full resize-none rounded-md border border-line bg-white px-3 py-2 text-[13px] leading-6 text-ink outline-none focus:border-[#b9b1f0]"
              value={synopsisDraft}
              onChange={(event) => setSynopsisDraft(event.target.value)}
              placeholder="写这一场的梗概，只显示在软木板上，不会出现在正文里"
              autoFocus
            />
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" className="btn" onClick={() => setEditingCard(null)}>
                取消
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void saveSynopsis()}>
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      <MetadataSettingsDialog open={metaSettingsOpen} onClose={() => setMetaSettingsOpen(false)} />
    </div>
  );
}

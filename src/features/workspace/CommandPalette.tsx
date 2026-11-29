import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Anchor,
  BookOpen,
  Download,
  Eye,
  FileText,
  Lightbulb,
  ListChecks,
  MapPin,
  PenTool,
  Plus,
  Search,
  ShieldCheck,
  StickyNote,
  Sun,
  Users,
  Wrench,
} from 'lucide-react';
import clsx from 'clsx';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';

interface Command {
  id: string;
  label: string;
  hint: string;
  icon: React.ReactNode;
  run: () => void;
}

export function CommandPalette() {
  const { project, docs, selectDoc, addDoc } = useWorkspace();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((value) => !value);
      }
      if (event.key === 'Escape') setOpen(false);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const commands = useMemo<Command[]>(() => {
    if (!project) return [];
    const modules: { key: string; label: string; icon: React.ReactNode }[] = [
      { key: 'today', label: '今日', icon: <Sun size={14} /> },
      { key: 'reading', label: '阅读', icon: <Eye size={14} /> },
      { key: 'corkboard', label: '软木板', icon: <StickyNote size={14} /> },
      { key: 'search', label: '搜索', icon: <Search size={14} /> },
      { key: 'characters', label: '人物', icon: <Users size={14} /> },
      { key: 'locations', label: '地点', icon: <MapPin size={14} /> },
      { key: 'foreshadows', label: '伏笔', icon: <Anchor size={14} /> },
      { key: 'patches', label: '补丁', icon: <Wrench size={14} /> },
      { key: 'inspirations', label: '灵感', icon: <Lightbulb size={14} /> },
      { key: 'boards', label: '画板', icon: <PenTool size={14} /> },
      { key: 'extras', label: '番外', icon: <BookOpen size={14} /> },
      { key: 'checks', label: '体检', icon: <ListChecks size={14} /> },
      { key: 'io', label: '导入导出', icon: <Download size={14} /> },
      { key: 'account', label: '账号与安全', icon: <ShieldCheck size={14} /> },
    ];
    const list: Command[] = modules.map((item) => ({
      id: `module-${item.key}`,
      label: `打开${item.label}`,
      hint: '页面',
      icon: item.icon,
      run: () => navigate(`/p/${project.id}/x/${item.key}`),
    }));
    list.push(
      {
        id: 'new-scene',
        label: '新建场景',
        hint: '正文',
        icon: <Plus size={14} />,
        run: () => void addDoc(null, 'scene'),
      },
      {
        id: 'new-chapter',
        label: '新建章节',
        hint: '正文',
        icon: <Plus size={14} />,
        run: () => void addDoc(null, 'chapter'),
      },
      {
        id: 'new-part',
        label: '新建一卷',
        hint: '正文',
        icon: <Plus size={14} />,
        run: () => void addDoc(null, 'part'),
      },
    );
    for (const doc of docs) {
      list.push({
        id: `doc-${doc.id}`,
        label: doc.title,
        hint: doc.type === 'part' ? '卷' : doc.type === 'chapter' ? '章' : '场景',
        icon: <FileText size={14} />,
        run: () => selectDoc(doc.id),
      });
    }
    return list;
  }, [project, docs, navigate, addDoc, selectDoc]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands.slice(0, 12);
    return commands.filter((command) => command.label.toLowerCase().includes(q)).slice(0, 12);
  }, [commands, query]);

  if (!open) return null;

  function runAt(index: number) {
    const command = filtered[index];
    if (!command) return;
    setOpen(false);
    command.run();
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/25 px-4 pt-[12vh]" onClick={() => setOpen(false)}>
      <div
        className="wen-fade w-full max-w-[520px] overflow-hidden rounded-xl border border-line bg-surface shadow-[0_24px_60px_rgba(20,16,12,0.28)]"
        onClick={(event) => event.stopPropagation()}
      >
        <input
          ref={inputRef}
          className="w-full border-b border-line bg-transparent px-4 py-3 text-[14px] text-ink outline-none placeholder:text-faint"
          placeholder="搜索章节、跳到页面、新建…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setActive((value) => Math.min(value + 1, filtered.length - 1));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setActive((value) => Math.max(value - 1, 0));
            } else if (event.key === 'Enter') {
              event.preventDefault();
              runAt(active);
            }
          }}
        />
        <div className="max-h-[46vh] overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="px-3 py-6 text-center text-[12px] text-faint">没有匹配项</div>
          ) : (
            filtered.map((command, index) => (
              <button
                key={command.id}
                type="button"
                onMouseEnter={() => setActive(index)}
                onClick={() => runAt(index)}
                className={clsx(
                  'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px]',
                  index === active ? 'bg-[#ece9e3] text-ink' : 'text-muted',
                )}
              >
                <span className="shrink-0 text-[#8a8378]">{command.icon}</span>
                <span className="min-w-0 flex-1 truncate">{command.label}</span>
                <span className="shrink-0 text-[10px] text-faint">{command.hint}</span>
              </button>
            ))
          )}
        </div>
        <div className="flex items-center gap-3 border-t border-line px-3 py-1.5 text-[10px] text-faint">
          <span>↑↓ 选择</span>
          <span>↵ 打开</span>
          <span className="ml-auto">Esc 关闭</span>
        </div>
      </div>
    </div>
  );
}

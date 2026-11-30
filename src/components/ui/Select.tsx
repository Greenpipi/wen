import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import clsx from 'clsx';
import { FloatingPanel } from '@/components/ui/Popover';

export interface SelectOption {
  value: string;
  label: string;
}

export function Select({
  value,
  options,
  onChange,
  placeholder = '未设置',
  searchable = false,
  searchPlaceholder = '搜索…',
  size = 'md',
  className,
  ariaLabel,
  disabled = false,
  zIndex = 70,
}: {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  size?: 'sm' | 'md';
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
  zIndex?: number;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const anchorRef = useRef<HTMLButtonElement | null>(null);
  const listId = useId();
  const selected = options.find((option) => option.value === value) ?? null;

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!searchable || !needle) return options;
    return options.filter((option) => option.label.toLowerCase().includes(needle));
  }, [options, query, searchable]);

  function openMenu() {
    const index = options.findIndex((option) => option.value === value);
    setQuery('');
    setActive(index >= 0 ? index : 0);
    setOpen(true);
  }

  function choose(next: string) {
    onChange(next);
    setOpen(false);
    anchorRef.current?.focus();
  }

  function move(step: number) {
    if (!filtered.length) return;
    setActive((prev) => (prev + step + filtered.length) % filtered.length);
  }

  function handleKey(event: React.KeyboardEvent) {
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openMenu();
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      move(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      move(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const option = filtered[active];
      if (option) choose(option.value);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActive(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActive(filtered.length - 1);
    }
  }

  useEffect(() => {
    if (!open) return;
    const node = document.getElementById(`${listId}-${active}`);
    node?.scrollIntoView({ block: 'nearest' });
  }, [open, active, listId]);

  return (
    <div className={clsx('relative min-w-0', className)} onKeyDown={handleKey}>
      <button
        ref={anchorRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openMenu())}
        className={clsx(
          'flex w-full items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-left text-[12px] text-ink transition-colors hover:border-line-strong focus:outline-none focus-visible:border-[#b9b1f0]',
          size === 'sm' ? 'h-7' : 'h-8',
          disabled && 'cursor-not-allowed opacity-50',
        )}
      >
        <span className={clsx('min-w-0 flex-1 truncate', !selected && 'text-faint')}>
          {selected?.label ?? placeholder}
        </span>
        <ChevronDown
          size={13}
          className={clsx('shrink-0 text-faint transition-transform', open && 'rotate-180')}
        />
      </button>

      <FloatingPanel
        anchorRef={anchorRef}
        open={open}
        onClose={() => setOpen(false)}
        minWidth={180}
        zIndex={zIndex}
        className="p-1"
      >
        {searchable && (
          <div className="px-0.5 pb-1 pt-0.5">
            <div className="flex items-center gap-1.5 rounded-md border border-line px-2 py-1 focus-within:border-[#b9b1f0]">
              <Search size={12} className="shrink-0 text-faint" />
              <input
                autoFocus
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActive(0);
                }}
                onKeyDown={handleKey}
                placeholder={searchPlaceholder}
                className="h-5 w-full bg-transparent text-[12px] text-ink outline-none placeholder:text-faint"
              />
            </div>
          </div>
        )}
        <div className="max-h-[260px] overflow-y-auto" role="listbox" aria-label={ariaLabel}>
          {filtered.length === 0 && (
            <div className="px-2 py-2 text-[11px] text-faint">没有匹配项</div>
          )}
          {filtered.map((option, index) => {
            const isSelected = option.value === value;
            return (
              <button
                key={option.value}
                id={`${listId}-${index}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(option.value)}
                className={clsx(
                  'flex h-8 w-full items-center gap-2 rounded px-2 text-left text-[12px] transition-colors',
                  index === active ? 'bg-[#f2f0ec]' : 'hover:bg-[#f6f5f2]',
                  isSelected ? 'text-ink' : 'text-muted',
                )}
              >
                <span className="min-w-0 flex-1 truncate">{option.label}</span>
                {isSelected && <Check size={13} className="shrink-0 text-brand" />}
              </button>
            );
          })}
        </div>
      </FloatingPanel>
    </div>
  );
}

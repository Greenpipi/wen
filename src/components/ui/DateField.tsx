import { useMemo, useRef, useState } from 'react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isValid,
  isSameDay,
  isSameMonth,
  parse,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import clsx from 'clsx';
import { FloatingPanel } from '@/components/ui/Popover';

const DATE_FMT = 'yyyy-MM-dd';
const DATETIME_FMT = "yyyy-MM-dd'T'HH:mm";
const WEEK_LABELS = ['一', '二', '三', '四', '五', '六', '日'];

function pad(value: number) {
  return String(value).padStart(2, '0');
}

function parseValue(value: string, withTime: boolean): Date | null {
  if (!value) return null;
  const parsed = parse(value, withTime ? DATETIME_FMT : DATE_FMT, new Date());
  return isValid(parsed) ? parsed : null;
}

function TimeStep({
  value,
  onStep,
  label,
}: {
  value: number;
  onStep: (delta: number) => void;
  label: string;
}) {
  return (
    <div className="flex items-center gap-0.5 rounded-md border border-line px-1.5 py-0.5">
      <span className="min-w-[18px] text-center font-mono text-[13px] tabular-nums text-ink">
        {pad(value)}
      </span>
      <span className="flex flex-col">
        <button
          type="button"
          aria-label={`${label}加一`}
          className="flex h-3.5 w-4 items-center justify-center rounded text-faint hover:bg-[#f2f0ec] hover:text-ink"
          onClick={() => onStep(1)}
        >
          <ChevronUp size={11} />
        </button>
        <button
          type="button"
          aria-label={`${label}减一`}
          className="flex h-3.5 w-4 items-center justify-center rounded text-faint hover:bg-[#f2f0ec] hover:text-ink"
          onClick={() => onStep(-1)}
        >
          <ChevronDown size={11} />
        </button>
      </span>
    </div>
  );
}

export function DateField({
  value,
  onChange,
  withTime = false,
  placeholder = '选择日期',
  size = 'md',
  className,
  clearable = true,
}: {
  value: string;
  onChange: (value: string) => void;
  withTime?: boolean;
  placeholder?: string;
  size?: 'sm' | 'md';
  className?: string;
  clearable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement | null>(null);
  const parsed = parseValue(value, withTime);
  const [view, setView] = useState<Date>(() => startOfMonth(parsed ?? new Date()));
  const [draft, setDraft] = useState<Date | null>(parsed);
  const [hour, setHour] = useState(parsed ? parsed.getHours() : 9);
  const [minute, setMinute] = useState(parsed ? parsed.getMinutes() : 0);

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(view), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(view), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [view]);

  function openPanel() {
    const next = parseValue(value, withTime);
    setDraft(next);
    setView(startOfMonth(next ?? new Date()));
    setHour(next ? next.getHours() : 9);
    setMinute(next ? next.getMinutes() : 0);
    setOpen(true);
  }

  function commit(date: Date | null) {
    setOpen(false);
    if (!date) {
      onChange('');
      return;
    }
    if (withTime) {
      onChange(`${format(date, DATE_FMT)}T${pad(hour)}:${pad(minute)}`);
    } else {
      onChange(format(date, DATE_FMT));
    }
  }

  function pick(day: Date) {
    setDraft(day);
    if (!isSameMonth(day, view)) setView(startOfMonth(day));
    if (!withTime) commit(day);
  }

  const label = parsed
    ? format(parsed, withTime ? 'yyyy-MM-dd HH:mm' : 'yyyy-MM-dd')
    : placeholder;

  return (
    <div className={clsx('relative min-w-0', className)}>
      <button
        ref={anchorRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : openPanel())}
        className={clsx(
          'flex w-full items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-left text-[12px] transition-colors hover:border-line-strong focus:outline-none focus-visible:border-[#b9b1f0]',
          size === 'sm' ? 'h-7' : 'h-8',
        )}
      >
        <CalendarDays size={13} className="shrink-0 text-faint" />
        <span className={clsx('min-w-0 flex-1 truncate', !parsed && 'text-faint')}>{label}</span>
        <ChevronDown
          size={13}
          className={clsx('shrink-0 text-faint transition-transform', open && 'rotate-180')}
        />
      </button>

      <FloatingPanel
        anchorRef={anchorRef}
        open={open}
        onClose={() => setOpen(false)}
        width={264}
        className="p-2.5"
      >
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[12px] font-medium text-ink">{format(view, 'yyyy 年 M 月')}</span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              aria-label="上一月"
              className="flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-[#f2f0ec] hover:text-ink"
              onClick={() => setView(addMonths(view, -1))}
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              aria-label="下一月"
              className="flex h-6 w-6 items-center justify-center rounded text-muted hover:bg-[#f2f0ec] hover:text-ink"
              onClick={() => setView(addMonths(view, 1))}
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7">
          {WEEK_LABELS.map((labelText) => (
            <span key={labelText} className="flex h-6 items-center justify-center text-[11px] text-faint">
              {labelText}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-y-1">
          {days.map((day) => {
            const inMonth = isSameMonth(day, view);
            const selected = draft ? isSameDay(day, draft) : false;
            const today = isSameDay(day, new Date());
            return (
              <button
                key={day.toISOString()}
                type="button"
                onClick={() => pick(day)}
                className="flex h-7 items-center justify-center outline-none"
              >
                <span
                  className={clsx(
                    'flex h-7 w-7 items-center justify-center rounded-full text-[12px] transition-colors',
                    !inMonth && 'text-faint opacity-50',
                    inMonth && !selected && 'text-ink hover:bg-[#f2f0ec]',
                    today && !selected && 'text-brand',
                    selected && 'bg-brand font-medium text-white',
                  )}
                >
                  {day.getDate()}
                </span>
              </button>
            );
          })}
        </div>

        {withTime && (
          <div className="mt-2 flex items-center gap-2 border-t border-line pt-2">
            <span className="text-[11px] text-faint">时间</span>
            <TimeStep
              value={hour}
              label="小时"
              onStep={(delta) => setHour((prev) => (prev + delta + 24) % 24)}
            />
            <span className="text-[12px] text-muted">:</span>
            <TimeStep
              value={minute}
              label="分钟"
              onStep={(delta) => setMinute((prev) => (prev + delta + 60) % 60)}
            />
          </div>
        )}

        <div className="mt-2 flex items-center gap-2 border-t border-line pt-2">
          {clearable && value && (
            <button
              type="button"
              className="h-7 px-1.5 text-[11px] text-faint hover:text-muted"
              onClick={() => commit(null)}
            >
              清除
            </button>
          )}
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              className="h-7 rounded-md px-2 text-[11px] text-muted hover:bg-[#f2f0ec]"
              onClick={() => {
                const now = new Date();
                setDraft(now);
                setView(startOfMonth(now));
                setHour(now.getHours());
                setMinute(now.getMinutes());
                if (!withTime) commit(now);
              }}
            >
              今天
            </button>
            {withTime && (
              <button
                type="button"
                className="h-7 rounded-md bg-brand px-2.5 text-[11px] font-medium text-white hover:bg-[#5b4bd6]"
                onClick={() => commit(draft ?? new Date())}
              >
                完成
              </button>
            )}
          </div>
        </div>
      </FloatingPanel>
    </div>
  );
}

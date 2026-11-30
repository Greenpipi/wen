import { useRef, useState } from 'react';
import clsx from 'clsx';
import { FloatingPanel } from '@/components/ui/Popover';
import { Tooltip } from '@/components/ui/Tooltip';

const PRESET_COLORS = [
  '#c0605a',
  '#c4553f',
  '#a07a4a',
  '#b08a3e',
  '#5c9a78',
  '#3f7d5c',
  '#5c7f9a',
  '#6c5ce7',
  '#8a6d9a',
  '#8a8378',
  '#2f2d2a',
  '#b3ada3',
];

export function ColorField({
  value,
  onChange,
  label = '颜色',
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [hex, setHex] = useState(value);
  const anchorRef = useRef<HTMLButtonElement | null>(null);

  function openPanel() {
    setHex(value);
    setOpen(true);
  }

  function apply(next: string) {
    const normalized = next.startsWith('#') ? next : `#${next}`;
    if (/^#[0-9a-fA-F]{6}$/.test(normalized)) {
      onChange(normalized.toLowerCase());
      setOpen(false);
    }
  }

  return (
    <span className="inline-flex">
      <Tooltip label={label}>
        <button
          ref={anchorRef}
          type="button"
          aria-label={label}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => (open ? setOpen(false) : openPanel())}
          className="h-7 w-7 shrink-0 rounded-md border border-line p-0.5 transition-colors hover:border-line-strong"
        >
          <span className="block h-full w-full rounded-[4px]" style={{ background: value }} />
        </button>
      </Tooltip>
      <FloatingPanel
        anchorRef={anchorRef}
        open={open}
        onClose={() => setOpen(false)}
        width={196}
        zIndex={90}
        className="p-2"
      >
        <div className="grid grid-cols-6 gap-1.5">
          {PRESET_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={color}
              onClick={() => apply(color)}
              className={clsx(
                'h-5 w-5 rounded-full border transition-transform hover:scale-110',
                value.toLowerCase() === color ? 'border-2 border-ink' : 'border-line',
              )}
              style={{ background: color }}
            />
          ))}
        </div>
        <div className="mt-2 flex items-center gap-1.5 border-t border-line pt-2">
          <input
            value={hex}
            onChange={(event) => setHex(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') apply(hex);
            }}
            placeholder="#c0605a"
            className="h-7 min-w-0 flex-1 rounded-md border border-line bg-surface px-2 font-mono text-[11px] text-ink outline-none focus:border-[#b9b1f0]"
          />
          <button
            type="button"
            className="h-7 shrink-0 rounded-md bg-brand px-2 text-[11px] font-medium text-white hover:bg-[#5b4bd6]"
            onClick={() => apply(hex)}
          >
            应用
          </button>
        </div>
      </FloatingPanel>
    </span>
  );
}

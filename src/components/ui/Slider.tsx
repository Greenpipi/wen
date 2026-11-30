import { useCallback, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import clsx from 'clsx';

export function Slider({
  value,
  min,
  max,
  step,
  onChange,
  ariaLabel,
  className,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  ariaLabel: string;
  className?: string;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const percent = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));

  const setFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const stepped = Math.round((min + ratio * (max - min)) / step) * step;
      const clamped = Math.min(max, Math.max(min, Number(stepped.toFixed(4))));
      onChange(clamped);
    },
    [min, max, step, onChange],
  );

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    setFromClientX(event.clientX);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (event.buttons) setFromClientX(event.clientX);
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const keys: Record<string, number> = {
      ArrowRight: step,
      ArrowUp: step,
      ArrowLeft: -step,
      ArrowDown: -step,
    };
    if (keys[event.key] !== undefined) {
      event.preventDefault();
      const next = Math.min(max, Math.max(min, value + keys[event.key]));
      onChange(Number(next.toFixed(4)));
    } else if (event.key === 'Home') {
      event.preventDefault();
      onChange(min);
    } else if (event.key === 'End') {
      event.preventDefault();
      onChange(max);
    }
  }

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onKeyDown={handleKey}
      className={clsx(
        'relative flex h-5 w-full cursor-pointer touch-none items-center rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c9c2f5]',
        className,
      )}
    >
      <div className="h-1 w-full rounded-full bg-[#e4e0d9]">
        <div className="h-1 rounded-full bg-brand" style={{ width: `${percent}%` }} />
      </div>
      <span
        className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 rounded-full border-2 border-brand bg-white shadow-[0_1px_4px_rgba(30,25,20,0.2)]"
        style={{ left: `${percent}%` }}
      />
    </div>
  );
}

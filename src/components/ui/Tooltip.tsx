import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** 小图标的悬浮提示：延迟出现、跟随主题、贴边自动换到下方。 */
export function Tooltip({
  label,
  shortcut,
  children,
  delay = 320,
}: {
  label: string;
  shortcut?: string;
  children: ReactNode;
  delay?: number;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const timer = useRef<number | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; below: boolean } | null>(null);

  function show() {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const rect = ref.current?.getBoundingClientRect();
      if (!rect) return;
      const below = rect.top < 44;
      const left = Math.max(60, Math.min(rect.left + rect.width / 2, window.innerWidth - 60));
      setPos({ left, top: below ? rect.bottom + 8 : rect.top - 8, below });
    }, delay);
  }

  function hide() {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    setPos(null);
  }

  return (
    <span
      ref={ref}
      className="inline-flex"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onMouseDown={hide}
    >
      {children}
      {pos &&
        createPortal(
          <span
            role="tooltip"
            className="wen-tip"
            style={{
              left: pos.left,
              top: pos.top,
              transform: `translate(-50%, ${pos.below ? '0' : '-100%'})`,
            }}
          >
            {label}
            {shortcut && <span className="wen-tip-key">{shortcut}</span>}
          </span>,
          document.body,
        )}
    </span>
  );
}

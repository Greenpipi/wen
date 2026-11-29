import { useEffect, useRef, useState, type ReactNode } from 'react';
import clsx from 'clsx';

/**
 * 高度展开 / 收起的过渡容器。
 * 用真实内容高度做动画，避免 max-height 猜测值导致的生硬跳变；
 * 过渡结束后回到 auto，内容变化（标题换行、按钮挤压）也不会被裁掉。
 */
export function Collapse({
  open,
  children,
  className,
}: {
  open: boolean;
  children: ReactNode;
  className?: string;
}) {
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [height, setHeight] = useState<number | null>(open ? null : 0);

  useEffect(() => {
    const inner = innerRef.current;
    if (!inner) return;
    if (open) {
      setHeight(inner.scrollHeight);
      const timer = window.setTimeout(() => setHeight(null), 340);
      return () => window.clearTimeout(timer);
    }
    // 先固定当前高度，再在下一帧过渡到 0，避免从 auto 直接跳变
    setHeight(inner.scrollHeight);
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setHeight(0));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [open]);

  return (
    <div
      aria-hidden={!open}
      className={clsx('overflow-hidden', className)}
      style={{
        height: height === null ? 'auto' : height,
        opacity: open ? 1 : 0,
        transition:
          'height 320ms cubic-bezier(0.32,0.72,0,1), opacity 220ms cubic-bezier(0.32,0.72,0,1)',
      }}
    >
      <div ref={innerRef}>{children}</div>
    </div>
  );
}

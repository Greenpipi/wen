import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import clsx from 'clsx';

/**
 * 高度展开 / 收起的过渡容器。
 *
 * 直接操作 DOM 的 height 而不是走 React state：
 * 收起前先把当前实际高度写成 px 并强制一次回流，再过渡到 0，
 * 这样浏览器一定能算出起始值，不会出现「直接消失」。
 */
export function Collapse({
  open,
  children,
  className,
  direction = 'up',
}: {
  open: boolean;
  children: ReactNode;
  className?: string;
  direction?: 'up' | 'down';
}) {
  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const firstRun = useRef(true);

  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    el.style.height = open ? 'auto' : '0px';
    el.style.opacity = open ? '1' : '0';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    const el = outerRef.current;
    const inner = innerRef.current;
    if (!el || !inner) return;
    let timer = 0;
    if (open) {
      el.style.height = `${inner.scrollHeight}px`;
      el.style.opacity = '1';
      timer = window.setTimeout(() => {
        el.style.height = 'auto';
      }, 400);
    } else {
      // 先固定到当前高度，强制回流后再收起到 0，保证有可过渡的起点
      el.style.height = `${el.getBoundingClientRect().height}px`;
      void el.offsetHeight;
      el.style.height = '0px';
      el.style.opacity = '0';
    }
    return () => window.clearTimeout(timer);
  }, [open]);

  return (
    <div
      ref={outerRef}
      className={clsx('overflow-hidden', className)}
      style={{
        transition:
          'height 400ms cubic-bezier(0.22,1,0.36,1), opacity 280ms cubic-bezier(0.22,1,0.36,1)',
        willChange: 'height, opacity',
      }}
    >
      <div
        ref={innerRef}
        style={{
          transform: open ? 'translateY(0)' : `translateY(${direction === 'up' ? '-10px' : '10px'})`,
          transition: 'transform 400ms cubic-bezier(0.22,1,0.36,1)',
        }}
      >
        {children}
      </div>
    </div>
  );
}

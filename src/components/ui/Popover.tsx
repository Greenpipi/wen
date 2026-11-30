import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';

/**
 * 挂在 body 上的浮层：不受页头 Collapse 的 overflow / transform 裁切，
 * 位置按触发器实时计算，空间不足时自动翻到上方。
 */
export function FloatingPanel({
  anchorRef,
  open,
  onClose,
  children,
  width,
  minWidth = 0,
  align = 'start',
  zIndex = 70,
  className,
}: {
  anchorRef: RefObject<HTMLElement>;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  width?: number;
  minWidth?: number;
  align?: 'start' | 'end';
  zIndex?: number;
  className?: string;
}) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [style, setStyle] = useState<CSSProperties>({ visibility: 'hidden' });

  useLayoutEffect(() => {
    if (!open) {
      setStyle({ visibility: 'hidden' });
      return;
    }

    function place() {
      const anchor = anchorRef.current;
      const panel = panelRef.current;
      if (!anchor || !panel) return;
      const rect = anchor.getBoundingClientRect();
      const w = Math.max(width ?? rect.width, minWidth);
      let left = align === 'end' ? rect.right - w : rect.left;
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const below = spaceBelow >= 240 || spaceBelow >= spaceAbove;
      const maxHeight = Math.max(160, Math.min(below ? spaceBelow : spaceAbove, 440));
      setStyle({
        visibility: 'visible',
        left,
        width: w,
        maxHeight,
        ...(below
          ? { top: rect.bottom + 6 }
          : { bottom: window.innerHeight - rect.top + 6 }),
      });
    }

    place();
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onCloseRef.current();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('resize', place);
    // 只跟随外部滚动；面板内部的列表滚动不应触发布局重算
    const onScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (target && panelRef.current?.contains(target)) return;
      place();
    };
    window.addEventListener('scroll', onScroll, true);
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, anchorRef, width, minWidth, align]);

  useEffect(() => {
    if (!open || !panelRef.current) return;
    const panel = panelRef.current;
    const frame = window.requestAnimationFrame(() => {
      // 心理预期的轻微上浮动画，不影响定位
      panel.classList.add('wen-fade');
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div
      ref={panelRef}
      style={{ position: 'fixed', zIndex, ...style }}
      // z-index 与全局层级表保持一致：属性抽屉 55 / 浮层 70 / 对话框 80 / toast 90
      className={clsx(
        'z-[70] overflow-y-auto rounded-lg border border-line bg-surface shadow-[0_16px_40px_rgba(30,25,20,0.2)]',
        className,
      )}
      onMouseDown={(event) => event.stopPropagation()}
    >
      {children}
    </div>,
    document.body,
  );
}

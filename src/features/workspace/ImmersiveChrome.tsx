import { createContext, useContext, useEffect, useRef, useState } from 'react';

const ImmersiveChromeContext = createContext(false);

export const ImmersiveChromeProvider = ImmersiveChromeContext.Provider;

/** 阅读 / 编辑时顶部导航是否因滚动而收起 */
export function useImmersiveChrome(): boolean {
  return useContext(ImmersiveChromeContext);
}

/**
 * 监听正文与阅读区域（带 data-immersive-scroll 的滚动容器）：
 * 向下滚动收起上下导航，向上滚动或回到顶部时恢复。
 * 只在触屏 / 窄屏设备启用，桌面端保持原样。
 */
export function useImmersiveChromeState(pathname: string): boolean {
  const [hidden, setHidden] = useState(false);
  const lastTop = useRef(0);
  const enabled = useRef(false);
  const userScrollingRef = useRef(false);
  const scrollIdleTimer = useRef<number | null>(null);

  useEffect(() => {
    const update = () => {
      enabled.current =
        Boolean(window.matchMedia?.('(pointer: coarse)').matches) || window.innerWidth < 768;
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  // 切换页面时先恢复导航，避免把上一页的收起状态带过去
  useEffect(() => {
    lastTop.current = 0;
    userScrollingRef.current = false;
    setHidden(false);
  }, [pathname]);

  useEffect(() => {
    const onScroll = (event: Event) => {
      if (!enabled.current) return;
      const el = event.target as HTMLElement | null;
      if (!el || el.dataset?.immersiveScroll === undefined) return;
      const top = el.scrollTop;
      // 只响应手指/滚轮触发的滚动，程序化的位置恢复不收起导航
      if (!userScrollingRef.current) {
        lastTop.current = top;
        return;
      }
      const delta = top - lastTop.current;
      lastTop.current = top;
      if (top <= 12) {
        setHidden(false);
      } else if (delta > 3) {
        setHidden(true);
      } else if (delta < -3) {
        setHidden(false);
      }
    };
    document.addEventListener('scroll', onScroll, true);
    return () => document.removeEventListener('scroll', onScroll, true);
  }, []);

  useEffect(() => {
    const markScrolling = () => {
      userScrollingRef.current = true;
      if (scrollIdleTimer.current) window.clearTimeout(scrollIdleTimer.current);
      scrollIdleTimer.current = window.setTimeout(() => {
        userScrollingRef.current = false;
      }, 700);
    };
    document.addEventListener('touchmove', markScrolling, { passive: true });
    document.addEventListener('wheel', markScrolling, { passive: true });
    return () => {
      document.removeEventListener('touchmove', markScrolling);
      document.removeEventListener('wheel', markScrolling);
      if (scrollIdleTimer.current) window.clearTimeout(scrollIdleTimer.current);
    };
  }, []);

  return hidden;
}

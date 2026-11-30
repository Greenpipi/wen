import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

interface ImmersiveChromeValue {
  hidden: boolean;
  notifyScroll: (el: HTMLElement) => void;
}

const ImmersiveChromeContext = createContext<ImmersiveChromeValue>({
  hidden: false,
  notifyScroll: () => {},
});

export const ImmersiveChromeProvider = ImmersiveChromeContext.Provider;

/** 阅读 / 编辑时顶部导航是否因滚动而收起 */
export function useImmersiveChrome(): ImmersiveChromeValue {
  return useContext(ImmersiveChromeContext);
}

/**
 * 由正文 / 阅读的滚动容器直接上报位置：
 * 向下滚动收起上下导航，向上滚动或回到顶部时恢复。
 */
export function useImmersiveChromeState(pathname: string): ImmersiveChromeValue {
  const [hidden, setHidden] = useState(false);
  const lastTop = useRef(0);

  // 切换页面时先恢复导航，避免把上一页的收起状态带过去
  useEffect(() => {
    lastTop.current = 0;
    setHidden(false);
  }, [pathname]);

  const notifyScroll = useCallback((el: HTMLElement) => {
    const top = el.scrollTop;
    const delta = top - lastTop.current;
    lastTop.current = top;
    // 文档切换、恢复位置这类大跳变不算用户滚动
    if (Math.abs(delta) > 240) return;
    // 内容不足一屏（含底部留白）时没有真正的滚动，避免边缘抖动反复收起页头
    if (el.scrollHeight - el.clientHeight < 240) {
      setHidden(false);
      return;
    }
    if (top <= 24) {
      setHidden(false);
    } else if (delta > 16 && top > 96) {
      setHidden(true);
    } else if (delta < -8) {
      setHidden(false);
    }
  }, []);

  return { hidden, notifyScroll };
}

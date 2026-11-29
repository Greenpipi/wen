/**
 * 记住滚动位置。组件卸载（比如在正文和阅读模式之间切换）后位置仍然保留，
 * 刷新页面也能恢复，用来替代 iOS Safari 不可靠的原生滚动恢复。
 */
const memory = new Map<string, number>();

export function readScroll(key: string): number | null {
  if (memory.has(key)) return memory.get(key)!;
  try {
    const raw = sessionStorage.getItem(`wen.scroll:${key}`);
    if (raw == null) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeScroll(key: string, top: number): void {
  const value = Math.max(0, Math.round(top));
  memory.set(key, value);
  try {
    sessionStorage.setItem(`wen.scroll:${key}`, String(value));
  } catch {
    // 隐私模式或存储已满时忽略，内存里仍保留
  }
}

/**
 * 内容高度往往要等图片/字体/排版稳定后才是最终值，
 * 单次赋值容易被浏览器或编辑器的自动滚动覆盖，连续两帧再对齐一次。
 */
export function restoreScroll(el: HTMLElement, top: number): () => void {
  el.scrollTop = top;
  let second = 0;
  const first = requestAnimationFrame(() => {
    el.scrollTop = top;
    second = requestAnimationFrame(() => {
      el.scrollTop = top;
    });
  });
  return () => {
    cancelAnimationFrame(first);
    cancelAnimationFrame(second);
  };
}

import { useEffect, useState } from 'react';

declare const __BUILD_ID__: string;

/** iOS PWA 会长期使用旧缓存脚本，这里主动比对构建版本并提供一键强制更新。 */
export function UpdateNotice() {
  const [next, setNext] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as { build?: string };
        if (active && data.build && data.build !== __BUILD_ID__) setNext(data.build);
      } catch {
        // 离线时忽略
      }
    };
    void check();
    const timer = window.setInterval(check, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  if (!next) return null;

  const refresh = async () => {
    try {
      const registrations = await navigator.serviceWorker?.getRegistrations?.();
      await Promise.all((registrations ?? []).map((item) => item.unregister()));
      const keys = await caches?.keys?.();
      await Promise.all((keys ?? []).map((key) => caches.delete(key)));
    } catch {
      // 清理失败也继续刷新
    }
    const url = new URL(window.location.href);
    url.searchParams.set('v', next);
    window.location.replace(url.toString());
  };

  return (
    <button
      type="button"
      onClick={() => void refresh()}
      className="fixed inset-x-0 top-0 z-[70] mx-auto w-full bg-brand px-4 py-2 text-center text-xs font-medium text-white shadow-sm"
    >
      发现新版本 {next}，点此立即更新
    </button>
  );
}

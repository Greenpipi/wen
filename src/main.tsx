import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from '@/App';
import '@/styles/index.css';

// 首次安装时 controllerchange 也会触发，此时不刷新，避免打断保险库设置；
// 之后每次新版本接管都自动重载，拿到最新前端代码。
const hadController =
  typeof navigator !== 'undefined' && Boolean(navigator.serviceWorker?.controller);
let reloading = false;
navigator.serviceWorker?.addEventListener('controllerchange', () => {
  if (!hadController || reloading) return;
  reloading = true;
  window.setTimeout(() => window.location.reload(), 1200);
});

registerSW({
  immediate: true,
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    const check = () => {
      registration.update().catch(() => {
        // 离线或网络异常时静默失败
      });
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
    window.setInterval(check, 30 * 60 * 1000);
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

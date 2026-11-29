import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from '@/App';
import '@/styles/index.css';

const updateSW = registerSW({ immediate: true });

// 回到前台时检查一次更新，避免装了桌面版后长期停留在旧版本
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void updateSW(true);
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

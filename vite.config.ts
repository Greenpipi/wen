import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import path from 'node:path';

const buildId =
  process.env.GITHUB_SHA?.slice(0, 7) ?? new Date().toISOString().slice(5, 16).replace('T', ' ');

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  define: {
    'process.env.IS_PREACT': JSON.stringify('false'),
    __BUILD_ID__: JSON.stringify(buildId),
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') },
  },
  plugins: [
    react(),
    {
      // 构建版本清单，客户端据此发现 iOS PWA 是否还在跑旧缓存
      name: 'emit-version',
      apply: 'build',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify({ build: buildId }),
        });
      },
    },
    {
      // GitHub Pages 无法设置响应头，生产构建时注入 CSP（开发模式不注入，避免阻断 HMR）
      name: 'inject-csp',
      apply: 'build',
      transformIndexHtml(html) {
        const csp =
          "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; " +
          "img-src 'self' data: blob: https://*.supabase.co; font-src 'self' data:; " +
          "connect-src 'self' https://*.supabase.co wss://*.supabase.co; " +
          "object-src 'none'; base-uri 'self'";
        return html.replace(
          '<head>',
          `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`,
        );
      },
    },
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['robots.txt'],
      manifest: {
        name: '闻语 · 私有写作工作台',
        short_name: '闻语',
        description: '端到端加密的长篇写作工作台',
        theme_color: '#f7f6f3',
        background_color: '#f7f6f3',
        display: 'standalone',
        start_url: process.env.VITE_BASE_PATH || '/',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallbackDenylist: [/^\/api/],
      },
    }),
  ],
  build: {
    chunkSizeWarningLimit: 1200,
  },
});

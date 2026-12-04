import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json';

export default defineConfig(({ mode }) => {
  const isApk = mode === 'apk';

  return {
    base: './',
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      __GITHUB_REPO__: JSON.stringify('tjcisyourdady-gif/homestay-inventory'),
      __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    },
    plugins: [
      react(),
      tailwindcss(),
      ...(!isApk
        ? [
            VitePWA({
              registerType: 'prompt',
              includeAssets: ['favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'],
              manifest: {
                name: '民宿物资盘点助手',
                short_name: '民宿盘点',
                description: '民宿布草、易耗品与客房物资盘点管理，支持房间联动与云端实时同步',
                theme_color: '#0f766e',
                background_color: '#f8fafc',
                display: 'standalone',
                orientation: 'portrait',
                start_url: './',
                scope: './',
                icons: [
                  {
                    src: 'icons/icon-192.png',
                    sizes: '192x192',
                    type: 'image/png',
                    purpose: 'any maskable',
                  },
                  {
                    src: 'icons/icon-512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'any maskable',
                  },
                ],
              },
              workbox: {
                globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
                cleanupOutdatedCaches: true,
                navigateFallback: 'index.html',
              },
            }),
          ]
        : []),
    ],
  };
});

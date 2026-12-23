import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages では https://<user>.github.io/3d-action-game/ で 配信する（開発中も 同じ パスで 開く）
export default defineConfig({
  base: '/3d-action-game/',
  define: { __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')) },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: { main: 'index.html', gallery: 'gallery.html' } },
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png'],
      // モデル・絵・曲は 数十 MB に なるので、先に ぜんぶは 取りこまない。
      // 使った ときに 取りこみ、2 度めからは 端末の 中の 物を 使う（オフラインでも、1 度 見た 場所は 動く）
      workbox: {
        globPatterns: ['**/*.{js,css,html}', 'icons/*.png', 'models/manifest.json'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /\/(models|textures|audio)\/.*\.(glb|png|webp|jpg|m4a|json)$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'assets-v1', expiration: { maxEntries: 600 }, cacheableResponse: { statuses: [200] } },
          },
        ],
      },
      manifest: {
        name: '3d-action-game（パイロット）',
        short_name: '3D ためし',
        description: '3D モンスター収集アクション RPG の 試作',
        lang: 'ja',
        display: 'fullscreen',
        orientation: 'landscape',
        background_color: '#101418',
        theme_color: '#101418',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { include: ['tests/**/*.test.ts'] },
});

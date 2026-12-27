import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const BUILD_ID = new Date().toISOString().slice(0, 16).replace('T', ' ');

function versionJsonPlugin(): Plugin {
  return {
    name: 'emit-version-json',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ build: BUILD_ID, builtAt: new Date().toISOString() }, null, 2),
      });
    },
  };
}

// GitHub Pages では https://<user>.github.io/3d-action-game/ で 配信する（開発中も 同じ パスで 開く）
export default defineConfig({
  base: '/3d-action-game/',
  define: { __BUILD__: JSON.stringify(BUILD_ID) },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: { main: 'index.html', gallery: 'gallery.html' },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'vendor-three';
          if (id.includes('/src/sim/')) return 'sim-core';
          return undefined;
        },
      },
    },
  },
  plugins: [
    versionJsonPlugin(),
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
            options: { cacheName: 'assets-v1', expiration: { maxEntries: 1200 }, cacheableResponse: { statuses: [200] } },
          },
        ],
      },
      manifest: {
        name: '星晶の絆 〜アストラル・フロンティア〜',
        short_name: '星晶の絆',
        description: '11 の大地と 294 種の仲間と紡ぐ 3D モンスターアクションRPG',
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

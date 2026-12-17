import { defineConfig } from 'vite';
// Збірка для вебсторінки: один звичайний скрипт і один файл стилів зі шрифтами всередині.
export default defineConfig({
  base: './',
  build: {
    target: 'es2021',
    assetsInlineLimit: (f: string) => /\.woff2$/.test(f),
    chunkSizeWarningLimit: 4000,
    modulePreload: false,
    cssCodeSplit: false,
    rollupOptions: {
      output: { format: 'iife', entryFileNames: 'assets/game.js', assetFileNames: 'assets/[name][extname]' },
    },
  },
  plugins: [
    {
      name: 'classic-script',
      enforce: 'post',
      transformIndexHtml: {
        order: 'post',
        handler: (h: string) =>
          h.replace('type="module" crossorigin', 'defer').replace('rel="stylesheet" crossorigin', 'rel="stylesheet"'),
      },
    },
  ],
});

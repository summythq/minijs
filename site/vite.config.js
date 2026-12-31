import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// The site build script includes the Studio in dist/studio, the exported games in
// dist/play, the guide and the other pages. Running Vite alone builds the landing page and
// the small script those pages share, whose name stays the same because they name it.
export default defineConfig({
  base: '/',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        pages: resolve(import.meta.dirname, 'src/next/pages.js'),
      },
      output: {
        entryFileNames: (chunk) => (chunk.name === 'index' ? 'assets/[name]-[hash].js' : 'next/[name].js'),
      },
    },
  },
  server: { port: 5175 },
})

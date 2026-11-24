import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const rootDir = path.dirname(fileURLToPath(import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // Consume workspace packages from source so Vite gets real ESM named exports.
    alias: {
      '@poshan/shared': path.resolve(rootDir, '../../packages/shared/src/index.ts'),
      '@poshan/api-client': path.resolve(
        rootDir,
        '../../packages/api-client/src/index.ts',
      ),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/') && /framer-motion|motion-dom|motion-utils/.test(id)) return 'animation';
          if (id.includes('/node_modules/') && id.includes('/zod/')) return 'validation';
        },
      },
    },
  },
})

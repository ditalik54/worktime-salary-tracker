/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
// @ts-expect-error plain JS helper
import { copyOcrAssets } from './scripts/copy-ocr-assets.mjs'

// text recognition engine + language data, served by the site itself (public/ocr)
copyOcrAssets()

// VITE_OFFLINE=1: Android app with the database on the phone (PGlite); otherwise the
// on-device database is swapped for a stub so the website never downloads it
const offline = process.env.VITE_OFFLINE === '1'
const here = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  // '/' for Vercel/local; '/<repo>/' for GitHub Pages (set by the Pages workflow)
  base: process.env.BASE_PATH || '/',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: offline ? [] : [{ find: /^.*\/offline\/localClient$/, replacement: `${here}src/offline/localClient.stub.ts` }],
  },
  optimizeDeps: { exclude: ['@electric-sql/pglite'] },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/recharts') || id.includes('node_modules/d3-')) return 'charts'
          if (id.includes('node_modules/@supabase')) return 'supabase'
          if (id.includes('node_modules/@electric-sql')) return 'pglite'
          return undefined
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
})

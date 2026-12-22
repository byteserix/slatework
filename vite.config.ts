import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-yjs': ['yjs'],
          'vendor-katex': ['katex'],
          'vendor-hljs': ['highlight.js'],
          'vendor-rough': ['roughjs'],
          'vendor-lucide': ['lucide-react'],
        },
      },
    },
  },
})

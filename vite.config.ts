import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // the live sessions server (server/index.mjs, `pnpm server`) during development
  server: {
    proxy: { '/live': { target: 'ws://localhost:8787', ws: true } },
  },
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
})

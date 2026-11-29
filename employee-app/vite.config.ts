import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Reuse the repository's ignored local Firebase environment during this
  // same-repository phase. The employee app still has its own entry/build.
  envDir: '..',
  plugins: [react()],
  server: { host: '0.0.0.0', port: 5180, strictPort: true },
  preview: { host: '0.0.0.0', port: 4180, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true },
})

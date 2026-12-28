import { defineConfig } from 'vite'

// Chemins relatifs : indispensable pour charger dist/index.html depuis Electron (file://)
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})

import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'

// Intègre le WASM de Manifold en data URI : indispensable pour le chargement en file:// (Electron)
function inlineManifoldWasm() {
  const id = 'virtual:manifold-wasm'
  return {
    name: 'inline-manifold-wasm',
    resolveId(source) {
      if (source === id) return '\0' + id
    },
    load(source) {
      if (source === '\0' + id) {
        const bytes = readFileSync(new URL('./node_modules/manifold-3d/manifold.wasm', import.meta.url))
        return `export default "data:application/wasm;base64,${bytes.toString('base64')}"`
      }
    },
  }
}

// Chemins relatifs : indispensable pour charger dist/index.html depuis Electron (file://)
export default defineConfig({
  base: './',
  plugins: [inlineManifoldWasm()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})

// Génère build/icon.ico (multi-tailles, images PNG) depuis les PNG du logo.
// Les PNG sont obtenus en rasterisant logo.svg (256x256, viewBox 0 0 256 256).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const sizes = [16, 32, 48, 64, 128, 256]
const entries = sizes.map((size) => {
  const data = fs.readFileSync(path.join(dir, `icon-${size}.png`))
  return { size, data }
})

const headerSize = 6 + entries.length * 16
let offset = headerSize
const directory = entries.map(({ size, data }) => {
  const entry = Buffer.alloc(16)
  entry.writeUInt8(size === 256 ? 0 : size, 0)
  entry.writeUInt8(size === 256 ? 0 : size, 1)
  entry.writeUInt16LE(1, 4) // planes
  entry.writeUInt16LE(32, 6) // bpp
  entry.writeUInt32LE(data.length, 8)
  entry.writeUInt32LE(offset, 12)
  offset += data.length
  return entry
})

const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2) // type: icône
header.writeUInt16LE(entries.length, 4)

fs.writeFileSync(
  path.join(dir, 'icon.ico'),
  Buffer.concat([header, ...directory, ...entries.map((e) => e.data)]),
)
console.log('build/icon.ico généré :', sizes.join(', '), 'px')

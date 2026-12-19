// Draws the app icon (white dumbbell on red) as PNGs with no dependencies.
// Run: npm run icons
import { writeFileSync, mkdirSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const RED = [0xe6, 0x26, 0x1f]
const WHITE = [0xff, 0xff, 0xff]

// Shapes in unit coordinates [x0, y0, x1, y1, cornerRadius]. All sit inside the
// maskable safe zone (a circle of radius 0.4 around the centre).
const SHAPES = [
  [0.30, 0.465, 0.70, 0.535, 0.02], // bar
  [0.24, 0.31, 0.32, 0.69, 0.025], // inner plates
  [0.68, 0.31, 0.76, 0.69, 0.025],
  [0.165, 0.38, 0.23, 0.62, 0.02], // outer plates
  [0.77, 0.38, 0.835, 0.62, 0.02],
]

function inRoundRect(x, y, [x0, y0, x1, y1, r]) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false
  const cx = Math.min(Math.max(x, x0 + r), x1 - r)
  const cy = Math.min(Math.max(y, y0 + r), y1 - r)
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r
}

function draw(size) {
  const SS = 4 // 4x4 supersampling for smooth edges
  const px = Buffer.alloc(size * size * 4)
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let hits = 0
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const x = (i + (sx + 0.5) / SS) / size
          const y = (j + (sy + 0.5) / SS) / size
          if (SHAPES.some((s) => inRoundRect(x, y, s))) hits++
        }
      const a = hits / (SS * SS)
      const o = (j * size + i) * 4
      for (let c = 0; c < 3; c++) px[o + c] = Math.round(RED[c] * (1 - a) + WHITE[c] * a)
      px[o + 3] = 255
    }
  }
  return png(size, px)
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  const rows = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

mkdirSync('public/icons', { recursive: true })
const out = { 'icon-192.png': 192, 'icon-512.png': 512, 'maskable-512.png': 512, 'apple-touch-icon.png': 180 }
for (const [name, size] of Object.entries(out)) {
  writeFileSync(`public/icons/${name}`, draw(size))
  console.log(`public/icons/${name}`)
}

const rects = SHAPES.map(([x0, y0, x1, y1, r]) => {
  const s = (v) => +(v * 64).toFixed(2)
  return `<rect x="${s(x0)}" y="${s(y0)}" width="${s(x1 - x0)}" height="${s(y1 - y0)}" rx="${s(r)}"/>`
}).join('')
writeFileSync(
  'public/favicon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#e6261f"/><g fill="#fff">${rects}</g></svg>\n`,
)
console.log('public/favicon.svg')

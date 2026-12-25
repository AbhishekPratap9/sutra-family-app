// Draws the PWA icons (two interlocked thread loops) without any image library.
import { mkdirSync, writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

const PURPLE = [0x5b, 0x2a, 0x86];
const MARIGOLD = [0xe8, 0x89, 0x0c];
const CREAM = [0xfd, 0xf9, 0xf3];

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

function png(size, colourAt) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  const samples = 3; // supersampling per axis, for smooth edges
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const total = [0, 0, 0];
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const colour = colourAt((x + (sx + 0.5) / samples) / size, (y + (sy + 0.5) / samples) / size);
          colour.forEach((value, i) => (total[i] += value));
        }
      }
      const offset = y * (size * 3 + 1) + 1 + x * 3;
      total.forEach((value, i) => (raw[offset + i] = Math.round(value / samples ** 2)));
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** `scale` shrinks the artwork into the maskable safe zone. */
function artwork(scale) {
  return (u, v) => {
    const x = (u - 0.5) / scale;
    const y = (v - 0.5) / scale;
    const ring = (cx) => Math.abs(Math.hypot(x - cx, y) - 0.21) < 0.055;
    if (ring(0.13)) return MARIGOLD;
    if (ring(-0.13)) return CREAM;
    return PURPLE;
  };
}

mkdirSync("public/icons", { recursive: true });
const icons = [
  ["icon-192.png", 192, 1],
  ["icon-512.png", 512, 1],
  ["maskable-512.png", 512, 0.82],
  ["apple-touch-icon.png", 180, 1],
];
for (const [name, size, scale] of icons) {
  writeFileSync(`public/icons/${name}`, png(size, artwork(scale)));
}
console.log(`Wrote ${icons.length} icons to public/icons`);

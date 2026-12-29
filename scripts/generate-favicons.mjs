import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const svgPath = path.join(root, 'public', 'favicon.svg');
const outDir = path.join(root, 'public');

const svg = fs.readFileSync(svgPath);

const pngTargets = [
  { name: 'favicon-48x48.png', size: 48 },
  { name: 'favicon-96x96.png', size: 96 },
  { name: 'favicon-192x192.png', size: 192 },
  { name: 'favicon-512x512.png', size: 512 },
  { name: 'apple-touch-icon.png', size: 180 },
];

for (const { name, size } of pngTargets) {
  const buf = await sharp(svg).resize(size, size).png({ compressionLevel: 9 }).toBuffer();
  fs.writeFileSync(path.join(outDir, name), buf);
  console.log(`Generated public/${name} (${size}x${size}, ${buf.length} bytes)`);
}

// Build a standard multi-size PNG-based favicon.ico (16x16, 32x32, 48x48)
const icoSizes = [16, 32, 48];
const icoImages = [];
for (const size of icoSizes) {
  const data = await sharp(svg).resize(size, size).png({ compressionLevel: 9 }).toBuffer();
  icoImages.push({ size, data });
}

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // Reserved
header.writeUInt16LE(1, 2); // Image type: 1 = ICO
header.writeUInt16LE(icoImages.length, 4);

const entries = [];
let offset = 6 + 16 * icoImages.length;
for (const { size, data } of icoImages) {
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size === 256 ? 0 : size, 0); // Width
  entry.writeUInt8(size === 256 ? 0 : size, 1); // Height
  entry.writeUInt8(0, 2); // Color palette
  entry.writeUInt8(0, 3); // Reserved
  entry.writeUInt16LE(1, 4); // Color planes
  entry.writeUInt16LE(32, 6); // Bits per pixel
  entry.writeUInt32LE(data.length, 8); // Image size
  entry.writeUInt32LE(offset, 12); // Image offset
  entries.push(entry);
  offset += data.length;
}

const icoBuffer = Buffer.concat([header, ...entries, ...icoImages.map((i) => i.data)]);
fs.writeFileSync(path.join(outDir, 'favicon.ico'), icoBuffer);
console.log(`Generated public/favicon.ico (${icoSizes.join('/')}px, ${icoBuffer.length} bytes)`);

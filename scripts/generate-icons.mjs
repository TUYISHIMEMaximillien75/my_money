import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createPng(width, height, renderPixel) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = renderPixel(x, y, width, height);
      const px = rowStart + 1 + x * 4;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function isInsideRoundedRect(x, y, size, radius) {
  const dx = Math.max(radius - x, 0, x - (size - 1 - radius));
  const dy = Math.max(radius - y, 0, y - (size - 1 - radius));
  return dx * dx + dy * dy <= radius * radius;
}

function renderWalletIcon(x, y, w, h, maskable = false) {
  const nx = x / w;
  const ny = y / h;

  // Rounded corners for standard icon, full bleed for maskable
  if (!maskable && !isInsideRoundedRect(x, y, w, w * 0.22)) {
    return [0, 0, 0, 0];
  }

  // Green gradient (#16a34a -> #15803d)
  const t = (nx + ny) * 0.5;
  const bgR = Math.round(22 * (1 - t) + 21 * t);
  const bgG = Math.round(163 * (1 - t) + 128 * t);
  const bgB = Math.round(74 * (1 - t) + 61 * t);

  // Scale inner wallet glyph smaller for maskable safe zone
  const scale = maskable ? 0.68 : 0.86;
  const gx = (nx - 0.5) / scale + 0.5;
  const gy = (ny - 0.5) / scale + 0.5;

  // Wallet body (rounded white rectangle)
  const inBody = gx >= 0.22 && gx <= 0.78 && gy >= 0.3 && gy <= 0.72;
  const bodyCorner =
    (gx < 0.27 && gy < 0.35 && Math.hypot(gx - 0.27, gy - 0.35) > 0.05) ||
    (gx > 0.73 && gy < 0.35 && Math.hypot(gx - 0.73, gy - 0.35) > 0.05) ||
    (gx < 0.27 && gy > 0.67 && Math.hypot(gx - 0.27, gy - 0.67) > 0.05) ||
    (gx > 0.73 && gy > 0.67 && Math.hypot(gx - 0.73, gy - 0.67) > 0.05);

  // Wallet top flap
  const inFlap = gx >= 0.26 && gx <= 0.7 && gy >= 0.23 && gy <= 0.3;

  // Clasp cutout & dot on right side
  const inClaspPocket = gx >= 0.61 && gx <= 0.78 && gy >= 0.44 && gy <= 0.58;
  const inClaspDot = Math.hypot(gx - 0.68, gy - 0.51) <= 0.032;

  // Crisp subtle coin/RWF bar inside wallet
  const inAccentBar = gx >= 0.3 && gx <= 0.5 && gy >= 0.42 && gy <= 0.47;
  const inAccentBar2 = gx >= 0.3 && gx <= 0.43 && gy >= 0.52 && gy <= 0.57;

  if (inFlap) {
    return [220, 252, 231, 255];
  }

  if (inBody && !bodyCorner) {
    if (inClaspDot) {
      return [255, 255, 255, 255];
    }
    if (inClaspPocket) {
      return [21, 128, 61, 255];
    }
    if (inAccentBar || inAccentBar2) {
      return [22, 163, 74, 255];
    }
    return [255, 255, 255, 255];
  }

  return [bgR, bgG, bgB, 255];
}

const outDir = path.resolve('public/icons');
fs.mkdirSync(outDir, { recursive: true });

fs.writeFileSync(
  path.join(outDir, 'icon-192.png'),
  createPng(192, 192, (x, y, w, h) => renderWalletIcon(x, y, w, h, false))
);
fs.writeFileSync(
  path.join(outDir, 'icon-512.png'),
  createPng(512, 512, (x, y, w, h) => renderWalletIcon(x, y, w, h, false))
);
fs.writeFileSync(
  path.join(outDir, 'icon-maskable-512.png'),
  createPng(512, 512, (x, y, w, h) => renderWalletIcon(x, y, w, h, true))
);
fs.writeFileSync(
  path.join(outDir, 'apple-touch-icon.png'),
  createPng(180, 180, (x, y, w, h) => renderWalletIcon(x, y, w, h, true))
);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#16a34a"/>
      <stop offset="100%" stop-color="#15803d"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="14" fill="url(#g)"/>
  <rect x="16" y="14" width="28" height="6" rx="2" fill="#dcfce7"/>
  <rect x="14" y="19" width="36" height="27" rx="5" fill="#ffffff"/>
  <rect x="39" y="28" width="11" height="9" rx="3" fill="#15803d"/>
  <circle cx="43.5" cy="32.5" r="2" fill="#ffffff"/>
  <rect x="19" y="27" width="13" height="3.2" rx="1.6" fill="#16a34a"/>
  <rect x="19" y="33.5" width="9" height="3.2" rx="1.6" fill="#16a34a"/>
</svg>
`;
fs.writeFileSync(path.resolve('public/favicon.svg'), svg);
console.log('Generated PWA icons successfully.');

import zlib from 'node:zlib';
import { crc32 } from './io.mjs';

export const FONT_ATLAS = {
  schemaVersion: 1,
  defaultOut: 'work/artifacts/fonts',
  tileScale: 7,
  labelScale: 2,
  columns: 10,
  margin: 24,
  cellPad: 8,
  headerHeight: 78,
  footerHeight: 30
};

const COLORS = {
  background: [12, 12, 16],
  panel: [24, 26, 36],
  border: [48, 52, 70],
  title: [245, 247, 252],
  accent: [120, 220, 255],
  label: [214, 220, 235],
  footer: [130, 140, 160]
};

// 5x7 bitmap glyphs, one 5-bit row per entry (bit 4 is the leftmost pixel).
const FONT_5X7 = {
  ' ': [0, 0, 0, 0, 0, 0, 0],
  A: [0x0E, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11],
  B: [0x1E, 0x11, 0x11, 0x1E, 0x11, 0x11, 0x1E],
  C: [0x0E, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0E],
  D: [0x1E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1E],
  E: [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F],
  F: [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x10],
  G: [0x0E, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0F],
  H: [0x11, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11],
  I: [0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0C],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1F],
  M: [0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E],
  P: [0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10],
  Q: [0x0E, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0D],
  R: [0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11],
  S: [0x0F, 0x10, 0x10, 0x0E, 0x01, 0x01, 0x1E],
  T: [0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0A, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x15, 0x0A],
  X: [0x11, 0x11, 0x0A, 0x04, 0x0A, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0A, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1F, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1F],
  a: [0, 0, 0x0E, 0x01, 0x0F, 0x11, 0x0F],
  b: [0x10, 0x10, 0x1E, 0x11, 0x11, 0x11, 0x1E],
  c: [0, 0, 0x0E, 0x10, 0x10, 0x11, 0x0E],
  d: [0x01, 0x01, 0x0F, 0x11, 0x11, 0x11, 0x0F],
  e: [0, 0, 0x0E, 0x11, 0x1F, 0x10, 0x0E],
  f: [0x06, 0x09, 0x08, 0x1C, 0x08, 0x08, 0x08],
  g: [0, 0, 0x0F, 0x11, 0x0F, 0x01, 0x0E],
  h: [0x10, 0x10, 0x1E, 0x11, 0x11, 0x11, 0x11],
  i: [0x04, 0, 0x0C, 0x04, 0x04, 0x04, 0x0E],
  j: [0x02, 0, 0x06, 0x02, 0x02, 0x12, 0x0C],
  k: [0x10, 0x10, 0x12, 0x14, 0x18, 0x14, 0x12],
  l: [0x0C, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E],
  m: [0, 0, 0x1A, 0x15, 0x15, 0x15, 0x15],
  n: [0, 0, 0x1E, 0x11, 0x11, 0x11, 0x11],
  o: [0, 0, 0x0E, 0x11, 0x11, 0x11, 0x0E],
  p: [0, 0, 0x1E, 0x11, 0x1E, 0x10, 0x10],
  q: [0, 0, 0x0F, 0x11, 0x0F, 0x01, 0x01],
  r: [0, 0, 0x16, 0x19, 0x10, 0x10, 0x10],
  s: [0, 0, 0x0F, 0x10, 0x0E, 0x01, 0x1E],
  t: [0x08, 0x08, 0x1C, 0x08, 0x08, 0x09, 0x06],
  u: [0, 0, 0x11, 0x11, 0x11, 0x13, 0x0D],
  v: [0, 0, 0x11, 0x11, 0x11, 0x0A, 0x04],
  w: [0, 0, 0x15, 0x15, 0x15, 0x15, 0x0A],
  x: [0, 0, 0x11, 0x0A, 0x04, 0x0A, 0x11],
  y: [0, 0, 0x11, 0x11, 0x0F, 0x01, 0x0E],
  z: [0, 0, 0x1F, 0x02, 0x04, 0x08, 0x1F],
  0: [0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E],
  1: [0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E],
  2: [0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F],
  3: [0x1E, 0x01, 0x01, 0x0E, 0x01, 0x01, 0x1E],
  4: [0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02],
  5: [0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E],
  6: [0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E],
  7: [0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  8: [0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E],
  9: [0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C],
  '.': [0, 0, 0, 0, 0, 0x0C, 0x0C],
  ':': [0, 0x0C, 0x0C, 0, 0, 0x0C, 0x0C],
  '-': [0, 0, 0, 0x1F, 0, 0, 0],
  _: [0, 0, 0, 0, 0, 0, 0x1F],
  '/': [0x01, 0x01, 0x02, 0x04, 0x08, 0x10, 0x10],
  '(': [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ')': [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  "'": [0x04, 0x04, 0, 0, 0, 0, 0],
  '+': [0, 0x04, 0x04, 0x1F, 0x04, 0x04, 0],
  '#': [0x0A, 0x0A, 0x1F, 0x0A, 0x1F, 0x0A, 0x0A],
  '=': [0, 0, 0x1F, 0, 0x1F, 0, 0],
  '?': [0x0E, 0x11, 0x01, 0x02, 0x04, 0, 0x04],
  ',': [0, 0, 0, 0, 0, 0x04, 0x08]
};

export function decodeTile(data, offset, format = '2bpp') {
  const bits = format === '4bpp' ? 4 : 2;
  const stride = bits === 4 ? 32 : 16;
  if (offset < 0 || offset + stride > data.length) {
    throw new Error(`Tile at 0x${offset.toString(16)} with ${format} stride ${stride} exceeds ${data.length} bytes.`);
  }
  const pixels = new Uint8Array(64);
  for (let y = 0; y < 8; y += 1) {
    const p0 = data[offset + y * 2] ?? 0;
    const p1 = data[offset + y * 2 + 1] ?? 0;
    const p2 = bits === 4 ? (data[offset + 16 + y * 2] ?? 0) : 0;
    const p3 = bits === 4 ? (data[offset + 17 + y * 2] ?? 0) : 0;
    for (let x = 0; x < 8; x += 1) {
      const bit = 7 - x;
      const value = ((p0 >> bit) & 1)
        | (((p1 >> bit) & 1) << 1)
        | (((p2 >> bit) & 1) << 2)
        | (((p3 >> bit) & 1) << 3);
      pixels[y * 8 + x] = bits === 4 ? value : value & 3;
    }
  }
  return { width: 8, height: 8, bitsPerPixel: bits, pixels };
}

function colorFor(palette, value) {
  if (palette === 'map') {
    if (value === 0) return COLORS.background;
    if (value === 2) return [122, 132, 156];
    if (value === 13) return COLORS.title;
    return [205, 212, 228];
  }
  if (palette === 'name') {
    if (value === 0) return COLORS.background;
    if (value === 1 || value === 3) return COLORS.title;
    if (value === 2) return [140, 148, 170];
    return [205, 212, 228];
  }
  const latin = [
    COLORS.background,
    COLORS.title,
    [132, 142, 166],
    [188, 196, 214]
  ];
  return latin[value & 3];
}

class Raster {
  constructor(width, height, background = COLORS.background) {
    this.width = width;
    this.height = height;
    this.data = Buffer.alloc(width * height * 3);
    this.fillRect(0, 0, width, height, background);
  }

  fillRect(x, y, width, height, color) {
    const x0 = Math.max(0, x);
    const y0 = Math.max(0, y);
    const x1 = Math.min(this.width, x + width);
    const y1 = Math.min(this.height, y + height);
    if (x1 <= x0 || y1 <= y0) return;
    const [r, g, b] = color;
    for (let yy = y0; yy < y1; yy += 1) {
      let i = (yy * this.width + x0) * 3;
      for (let xx = x0; xx < x1; xx += 1) {
        this.data[i] = r;
        this.data[i + 1] = g;
        this.data[i + 2] = b;
        i += 3;
      }
    }
  }

  drawText(x, y, text, color, scale = 1) {
    let cursor = x;
    for (const char of String(text)) {
      const glyph = FONT_5X7[char] ?? FONT_5X7['?'];
      for (let row = 0; row < 7; row += 1) {
        const bits = glyph[row];
        for (let col = 0; col < 5; col += 1) {
          if ((bits >> (4 - col)) & 1) {
            this.fillRect(cursor + col * scale, y + row * scale, scale, scale, color);
          }
        }
      }
      cursor += 6 * scale;
    }
    return cursor;
  }
}

function textWidth(text, scale = 1) {
  return String(text).length * 6 * scale - scale;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function asciiTextChunk(keyword, text) {
  const key = Buffer.from(String(keyword).replace(/[^\x20-\x7E]/g, '?').slice(0, 79), 'latin1');
  const value = Buffer.from(String(text).replace(/[^\x20-\x7E]/g, '?'), 'latin1');
  return Buffer.concat([key, Buffer.from([0]), value]);
}

export function encodePng(width, height, rgb, text = {}) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(`Invalid PNG dimensions ${width}x${height}.`);
  }
  if (rgb.length < width * height * 3) {
    throw new Error(`PNG pixel buffer is ${rgb.length} bytes; expected at least ${width * height * 3}.`);
  }
  const signature = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const target = y * (stride + 1);
    raw[target] = 0;
    rgb.copy(raw, target + 1, y * stride, (y + 1) * stride);
  }

  const chunks = [signature, pngChunk('IHDR', header)];
  for (const [key, value] of Object.entries(text)) {
    if (value === undefined || value === null || value === '') continue;
    chunks.push(pngChunk('tEXt', asciiTextChunk(key, value)));
  }
  chunks.push(pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })));
  chunks.push(pngChunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(chunks);
}

export function renderFontPagePng(page) {
  const tileScale = page.tileScale ?? FONT_ATLAS.tileScale;
  const labelScale = page.labelScale ?? FONT_ATLAS.labelScale;
  const columns = page.columns ?? FONT_ATLAS.columns;
  const margin = FONT_ATLAS.margin;
  const pad = FONT_ATLAS.cellPad;
  const tileSize = 8 * tileScale;
  const labelHeight = 7 * labelScale;
  const cellWidth = Math.max(tileSize, textWidth('000 SPC', labelScale)) + pad * 2;
  const cellHeight = pad + tileSize + 6 + labelHeight + pad;
  const rows = Math.max(1, Math.ceil(page.tiles.length / columns));
  const gridWidth = columns * cellWidth;
  const headerWidth = Math.max(
    textWidth(page.title, 2),
    textWidth(page.sourceLabel ?? '', 1),
    textWidth(page.sourceDetail ?? '', 1)
  );
  const width = Math.max(gridWidth, headerWidth) + margin * 2;
  const height = FONT_ATLAS.headerHeight + rows * cellHeight + FONT_ATLAS.footerHeight;

  const raster = new Raster(width, height);
  raster.drawText(margin, 16, page.title, COLORS.title, 2);
  raster.drawText(margin, 38, page.sourceLabel ?? '', COLORS.accent, 1);
  raster.drawText(margin, 52, page.sourceDetail ?? '', COLORS.footer, 1);
  raster.fillRect(margin, FONT_ATLAS.headerHeight - 10, width - margin * 2, 1, COLORS.border);

  const gridX = Math.floor((width - gridWidth) / 2);
  const gridY = FONT_ATLAS.headerHeight;
  for (let index = 0; index < page.tiles.length; index += 1) {
    const tile = page.tiles[index];
    const col = index % columns;
    const row = Math.floor(index / columns);
    const cellX = gridX + col * cellWidth;
    const cellY = gridY + row * cellHeight;
    raster.fillRect(cellX, cellY, cellWidth, cellHeight, COLORS.border);
    raster.fillRect(cellX + 1, cellY + 1, cellWidth - 2, cellHeight - 2, COLORS.panel);

    const tileX = cellX + Math.floor((cellWidth - tileSize) / 2);
    const tileY = cellY + pad;
    raster.fillRect(tileX, tileY, tileSize, tileSize, COLORS.background);
    if (tile.pixels) {
      for (let py = 0; py < 8; py += 1) {
        for (let px = 0; px < 8; px += 1) {
          const color = colorFor(page.palette, tile.pixels[py * 8 + px]);
          if (color === COLORS.background) continue;
          raster.fillRect(tileX + px * tileScale, tileY + py * tileScale, tileScale, tileScale, color);
        }
      }
    }

    const label = tile.label ?? '';
    const labelX = cellX + Math.floor((cellWidth - textWidth(label, labelScale)) / 2);
    const labelY = tileY + tileSize + 6;
    raster.drawText(labelX, labelY, label, COLORS.label, labelScale);
  }

  const footer = `SCHEMA V${FONT_ATLAS.schemaVersion}  ${page.tiles.length} TILES  SOURCE-LABELED FONT ATLAS`;
  raster.drawText(margin, height - 20, footer, COLORS.footer, 1);

  return encodePng(width, height, raster.data, {
    Title: page.title,
    Source: `${page.sourceLabel ?? ''} | ${page.sourceDetail ?? ''}`,
    Software: 'rs1-baserom font-atlas renderer',
    Description: `Source-labeled font atlas page ${page.id}: ${page.tiles.length} tiles`
  });
}

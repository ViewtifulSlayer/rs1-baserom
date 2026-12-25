import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import { crc32, PATHS } from '../lib/io.mjs';
import { decodeTile, encodePng, renderFontPagePng } from '../lib/font-atlas.mjs';

const CLI = join(PATHS.src, 'cli.mjs');
const enRomPath = join(PATHS.roms, 'romancing-saga-en.sfc');
const jpRomPath = join(PATHS.roms, 'romancing-saga-jp.sfc');
const enVramPath = join(PATHS.artifacts, 'rs1-en-itemmenu-vram-20261211.bin');
const jpVramPath = join(PATHS.artifacts, 'vram-nameentry.bin');

function parsePng(buffer) {
  assert.deepEqual([...buffer.subarray(0, 8)], [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
  const chunks = [];
  let offset = 8;
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    const stored = buffer.readUInt32BE(offset + 8 + length);
    const expected = crc32(Buffer.concat([Buffer.from(type, 'ascii'), data]));
    assert.equal(stored, expected, `${type} CRC`);
    chunks.push({ type, data });
    offset += 12 + length;
  }
  return chunks;
}

function pngInfo(buffer) {
  const chunks = parsePng(buffer);
  const header = chunks.find((chunk) => chunk.type === 'IHDR').data;
  const text = {};
  for (const chunk of chunks.filter((candidate) => candidate.type === 'tEXt')) {
    const zero = chunk.data.indexOf(0);
    text[chunk.data.subarray(0, zero).toString('latin1')] = chunk.data.subarray(zero + 1).toString('latin1');
  }
  const idat = Buffer.concat(chunks.filter((chunk) => chunk.type === 'IDAT').map((chunk) => chunk.data));
  return {
    width: header.readUInt32BE(0),
    height: header.readUInt32BE(4),
    bitDepth: header[8],
    colorType: header[9],
    text,
    chunks,
    raw: zlib.inflateSync(idat)
  };
}

test('decodeTile decodes 2bpp and 4bpp SNES planar tiles', () => {
  const two = Buffer.alloc(16);
  two[0] = 0x80;
  two[1] = 0x80;
  two[2] = 0x80;
  two[4 + 1] = 0x80;
  const decoded2 = decodeTile(two, 0, '2bpp');
  assert.equal(decoded2.bitsPerPixel, 2);
  assert.equal(decoded2.pixels[0], 3);
  assert.equal(decoded2.pixels[8], 1);
  assert.equal(decoded2.pixels[16], 2);
  assert.equal(decoded2.pixels[1], 0);

  const four = Buffer.alloc(32);
  four[0] = 0x80;
  four[16] = 0x80;
  four[17] = 0x80;
  four[3] = 0x80;
  const decoded4 = decodeTile(four, 0, '4bpp');
  assert.equal(decoded4.bitsPerPixel, 4);
  assert.equal(decoded4.pixels[0], 13);
  assert.equal(decoded4.pixels[8], 2);
  assert.equal(decoded4.pixels[1], 0);

  assert.throws(() => decodeTile(Buffer.alloc(8), 0, '2bpp'), /exceeds/);
  assert.throws(() => decodeTile(Buffer.alloc(16), 0, '4bpp'), /exceeds/);
});

test('encodePng writes valid chunks, text metadata and scanlines', () => {
  const rgb = Buffer.from([
    255, 0, 0, 0, 255, 0,
    0, 0, 255, 255, 255, 255
  ]);
  const png = encodePng(2, 2, rgb, { Title: 'Unit PNG', Source: 'ROM 0X100' });
  const info = pngInfo(png);
  assert.equal(info.width, 2);
  assert.equal(info.height, 2);
  assert.equal(info.bitDepth, 8);
  assert.equal(info.colorType, 2);
  assert.equal(info.text.Title, 'Unit PNG');
  assert.equal(info.text.Source, 'ROM 0X100');
  assert.deepEqual(info.chunks.map((chunk) => chunk.type), ['IHDR', 'tEXt', 'tEXt', 'IDAT', 'IEND']);
  assert.equal(info.raw.length, (2 * 3 + 1) * 2);
  assert.equal(info.raw[0], 0);
  assert.deepEqual([...info.raw.subarray(1, 7)], [255, 0, 0, 0, 255, 0]);
  assert.equal(info.raw[7], 0);
  assert.deepEqual([...info.raw.subarray(8, 14)], [0, 0, 255, 255, 255, 255]);
});

test('renderFontPagePng is deterministic and carries source labels', () => {
  const pixels = new Uint8Array(64);
  pixels[0] = 13;
  pixels[1] = 2;
  const page = {
    id: 'unit-page',
    title: 'EN TEST FONT',
    sourceLabel: 'SOURCE: EN ROM 0X67000',
    sourceDetail: 'TEST.SFC SHA256 ABCDEF012345  STRIDE 32  4BPP',
    palette: 'map',
    columns: 2,
    tiles: [
      { label: '180 A', pixels },
      { label: '181 B', pixels: new Uint8Array(64) }
    ]
  };
  const first = renderFontPagePng(page);
  const second = renderFontPagePng(page);
  assert.ok(first.equals(second), 'PNG output is deterministic');
  const info = pngInfo(first);
  assert.ok(info.width > 0 && info.height > 0);
  assert.equal(info.text.Title, page.title);
  assert.match(info.text.Source, /SOURCE: EN ROM 0X67000/);
  assert.match(info.text.Description, /unit-page: 2 tiles/);
  const nonBackground = [];
  for (let i = 0; i < info.raw.length; i += 1) {
    if (info.raw[i] !== 0 && info.raw[i] !== 12 && info.raw[i] !== 16 && info.raw[i] !== 24 && info.raw[i] !== 26 && info.raw[i] !== 36) {
      nonBackground.push(info.raw[i]);
    }
  }
  assert.ok(nonBackground.length > 0, 'page contains rendered pixels and text');
});

test('fonts command renders ROM pages and provided VRAM captures', { skip: existsSync(enRomPath) && existsSync(jpRomPath) ? false : 'local ROMs not present' }, () => {
  const outDir = mkdtempSync(join(tmpdir(), 'rs1-fonts-'));
  try {
    const args = [CLI, 'fonts', `--out=${outDir}`];
    if (existsSync(enVramPath)) args.push(`--en-vram=${enVramPath}`);
    if (existsSync(jpVramPath)) args.push(`--jp-vram=${jpVramPath}`);
    const result = spawnSync(process.execPath, args, {
      cwd: PATHS.root,
      encoding: 'utf8',
      env: { ...process.env, NO_COLOR: '1' }
    });
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    const manifest = JSON.parse(readFileSync(join(outDir, 'manifest.json'), 'utf8'));
    assert.equal(manifest.schemaVersion, 1);
    const byId = new Map(manifest.pages.map((page) => [page.id, page]));
    const enMap = byId.get('en-map-font');
    const jpMap = byId.get('jp-map-font');
    assert.ok(enMap, 'EN map font page');
    assert.ok(jpMap, 'JP map font page');
    assert.equal(enMap.tileCount, 29);
    assert.equal(enMap.source.kind, 'rom');
    assert.equal(enMap.source.byteOffset, '0x67000');
    assert.equal(enMap.tiles.find((tile) => tile.tile === '0x180').char, 'A');
    assert.equal(enMap.tiles.find((tile) => tile.tile === '0x19C').char, ' ');
    assert.equal(jpMap.tileCount, 64);
    assert.equal(jpMap.source.kind, 'rom');
    assert.equal(jpMap.source.byteOffset, '0x67000');
    assert.equal(jpMap.tiles.find((tile) => tile.tile === '0x180').char, '峠');
    assert.equal(jpMap.tiles.find((tile) => tile.tile === '0x1BF').char, '゛');

    if (existsSync(enVramPath)) {
      const enItem = byId.get('en-item-font');
      assert.ok(enItem, 'EN item font page');
      assert.equal(enItem.tileCount, 96);
      assert.equal(enItem.source.kind, 'vram-capture');
      assert.equal(enItem.source.byteOffset, '0x4000');
      assert.equal(enItem.tiles.find((tile) => tile.code === '0x8A').char, 'A');
      assert.equal(enItem.tiles.find((tile) => tile.code === '0xD7').char, 'le');
    }
    if (existsSync(jpVramPath)) {
      const jpName = byId.get('jp-name-font');
      assert.ok(jpName, 'JP name font page');
      assert.equal(jpName.tileCount, 120);
      assert.equal(jpName.source.kind, 'vram-capture');
      assert.equal(jpName.source.byteOffset, '0x0000');
      assert.ok(jpName.notes.some((note) => note.includes('0x4D-0x7F')));
      assert.equal(jpName.tiles.some((tile) => tile.code === '0x4D'), false);
      assert.equal(jpName.tiles.find((tile) => tile.code === '0x80').char, '0');
      assert.equal(jpName.tiles.find((tile) => tile.code === '0x8A').char, 'あ');
      assert.equal(jpName.tiles.find((tile) => tile.code === '0x8A').tile, '0x18A');
    }

    for (const page of manifest.pages) {
      const png = readFileSync(join(outDir, page.image));
      const info = pngInfo(png);
      assert.equal(info.width, page.width);
      assert.equal(info.height, page.height);
      assert.match(info.text.Title, new RegExp(page.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
      assert.match(info.text.Source, /SOURCE:/);
    }
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});

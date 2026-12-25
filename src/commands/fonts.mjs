import { basename, join, resolve } from 'node:path';
import { boolFlag, ensureDir, exists, hex, PATHS, readFileSync, readJson, rel, sha256, writeJson, writeFileSync } from '../lib/io.mjs';
import { decodeTile, FONT_ATLAS, renderFontPagePng } from '../lib/font-atlas.mjs';
import { loadTarget, validateTarget } from '../lib/rom.mjs';
import { getCodec } from '../lib/text.mjs';
import { blocked, fail, heading, info, kv, ok, printJson } from '../lib/report.mjs';

const MAP_PAGE_OFFSET = 0x67000;
const EN_MAP_FIRST = 0x180;
const EN_MAP_LAST = 0x19C;
const JP_MAP_FIRST = 0x180;
const JP_MAP_LAST = 0x1BF;
const EN_ITEM_CAPTURE_OFFSET = 0x4000;
const EN_ITEM_FIRST = 0x80;
const EN_ITEM_LAST = 0xDF;
const JP_NAME_FIRST = 0x80;
const JP_NAME_LAST = 0xF7;

function hexByte(value) {
  return Number(value).toString(16).toUpperCase().padStart(2, '0');
}

function hexTile(value) {
  return Number(value).toString(16).toUpperCase().padStart(3, '0');
}

function shortHash(hash) {
  return String(hash).slice(0, 12).toUpperCase();
}

function optionalPath(flags, name) {
  if (!(name in flags)) return null;
  const value = flags[name];
  if (value === true || String(value).trim() === '') {
    throw new Error(`--${name} needs a path.`);
  }
  const path = resolve(PATHS.root, String(value));
  if (!exists(path)) {
    throw new Error(`--${name} not found: ${path}`);
  }
  return path;
}

function optionalOutPath(flags) {
  if (!('out' in flags)) return join(PATHS.artifacts, 'fonts');
  const value = flags.out;
  if (value === true || String(value).trim() === '') {
    throw new Error('--out needs a path.');
  }
  return resolve(PATHS.root, String(value));
}

function labelChar(char) {
  if (char === null || char === undefined) return null;
  if (char === ' ') return 'SPC';
  if (/^[\x20-\x7E]+$/.test(char)) return char;
  return null;
}

function makeTile(index, options) {
  const decoded = decodeTile(options.data, options.offset, options.format);
  const labelParts = [options.hexId];
  if (options.label) labelParts.push(options.label);
  return {
    index,
    code: options.code ?? null,
    tile: options.tile ?? index,
    char: options.char ?? null,
    label: labelParts.join(' '),
    offset: options.offset,
    pixels: decoded.pixels
  };
}

function manifestTile(tile) {
  const entry = {
    tile: hex(tile.tile, 3),
    sourceOffset: `0x${tile.offset.toString(16).toUpperCase()}`,
    char: tile.char,
    label: tile.label
  };
  if (tile.code !== null) entry.code = `0x${hexByte(tile.code)}`;
  return entry;
}

function romPageSource(loaded, offset, first, last, target) {
  return {
    kind: 'rom',
    target,
    path: rel(loaded.path),
    size: loaded.size,
    sha256: loaded.sha256,
    crc32: loaded.crc32,
    byteOffset: hex(offset, 5),
    bitsPerPixel: 4,
    tileBytes: 32,
    tileFirst: `0x${first.toString(16).toUpperCase()}`,
    tileLast: `0x${last.toString(16).toUpperCase()}`,
    addressRule: `byteOffset + (tile - 0x${first.toString(16).toUpperCase()}) * 32`
  };
}

function capturePageSource(path, data, options) {
  return {
    kind: 'vram-capture',
    target: options.target,
    path: rel(path),
    size: data.length,
    sha256: sha256(data),
    byteOffset: hex(options.byteOffset, 4),
    bitsPerPixel: options.bitsPerPixel,
    tileBytes: options.tileBytes,
    tileFirst: `0x${options.first.toString(16).toUpperCase()}`,
    tileLast: `0x${options.last.toString(16).toUpperCase()}`,
    addressRule: options.addressRule
  };
}

function buildEnMapPage(enLoaded, enText) {
  const family = enText.families.find((candidate) => candidate.id === 'en-town-blocks');
  const labels = family?.fontPage?.tiles ?? {};
  const keys = Object.keys(labels).map((key) => Number.parseInt(key, 16)).sort((a, b) => a - b);
  const tiles = keys.map((tile) => {
    const char = labels[`0x${tile.toString(16).toUpperCase()}`];
    const label = labelChar(char);
    return makeTile(tile, {
      data: enLoaded.data,
      offset: MAP_PAGE_OFFSET + (tile - EN_MAP_FIRST) * 32,
      format: '4bpp',
      hexId: hexTile(tile),
      label: label === null ? null : label,
      tile,
      char
    });
  });
  return {
    id: 'en-map-font',
    target: 'en',
    title: 'EN MAP / TOWN FONT',
    palette: 'map',
    columns: FONT_ATLAS.columns,
    tiles,
    sourceLabel: `SOURCE: EN ROM 0X67000  TILES 0X${EN_MAP_FIRST.toString(16).toUpperCase()}-0X${EN_MAP_LAST.toString(16).toUpperCase()}`,
    sourceDetail: `${basename(enLoaded.path)}  SHA256 ${shortHash(enLoaded.sha256)}  FILE OFFSET 0X67000  STRIDE 32  4BPP`,
    manifestSource: romPageSource(enLoaded, MAP_PAGE_OFFSET, EN_MAP_FIRST, EN_MAP_LAST, 'en')
  };
}

function buildJpMapPage(jpLoaded, jpText) {
  const family = jpText.families.find((candidate) => candidate.id === 'jp-town-blocks');
  const labels = { ...(family?.fontPage?.tiles ?? {}) };
  labels['0x1BE'] = '゜';
  labels['0x1BF'] = '゛';
  const tiles = [];
  for (let tile = JP_MAP_FIRST; tile <= JP_MAP_LAST; tile += 1) {
    const char = labels[`0x${tile.toString(16).toUpperCase()}`] ?? null;
    const label = labelChar(char);
    tiles.push(makeTile(tile, {
      data: jpLoaded.data,
      offset: MAP_PAGE_OFFSET + (tile - JP_MAP_FIRST) * 32,
      format: '4bpp',
      hexId: hexTile(tile),
      label: label === null ? null : label,
      tile,
      char
    }));
  }
  return {
    id: 'jp-map-font',
    target: 'jp',
    title: 'JP MAP / TOWN FONT',
    palette: 'map',
    columns: FONT_ATLAS.columns,
    tiles,
    sourceLabel: `SOURCE: JP ROM 0X67000  TILES 0X${JP_MAP_FIRST.toString(16).toUpperCase()}-0X${JP_MAP_LAST.toString(16).toUpperCase()}`,
    sourceDetail: `${basename(jpLoaded.path)}  SHA256 ${shortHash(jpLoaded.sha256)}  FILE OFFSET 0X67000  STRIDE 32  4BPP`,
    manifestSource: romPageSource(jpLoaded, MAP_PAGE_OFFSET, JP_MAP_FIRST, JP_MAP_LAST, 'jp')
  };
}

function enItemChar(code) {
  if (code >= 0x80 && code <= 0x89) return String(code - 0x80);
  const codec = getCodec('ddst-latin');
  const token = codec?.readToken(Buffer.from([code]), 0).token;
  return token?.resolved ? token.text : null;
}

function buildEnItemPage(capturePath, data) {
  const tiles = [];
  for (let code = EN_ITEM_FIRST; code <= EN_ITEM_LAST; code += 1) {
    const char = enItemChar(code);
    const label = labelChar(char);
    tiles.push(makeTile(code, {
      data,
      offset: EN_ITEM_CAPTURE_OFFSET + code * 16,
      format: '2bpp',
      hexId: hexByte(code),
      label,
      code,
      tile: code,
      char
    }));
  }
  return {
    id: 'en-item-font',
    target: 'en',
    title: 'EN ITEM / MENU FONT (DDST-LATIN)',
    palette: 'latin',
    columns: FONT_ATLAS.columns,
    tiles,
    sourceLabel: `SOURCE: VRAM CAPTURE 0X4000  CODES 0X${hexByte(EN_ITEM_FIRST)}-0X${hexByte(EN_ITEM_LAST)}`,
    sourceDetail: `${basename(capturePath)}  SHA256 ${shortHash(sha256(data))}  BYTE BASE 0X4000  STRIDE 16  2BPP`,
    manifestSource: capturePageSource(capturePath, data, {
      target: 'en',
      byteOffset: EN_ITEM_CAPTURE_OFFSET,
      bitsPerPixel: 2,
      tileBytes: 16,
      first: EN_ITEM_FIRST,
      last: EN_ITEM_LAST,
      addressRule: 'byteOffset + code * 16'
    })
  };
}

function buildJpNamePage(capturePath, data, charset) {
  const identities = { ...(charset.digits ?? {}), ...(charset.kana ?? {}) };
  const tiles = [];
  for (let code = JP_NAME_FIRST; code <= JP_NAME_LAST; code += 1) {
    const char = identities[`0x${hexByte(code)}`] ?? null;
    const label = labelChar(char);
    tiles.push(makeTile(code, {
      data,
      offset: code * 32,
      format: '4bpp',
      hexId: hexByte(code),
      label: label === null ? null : label,
      code,
      tile: 0x100 + code,
      char
    }));
  }
  return {
    id: 'jp-name-font',
    target: 'jp',
    title: 'JP NAME-TABLE FONT (KANA + DIGITS)',
    palette: 'name',
    columns: FONT_ATLAS.columns,
    tiles,
    sourceLabel: `SOURCE: VRAM CAPTURE 0X0000  CODES 0X${hexByte(JP_NAME_FIRST)}-0X${hexByte(JP_NAME_LAST)}`,
    sourceDetail: `${basename(capturePath)}  SHA256 ${shortHash(sha256(data))}  BYTE BASE 0X0000  STRIDE 32  4BPP  OBJ TILE = CODE+0X100`,
    manifestNotes: [
      'The rs1-kana-kanji identities 0x4D-0x7F are not present as distinct tiles in this capture; the captured glyph page starts at 0x80.',
      'Code 0xF3 is absent from the identity map because it duplicates ヴ.'
    ],
    manifestSource: capturePageSource(capturePath, data, {
      target: 'jp',
      byteOffset: 0,
      bitsPerPixel: 4,
      tileBytes: 32,
      first: JP_NAME_FIRST,
      last: JP_NAME_LAST,
      addressRule: 'code * 32; logical OBJ tile = code + 0x100'
    })
  };
}

function pngSize(buffer) {
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20)
  };
}

export function runFonts(flags = {}) {
  const json = boolFlag(flags, 'json');
  let outDir;
  let enVramPath;
  let jpVramPath;
  try {
    outDir = optionalOutPath(flags);
    enVramPath = optionalPath(flags, 'en-vram');
    jpVramPath = optionalPath(flags, 'jp-vram');
  } catch (error) {
    if (json) printJson({ ok: false, errors: [error.message] });
    else {
      heading('Font atlas');
      fail(error.message);
    }
    return { ok: false, errors: [error.message] };
  }

  const errors = [];
  const blockedMessages = [];
  const loaded = {};
  for (const target of ['en', 'jp']) {
    const romFlag = flags[`${target}-rom`];
    if (romFlag === true || (romFlag !== undefined && String(romFlag).trim() === '')) {
      const message = `--${target}-rom needs a path.`;
      errors.push(message);
      continue;
    }
    try {
      loaded[target] = loadTarget(target, romFlag === undefined ? {} : { rom: String(romFlag) });
    } catch (error) {
      if (error.code !== 'ROM_MISSING') throw error;
      blockedMessages.push(error.message);
      continue;
    }
    const validation = validateTarget(loaded[target]);
    if (!validation.ok) {
      errors.push(...validation.errors.map((message) => `${target.toUpperCase()}: ${message}`));
    }
  }

  if (blockedMessages.length > 0 || errors.length > 0) {
    const allErrors = [...blockedMessages, ...errors];
    if (json) printJson({ ok: false, blocked: blockedMessages.length > 0, errors: allErrors });
    else {
      heading('Font atlas');
      for (const message of blockedMessages) blocked(message);
      for (const message of errors) fail(message);
    }
    return { ok: false, blocked: blockedMessages.length > 0, errors: allErrors };
  }

  const enText = readJson(join(PATHS.dbEn, 'text.json'));
  const jpText = readJson(join(PATHS.dbJp, 'text.json'));
  const jpCharset = readJson(join(PATHS.dbJp, 'charset', 'rs1-kana-kanji.json'));

  const pages = [buildEnMapPage(loaded.en, enText), buildJpMapPage(loaded.jp, jpText)];
  const skipped = [];
  if (enVramPath) {
    const enVram = readFileSync(enVramPath);
    pages.push(buildEnItemPage(enVramPath, enVram));
  } else {
    skipped.push('EN item/menu page skipped (pass --en-vram=<path> to a 64 KiB VRAM capture).');
  }
  if (jpVramPath) {
    const jpVram = readFileSync(jpVramPath);
    pages.push(buildJpNamePage(jpVramPath, jpVram, jpCharset));
  } else {
    skipped.push('JP name-table page skipped (pass --jp-vram=<path> to a 64 KiB VRAM capture).');
  }

  ensureDir(outDir);
  const manifestPages = [];
  for (const page of pages) {
    const png = renderFontPagePng(page);
    const imagePath = join(outDir, `${page.id}.png`);
    writeFileSync(imagePath, png);
    const size = pngSize(png);
    manifestPages.push({
      id: page.id,
      target: page.target,
      title: page.title,
      palette: page.palette,
      image: `${page.id}.png`,
      imageSha256: sha256(png),
      imageBytes: png.length,
      width: size.width,
      height: size.height,
      tileScale: FONT_ATLAS.tileScale,
      columns: page.columns,
      tileCount: page.tiles.length,
      source: page.manifestSource,
      ...(page.manifestNotes ? { notes: page.manifestNotes } : {}),
      tiles: page.tiles.map(manifestTile)
    });
  }

  const manifest = {
    schemaVersion: FONT_ATLAS.schemaVersion,
    generator: 'node src/cli.mjs fonts',
    tileScale: FONT_ATLAS.tileScale,
    labelScale: FONT_ATLAS.labelScale,
    pages: manifestPages
  };
  const manifestPath = join(outDir, 'manifest.json');
  writeJson(manifestPath, manifest);

  if (json) {
    printJson({
      ok: true,
      outDir,
      manifest: manifestPath,
      pages: manifestPages.map((page) => ({
        id: page.id,
        image: page.image,
        width: page.width,
        height: page.height,
        tileCount: page.tileCount,
        source: page.source
      })),
      skipped
    });
  } else {
    heading('Font atlas');
    kv('Output', outDir);
    kv('Manifest', manifestPath);
    for (const page of manifestPages) {
      kv(page.id, `${page.width}x${page.height}, ${page.tileCount} tiles, ${page.tiles.filter((tile) => tile.char !== null).length} labeled`);
    }
    for (const message of skipped) info(message);
    ok(`Rendered ${manifestPages.length} source-labeled font pages.`);
  }

  return { ok: true, outDir, manifestPath, manifest, skipped };
}

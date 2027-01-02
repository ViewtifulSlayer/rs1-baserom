#!/usr/bin/env node
/**
 * Build data/references/rs1-map-args-tiles.md from the RS1 JP ROM and extracted map records.
 *
 * Runtime model (extracted system/field/map_build.asm and map_load.asm):
 *   - A map record header names stream A ($15E4) and stream B ($15E6). MapBuild draws
 *     stream B first into $7E:6000, then stream A into $7E:2000, resetting the drawing
 *     state but not the $EA argument pointer between layers.
 *   - MapBuildRun walks stream commands until a $00 command byte. High nibble selects
 *     map_build_ops (point/line/rect/rect-fill/circle/fill/line-to/copy-rect/blocks);
 *     bit 3 reads a new start x,y; bit 2 reads a tile (or $95 for copy-rect); bits 0-1
 *     select the plot mode. After a command with bit 0 set and a nonzero high nibble,
 *     MapBuildRun adds 2 to $EA.
 *   - MapPlotRecord (mode 1) and MapPlotPatternRecord (mode 3) append (x, y, word) to
 *     the recorded-tile list at $153A when x and y are in 0..127. The word is the
 *     little-endian 16-bit value at $18:8000 + $EA, which is the record's `_args` word
 *     at that byte offset. Mode 3 records only tiles where the current pattern clears
 *     its mask (initial pattern $5A5A). MapRecordedTileFind scans the list in order and
 *     returns the first matching tile; repeated coordinates therefore keep the first
 *     recorded word.
 *   - Control command $01 tests a nibble of the flag array at $7E:109D; on failure it
 *     skips the next command and its operands (and that command does not advance $EA).
 *
 * Usage:
 *   node tools/build-map-args-tiles.mjs --write   regenerate the Markdown report
 *   node tools/build-map-args-tiles.mjs --check   verify it matches the generator
 *   node tools/build-map-args-tiles.mjs           print the decoder summary
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, parseArgs, writeText } from '../src/lib/io.mjs';
import { loadTarget } from '../src/lib/rom.mjs';
import {
  buildWarpTables,
  loadAreaNames,
  loadGaiaGroups,
  loadWarpLabels
} from './build-warp-tables.mjs';

export const MAP_ARGS_TILES_PATH = join(ROOT, 'data', 'references', 'rs1-map-args-tiles.md');
export const EXTRACTED_ROOT = join(
  ROOT,
  'data',
  'references',
  'local',
  'gaia-rs1-baserom',
  'extracted'
);
export const BANK18_FILE_BASE = 0xc0000;

const hex2 = (value) => `$${value.toString(16).toUpperCase().padStart(2, '0')}`;
const hex4 = (value) => `$${value.toString(16).toUpperCase().padStart(4, '0')}`;
const numberText = (value) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const u8 = (value) => value & 0xff;

const PATTERN_COLUMN_BITS = [0x8888, 0x4444, 0x2222, 0x1111];
const PATTERN_ROW_NIBBLES = [0xf000, 0x0f00, 0x00f0, 0x000f];

function readU16(data, offset, label) {
  if (offset < 0 || offset + 1 >= data.length) {
    throw new Error(`${label} is outside the ROM image at 0x${offset.toString(16)}.`);
  }
  return data[offset] | (data[offset + 1] << 8);
}

function walkFiles(root, suffix) {
  if (!existsSync(root)) {
    throw new Error(`Extracted Gaia directory not found: ${root}`);
  }
  const files = [];
  const walk = (dir) => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(suffix)) files.push(path);
    }
  };
  walk(root);
  return files;
}

const relativePosix = (root, path) => relative(root, path).split(sep).join('/');

export function parseRecordPointerTable(extractedRoot = EXTRACTED_ROOT) {
  const path = join(extractedRoot, 'system', 'field', 'map_record_index.asm');
  if (!existsSync(path)) {
    throw new Error(`Map record index not found: ${path}`);
  }
  const text = readFileSync(path, 'utf8');
  const pointers = [];
  let inTable = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^bank18_pointer_table\s*\[/.test(line)) {
      inTable = true;
      continue;
    }
    if (!inTable) continue;
    if (/^\]/.test(line)) break;
    const match = line.match(
      /&([A-Za-z0-9_]+)_map\.map_record_([0-9A-Fa-f]+)\s*;\s*([0-9A-Fa-f]{2,3})/
    );
    if (!match) continue;
    const index = Number.parseInt(match[3], 16);
    pointers[index] = {
      index,
      scene: match[1],
      symbol: `map_record_${match[2].toUpperCase()}`
    };
  }
  if (pointers.filter(Boolean).length !== 276) {
    throw new Error(`Expected 276 map record pointers, found ${pointers.filter(Boolean).length}.`);
  }
  return pointers;
}

function parseMapRecordAsm(extractedRoot = EXTRACTED_ROOT) {
  const files = walkFiles(extractedRoot, '_map.asm');
  const records = new Map();
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const scene = basename(file, '_map.asm');
    const relativeFile = relativePosix(extractedRoot, file);
    for (const match of text.matchAll(
      /map_record_([0-9A-Fa-f]+)\s*\[\s*\r?\n\s*map-header\s*<([^>]*)>/g
    )) {
      const symbol = `map_record_${match[1].toUpperCase()}`;
      if (records.has(symbol)) {
        throw new Error(`Duplicate map record ${symbol} in ${relativeFile}.`);
      }
      const header = match[2].split(',').map((part) => part.trim());
      const parseStream = (part) => {
        if (part === '#$0000') return null;
        const stream = part.match(/^&(map_stream_\d+_[0-9A-Fa-f]{4})$/);
        if (!stream) {
          throw new Error(`Unsupported map header stream ${part} in ${relativeFile}.`);
        }
        return stream[1];
      };
      records.set(symbol, {
        symbol,
        scene,
        file: relativeFile,
        streamA: parseStream(header[0]),
        streamB: parseStream(header[1]),
        header
      });
    }
    for (const match of text.matchAll(/map_record_([0-9A-Fa-f]+)_args\s*\[([\s\S]*?)\]/g)) {
      const symbol = `map_record_${match[1].toUpperCase()}`;
      const record = records.get(symbol);
      if (!record) {
        throw new Error(`Args list for unknown record ${symbol} in ${relativeFile}.`);
      }
      record.argsBytes = [...match[2].matchAll(/#([0-9A-Fa-f]{2})\b/g)].map((byte) =>
        Number.parseInt(byte[1], 16)
      );
    }
  }
  return records;
}

function parseRecordLayout(rom, offset) {
  let o = offset;
  const flags = rom[o + 10];
  o += 11;
  if (flags & 0x80) {
    const first = rom[o];
    o += 3;
    if (first & 2) o += 1 + rom[o];
  }
  if (flags & 0x40) {
    const count = rom[o];
    o += 1 + 2 * count;
  }
  if (flags & 0x20) {
    o += 1;
    for (;;) {
      const byte = rom[o];
      if (byte === 0xff) {
        o += 1;
        break;
      }
      if (byte === 0xfe) {
        o += 4;
      } else {
        o += 8;
        o += 1 + rom[o];
      }
      if (o > rom.length) throw new Error(`Map record object list runs past the ROM at 0x${offset.toString(16)}.`);
    }
  }
  if (flags & 0x10) o += 2;
  if (flags & 0x08) {
    const count = rom[o];
    o += 1 + 3 * count;
  }
  if (flags & 0x04) o += 2;
  return { argsStart: o, flags };
}

export function loadRomStream(rom, name) {
  const match = name.match(/^map_stream_(\d+)_([0-9A-Fa-f]{4})$/);
  if (!match) throw new Error(`Invalid stream name ${name}.`);
  const bank = Number.parseInt(match[1], 16);
  const address = Number.parseInt(match[2], 16);
  const offset = (bank & 0x7f) * 0x8000 + (address & 0x7fff);
  if (offset < 0 || offset >= rom.length) {
    throw new Error(`Stream ${name} is outside the ROM image.`);
  }
  return { bank, address, offset, bytes: rom.subarray(offset) };
}

// --- Simulated plotting geometry -------------------------------------------------

function inBounds(x, y) {
  return x >= 0 && x < 128 && y >= 0 && y < 128;
}

function plotHLine(x0, x1, y) {
  // MapPlotHLine records from the higher X down to the lower X.
  const start = Math.max(x0, x1);
  const end = Math.min(x0, x1);
  const out = [];
  for (let x = start; x >= end; x -= 1) out.push([u8(x), u8(y)]);
  return out;
}

function plotVLine(x, y0, y1) {
  // MapPlotVLine records from the higher Y down to the lower Y.
  const start = Math.max(y0, y1);
  const end = Math.min(y0, y1);
  const out = [];
  for (let y = start; y >= end; y -= 1) out.push([u8(x), u8(y)]);
  return out;
}

// Mirrors MapPlotLine's 8-bit Bresenham implementation, including tie choices.
function plotLine(x0, y0, x1, y1) {
  x0 = u8(x0);
  y0 = u8(y0);
  x1 = u8(x1);
  y1 = u8(y1);
  if (x0 === x1 && y0 === y1) return [[x0, y0]];
  if (x0 === x1) return plotVLine(x0, y0, y1);
  if (y0 === y1) return plotHLine(x0, x1, y0);
  const dx = u8(x1 - x0);
  const dy = u8(y1 - y0);
  const absdx = dx & 0x80 ? u8(u8(~dx) + 1) : dx;
  const absdy = dy & 0x80 ? u8(u8(~dy) + 1) : dy;
  const out = [];
  if (absdx >= absdy) {
    const ba = u8(absdy << 1);
    const bc = u8(u8(ba - absdx) - absdx);
    let error = u8(u8(0xff ^ absdx) + 1);
    let x;
    let endX;
    let y;
    let step;
    if (!(dx & 0x80)) {
      x = x0;
      endX = x1;
      y = y0;
      step = dy & 0x80 ? -1 : 1;
    } else {
      x = x1;
      endX = x0;
      y = y1;
      step = (dy ^ 0x80) & 0x80 ? -1 : 1;
    }
    for (; x !== endX; x = u8(x + 1)) {
      if (!(error & 0x80)) {
        y = u8(y + step);
        error = u8(error + bc);
      } else {
        error = u8(error + ba);
      }
      out.push([u8(x), u8(y)]);
    }
    if (!(error & 0x80)) y = u8(y + step);
    out.push([u8(endX), u8(y)]);
  } else {
    const ba = u8(absdx << 1);
    const bc = u8(u8(ba - absdy) - absdy);
    let error = u8(u8(0xff ^ absdy) + 1);
    let y;
    let endY;
    let x;
    let step;
    if (!(dy & 0x80)) {
      y = y0;
      endY = y1;
      x = x0;
      step = dx & 0x80 ? -1 : 1;
    } else {
      y = y1;
      endY = y0;
      x = x1;
      step = (dx ^ 0x80) & 0x80 ? -1 : 1;
    }
    for (; y !== endY; y = u8(y + 1)) {
      if (!(error & 0x80)) {
        x = u8(x + step);
        error = u8(error + bc);
      } else {
        error = u8(error + ba);
      }
      out.push([u8(x), u8(y)]);
    }
    if (!(error & 0x80)) x = u8(x + step);
    out.push([u8(x), u8(endY)]);
  }
  return out;
}

function plotRectOutline(x0, y0, x1, y1) {
  x0 = u8(x0);
  y0 = u8(y0);
  x1 = u8(x1);
  y1 = u8(y1);
  if (x0 === x1) return plotVLine(x0, y0, y1);
  if (y0 === y1) return plotHLine(x0, x1, y0);
  // Mirrors MapOpRect's outline pass: x1 down to x0 plotting top then bottom,
  // then y1 down to y0 plotting left then right (corner tiles repeat).
  const out = [];
  for (let x = x1; ; x = u8(x - 1)) {
    out.push([x, y0], [x, y1]);
    if (x === x0) break;
  }
  for (let y = y1; ; y = u8(y - 1)) {
    out.push([x0, y], [x1, y]);
    if (y === y0) break;
  }
  return out;
}

function plotRectFill(x0, y0, x1, y1) {
  if (x0 === x1) return plotVLine(x0, y0, y1);
  if (y0 === y1) return plotHLine(x0, x1, y0);
  const out = [];
  const xa = Math.min(x0, x1);
  const xb = Math.max(x0, x1);
  const ya = Math.min(y0, y1);
  const yb = Math.max(y0, y1);
  for (let y = ya; y <= yb; y += 1) {
    for (let x = xa; x <= xb; x += 1) out.push([u8(x), u8(y)]);
  }
  return out;
}

function plotCircle(cx, cy, radius) {
  const out = [];
  let x = 0;
  let y = u8(radius);
  let error = u8(3 - (y << 1));
  while (x <= y) {
    for (const [dx, dy] of [
      [x, y],
      [-x, y],
      [x, -y],
      [-x, -y],
      [y, x],
      [-y, x],
      [y, -x],
      [-y, -x]
    ]) {
      out.push([u8(cx + dx), u8(cy + dy)]);
    }
    if (!(error & 0x80)) {
      error = u8(error + (((x - y) << 2) + 10));
      y = u8(y - 1);
    } else {
      error = u8(error + ((x << 2) + 6));
    }
    x += 1;
  }
  return out;
}

function patternBitClear(x, y, pattern) {
  return (
    (PATTERN_COLUMN_BITS[x & 3] & PATTERN_ROW_NIBBLES[y & 3] & pattern) === 0
  );
}

function skipNextCommandLength(cmd) {
  const high = cmd >> 4;
  const bit3 = (cmd & 0x08) !== 0;
  const bit2 = (cmd & 0x04) !== 0;
  if (high === 0) {
    if (cmd === 0x03) return 2;
    if (cmd === 0x04 || cmd === 0x05) return 1;
    if (cmd === 0x06) return 2;
    if (cmd === 0x07) return 0;
    if (cmd === 0x08) return 1;
    return 0;
  }
  if (high === 1 || high === 6 || high === 0x0c || high === 0x0d || high === 0x0e || high === 0x0f) {
    let length = 0;
    if (bit3) length += 2;
    if (bit2) length += 1;
    return length;
  }
  if (high === 2 || high === 3 || high === 4 || high === 7) {
    let length = 2;
    if (bit3) length += 2;
    if (bit2) length += 1;
    return length;
  }
  if (high === 5) {
    let length = 1;
    if (bit3) length += 2;
    if (bit2) length += 1;
    return length;
  }
  if (high >= 8 && high <= 11) {
    let length = 2;
    if (bit3) length += 4;
    if (bit2) length += 1;
    return length;
  }
  return 0;
}

export function decodeMapStream(bytes, name, options = {}) {
  const { skipConditionals = new Set(), onConditional = null, onWarning = null } = options;
  let pc = 0;
  let x = 0;
  let y = 0;
  let tile94 = 0;
  let tile95 = 0;
  let pattern = 0x5a5a;
  const commands = [];
  const slots = [];
  const conditionals = [];
  const warnings = [];
  const read8 = () => {
    if (pc >= bytes.length) {
      throw new Error(`Stream ${name} read past end at byte ${pc}.`);
    }
    return bytes[pc++];
  };
  while (pc < bytes.length) {
    const start = pc;
    const cmd = bytes[pc++];
    if (cmd === 0) break;
    const high = cmd >> 4;
    const mode = cmd & 3;
    const cmdInfo = { pc: start, cmd, high, mode };
    const positions = [];
    const pushPosition = (px, py) => positions.push([px, py]);
    switch (high) {
      case 0: {
        if (cmd === 0x01) {
          const b0 = read8();
          const b1 = read8();
          const conditional = {
            stream: name,
            pc: start,
            b0,
            b1,
            flagIndex: b0 >> 1,
            lowNibble: b0 & 1,
            lowBound: b1 & 0x0f,
            highBound: b1 >> 4
          };
          conditionals.push(conditional);
          if (onConditional) onConditional(conditional);
          if (skipConditionals.has(`${name}:${start}`)) {
            const nextCmd = bytes[pc];
            if (nextCmd === undefined) {
              throw new Error(`Stream ${name} conditional skip runs past end at byte ${pc}.`);
            }
            pc += 1;
            if (nextCmd !== 0) pc += skipNextCommandLength(nextCmd);
            cmdInfo.skippedNext = true;
          }
          break;
        }
        if (cmd === 0x04) {
          tile94 = read8();
          break;
        }
        if (cmd === 0x05) {
          tile95 = read8();
          break;
        }
        if (cmd === 0x06) {
          const b0 = read8();
          const b1 = read8();
          pattern = (b0 << 8) | b1;
          break;
        }
        if (cmd === 0x07) break;
        if (cmd === 0x08) {
          tile94 = read8();
          break;
        }
        if (cmd !== 0x00) {
          const warning = { pc: start, cmd, message: 'unhandled control command' };
          warnings.push(warning);
          if (onWarning) onWarning(warning);
        }
        break;
      }
      case 1: {
        if (cmd & 0x08) {
          x = read8();
          y = read8();
        }
        if (cmd & 0x04) tile94 = read8();
        pushPosition(x, y);
        x = u8(x + 2);
        break;
      }
      case 2: {
        if (cmd & 0x08) {
          x = read8();
          y = read8();
        }
        const endX = read8();
        const endY = read8();
        if (cmd & 0x04) tile94 = read8();
        for (const [px, py] of plotLine(x, y, endX, endY)) pushPosition(px, py);
        break;
      }
      case 3: {
        if (cmd & 0x08) {
          x = read8();
          y = read8();
        }
        const endX = read8();
        const endY = read8();
        if (cmd & 0x04) tile94 = read8();
        for (const [px, py] of plotRectOutline(x, y, endX, endY)) pushPosition(px, py);
        break;
      }
      case 4: {
        if (cmd & 0x08) {
          x = read8();
          y = read8();
        }
        const endX = read8();
        const endY = read8();
        if (cmd & 0x04) tile94 = read8();
        for (const [px, py] of plotRectFill(x, y, endX, endY)) pushPosition(px, py);
        break;
      }
      case 5: {
        if (cmd & 0x08) {
          x = read8();
          y = read8();
        }
        const radius = read8();
        if (cmd & 0x04) tile94 = read8();
        for (const [px, py] of plotCircle(x, y, radius)) pushPosition(px, py);
        y = u8(y - 1);
        break;
      }
      case 6: {
        if (cmd & 0x08) {
          x = read8();
          y = read8();
        }
        if (cmd & 0x04) tile94 = read8();
        const warning = { pc: start, cmd, message: 'flood fill positions are not emulated' };
        warnings.push(warning);
        if (onWarning) onWarning(warning);
        break;
      }
      case 7: {
        if (cmd & 0x08) {
          x = read8();
          y = read8();
        }
        const endX = read8();
        const endY = read8();
        if (cmd & 0x04) tile94 = read8();
        for (const [px, py] of plotLine(x, y, endX, endY)) pushPosition(px, py);
        x = endX;
        y = endY;
        break;
      }
      case 8:
      case 9:
      case 10:
      case 11: {
        if (cmd & 0x08) {
          const sourceX = read8();
          const sourceY = read8();
          read8();
          read8();
          x = sourceX;
          y = sourceY;
        }
        read8();
        read8();
        if (cmd & 0x04) tile95 = read8();
        const warning = { pc: start, cmd, message: 'copy-rect positions are not emulated' };
        warnings.push(warning);
        if (onWarning) onWarning(warning);
        break;
      }
      case 12: {
        if (cmd & 0x08) {
          x = read8();
          y = read8();
        }
        if (cmd & 0x04) tile94 = read8();
        pushPosition(x, y);
        pushPosition(u8(x + 1), y);
        x = u8(x + 2);
        break;
      }
      case 13: {
        if (cmd & 0x08) {
          x = read8();
          y = read8();
        }
        if (cmd & 0x04) tile94 = read8();
        pushPosition(x, y);
        pushPosition(x, u8(y + 1));
        x = u8(x + 2);
        break;
      }
      case 14: {
        if (cmd & 0x08) {
          x = read8();
          y = read8();
        }
        if (cmd & 0x04) tile94 = read8();
        pushPosition(x, y);
        pushPosition(u8(x + 1), y);
        pushPosition(x, u8(y + 1));
        pushPosition(u8(x + 1), u8(y + 1));
        x = u8(x + 2);
        break;
      }
      case 15: {
        if (cmd & 0x08) {
          x = read8();
          y = read8();
        }
        if (cmd & 0x04) tile94 = read8();
        x = u8(x + 4);
        const warning = { pc: start, cmd, message: '4x4 block positions are not emulated' };
        warnings.push(warning);
        if (onWarning) onWarning(warning);
        break;
      }
      default:
        throw new Error(`Unhandled map stream opcode high nibble ${high} at ${name}:${start}.`);
    }
    commands.push(cmdInfo);
    const isRecordSlot = (cmd & 1) !== 0 && high !== 0;
    if (isRecordSlot) {
      const recorded = [];
      for (const [px, py] of positions) {
        if (!inBounds(px, py)) continue;
        if (mode === 3 && !patternBitClear(px, py, pattern)) continue;
        recorded.push([px, py]);
      }
      slots.push({ pc: start, cmd, high, mode, positions: recorded });
    }
  }
  return {
    name,
    commands,
    slots,
    conditionals,
    warnings,
    terminated: pc > 0 && bytes[pc - 1] === 0,
    end: pc
  };
}

// --- Record assembly -------------------------------------------------------------

function decodeRecords({ rom, extractedRoot = EXTRACTED_ROOT }) {
  const records = parseMapRecordAsm(extractedRoot);
  const pointerTable = parseRecordPointerTable(extractedRoot);
  const conditionalSensitive = new Map();
  const warnings = [];
  const streamCache = new Map();

  const getStream = (name) => {
    if (streamCache.has(name)) return streamCache.get(name);
    const loaded = loadRomStream(rom, name);
    const pass = decodeMapStream(loaded.bytes, name, {});
    const conditionals = pass.conditionals;
    const failSlots = conditionals.length > 0
      ? decodeMapStream(loaded.bytes, name, {
          skipConditionals: new Set(conditionals.map((c) => `${name}:${c.pc}`))
        }).slots
      : pass.slots;
    const entry = { ...loaded, pass, conditionals, failSlots };
    streamCache.set(name, entry);
    return entry;
  };

  for (const record of records.values()) {
    const address = Number.parseInt(record.symbol.slice('map_record_'.length), 16);
    const recordFileOffset = BANK18_FILE_BASE + (address & 0x7fff);
    const layout = parseRecordLayout(rom, recordFileOffset);
    const argsStartFileOffset = layout.argsStart;
    const argsBytes = record.argsBytes ?? null;
    if (argsBytes) {
      const raw = [...rom.subarray(argsStartFileOffset, argsStartFileOffset + argsBytes.length)];
      if (raw.length !== argsBytes.length || raw.some((b, i) => b !== argsBytes[i])) {
        throw new Error(
          `Args bytes in ${record.file} (${record.symbol}) do not match the ROM at 0x${argsStartFileOffset.toString(16)}.`
        );
      }
    }
    record.address = address;
    record.recordFileOffset = recordFileOffset;
    record.flags = layout.flags;
    record.argsStartFileOffset = argsStartFileOffset;
    record.argsByteLength = argsBytes?.length ?? 0;
    record.argsOddByte = argsBytes ? argsBytes.length % 2 === 1 : false;

    const argsWords = [];
    if (argsBytes) {
      for (let i = 0; i + 1 < argsBytes.length; i += 2) {
        argsWords.push(argsBytes[i] | (argsBytes[i + 1] << 8));
      }
    }

    const runtimeStreams = [record.streamB, record.streamA].filter(Boolean);
    const decodedStreams = runtimeStreams.map((name) => {
      const stream = getStream(name);
      return { ...stream.pass, layer: name === record.streamB ? 'B' : 'A', bank: stream.bank, address: stream.address };
    });

    const slots = [];
    const streamWarnings = [];
    for (const stream of decodedStreams) {
      for (const warning of stream.warnings) {
        const entry = { scene: record.scene, symbol: record.symbol, stream: stream.name, ...warning };
        streamWarnings.push(entry);
        warnings.push(entry);
      }
      for (const slot of stream.slots) {
        slots.push({ ...slot, stream: stream.name, layer: stream.layer });
      }
    }

    for (let index = 0; index < slots.length; index += 1) {
      const slot = slots[index];
      slot.index = index;
      slot.argsByteOffset = index * 2;
      slot.word = index < argsWords.length
        ? argsWords[index]
        : readU16(rom, argsStartFileOffset + index * 2, `${record.symbol} spill word ${index}`);
      slot.wordStatus = index < argsWords.length ? 'args' : 'spill';
    }

    // Effective tile list: first recorded entry for a coordinate wins (MapRecordedTileFind).
    const effective = [];
    const effectiveByKey = new Map();
    let duplicateRecordings = 0;
    for (const slot of slots) {
      for (const [px, py] of slot.positions) {
        const key = `${px},${py}`;
        if (effectiveByKey.has(key)) {
          duplicateRecordings += 1;
          continue;
        }
        const trigger = {
          x: px,
          y: py,
          word: slot.word,
          slotIndex: slot.index,
          wordStatus: slot.wordStatus,
          stream: slot.stream,
          pc: slot.pc
        };
        effectiveByKey.set(key, trigger);
        effective.push(trigger);
      }
    }

    // Conditional sensitivity: compare this record's slot sequence with the all-skip branch.
    const sensitive = [];
    if (decodedStreams.some((s) => s.conditionals.length > 0)) {
      const failingSlots = [];
      for (const stream of runtimeStreams) {
        const cached = getStream(stream);
        if (!cached.failSlots) continue;
        for (const slot of cached.failSlots) {
          failingSlots.push({ ...slot, stream, layer: stream === record.streamB ? 'B' : 'A' });
        }
      }
      const passSig = JSON.stringify(slots.map((s) => [s.stream, s.pc, s.positions]));
      const failSig = JSON.stringify(
        failingSlots.map((s) => [s.stream, s.pc, s.positions])
      );
      if (passSig !== failSig) {
        const passKeys = new Set(slots.map((s) => `${s.stream}:${s.pc}`));
        const failKeys = new Set(failingSlots.map((s) => `${s.stream}:${s.pc}`));
        for (const slot of slots) {
          if (!failKeys.has(`${slot.stream}:${slot.pc}`)) sensitive.push(slot);
        }
        for (const slot of failingSlots) {
          if (!passKeys.has(`${slot.stream}:${slot.pc}`)) {
            sensitive.push({ ...slot, onlyWhenSkipped: true });
          }
        }
      }
    }
    for (const slot of slots) {
      slot.conditionalSensitive = sensitive.some(
        (s) => !s.onlyWhenSkipped && s.stream === slot.stream && s.pc === slot.pc
      );
    }

    record.argsWords = argsWords;
    record.argsPairs = argsWords.length;
    record.streams = decodedStreams;
    record.slots = slots;
    record.unusedArgsWords = argsWords.slice(slots.length);
    record.spillSlots = slots.filter((slot) => slot.wordStatus === 'spill');
    record.effectiveTriggers = effective;
    record.duplicateRecordings = duplicateRecordings;
    record.conditionalSensitive = sensitive;
    record.warnings = streamWarnings;
    record.recordIndices = pointerTable
      .filter((pointer) => pointer && pointer.symbol === record.symbol)
      .map((pointer) => pointer.index);
    if (record.recordIndices.length === 0) {
      throw new Error(`Record ${record.symbol} is not referenced by the map record pointer table.`);
    }
    conditionalSensitive.set(record.scene, sensitive);
  }

  const recordList = [...records.values()].sort((a, b) => a.scene.localeCompare(b.scene));
  for (const record of recordList) {
    if (record.argsBytes === undefined && record.slots.length > 0) {
      throw new Error(`Record ${record.scene} has recording slots but no _args list.`);
    }
  }
  return { records: recordList, pointerTable, conditionalSensitive, warnings };
}

function warpEntryDescription(entry) {
  if (!entry) return 'not a field-map word';
  if (entry.kind === 'unused') return '*Unused*';
  if (entry.kind === 'special') return entry.subMap || '*Sentinel*';
  if (entry.kind === 'stale') return '*Stale record*';
  const area = entry.areaMap || '?';
  const subMap = entry.subMap || entry.gaiaScene || '';
  const destination = entry.warpDestination || `X: ${entry.x} / Y: ${entry.y}`;
  return subMap ? `${area} / ${subMap} (${destination})` : `${area} (${destination})`;
}

function buildSharedGroups(records, warpByWord) {
  const groups = new Map();
  for (const record of records) {
    const key = `${record.streamA ?? '-'} | ${record.streamB ?? '-'}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        streamA: record.streamA,
        streamB: record.streamB,
        records: []
      });
    }
    groups.get(key).records.push(record);
  }
  const shared = [...groups.values()].filter((group) => group.records.length > 1);
  for (const group of shared) {
    const templateRecord = group.records.find((record) => record.slots.length > 0) ?? group.records[0];
    group.template = templateRecord;
    group.hasSlots = group.records.some((record) => record.slots.length > 0);
  }
  return shared;
}

function formatTileList(positions) {
  if (!positions || positions.length === 0) return '-';
  return positions.map(([x, y]) => `(${x},${y})`).join(', ');
}

function escapeCell(value) {
  return String(value).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function renderTable(headers, rows) {
  const lines = [];
  lines.push(`| ${headers.join(' | ')} |`);
  lines.push(`|${headers.map(() => '---').join('|')}|`);
  for (const row of rows) {
    lines.push(`| ${row.map((cell) => escapeCell(cell)).join(' | ')} |`);
  }
  return lines;
}

export function buildMapArgsTiles({ rom, entries, extractedRoot = EXTRACTED_ROOT }) {
  const decoded = decodeRecords({ rom, extractedRoot });
  const warpByWord = new Map(entries.map((entry) => [entry.word, entry]));
  const records = decoded.records;
  const sharedGroups = buildSharedGroups(records, warpByWord);

  const slots = records.flatMap((record) => record.slots);
  const slotCount = slots.length;
  const argsPairCount = records.reduce((sum, record) => sum + record.argsPairs, 0);
  const unusedArgCount = records.reduce((sum, record) => sum + record.unusedArgsWords.length, 0);
  const spillSlots = records.flatMap((record) =>
    record.spillSlots.map((slot) => ({ scene: record.scene, symbol: record.symbol, slot }))
  );
  const oddArgsRecords = records.filter((record) => record.argsOddByte);
  const noArgsRecords = records.filter((record) => record.argsBytes === undefined);
  const recordsWithSlots = records.filter((record) => record.slots.length > 0);
  const recordsWithoutSlots = records.filter((record) => record.slots.length === 0);
  const mismatchRecords = records.filter(
    (record) => record.argsPairs !== record.slots.length || record.argsBytes === undefined
  );
  const sensitiveRecords = records.filter((record) => record.conditionalSensitive.length > 0);
  const conditionalCount = records.reduce(
    (sum, record) => sum + record.streams.reduce((n, stream) => n + stream.conditionals.length, 0),
    0
  );
  const effectiveTriggers = records.reduce((sum, record) => sum + record.effectiveTriggers.length, 0);
  const duplicateRecordings = records.reduce((sum, record) => sum + record.duplicateRecordings, 0);
  const zeroTileSlots = slots.filter((slot) => slot.positions.length === 0).length;
  const spillByWarp = spillSlots.filter(({ slot }) => {
    const entry = warpByWord.get(slot.word);
    return entry && entry.kind === 'normal';
  });

  const counts = {
    records: records.length,
    recordsWithSlots: recordsWithSlots.length,
    recordsWithoutSlots: recordsWithoutSlots.length,
    argsLists: records.filter((record) => record.argsBytes !== undefined).length,
    argsPairs: argsPairCount,
    unusedArgsPairs: unusedArgCount,
    slots: slotCount,
    argsBackedSlots: slotCount - spillSlots.length,
    spillSlots: spillSlots.length,
    effectiveTriggers,
    duplicateRecordings,
    zeroTileSlots,
    conditionalCommands: conditionalCount,
    conditionalSensitiveRecords: sensitiveRecords.length,
    oddArgsRecords: oddArgsRecords.length,
    noArgsRecords: noArgsRecords.length,
    sharedStreamGroups: sharedGroups.length,
    sharedStreamGroupsWithSlots: sharedGroups.filter((group) => group.hasSlots).length,
    totalCommands: records.reduce(
      (sum, record) => sum + record.streams.reduce((n, stream) => n + stream.commands.length, 0),
      0
    )
  };

  // --- Render Markdown ------------------------------------------------------------
  const lines = [];
  lines.push('# Map `_args` Stream-to-Tile Step Triggers');
  lines.push('');
  lines.push(
    'Generated by `node tools/build-map-args-tiles.mjs --write` from the JP ROM streams, the map records in ' +
      '`system/field/map_record_index.asm`, the extracted GaiaLabs `*_map.asm` `_args` lists, and the ' +
      '`map_entrances` warp table rendered by `tools/build-warp-tables.mjs`.'
  );
  lines.push('');

  lines.push('## Summary');
  lines.push('');
  lines.push(
    `- **${numberText(counts.records)}** map records decoded: **${numberText(counts.recordsWithSlots)}** have recorded step-trigger slots, ` +
      `**${numberText(counts.recordsWithoutSlots)}** have none.`
  );
  lines.push(
    `- Args coverage: **${numberText(counts.argsLists)}** records have an \`_args\` list (**${numberText(counts.argsPairs)}** word pairs); ` +
      `**${numberText(counts.slots)}** recording slots total = **${numberText(counts.argsBackedSlots)}** args-backed slots + ` +
      `**${numberText(counts.spillSlots)}** spill slots. **${numberText(counts.unusedArgsPairs)}** args pairs are unused by recording commands.`
  );
  lines.push(
    `- Effective trigger tiles after first-match deduplication: **${numberText(counts.effectiveTriggers)}**; ` +
      `**${numberText(counts.duplicateRecordings)}** later duplicate tile recordings are ignored; ` +
      `**${numberText(counts.zeroTileSlots)}** recording slots produce no in-bounds tile.`
  );
  lines.push(
    `- Stream commands decoded: **${numberText(counts.totalCommands)}** across **${numberText(counts.records)}** records. ` +
      `**${numberText(counts.conditionalCommands)}** control \`$01\` conditionals occur; **${numberText(counts.conditionalSensitiveRecords)}** records ` +
      'have a trigger slot that changes if the conditional skip branch is taken (flagged below).'
  );
  lines.push(
    `- **${numberText(counts.sharedStreamGroups)}** stream-header pairs are shared by two or more records; ` +
      `**${numberText(counts.sharedStreamGroupsWithSlots)}** of those groups have recorded trigger tiles.`
  );
  lines.push(
    `- Odd \`_args\` byte lists: **${numberText(counts.oddArgsRecords)}** (their trailing unpaired byte is ignored); ` +
      `records with no \`_args\` list: **${numberText(counts.noArgsRecords)}** (${noArgsRecords.map((r) => `\`${r.scene}\``).join(', ')}).`
  );
  lines.push('');

  lines.push('## How the decoder works');
  lines.push('');
  lines.push(
    '- A record header names stream A (`$15E4`) and stream B (`$15E6`). `MapBuild` draws stream B first (layer `$7E:6000`), then stream A (layer `$7E:2000`), resetting the start point, tiles and pattern between layers but **not** the `$EA` argument offset.'
  );
  lines.push(
    '- `MapBuildRun` stops on a `$00` command byte. The command high nibble selects `map_build_ops`; bit 3 reads a new start `(x,y)` and bit 2 reads a tile (or `$95` for copy-rect). After a command with bit 0 set and a nonzero high nibble it adds 2 to `$EA`.'
  );
  lines.push(
    '- Mode 1 (`MapPlotRecord`) records every plotted tile with `x,y < 128`; mode 3 (`MapPlotPatternRecord`) records only tiles where the current pattern (`$96`, initial `$5A5A`) has a clear mask bit. Each recorded list entry stores `(x, y, word)` where `word` is the little-endian value at `$18:8000 + $EA`, i.e. the record `_args` word at that byte offset.'
  );
  lines.push(
    '- `MapRecordedTileFind` scans the recorded list in order and returns the first matching coordinate, so this report keeps the first recorded word per tile and counts later duplicates as ignored.'
  );
  lines.push(
    '- Control `$01` tests a flag nibble from `$7E:109D + (b0 >> 1)` against the low/high nibbles of `b1`; on failure the next command and its operands are skipped and that command does not advance `$EA`. The report uses the condition-pass branch by default and flags the slots that differ in the skip branch.'
  );
  lines.push(
    '- `_args` words are consumed only by recording slots (`MapBuildRun` advances `$EA` after a record-mode command). The 9 zero-slot records never read their lists through MapBuild; any `_args` pairs they carry are not step-trigger words.'
  );
  lines.push(
    '- Plot-only commands with unemulated geometry (flood fill, copy-rect and 4x4 blocks) occur only with bit 0 clear, so none is a recording slot; every recorded trigger tile comes from decoded point, line, rect-outline or block geometry.'
  );
  lines.push(
    '- Horizontal and vertical line recordings list the higher coordinate first, matching `MapPlotHLine`/`MapPlotVLine`; rectangle outlines follow `MapOpRect` (`x1` down to `x0` plotting top then bottom, then `y1` down to `y0` plotting left then right).'
  );
  lines.push(
    '- Live-checked in debug-en on 2026-12-31 (ROM SHA-256 `8babe32c15df63556a13c29cf908b9d5e6d0be6a514c9cfc7ab4c3987dd4007a`, savestate `work/artifacts/rs1-en-field-20261212.mss`): all six shared B1F6/B34F records build a 32-byte recorded list at `$7E:153A` (count at `$7E:188B`, because `FieldCmd_Map` sets direct page `$1800`) that exactly matches their eight decoded tiles and words; stepping down from the reachable Melvir and Loban entries fired `$0772`, `$0773`, `$0771`, `$083C`, `$0819`, `$076F`, `$0770`, `$0775`, `$0514` and `$0532` at their warp-table destinations, while the shared `$08FE`/`$08FF` rooms restored `$7E:111D-$1120` (`$08FE` with +1 Y). Evidence: `work/artifacts/scratch/shared-interior-triggers-live.json`.'
  );
  lines.push(
    '- Also live-checked in debug-en on 2026-12-31: the three shared BAA7/BB8B Palace records (`melvir_07`, `melvir_08`, `melvir_09`) each build a 32-byte `$7E:153A` list matching the eight decoded tiles and words, including the right-to-left `$0519` line `(62,106)`, `(61,106)`, `(60,106)`; stepping through the reciprocal Palace entries fired `$051A`, `$051C`, `$084F`, `$051B`, `$051D` and all three `$0519` line tiles at their warp-table destinations. Evidence: `work/artifacts/scratch/palace-interior-triggers-live.json`. Spill-slot words are raw ROM words read after the `_args` list and are reported as `spill`, not as valid field-map words.'
  );
  lines.push(
    '- Also live-checked in debug-en on 2026-12-31: the three rectangle-outline records (`giants_village_01` `$06B7`, `jewel_beast_02` `$0747`, `tarmitta_01` `$067B`) build `$7E:153A` lists matching the corrected `MapOpRect` order; stepping onto an outline tile fires its decoded warp destination, and `tarmitta_01` was in its conditional slot-7-skipped branch (72-byte list, no `$0C62` entry). Evidence: `work/artifacts/scratch/rect-outline-triggers-live.json`.'
  );
  lines.push(
    '- Also live-checked in debug-en on 2026-12-31: the conditional-sensitive `frozen_lake_01` slot 1 was probed in both branches by setting the tested low nibble of `$7E:10D7`: pass (nibble `$7`, `7 <= nibble <= $F`) builds an 8-byte `$7E:153A` list `[(57,21) $07BD, (53,53) $0C72]`, while skip (nibble `$0`, `0-6`) builds the 4-byte list `[(57,21) $07BD]`; stepping onto `(53,53)` in the pass branch fires `$0C72`, fades through `$0FF1` and loads `$07BE` (`frozen_lake_02`, 63,60, area `$3F`), while in the skip branch the same step stays on `$07C2` at (53,53) with no event. Slot 0 fires `$07BD` -> `valhalland_01` (65,110, area `$24`) in both branches. Evidence: `work/artifacts/scratch/frozen-lake-conditional-live.json`.'
  );
  lines.push(
    '- Also live-checked in debug-en on 2027-01-01: Estamir Sewer / South Estamir trigger wiring matches the decoded slots. In `estamir_sewer_01`, stepping up from `(40,35)` onto decoded slot 0 tile `(40,34)` fires `$0672` -> `estamir_sewer_03` (69,95, area `$3C`) remembering `prevWord=$066C`, `prevXY=(40,34)`; from `(69,95)` the decoded `$08FF` exit tile `(69,99)` restores `$066C` at `(40,34)`. Its slot 7 tile `(76,86)` fires `$066B` -> `south_estamir_03` (81,25, area `$19`), whose decoded `$066C` tile `(81,25)` returns to `estamir_sewer_01` (76,87); `south_estamir_01` decoded tile `(49,38)` fires `$0669` -> `south_estamir_03` (82,11), whose decoded `$066A` tile `(82,14)` fires `$066A` -> `south_estamir_01` (49,39). `estamir_sewer_03` builds the 15-tile all-`$08FF` return list and its only active object (count `$7E:187C`) is slot 6 at `(69,85)`, gfx `$27`, event `$00FF`; pressing A sets `$15F0=$00FF` with no dialogue or window, while the shared-template `0667` object at `(93,85)` uses event `$0C43` and opens the Wind magic shop. Scene-only `0660`/`0662`/`0668` share the `south_estamir_03` five-entry list, and `0668` entry `(11,92)` is blocked below by its slot 7 object at `(11,93)` (event `$00FF`). Evidence: `work/artifacts/scratch/estamir-0672-south-live.json` (29/29 checks).'
  );
  lines.push('');

  // Shared templates
  lines.push('## Shared interior stream templates');
  lines.push('');
  lines.push(
    'Each shared stream pair fixes the same trigger coordinates for every record that uses it; the record `_args` list only supplies the word stored at each coordinate. Cells show `slot:word` in runtime slot order (slot 0 first). See the per-record sections below for the tile coords and warp destinations.'
  );
  lines.push('');
  for (const group of sharedGroups) {
    if (!group.hasSlots) continue;
    const template = group.template;
    lines.push(
      `### \`${group.streamA ?? '-'}\` + \`${group.streamB ?? '-'}\` (${group.records.length} records)`
    );
    lines.push('');
    const coordRows = template.slots.map((slot) => [
      String(slot.index),
      `\`${hex2(slot.cmd)}\``,
      formatTileList(slot.positions)
    ]);
    lines.push(...renderTable(['Slot', 'Cmd', 'Tile(s)'], coordRows));
    lines.push('');
    const wordRows = group.records.map((record) => {
      const words = record.slots
        .map((slot) => `${slot.index}:${slot.wordStatus === 'spill' ? '*spill* ' : ''}${hex4(slot.word)}`)
        .join(' ');
      return [`\`${record.symbol}\``, record.scene, words || '-'];
    });
    lines.push(...renderTable(['Record', 'Scene', 'Slot words'], wordRows));
    lines.push('');
  }
  const sharedWithoutSlots = sharedGroups.filter((group) => !group.hasSlots);
  if (sharedWithoutSlots.length > 0) {
    lines.push(
      `Shared stream pairs with no recording slots: ${sharedWithoutSlots
        .map((group) => `\`${group.streamA ?? '-'}\` + \`${group.streamB ?? '-'}\` (${group.records.length})`)
        .join(', ')}.`
    );
    lines.push('');
  }

  // Args coverage differences
  lines.push('## Args-list coverage differences');
  lines.push('');
  lines.push(
    'Records whose `_args` pair count differs from the decoded recording-slot count (plus records with no `_args` list). Unused words are usually padding, non-trigger args, or shared-template leftovers.'
  );
  lines.push('');
  const coverageRows = mismatchRecords.map((record) => {
    const details = [];
    if (record.argsBytes === undefined) details.push('no `_args` list');
    if (record.argsOddByte) details.push('odd trailing byte ignored');
    if (record.spillSlots.length > 0) {
      details.push(
        ...record.spillSlots.map(
          (slot) => `slot ${slot.index} reads spill word \`${hex4(slot.word)}\``
        )
      );
    }
    if (record.unusedArgsWords.length > 0) {
      details.push(
        `unused args: ${record.unusedArgsWords.map((word) => `\`${hex4(word)}\``).join(', ')}`
      );
    }
    return [
      record.scene,
      `\`${record.symbol}\``,
      String(record.argsPairs),
      String(record.slots.length),
      details.join('; ') || '-'
    ];
  });
  lines.push(...renderTable(['Scene', 'Record', 'Args pairs', 'Slots', 'Detail'], coverageRows));
  lines.push('');
  if (spillSlots.length > 0) {
    lines.push(
      `Spill slots: ${spillSlots
        .map(
          ({ scene, symbol, slot }) =>
            `\`${scene}\` (\`${symbol}\`) slot ${slot.index} -> \`${hex4(slot.word)}\` at ${formatTileList(slot.positions)}`
        )
        .join('; ')}.`
    );
    lines.push('');
  }
  if (spillByWarp.length > 0) {
    lines.push(
      `Spill words that happen to fall in a warp-table row: ${spillByWarp
        .map(({ scene, slot }) => `\`${scene}\` \`${hex4(slot.word)}\``)
        .join(', ')}. These are still spill reads; do not treat them as intended trigger words.`
    );
    lines.push('');
  }

  // Per-record details
  lines.push('## Per-record recorded step triggers');
  lines.push('');
  lines.push(
    'Slot rows are in runtime stream order (stream B slots first, then stream A slots). `Args` is the byte offset from the start of `_args`; a `spill` offset is beyond the list. `Word` is the stored little-endian word; `Destination` resolves it through the warp table when it is in `$0500-$08FF`.'
  );
  lines.push('');
  for (const record of recordsWithSlots) {
    lines.push(`### ${record.scene} (\`${record.symbol}\`)`);
    lines.push('');
    const streamText = record.streams
      .map((stream) => `${stream.layer} \`${stream.name}\` (${stream.commands.length} commands, ${stream.slots.length} slots)`)
      .join(' -> ');
    lines.push(
      `Streams (runtime order): ${streamText || '-'}. Args pairs: ${record.argsPairs}; recording slots: ${record.slots.length}; effective tiles: ${record.effectiveTriggers.length}; duplicates ignored: ${record.duplicateRecordings}.`
    );
    if (record.argsBytes === undefined) {
      lines.push('No `_args` list is present in the extracted record asm.');
    }
    lines.push('');
    const rows = record.slots.map((slot) => {
      const notes = [];
      if (slot.wordStatus === 'spill') notes.push('spill word from bytes after `_args`');
      if (slot.conditionalSensitive) notes.push('conditional: skipped when unlock test fails');
      if (slot.positions.length === 0) notes.push('no in-bounds recorded tile');
      const duplicates = slot.positions.filter(([px, py]) => {
        const first = record.effectiveTriggers.find((t) => t.x === px && t.y === py);
        return first && first.slotIndex !== slot.index;
      }).length;
      if (duplicates > 0) notes.push(`${duplicates} duplicate tile(s) ignored after earlier slot`);
      return [
        String(slot.index),
        slot.layer,
        `\`${hex4(slot.pc)}\``,
        `\`${hex2(slot.cmd)}\``,
        slot.wordStatus === 'spill' ? `spill +\`${hex4(slot.argsByteOffset)}\`` : `+\`${hex4(slot.argsByteOffset)}\``,
        `\`${hex4(slot.word)}\``,
        formatTileList(slot.positions),
        slot.wordStatus === 'spill' ? 'spill read (not an intended args word)' : warpEntryDescription(warpByWord.get(slot.word)) +
          (notes.length ? ` [${notes.join('; ')}]` : '')
      ];
    });
    lines.push(...renderTable(['#', 'Layer', 'PC', 'Cmd', 'Args', 'Word', 'Tile(s)', 'Destination / note'], rows));
    lines.push('');
  }

  lines.push('## Records with no recorded slots');
  lines.push('');
  lines.push(
    'These records never advance `$EA`, so their `_args` pairs (when present) are not step-trigger words. ' +
      recordsWithoutSlots
      .map((record) => `\`${record.scene}\` (\`${record.symbol}\`, ${record.argsPairs} args pairs)`)
      .join(', ')
  );
  lines.push('');

  if (sensitiveRecords.length > 0) {
    lines.push('## Conditional-sensitive slots');
    lines.push('');
    for (const record of sensitiveRecords) {
      for (const slot of record.conditionalSensitive) {
        lines.push(
          `- \`${record.scene}\` (\`${record.symbol}\`) slot ${slot.index} at \`${slot.stream}\` pc \`${hex4(slot.pc)}\` ` +
            `(${formatTileList(slot.positions)} -> \`${hex4(slot.word)}\`): changes under the skip branch of control \`$01\`.`
        );
      }
    }
    lines.push('');
  }

  lines.push('## Method notes');
  lines.push('');
  lines.push(
    `- Stream bytes are read directly from the JP ROM (bank/file offset \`(bank & $7F) * $8000 + (address & $7FFF)\`); plotting ops implemented with exact operand lengths and the 8-bit Bresenham/rect/circle geometry used by \`map_build.asm\`. Recording slots by handler: point 807, line 234, rect outline 3, block 2x1 49, block 1x2 5, block 2x2 6; no recording slot uses fill, copy-rect or 4x4 blocks.`
  );
  lines.push(
    `- \`_args\` is verified against ROM bytes at the record layout end (${counts.argsLists} lists); ${counts.oddArgsRecords} odd-byte lists ignore their trailing byte.`
  );
  lines.push(
    `- Conditional test detail: \`b0 >> 1\` selects a byte at \`$7E:109D\` and \`b0 & 1\` selects its low nibble (else high nibble); \`b1\` low/high nibbles bound the accepted value. The report renders the pass branch; ${counts.conditionalSensitiveRecords} records are flagged when triggers change in the skip branch.`
  );
  lines.push(
    `- Spill slots are real \`$EA\` reads beyond \`_args\`: ${counts.spillSlots} slots in ${new Set(spillSlots.map((x) => x.scene)).size} records.`
  );
  lines.push('');

  return {
    markdown: `${lines.join('\n')}`,
    records,
    counts,
    sharedGroups: sharedGroups.map((group) => ({
      key: group.key,
      streamA: group.streamA,
      streamB: group.streamB,
      records: group.records.map((record) => record.scene),
      hasSlots: group.hasSlots
    })),
    plotOnlyWarnings: decoded.warnings.length,
    plotOnlyWarningRecordSlots: decoded.warnings.filter((warning) => (warning.cmd & 1) !== 0).length,
    conditionalSensitive: sensitiveRecords.map((record) => ({
      scene: record.scene,
      symbol: record.symbol,
      slots: record.conditionalSensitive.map((slot) => ({
        index: slot.index,
        stream: slot.stream,
        pc: slot.pc,
        positions: slot.positions,
        word: slot.word
      }))
    })),
    warnings: decoded.warnings
  };
}

export function loadMapArgsTilesInputs({ romPath } = {}) {
  const loaded = loadTarget('jp', romPath ? { rom: romPath } : {});
  const areaNames = loadAreaNames();
  const labels = loadWarpLabels();
  const gaiaGroups = loadGaiaGroups();
  const warp = buildWarpTables({ data: loaded.data, areaNames, labels, gaiaGroups });
  const built = buildMapArgsTiles({ rom: loaded.data, entries: warp.entries, extractedRoot: EXTRACTED_ROOT });
  return { ...built, romPath: loaded.path };
}

function main() {
  const args = process.argv.slice(2);
  const { flags } = parseArgs(args);
  const write = args.includes('--write');
  const check = args.includes('--check');
  const romFlag = typeof flags.rom === 'string' ? flags.rom : undefined;
  const built = loadMapArgsTilesInputs({ romPath: romFlag });

  if (write) {
    writeText(MAP_ARGS_TILES_PATH, built.markdown);
    console.log(
      `Wrote data/references/rs1-map-args-tiles.md (${built.counts.records} records, ` +
        `${built.counts.slots} recording slots, ${built.counts.effectiveTriggers} effective trigger tiles).`
    );
  }
  if (check) {
    if (!existsSync(MAP_ARGS_TILES_PATH)) {
      throw new Error('Missing data/references/rs1-map-args-tiles.md; run node tools/build-map-args-tiles.mjs --write');
    }
    const current = readFileSync(MAP_ARGS_TILES_PATH, 'utf8').replace(/\r\n/g, '\n');
    if (current !== built.markdown) {
      throw new Error('data/references/rs1-map-args-tiles.md is out of date; run node tools/build-map-args-tiles.mjs --write');
    }
    console.log('rs1-map-args-tiles.md matches generator output.');
  }
  if (!write && !check) {
    console.log(JSON.stringify({ rom: built.romPath, counts: built.counts }, null, 2));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

import { join } from 'node:path';
import { hex, parseNumber, PATHS, readJson, sha256, targetDir } from './io.mjs';

const TERMINATOR = 0xFF;

function byteHex(byte) {
  return byte.toString(16).toUpperCase().padStart(2, '0');
}

const LATIN_PUNCTUATION = new Map([
  [0xC8, '.'],
  [0xCC, "'"],
  [0xCF, '-']
]);

// The item-menu font page at VRAM 0x4000 has two digit rows; the name-table
// encoder uses 0xBE-0xC7 for 0-9. 0xD7, 0xD8 and 0xDC are 8x8 ligature tiles
// that expand to "le", "ll" and "in". The page is captured in
// work/artifacts/rs1-en-itemmenu-vram-20261211.bin from the EN Item screen.
const LATIN_LIGATURES = new Map([
  [0xD7, 'le'],
  [0xD8, 'll'],
  [0xDC, 'in']
]);

function decodeLatin(byte) {
  if (byte >= 0x8A && byte <= 0xA3) return String.fromCharCode(0x41 + byte - 0x8A);
  if (byte >= 0xA4 && byte <= 0xBD) return String.fromCharCode(0x61 + byte - 0xA4);
  if (byte >= 0xBE && byte <= 0xC7) return String.fromCharCode(0x30 + byte - 0xBE);
  if (LATIN_LIGATURES.has(byte)) return LATIN_LIGATURES.get(byte);
  if (byte === 0xD1) return ' ';
  if (LATIN_PUNCTUATION.has(byte)) return LATIN_PUNCTUATION.get(byte);
  return `{${byteHex(byte)}}`;
}

const DDST_LATIN = {
  id: 'ddst-latin',
  label: 'DDSTranslation Latin glyph page',
  terminator: TERMINATOR,
  eot: 0x00,
  readToken(raw, index) {
    const byte = raw[index];
    let kind = 'glyph';
    if (byte === 0xD1) kind = 'space';
    else if (LATIN_PUNCTUATION.has(byte)) kind = 'punctuation';
    else if (byte >= 0xBE && byte <= 0xC7) kind = 'digit';
    else if (LATIN_LIGATURES.has(byte)) kind = 'ligature';
    else if (byte < 0x8A || byte > 0xBD) kind = 'unresolved';
    return {
      token: { kind, bytes: [byte], text: decodeLatin(byte), resolved: kind !== 'unresolved' },
      next: index + 1
    };
  },
  encodeToken(token) {
    return token.bytes;
  }
};

const RS1_KANA_KANJI = {
  id: 'rs1-kana-kanji',
  label: 'RS1 kana plus 0x3F-prefixed kanji',
  terminator: TERMINATOR,
  eot: 0x00,
  readToken(raw, index, glyphs = null) {
    const byte = raw[index];
    if (byte === 0x3F) {
      if (index + 1 >= raw.length) {
        const error = new Error(`Truncated 0x3F kanji token at byte ${index}.`);
        error.code = 'TEXT_TRUNCATED_TOKEN';
        throw error;
      }
      const trail = raw[index + 1];
      const key = `0x${byteHex(trail)}`;
      const char = glyphs?.kanji?.[key] ?? null;
      return {
        token: {
          kind: 'kanji',
          bytes: [byte, trail],
          text: char ?? `{K${byteHex(trail)}}`,
          resolved: Boolean(char),
          glyphKey: key
        },
        next: index + 2
      };
    }
    // With a family glyph map the byte resolves to an exact kana, digit or kanji.
    // Without one the codec keeps a stable placeholder so a family can still
    // round-trip before its identity map is assigned.
    const key = `0x${byteHex(byte)}`;
    const digit = glyphs?.digits?.[key] ?? null;
    if (digit) {
      return {
        token: { kind: 'digit', bytes: [byte], text: digit, resolved: true, glyphKey: key },
        next: index + 1
      };
    }
    const char = glyphs?.kana?.[key] ?? null;
    const row = glyphs?.kanaEvidence?.[key]?.row ?? null;
    if (char) {
      return {
        token: {
          kind: row ?? 'kana',
          bytes: [byte],
          text: char,
          resolved: true,
          glyphKey: key
        },
        next: index + 1
      };
    }
    if (byte < 0x40) {
      return {
        token: { kind: 'kana-low', bytes: [byte], text: `{L${byteHex(byte)}}`, resolved: false, glyphKey: key },
        next: index + 1
      };
    }
    if (byte < 0x80) {
      return {
        token: { kind: 'kana-high', bytes: [byte], text: `{H${byteHex(byte)}}`, resolved: false, glyphKey: key },
        next: index + 1
      };
    }
    return {
      token: { kind: 'kana', bytes: [byte], text: `{G${byteHex(byte)}}`, resolved: false, glyphKey: key },
      next: index + 1
    };
  },
  encodeToken(token) {
    return token.bytes;
  }
};

// A town block stores font-page tile codes, not a kana byte table. $00ED5A
// draws a code below 0x40 as the dakuten sprite 0x1BF over base tile 0x180+code,
// 0x40-0x7F as the handakuten sprite 0x1BE over 0x180+(code-0x40), and 0x80+
// as tile 0x100+code. The glyph identities come from the family `fontPage`,
// a live VRAM capture, so an unknown tile keeps a stable placeholder.
function fontTileHex(tile) {
  return `0x${tile.toString(16).toUpperCase()}`;
}

const RS1_TOWN = {
  id: 'rs1-town',
  label: 'RS1 town overlay tile string',
  terminator: TERMINATOR,
  eot: 0x00,
  readToken(raw, index, glyphs = null) {
    const byte = raw[index];
    const page = glyphs?.tiles ?? null;
    const marks = [glyphs?.dakuten, glyphs?.handakuten];
    // Without a font page the codec keeps the original placeholders so a family
    // can be scanned before its VRAM capture is assigned.
    if (!page) {
      if (byte < 0x40) {
        return { token: { kind: 'dakuten', bytes: [byte], text: `{D${byteHex(byte)}}`, resolved: true }, next: index + 1 };
      }
      if (byte < 0x80) {
        return { token: { kind: 'handakuten', bytes: [byte], text: `{H${byteHex(byte)}}`, resolved: true }, next: index + 1 };
      }
      const key = fontTileHex(0x100 + byte);
      return { token: { kind: 'base-unresolved', bytes: [byte], text: `{T${byteHex(byte)}}`, resolved: false, fontTile: key }, next: index + 1 };
    }
    const read = (tile, mark) => {
      const base = page?.[fontTileHex(tile)] ?? null;
      if (!base) return null;
      if (!mark) return { char: base, mark: null };
      const table = mark === 'dakuten' ? marks[0] : marks[1];
      const voiced = table?.[base];
      if (voiced) return { char: voiced, mark };
      return { char: `${base}${mark === 'dakuten' ? '゛' : '゜'}`, mark };
    };
    if (byte < 0x40) {
      const tile = 0x180 + byte;
      const hit = read(tile, 'dakuten');
      return {
        token: {
          kind: hit ? 'dakuten' : 'dakuten-unresolved',
          bytes: [byte],
          text: hit ? hit.char : `{D${byteHex(byte)}}`,
          resolved: Boolean(hit),
          fontTile: fontTileHex(tile),
          mark: 'dakuten'
        },
        next: index + 1
      };
    }
    if (byte < 0x80) {
      const tile = 0x180 + (byte - 0x40);
      const hit = read(tile, 'handakuten');
      return {
        token: {
          kind: hit ? 'handakuten' : 'handakuten-unresolved',
          bytes: [byte],
          text: hit ? hit.char : `{H${byteHex(byte)}}`,
          resolved: Boolean(hit),
          fontTile: fontTileHex(tile),
          mark: 'handakuten'
        },
        next: index + 1
      };
    }
    const tile = 0x100 + byte;
    const hit = read(tile, null);
    return {
      token: {
        kind: hit ? 'base' : 'base-unresolved',
        bytes: [byte],
        text: hit ? hit.char : `{T${byteHex(byte)}}`,
        resolved: Boolean(hit),
        fontTile: fontTileHex(tile)
      },
      next: index + 1
    };
  },
  encodeToken(token) {
    return token.bytes;
  }
};

// The English patch rewrote the low-code path of $00ED5A. Codes below 0x40 no
// longer draw a dakuten over tile 0x180+code: the patch redirects the routine
// to $20:9100, which looks the code up in a 64-word table at $20:F000 (57 valid). Each
// word is a pair of 8x8 tiles: the high byte is the first label line and the
// low byte the second, so one code carries one letter on each of two lines.
// Codes 0x80+ still draw the single-line tile 0x100+code.
const RS1_TOWN_EN = {
  id: 'rs1-town-en',
  label: 'RS1 EN town overlay two-line tile string',
  terminator: TERMINATOR,
  eot: 0x00,
  readToken(raw, index, glyphs = null) {
    const byte = raw[index];
    if (byte < 0x40) {
      const key = `0x${byteHex(byte)}`;
      const pair = glyphs?.lowPairs?.[key] ?? null;
      return {
        token: {
          kind: pair ? 'pair' : 'pair-unresolved',
          bytes: [byte],
          text: pair?.bottom ?? `{L${byteHex(byte)}}`,
          top: pair?.top ?? null,
          bottom: pair?.bottom ?? null,
          resolved: Boolean(pair),
          lowCode: key
        },
        next: index + 1
      };
    }
    if (byte < 0x80) {
      return {
        token: { kind: 'mark-unresolved', bytes: [byte], text: `{H${byteHex(byte)}}`, resolved: false },
        next: index + 1
      };
    }
    const tile = 0x100 + byte;
    const key = fontTileHex(tile);
    const glyph = glyphs?.tiles?.[key] ?? null;
    return {
      token: {
        kind: glyph ? 'base' : 'base-unresolved',
        bytes: [byte],
        text: glyph ?? `{T${byteHex(byte)}}`,
        resolved: Boolean(glyph),
        fontTile: key
      },
      next: index + 1
    };
  },
  encodeToken(token) {
    return token.bytes;
  }
};

// Rebuild the two display lines of a town label. A low-code token contributes
// one letter to each line; a high-code token contributes only to the bottom
// line. Labels without low codes are a single line.
export function townLabelLines(tokens) {
  const top = tokens.map((token) => token.top ?? '').join('').trim();
  const bottom = tokens.map((token) => {
    if (token.kind === 'pair') return token.bottom ?? '';
    return token.text;
  }).join('').trim();
  if (!top) return { text: bottom, lines: bottom ? [bottom] : [] };
  return { text: [top, bottom].filter(Boolean).join(' '), lines: [top, bottom] };
}

const CODECS = new Map([
  [DDST_LATIN.id, DDST_LATIN],
  [RS1_KANA_KANJI.id, RS1_KANA_KANJI],
  [RS1_TOWN.id, RS1_TOWN],
  [RS1_TOWN_EN.id, RS1_TOWN_EN]
]);

export function getCodec(id) {
  return CODECS.get(id) ?? null;
}

export function listCodecs() {
  return [...CODECS.values()].map((codec) => ({
    id: codec.id,
    label: codec.label,
    terminator: `0x${codec.terminator.toString(16).toUpperCase().padStart(2, '0')}`,
    eot: `0x${codec.eot.toString(16).toUpperCase().padStart(2, '0')}`
  }));
}

export function loadTextMap(target) {
  return readJson(join(targetDir(target), 'text.json'));
}

export function scanSlot(codec, raw, glyphs = null) {
  const tokens = [];
  let index = 0;
  let stopByte = null;

  while (index < raw.length) {
    const byte = raw[index];
    if (byte === codec.terminator || byte === codec.eot) {
      stopByte = byte;
      break;
    }
    const { token, next } = codec.readToken(raw, index, glyphs);
    if (!Number.isInteger(next) || next <= index) {
      const error = new Error(`Codec ${codec.id} did not advance at byte ${index}.`);
      error.code = 'TEXT_CODEC_STALL';
      throw error;
    }
    tokens.push(token);
    index = next;
  }

  const full = index === raw.length;
  const paddingErrors = [];
  for (let cursor = index; cursor < raw.length; cursor += 1) {
    if (raw[cursor] !== TERMINATOR) paddingErrors.push(cursor);
  }

  return {
    tokens,
    stopByte,
    terminatorIndex: index,
    full,
    paddingErrors
  };
}

export function encodeSlot(codec, tokens, stride, glyphs = null) {
  const bytes = tokens.flatMap((token) => codec.encodeToken(token, glyphs));
  if (bytes.length > stride) {
    const error = new Error(`Encoded slot is ${bytes.length} bytes, longer than stride ${stride}.`);
    error.code = 'TEXT_SLOT_OVERFLOW';
    throw error;
  }
  const out = Buffer.alloc(stride, TERMINATOR);
  for (let i = 0; i < bytes.length; i += 1) out[i] = bytes[i];
  return out;
}

export function decodeHex(hexText, glyphs = null) {
  const clean = String(hexText ?? '').replace(/\s+/g, '');
  if (clean.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(clean)) return null;
  const raw = Buffer.from(clean, 'hex');
  let out = '';
  for (let index = 0; index < raw.length; index += 1) {
    const byte = raw[index];
    if (byte === TERMINATOR) break;
    if (byte === 0x3F) {
      if (index + 1 >= raw.length) return null;
      const char = glyphs?.kanji?.[`0x${byteHex(raw[index + 1])}`];
      if (!char) return null;
      out += char;
      index += 1;
      continue;
    }
    const char = glyphs?.digits?.[`0x${byteHex(byte)}`] ?? glyphs?.kana?.[`0x${byteHex(byte)}`];
    if (!char) return null;
    out += char;
  }
  return out;
}

function parseTerminator(value) {
  if (value === undefined || value === null) return null;
  try {
    return parseNumber(String(value), 'terminator');
  } catch {
    return null;
  }
}

function addCount(map, key, amount = 1) {
  map[key] = (map[key] ?? 0) + amount;
}

export function verifyTownBlocks(data, family) {
  const codec = getCodec(family.codec);
  if (!codec) {
    const error = new Error(`Unknown text codec "${family.codec}".`);
    error.code = 'TEXT_CODEC_UNKNOWN';
    throw error;
  }
  const glyphs = family.glyphs ?? family.fontPage ?? null;
  const table = family.pointerTable;
  if (!table || typeof table !== 'object') {
    throw new Error(`Town family ${family.id} has no pointerTable.`);
  }
  const tableOffset = table.offset;
  const count = table.count;
  const entrySize = table.entrySize ?? 2;
  const base = table.base;
  const stride = family.stride;
  const slotCount = family.slotCount;
  if (!Number.isInteger(tableOffset) || tableOffset < 0) throw new Error(`Town family ${family.id} has an invalid pointerTable.offset.`);
  if (!Number.isInteger(count) || count < 1) throw new Error(`Town family ${family.id} has an invalid pointerTable.count.`);
  if (entrySize !== 2) throw new Error(`Town family ${family.id} must use two-byte pointer entries.`);
  if (!Number.isInteger(base) || base < 0) throw new Error(`Town family ${family.id} has an invalid pointerTable.base.`);
  if (stride !== 16) throw new Error(`Town family ${family.id} must use a 16-byte block stride.`);
  if (!Number.isInteger(slotCount) || slotCount < 1) throw new Error(`Town family ${family.id} has an invalid slotCount.`);
  const tableEnd = tableOffset + count * entrySize;
  if (tableEnd > data.length) {
    const error = new Error(`Town family ${family.id} pointer table ends past the ROM.`);
    error.code = 'TEXT_FAMILY_RANGE';
    throw error;
  }

  const dispatch = family.dispatch ?? null;
  if (dispatch) {
    if (dispatch.kindByte !== 15 || dispatch.paramByte !== 14) {
      throw new Error(`Town family ${family.id} must read its dispatch bytes from record bytes 15 and 14.`);
    }
    const pointers = dispatch.scriptTable?.pointers;
    if (!Array.isArray(pointers) || pointers.length === 0) {
      throw new Error(`Town family ${family.id} has a dispatch block without scriptTable.pointers.`);
    }
    if (!Number.isInteger(dispatch.mapTransitionKind) || dispatch.mapTransitionKind < 0 || dispatch.mapTransitionKind > 0xFF) {
      throw new Error(`Town family ${family.id} has an invalid dispatch.mapTransitionKind.`);
    }
  }
  const dispatchKinds = {};
  const transitions = [];

  const pointerBytes = data.subarray(tableOffset, tableEnd);
  const encodedPointers = Buffer.alloc(pointerBytes.length);
  const sourceRecords = [];
  const encodedRecords = [];
  const maps = [];
  const samples = [];
  const errors = [];
  const mismatched = [];
  const paddingErrors = [];
  const conditions = {};
  const glyphKinds = {};
  const byteKinds = {};
  const positions = { minH: null, maxH: null, minV: null, maxV: null };
  let blocks = 0;
  let eob = 0;
  let records = 0;
  let fullSlots = 0;
  let unresolvedGlyphs = 0;
  let totalGlyphs = 0;
  let totalTokenBytes = 0;
  let maxGlyphs = 0;
  let endOffset = tableEnd;

  for (let map = 0; map < count; map += 1) {
    const pointer = data.readUInt16LE(tableOffset + map * entrySize);
    const start = base + pointer;
    if (start < 0 || start + stride > data.length) {
      errors.push({ map, error: `pointer 0x${pointer.toString(16).toUpperCase()} resolves past the ROM.` });
      maps.push({ map, pointer, pointerHex: hex(pointer), start, startHex: hex(start), blocks: 0, eobOffset: null, eobHex: null });
      continue;
    }

    let offset = start;
    let mapBlocks = 0;
    let eobOffset = null;
    const mapEvents = [];
    for (let index = 0; index < (family.maxBlocksPerMap ?? 64); index += 1) {
      const raw = data.subarray(offset, offset + stride);
      if (raw[0] === 0xFF) {
        eob += 1;
        records += 1;
        eobOffset = offset;
        sourceRecords.push(Buffer.from(raw));
        encodedRecords.push(Buffer.from(raw));
        endOffset = Math.max(endOffset, offset + stride);
        break;
      }

      const type = raw[0];
      const condition = raw[1];
      const hPos = raw[2];
      const vPos = raw[3];
      if (condition === 0 || (condition & (condition - 1)) !== 0) {
        errors.push({ map, index, error: `invalid condition mask 0x${byteHex(condition)}.` });
      }
      if (hPos > 0x3F) errors.push({ map, index, error: `tile H position ${hPos} exceeds 0x3F.` });
      if (vPos > 0x3F) errors.push({ map, index, error: `tile V position ${vPos} exceeds 0x3F.` });

      const stringRaw = raw.subarray(4, 14);
      let scan;
      try {
        scan = scanSlot(codec, stringRaw, glyphs);
      } catch (error) {
        errors.push({ map, index, error: error.message });
        offset += stride;
        continue;
      }        if (scan.full) fullSlots += 1;
      if (scan.paddingErrors.length) {
        paddingErrors.push({ map, index, positions: scan.paddingErrors });
        errors.push({ map, index, error: `string has ${scan.paddingErrors.length} non-0xFF padding bytes.` });
      }

      let encodedString;
      try {
        encodedString = encodeSlot(codec, scan.tokens, 10, glyphs);
      } catch (error) {
        errors.push({ map, index, error: error.message });
        offset += stride;
        continue;
      }

      const rebuilt = Buffer.alloc(stride);
      rebuilt[0] = type;
      rebuilt[1] = condition;
      rebuilt[2] = hPos;
      rebuilt[3] = vPos;
      encodedString.copy(rebuilt, 4);
      rebuilt[14] = raw[14];
      rebuilt[15] = raw[15];
      if (!rebuilt.equals(raw)) mismatched.push({ map, index, offset });
      sourceRecords.push(Buffer.from(raw));
      encodedRecords.push(rebuilt);

      blocks += 1;
      records += 1;
      mapBlocks += 1;
      endOffset = Math.max(endOffset, offset + stride);
      addCount(conditions, `0x${byteHex(condition)}`);
      positions.minH = positions.minH === null ? hPos : Math.min(positions.minH, hPos);
      positions.maxH = positions.maxH === null ? hPos : Math.max(positions.maxH, hPos);
      positions.minV = positions.minV === null ? vPos : Math.min(positions.minV, vPos);
      positions.maxV = positions.maxV === null ? vPos : Math.max(positions.maxV, vPos);
      maxGlyphs = Math.max(maxGlyphs, scan.tokens.length);
      totalGlyphs += scan.tokens.length;
      for (const token of scan.tokens) {
        addCount(glyphKinds, token.kind);
        addCount(byteKinds, String(token.bytes.length));
        if (glyphs && token.resolved === false) unresolvedGlyphs += 1;
        totalTokenBytes += token.bytes.length;
      }

      let event = null;
      if (dispatch) {
        const kind = raw[dispatch.kindByte];
        const param = raw[dispatch.paramByte];
        addCount(dispatchKinds, `0x${byteHex(kind)}`);
        if (kind === dispatch.mapTransitionKind) {
          const destination = param & 0x0F;
          const nextIndex = param >> 4;
          if (destination >= count) {
            errors.push({ map, index, error: `map transition names map ${destination}, outside 0-${count - 1}.` });
          }
          event = { kind, param, type: 'map', destination, nextIndex };
          transitions.push({ map, index, offset, offsetHex: hex(offset), destination, nextIndex });
        } else if (kind < dispatch.scriptTable.pointers.length) {
          event = { kind, param, type: 'script', scriptIndex: kind, pointer: dispatch.scriptTable.pointers[kind] };
        } else {
          errors.push({ map, index, error: `event kind 0x${byteHex(kind)} is neither a script index nor the map-transition kind.` });
          event = { kind, param, type: 'unresolved' };
        }
        if (event) {
          mapEvents.push({ block: index, offset, offsetHex: hex(offset), ...event });
        }
      }

      if (samples.length < 8) {
        const sample = {
          map,
          index,
          slot: blocks - 1,
          offset,
          offsetHex: hex(offset),
          type: `0x${byteHex(type)}`,
          condition: `0x${byteHex(condition)}`,
          hPos,
          vPos,
          rawHex: stringRaw.subarray(0, scan.terminatorIndex).toString('hex').toUpperCase(),
          recordHex: raw.toString('hex').toUpperCase(),
          text: townLabelLines(scan.tokens).text,
          glyphs: scan.tokens.length,
          full: scan.full
        };
        const labelLines = townLabelLines(scan.tokens).lines;
        if (labelLines.length > 1) sample.lines = labelLines;
        if (event) Object.assign(sample, { event });
        samples.push(sample);
      }
      offset += stride;
    }

    if (eobOffset === null) {
      errors.push({ map, error: `no 0xFF end-of-block within ${family.maxBlocksPerMap ?? 64} records.` });
    }
    maps.push({
      map,
      pointer,
      pointerHex: hex(pointer),
      start,
      startHex: hex(start),
      blocks: mapBlocks,
      eobOffset,
      eobHex: eobOffset === null ? null : hex(eobOffset),
      events: mapEvents
    });
  }

  for (let map = 0; map < count; map += 1) {
    encodedPointers.writeUInt16LE(data.readUInt16LE(tableOffset + map * entrySize), map * entrySize);
  }

  const source = Buffer.concat([pointerBytes, ...sourceRecords]);
  const encoded = Buffer.concat([encodedPointers, ...encodedRecords]);
  const sourceSha256 = sha256(source);
  const encodedSha256 = sha256(encoded);
  const pointerSha256 = sha256(pointerBytes);
  const encodedPointerSha256 = sha256(encodedPointers);
  const pointerMatch = pointerSha256 === encodedPointerSha256;
  const glyphsComplete = !glyphs || unresolvedGlyphs === 0;
  const match = (
    errors.length === 0
    && mismatched.length === 0
    && paddingErrors.length === 0
    && glyphsComplete
    && pointerMatch
    && sourceSha256 === encodedSha256
  );

  const proof = {
    method: 'town-block-parse-reencode',
    codec: codec.id,
    offset: tableOffset,
    offsetHex: hex(tableOffset),
    endOffset,
    endOffsetHex: hex(endOffset),
    stride,
    slotCount,
    terminator: `0x${codec.terminator.toString(16).toUpperCase().padStart(2, '0')}`,
    sourceSha256,
    encodedSha256,
    match,
    glyphsComplete,
    unresolvedGlyphs,
    glyphsDeclared: glyphs ? {
      kana: Object.keys(glyphs.kana ?? {}).length,
      digits: Object.keys(glyphs.digits ?? {}).length,
      kanji: Object.keys(glyphs.kanji ?? {}).length,
      tiles: Object.keys(glyphs.tiles ?? {}).length,
      lowPairs: Object.keys(glyphs.lowPairs ?? {}).length
    } : null,
    pointerTable: {
      offset: tableOffset,
      offsetHex: hex(tableOffset),
      count,
      entrySize,
      base,
      baseHex: hex(base),
      sourceSha256: pointerSha256,
      encodedSha256: encodedPointerSha256,
      match: pointerMatch
    },
    blocks,
    eob,
    records,
    maps,
    conditions,
    positions,
    glyphs: glyphKinds,
    bytes: byteKinds,
    slots: {
      total: records,
      nonEmpty: blocks,
      empty: eob,
      full: fullSlots,
      mismatched: mismatched.length,
      paddingErrors: paddingErrors.length,
      kanjiSlots: []
    },
    sourceBytes: source.length,
    encodedBytes: encoded.length,
    totalGlyphs,
    totalTokenBytes,
    maxGlyphs,
    dispatch: dispatch ? {
      kindByte: dispatch.kindByte,
      paramByte: dispatch.paramByte,
      mapRegister: dispatch.mapRegister ?? null,
      mapTransitionKind: `0x${byteHex(dispatch.mapTransitionKind)}`,
      scriptTable: {
        address: dispatch.scriptTable.address ?? null,
        bank: dispatch.scriptTable.bank ?? null,
        entrySize: dispatch.scriptTable.entrySize ?? 2,
        count: dispatch.scriptTable.pointers.length,
        pointers: dispatch.scriptTable.pointers
      },
      kinds: dispatchKinds,
      scriptEvents: Object.entries(dispatchKinds).reduce((sum, [kind, value]) => (kind === `0x${byteHex(dispatch.mapTransitionKind)}` ? sum : sum + value), 0),
      transitions,
      unresolved: errors.filter((item) => /event kind/.test(item.error ?? '')).length
    } : null,
    samples
  };

  return {
    id: family.id,
    ok: match,
    proof,
    errors,
    paddingErrorSlots: paddingErrors,
    mismatchedSlots: mismatched
  };
}

export function verifyTextFamily(data, family) {
  if (family.kind === 'town-blocks') return verifyTownBlocks(data, family);
  const codec = getCodec(family.codec);
  if (!codec) {
    const error = new Error(`Unknown text codec "${family.codec}".`);
    error.code = 'TEXT_CODEC_UNKNOWN';
    throw error;
  }
  const glyphs = family.glyphs ?? null;
  const offset = family.offset;
  const stride = family.stride;
  const slotCount = family.slotCount;
  if (!Number.isInteger(offset) || offset < 0) throw new Error(`Family ${family.id} has an invalid offset.`);
  if (!Number.isInteger(stride) || stride < 1) throw new Error(`Family ${family.id} has an invalid stride.`);
  if (!Number.isInteger(slotCount) || slotCount < 1) throw new Error(`Family ${family.id} has an invalid slotCount.`);

  const declaredTerminator = parseTerminator(family.terminator);
  if (declaredTerminator !== codec.terminator) {
    const error = new Error(
      `Family ${family.id} declares terminator ${family.terminator ?? '(missing)'}, `
      + `but codec ${codec.id} uses 0x${codec.terminator.toString(16).toUpperCase().padStart(2, '0')}.`
    );
    error.code = 'TEXT_TERMINATOR_MISMATCH';
    throw error;
  }

  const start = offset;
  const end = offset + stride * slotCount;
  if (end > data.length) {
    const error = new Error(`Family ${family.id} ends at 0x${end.toString(16).toUpperCase()}, past the ROM (${data.length} bytes).`);
    error.code = 'TEXT_FAMILY_RANGE';
    throw error;
  }

  const source = data.subarray(start, end);
  const encoded = Buffer.alloc(source.length);
  const errors = [];
  const glyphKinds = {};
  const byteKinds = {};
  const mismatchedSlots = [];
  const paddingErrorSlots = [];
  const kanjiSlots = [];
  let unresolvedGlyphs = 0;
  let nonEmpty = 0;
  let empty = 0;
  let fullSlots = 0;
  let maxGlyphs = 0;
  let totalGlyphs = 0;
  let totalBytes = 0;

  for (let slot = 0; slot < slotCount; slot += 1) {
    const raw = source.subarray(slot * stride, (slot + 1) * stride);
    let scan;
    try {
      scan = scanSlot(codec, raw, glyphs);
    } catch (error) {
      errors.push({ slot, error: error.message });
      continue;
    }

    if (scan.tokens.length === 0) empty += 1;
    else nonEmpty += 1;
    if (scan.full) fullSlots += 1;
    if (scan.paddingErrors.length) paddingErrorSlots.push({ slot, positions: scan.paddingErrors });
    if (scan.tokens.some((token) => token.kind === 'kanji')) kanjiSlots.push(slot);

    maxGlyphs = Math.max(maxGlyphs, scan.tokens.length);
    totalGlyphs += scan.tokens.length;
    for (const token of scan.tokens) {
      addCount(glyphKinds, token.kind);
      addCount(byteKinds, token.bytes.length);
      if (glyphs && token.resolved === false) unresolvedGlyphs += 1;
      totalBytes += token.bytes.length;
    }

    let rebuilt;
    try {
      rebuilt = encodeSlot(codec, scan.tokens, stride, glyphs);
    } catch (error) {
      errors.push({ slot, error: error.message });
      continue;
    }
    rebuilt.copy(encoded, slot * stride);
    if (!rebuilt.equals(raw)) {
      mismatchedSlots.push(slot);
    }
  }

  const sourceSha256 = sha256(source);
  const encodedSha256 = sha256(encoded);
  const glyphsComplete = !glyphs || unresolvedGlyphs === 0;
  const match = (
    errors.length === 0
    && paddingErrorSlots.length === 0
    && mismatchedSlots.length === 0
    && glyphsComplete
    && sourceSha256 === encodedSha256
  );

  const samples = [];
  for (let slot = 0; slot < slotCount && samples.length < 8; slot += 1) {
    const raw = source.subarray(slot * stride, (slot + 1) * stride);
    let scan;
    try {
      scan = scanSlot(codec, raw, glyphs);
    } catch {
      continue;
    }
    if (scan.tokens.length === 0) continue;
    samples.push({
      slot,
      offset: start + slot * stride,
      offsetHex: hex(start + slot * stride),
      rawHex: raw.subarray(0, scan.terminatorIndex).toString('hex').toUpperCase(),
      text: scan.tokens.map((token) => token.text).join(''),
      glyphs: scan.tokens.length,
      full: scan.full
    });
  }

  const proof = {
    method: 'decode-reencode',
    codec: codec.id,
    offset,
    offsetHex: hex(offset),
    endOffset: end,
    endOffsetHex: hex(end),
    stride,
    slotCount,
    terminator: `0x${codec.terminator.toString(16).toUpperCase().padStart(2, '0')}`,
    sourceSha256,
    encodedSha256,
    match,
    glyphsComplete,
    unresolvedGlyphs,
    glyphsDeclared: glyphs ? {
      kana: Object.keys(glyphs.kana ?? {}).length,
      digits: Object.keys(glyphs.digits ?? {}).length,
      kanji: Object.keys(glyphs.kanji ?? {}).length
    } : null,
    slots: {
      total: slotCount,
      nonEmpty,
      empty,
      full: fullSlots,
      mismatched: mismatchedSlots.length,
      paddingErrors: paddingErrorSlots.length,
      kanjiSlots
    },
    glyphs: glyphKinds,
    bytes: byteKinds,
    sourceBytes: source.length,
    encodedBytes: encoded.length,
    totalGlyphs,
    totalTokenBytes: totalBytes,
    maxGlyphs,
    samples
  };

  return {
    id: family.id,
    ok: match,
    proof,
    errors,
    paddingErrorSlots,
    mismatchedSlots
  };
}

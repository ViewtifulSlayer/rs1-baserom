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

function decodeLatin(byte) {
  if (byte >= 0x8A && byte <= 0xA3) return String.fromCharCode(0x41 + byte - 0x8A);
  if (byte >= 0xA4 && byte <= 0xBD) return String.fromCharCode(0x61 + byte - 0xA4);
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
    else if (byte < 0x8A || byte > 0xBD) kind = 'unresolved';
    return {
      token: { kind, bytes: [byte], text: decodeLatin(byte) },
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
  readToken(raw, index) {
    const byte = raw[index];
    if (byte === 0x3F) {
      if (index + 1 >= raw.length) {
        const error = new Error(`Truncated 0x3F kanji token at byte ${index}.`);
        error.code = 'TEXT_TRUNCATED_TOKEN';
        throw error;
      }
      const trail = raw[index + 1];
      return {
        token: { kind: 'kanji', bytes: [byte, trail], text: `{K${byteHex(trail)}}` },
        next: index + 2
      };
    }
    // 0x01-0x3E and 0x40-0x7F are marked kana. The town decoder adds
    // 0x80 and 0x40 respectively to reach the base glyph tile; the monster
    // cribs show the high half is the voiced set (ガ, グ, ゴ, ジ, ゾ, ド, ビ,
    // ブ, ベ, ボ), so the kind names stay neutral rather than guessing the mark.
    if (byte < 0x40) {
      return {
        token: { kind: 'kana-low', bytes: [byte], text: `{L${byteHex(byte)}}` },
        next: index + 1
      };
    }
    if (byte < 0x80) {
      return {
        token: { kind: 'kana-high', bytes: [byte], text: `{H${byteHex(byte)}}` },
        next: index + 1
      };
    }
    return {
      token: { kind: 'kana', bytes: [byte], text: `{G${byteHex(byte)}}` },
      next: index + 1
    };
  },
  encodeToken(token) {
    return token.bytes;
  }
};

const CODECS = new Map([
  [DDST_LATIN.id, DDST_LATIN],
  [RS1_KANA_KANJI.id, RS1_KANA_KANJI]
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

export function scanSlot(codec, raw) {
  const tokens = [];
  let index = 0;
  let stopByte = null;

  while (index < raw.length) {
    const byte = raw[index];
    if (byte === codec.terminator || byte === codec.eot) {
      stopByte = byte;
      break;
    }
    const { token, next } = codec.readToken(raw, index);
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

export function encodeSlot(codec, tokens, stride) {
  const bytes = tokens.flatMap((token) => codec.encodeToken(token));
  if (bytes.length > stride) {
    const error = new Error(`Encoded slot is ${bytes.length} bytes, longer than stride ${stride}.`);
    error.code = 'TEXT_SLOT_OVERFLOW';
    throw error;
  }
  const out = Buffer.alloc(stride, TERMINATOR);
  for (let i = 0; i < bytes.length; i += 1) out[i] = bytes[i];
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

export function verifyTextFamily(data, family) {
  const codec = getCodec(family.codec);
  if (!codec) {
    const error = new Error(`Unknown text codec "${family.codec}".`);
    error.code = 'TEXT_CODEC_UNKNOWN';
    throw error;
  }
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
      scan = scanSlot(codec, raw);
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
      totalBytes += token.bytes.length;
    }

    let rebuilt;
    try {
      rebuilt = encodeSlot(codec, scan.tokens, stride);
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
  const match = (
    errors.length === 0
    && paddingErrorSlots.length === 0
    && mismatchedSlots.length === 0
    && sourceSha256 === encodedSha256
  );

  const samples = [];
  for (let slot = 0; slot < slotCount && samples.length < 8; slot += 1) {
    const raw = source.subarray(slot * stride, (slot + 1) * stride);
    let scan;
    try {
      scan = scanSlot(codec, raw);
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

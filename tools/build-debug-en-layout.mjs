#!/usr/bin/env node
/**
 * Build or check data/references/rs1-debug-en-layout.md from the debug-en
 * module's raw patch records.
 *
 * The map is derived from modules/debug-en/module.json (bank $27/$28 block
 * sizes, gaps, stream boundary table, hook patches) and the layout constants
 * exported by tools/build-debug-menu-en.mjs. It does not need either ROM.
 *
 * Usage:
 *   node tools/build-debug-en-layout.mjs --write
 *   node tools/build-debug-en-layout.mjs --check
 *   node tools/build-debug-en-layout.mjs
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, writeText } from '../src/lib/io.mjs';
import {
  AUDIO_TRACKS_LAYOUT,
  FIELD_PREVIEW_LAYOUT,
  FIELD_SCREEN_EFFECTS,
  GAIA_PREVIEW_LAYOUT,
  TALK_QUOTES_LAYOUT,
  TALK_QUOTE_LABELS,
  TALK_QUOTE_TEXTS,
  WORLD_DATA_LAYOUT
} from './build-debug-menu-en.mjs';

export const DEBUG_EN_LAYOUT_PATH = join(ROOT, 'data', 'references', 'rs1-debug-en-layout.md');
export const DEBUG_EN_MODULE_PATH = join(ROOT, 'modules', 'debug-en', 'module.json');

const BANK_WINDOW = 0x8000;
const BANK27_FILE = 0x138000;
const BANK28_FILE = 0x140000;
const BASE_STREAM_LAST = 0x6a;
const STREAM_PATCH_ID = 'debug-en.streams';
const TOGGLE_PATCH_ID = 'debug-en.toggles';
const WORLD_PATCH_ID = 'debug-en.world-unlocks';
const WORLD_DATA_PATCH_ID = 'debug-en.world-data';
const BATTLE_RANK_PATCH_ID = 'debug-en.battle-rank';
const AUDIO_TRACKS_PATCH_ID = 'debug-en.audio-tracks';
const TALK_QUOTES_PATCH_ID = 'debug-en.talk-quotes';

const STREAM_NAMES = {
  0x6b: 'Top page',
  0x6c: 'Exit stream',
  0x6d: 'Map Warp three-digit selector',
  0x6e: 'Battle Rank page',
  0x7a: 'Field Cmds menu',
  0x7b: 'Field Cmds: Item Rwd',
  0x7c: 'Field Cmds: Gold Rwd',
  0x7d: 'Field Cmds: Audio',
  0x7e: 'Field Cmds: Battles',
  0x7f: 'Field Cmds: Screen FX',
  0x80: 'Field Cmds: World Map',
  0x81: 'Field Cmds: City Ovl',
  0x82: 'Field Cmds: Reward Flags',
  0x83: 'Edit Money page',
  0x84: 'Field Cmds: Magic Shops',
  0x85: 'Edit Party page',
  0x86: 'Edit Magic page',
  0x87: 'Toggles page'
};
TALK_QUOTE_LABELS.forEach((label, index) => {
  const suffix = index === TALK_QUOTE_LABELS.length - 1 ? ' (fallback)' : '';
  STREAM_NAMES[TALK_QUOTES_LAYOUT.streamBase + index] = `FRIENDLY talk quote: ${label}${suffix}`;
});

const SYS_HANDLER_PARTS = [
  [0x0000, 0x0076, 'Dispatch, exit, and stack baseline'],
  [0x0077, 0x078a, 'Shared helpers (stream reader, glyph/print, item names, reward flags, layer/DMA, input, nibbles)'],
  [0x078b, 0x0878, 'SYS 0x09 print helper and dispatch stubs (mode 04 fixed-width glyphs, mode 05 item-name lookup, mode 06 Edit Party, mode 07 Edit Magic, mode 08 Toggles, mode 09 Battle Rank, SYS 0x53/0x5A jump stubs)'],
  [0x0879, 0x09f9, 'Map Warp preview helpers (lookup, area/scene/coords/Sub Map print)'],
  [0x09fa, 0x0c35, 'Map Warp overlay drawing'],
  [0x0c36, 0x0d4f, 'SYS 0x08 Map Warp three-digit selector'],
  [0x0d50, 0x0f70, 'Edit Items overlay drawing'],
  [0x0f71, 0x10e1, 'SYS 0x0A Edit Items slot editor'],
  [0x10e2, 0x18fd, 'Field Cmds overlays (Item/Gold Rwd, Audio, Battles, Magic Shops)'],
  [0x18fe, 0x1a56, 'SYS 0x0C Field Cmds editor loop'],
  [0x1a57, 0x2080, 'City Overlay overlay and classifier helpers'],
  [0x2081, 0x2232, 'Screen FX overlay drawing and helpers'],
  [0x2233, 0x22d3, 'SYS 0x0D screen-effect selector'],
  [0x22d4, 0x22d7, 'SYS 0x0E dispatch JML to World Map / World Unlocks at $28:AC00'],
  [0x22d8, 0x2399, 'SYS 0x0F city-overlay low-byte editor'],
  [0x239a, 0x25b7, 'Reward Flags overlay drawing'],
  [0x25b8, 0x26ad, 'SYS 0x20 reward-flag overview'],
  [0x26ae, 0x26b0, 'SYS 0x0B no-op return'],
  [0x26b1, 0x2777, 'Audio track metadata helpers (entry lookup, title string/line print, album/title readout)'],
  [0x2778, 0x2800, 'SYS 0x20 packed glyph string pool']
];

const NUMBER_WORDS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'
];

const hex = (n, digits = 0) => n.toString(16).toUpperCase().padStart(digits, '0');
const h2 = (n) => hex(n, 2);
const h4 = (n) => hex(n, 4);
const tone = (n) => n.toLocaleString('en-US');
const rng = (a, b) => `0x${hex(a)}-0x${hex(b)}`;
const rng4 = (a, b) => `0x${h4(a)}-0x${h4(b)}`;
const cpu24 = (addr) => `$${hex((addr >> 16) & 0xff, 2)}:${h4(addr & 0xffff)}`;
const cpuLow = (bank, low) => `$${hex(bank, 2)}:${h4(low)}`;
const span = (bank, lowStart, lowEnd) => `$${hex(bank, 2)}:${h4(lowStart)}-$${hex(bank, 2)}:${h4(lowEnd)}`;
const numberWord = (n) => NUMBER_WORDS[n] ?? String(n);
const lowerFirst = (text) => `${text.charAt(0).toLowerCase()}${text.slice(1)}`;

function joinAnd(items) {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

function fileToCpu24(file) {
  const bank = Math.floor(file / BANK_WINDOW);
  const low = 0x8000 + (file % BANK_WINDOW);
  return (bank << 16) | low;
}

function fileToCpu(file) {
  return cpu24(fileToCpu24(file));
}

function parsePatch(raw) {
  if (!raw || typeof raw.id !== 'string') throw new Error('debug-en patch is missing an id');
  if (raw.op !== 'write') throw new Error(`${raw.id} uses unsupported op "${raw.op}"`);
  if (typeof raw.bytes !== 'string' || raw.bytes.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(raw.bytes)) {
    throw new Error(`${raw.id} bytes are not whole hex bytes`);
  }
  const offset = Number(raw.offset);
  if (!Number.isInteger(offset) || offset < 0) throw new Error(`${raw.id} has an invalid offset`);
  const bytes = Buffer.from(raw.bytes, 'hex');
  return { id: raw.id, offset, bytes, length: bytes.length, end: offset + bytes.length - 1 };
}

function parseStreamIds(moduleJson) {
  const raw = moduleJson?.generator?.streamIds;
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('debug-en module generator.streamIds is missing');
  return raw.map((value) => {
    if (typeof value === 'number' && Number.isInteger(value)) return value;
    if (typeof value === 'string' && /^0x[0-9a-f]+$/i.test(value)) return Number.parseInt(value, 16);
    throw new Error(`Invalid debug-en stream id ${JSON.stringify(value)}`);
  });
}

function describeEntryJump(patch, bank) {
  const bytes = patch.bytes;
  if (bytes.length < 3) throw new Error(`${patch.id} is too short for an entry jump`);
  if (bytes[0] === 0x4c) {
    const target = (bank << 16) | bytes.readUInt16LE(1);
    return { text: `JMP ${cpu24(target)}`, target };
  }
  if (bytes[0] === 0x5c) {
    const target = bytes.readUIntLE(1, 3);
    return { text: `JML ${cpu24(target)}`, target };
  }
  throw new Error(`${patch.id} does not start with a JMP/JML entry`);
}

function assertInsidePatch(target, patch, label) {
  const start = fileToCpu24(patch.offset);
  const end = fileToCpu24(patch.end);
  if (target < start || target > end) {
    throw new Error(`${label} target ${cpu24(target)} is outside ${patch.id}`);
  }
}

function jmlTarget(bytes, patchId) {
  if (bytes.length < 4 || bytes[0] !== 0x5c) throw new Error(`${patchId} is not a JML patch`);
  return bytes.readUIntLE(1, 3);
}

function jmlInstructions(bytes) {
  const result = [];
  for (let i = 0; i + 3 < bytes.length; i += 1) {
    if (bytes[i] === 0x5c) result.push({ offset: i, target: bytes.readUIntLE(i + 1, 3) });
  }
  return result;
}

function row27(off, end, kind, contents) {
  return `| ${rng4(off, end)} | ${span(0x27, 0x8000 + off, 0x8000 + end)} | ${rng(BANK27_FILE + off, BANK27_FILE + end)} | ${tone(end - off + 1)} | ${kind} | ${contents} |`;
}

function row28(off, end, kind, contents) {
  return `| ${rng4(off, end)} | ${span(0x28, 0x8000 + off, 0x8000 + end)} | ${rng(BANK28_FILE + off, BANK28_FILE + end)} | ${tone(end - off + 1)} | ${kind} | ${contents} |`;
}

function buildFieldPreviewRows(patch, cpuLabel) {
  const data = patch.bytes;
  const layout = FIELD_PREVIEW_LAYOUT;
  const count = FIELD_SCREEN_EFFECTS.length;
  const rows = [];
  const add = (offset, size, desc) => {
    if (!Number.isInteger(size) || size <= 0) throw new Error(`Invalid field preview row size ${size}: ${desc}`);
    rows.push({ offset, size, desc });
  };

  add(layout.fxValuesOffset, count, `${count} screen-effect low bytes (\`$0Fxx\`)`);
  add(
    layout.fxNameOffsetsOffset,
    count,
    `${count} one-byte screen-effect name offsets (relative to \`${cpuLabel}\`)`
  );

  let namePoolEnd = -1;
  for (let index = 0; index < count; index += 1) {
    const start = data[layout.fxNameOffsetsOffset + index];
    if (start < layout.fxNamesOffset || start >= layout.battleRecordsOffset) {
      throw new Error(`Screen-effect name ${index} offset 0x${hex(start)} is outside the name pool`);
    }
    let cursor = start;
    while (cursor < layout.battleRecordsOffset && data[cursor] !== 0xff) cursor += 1;
    if (cursor >= layout.battleRecordsOffset) {
      throw new Error(`Screen-effect name ${index} is not $FF-terminated before the battle records`);
    }
    namePoolEnd = Math.max(namePoolEnd, cursor);
  }
  const namePoolSize = namePoolEnd - layout.fxNamesOffset + 1;
  add(
    layout.fxNamesOffset,
    namePoolSize,
    `${count} \`$FF\`-terminated glyph names (used name pool, ${tone(namePoolSize)} bytes)`
  );

  const namePaddingSize = layout.battleRecordsOffset - (layout.fxNamesOffset + namePoolSize);
  if (namePaddingSize > 0) {
    for (let i = layout.fxNamesOffset + namePoolSize; i < layout.battleRecordsOffset; i += 1) {
      if (data[i] !== 0xff) throw new Error('Field preview screen-effect name padding is not $FF');
    }
    add(
      layout.fxNamesOffset + namePoolSize,
      namePaddingSize,
      `${tone(namePaddingSize)} bytes of \`$FF\` padding`
    );
  }

  add(
    layout.battleRecordsOffset,
    layout.battleRecordCount * layout.battleRecordBytes,
    `${layout.battleRecordCount} event-battle records x ${layout.battleRecordBytes} bytes (W0/W1/W2)`
  );
  add(
    layout.cityRecordsOffset,
    layout.cityRecordCount * layout.cityRecordBytes,
    `${layout.cityRecordCount} city-overlay records x ${layout.cityRecordBytes} bytes (sound byte + field word)`
  );
  add(
    layout.magicNameOffsetsOffset,
    layout.magicRecordCount * 2,
    `${layout.magicRecordCount} magic-shop spell name pointers x 2 bytes`
  );
  add(
    layout.magicPricesOffset,
    layout.magicRecordCount * 2,
    `${layout.magicRecordCount} magic-shop spell prices x 2 bytes`
  );
  add(
    layout.magicLevelsOffset,
    layout.magicRecordCount,
    `${layout.magicRecordCount} magic-shop spell levels x 1 byte`
  );
  add(
    layout.magicSchoolOffsetsOffset,
    layout.magicSchoolCount * 2,
    `${layout.magicSchoolCount} magic-shop school name pointers x 2 bytes`
  );

  const magicPaddingStart = layout.magicSchoolOffsetsOffset + layout.magicSchoolCount * 2;
  const magicPaddingSize = layout.magicStringsOffset - magicPaddingStart;
  if (magicPaddingSize > 0) {
    for (let i = magicPaddingStart; i < layout.magicStringsOffset; i += 1) {
      if (data[i] !== 0xff) throw new Error('Field preview magic-shop padding is not $FF');
    }
    add(magicPaddingStart, magicPaddingSize, `${tone(magicPaddingSize)} bytes of \`$FF\` padding`);
  }

  const poolSize = data.length - layout.magicStringsOffset;
  add(layout.magicStringsOffset, poolSize, `Magic-shop glyph string pool (${tone(poolSize)} bytes)`);

  let expected = 0;
  for (const row of rows) {
    if (row.offset !== expected) {
      throw new Error(
        `Field preview internal layout expected offset 0x${hex(expected)}, got 0x${hex(row.offset)}: ${row.desc}`
      );
    }
    expected += row.size;
  }
  if (expected !== data.length) {
    throw new Error(
      `Field preview internal layout covers ${expected} bytes, but debug-en.field-preview is ${data.length} bytes`
    );
  }
  return rows;
}

function buildGaiaPreviewRows(patch) {
  const layout = GAIA_PREVIEW_LAYOUT;
  const rows = [];
  const add = (offset, size, desc) => {
    if (!Number.isInteger(size) || size <= 0) throw new Error(`Invalid Gaia preview row size ${size}: ${desc}`);
    rows.push({ offset, size, desc });
  };

  add(layout.rowTableOffset, layout.rowTableBytes, `\`rowTable\`: ${tone(layout.rowTableBytes / 2)} x 2-byte interned area/scene rows`);
  add(layout.returnTableOffset, layout.returnTableBytes, `\`returnTable\`: ${tone(layout.returnTableBytes / 2)}-word return-hub table`);
  add(layout.areaOffsetTableOffset, layout.areaOffsetTableBytes, `Area string offset table (${tone(layout.areaOffsetTableBytes / 2)} words)`);
  add(layout.sceneOffsetTableOffset, layout.sceneOffsetTableBytes, `Scene string offset table (${tone(layout.sceneOffsetTableBytes / 2)} words)`);
  add(
    layout.labelTableOffset,
    layout.labelTableBytes,
    `Sparse Sub Map label table, ${layout.labelEntryBytes}-byte entries, \`$${hex(layout.labelSentinel)}\` terminator`
  );
  add(layout.outOfRangeOffset, layout.specialStringBytes, '`OUT OF RANGE` string');
  add(layout.noneOffset, layout.specialStringBytes, '`NONE` string');
  add(layout.unlabeledOffset, layout.specialStringBytes, '`UNLABELED` string');
  add(layout.poolStart, patch.length - layout.poolStart, 'Glyph string pool (area, scene, Sub Map strings)');

  let expected = 0;
  for (const row of rows) {
    if (row.offset !== expected) {
      throw new Error(
        `Gaia preview internal layout expected offset 0x${hex(expected)}, got 0x${hex(row.offset)}: ${row.desc}`
      );
    }
    expected += row.size;
  }
  if (expected !== patch.length) {
    throw new Error(
      `Gaia preview internal layout covers ${expected} bytes, but debug-en.gaia-preview is ${patch.length} bytes`
    );
  }
  return rows;
}

function assertSysHandlerParts(handlerLength) {
  if (SYS_HANDLER_PARTS[0][0] !== 0) throw new Error('SYS handler parts must start at offset 0');
  let expected = 0;
  for (const [start, end, desc] of SYS_HANDLER_PARTS) {
    if (start !== expected || end < start) {
      throw new Error(
        `SYS handler parts are not contiguous at 0x${hex(start)}-0x${hex(end)} (${desc}); update SYS_HANDLER_PARTS`
      );
    }
    expected = end + 1;
  }
  if (expected !== handlerLength) {
    throw new Error(
      `SYS handler internal layout ends at 0x${hex(expected - 1)} (${expected} bytes), ` +
        `but debug-en.sys-handler is ${handlerLength} bytes; update SYS_HANDLER_PARTS in tools/build-debug-en-layout.mjs`
    );
  }
}

export function buildDebugEnLayout(moduleJson) {
  if (!Array.isArray(moduleJson?.patches)) throw new Error('debug-en module has no patches array');
  const patches = moduleJson.patches.map(parsePatch);
  const patchById = new Map();
  for (const patch of patches) {
    if (patchById.has(patch.id)) throw new Error(`Duplicate debug-en patch id ${patch.id}`);
    patchById.set(patch.id, patch);
    if (Math.floor(patch.offset / BANK_WINDOW) !== Math.floor(patch.end / BANK_WINDOW)) {
      throw new Error(`${patch.id} crosses a LoROM bank boundary`);
    }
  }
  const requirePatch = (id) => {
    const patch = patchById.get(id);
    if (!patch) throw new Error(`Missing debug-en patch ${id}`);
    return patch;
  };

  const streamTable = requirePatch('debug-en.stream-table');
  if (streamTable.length % 2 !== 0) throw new Error('debug-en.stream-table should be 16-bit words');
  const words = [];
  for (let i = 0; i < streamTable.length; i += 2) words.push(streamTable.bytes.readUInt16LE(i));

  const streamIds = parseStreamIds(moduleJson);
  const firstDebug = streamIds[0];
  const lastDebug = streamIds.at(-1);
  if (firstDebug !== BASE_STREAM_LAST + 1) {
    throw new Error(`First debug-en stream id should be 0x${h2(BASE_STREAM_LAST + 1)}, got 0x${h2(firstDebug)}`);
  }
  for (let index = 0; index < streamIds.length; index += 1) {
    if (streamIds[index] !== firstDebug + index) {
      throw new Error(`Debug-en stream ids are not contiguous at index ${index}: 0x${h2(streamIds[index])}`);
    }
  }
  const talkQuoteMeta = moduleJson?.generator?.talkQuotes;
  if (!talkQuoteMeta || !Number.isInteger(talkQuoteMeta.streamCount) || talkQuoteMeta.streamCount <= 0) {
    throw new Error('debug-en generator.talkQuotes metadata is missing');
  }
  const quoteCount = talkQuoteMeta.streamCount;
  if (quoteCount >= streamIds.length) throw new Error('Talk quote stream count covers every debug-en stream');
  const blobStreamIds = streamIds.slice(0, streamIds.length - quoteCount);
  const quoteStreamIds = streamIds.slice(streamIds.length - quoteCount);
  const quoteBase = quoteStreamIds[0];
  if (blobStreamIds.at(-1) + 1 !== quoteBase) {
    throw new Error('Talk quote streams must be the last contiguous debug-en stream ids');
  }
  const lastWordIndex = lastDebug + 1;
  if (words.length !== lastWordIndex + 1) {
    throw new Error(
      `Stream boundary table has ${words.length} words, expected ${lastWordIndex + 1} (words 0x00-0x${h2(lastWordIndex)})`
    );
  }

  const streamsPatch = requirePatch(STREAM_PATCH_ID);
  if (Math.floor(streamsPatch.offset / BANK_WINDOW) !== 0x28) {
    throw new Error(`${STREAM_PATCH_ID} must live in bank $28`);
  }
  const streamStart = streamsPatch.offset - BANK28_FILE;
  const streamEndExclusive = streamStart + streamsPatch.length;
  if (streamEndExclusive > BANK_WINDOW) throw new Error('debug-en stream payloads do not fit bank $28');
  if (words[firstDebug] !== streamStart) {
    throw new Error(
      `Stream boundary word 0x${h2(firstDebug)} is 0x${h4(words[firstDebug])}, ` +
        `but debug-en.streams starts at 0x${h4(streamStart)}`
    );
  }

  const talkQuotesPatch = requirePatch(TALK_QUOTES_PATCH_ID);
  if (Math.floor(talkQuotesPatch.offset / BANK_WINDOW) !== 0x28) {
    throw new Error(`${TALK_QUOTES_PATCH_ID} must live in bank $28`);
  }
  const talkQuotesOff = talkQuotesPatch.offset - BANK28_FILE;
  const talkQuotesEndExclusive = talkQuotesOff + talkQuotesPatch.length;
  if (talkQuotesEndExclusive > BANK_WINDOW) throw new Error('debug-en talk quotes do not fit bank $28');
  const talkTableBytes = talkQuoteMeta.tableBytes;
  if (!Number.isInteger(talkTableBytes) || talkTableBytes <= 0 || talkTableBytes >= talkQuotesPatch.length) {
    throw new Error('debug-en generator.talkQuotes tableBytes is invalid');
  }
  if (talkQuotesOff !== TALK_QUOTES_LAYOUT.tableOffset || talkQuotesOff + talkTableBytes !== TALK_QUOTES_LAYOUT.streamOffset) {
    throw new Error('Talk quote block does not match TALK_QUOTES_LAYOUT offsets');
  }
  const talkStreamStart = talkQuotesOff + talkTableBytes;
  if (words[quoteBase] !== talkStreamStart) {
    throw new Error(
      `Stream boundary word 0x${h2(quoteBase)} is 0x${h4(words[quoteBase])}, ` +
        `but talk quote streams start at 0x${h4(talkStreamStart)}`
    );
  }
  if (words[lastWordIndex] !== talkQuotesEndExclusive) {
    throw new Error(
      `Stream boundary end word 0x${h2(lastWordIndex)} is 0x${h4(words[lastWordIndex])}, ` +
        `but ${TALK_QUOTES_PATCH_ID} ends at 0x${h4(talkQuotesEndExclusive)}`
    );
  }
  for (let id = firstDebug; id <= lastDebug; id += 1) {
    if (words[id + 1] <= words[id]) {
      throw new Error(`Stream boundary words are not increasing at 0x${h2(id)}: 0x${h4(words[id])} -> 0x${h4(words[id + 1])}`);
    }
  }
  for (const id of quoteStreamIds) {
    if (words[id] < talkStreamStart || words[id + 1] > talkQuotesEndExclusive) {
      throw new Error(`Talk quote stream 0x${h2(id)} falls outside ${TALK_QUOTES_PATCH_ID}`);
    }
  }

  const baseBoundaryBytes = (BASE_STREAM_LAST + 1) * 2;
  const basePayloadStart = words[0];
  const boundaryTableEnd = baseBoundaryBytes + 2;
  if (basePayloadStart <= boundaryTableEnd) {
    throw new Error(
      `Base stream payload start 0x${h4(basePayloadStart)} overlaps boundary words ending at 0x${h4(boundaryTableEnd - 1)}`
    );
  }
  const headerStart = boundaryTableEnd;
  const headerEnd = basePayloadStart - 1;
  const headerSize = headerEnd - headerStart + 1;
  const basePayloadSize = streamStart - basePayloadStart;

  const streamNames = new Map();
  for (const [key, value] of Object.entries(STREAM_NAMES)) streamNames.set(Number(key), value);
  for (const page of moduleJson?.generator?.itemPages ?? []) {
    if (!Number.isInteger(page.streamId) || !Number.isInteger(page.page)) {
      throw new Error('debug-en generator.itemPages has a malformed page');
    }
    streamNames.set(page.streamId, `Edit Items page ${page.page}`);
  }
  for (const id of streamIds) {
    if (!streamNames.has(id)) {
      throw new Error(`No layout label for debug-en stream 0x${h2(id)}; add it in tools/build-debug-en-layout.mjs`);
    }
  }

  const moneyEditor = requirePatch('debug-en.money-editor');
  const magicEditor = requirePatch('debug-en.magic-editor');
  const magicEditorStrings = requirePatch('debug-en.magic-editor-strings');
  const magicPreview = requirePatch('debug-en.magic-preview');
  const partyEditor = requirePatch('debug-en.party-editor');
  const triggerStub = requirePatch('debug-en.trigger-stub');
  const gaiaPreview = requirePatch('debug-en.gaia-preview');
  const sysHandler = requirePatch('debug-en.sys-handler');
  const fieldPreview = requirePatch('debug-en.field-preview');
  const togglesPatch = requirePatch(TOGGLE_PATCH_ID);
  const worldPatch = requirePatch(WORLD_PATCH_ID);
  const worldDataPatch = requirePatch(WORLD_DATA_PATCH_ID);
  const battleRankPatch = requirePatch(BATTLE_RANK_PATCH_ID);
  const audioTracksPatch = requirePatch(AUDIO_TRACKS_PATCH_ID);
  const walkHook = requirePatch('debug-en.walk-hook');
  const symbolHook = requirePatch('debug-en.symbol-hook');
  const eventHook = requirePatch('debug-en.event-hook');
  const togglesEntry = describeEntryJump(togglesPatch, 0x28);
  assertInsidePatch(togglesEntry.target, togglesPatch, 'Toggles entry');
  const toggleMeta = moduleJson?.generator?.toggles;
  const walkHookCpu = Number(toggleMeta?.walkHookCpu);
  const symbolHookCpu = Number(toggleMeta?.symbolHookCpu);
  const eventHookCpu = Number(toggleMeta?.eventHookCpu);
  const toggleCpu24 = fileToCpu24(togglesPatch.offset);
  if (!Number.isInteger(walkHookCpu) || !Number.isInteger(symbolHookCpu) || !Number.isInteger(eventHookCpu)) {
    throw new Error('debug-en generator.toggles walkHookCpu/symbolHookCpu/eventHookCpu are missing');
  }
  assertInsidePatch(walkHookCpu, togglesPatch, 'Walk hook stub');
  assertInsidePatch(symbolHookCpu, togglesPatch, 'Symbol hook stub');
  assertInsidePatch(eventHookCpu, togglesPatch, 'Event hook stub');
  if (walkHookCpu >= symbolHookCpu || symbolHookCpu >= eventHookCpu || symbolHookCpu <= toggleCpu24) {
    throw new Error('debug-en.toggles hook stubs are out of order inside the Toggles block');
  }
  const moneyEntry = describeEntryJump(moneyEditor, 0x27);
  assertInsidePatch(moneyEntry.target, moneyEditor, 'Edit Money entry');
  const magicEditorEntry = describeEntryJump(magicEditor, 0x27);
  assertInsidePatch(magicEditorEntry.target, magicEditor, 'Edit Magic entry');
  const magicEntry = describeEntryJump(magicPreview, 0x27);
  assertInsidePatch(magicEntry.target, magicPreview, 'Magic-shop preview entry');
  const partyEntry = describeEntryJump(partyEditor, 0x27);
  assertInsidePatch(partyEntry.target, partyEditor, 'Edit Party entry');
  const battleRankEntry = describeEntryJump(battleRankPatch, 0x28);
  assertInsidePatch(battleRankEntry.target, battleRankPatch, 'Battle Rank entry');

  const blockMeta = {
    'debug-en.stream-table': {
      name: 'Stream boundary table',
      noteName: 'Stream boundary table',
      desc: () =>
        `${words.length} words (0x00-0x${h2(lastWordIndex)}); words 0x00-0x${h2(BASE_STREAM_LAST)} copied from base EN, ` +
        `0x${h2(firstDebug)}-0x${h2(lastDebug)} debug streams, 0x${h2(lastWordIndex)} end word`
    },
    'debug-en.money-editor': {
      name: 'Edit Money editor',
      noteName: 'Edit Money',
      desc: () => `SYS 0x53 7-digit gold/jewel editor; entry ${moneyEntry.text} at +0x000`
    },
    'debug-en.magic-editor': {
      name: 'Edit Magic editor',
      noteName: 'Edit Magic',
      desc: () => `SYS 0x09 mode 0x07 roster/school/spell editor; entry ${magicEditorEntry.text} at +0x000`
    },
    'debug-en.trigger-stub': {
      name: 'Trigger stub',
      noteName: 'the trigger stub',
      desc: () => 'L+R+Start trigger, stream runner, field reload, warp apply, world-picker result handling'
    },
    'debug-en.magic-editor-strings': {
      name: 'Edit Magic strings',
      noteName: 'the Edit Magic strings',
      desc: () => 'Packed glyph strings for the Edit Magic editor plus ten 8-byte school names'
    },
    'debug-en.magic-preview': {
      name: 'Magic-shop preview',
      noteName: 'Magic-shop preview',
      desc: () => `SYS 0x5A stock browser; entry ${magicEntry.text} at +0x000`
    },
    'debug-en.party-editor': {
      name: 'Edit Party editor',
      noteName: 'Edit Party',
      desc: () => `SYS 0x09 mode 0x06 roster/stat editor; entry ${partyEntry.text} at +0x000`
    },
    'debug-en.gaia-preview': {
      name: 'Gaia preview data',
      noteName: 'Gaia preview',
      desc: () => 'Map Warp lookup data; internal layout below'
    },
    'debug-en.sys-handler': {
      name: 'SYS handler',
      noteName: 'the SYS handler',
      desc: () => 'Dispatch, shared helpers and SYS 0x08-0x20 screens; internal layout below'
    },
    'debug-en.field-preview': {
      name: 'Field preview data',
      noteName: 'the Field preview data',
      desc: () => 'Screen FX, event-battle, city-overlay and magic-shop tables; internal layout below'
    }
  };
  const worldMeta = {
    [WORLD_PATCH_ID]: {
      name: 'World Unlocks code',
      noteName: 'World Unlocks code',
      desc: () => `SYS 0x0E World Map setup page and World Unlocks editor; entry JMP to worldMapStart at +0x000; internal layout below`
    },
    [WORLD_DATA_PATCH_ID]: {
      name: 'World Unlocks data',
      noteName: 'World Unlocks data',
      desc: () => 'Region/area names, town records, preset values, warnings and glyph string pool; internal layout below'
    },
    [BATTLE_RANK_PATCH_ID]: {
      name: 'Battle Rank screen',
      noteName: 'the Battle Rank screen',
      desc: () => `SYS 0x09 mode 0x09 digit editor, stage/tier readouts, world check and Y world-state reset; entry ${battleRankEntry.text} at +0x000`
    },
    [AUDIO_TRACKS_PATCH_ID]: {
      name: 'Audio track metadata',
      noteName: 'the Audio track metadata',
      desc: () => '45 x 5-byte entries for $0B00-$0B2C plus the interned glyph title pool; internal layout below'
    },
    [TALK_QUOTES_PATCH_ID]: {
      name: 'FRIENDLY talk quotes',
      noteName: 'the FRIENDLY talk quotes',
      desc: () => '1,536-byte sprite-class lookup table (tilesetOffset + block*2 + alt) plus 34 two-line quote streams 0x88-0xA9; internal layout below'
    }
  };

  const bank27Patches = patches.filter((patch) => Math.floor(patch.offset / BANK_WINDOW) === 0x27);
  const bank28Patches = patches.filter((patch) => Math.floor(patch.offset / BANK_WINDOW) === 0x28);
  for (const id of Object.keys(blockMeta)) {
    if (!bank27Patches.some((patch) => patch.id === id)) {
      throw new Error(`Expected bank $27 patch ${id} is missing or outside bank $27`);
    }
  }
  for (const patch of bank27Patches) {
    if (!blockMeta[patch.id]) {
      throw new Error(
        `Unrecognized bank $27 patch ${patch.id}; add it to blockMeta in tools/build-debug-en-layout.mjs`
      );
    }
  }
  for (const patch of bank28Patches) {
    if (
      patch.id !== STREAM_PATCH_ID &&
      patch.id !== TOGGLE_PATCH_ID &&
      patch.id !== WORLD_PATCH_ID &&
      patch.id !== WORLD_DATA_PATCH_ID &&
      patch.id !== BATTLE_RANK_PATCH_ID &&
      patch.id !== AUDIO_TRACKS_PATCH_ID &&
      patch.id !== TALK_QUOTES_PATCH_ID
    ) {
      throw new Error(
        `Unrecognized bank $28 patch ${patch.id}; add it to the layout map generator`
      );
    }
  }

  const blocks27 = bank27Patches
    .map((patch) => {
      const meta = blockMeta[patch.id];
      return {
        id: patch.id,
        fileStart: patch.offset,
        fileEnd: patch.end,
        len: patch.length,
        off: patch.offset - BANK27_FILE,
        name: meta.name,
        noteName: meta.noteName,
        desc: meta.desc(patch)
      };
    })
    .sort((a, b) => a.off - b.off);

  for (let i = 1; i < blocks27.length; i += 1) {
    const previous = blocks27[i - 1];
    const current = blocks27[i];
    if (previous.off + previous.len > current.off) {
      throw new Error(`Bank $27 blocks overlap: ${previous.id} and ${current.id}`);
    }
  }
  if (blocks27.length === 0 || blocks27[0].off < 0 || blocks27.at(-1).off + blocks27.at(-1).len > BANK_WINDOW) {
    throw new Error('Bank $27 blocks fall outside the 32 KB LoROM window');
  }

  const boundaryReaders = patches
    .filter((patch) => patch.id.startsWith('debug-en.boundary-reader-'))
    .sort((a, b) => a.offset - b.offset);
  const padHook = requirePatch('debug-en.pad-hook');
  const sysHook = requirePatch('debug-en.sys-hook');
  const knownHookIds = new Set([
    'debug-en.pad-hook',
    'debug-en.sys-hook',
    'debug-en.walk-hook',
    'debug-en.symbol-hook',
    'debug-en.event-hook',
    ...boundaryReaders.map((p) => p.id)
  ]);
  for (const patch of patches) {
    const bank = Math.floor(patch.offset / BANK_WINDOW);
    if (bank === 0x27 || bank === 0x28) continue;
    if (!knownHookIds.has(patch.id)) {
      throw new Error(
        `Unrecognized debug-en patch ${patch.id} outside banks $27/$28; add it to the layout map generator`
      );
    }
  }
  if (boundaryReaders.length === 0) throw new Error('No debug-en.boundary-reader-* patches found');
  for (const reader of boundaryReaders) {
    if (reader.bytes.length !== 1 || reader.bytes[0] !== 0x27) {
      throw new Error(`${reader.id} should be the single bank-byte value $27`);
    }
  }

  const triggerStubCpu24 = fileToCpu24(triggerStub.offset);
  const sysHandlerCpu24 = fileToCpu24(sysHandler.offset);
  const padTarget = jmlTarget(padHook.bytes, 'debug-en.pad-hook');
  if (padTarget !== triggerStubCpu24) {
    throw new Error(`debug-en.pad-hook points at ${cpu24(padTarget)}, expected trigger stub ${cpu24(triggerStubCpu24)}`);
  }
  const sysTarget = jmlTarget(sysHook.bytes, 'debug-en.sys-hook');
  if (sysTarget !== sysHandlerCpu24) {
    throw new Error(`debug-en.sys-hook points at ${cpu24(sysTarget)}, expected SYS handler ${cpu24(sysHandlerCpu24)}`);
  }
  const walkTarget = jmlTarget(walkHook.bytes, 'debug-en.walk-hook');
  if (walkTarget !== walkHookCpu) {
    throw new Error(`debug-en.walk-hook points at ${cpu24(walkTarget)}, expected Toggles walk stub ${cpu24(walkHookCpu)}`);
  }
  if (walkHook.length !== 8) throw new Error(`debug-en.walk-hook should be 8 bytes, got ${walkHook.length}`);
  const symbolTarget = jmlTarget(symbolHook.bytes, 'debug-en.symbol-hook');
  if (symbolTarget !== symbolHookCpu) {
    throw new Error(`debug-en.symbol-hook points at ${cpu24(symbolTarget)}, expected Toggles symbol stub ${cpu24(symbolHookCpu)}`);
  }
  if (symbolHook.length !== 4) throw new Error(`debug-en.symbol-hook should be 4 bytes, got ${symbolHook.length}`);
  const eventTarget = jmlTarget(eventHook.bytes, 'debug-en.event-hook');
  if (eventTarget !== eventHookCpu) {
    throw new Error(`debug-en.event-hook points at ${cpu24(eventTarget)}, expected Toggles event stub ${cpu24(eventHookCpu)}`);
  }
  if (eventHook.length !== 4) throw new Error(`debug-en.event-hook should be 4 bytes, got ${eventHook.length}`);

  const gaps27 = [];
  let cursor = 0;
  let previousBlock = null;
  for (const block of blocks27) {
    if (block.off > cursor) {
      gaps27.push({
        bank: 0x27,
        off: cursor,
        end: block.off - 1,
        size: block.off - cursor,
        note: `Between ${previousBlock ? previousBlock.name : 'bank start'} and ${block.name}`,
        prev: previousBlock,
        next: block
      });
    }
    cursor = block.off + block.len;
    previousBlock = block;
  }
  if (cursor < BANK_WINDOW) {
    gaps27.push({
      bank: 0x27,
      off: cursor,
      end: BANK_WINDOW - 1,
      size: BANK_WINDOW - cursor,
      note: `After ${previousBlock.name} to bank end`,
      prev: previousBlock,
      next: null
    });
  }

  const used27 = blocks27.reduce((sum, block) => sum + block.len, 0);
  const free27 = gaps27.reduce((sum, gap) => sum + gap.size, 0);
  const base27 = 0;
  if (used27 + free27 !== BANK_WINDOW) {
    throw new Error(`Bank $27 accounting mismatch: ${used27} used + ${free27} free != ${BANK_WINDOW}`);
  }
  const toggleOff = togglesPatch.offset - BANK28_FILE;
  if (toggleOff < streamEndExclusive) {
    throw new Error(
      `debug-en.toggles at bank offset 0x${hex(toggleOff)} overlaps stream payloads ending at 0x${hex(streamEndExclusive)}`
    );
  }
  const toggleEndExclusive = toggleOff + togglesPatch.length;
  if (toggleEndExclusive > BANK_WINDOW) throw new Error('debug-en.toggles does not fit bank $28');
  const worldOff = worldPatch.offset - BANK28_FILE;
  const worldDataOff = worldDataPatch.offset - BANK28_FILE;
  const battleRankOff = battleRankPatch.offset - BANK28_FILE;
  const audioTracksOff = audioTracksPatch.offset - BANK28_FILE;
  const blocks28 = [
    {
      id: STREAM_PATCH_ID,
      off: streamStart,
      len: streamsPatch.length,
      name: 'Stream payloads',
      desc: `**Stream payloads \`0x${h2(firstDebug)}-0x${h2(blobStreamIds.at(-1))}\`** (\`${STREAM_PATCH_ID}\`, ` +
        `${tone(blobStreamIds.length)} streams; per-stream directory below)`
    },
    {
      id: TOGGLE_PATCH_ID,
      off: toggleOff,
      len: togglesPatch.length,
      name: 'Toggles block',
      desc: `**Toggles block** (\`${TOGGLE_PATCH_ID}\`): SYS 0x09 mode 0x08 Walk Thru Walls / Symbol Aggro (NORMAL/PASSIVE/HUNT/FRIENDLY) screen and the ` +
        `$01 hook stubs; entry ${togglesEntry.text} at +0x000; internal layout below`
    },
    {
      id: WORLD_PATCH_ID,
      off: worldOff,
      len: worldPatch.length,
      name: worldMeta[WORLD_PATCH_ID].name,
      desc: `**${worldMeta[WORLD_PATCH_ID].name}** (\`${WORLD_PATCH_ID}\`): ${worldMeta[WORLD_PATCH_ID].desc()}`
    },
    {
      id: WORLD_DATA_PATCH_ID,
      off: worldDataOff,
      len: worldDataPatch.length,
      name: worldMeta[WORLD_DATA_PATCH_ID].name,
      desc: `**${worldMeta[WORLD_DATA_PATCH_ID].name}** (\`${WORLD_DATA_PATCH_ID}\`): ${worldMeta[WORLD_DATA_PATCH_ID].desc()}`
    },
    {
      id: BATTLE_RANK_PATCH_ID,
      off: battleRankOff,
      len: battleRankPatch.length,
      name: worldMeta[BATTLE_RANK_PATCH_ID].name,
      desc: `**${worldMeta[BATTLE_RANK_PATCH_ID].name}** (\`${BATTLE_RANK_PATCH_ID}\`): ${worldMeta[BATTLE_RANK_PATCH_ID].desc()}`
    },
    {
      id: AUDIO_TRACKS_PATCH_ID,
      off: audioTracksOff,
      len: audioTracksPatch.length,
      name: worldMeta[AUDIO_TRACKS_PATCH_ID].name,
      desc: `**${worldMeta[AUDIO_TRACKS_PATCH_ID].name}** (\`${AUDIO_TRACKS_PATCH_ID}\`): ${worldMeta[AUDIO_TRACKS_PATCH_ID].desc()}`
    },
    {
      id: TALK_QUOTES_PATCH_ID,
      off: talkQuotesOff,
      len: talkQuotesPatch.length,
      name: worldMeta[TALK_QUOTES_PATCH_ID].name,
      desc: `**${worldMeta[TALK_QUOTES_PATCH_ID].name}** (\`${TALK_QUOTES_PATCH_ID}\`): ${worldMeta[TALK_QUOTES_PATCH_ID].desc()}`
    }
  ].sort((a, b) => a.off - b.off);
  for (let i = 1; i < blocks28.length; i += 1) {
    const previous = blocks28[i - 1];
    const current = blocks28[i];
    if (previous.off + previous.len > current.off) {
      throw new Error(`Bank $28 blocks overlap: ${previous.id} and ${current.id}`);
    }
  }
  if (blocks28[0].off !== streamStart) {
    throw new Error(`First debug-en bank $28 block should start at stream payload offset 0x${h4(streamStart)}`);
  }
  const gaps28 = [];
  let cursor28 = streamStart;
  let previousBlock28 = null;
  for (const block of blocks28) {
    if (block.off > cursor28) {
      gaps28.push({
        bank: 0x28,
        off: cursor28,
        end: block.off - 1,
        size: block.off - cursor28,
        note: `Between ${previousBlock28 ? `the ${previousBlock28.name}` : 'base EN stream payloads'} and the ${block.name}`,
        prev: previousBlock28,
        next: block
      });
    }
    cursor28 = block.off + block.len;
    previousBlock28 = block;
  }
  if (cursor28 < BANK_WINDOW) {
    gaps28.push({
      bank: 0x28,
      off: cursor28,
      end: BANK_WINDOW - 1,
      size: BANK_WINDOW - cursor28,
      note: `After the ${previousBlock28.name} to bank end`,
      prev: previousBlock28,
      next: null
    });
  }
  const debug28 = blocks28.reduce((sum, block) => sum + block.len, 0);
  const base28 = baseBoundaryBytes + 2 + headerSize + basePayloadSize;
  const free28 = gaps28.reduce((sum, gap) => sum + gap.size, 0);
  if (base28 !== streamStart) {
    throw new Error(`Bank $28 base accounting mismatch: ${base28} != ${streamStart}`);
  }
  if (base28 + debug28 + free28 !== BANK_WINDOW) {
    throw new Error(`Bank $28 accounting mismatch: ${base28} base + ${debug28} debug + ${free28} free != ${BANK_WINDOW}`);
  }

  const freeRegions = [...gaps27, ...gaps28];
  const largestGap = (gaps) => gaps.reduce((best, gap) => (gap.size > best.size ? gap : best));
  const largest27 = largestGap(gaps27);
  const largest28 = largestGap(gaps28);

  assertSysHandlerParts(sysHandler.length);
  const fieldRows = buildFieldPreviewRows(fieldPreview, fileToCpu(fieldPreview.offset));
  const gaiaRows = buildGaiaPreviewRows(gaiaPreview);

  const lines = [];
  lines.push('# Debug-EN Bank $27 and Bank $28 Layout');
  lines.push('');
  lines.push('Byte-level map of the EN debug-menu ROM layout in banks `$27` and `$28`,');
  lines.push('derived from `modules/debug-en/module.json` and `tools/build-debug-menu-en.mjs`');
  lines.push('(2026-12-28 snapshot). Every range marked **FREE** is `$FF` in the pinned EN');
  lines.push('Rev 1 base ROM and is not written by the current module. All base-EN ranges are');
  lines.push('pre-existing content and are left untouched by the module.');
  lines.push('');
  lines.push('## Address model');
  lines.push('');
  lines.push('LoROM maps each 32 KB ROM bank into CPU `$8000-$FFFF`. Do not treat a bank as');
  lines.push('a 64 KB placement window.');
  lines.push('');
  lines.push('- Bank `$27`: bank offset `0x0000` = CPU `$27:8000` = file `0x138000`; bank end = CPU `$27:FFFF` = file `0x13FFFF`.');
  lines.push('- Bank `$28`: bank offset `0x0000` = CPU `$28:8000` = file `0x140000`; bank end = CPU `$28:FFFF` = file `0x147FFF`.');
  lines.push('- For either bank: file = bank file base + bank offset; CPU low 16 bits = `$8000` + bank offset.');
  lines.push('');
  lines.push('## Capacity summary');
  lines.push('');
  lines.push('| Bank | Window | Debug-EN blocks | Base EN content | Free | Largest contiguous free |');
  lines.push('|---|---:|---:|---:|---:|---|');
  lines.push(
    `| \`$27\` | ${tone(BANK_WINDOW)} | ${tone(used27)} | ${tone(base27)} | ${tone(free27)} | ` +
      `${tone(largest27.size)} bytes (\`${span(0x27, 0x8000 + largest27.off, 0x8000 + largest27.end)}\`) |`
  );
  lines.push(
    `| \`$28\` | ${tone(BANK_WINDOW)} | ${tone(debug28)} | ${tone(base28)} | ${tone(free28)} | ` +
      `${tone(largest28.size)} bytes (\`${span(0x28, 0x8000 + largest28.off, 0x8000 + largest28.end)}\`) |`
  );
  lines.push(
    `| **Total** | **${tone(BANK_WINDOW * 2)}** | **${tone(used27 + debug28)}** | **${tone(base28)}** | ` +
      `**${tone(free27 + free28)}** | |`
  );
  lines.push('');
  lines.push('Bank `$27` is completely `$FF` in the base EN ROM, so all of its non-free');
  lines.push('regions are debug-en allocations. Bank `$28` also holds the untouched base');
  lines.push('stream boundary words and base stream payloads.');
  lines.push('');
  lines.push('## Bank `$27` sequential map');
  lines.push('');
  lines.push('| Bank offset | CPU | File | Bytes | Kind | Contents |');
  lines.push('|---|---|---:|---:|---|---|');
  cursor = 0;
  for (const block of blocks27) {
    if (block.off > cursor) {
      lines.push(row27(cursor, block.off - 1, 'FREE', 'Erased-space gap (all `$FF` in base ROM)'));
    }
    lines.push(
      row27(block.off, block.off + block.len - 1, 'debug-en', `**${block.name}** (\`${block.id}\`): ${block.desc}`)
    );
    cursor = block.off + block.len;
  }
  if (cursor < BANK_WINDOW) {
    lines.push(row27(cursor, BANK_WINDOW - 1, 'FREE', 'Erased-space gap (all `$FF` in base ROM)'));
  }
  lines.push('');
  lines.push('## Bank `$28` sequential map');
  lines.push('');
  lines.push('| Bank offset | CPU | File | Bytes | Kind | Contents |');
  lines.push('|---|---|---:|---:|---|---|');
  lines.push(
    row28(
      0x0000,
      baseBoundaryBytes - 1,
      'base EN',
      `Stream boundary words \`0x00-0x${h2(BASE_STREAM_LAST)}\` (${BASE_STREAM_LAST + 1} words); ` +
        `copied unchanged into the bank \`$27\` table at \`${span(0x27, 0x8000, 0x8000 + baseBoundaryBytes - 1)}\``
    )
  );
  lines.push(
    row28(
      baseBoundaryBytes,
      baseBoundaryBytes + 1,
      'base EN',
      `Boundary word \`0x${h2(firstDebug)}\` = \`$${h4(words[firstDebug])}\`: end of base streams / start of the former free tail`
    )
  );
  lines.push(
    row28(
      headerStart,
      headerEnd,
      'base EN',
      `**Base header tail, ${tone(headerSize)} bytes non-\`$FF\`**; purpose not identified; ` +
        'not a boundary word or stream payload, untouched by debug-en, **not free**'
    )
  );
  lines.push(
    row28(
      basePayloadStart,
      streamStart - 1,
      'base EN',
      `Base EN system-stream payloads \`0x00-0x${h2(BASE_STREAM_LAST)}\` (${BASE_STREAM_LAST + 1} streams, untouched)`
    )
  );
  let cursor28Row = streamStart;
  for (const block of blocks28) {
    if (block.off > cursor28Row) {
      const size = block.off - cursor28Row;
      lines.push(
        row28(
          cursor28Row,
          block.off - 1,
          'FREE',
          `Erased-space gap (all \`$FF\` in base ROM); ${tone(size)} bytes`
        )
      );
    }
    lines.push(row28(block.off, block.off + block.len - 1, 'debug-en', block.desc));
    cursor28Row = block.off + block.len;
  }
  if (cursor28Row < BANK_WINDOW) {
    lines.push(
      row28(
        cursor28Row,
        BANK_WINDOW - 1,
        'FREE',
        `Erased-space tail (all \`$FF\` in base ROM); ${tone(BANK_WINDOW - cursor28Row)} bytes`
      )
    );
  }
  lines.push('');
  lines.push('## Free regions');
  lines.push('');
  lines.push('| CPU | File | Bytes | Position |');
  lines.push('|---|---|---:|---|');
  for (const region of freeRegions) {
    const bankFile = region.bank === 0x27 ? BANK27_FILE : BANK28_FILE;
    lines.push(
      `| \`${span(region.bank, 0x8000 + region.off, 0x8000 + region.end)}\` | ` +
        `${rng(bankFile + region.off, bankFile + region.end)} | ${tone(region.size)} | ${region.note} |`
    );
  }
  lines.push('');
  lines.push(
    `- Bank \`$27\` free subtotal: **${tone(free27)} bytes** across ${gaps27.length} gaps; ` +
      `largest contiguous gap is **${tone(largest27.size)} bytes** ` +
      `(\`${span(0x27, 0x8000 + largest27.off, 0x8000 + largest27.end)}\`, ${lowerFirst(largest27.note)}).`
  );
  lines.push(
    `- Bank \`$28\` free subtotal: **${tone(free28)} bytes** across ${gaps28.length} gaps; ` +
      `largest contiguous gap is **${tone(largest28.size)} bytes** ` +
      `(\`${span(0x28, 0x8000 + largest28.off, 0x8000 + largest28.end)}\`, ${lowerFirst(largest28.note)}).`
  );
  lines.push(`- Combined free subtotal: **${tone(free27 + free28)} bytes** (~${((free27 + free28) / 1024).toFixed(1)} KiB).`);
  lines.push(
    `- The ${tone(headerSize)} bytes at \`${span(0x28, 0x8000 + headerStart, 0x8000 + headerEnd)}\` are **not** included in free space.`
  );
  lines.push('');
  lines.push('## Internal layouts');
  lines.push('');
  lines.push(
    `### Bank \`$27\` stream boundary table (\`${span(0x27, 0x8000, 0x8000 + streamTable.length - 1)}\`, ` +
      `${tone(streamTable.length)} bytes)`
  );
  lines.push('');
  lines.push('| Block offset | CPU | Bytes | Contents |');
  lines.push('|---|---|---:|---|');
  const debugWordsStart = firstDebug * 2;
  const debugWordsEnd = lastDebug * 2 + 1;
  const endWordOffset = (lastDebug + 1) * 2;
  lines.push(
    `| \`${rng4(0x0000, baseBoundaryBytes - 1)}\` | \`${span(0x27, 0x8000, 0x8000 + baseBoundaryBytes - 1)}\` | ` +
      `${tone(baseBoundaryBytes)} | Words \`0x00-0x${h2(BASE_STREAM_LAST)}\`: base EN stream boundaries, copied unchanged |`
  );
  lines.push(
    `| \`${rng4(debugWordsStart, debugWordsEnd)}\` | \`${span(0x27, 0x8000 + debugWordsStart, 0x8000 + debugWordsEnd)}\` | ` +
      `${tone(debugWordsEnd - debugWordsStart + 1)} | Words \`0x${h2(firstDebug)}-0x${h2(lastDebug)}\`: ` +
      `${tone(streamIds.length)} debug-en stream starts |`
  );
  lines.push(
    `| \`${rng4(endWordOffset, endWordOffset + 1)}\` | \`${span(0x27, 0x8000 + endWordOffset, 0x8000 + endWordOffset + 1)}\` | ` +
      `2 | Word \`0x${h2(lastWordIndex)}\` = \`$${h4(words[lastWordIndex])}\`: end of debug-en stream payloads |`
  );
  lines.push('');
  lines.push(
    `The table is ${tone(words.length)} little-endian 16-bit words ` +
      `\`0x00-0x${h2(lastWordIndex)}\` (${tone(streamTable.length)} bytes).`
  );
  lines.push(
    `The ${numberWord(boundaryReaders.length)} bank-byte patches at ` +
      joinAnd(boundaryReaders.map((patch) => `\`${fileToCpu(patch.offset)}\``))
  );
  lines.push('redirect the boundary readers from bank `$28` to this table in bank `$27`.');
  lines.push('');
  lines.push(
    `### Debug-en stream payloads (\`${span(0x28, 0x8000 + streamStart, 0x8000 + streamEndExclusive - 1)}\`, ` +
      `${tone(streamsPatch.length)} bytes)`
  );
  lines.push('');
  lines.push('| Stream ID | Contents | Bank offset | CPU | File | Bytes |');
  lines.push('|---|---|---:|---|---|---:|');
  for (let index = 0; index < blobStreamIds.length; index += 1) {
    const id = blobStreamIds[index];
    const start = words[id];
    const end = index === blobStreamIds.length - 1 ? streamEndExclusive : words[id + 1];
    lines.push(
      `| \`0x${h2(id)}\` | ${streamNames.get(id)} | ${rng4(start, end - 1)} | ` +
        `${span(0x28, 0x8000 + start, 0x8000 + end - 1)} | ` +
        `${rng(BANK28_FILE + start, BANK28_FILE + end - 1)} | ${end - start} |`
    );
  }
  lines.push('');
  const toggleCpuLow = 0x8000 + toggleOff;
  const togglesLast = toggleOff + togglesPatch.length - 1;
  lines.push(
    `### Toggles block (\`${span(0x28, toggleCpuLow, 0x8000 + togglesLast)}\`, ` +
      `${tone(togglesPatch.length)} bytes)`
  );
  lines.push('');
  lines.push('| Block offset | CPU | Bytes | Contents |');
  lines.push('|---|---|---:|---|');
  const toggleEntryLen = togglesPatch.bytes[0] === 0x4c ? 3 : 4;
  const walkOff = walkHookCpu - toggleCpu24;
  const symbolOff = symbolHookCpu - toggleCpu24;
  const eventOff = eventHookCpu - toggleCpu24;
  const toggleRows = [
    [0, toggleEntryLen - 1, `Entry ${togglesEntry.text}`],
    [
      toggleEntryLen,
      walkOff - 1,
      'Walk Thru Walls / Symbol Aggro screen (NORMAL/PASSIVE/HUNT/FRIENDLY, SYS 0x09 mode 0x08) with local text/overlay/input helpers; state `$7F:E850-$7F:E853`'
    ],
    [walkOff, symbolOff - 1, `Walk hook stub for \`$01:8D71\` (\`${cpu24(walkHookCpu)}\`)`],
    [symbolOff, eventOff - 1, `Symbol hook stub for \`$01:C797\` (\`${cpu24(symbolHookCpu)}\`)`],
    [eventOff, togglesPatch.length - 1, `Event hook stub for \`$01:C1AD\` (\`${cpu24(eventHookCpu)}\`)`]
  ];
  let toggleExpected = 0;
  for (const [start, end, desc] of toggleRows) {
    if (start !== toggleExpected || end < start) {
      throw new Error(`Toggles internal layout is not contiguous at toggle offset 0x${hex(start)}: ${desc}`);
    }
    lines.push(
      `| \`${rng4(start, end)}\` | \`${span(0x28, toggleCpuLow + start, toggleCpuLow + end)}\` | ` +
        `${tone(end - start + 1)} | ${desc} |`
    );
    toggleExpected = end + 1;
  }
  if (toggleExpected !== togglesPatch.length) {
    throw new Error(`Toggles internal layout ends at 0x${hex(toggleExpected)}, expected 0x${hex(togglesPatch.length)}`);
  }
  lines.push('');
  const gaiaCpuLow = 0x8000 + gaiaPreview.offset - BANK27_FILE;
  lines.push(
    `### Gaia preview data (\`${span(0x27, gaiaCpuLow, gaiaCpuLow + gaiaPreview.length - 1)}\`, ` +
      `${tone(gaiaPreview.length)} bytes)`
  );
  lines.push('');
  lines.push('| Block offset | CPU | Bytes | Contents |');
  lines.push('|---|---|---:|---|');
  for (const row of gaiaRows) {
    const end = row.offset + row.size - 1;
    lines.push(
      `| \`${rng4(row.offset, end)}\` | \`${span(0x27, gaiaCpuLow + row.offset, gaiaCpuLow + end)}\` | ` +
        `${tone(row.size)} | ${row.desc} |`
    );
  }
  lines.push('');
  const worldCpuLow = 0x8000 + worldOff;
  lines.push(
    `### World Unlocks code (\`${span(0x28, worldCpuLow, worldCpuLow + worldPatch.length - 1)}\`, ` +
      `${tone(worldPatch.length)} bytes)`
  );
  lines.push('');
  lines.push('| Block offset | CPU | Bytes | Contents |');
  lines.push('|---|---|---:|---|');
  lines.push(
    `| \`${rng4(0x0000, worldPatch.length - 1)}\` | ` +
      `\`${span(0x28, worldCpuLow, worldCpuLow + worldPatch.length - 1)}\` | ` +
      `${tone(worldPatch.length)} | SYS 0x0E World Map setup page (region/entry labels, counts, locked/empty/bad-entry guards), ` +
      'World Unlocks region/area bitfield editor, mode-filtered safe/all/none preset screen, and bank-$28 text/overlay/input helpers |'
  );
  lines.push('');
  const worldDataCpuLow = 0x8000 + worldDataOff;
  lines.push(
    `### World Unlocks data (\`${span(0x28, worldDataCpuLow, worldDataCpuLow + worldDataPatch.length - 1)}\`, ` +
      `${tone(worldDataPatch.length)} bytes)`
  );
  lines.push('');
  lines.push('| Block offset | CPU | Bytes | Contents |');
  lines.push('|---|---|---:|---|');
  const worldDataRows = [
    [WORLD_DATA_LAYOUT.regionNamePtrs, 16 * 2, '16 region name pointers (offsets relative to World Unlocks data)'],
    [WORLD_DATA_LAYOUT.regionWarningPtrs, 16 * 2, '16 region warning pointers (0 = none)'],
    [WORLD_DATA_LAYOUT.regionRecordCounts, 16, 'Town record counts for regions 0-15'],
    [WORLD_DATA_LAYOUT.records, 16 * 8 * 4, '16 x 8 town records: flag nibble, mask, 16-bit name pointer'],
    [WORLD_DATA_LAYOUT.areaBitNamePtrs, 10 * 8 * 2, '80 area-bit name pointers (10 bytes x 8 bits)'],
    [WORLD_DATA_LAYOUT.areaBitWarningPtrs, 10 * 8 * 2, '80 area-bit warning pointers (0 = none)'],
    [WORLD_DATA_LAYOUT.regionPresetValues, 6, 'Safe/all/none region preset words ($FB1F/$FF1F/$0000)'],
    [WORLD_DATA_LAYOUT.areaPresetValues, 30, 'Safe/all/none area preset byte sets (10 bytes each)'],
    [WORLD_DATA_LAYOUT.presetNamePtrs, 6 * 2, 'Six preset name pointers'],
    [WORLD_DATA_LAYOUT.bitMasks, 8, 'Bit masks 1,2,4,8,16,32,64,128'],
    [WORLD_DATA_LAYOUT.poolStart, worldDataPatch.length - WORLD_DATA_LAYOUT.poolStart, 'Interned $FF-terminated glyph string pool']
  ];
  let worldDataExpected = 0;
  for (const [start, size, desc] of worldDataRows) {
    if (start !== worldDataExpected || size < 0) {
      throw new Error(`World Unlocks data internal layout is not contiguous at offset 0x${hex(start)}: ${desc}`);
    }
    const end = start + size - 1;
    lines.push(
      `| \`${rng4(start, end)}\` | \`${span(0x28, worldDataCpuLow + start, worldDataCpuLow + end)}\` | ` +
        `${tone(size)} | ${desc} |`
    );
    worldDataExpected = end + 1;
  }
  if (worldDataExpected !== worldDataPatch.length) {
    throw new Error(`World Unlocks data internal layout ends at 0x${hex(worldDataExpected)}, expected 0x${hex(worldDataPatch.length)}`);
  }
  lines.push('');
  const battleRankCpuLow = 0x8000 + battleRankOff;
  lines.push(
    `### Battle Rank screen (\`${span(0x28, battleRankCpuLow, battleRankCpuLow + battleRankPatch.length - 1)}\`, ` +
      `${tone(battleRankPatch.length)} bytes)`
  );
  lines.push('');
  lines.push('| Block offset | CPU | Bytes | Contents |');
  lines.push('|---|---|---:|---|');
  lines.push(
    `| \`${rng4(0x0000, battleRankPatch.length - 1)}\` | ` +
      `\`${span(0x28, battleRankCpuLow, battleRankCpuLow + battleRankPatch.length - 1)}\` | ` +
      `${tone(battleRankPatch.length)} | SYS 0x09 mode 0x09 Battle Rank editor (four decimal digits for $7E:1125-$7E:1126 clamped to 0-9998), stage/tier readouts, ` +
      'X safe world check through event script $16, Y world-state reset rebuilding $7E:10BD-$10EC from the $1C:F0A0 records, A save / B cancel, and bank-$28 text/overlay/input helpers |'
  );
  lines.push('');
  const audioTracksCpuLow = 0x8000 + audioTracksOff;
  lines.push(
    `### Audio track metadata (\`${span(0x28, audioTracksCpuLow, audioTracksCpuLow + audioTracksPatch.length - 1)}\`, ` +
      `${tone(audioTracksPatch.length)} bytes)`
  );
  lines.push('');
  lines.push('| Block offset | CPU | Bytes | Contents |');
  lines.push('|---|---|---:|---|');
  const audioEntriesSize = AUDIO_TRACKS_LAYOUT.trackCount * AUDIO_TRACKS_LAYOUT.entryBytes;
  const audioRows = [
    [0, audioEntriesSize, `${AUDIO_TRACKS_LAYOUT.trackCount} x 5-byte entries for $0B00-$0B2C (album-track byte 0=none, LE16 line 1 pointer, LE16 line 2 pointer)`],
    [AUDIO_TRACKS_LAYOUT.stringsOffset, audioTracksPatch.length - AUDIO_TRACKS_LAYOUT.stringsOffset, 'Interned $FF-terminated glyph title pool (up to 26 glyphs per line, two lines per track)']
  ];
  let audioExpected = 0;
  for (const [start, size, desc] of audioRows) {
    if (start !== audioExpected || size < 0) {
      throw new Error(`Audio track metadata internal layout is not contiguous at offset 0x${hex(start)}: ${desc}`);
    }
    const end = start + size - 1;
    lines.push(
      `| \`${rng4(start, end)}\` | \`${span(0x28, audioTracksCpuLow + start, audioTracksCpuLow + end)}\` | ` +
        `${tone(size)} | ${desc} |`
    );
    audioExpected = end + 1;
  }
  if (audioExpected !== audioTracksPatch.length) {
    throw new Error(`Audio track metadata internal layout ends at 0x${hex(audioExpected)}, expected 0x${hex(audioTracksPatch.length)}`);
  }
  lines.push('');
  const talkQuotesCpuLow = 0x8000 + talkQuotesOff;
  lines.push(
    `### FRIENDLY talk quotes (\`${span(0x28, talkQuotesCpuLow, talkQuotesCpuLow + talkQuotesPatch.length - 1)}\`, ` +
      `${tone(talkQuotesPatch.length)} bytes)`
  );
  lines.push('');
  lines.push('| Block offset | CPU | Bytes | Contents |');
  lines.push('|---|---|---:|---|');
  const talkRows = [[
    0,
    talkTableBytes,
    '1,536-byte sprite-class lookup table indexed by tilesetOffset + block*2 + alt (32 object sets x 24 blocks x 2; byte = stream id 0x88 + sprite-class index 0-32, fallback 0xA9)'
  ]];
  for (let index = 0; index < quoteStreamIds.length; index += 1) {
    const id = quoteStreamIds[index];
    const start = words[id] - talkQuotesOff;
    const endExclusive = words[id + 1] - talkQuotesOff;
    const streamIndex = id - quoteBase;
    const linesText = TALK_QUOTE_TEXTS[streamIndex]?.join(' / ');
    if (!linesText) throw new Error(`Missing TALK_QUOTE_TEXTS entry for stream index ${streamIndex}`);
    const label = TALK_QUOTE_LABELS[streamIndex];
    if (!label) throw new Error(`Missing TALK_QUOTE_LABELS entry for stream index ${streamIndex}`);
    talkRows.push([
      start,
      endExclusive - start,
      `Stream \`0x${h2(id)}\` (${label}): ${linesText} (two lines, TextCmd_HalfLine + TextCmd_End)`
    ]);
  }
  let talkExpected = 0;
  for (const [start, size, desc] of talkRows) {
    if (start !== talkExpected || size <= 0) {
      throw new Error(`FRIENDLY talk quotes internal layout is not contiguous at offset 0x${hex(start)}: ${desc}`);
    }
    const end = start + size - 1;
    lines.push(
      `| \`${rng4(start, end)}\` | \`${span(0x28, talkQuotesCpuLow + start, talkQuotesCpuLow + end)}\` | ` +
        `${tone(size)} | ${desc} |`
    );
    talkExpected = end + 1;
  }
  if (talkExpected !== talkQuotesPatch.length) {
    throw new Error(`FRIENDLY talk quotes internal layout ends at 0x${hex(talkExpected)}, expected 0x${hex(talkQuotesPatch.length)}`);
  }
  lines.push('');
  const handlerOff = sysHandler.offset - BANK27_FILE;
  const handlerCpuLow = 0x8000 + handlerOff;
  lines.push(
    `### SYS handler (\`${span(0x27, handlerCpuLow, handlerCpuLow + sysHandler.length - 1)}\`, ` +
      `${tone(sysHandler.length)} bytes)`
  );
  lines.push('');
  lines.push('| Handler offset | CPU | Bytes | Contents |');
  lines.push('|---|---|---:|---|');
  for (const [start, end, desc] of SYS_HANDLER_PARTS) {
    lines.push(
      `| \`${rng4(start, end)}\` | \`${span(0x27, handlerCpuLow + start, handlerCpuLow + end)}\` | ` +
        `${tone(end - start + 1)} | ${desc} |`
    );
  }
  lines.push('');
  const fieldOff = fieldPreview.offset - BANK27_FILE;
  const fieldCpuLow = 0x8000 + fieldOff;
  lines.push(
    `### Field preview data (\`${span(0x27, fieldCpuLow, fieldCpuLow + fieldPreview.length - 1)}\`, ` +
      `${tone(fieldPreview.length)} bytes)`
  );
  lines.push('');
  lines.push('| Block offset | CPU | Bytes | Contents |');
  lines.push('|---|---|---:|---|');
  for (const row of fieldRows) {
    const end = row.offset + row.size - 1;
    lines.push(
      `| \`${rng4(row.offset, end)}\` | \`${span(0x27, fieldCpuLow + row.offset, fieldCpuLow + end)}\` | ` +
        `${tone(row.size)} | ${row.desc} |`
    );
  }
  lines.push('');
  lines.push('## Entry points and hooks');
  lines.push('');
  lines.push('| Location | Bytes | Reference |');
  lines.push('|---|---:|---|');
  const padExtra = padHook.length >= 5 && padHook.bytes[4] === 0xea ? ' + `NOP`' : '';
  lines.push(
    `| \`${fileToCpu(padHook.offset)}\` | ${padHook.length} | Field pad hook: \`JML ${cpu24(padTarget)}\`${padExtra} (trigger stub) |`
  );
  lines.push(
    `| \`${fileToCpu(sysHook.offset)}\` | ${sysHook.length} | \`TextSys_Nop\` hook: \`JML ${cpu24(sysTarget)}\` (SYS handler) |`
  );
  const walkExtra = walkHook.bytes.length > 4 && walkHook.bytes[4] === 0xea ? ' + 4 `NOP`' : '';
  lines.push(
    `| \`${fileToCpu(walkHook.offset)}\` | ${walkHook.length} | \`PartyStepCheck\` hook: \`JML ${cpu24(walkTarget)}\`${walkExtra} (Toggles walk stub) |`
  );
  lines.push(
    `| \`${fileToCpu(symbolHook.offset)}\` | ${symbolHook.length} | \`NpcPath_Random\` hook: \`JML ${cpu24(symbolTarget)}\` (Toggles symbol stub) |`
  );
  lines.push(
    `| \`${fileToCpu(eventHook.offset)}\` | ${eventHook.length} | \`FieldEventStart\` hook: \`JML ${cpu24(eventTarget)}\` (Toggles event stub) |`
  );
  for (const reader of boundaryReaders) {
    lines.push(
      `| \`${fileToCpu(reader.offset)}\` | ${reader.length} | Boundary reader bank byte changed ` +
        `\`$28\` -> \`$${h2(reader.bytes[0])}\` |`
    );
  }
  const handlerStartCpu = fileToCpu(sysHandler.offset);
  const handlerJmls = jmlInstructions(sysHandler.bytes);
  const dispatchHooks = [
    { id: 'debug-en.money-editor', sys: '0x53' },
    { id: 'debug-en.magic-editor', sys: '0x09 mode 0x07' },
    { id: 'debug-en.magic-preview', sys: '0x5A' },
    { id: 'debug-en.party-editor', sys: '0x09 mode 0x06' },
    { id: TOGGLE_PATCH_ID, sys: '0x09 mode 0x08' },
    { id: BATTLE_RANK_PATCH_ID, sys: '0x09 mode 0x09' },
    { id: WORLD_PATCH_ID, sys: '0x0E' }
  ];
  for (const hook of dispatchHooks) {
    const targetPatch = requirePatch(hook.id);
    const targetCpu = fileToCpu24(targetPatch.offset);
    const hits = handlerJmls.filter((entry) => entry.target === targetCpu);
    if (hits.length !== 1) {
      throw new Error(
        `Expected one JML from debug-en.sys-handler to ${hook.id} (${cpu24(targetCpu)}), found ${hits.length}`
      );
    }
    const targetBlock = blocks27.find((block) => block.id === hook.id) ?? blocks28.find((block) => block.id === hook.id);
    lines.push(
      `| \`${handlerStartCpu}\` SYS \`${hook.sys}\` dispatch | 4 | \`JML ${cpu24(targetCpu)}\` (${targetBlock.name}) |`
    );
  }
  lines.push('');
  lines.push('## Placement notes');
  lines.push('');
  const secondLargest = [...gaps27].sort((a, b) => b.size - a.size)[1];
  if (!secondLargest) throw new Error('Expected at least two free gaps in bank $27');
  const gapPlace = (gap) => {
    if (gap.prev && gap.next) return `between the ${gap.prev.noteName} and the ${gap.next.noteName}`;
    if (gap.next) return `before the ${gap.next.noteName} from the bank start`;
    return `after ${gap.prev.noteName} to the bank end`;
  };
  lines.push(`- Bank \`$27\` free gaps are fragmented. The largest is ${tone(largest27.size)} bytes ${gapPlace(largest27)};`);
  lines.push(`  the second largest is ${tone(secondLargest.size)} bytes ${gapPlace(secondLargest)}. New blocks in bank \`$27\` must fit`);
  lines.push('  one of the listed gaps or move an existing block.');
  const bank28Tail = gaps28.find((gap) => gap.next === null);
  lines.push(
    `- Bank \`$28\` has ${tone(gaps28.length)} free regions totaling ${tone(free28)} bytes: ` +
      joinAnd(
        gaps28.map(
          (gap) =>
            `${tone(gap.size)} bytes \`${span(0x28, 0x8000 + gap.off, 0x8000 + gap.end)}\` (${lowerFirst(gap.note)})`
        )
      ) +
      '.'
  );
  lines.push(
    `  Stream IDs \`0x${h2(firstDebug)}-0x${h2(blobStreamIds.at(-1))}\` live in the main stream payloads at ` +
      `\`${cpuLow(0x28, 0x8000 + streamStart)}\` and IDs \`0x${h2(quoteBase)}-0x${h2(lastDebug)}\` in the FRIENDLY talk quote block;`
  );
  lines.push('  stream IDs beyond that would need a larger boundary table and space in the free tail;');
  lines.push(
    `  the largest free area is the ${tone(bank28Tail.size)}-byte tail from ` +
      `\`${cpuLow(0x28, 0x8000 + bank28Tail.off)}\` to \`${cpuLow(0x28, 0x8000 + bank28Tail.end)}\`.`
  );
  lines.push(`- The ${tone(headerSize)} bytes at \`${span(0x28, 0x8000 + headerStart, 0x8000 + headerEnd)}\` are non-\`$FF\` base data in the pinned EN`);
  lines.push('  ROM. They are not boundary words or stream payloads and are not free space.');
  lines.push(
    `- The base bank-\`$28\` boundary table at \`${span(0x28, 0x8000, 0x8000 + baseBoundaryBytes + 1)}\` remains in the ROM;`
  );
  lines.push(`  debug-en readers use the copy at \`${span(0x27, 0x8000, 0x8000 + streamTable.length - 1)}\` instead.`);
  lines.push('');

  const markdown = `${lines.join('\n')}\n`;
  const summary = {
    module: 'modules/debug-en/module.json',
    banks: {
      '0x27': { debug: used27, base: base27, free: free27, largestFree: largest27.size },
      '0x28': { debug: debug28, base: base28, free: free28, largestFree: largest28.size }
    },
    total: {
      debug: used27 + debug28,
      base: base27 + base28,
      free: free27 + free28
    },
    streams: streamIds.length
  };
  return { markdown, summary };
}

function loadLayout() {
  if (!existsSync(DEBUG_EN_MODULE_PATH)) throw new Error(`Missing ${DEBUG_EN_MODULE_PATH}`);
  return buildDebugEnLayout(JSON.parse(readFileSync(DEBUG_EN_MODULE_PATH, 'utf8')));
}

function main() {
  const args = process.argv.slice(2);
  const write = args.includes('--write');
  const check = args.includes('--check');
  const built = loadLayout();

  if (write) {
    writeText(DEBUG_EN_LAYOUT_PATH, built.markdown);
    console.log(
      `Wrote data/references/rs1-debug-en-layout.md (${built.summary.streams} streams, ` +
        `${tone(built.summary.total.free)} free bytes).`
    );
  }
  if (check) {
    if (!existsSync(DEBUG_EN_LAYOUT_PATH)) {
      throw new Error('Missing data/references/rs1-debug-en-layout.md; run node tools/build-debug-en-layout.mjs --write');
    }
    const current = readFileSync(DEBUG_EN_LAYOUT_PATH, 'utf8').replace(/\r\n/g, '\n');
    if (current !== built.markdown) {
      throw new Error(
        'data/references/rs1-debug-en-layout.md is out of date with modules/debug-en/module.json; ' +
          'run node tools/build-debug-en-layout.mjs --write'
      );
    }
    console.log('rs1-debug-en-layout.md matches the debug-en module layout.');
  }
  if (!write && !check) {
    console.log(JSON.stringify(built.summary, null, 2));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

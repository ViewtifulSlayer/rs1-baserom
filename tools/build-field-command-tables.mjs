#!/usr/bin/env node
/**
 * Build data/references/rs1-field-command-tables.md from the verified RS1
 * field-command dispatch table and the tables its handlers index.
 *
 * Read-only inputs (JP v1.1 by default, verified byte-identical in EN where used):
 *   - field_command_kinds: 16 words at $01:BE8C (file 0xBE8C), indexed by
 *     ($7E:15F1 & 0x0F) from FieldCommandDispatch ($01:BEAC).
 *   - reward byte table: 256 bytes at $1D:FAC0 (file 0xEFAC0), indexed by the
 *     low byte of commands $0900-$09FF and $0A00-$0AFF.
 *   - audio sequence pointers: 45 x 3-byte entries + 19 zero entries at
 *     $04:C800 (file 0x24800); SoundCommandRun indexes it by 3 * low byte.
 *   - city overlay table: 32 x 3-byte entries at $09:BC00 (file 0x4BC00).
 *   - event-battle records: 128 x 6-byte records at $09:AC00 (file 0x4AC00),
 *     indexed by ((low byte) - 0x80) * 6 for commands $0E80-$0EFF.
 *   - shop stock: 64 x 4 item-id bytes at $09:AF00 (file 0x4AF00), indexed by
 *     low byte for commands $0C00-$0C3F; prices are 320 little-endian words at
 *     $1D:F840 (file 0xEF840), indexed by item id.
 *   - magic-shop names: 10-byte name slots 256-383 at $1C:D420 (file 0xE5420),
 *     decoded in data/jp/item-technique-names.json; prices are 80 words at
 *     $1D:FA20 (file 0xEFA20); spell records are 80 x 12 bytes at $1D:E180
 *     (file 0xEE180).
 *   - item names: data/jp/item-technique-names.json slots[].en.
 *
 * Usage:
 *   node tools/build-field-command-tables.mjs --write
 *   node tools/build-field-command-tables.mjs --check
 *   node tools/build-field-command-tables.mjs
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, parseArgs, writeText } from '../src/lib/io.mjs';
import { loadTarget } from '../src/lib/rom.mjs';
import { buildWarpTables, loadAreaNames, loadGaiaGroups, loadWarpLabels } from './build-warp-tables.mjs';

export const FIELD_COMMAND_TABLES_PATH = join(ROOT, 'data', 'references', 'rs1-field-command-tables.md');

export const FIELD_COMMAND_KINDS_FILE_OFFSET = 0xbe8c;
export const REWARD_TABLE_FILE_OFFSET = 0xefac0;
export const AUDIO_POINTERS_FILE_OFFSET = 0x24800;
export const CITY_OVERLAY_TABLE_FILE_OFFSET = 0x4bc00;
export const EVENT_BATTLE_TABLE_FILE_OFFSET = 0x4ac00;
export const SHOP_TABLE_FILE_OFFSET = 0x4af00;
export const SHOP_PRICE_TABLE_FILE_OFFSET = 0xef840;
export const MAGIC_NAME_TABLE_FILE_OFFSET = 0xe5420;
export const MAGIC_PRICE_TABLE_FILE_OFFSET = 0xefa20;
export const MAGIC_SPELL_RECORD_FILE_OFFSET = 0xee180;
export const ITEM_NAMES_PATH = join(ROOT, 'data', 'jp', 'item-technique-names.json');

export const REWARD_TABLE_COUNT = 0x100;
export const AUDIO_SEQUENCE_COUNT = 45;
export const CITY_OVERLAY_COUNT = 32;
export const EVENT_BATTLE_COUNT = 128;
export const SHOP_COUNT = 0x40;
export const SHOP_ITEM_SLOTS = 4;
export const SHOP_PRICE_COUNT = 320;
export const MAGIC_SCHOOL_COUNT = 10;
export const MAGIC_SLOTS_PER_SCHOOL = 8;
export const MAGIC_NAME_SLOT_BASE = 256;
export const MAGIC_NAME_SLOT_COUNT = 16 * MAGIC_SLOTS_PER_SCHOOL;
export const MAGIC_PRICE_COUNT = MAGIC_SCHOOL_COUNT * MAGIC_SLOTS_PER_SCHOOL;
export const MAGIC_SPELL_RECORD_COUNT = MAGIC_SCHOOL_COUNT * MAGIC_SLOTS_PER_SCHOOL;
export const MAGIC_SPELL_RECORD_SIZE = 12;
export const MAGIC_SHOP_FIRST_LOW = 0x40;
export const MAGIC_SHOP_ADVANCED_LOW = 0x50;
export const MAGIC_SHOP_LAST_LOW = 0x5f;
export const MAGIC_SCHOOL_NAMES = [
  'Fire',
  'Water',
  'Earth',
  'Wind',
  'Light',
  'Dark',
  'Evil',
  'Spirit',
  'Sorcery',
  'Mirage'
];

const EXPECTED_HANDLERS = [
  { kind: 0, handler: 0xc0c4, name: 'FieldCmd_Kind0to3' },
  { kind: 1, handler: 0xc0c4, name: 'FieldCmd_Kind0to3' },
  { kind: 2, handler: 0xc0c4, name: 'FieldCmd_Kind0to3' },
  { kind: 3, handler: 0xc0c4, name: 'FieldCmd_Kind0to3' },
  { kind: 4, handler: 0xbef7, name: 'FieldCmd_Field4' },
  { kind: 5, handler: 0xbad6, name: 'FieldCmd_Map' },
  { kind: 6, handler: 0xbad6, name: 'FieldCmd_Map' },
  { kind: 7, handler: 0xbad6, name: 'FieldCmd_Map' },
  { kind: 8, handler: 0xbad6, name: 'FieldCmd_Map' },
  { kind: 9, handler: 0xc0ff, name: 'FieldCmd_Event' },
  { kind: 10, handler: 0xc0ff, name: 'FieldCmd_Event' },
  { kind: 11, handler: 0xc0aa, name: 'FieldCmd_Sound' },
  { kind: 12, handler: 0xc0ff, name: 'FieldCmd_Event' },
  { kind: 13, handler: 0xbecc, name: 'FieldCmd_WorldBrowser' },
  { kind: 14, handler: 0xc11a, name: 'FieldCmd_Tint' },
  { kind: 15, handler: 0xbefc, name: 'FieldCmd_Sub' }
];

const CLASS_SUMMARIES = [
  'RunTextStream_Far with X = full 16-bit word (system text-stream id 0-1023).',
  'RunTextStream_Far with X = full 16-bit word (system text-stream id 0-1023).',
  'RunTextStream_Far with X = full 16-bit word (system text-stream id 0-1023).',
  'RunTextStream_Far with X = full 16-bit word (system text-stream id 0-1023).',
  'Ignores the low byte; FieldMapReload (tiles, palettes, map, sprites, fade in).',
  'FieldCmd_Map: map_entrances index (word - $0500) * 4; $08FE/$08FF are previous-map sentinels.',
  'FieldCmd_Map: map_entrances index (word - $0500) * 4; $08FE/$08FF are previous-map sentinels.',
  'FieldCmd_Map: map_entrances index (word - $0500) * 4; $08FE/$08FF are previous-map sentinels.',
  'FieldCmd_Map: map_entrances index (word - $0500) * 4; $08FE/$08FF are previous-map sentinels.',
  'Event script 9 (event_script_table[9]): reward byte $1D:FAC0[low] is an item id; sets bit low in $10FD-$111C.',
  'Event script 10 (event_script_table[10]): reward byte $1D:FAC0[low]; bit 7 clear = gold byte*20, bit 7 set = jewels byte&$7F.',
  'FieldCmd_Sound: $1700=1, $1701=low, $1702=$11, $1703=$F8 -> SoundCommandFar.',
  'Event script 12 (event_script_table[12]): city overlay dispatcher; eight special checks, $78-$7F use the $09:BC00 table, all other values fall through to $0FF1.',
  'FieldCmd_WorldBrowser: world-map picker; low nibble = region, high nibble = starting entry; confirm stores the chosen word in $15F0-$15F1 and sets $15F2=1.',
  'FieldCmd_Tint: clears $15F2; $80 bit $40 -> FieldReloadAfterEvent, else EventScriptRun($0E) runs the event-battle pool at $1D:8050 (0E00-0E7F normal battles; 0E80-0EFF event-battle records).',
  'FieldCmd_Sub: low-byte high nibble picks field_sub_handlers; low nibble is its parameter.'
];

export const CITY_OVERLAY_BRANCHES = [
  {
    order: 1,
    special: 'F8',
    check: 'low == $F8',
    handler: 'BE9B',
    action: 'Clears $10BC, stores $13:F2 = low and runs pool job $035A; if $10BC == 1 ends, otherwise continues at $1D:BEB4: $13:F7 = $0ED4..$0ED7 through $1D:807C/$D7DA/$D390, pool jobs $0375 (twice), $021A and $0238, then $1D:D719.'
  },
  {
    order: 2,
    special: 'FD',
    check: 'low == $FD',
    handler: 'BF2C',
    action: 'Clears $10BC, stores $13:F2 = low and runs pool job $0396; if $10BC == 1 ends, otherwise $13:F7 = $0EC1 through $1D:807C/$D7DA/$D390, calls $01:800B, runs pool job $017E, $13:F7 = $0EC2 + (($10C8 & $04) >> 2) through the same sequence, runs pool job $00EF and calls $01:800B.'
  },
  {
    order: 3,
    special: '2C',
    check: 'low == $2C',
    handler: 'C031',
    action: 'Clears $10BC, stores $13:F2 = low and runs pool job $02EE; if $10BC == 1 jumps to $1D:BA8D, otherwise $13:F7 = $0E9B through $1D:807C/$D7DA/$D390, calls $01:800B and runs pool job $008C.'
  },
  {
    order: 4,
    special: 'F0',
    check: 'low == $F0',
    handler: 'C46D',
    action: 'Runs pool job $03D9, sets $13:B8 = $20 and loads $13:B7 from $7E:1635; if $13:B7 > 0 ends. Otherwise loads $13:B7 from $7E:1634: $02 ends, $00 jumps to $1D:C1C3, and other values run pool job $03DA.'
  },
  {
    order: 5,
    special: 'F4',
    check: 'low == $F4',
    handler: 'C4C0',
    action: 'Runs pool job $0323; if $10BC == 0 jumps to $1D:C1C3, otherwise ends.'
  },
  {
    order: 6,
    special: '40',
    check: 'low < $40',
    handler: 'BA8D',
    action: 'Runs pool job $0101, sets $13:B8 = $20 and loads $13:B7 from $7E:1635; if $13:B7 != 0 ends. Otherwise continues at $1D:BAA8, loading $13:B7 from $7E:1634: $00 -> $1D:BAC6, $01 -> $1D:BBE8, other -> pool job $00FF.'
  },
  {
    order: 7,
    special: '60',
    check: 'low < $60',
    handler: 'C1C3',
    action: 'Default overlay path: clears $10BC, stores $13:F2 = low, masks $13:B6 to its low nibble and pairs it with $13:D6 = B6+1 (B6-1 when B6 is odd), builds the $13:00/$13:02 values as byte*$100+$3F, runs pool job $0106, then tests $10BC: $00 ends, nonzero continues at $1D:C20E.'
  },
  {
    order: 8,
    special: '80',
    check: 'low >= $80',
    handler: 'BD77',
    action: 'Event-battle path: clears $10BC/$10B5, saves $13:F2 = low and runs record word +0 at $09:AC00 + (low-$80)*6 via $1D:BE19; if $10BC == 1 ends. Otherwise $13:F7 = low+$0E00, runs $1D:D4FD when $10BC == 2, runs $1D:807C, then words +2/+4 via $1D:BE19 with the $1D:D7DA/$D390/$D51F/$01:800B branches, finishing through $1D:BDF0.'
  }
];

export const FIELD_SUB_HANDLERS = [
  { high: 0, name: 'FieldSub_Group0', note: '01 party path; 04/05 facing speed bit 6 + LeaderDraw; 0B face party; 0C face restore' },
  { high: 1, name: 'FieldSub_PartyStep', note: 'params 1-8 build path bytes 11,param,00 at $7E:A300' },
  { high: 2, name: 'FieldSub_PartyStep', note: 'params 1-8 build path bytes 11,param,00 at $7E:A300' },
  { high: 3, name: 'FieldSub_PartyStep', note: 'params 1-8 build path bytes 11,param,00 at $7E:A300' },
  { high: 4, name: 'FieldSub_PartyStep', note: 'params 1-8 build path bytes 11,param,00 at $7E:A300' },
  { high: 5, name: 'FieldSub_PartyStep', note: 'params 1-8 build path bytes 11,param,00 at $7E:A300' },
  { high: 6, name: 'FieldSub_PartyStep', note: 'params 1-8 build path bytes 11,param,00 at $7E:A300' },
  { high: 7, name: 'FieldSub_PartyStep', note: 'params 1-8 build path bytes 11,param,00 at $7E:A300' },
  { high: 8, name: 'FieldSub_PartyStep', note: 'params 1-8 build path bytes 11,param,00 at $7E:A300' },
  { high: 9, name: 'FieldSub_Vehicle', note: 'param 0 = dismount (0F90); other params set $10FC/$10FB low nibble and step forward' },
  { high: 10, name: 'FieldSub_Nop', note: 'no-op' },
  { high: 11, name: 'FieldSub_Nop', note: 'no-op' },
  { high: 12, name: 'FieldSub_PartySpeed', note: 'low 2 bits choose facing-speed mode in $11A0' },
  { high: 13, name: 'FieldSub_Nop', note: 'no-op' },
  { high: 14, name: 'FieldSub_Tint', note: 'E2 TintOff; E3 TintAddFadeIn; E4/E5 TintSubNow' },
  { high: 15, name: 'FieldSub_ScreenEffect', note: 'F0/F1 FadeIn/Out; F2-F5 tint fade out/in; F8/F9 MosaicIn/Out; FA/FB $11AD bit 7; FE MosaicDarken; FF FlashWhite when $180D=$FF' }
];

function readU16(data, offset, label) {
  if (offset < 0 || offset + 1 >= data.length) {
    throw new Error(`${label} at ROM offset 0x${offset.toString(16)} is outside the ${data.length}-byte image.`);
  }
  return data[offset] | (data[offset + 1] << 8);
}

function readU24(data, offset, label) {
  if (offset < 0 || offset + 2 >= data.length) {
    throw new Error(`${label} at ROM offset 0x${offset.toString(16)} is outside the ${data.length}-byte image.`);
  }
  return data[offset] | (data[offset + 1] << 8) | (data[offset + 2] << 16);
}

function hex(value, width) {
  return value.toString(16).toUpperCase().padStart(width, '0');
}

function wordHex(value) {
  return hex(value, 4);
}

function byteHex(value) {
  return hex(value, 2);
}

export function fieldCommandKindTable(data) {
  return EXPECTED_HANDLERS.map((entry) => {
    const actual = readU16(data, FIELD_COMMAND_KINDS_FILE_OFFSET + entry.kind * 2, `field_command_kinds[${entry.kind}]`);
    if (actual !== entry.handler) {
      throw new Error(
        `field_command_kinds[0x${entry.kind.toString(16)}] is 0x${wordHex(actual)}, expected 0x${wordHex(entry.handler)} (${entry.name})`
      );
    }
    return { ...entry };
  });
}

export function rewardTable(data) {
  const bytes = [];
  for (let index = 0; index < REWARD_TABLE_COUNT; index += 1) {
    const offset = REWARD_TABLE_FILE_OFFSET + index;
    const raw = data[offset];
    if (raw === undefined) throw new Error(`Reward table byte ${index} is outside the ROM image.`);
    const flagByte = 0x10fd + (index >> 3);
    const flagBit = index & 7;
    if (raw & 0x80) {
      bytes.push({
        index,
        raw,
        itemId: raw,
        gold: null,
        jewels: raw & 0x7f,
        flagByte,
        flagBit
      });
    } else {
      bytes.push({
        index,
        raw,
        itemId: raw,
        gold: raw * 20,
        jewels: null,
        flagByte,
        flagBit
      });
    }
  }
  return bytes;
}

export function audioPointerTable(data) {
  const rows = [];
  for (let index = 0; index < 0x80; index += 1) {
    const offset = AUDIO_POINTERS_FILE_OFFSET + index * 3;
    const pointer = readU24(data, offset, `audio sequence pointer ${index}`);
    let kind;
    if (index < AUDIO_SEQUENCE_COUNT) {
      if (pointer === 0) throw new Error(`Audio sequence pointer ${index} is zero.`);
      kind = 'sequence';
    } else if (index < 0x40) {
      if (pointer !== 0) throw new Error(`Audio zero entry ${index} is nonzero.`);
      kind = 'none';
    } else {
      kind = 'out-of-bounds';
    }
    rows.push({ index, pointer, kind });
  }
  return rows;
}

export function cityOverlayTable(data, { warpByWord = new Map(), audio = [] } = {}) {
  const rows = [];
  for (let index = 0; index < CITY_OVERLAY_COUNT; index += 1) {
    const offset = CITY_OVERLAY_TABLE_FILE_OFFSET + index * 3;
    const sound = data[offset];
    const word = readU16(data, offset + 1, `city overlay entry ${index} word`);
    const param = 0x60 + index;
    const soundInfo = audio[sound] ?? null;
    const warp = warpByWord.get(word) ?? null;
    rows.push({
      index,
      param,
      sound,
      word,
      tablePath: param >= 0x78,
      soundPointer: soundInfo?.pointer ?? null,
      soundKind: soundInfo?.kind ?? null,
      destination: warp
        ? {
            kind: warp.kind,
            areaId: warp.areaId,
            areaCode: warp.areaCode,
            areaMap: warp.areaMap,
            subMap: warp.subMap,
            gaiaScene: warp.gaiaScene,
            warpDestination: warp.warpDestination
          }
        : null
    });
  }
  return rows;
}

export function eventBattleTable(data) {
  const rows = [];
  for (let index = 0; index < EVENT_BATTLE_COUNT; index += 1) {
    const offset = EVENT_BATTLE_TABLE_FILE_OFFSET + index * 6;
    const pre = readU16(data, offset, `event battle ${index} pre word`);
    const middle = readU16(data, offset + 2, `event battle ${index} middle word`);
    const post = readU16(data, offset + 4, `event battle ${index} post word`);
    rows.push({ index, command: 0x0e80 + index, low: 0x80 + index, pre, middle, post });
  }
  return rows;
}

export function itemNameTable(path = ITEM_NAMES_PATH) {
  const parsed = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(parsed.slots)) throw new Error('item-technique-names.json needs a slots array.');
  return parsed.slots.map((slot) => (slot && typeof slot.en === 'string' && slot.en.length > 0 ? slot.en : null));
}

export function magicShopTable(data, itemNames = []) {
  if (itemNames.length < MAGIC_NAME_SLOT_BASE + MAGIC_NAME_SLOT_COUNT) {
    throw new Error(`item-technique-names.json needs at least ${MAGIC_NAME_SLOT_BASE + MAGIC_NAME_SLOT_COUNT} name slots for the magic-shop block.`);
  }
  const rows = [];
  for (let low = MAGIC_SHOP_FIRST_LOW; low <= MAGIC_SHOP_LAST_LOW; low += 1) {
    const school = low & 0x0f;
    const mode = low >= MAGIC_SHOP_ADVANCED_LOW ? 'advanced' : 'basic';
    const filler = school >= MAGIC_SCHOOL_COUNT;
    const entries = [];
    for (let slot = 0; slot < MAGIC_SLOTS_PER_SCHOOL; slot += 1) {
      const index = school * MAGIC_SLOTS_PER_SCHOOL + slot;
      const nameSlot = MAGIC_NAME_SLOT_BASE + index;
      const name = itemNames[nameSlot];
      if (typeof name !== 'string' || name.length === 0) {
        throw new Error(`Magic shop low $${byteHex(low)} slot ${slot} name slot ${nameSlot} has no name in item-technique-names.json.`);
      }
      if (filler) {
        entries.push({ slot, index, nameSlot, name, price: null, level: null, stock: false });
        continue;
      }
      if (index >= MAGIC_PRICE_COUNT) throw new Error(`Magic shop price index ${index} is outside the ${MAGIC_PRICE_COUNT}-word table.`);
      const price = readU16(data, MAGIC_PRICE_TABLE_FILE_OFFSET + index * 2, `magic shop low $${byteHex(low)} price`);
      if (index >= MAGIC_SPELL_RECORD_COUNT) {
        throw new Error(`Magic shop spell record ${index} is outside the ${MAGIC_SPELL_RECORD_COUNT}-record table.`);
      }
      const recordOffset = MAGIC_SPELL_RECORD_FILE_OFFSET + index * MAGIC_SPELL_RECORD_SIZE;
      const levelByte = data[recordOffset];
      if (levelByte === undefined) throw new Error(`Magic shop spell record ${index} is outside the ROM image.`);
      entries.push({ slot, index, nameSlot, name, price, level: levelByte & 0x3f, stock: true });
    }
    rows.push({
      low,
      command: 0x0c00 | low,
      mode,
      school,
      schoolName: filler ? null : MAGIC_SCHOOL_NAMES[school],
      filler,
      entries
    });
  }
  return rows;
}

export function shopTable(data, itemNames = []) {
  const rows = [];
  for (let index = 0; index < SHOP_COUNT; index += 1) {
    const base = SHOP_TABLE_FILE_OFFSET + index * SHOP_ITEM_SLOTS;
    const items = [];
    for (let slot = 0; slot < SHOP_ITEM_SLOTS; slot += 1) {
      const itemId = data[base + slot];
      if (itemId === undefined) throw new Error(`Shop entry ${index} slot ${slot} is outside the ROM image.`);
      if (itemId >= SHOP_PRICE_COUNT) {
        throw new Error(`Shop entry ${index} slot ${slot} item id ${itemId} is outside the ${SHOP_PRICE_COUNT}-entry price table.`);
      }
      const price = readU16(data, SHOP_PRICE_TABLE_FILE_OFFSET + itemId * 2, `shop entry ${index} price`);
      const name = itemNames[itemId] ?? null;
      if (itemId !== 0 && name === null) {
        throw new Error(`Shop entry ${index} slot ${slot} item id ${itemId} has no name in item-technique-names.json.`);
      }
      items.push({ slot, itemId, name, price });
    }
    rows.push({
      index,
      low: index,
      command: 0x0c00 | index,
      empty: items.every((item) => item.itemId === 0),
      items
    });
  }
  return rows;
}

export function buildFieldCommandTables(data, options = {}) {
  const itemNames = options.itemNames ?? itemNameTable();
  const kinds = fieldCommandKindTable(data);
  const rewards = rewardTable(data);
  const audio = audioPointerTable(data);
  const shops = shopTable(data, itemNames);
  const magicShops = magicShopTable(data, itemNames);
  const warp = buildWarpTables({
    data,
    areaNames: options.areaNames ?? loadAreaNames(),
    labels: options.labels ?? loadWarpLabels(),
    gaiaGroups: options.gaiaGroups ?? loadGaiaGroups()
  });
  const warpByWord = new Map(warp.entries.map((entry) => [entry.word, entry]));
  const city = cityOverlayTable(data, { warpByWord, audio });
  const battles = eventBattleTable(data);
  const counts = {
    classes: kinds.length,
    rewardEntries: rewards.length,
    itemRewards: rewards.length,
    goldRewards: rewards.filter((entry) => entry.gold !== null).length,
    jewelRewards: rewards.filter((entry) => entry.jewels !== null).length,
    audioSequences: audio.filter((entry) => entry.kind === 'sequence').length,
    audioZeroEntries: audio.filter((entry) => entry.kind === 'none').length,
    audioOutOfBounds: audio.filter((entry) => entry.kind === 'out-of-bounds').length,
    audioRaw: 0x80,
    shopEntries: shops.length,
    shopStockItems: shops.filter((entry) => !entry.empty).reduce((total, entry) => total + entry.items.length, 0),
    shopUnusedEntries: shops.filter((entry) => entry.empty).length,
    magicSchools: MAGIC_SCHOOL_COUNT,
    magicShopEntries: magicShops.length,
    magicStockRows: MAGIC_SCHOOL_COUNT * MAGIC_SLOTS_PER_SCHOOL,
    magicFillerEntries: magicShops.filter((entry) => entry.filler).length,
    cityOverlayEntries: city.length,
    eventBattleRecords: battles.length,
    eventBattleEmpty: battles.filter((entry) => entry.pre === 0x00ff && entry.middle === 0x00ff && entry.post === 0x00ff).length
  };
  return { kinds, rewards, audio, shops, magicShops, city, battles, counts };
}

function formatTable(headers, rows) {
  const widths = headers.map((header, column) => Math.max(header.length, ...rows.map((row) => String(row[column]).length)));
  const renderRow = (cells) => `| ${cells.map((cell, column) => String(cell).padEnd(widths[column])).join(' | ')} |`;
  const separator = `|${widths.map((width) => '-'.repeat(width + 2)).join('|')}|`;
  return [renderRow(headers), separator, ...rows.map(renderRow)].join('\n');
}

export function renderFieldCommandTables(built) {
  const lines = [];
  lines.push('# Field Command Tables');
  lines.push('');
  lines.push('Generated by `node tools/build-field-command-tables.mjs --write` from the ROM field-command dispatch and the tables its handlers index:');
  lines.push('');
  lines.push('- `field_command_kinds` at `$01:BE8C` (file `0xBE8C`, 16 words).');
  lines.push('- Reward byte table at `$1D:FAC0` (file `0xEFAC0`, 256 bytes).');
  lines.push('- Audio sequence pointers at `$04:C800` (file `0x24800`, 45 3-byte entries plus 19 zero entries).');
  lines.push('- Shop stock at `$09:AF00` (file `0x4AF00`, 64 entries x 4 item ids) and item prices at `$1D:F840` (file `0xEF840`, 320 words for item ids 0-319); names from `data/jp/item-technique-names.json`.');
  lines.push('- Magic-shop names at `$1C:D420` (file `0xE5420`, 10-byte name slots 256-383 via `data/jp/item-technique-names.json`), prices at `$1D:FA20` (file `0xEFA20`, 80 words) and spell records at `$1D:E180` (file `0xEE180`, 80 x 12 bytes).');
  lines.push('- City-overlay table at `$09:BC00` (file `0x4BC00`, 32 3-byte entries).');
  lines.push('- Event-battle records at `$09:AC00` (file `0x4AC00`, 128 6-byte records).');
  lines.push('');
  lines.push('`$7E:15F0` is the low byte and `$7E:15F1` is the high byte of the 16-bit command word.');
  lines.push('`FieldCommandDispatch` (`$01:BEAC`) loads `$15F0` as a 16-bit word, swaps bytes with `XBA`,');
  lines.push('masks `#$000F`, and indexes the 16-word table at `$01:BE8C`; the high nibble of `$15F1` is ignored.');
  lines.push('The class is therefore `$15F1 & $0F` and the word is `(($15F1 & $0F) << 8) | $15F0`.');
  lines.push('');
  lines.push('## 16-class dispatch table');
  lines.push('');
  lines.push(
    formatTable(
      ['Class', 'Words', 'Handler', 'Routine', 'Behavior'],
      built.kinds.map((entry) => [
        hex(entry.kind, 1),
        `$${wordHex(entry.kind << 8)}-$${wordHex((entry.kind << 8) | 0xff)}`,
        `$01:${wordHex(entry.handler)}`,
        entry.name,
        CLASS_SUMMARIES[entry.kind]
      ])
    )
  );
  lines.push('');
  lines.push(
    `Counts: ${built.counts.classes} classes, ${built.counts.rewardEntries} reward bytes ` +
      `(${built.counts.goldRewards} gold, ${built.counts.jewelRewards} jewel, ${built.counts.itemRewards} item-id entries), ` +
      `${built.counts.audioSequences} audio sequences, ${built.counts.audioZeroEntries} zero audio triples, ` +
      `${built.counts.audioOutOfBounds} out-of-bounds audio lookups, ${built.counts.audioRaw} raw sound commands, ` +
      `${built.counts.shopEntries} shop entries (${built.counts.shopStockItems} stocked items, ${built.counts.shopUnusedEntries} unused), ` +
      `${built.counts.magicSchools} magic schools (${built.counts.magicStockRows} stock rows across ${built.counts.magicShopEntries} entries, ${built.counts.magicFillerEntries} filler), ` +
      `${built.counts.cityOverlayEntries} city-overlay table entries, ${built.counts.eventBattleRecords} event-battle records ` +
      `(${built.counts.eventBattleEmpty} all-00FF records).`
  );
  lines.push('');
  lines.push('## $0900-$0AFF reward table');
  lines.push('');
  lines.push('`$0900-$09FF` calls event script 9 and `$0A00-$0AFF` calls event script 10.');
  lines.push('Both read the reward byte at `$1D:FAC0 + low` and test the 256-bit flag block at `$10FD-$111C`');
  lines.push('(`$10FD + (low >> 3)`, bit `low & 7`). For item rewards the byte is the item id.');
  lines.push('For gold/jewel rewards, bit 7 clear means gold = byte * 20 (checked against the 9999 cap),');
  lines.push('and bit 7 set means jewels = byte & $7F.');
  lines.push('');
  lines.push(
    formatTable(
      ['Low', 'Word 09', 'Word 0A', 'Reward byte', 'Item id', 'Gold reward', 'Jewel reward', 'Flag byte', 'Flag bit'],
      built.rewards.map((entry) => [
        byteHex(entry.index),
        `09${byteHex(entry.index)}`,
        `0A${byteHex(entry.index)}`,
        `$${byteHex(entry.raw)}`,
        String(entry.itemId),
        entry.gold === null ? '-' : `$${wordHex(entry.gold)} (${entry.gold})`,
        entry.jewels === null ? '-' : `$${byteHex(entry.jewels)} (${entry.jewels})`,
        `$${wordHex(entry.flagByte)}`,
        String(entry.flagBit)
      ])
    )
  );
  lines.push('');
  lines.push('## $0B00-$0BFF audio');
  lines.push('');
  lines.push('`FieldCmd_Sound` writes `$1700=1`, `$1701=low`, `$1702=$11`, `$1703=$F8` and calls');
  lines.push('`SoundCommandFar`. `SoundCommandRun` checks bit 7 of `$1701`: low bytes `$80-$FF` go');
  lines.push('straight to `SoundCommandSendRaw`; low bytes `$00-$7F` read a 3-byte pointer at');
  lines.push('`$04:C800 + 3 * low` with no bounds check. Entries `$00-$2C` are the 45 sequence pointers,');
  lines.push('`$2D-$3F` are 19 zero triples, and `$40-$7F` read past the table into the sample-pointer');
  lines.push('and audio-data area. Low bytes `$80-$FF` are raw sound commands.');
  lines.push('');
  lines.push(
    formatTable(
      ['Low', 'Word', 'Pointer', 'Kind'],
      built.audio.map((entry) => [
        byteHex(entry.index),
        `0B${byteHex(entry.index)}`,
        entry.pointer === 0 ? '-' : `$${hex(entry.pointer, 6)}`,
        entry.kind
      ])
    )
  );
  lines.push('');
  lines.push('`0B80-0BFF` are raw commands passed unchanged to the sound driver.');
  lines.push('');
  lines.push('## $0C00-$0C3F shop stock');
  lines.push('');
  lines.push('`$0C00-$0C3F` (`low < $40`) takes event script 12\'s `$1D:BA8D` shop branch.');
  lines.push('`event_script_0EBAC6` builds the stock pointer `$09:AF00 + low * 4` under bank `$09`;');
  lines.push('`event_script_0EBAE5` loops the four slots and reads each price word at `$1D:F840 + 2 * item`.');
  lines.push('Prices are 16-bit little-endian words for item ids `0-319`; the table ends at `$1D:FABF`,');
  lines.push('immediately before the `$1D:FAC0` reward byte table. Item names come from');
  lines.push('`data/jp/item-technique-names.json`. An all-zero entry (`$18`, `$3A-$3F`) is unused;');
  lines.push('item id 0 is Rapier, so those zero bytes would otherwise read as four Rapiers.');
  lines.push('');
  const shopRows = [];
  for (const entry of built.shops) {
    if (entry.empty) {
      shopRows.push([byteHex(entry.low), wordHex(entry.command), '-', '-', 'unused', '-']);
      continue;
    }
    for (const item of entry.items) {
      shopRows.push([
        byteHex(entry.low),
        wordHex(entry.command),
        String(item.slot + 1),
        String(item.itemId),
        item.name ?? '?',
        String(item.price)
      ]);
    }
  }
  lines.push(formatTable(['Low', 'Word', 'Slot', 'Item id', 'Item', 'Price'], shopRows));
  lines.push('');
  lines.push('## $0C40-$0C5F magic shops');
  lines.push('');
  lines.push('Low bytes `$40-$5F` take event script 12\'s default `$1D:C1C3` overlay path (`low < $60`).');
  lines.push('The path stores the low byte in `$13:F2` and masks `$13:B6 = low & $0F` as the school index');
  lines.push('(`$13:D6` is the adjacent school, `B6+1` when even and `B6-1` when odd; `$13:00/$13:02` are');
  lines.push('`B6*$100+$3F` and `D6*$100+$3F`), runs pool entry `$0106`, and then fills the shop arrays via');
  lines.push('`event_script_0EC211`. That routine copies eight rows: name pointer');
  lines.push('`$1C:D420 + (school * 8 + slot) * 10` (shared name slots `256-383`) and price word');
  lines.push('`$1D:FA20 + 2 * (school * 8 + slot)`. The price table is the 80 words `$1D:FA20-$1D:FABF`,');
  lines.push('ending immediately before the `$1D:FAC0` reward byte table; the matching 80 x 12-byte spell');
  lines.push('records live at `$1D:E180-$1D:E53F`, whose byte `+0 & $3F` is listed as `Level` (the byte');
  lines.push('tested at `$1D:EC332`).');
  lines.push('');
  lines.push('`event_script_0EC250` selects the UI job from `$13:F2`: below `$50` runs pool entry `$0119`');
  lines.push('(basic shop, slots 1-7) and `$50` or above runs `$011A` (advanced shop, slots 1-8). Both');
  lines.push('modes copy the same eight name/price rows; the slot-8 ultimate is the advanced-only stock.');
  lines.push('');
  const magicByLow = new Map(built.magicShops.map((entry) => [entry.low, entry]));
  const basicMagicSchools = built.magicShops.filter((entry) => entry.mode === 'basic' && !entry.filler);
  lines.push(
    formatTable(
      ['Nibble', 'School', 'Basic word', 'Advanced word', 'Ultimate (slot 8)'],
      basicMagicSchools.map((entry) => {
        const advanced = magicByLow.get(entry.low + 0x10);
        const ultimate = advanced.entries[MAGIC_SLOTS_PER_SCHOOL - 1];
        return [
          hex(entry.school, 1),
          entry.schoolName,
          wordHex(entry.command),
          wordHex(advanced.command),
          `${ultimate.name} (${ultimate.price})`
        ];
      })
    )
  );
  lines.push('');
  lines.push('Slot 1 is the first spell and slot 8 is the ultimate. `basic + advanced` rows are sold by both');
  lines.push('the basic and advanced command; the `advanced only` row is slot 8.');
  lines.push('');
  const magicStockRows = [];
  for (const basic of basicMagicSchools) {
    const advanced = magicByLow.get(basic.low + 0x10);
    for (let slot = 0; slot < MAGIC_SLOTS_PER_SCHOOL; slot += 1) {
      const item = advanced.entries[slot];
      magicStockRows.push([
        basic.schoolName,
        String(slot + 1),
        String(item.index),
        String(item.nameSlot),
        item.name,
        String(item.price),
        String(item.level),
        slot < MAGIC_SLOTS_PER_SCHOOL - 1 ? 'basic + advanced' : 'advanced only'
      ]);
    }
  }
  lines.push(formatTable(['School', 'Slot', 'Spell id', 'Name slot', 'Spell', 'Price', 'Level', 'Sold by'], magicStockRows));
  lines.push('');
  lines.push('### Filler nibbles `$A-$F`');
  lines.push('');
  lines.push('Low bytes `$4A-$4F` and `$5A-$5F` set `$13:B6` to school indices `10-15`. The script still');
  lines.push('computes `(school * 8 + slot)`, so the names resolve to shared name slots `336-383` (weapon');
  lines.push('techniques), the price word reads past `$1D:FABF` into the `$1D:FAC0` reward bytes and the spell');
  lines.push('record reads past `$1D:E53F` into `$1D:E540`. These are filler/trash rows, not purchasable');
  lines.push('magic schools.');
  lines.push('');
  const fillerMagic = built.magicShops.filter((entry) => entry.mode === 'basic' && entry.filler);
  lines.push(
    formatTable(
      ['Nibble', 'Basic word', 'Advanced word', 'Name slots', 'Name-table entries'],
      fillerMagic.map((entry) => {
        const advanced = magicByLow.get(entry.low + 0x10);
        const first = entry.entries[0].nameSlot;
        const last = entry.entries[MAGIC_SLOTS_PER_SCHOOL - 1].nameSlot;
        return [
          hex(entry.school, 1),
          wordHex(entry.command),
          wordHex(advanced.command),
          `${first}-${last}`,
          entry.entries.map((item) => item.name).join(', ')
        ];
      })
    )
  );
  lines.push('');
  lines.push('## $0C00-$0CFF city overlay');
  lines.push('');
  lines.push('`$0C00-$0CFF` calls event script 12 (`event_script_city_overlay`), which copies the low byte');
  lines.push('of `$15F0` to `$13:B6` and evaluates eight special checks in order. The comparisons use');
  lines.push('equality (`==`) for the five exact constants and unsigned threshold tests for `$40`, `$60`');
  lines.push('and `$80`; the checks are ordered so the exact matches win before the threshold buckets.');
  lines.push('');
  lines.push(
    formatTable(
      ['Order', 'Special', 'Check', 'Handler', 'Leading behavior'],
      CITY_OVERLAY_BRANCHES.map((entry) => [
        String(entry.order),
        `$${entry.special}`,
        entry.check,
        `$1D:${entry.handler}`,
        entry.action
      ])
    )
  );
  lines.push('');
  lines.push('After the eight checks, low bytes `$60-$7F` compute the entry pointer');
  lines.push('`$09:BC00 + (low - $60) * 3`; the script only takes the table path at `$1D:BA6C` when');
  lines.push('`low >= $78`. Rows `$60-$77` are present in the table but are skipped by this dispatcher and');
  lines.push('fall through to `$15F0 = $0FF1` (`Field_FadeOut`); rows `$78-$7F` play the row sound id');
  lines.push('(`$1701`) and dispatch the row field-command word through `FieldCommandDispatch`.');
  lines.push('');
  lines.push('Every `$60-$7F` row stores a 16-bit field-command word, and all 32 words decode to map');
  lines.push('destinations in `$0500-$08FF`. The eight live rows `$78-$7F` dispatch to Old Castle,');
  lines.push('Monsters, Constance, Theodore, Aurefont, Mt. Scurve, Mt. Tomae and Crystal City. The');
  lines.push('dormant `$60-$77` rows (never reached by event script 12) store Water D. Temple, Under Desert,');
  lines.push('Sekhet Palace, Twinmoon Temp., four Estamir Sewer points, four Melvir sewer passages, four');
  lines.push('Melvir Sewer passages, Great Pit, Silver\'s Cave, Frozen Lake and five duplicate Melvir South');
  lines.push('Entrance entries. `Sequence pointer` resolves the row sound byte through the `$04:C800` audio');
  lines.push('pointer table (`$00-$2C` sequences).');
  lines.push('');
  lines.push(
    formatTable(
      ['Low', 'Word', 'Sound', 'Field word', 'Sound ptr', 'Table path', 'Area Map', 'Area ID', 'Scene', 'Sub Map', 'Warp Destination'],
      built.city.map((entry) => {
        const dest = entry.destination;
        return [
          byteHex(entry.param),
          `0C${byteHex(entry.param)}`,
          `$${byteHex(entry.sound)}`,
          `$${wordHex(entry.word)}`,
          entry.soundPointer === null ? '-' : `$${hex(entry.soundPointer, 6)}`,
          entry.tablePath ? 'dispatch' : 'fallback $0FF1',
          dest ? dest.areaMap : '?',
          dest ? dest.areaCode : '-',
          dest ? dest.gaiaScene : '-',
          dest ? dest.subMap : '',
          dest ? dest.warpDestination : '-'
        ];
      })
    )
  );
  lines.push('');
  lines.push('## $0D00-$0DFF world-map picker');
  lines.push('');
  lines.push('`FieldCmd_WorldBrowser` (`$01:BECC`) clears `$15F2`, sets TM/TS for the map screen and calls');
  lines.push('`MapScreenSelectStart` with A = low byte. `MapScreenSelect` stores low nibble as the region');
  lines.push('(`$1681`, 0-15) and high nibble as the starting entry (`$36`, 0-15), skipping locked regions');
  lines.push('through the `$7E:109D` region-unlock word (region 0 is always allowed). Its `MapScreenConfirm`');
  lines.push('reads entries from `$7F2B50` (8 bytes each, count `$34`): kind `$0D` at entry `+3` switches');
  lines.push('regions through the entry word low nibble; any other kind stores entry bytes `+2/+3` in');
  lines.push('`$15F0/$15F1` and sets `$15F2=1`. B restores the opening command saved at `$7F:5410/$5411`');
  lines.push('and also sets `$15F2=1`; no returned command leaves `$15F2=0` and reloads the field.');
  lines.push('');
  lines.push(
    formatTable(
      ['Region nibble', 'Map-screen region', 'Starting entry nibble', 'Example'],
      Array.from({ length: 16 }, (_, region) => [
        hex(region, 1),
        `region ${region}`,
        '0-F from high nibble',
        `0D${hex(region, 1)}0` + (region === 0 ? ' (region 0, entry 0)' : '')
      ])
    )
  );
  lines.push('');
  lines.push('## $0E00-$0EFF battles');
  lines.push('');
  lines.push('`FieldCmd_Tint` (`$01:C11A`) clears `$15F2`; when `$80` bit `$40` is set it runs');
  lines.push('`FieldReloadAfterEvent`, otherwise it calls `EventScriptRun` with A = `$0E`.');
  lines.push('`EventScriptRun` has no bounds check for the 13-word `event_script_table`, so index `$0E`');
  lines.push('lands on `$1D:801C` (the first word of `event_script_secondary_table`, the real pool pointer');
  lines.push('`$1D:8050`). Low bytes `$00-$7F` take the ordinary battle path; low bytes `$80-$FF` index');
  lines.push('six-byte records at `$09:AC00` with `(low - $80) * 3` words: +0 pre-battle command, +2');
  lines.push('middle command, +4 post-battle command, where `$00FF` means none.');
  lines.push('');
  lines.push(
    formatTable(
      ['Low', 'Word', 'Record', 'Pre word', 'Middle word', 'Post word'],
      built.battles.map((entry) => [
        byteHex(entry.low),
        wordHex(entry.command),
        `$${wordHex(0xac00 + entry.index * 6)}`,
        entry.pre === 0x00ff ? 'none' : `$${wordHex(entry.pre)}`,
        entry.middle === 0x00ff ? 'none' : `$${wordHex(entry.middle)}`,
        entry.post === 0x00ff ? 'none' : `$${wordHex(entry.post)}`
      ])
    )
  );
  lines.push('');
  lines.push('`0E00-0E7F` are ordinary battle ids `$00-$7F`. `0EFF` (record `$7F`, all three words');
  lines.push('`$00FF`) is the all-empty event-battle entry observed starting the Saruin battle.');
  lines.push('');
  lines.push('## $0F00-$0FFF sub-commands');
  lines.push('');
  lines.push('`FieldCmd_Sub` (`$01:BEFC`) selects `field_sub_handlers[(low >> 3) * 2]`; the low nibble is');
  lines.push('the parameter passed to that handler.');
  lines.push('');
  lines.push(
    formatTable(
      ['High nibble', 'Low range', 'Handler', 'Parameter behavior'],
      FIELD_SUB_HANDLERS.map((entry) => [
        hex(entry.high, 1),
        `0F${hex(entry.high, 1)}0-0F${hex(entry.high, 1)}F`,
        entry.name,
        entry.note
      ])
    )
  );
  lines.push('');
  lines.push('Screen-effect parameters dispatched by `FieldSub_ScreenEffect`:');
  lines.push('');
  lines.push(
    formatTable(
      ['Low', 'Word', 'Effect'],
      [
        ['E2', '0FE2', 'Field_TintOff'],
        ['E3', '0FE3', 'Field_TintAddFadeIn'],
        ['E4', '0FE4', 'Field_TintSubNow'],
        ['E5', '0FE5', 'Field_TintSubNow'],
        ['F0', '0FF0', 'Field_FadeIn'],
        ['F1', '0FF1', 'Field_FadeOut'],
        ['F2', '0FF2', 'Field_TintAddFadeOut'],
        ['F3', '0FF3', 'Field_TintAddFadeIn'],
        ['F4', '0FF4', 'Field_TintSubFadeOut'],
        ['F5', '0FF5', 'Field_TintSubFadeIn'],
        ['F8', '0FF8', 'Field_MosaicIn'],
        ['F9', '0FF9', 'Field_MosaicOut'],
        ['FA', '0FFA', 'set $11AD bit 7'],
        ['FB', '0FFB', 'clear $11AD bit 7; clear $DD'],
        ['FE', '0FFE', 'Field_MosaicDarken'],
        ['FF', '0FFF', 'Field_FlashWhite when $180D = $FF; otherwise no-op']
      ]
    )
  );
  lines.push('');
  return `${lines.join('\n')}`;
}

export function loadFieldCommandTableInputs({ romPath } = {}) {
  const loaded = loadTarget('jp', romPath ? { rom: romPath } : {});
  const built = buildFieldCommandTables(loaded.data);
  return { ...built, markdown: renderFieldCommandTables(built), romPath: loaded.path };
}

function main() {
  const args = process.argv.slice(2);
  const { flags } = parseArgs(args);
  const write = args.includes('--write');
  const check = args.includes('--check');
  const romFlag = typeof flags.rom === 'string' ? flags.rom : undefined;
  const built = loadFieldCommandTableInputs({ romPath: romFlag });

  if (write) {
    writeText(FIELD_COMMAND_TABLES_PATH, built.markdown);
    console.log(
      `Wrote data/references/rs1-field-command-tables.md (${built.counts.classes} classes, ` +
        `${built.counts.eventBattleRecords} event-battle records, ${built.counts.audioSequences} audio sequences).`
    );
  }
  if (check) {
    if (!existsSync(FIELD_COMMAND_TABLES_PATH)) {
      throw new Error('Missing data/references/rs1-field-command-tables.md; run node tools/build-field-command-tables.mjs --write');
    }
    const current = readFileSync(FIELD_COMMAND_TABLES_PATH, 'utf8').replace(/\r\n/g, '\n');
    if (current !== built.markdown) {
      throw new Error(
        'data/references/rs1-field-command-tables.md is out of date; run node tools/build-field-command-tables.mjs --write'
      );
    }
    console.log('rs1-field-command-tables.md matches generator output.');
  }
  if (!write && !check) {
    console.log(JSON.stringify({ rom: built.romPath, counts: built.counts }, null, 2));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

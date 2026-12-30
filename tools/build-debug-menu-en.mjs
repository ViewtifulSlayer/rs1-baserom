#!/usr/bin/env node
/**
 * Build the EN-only debug menu module (targets: ["en"]).
 *
 * Outputs modules/debug-en/module.json with raw patches:
 *   - field pad hook at 0x86C4 -> JML $27:9000
 *   - bank $27 extended system-stream table (file 0x138000) and Edit Money editor (file 0x138200)
 *   - bank $27 Edit Magic editor (file 0x13895C), trigger stub (file 0x139000), magic-shop preview (file 0x139400), party editor (file 0x13970F), Gaia preview (file 0x13A000)
 *   - custom SYS handler (file 0x13CA00) and field-command preview data (file 0x13F400)
 *   - four bank bytes in $20:84A0/$20:84C0 so system stream boundaries read $27
 *   - TextSys_Nop hook at 0x2223 -> JML $27:CA00
 *   - bank $28 stream data at 0x140F87 (streams 0x6B..0x87) and the Toggles block at 0x1422C4
 *   - PartyStepCheck hook at 0x8D71, FieldEventStart hook at 0xC1AD and NpcPath_Random hook at 0xC797 into the bank-$28 Toggles block
 *
 * Deterministic and ROM-independent for --write/--check/--ips-out. Use --verify-rom
 * to assert the frozen table/free-space assumptions against the EN base ROM.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createIpsPatchFromPatches } from '../src/lib/ips.mjs';
import {
  FIELD_COMMAND_TABLES_PATH,
  MAGIC_SCHOOL_COUNT,
  MAGIC_SCHOOL_NAMES,
  MAGIC_SLOTS_PER_SCHOOL
} from './build-field-command-tables.mjs';
import {
  loadAreaNames,
  loadGaiaGroups,
  loadWarpLabels,
  WARP_TABLES_PATH,
  WARP_WORD_COUNT,
  WARP_WORD_FIRST,
  WARP_WORD_LAST
} from './build-warp-tables.mjs';
import {
  AREA_CONDITION_BYTES,
  AREA_CONDITION_PRESETS,
  REGION_UNLOCK_PRESETS
} from './save-editor/catalog.mjs';
import { DEBUG_EN_MENU_LAYOUT as MENU_LAYOUT } from './debug-en-menu-layout.mjs';
import {
  AUDIO_TRACK_COUNT,
  AUDIO_TRACK_MAX_TITLE_LENGTH,
  AUDIO_TRACK_MAX_TITLE_LINES,
  loadAudioTrackMetadata
} from './audio-track-metadata.mjs';
import { MONSTER_FAMILIES_JSON_PATH } from './build-monster-families.mjs';

const MONSTER_FAMILIES_REFERENCE = JSON.parse(readFileSync(MONSTER_FAMILIES_JSON_PATH, 'utf8'));
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MODULE_PATH = join(ROOT, 'modules', 'debug-en', 'module.json');
const EN_ROM_PATH = join(ROOT, 'roms', 'romancing-saga-en.sfc');
const EN_TEXT_PATH = join(ROOT, 'data', 'en', 'text.json');

export const LAYOUT = {
  tableFile: 0x138000,
  tableCpu: 0x278000,
  moneyEditorFile: 0x138200,
  moneyEditorCpu: 0x278200,
  magicEditorFile: 0x13895c,
  magicEditorCpu: 0x27895c,
  // Edit Magic strings moved from $27:8112 to the post-stub gap at $27:92E2
  // so the extended 0x00-0x90 stream boundary table can occupy $27:8000-$27:8121.
  magicEditorStringsFile: 0x1392e2,
  magicEditorStringsCpu: 0x2792e2,
  stubFile: 0x139000,
  stubCpu: 0x279000,
  magicPreviewFile: 0x139400,
  magicPreviewCpu: 0x279400,
  partyEditorFile: 0x13970f,
  partyEditorCpu: 0x27970f,
  padHookFile: 0x86C4,
  padResumeCpu: 0x0186C9,
  walkHookFile: 0x8D71,
  eventHookFile: 0xC1AD,
  symbolHookFile: 0xC797,
  sysNopFile: 0x2223,
  sysNopCpu: 0x00A223,
  sysDispatchCpu: 0x00A0D2,
  boundaryReaderFiles: [0x1004A3, 0x1004A9, 0x1004C3, 0x1004CA],
  gaiaFile: 0x13a000,
  gaiaCpu: 0x27a000,
  handlerFile: 0x13ca00,
  handlerCpu: 0x27ca00,
  fieldPreviewFile: 0x13f400,
  fieldPreviewCpu: 0x27f400,
  streamFile: 0x140F87,
  streamOffset: 0x0F87,
  // Toggles starts in the former 60-byte gap before $28:A300; World Unlocks
  // starts one page later at $28:AC00 to keep room for the 2,124-byte Toggles
  // block (2,364 bytes available before World Unlocks).
  toggleFile: 0x1422c4,
  toggleCpu: 0x28a2c4,
  worldFile: 0x142c00,
  worldCpu: 0x28ac00,
  worldDataFile: 0x144800,
  worldDataCpu: 0x28C800,
  battleRankFile: 0x145300,
  battleRankCpu: 0x28D300,
  audioTracksFile: 0x146200,
  audioTracksCpu: 0x28E200,
  talkQuoteFile: 0x14663a,
  talkQuoteCpu: 0x28e63a,
  talkQuoteStreamFile: 0x146c3a,
  talkQuoteStreamCpu: 0x28ec3a,
  bank28EndFile: 0x148000
};

export const STREAM_IDS = {
  top: 0x6b,
  exit: 0x6c,
  warp: 0x6d,
  battleRank: 0x6e,
  itemBase: 0x6f,
  fieldMenu: 0x7a,
  fieldItem: 0x7b,
  fieldGold: 0x7c,
  fieldAudio: 0x7d,
  fieldBattles: 0x7e,
  fieldFx: 0x7f,
  fieldWorld: 0x80,
  fieldCity: 0x81,
  fieldFlags: 0x82,
  money: 0x83,
  fieldMagic: 0x84,
  party: 0x85,
  magic: 0x86,
  toggles: 0x87,
  talkQuoteBase: 0x88
};

export const ITEM_PAGE_COUNT = 11;
export const SLOTS_PER_PAGE = 6;
export const TOTAL_SLOTS = 62;

// Frozen copy of EN bank $28 boundary words 0..0x6A (file 0x140000..0x1400D5).
// Word 0x6B is 0x0F87 and is the start of the first free stream slot.
const BASE_BOUNDARY_WORDS = [
  0x0100, 0x0111, 0x011e, 0x021c, 0x02b4, 0x02c7, 0x02d1, 0x02db,
  0x02e6, 0x02e9, 0x02f2, 0x036e, 0x0399, 0x03a8, 0x03b1, 0x03b4,
  0x03bb, 0x042f, 0x049b, 0x04b8, 0x04f4, 0x0524, 0x0597, 0x0609,
  0x0677, 0x0683, 0x068a, 0x0691, 0x0698, 0x069f, 0x06a6, 0x06ad,
  0x06b1, 0x06b5, 0x06b9, 0x06bd, 0x06c1, 0x06c5, 0x0711, 0x0712,
  0x0715, 0x072a, 0x073b, 0x077e, 0x078e, 0x0865, 0x0896, 0x0915,
  0x0934, 0x0959, 0x0964, 0x0966, 0x096d, 0x0972, 0x099c, 0x09e5,
  0x09e8, 0x09f8, 0x0a39, 0x0a46, 0x0a48, 0x0a82, 0x0b27, 0x0b6e,
  0x0b88, 0x0bac, 0x0bd9, 0x0bf3, 0x0bff, 0x0c02, 0x0c0a, 0x0c3e,
  0x0c41, 0x0c49, 0x0c58, 0x0c85, 0x0c88, 0x0c8b, 0x0c97, 0x0cc3,
  0x0ccb, 0x0cd1, 0x0cd6, 0x0cdb, 0x0ce0, 0x0ce9, 0x0d0a, 0x0d1d,
  0x0d23, 0x0d37, 0x0d4b, 0x0db2, 0x0dc3, 0x0dc5, 0x0de6, 0x0e04,
  0x0e07, 0x0e0a, 0x0e0d, 0x0e10, 0x0e33, 0x0e68, 0x0ea1, 0x0eda,
  0x0eec, 0x0efa, 0x0f07
];

// Free WRAM scratch state in the untouched bank-$7F tail ($7F:E800-$7F:E864).
// $7E:2000 was the lower map-layer buffer: map builds zeroed it and menu writes
// clobbered the layer. A 2026-12-27 access-counter survey of field, debug menu,
// item/warp pages and normal menu showed $7F:E800-$7FFFF never read or written.
export const SCRATCH_BASE = 0x7fe800;
export const SCRATCH = {
  workLo: SCRATCH_BASE + 0x00,
  workHi: SCRATCH_BASE + 0x01,
  origLo: SCRATCH_BASE + 0x02,
  origHi: SCRATCH_BASE + 0x03,
  nib: SCRATCH_BASE + 0x04,
  field: SCRATCH_BASE + 0x05,
  itemOrigId: SCRATCH_BASE + 0x06,
  itemOrigQty: SCRATCH_BASE + 0x07,
  itemId: SCRATCH_BASE + 0x08,
  itemQty: SCRATCH_BASE + 0x09,
  slot: SCRATCH_BASE + 0x0a,
  page: SCRATCH_BASE + 0x0b,
  prev0: SCRATCH_BASE + 0x0c,
  prev1: SCRATCH_BASE + 0x0d,
  tmp0: SCRATCH_BASE + 0x0e,
  tmp1: SCRATCH_BASE + 0x0f,
  saved: SCRATCH_BASE + 0x10,
  edge0: SCRATCH_BASE + 0x18,
  edge1: SCRATCH_BASE + 0x19,
  tmp2: SCRATCH_BASE + 0x1a,
  tmp3: SCRATCH_BASE + 0x1b,
  tmp4: SCRATCH_BASE + 0x1c,
  tmp5: SCRATCH_BASE + 0x1d,
  curMember: SCRATCH_BASE + 0x1e,
  warpConfirmed: SCRATCH_BASE + 0x1f,
  fieldCmdConfirmed: SCRATCH_BASE + 0x20,
  fxIndex: SCRATCH_BASE + 0x21,
  chosenLo: SCRATCH_BASE + 0x22,
  chosenHi: SCRATCH_BASE + 0x23,
  textAttr: SCRATCH_BASE + 0x24,
  flagPage: SCRATCH_BASE + 0x25,
  flagRow: SCRATCH_BASE + 0x26,
  flagBit: SCRATCH_BASE + 0x27,
  moneyD0: SCRATCH_BASE + 0x28, // gold thousands
  moneyD1: SCRATCH_BASE + 0x29, // gold hundreds
  moneyD2: SCRATCH_BASE + 0x2a, // gold tens
  moneyD3: SCRATCH_BASE + 0x2b, // gold ones
  moneyD4: SCRATCH_BASE + 0x2c, // jewels hundreds
  moneyD5: SCRATCH_BASE + 0x2d, // jewels tens
  moneyD6: SCRATCH_BASE + 0x2e, // jewels ones
  moneyDigit: SCRATCH_BASE + 0x2f, // active digit 0..6
  magicBase: SCRATCH_BASE + 0x30, // magic-shop school base row index (school * 8)
  magicSlot: SCRATCH_BASE + 0x31, // magic-shop slot 0..7
  magicIndex: SCRATCH_BASE + 0x32, // magic-shop row index 0..79
  partyId: SCRATCH_BASE + 0x33, // party editor: character id working byte
  partyHpLo: SCRATCH_BASE + 0x34, // party editor: current HP LE16 low
  partyHpHi: SCRATCH_BASE + 0x35, // party editor: current HP LE16 high
  partyMaxLo: SCRATCH_BASE + 0x36, // party editor: max HP LE16 low
  partyMaxHi: SCRATCH_BASE + 0x37, // party editor: max HP LE16 high
  partyStat0: SCRATCH_BASE + 0x38, // party editor: stats STR..CHA working bytes
  partyStat1: SCRATCH_BASE + 0x39,
  partyStat2: SCRATCH_BASE + 0x3a,
  partyStat3: SCRATCH_BASE + 0x3b,
  partyStat4: SCRATCH_BASE + 0x3c,
  partyStat5: SCRATCH_BASE + 0x3d,
  partyStat6: SCRATCH_BASE + 0x3e,
  partyStat7: SCRATCH_BASE + 0x3f,
  editMagicSlot: SCRATCH_BASE + 0x40, // edit magic: selected party slot 0..5
  editMagicSchool: SCRATCH_BASE + 0x41, // edit magic: selected school 0..9
  editMagicField: SCRATCH_BASE + 0x42, // edit magic: selected field 0..9 (0 CUR, 1 MAX, 2..9 spells)
  editMagicCur: SCRATCH_BASE + 0x43, // edit magic: working current magic level
  editMagicMax: SCRATCH_BASE + 0x44, // edit magic: working max magic level
  editMagicMask: SCRATCH_BASE + 0x45, // edit magic: working learned-spell mask
  walkWalls: SCRATCH_BASE + 0x50, // toggles: walk-through-walls flag ($7F:E850)
  symbolAggro: SCRATCH_BASE + 0x51, // toggles: symbol aggro mode 0 normal, 1 passive, 2 hunt, 3 friendly ($7F:E851)
  toggleInit: SCRATCH_BASE + 0x52, // toggles: state initialized marker $A5 ($7F:E852)
  toggleRow: SCRATCH_BASE + 0x53, // toggles: selected row 0..1 ($7F:E853)
  worldTmp0: SCRATCH_BASE + 0x54,
  worldTmp1: SCRATCH_BASE + 0x55,
  worldTmp2: SCRATCH_BASE + 0x56,
  worldTmp3: SCRATCH_BASE + 0x57,
  worldTmp4: SCRATCH_BASE + 0x58,
  worldTmp5: SCRATCH_BASE + 0x59,
  worldMode: SCRATCH_BASE + 0x5a, // 0 region bits, 1 area bytes
  worldByte: SCRATCH_BASE + 0x5b, // region row 0..1 or area byte 0..9
  worldBit: SCRATCH_BASE + 0x5c, // bit 0..7
  worldPreset: SCRATCH_BASE + 0x5d,
  worldEff: SCRATCH_BASE + 0x5e, // effective region after locked-skip, $FF none
  worldRecCount: SCRATCH_BASE + 0x5f,
  worldVisCount: SCRATCH_BASE + 0x60,
  worldEntryState: SCRATCH_BASE + 0x61, // 0 out-of-range, 1 visible, 2 hidden
  worldIter: SCRATCH_BASE + 0x62,
  worldSub: SCRATCH_BASE + 0x63,
  worldPickerInvalid: SCRATCH_BASE + 0x64, // stub: $15F0/$15F1 did not match visible entries
  battleD0: SCRATCH_BASE + 0x65, // battle rank working digits: thousands
  battleD1: SCRATCH_BASE + 0x66, // battle rank working digits: hundreds
  battleD2: SCRATCH_BASE + 0x67, // battle rank working digits: tens
  battleD3: SCRATCH_BASE + 0x68, // battle rank working digits: ones
  battleDigit: SCRATCH_BASE + 0x69, // battle rank active digit 0..3
  battleOldStage: SCRATCH_BASE + 0x6a, // stage before world check (event script $16)
  battleNewStage: SCRATCH_BASE + 0x6b, // stage after world check
  battleCheckRan: SCRATCH_BASE + 0x6c, // 1 after X world check, 2 after Y world reset
  battleTier: SCRATCH_BASE + 0x6d, // derived formation tier 0..15
  battleResetTarget: SCRATCH_BASE + 0x6e, // Y reset: target stage 0..32
  battleResetSource: SCRATCH_BASE + 0x6f, // Y reset: live stage before reset
  battleResetIndex: SCRATCH_BASE + 0x70, // Y reset: nibble index 0..95 (low byte)
  battleResetIndexHi: SCRATCH_BASE + 0x71, // high byte kept 0 for 16-bit X loads
  battleResetCur: SCRATCH_BASE + 0x72, // current nibble value
  battleResetNew: SCRATCH_BASE + 0x73, // rebuilt nibble / record scratch new value
  battleResetVal: SCRATCH_BASE + 0x74, // canonical replay accumulator
  battleResetCount: SCRATCH_BASE + 0x75, // canonical replay stage countdown/limit
  battleResetByte: SCRATCH_BASE + 0x76, // raw nibble-array/record byte scratch
  battleResetParity: SCRATCH_BASE + 0x77, // nibble parity 0 high, 1 low
  battleResetByteIdx: SCRATCH_BASE + 0x78, // nibble byte index 0..47 (low byte)
  battleResetByteIdxHi: SCRATCH_BASE + 0x79, // high byte kept 0 for 16-bit X loads
  battleResetCurCanon: SCRATCH_BASE + 0x7a, // canonical value for the live source stage
  talkStyle: SCRATCH_BASE + 0x7b // FRIENDLY contact quote: saved window style ($15FA)
};

// Bank-$28 World Unlocks code/data layout (CPU $28:AC00 / $28:C800).
export const WORLD_DATA_LAYOUT = {
  regionNamePtrs: 0x0000,
  regionWarningPtrs: 0x0020,
  regionRecordCounts: 0x0040,
  records: 0x0050,
  areaBitNamePtrs: 0x0250,
  areaBitWarningPtrs: 0x02f0,
  regionPresetValues: 0x0390,
  areaPresetValues: 0x0396,
  presetNamePtrs: 0x03b4,
  bitMasks: 0x03c0,
  poolStart: 0x03c8
};

// Display labels and warnings are limited to the fixed-width glyph set
// (A-Z, a-z, 0-9, space, /) and to widths that fit the 30-column debug box.
const WORLD_REGION_LABELS = [
  'EAST BAFAL', 'WEST BAFAL', 'CORAL SEA', 'WALON ISLE',
  'LIGAU ISLE', 'LIGAU ALIAS 5', 'LIGAU ALIAS 6', 'LIGAU ALIAS 7',
  'FRONTIER', 'KJARAHT', 'LIGAU FAKE', 'KNIGHTS DOMINION',
  'VALHALLAND', 'NORTHPOINT', 'NORTH ROSALIA', 'SOUTH ROSALIA'
];

const WORLD_REGION_WARNINGS = new Map([
  [5, 'ALIAS NO TOWN ENTRIES'],
  [6, 'ALIAS NO TOWN ENTRIES'],
  [7, 'ALIAS NO TOWN ENTRIES'],
  [10, 'FAKE LIGAU NO TOWNS'],
  [12, 'VALHALLAND NO TOWNS']
]);

const WORLD_AREA_WARNINGS = new Map([
  ['1:6', 'DORADOL BLACK SCREEN'],
  ['7:5', 'IRON ROCK BUG OR ENDING'],
  ['8:4', 'KANT ISLE SCREEN OFF']
]);

const WORLD_PRESET_NAMES = ['SAFE MAPS', 'ALL MAPS', 'NO MAPS', 'SAFE AREAS', 'ALL AREAS', 'NO AREAS'];

const WORLD_STATIC_STRINGS = MENU_LAYOUT.screens.world.strings;

// Screen-effect selector (SYS 0x0D) covers the decoded FieldSub_ScreenEffect
// parameters in the verified order. Each entry is the low byte of a $0Fxx word.
export const FIELD_SCREEN_EFFECTS = [
  { low: 0xe2, name: 'TINT OFF' },
  { low: 0xe3, name: 'TINT ADD FADE IN' },
  { low: 0xe4, name: 'TINT SUB NOW' },
  { low: 0xe5, name: 'TINT SUB NOW' },
  { low: 0xf0, name: 'FADE IN' },
  { low: 0xf1, name: 'FADE OUT' },
  { low: 0xf2, name: 'TINT ADD FADE OUT' },
  { low: 0xf3, name: 'TINT ADD FADE IN' },
  { low: 0xf4, name: 'TINT SUB FADE OUT' },
  { low: 0xf5, name: 'TINT SUB FADE IN' },
  { low: 0xf8, name: 'MOSAIC IN' },
  { low: 0xf9, name: 'MOSAIC OUT' },
  { low: 0xfa, name: 'SET 11AD BIT7' },
  { low: 0xfb, name: 'CLEAR 11AD BIT7' },
  { low: 0xfe, name: 'MOSAIC DARKEN' },
  { low: 0xff, name: 'FLASH WHITE' }
];

// Field-command preview data at $27:F400: 16 screen-effect low bytes, 16
// one-byte name offsets (relative to $27:F400), glyph names, the three 16-bit
// words (W0/W1/W2) of each of the 128 event-battle records at $09:AC00, then
// the 32 city-overlay entries (sound byte + 16-bit field word) at $09:BC00
// (offset 0x400, CPU $27:F800). Both tables are copied from the generated
// reference table. The whole block stays inside one bank-$27 page.
export const FIELD_PREVIEW_LAYOUT = {
  fxValuesOffset: 0x00,
  fxNameOffsetsOffset: 0x10,
  fxNamesOffset: 0x20,
  battleRecordsOffset: 0x100,
  battleRecordCount: 128,
  battleRecordBytes: 6,
  cityRecordsOffset: 0x400,
  cityRecordCount: 32,
  cityRecordBytes: 3,
  magicNameOffsetsOffset: 0x460,
  magicRecordCount: MAGIC_SCHOOL_COUNT * MAGIC_SLOTS_PER_SCHOOL,
  magicPricesOffset: 0x500,
  magicLevelsOffset: 0x5a0,
  magicSchoolOffsetsOffset: 0x5f0,
  magicSchoolCount: MAGIC_SCHOOL_COUNT,
  magicStringsOffset: 0x610,
  magicMaxNameLength: 18,
  magicMaxRowWidth: 28
};

// Audio-track metadata at $28:E200: 45 contiguous entries for $0B00-$0B2C,
// five bytes each (album-track byte with 0 = none, 16-bit line 1 pointer,
// 16-bit line 2 pointer), followed by interned $FF-terminated title glyph
// strings. Pointers are low-16 addresses in bank $28.
export const AUDIO_TRACKS_LAYOUT = {
  trackCount: AUDIO_TRACK_COUNT,
  entryBytes: 5,
  albumOffset: 0,
  line1PointerOffset: 1,
  line2PointerOffset: 3,
  stringsOffset: AUDIO_TRACK_COUNT * 5,
  maxTitleLength: AUDIO_TRACK_MAX_TITLE_LENGTH,
  maxTitleLines: AUDIO_TRACK_MAX_TITLE_LINES,
  noneAlbum: 0
};

// FRIENDLY contact talk quotes at $28:E63A (file 0x14663A), in the free tail
// after the Audio metadata. The lookup table has one byte per runtime sprite
// key: index = tilesetOffset + block * 2 + alt (32 object sets x 24 blocks x 2,
// 1,536 bytes). Each byte is the stream id 0x88 + sprite-class index; entries
// not used by a contact object hold the fallback stream id (0xA9). The 34
// two-line quote streams follow immediately at $28:EC3A (file 0x146C3A).
export const TALK_QUOTES_LAYOUT = {
  tableOffset: 0x663a,
  objectSetCount: 32,
  blocksPerSet: 24,
  entriesPerSet: 24 * 2,
  tableBytes: 32 * 24 * 2,
  streamOffset: 0x6c3a,
  streamBase: 0x88,
  maxLineLength: 21
};

// One two-line quote per visible contact-symbol sprite class (keyed like
// data/references/rs1-monster-families.json spriteClasses), plus a fallback
// for unknown or single_tile_blocks symbols. Each quote is rendered as two
// lines separated by TextCmd_HalfLine ($2E).
export const SPRITE_TALK_QUOTES = {
  'std:09': ['FROZEN STILL AND CALM', 'WE HARM NO ONE'],
  'std:29': ['THE WATCH STAYS CALM', 'PASS IN PEACE'],
  'std:2A': ['THE WATER IS CALM', 'PASS IN PEACE'],
  'std:2C': ['WE MEAN YOU NO HARM', 'WALK ON FRIEND'],
  'std:2D': ['A QUIET NOD HELLO', 'WE WISH YOU PEACE'],
  'std:2F': ['NO CAUSE FOR FEAR', 'GO IN PEACE'],
  'std:32': ['WE HOLD OUR BLADES', 'PASS UNHARMED'],
  'std:35': ['THE CREW STANDS DOWN', 'SAIL IN PEACE'],
  'std:36': ['A GENTLE WAVE HELLO', 'SAFE TRAVELS'],
  'std:37': ['SHE SMILES IN PEACE', 'PASS SAFELY'],
  'std:3B': ['THE OLD FAITH RESTS', 'WE MEAN NO HARM'],
  'std:43': ['WE PIRATES HOLD FIRE', 'PASS IN PEACE'],
  'std:46': ['WE ARE JUST OOZE', 'PASS IN PEACE'],
  'std:47': ['DRY BONES GREET YOU', 'PASS IN PEACE'],
  'std:48': ['WINGS FOLD IN PEACE', 'PASS BELOW'],
  'std:49': ['THE DEAD MEAN NO HARM', 'SHUFFLE ON BY'],
  'std:4A': ['THE OGRE STEPS ASIDE', 'GO IN PEACE'],
  'std:4B': ['A GENTLE BEAST NODS', 'PASS IN PEACE'],
  'std:4C': ['DEMONS KEEP A TRUCE', 'PASS IN PEACE'],
  'std:4D': ['THE FISH LEAPS HELLO', 'WADE IN PEACE'],
  'std:4E': ['THE SWARM MEANS PEACE', 'PASS ON BY'],
  'std:4F': ['THE LIZARD NODS HELLO', 'PASS ON BY'],
  'std:50': ['THE TIDE IS FRIENDLY', 'WADE IN PEACE'],
  'std:51': ['A FLOWER SWAYS HELLO', 'GROW IN PEACE'],
  'std:52': ['A FAIRY SHOWERS PEACE', 'PASS IN PEACE'],
  'std:53': ['THE CAT BLINKS SLOWLY', 'THEN LETS YOU PASS'],
  'std:55': ['THE GREAT SHIP PASSES', 'SAIL IN PEACE'],
  'std:56': ['THE PIRATE SHIP WAITS', 'SAIL IN PEACE'],
  'std:5C': ['THE BRUTE NODS AT YOU', 'PASS IN PEACE'],
  'alt:64-65-66-67': ['A DRAGON GRANTS PEACE', 'PASS BELOW'],
  'alt:68-69-6A-6B': ['A GIANT STEPS SOFTLY', 'WALK ON FREELY'],
  'alt:6C-6D-6E-6F': ['A GREAT BEAST GRAZES', 'PASS UNHARMED'],
  'alt:70-71-72-73': ['THE HORNED ONE BOWS', 'PASS IN PEACE']
};
export const TALK_QUOTE_FALLBACK = ['WE OFFER YOU PEACE', 'TRAVEL UNHARMED'];

export function buildTalkQuoteTexts(reference = MONSTER_FAMILIES_REFERENCE) {
  if (!Array.isArray(reference.spriteClasses) || reference.spriteClasses.length === 0) {
    throw new Error('Monster-family reference has no spriteClasses array');
  }
  const texts = reference.spriteClasses.map((spriteClass) => {
    const lines = SPRITE_TALK_QUOTES[spriteClass.key];
    if (!Array.isArray(lines)) throw new Error(`Missing talk quote for sprite class ${spriteClass.key}`);
    return lines;
  });
  texts.push(TALK_QUOTE_FALLBACK);
  return texts;
}

export const TALK_QUOTE_TEXTS = buildTalkQuoteTexts();
export const TALK_QUOTE_LABELS = [
  ...MONSTER_FAMILIES_REFERENCE.spriteClasses.map((spriteClass) => spriteClass.label),
  'Unknown symbol'
];

const extraQuoteKeys = Object.keys(SPRITE_TALK_QUOTES).filter(
  (key) => !MONSTER_FAMILIES_REFERENCE.spriteClasses.some((spriteClass) => spriteClass.key === key)
);
if (extraQuoteKeys.length > 0) {
  throw new Error(`Talk quotes reference unknown sprite classes: ${extraQuoteKeys.join(', ')}`);
}

const G = {};
for (let i = 0; i < 26; i += 1) {
  G[String.fromCharCode(65 + i)] = 0x8a + i;
  G[String.fromCharCode(97 + i)] = 0xa4 + i;
}
for (let i = 0; i < 10; i += 1) G[String(i)] = 0x80 + i;
G[' '] = 0xd1;
G['/'] = 0xfa;

function glyph(ch) {
  if (!(ch in G)) throw new Error(`No menu glyph for ${JSON.stringify(ch)}`);
  return G[ch];
}

function hex(bytes) {
  return Buffer.from(bytes).toString('hex').toUpperCase();
}
function wordBytes(value) {
  return [value & 0xff, (value >> 8) & 0xff];
}

// Map Warp preview data at $27:A000, in the debug menu's glyph codes:
//   $0000  1,024 x 2-byte rows: byte 0 = area string index (bit 7 = non-normal
//          row flag), byte 1 = Gaia scene string index
//   $0800  1,024-word return-hub table for previous-map repair
//   $1000  area string offset table (16-bit offsets, up to 128 strings)
//   $1100  scene string offset table (16-bit offsets, up to 256 strings)
//   $1300  sparse manual Sub Map table: sorted (word LE16, string offset LE16)
//          entries terminated by word $FFFF
//   $1500  OUT OF RANGE, $1520 NONE, $1540 UNLABELED, $1560 string pool
// Area names stay the literal record `+7` labels the game loads and carry the
// raw two-hex-digit Area ID prefix; Gaia aliases keep their scene key
// separately. For a non-_01 scene the hub is the lowest same-area _01 scene
// word (preferring the same literal area/block); _01 scenes, sentinels, unused,
// stale and non-map words keep 0.
export const GAIA_PREVIEW_LAYOUT = {
  rowTableOffset: 0,
  rowTableBytes: WARP_WORD_COUNT * 2,
  returnTableOffset: 0x0800,
  returnTableBytes: WARP_WORD_COUNT * 2,
  areaOffsetTableOffset: 0x1000,
  areaOffsetTableBytes: 0x100,
  areaIndexLimit: 128,
  sceneOffsetTableOffset: 0x1100,
  sceneOffsetTableBytes: 0x200,
  sceneIndexLimit: 256,
  labelTableOffset: 0x1300,
  labelTableBytes: 0x200,
  labelEntryBytes: 4,
  labelSentinel: 0xffff,
  labelLimit: 127,
  outOfRangeOffset: 0x1500,
  noneOffset: 0x1520,
  unlabeledOffset: 0x1540,
  poolStart: 0x1560,
  specialStringBytes: 0x20,
  nonNormalFlag: 0x80,
  areaIndexMask: 0x7f,
  maxSubMapLength: 24
};

// Preview strings use only the debug menu's fixed-width glyph set: A-Z, a-z,
// 0-9, space and `/`. Apostrophes are dropped (`Monica's` -> `Monicas`); other
// unsupported punctuation becomes a space and runs collapse (`*unused*` ->
// `unused`, `Temple (Light)` -> `Temple Light`).
export function previewGlyphText(text) {
  return String(text)
    .replace(/['\u2019]/g, '')
    .replace(/[^A-Za-z0-9/ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function encodePreviewString(text) {
  const bytes = [];
  for (const ch of previewGlyphText(text)) bytes.push(glyph(ch));
  bytes.push(0xff);
  return Buffer.from(bytes);
}

// Build the bank-$28 World Unlocks data block from the save-editor catalog
// (region/area names, presets, broken-bit metadata) and the EN town-block
// labels in data/en/text.json. Pointer tables hold 16-bit offsets relative to
// LAYOUT.worldDataCpu; zero means "no warning".
export function buildWorldMapData() {
  const D = WORLD_DATA_LAYOUT;
  const chunks = [];
  const offsetByText = new Map();
  let poolLength = 0;
  const addString = (text) => {
    if (offsetByText.has(text)) return offsetByText.get(text);
    for (const ch of text) {
      if (!(ch in G)) {
        throw new Error(`World Unlocks string uses unsupported glyph ${JSON.stringify(ch)}: ${text}`);
      }
    }
    const bytes = Buffer.from([...text].map((ch) => glyph(ch)).concat(0xff));
    const offset = D.poolStart + poolLength;
    offsetByText.set(text, offset);
    chunks.push(bytes);
    poolLength += bytes.length;
    return offset;
  };

  if (!existsSync(EN_TEXT_PATH)) {
    throw new Error('Missing data/en/text.json; run the EN extraction/dump pipeline');
  }
  const textDoc = JSON.parse(readFileSync(EN_TEXT_PATH, 'utf8'));
  const townFamily = (textDoc.families ?? []).find((family) => family.id === 'en-town-blocks');
  if (!townFamily || !Array.isArray(townFamily.labels)) {
    throw new Error('data/en/text.json has no en-town-blocks family');
  }
  const recordsByMap = Array.from({ length: 16 }, () => []);
  for (const label of townFamily.labels) {
    if (!Number.isInteger(label.map) || label.map < 0 || label.map > 15) {
      throw new Error(`en-town-blocks label has invalid map ${label.map}`);
    }
    const record = Buffer.from(label.recordHex ?? '', 'hex');
    if (record.length !== 16) {
      throw new Error(`en-town-blocks record for map ${label.map} is not 16 bytes`);
    }
    const block = Number.isInteger(label.block) ? label.block : recordsByMap[label.map].length;
    if (block !== recordsByMap[label.map].length) {
      throw new Error(`en-town-blocks map ${label.map} blocks are not contiguous at ${block}`);
    }
    if (recordsByMap[label.map].length >= 8) {
      throw new Error(`en-town-blocks map ${label.map} exceeds eight records`);
    }
    const name = previewGlyphText(label.text || (label.lines ?? []).join(' ')).toUpperCase();
    if (!name) throw new Error(`en-town-blocks map ${label.map} block ${block} has an empty label`);
    if (name.length > 18) {
      throw new Error(`en-town-blocks label is too long for the setup page: ${name}`);
    }
    recordsByMap[label.map].push({ flagNibble: record[0], mask: record[1], name });
  }

  const staticOffsets = {};
  for (const [key, text] of Object.entries(WORLD_STATIC_STRINGS)) {
    staticOffsets[key] = addString(text);
  }

  if (WORLD_REGION_LABELS.length !== 16) throw new Error('World Unlocks needs 16 region labels');
  const regionNamePtrs = Buffer.alloc(32);
  WORLD_REGION_LABELS.forEach((name, index) => {
    regionNamePtrs.writeUInt16LE(addString(name), index * 2);
  });
  const regionWarningPtrs = Buffer.alloc(32);
  for (const [bit, text] of WORLD_REGION_WARNINGS) {
    regionWarningPtrs.writeUInt16LE(addString(text), bit * 2);
  }
  const regionRecordCounts = Buffer.from(recordsByMap.map((list) => list.length));
  const records = Buffer.alloc(16 * 8 * 4, 0);
  for (let map = 0; map < 16; map += 1) {
    recordsByMap[map].forEach((entry, index) => {
      const offset = (map * 8 + index) * 4;
      records[offset] = entry.flagNibble;
      records[offset + 1] = entry.mask;
      records.writeUInt16LE(addString(entry.name), offset + 2);
    });
  }

  if (AREA_CONDITION_BYTES.length !== 10) throw new Error('World Unlocks needs 10 area bytes');
  const areaBitNamePtrs = Buffer.alloc(10 * 8 * 2, 0);
  const areaBitWarningPtrs = Buffer.alloc(10 * 8 * 2, 0);
  for (const definition of AREA_CONDITION_BYTES) {
    if (!Number.isInteger(definition.index) || definition.index < 0 || definition.index > 9) {
      throw new Error(`Area definition has invalid index ${definition.index}`);
    }
    if (!Array.isArray(definition.bits) || definition.bits.length !== 8) {
      throw new Error(`Area byte ${definition.index} does not define eight bits`);
    }
    definition.bits.forEach((entry, bit) => {
      if (entry.bit !== bit) throw new Error(`Area byte ${definition.index} bit order mismatch`);
      const name = previewGlyphText(entry.name).toUpperCase();
      if (!name) throw new Error(`Area byte ${definition.index} bit ${bit} has an empty name`);
      if (name.length > 26) throw new Error(`Area bit name is too long: ${name}`);
      const pointerOffset = (definition.index * 8 + bit) * 2;
      areaBitNamePtrs.writeUInt16LE(addString(name), pointerOffset);
      const warning = WORLD_AREA_WARNINGS.get(`${definition.index}:${bit}`);
      if (entry.broken && !warning) {
        throw new Error(`Broken area bit ${definition.index}:${bit} has no display warning`);
      }
      if (warning) {
        if (!entry.broken) throw new Error(`Warning set for non-broken area bit ${definition.index}:${bit}`);
        areaBitWarningPtrs.writeUInt16LE(addString(warning), pointerOffset);
      }
    });
  }

  if (REGION_UNLOCK_PRESETS.map((preset) => preset.id).join(',') !== 'safe,all,none') {
    throw new Error('World Unlocks expects region presets in safe/all/none order');
  }
  const regionPresetValues = Buffer.alloc(6);
  REGION_UNLOCK_PRESETS.forEach((preset, index) => {
    regionPresetValues.writeUInt16LE(preset.value, index * 2);
  });
  if (AREA_CONDITION_PRESETS.map((preset) => preset.id).join(',') !== 'safe,all,none') {
    throw new Error('World Unlocks expects area presets in safe/all/none order');
  }
  const areaPresetValues = Buffer.alloc(30);
  AREA_CONDITION_PRESETS.forEach((preset, index) => {
    if (!Array.isArray(preset.values) || preset.values.length !== 10) {
      throw new Error(`Area preset ${preset.id} must define 10 bytes`);
    }
    preset.values.forEach((value, byteIndex) => {
      areaPresetValues[index * 10 + byteIndex] = value & 0xff;
    });
  });
  const presetNamePtrs = Buffer.alloc(12);
  WORLD_PRESET_NAMES.forEach((name, index) => {
    presetNamePtrs.writeUInt16LE(addString(name), index * 2);
  });
  const bitMasks = Buffer.from([0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80]);

  const pool = Buffer.concat(chunks);
  const data = Buffer.alloc(D.poolStart + pool.length, 0);
  const place = (buffer, offset, name) => {
    if (offset < 0 || offset + buffer.length > D.poolStart) {
      throw new Error(`World Unlocks ${name} overflows the fixed data area`);
    }
    buffer.copy(data, offset);
  };
  place(regionNamePtrs, D.regionNamePtrs, 'region name pointers');
  place(regionWarningPtrs, D.regionWarningPtrs, 'region warning pointers');
  place(regionRecordCounts, D.regionRecordCounts, 'region record counts');
  place(records, D.records, 'town records');
  place(areaBitNamePtrs, D.areaBitNamePtrs, 'area bit name pointers');
  place(areaBitWarningPtrs, D.areaBitWarningPtrs, 'area bit warning pointers');
  place(regionPresetValues, D.regionPresetValues, 'region presets');
  place(areaPresetValues, D.areaPresetValues, 'area presets');
  place(presetNamePtrs, D.presetNamePtrs, 'preset names');
  place(bitMasks, D.bitMasks, 'bit masks');
  pool.copy(data, D.poolStart);
  return {
    data,
    staticOffsets,
    recordCount: townFamily.labels.length,
    regionCounts: recordsByMap.map((list) => list.length),
    stringCount: offsetByText.size
  };
}

function loadWarpPreviewEntries() {
  const areaNames = loadAreaNames();
  const text = readFileSync(WARP_TABLES_PATH, 'utf8');
  const rows = new Array(WARP_WORD_COUNT).fill(null);
  for (const line of text.split(/\r?\n/)) {
    if (!/^\| [0-9A-F]{2} \| [0-9A-F]{2} \| [0-9A-F]{4} \|/.test(line)) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.length < 8) throw new Error('Malformed warp-table row in rs1-warp-tables.md');
    const word = Number.parseInt(cells[2], 16);
    if (word < WARP_WORD_FIRST || word > WARP_WORD_LAST) continue;
    const areaMap = cells[3];
    const areaIdCell = cells[4];
    const sceneKey = cells[5];
    let type;
    let areaText;
    let sceneText;
    if (areaIdCell.startsWith('$')) {
      const areaId = Number.parseInt(areaIdCell.slice(1), 16);
      const areaName = areaNames.get(areaId);
      if (!areaName) throw new Error(`No area name for warp-table row ${cells[2]} area ${areaIdCell}`);
      type = 'normal';
      areaText = `${areaIdCell.slice(1)} ${areaName}`;
      sceneText = sceneKey || 'NONE';
    } else if (areaMap === '*Unused*') {
      type = 'unused';
      areaText = 'N/A UNUSED';
      sceneText = 'NONE';
    } else if (areaMap === '*Previous map*' || areaMap === '*Previous map (+1 Y)*') {
      type = 'special';
      areaText = 'N/A PREVIOUS MAP';
      sceneText = 'NONE';
    } else if (areaMap.startsWith('*Stale record')) {
      type = 'stale';
      areaText = 'N/A STALE RECORD';
      sceneText = 'NONE';
    } else {
      throw new Error(`Unrecognized warp-table row for word ${cells[2]}`);
    }
    rows[word - WARP_WORD_FIRST] = { type, areaText, sceneText, areaMap, areaIdCell, sceneKey };
  }
  const missing = rows.findIndex((row) => !row);
  if (missing >= 0) {
    throw new Error(`Warp-table preview is missing word $${(WARP_WORD_FIRST + missing).toString(16).toUpperCase()}`);
  }
  return rows;
}

function buildReturnHubTable(rows) {
  const gaia = loadGaiaGroups();
  const rowsByWord = new Map();
  rows.forEach((row, index) => rowsByWord.set(WARP_WORD_FIRST + index, row));
  const hubsByArea = new Map();
  for (const [word, meta] of gaia.words) {
    if (!/_01$/.test(meta.sceneKey)) continue;
    const row = rowsByWord.get(word);
    if (!row || row.type !== 'normal') continue;
    const list = hubsByArea.get(meta.areaSlug) ?? [];
    list.push({ word, row });
    hubsByArea.set(meta.areaSlug, list);
  }
  const table = Buffer.alloc(GAIA_PREVIEW_LAYOUT.returnTableBytes);
  rows.forEach((row, index) => {
    if (row.type !== 'normal') return;
    const word = WARP_WORD_FIRST + index;
    const meta = gaia.words.get(word);
    if (!meta || /_01$/.test(meta.sceneKey)) return;
    const candidates = hubsByArea.get(meta.areaSlug) ?? [];
    if (candidates.length === 0) return;
    const sameArea = candidates.filter((candidate) => candidate.row.areaMap === row.areaMap);
    const areaPool = sameArea.length > 0 ? sameArea : candidates;
    const sameBlock = areaPool.filter((candidate) => (candidate.word >> 8) === (word >> 8));
    const pool = sameBlock.length > 0 ? sameBlock : areaPool;
    const hubWord = pool.reduce((min, candidate) => Math.min(min, candidate.word), 0xffff);
    table.writeUInt16LE(hubWord, index * 2);
  });
  return table;
}

export function buildGaiaPreviewData(rows = loadWarpPreviewEntries(), labels = loadWarpLabels()) {
  if (rows.length !== WARP_WORD_COUNT) {
    throw new Error(`Gaia preview needs ${WARP_WORD_COUNT} word entries, got ${rows.length}`);
  }
  const interned = new Map();
  const chunks = [];
  let cursor = GAIA_PREVIEW_LAYOUT.poolStart;
  const intern = (text) => {
    const display = previewGlyphText(text);
    if (interned.has(display)) return interned.get(display);
    const bytes = encodePreviewString(display);
    if (cursor + bytes.length > LAYOUT.handlerCpu - LAYOUT.gaiaCpu) {
      throw new Error(`Gaia preview string pool overlaps the handler at $27:${LAYOUT.handlerCpu.toString(16).toUpperCase()}`);
    }
    const offset = cursor;
    interned.set(display, offset);
    chunks.push({ offset, bytes });
    cursor += bytes.length;
    return offset;
  };
  const areaIndex = new Map();
  const areaOffsets = [];
  const sceneIndex = new Map();
  const sceneOffsets = [];
  const indexOf = (map, offsets, limit, text, kind) => {
    const display = previewGlyphText(text);
    if (map.has(display)) return map.get(display);
    const index = offsets.length;
    if (index >= limit) throw new Error(`Gaia preview has too many unique ${kind} strings (${limit} max)`);
    offsets.push(intern(display));
    map.set(display, index);
    return index;
  };
  const rowTable = Buffer.alloc(GAIA_PREVIEW_LAYOUT.rowTableBytes, 0xff);
  rows.forEach((row, index) => {
    const area = indexOf(areaIndex, areaOffsets, GAIA_PREVIEW_LAYOUT.areaIndexLimit, row.areaText, 'area');
    const scene = indexOf(sceneIndex, sceneOffsets, GAIA_PREVIEW_LAYOUT.sceneIndexLimit, row.sceneText, 'scene');
    rowTable[index * 2] = area | (row.type === 'normal' ? 0 : GAIA_PREVIEW_LAYOUT.nonNormalFlag);
    rowTable[index * 2 + 1] = scene;
  });
  const labelEntries = [];
  for (const [word, entry] of [...labels.entries()].sort((a, b) => a[0] - b[0])) {
    if (!entry.subMap) continue;
    const raw = entry.subMap;
    // The manual sidecar marks void rooms as *unused*; keep the sidecar text
    // untouched and show VOID in the debug menu preview.
    const display = /^\*unused\*$/i.test(raw.trim()) ? 'VOID' : previewGlyphText(raw);
    if (raw.length > GAIA_PREVIEW_LAYOUT.maxSubMapLength || display.length > GAIA_PREVIEW_LAYOUT.maxSubMapLength) {
      throw new Error(
        `Warp label $${word.toString(16).toUpperCase().padStart(4, '0')} is longer than ` +
          `${GAIA_PREVIEW_LAYOUT.maxSubMapLength} characters after display cleanup: ${JSON.stringify(raw)}`
      );
    }
    if (display.length === 0) throw new Error(`Warp label $${word.toString(16).toUpperCase()} is empty after display cleanup`);
    labelEntries.push({ word, offset: intern(display), raw, display });
  }
  if (labelEntries.length > GAIA_PREVIEW_LAYOUT.labelLimit) {
    throw new Error(`Gaia preview has too many Sub Map labels (${GAIA_PREVIEW_LAYOUT.labelLimit} max)`);
  }
  const areaOffsetTable = Buffer.alloc(GAIA_PREVIEW_LAYOUT.areaOffsetTableBytes, 0xff);
  areaOffsets.forEach((offset, index) => areaOffsetTable.writeUInt16LE(offset, index * 2));
  const sceneOffsetTable = Buffer.alloc(GAIA_PREVIEW_LAYOUT.sceneOffsetTableBytes, 0xff);
  sceneOffsets.forEach((offset, index) => sceneOffsetTable.writeUInt16LE(offset, index * 2));
  const labelTable = Buffer.alloc(GAIA_PREVIEW_LAYOUT.labelTableBytes, 0xff);
  labelEntries.forEach((entry, index) => {
    const base = index * GAIA_PREVIEW_LAYOUT.labelEntryBytes;
    labelTable.writeUInt16LE(entry.word, base);
    labelTable.writeUInt16LE(entry.offset, base + 2);
  });
  if ((labelEntries.length + 1) * GAIA_PREVIEW_LAYOUT.labelEntryBytes > GAIA_PREVIEW_LAYOUT.labelTableBytes) {
    throw new Error('Gaia preview Sub Map label table has no room for its terminator');
  }
  labelTable.writeUInt16LE(GAIA_PREVIEW_LAYOUT.labelSentinel, labelEntries.length * GAIA_PREVIEW_LAYOUT.labelEntryBytes);
  const returnTable = buildReturnHubTable(rows);
  const specials = [
    { offset: GAIA_PREVIEW_LAYOUT.outOfRangeOffset, bytes: encodePreviewString('OUT OF RANGE') },
    { offset: GAIA_PREVIEW_LAYOUT.noneOffset, bytes: encodePreviewString('NONE') },
    { offset: GAIA_PREVIEW_LAYOUT.unlabeledOffset, bytes: encodePreviewString('UNLABELED') }
  ];
  for (const special of specials) {
    if (special.bytes.length > GAIA_PREVIEW_LAYOUT.specialStringBytes) {
      throw new Error('Gaia preview special string is too long');
    }
  }
  const data = Buffer.alloc(cursor, 0xff);
  rowTable.copy(data, GAIA_PREVIEW_LAYOUT.rowTableOffset);
  returnTable.copy(data, GAIA_PREVIEW_LAYOUT.returnTableOffset);
  areaOffsetTable.copy(data, GAIA_PREVIEW_LAYOUT.areaOffsetTableOffset);
  sceneOffsetTable.copy(data, GAIA_PREVIEW_LAYOUT.sceneOffsetTableOffset);
  labelTable.copy(data, GAIA_PREVIEW_LAYOUT.labelTableOffset);
  for (const special of specials) special.bytes.copy(data, special.offset);
  for (const chunk of chunks) chunk.bytes.copy(data, chunk.offset);
  return {
    data,
    table: rowTable,
    rowTable,
    returnTable,
    areaOffsetTable,
    sceneOffsetTable,
    labelTable,
    labelEntries,
    areaStrings: areaOffsets.length,
    sceneStrings: sceneOffsets.length,
    stringCount: interned.size,
    specialStrings: specials.length
  };
}

function parseBattleWord(cell, label) {
  if (cell === 'none') return 0x00ff;
  if (!/^\$[0-9A-F]{4}$/.test(cell)) throw new Error(`Malformed event-battle word for ${label}: ${cell}`);
  return Number.parseInt(cell.slice(1), 16);
}

function loadEventBattlePreviewRecords() {
  if (!existsSync(FIELD_COMMAND_TABLES_PATH)) {
    throw new Error('Missing data/references/rs1-field-command-tables.md; run node tools/build-field-command-tables.mjs --write');
  }
  const text = readFileSync(FIELD_COMMAND_TABLES_PATH, 'utf8');
  const records = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (!/^\| [0-9A-F]{2} +\| 0E[0-9A-F]{2} +\| \$[0-9A-F]{4} +\|/.test(line)) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.length !== 6) throw new Error(`Malformed event-battle row in rs1-field-command-tables.md: ${line}`);
    const low = Number.parseInt(cells[0], 16);
    if (low < 0x80) throw new Error(`Unexpected event-battle low byte ${cells[0]}`);
    records.set(low, {
      pre: parseBattleWord(cells[3], cells[1]),
      middle: parseBattleWord(cells[4], cells[1]),
      post: parseBattleWord(cells[5], cells[1])
    });
  }
  if (records.size !== FIELD_PREVIEW_LAYOUT.battleRecordCount) {
    throw new Error(`Field preview needs ${FIELD_PREVIEW_LAYOUT.battleRecordCount} event-battle records, got ${records.size}`);
  }
  return records;
}

function parsePreviewHexByte(cell, label) {
  if (!/^\$[0-9A-F]{2}$/.test(cell)) throw new Error(`Malformed city-overlay byte for ${label}: ${cell}`);
  return Number.parseInt(cell.slice(1), 16);
}

function parsePreviewHexWord(cell, label) {
  if (!/^\$[0-9A-F]{4}$/.test(cell)) throw new Error(`Malformed city-overlay word for ${label}: ${cell}`);
  return Number.parseInt(cell.slice(1), 16);
}

function loadCityOverlayPreviewRecords() {
  if (!existsSync(FIELD_COMMAND_TABLES_PATH)) {
    throw new Error('Missing data/references/rs1-field-command-tables.md; run node tools/build-field-command-tables.mjs --write');
  }
  const text = readFileSync(FIELD_COMMAND_TABLES_PATH, 'utf8');
  const records = new Map();
  let inSection = false;
  for (const line of text.split(/\r?\n/)) {
    if (line === '## $0C00-$0CFF city overlay') {
      inSection = true;
      continue;
    }
    if (inSection && line.startsWith('## ')) break;
    if (!inSection || !/^\| [0-9A-F]{2} +\| 0C[0-9A-F]{2} +\|/.test(line)) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.length < 5) throw new Error(`Malformed city-overlay row in rs1-field-command-tables.md: ${line}`);
    const low = Number.parseInt(cells[0], 16);
    if (low < 0x60 || low > 0x7f) throw new Error(`Unexpected city-overlay low byte ${cells[0]}`);
    if (cells[1] !== `0C${cells[0]}`) throw new Error(`City-overlay word mismatch for ${cells[0]}: ${cells[1]}`);
    records.set(low, {
      sound: parsePreviewHexByte(cells[2], cells[1]),
      word: parsePreviewHexWord(cells[3], cells[1])
    });
  }
  if (records.size !== FIELD_PREVIEW_LAYOUT.cityRecordCount) {
    throw new Error(
      `Field preview needs ${FIELD_PREVIEW_LAYOUT.cityRecordCount} city-overlay records, got ${records.size}`
    );
  }
  return records;
}

function loadMagicShopPreviewRecords() {
  if (!existsSync(FIELD_COMMAND_TABLES_PATH)) {
    throw new Error('Missing data/references/rs1-field-command-tables.md; run node tools/build-field-command-tables.mjs --write');
  }
  const text = readFileSync(FIELD_COMMAND_TABLES_PATH, 'utf8');
  const schoolIndex = new Map(MAGIC_SCHOOL_NAMES.map((name, index) => [name, index]));
  const records = new Map();
  let inSection = false;
  for (const line of text.split(/\r?\n/)) {
    if (line === '## $0C40-$0C5F magic shops') {
      inSection = true;
      continue;
    }
    if (inSection && line.startsWith('## ')) break;
    if (!inSection || !line.startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.length !== 8) continue;
    const school = schoolIndex.get(cells[0]);
    if (school === undefined) continue;
    const slot = Number.parseInt(cells[1], 10);
    const price = Number.parseInt(cells[5], 10);
    const level = Number.parseInt(cells[6], 10);
    if (!(slot >= 1 && slot <= MAGIC_SLOTS_PER_SCHOOL)) {
      throw new Error(`Malformed magic-shop slot in rs1-field-command-tables.md: ${line}`);
    }
    if (!Number.isFinite(price) || !Number.isFinite(level)) {
      throw new Error(`Malformed magic-shop price/level in rs1-field-command-tables.md: ${line}`);
    }
    const index = school * MAGIC_SLOTS_PER_SCHOOL + slot - 1;
    if (records.has(index)) throw new Error(`Duplicate magic-shop row ${index} in rs1-field-command-tables.md`);
    records.set(index, { index, name: cells[4], price, level });
  }
  if (records.size !== FIELD_PREVIEW_LAYOUT.magicRecordCount) {
    throw new Error(
      `Field preview needs ${FIELD_PREVIEW_LAYOUT.magicRecordCount} magic-shop rows, got ${records.size}`
    );
  }
  return records;
}

export function buildFieldPreviewData() {
  const nameBytes = [];
  const nameOffsets = [];
  for (const effect of FIELD_SCREEN_EFFECTS) {
    const offset = FIELD_PREVIEW_LAYOUT.fxNamesOffset + nameBytes.length;
    if (offset > 0xff) throw new Error('Screen-effect name pool exceeds one-byte offsets');
    nameOffsets.push(offset);
    for (const ch of effect.name) nameBytes.push(glyph(ch));
    nameBytes.push(0xff);
  }
  if (FIELD_PREVIEW_LAYOUT.fxNamesOffset + nameBytes.length > FIELD_PREVIEW_LAYOUT.battleRecordsOffset) {
    throw new Error('Screen-effect names overlap the event-battle records');
  }
  const battleRecords = loadEventBattlePreviewRecords();
  const cityRecords = loadCityOverlayPreviewRecords();
  const magicRecords = loadMagicShopPreviewRecords();

  const magicNamePointers = Buffer.alloc(FIELD_PREVIEW_LAYOUT.magicRecordCount * 2);
  const magicPrices = Buffer.alloc(FIELD_PREVIEW_LAYOUT.magicRecordCount * 2);
  const magicLevels = Buffer.alloc(FIELD_PREVIEW_LAYOUT.magicRecordCount);
  const magicSchoolPointers = Buffer.alloc(FIELD_PREVIEW_LAYOUT.magicSchoolCount * 2);
  const magicChunks = [];
  let magicCursor = FIELD_PREVIEW_LAYOUT.magicStringsOffset;
  const bankEnd = 0xc00;
  const pushMagicString = (text, label) => {
    const bytes = encodePreviewString(text);
    if (magicCursor + bytes.length > bankEnd) {
      throw new Error(`Magic-shop preview string pool overflows bank $27 at ${label}`);
    }
    const pointer = (LAYOUT.fieldPreviewCpu + magicCursor) & 0xffff;
    magicChunks.push({ offset: magicCursor, bytes });
    magicCursor += bytes.length;
    return pointer;
  };
  MAGIC_SCHOOL_NAMES.forEach((name, school) => {
    magicSchoolPointers.writeUInt16LE(pushMagicString(name, `school ${name}`), school * 2);
  });
  for (let index = 0; index < FIELD_PREVIEW_LAYOUT.magicRecordCount; index += 1) {
    const record = magicRecords.get(index);
    const display = previewGlyphText(record.name);
    if (display.length === 0 || display.length > FIELD_PREVIEW_LAYOUT.magicMaxNameLength) {
      throw new Error(
        `Magic-shop spell ${index} name is ${display.length} glyphs (max ${FIELD_PREVIEW_LAYOUT.magicMaxNameLength}): ${JSON.stringify(record.name)}`
      );
    }
    const rowWidth = 1 + 1 + display.length + 1 + 4 + 1 + 1 + String(record.level).length;
    if (rowWidth > FIELD_PREVIEW_LAYOUT.magicMaxRowWidth) {
      throw new Error(
        `Magic-shop spell ${index} row is ${rowWidth} glyphs (max ${FIELD_PREVIEW_LAYOUT.magicMaxRowWidth}): ${display}`
      );
    }
    magicNamePointers.writeUInt16LE(pushMagicString(display, `spell ${record.name}`), index * 2);
    magicPrices.writeUInt16LE(record.price, index * 2);
    magicLevels[index] = record.level;
  }

  const cityEnd = FIELD_PREVIEW_LAYOUT.cityRecordsOffset +
    FIELD_PREVIEW_LAYOUT.cityRecordCount * FIELD_PREVIEW_LAYOUT.cityRecordBytes;
  const length = Math.max(cityEnd, magicCursor);
  const data = Buffer.alloc(length, 0xff);
  FIELD_SCREEN_EFFECTS.forEach((effect, index) => {
    data[FIELD_PREVIEW_LAYOUT.fxValuesOffset + index] = effect.low;
    data[FIELD_PREVIEW_LAYOUT.fxNameOffsetsOffset + index] = nameOffsets[index];
  });
  Buffer.from(nameBytes).copy(data, FIELD_PREVIEW_LAYOUT.fxNamesOffset);
  for (let low = 0x80; low <= 0xff; low += 1) {
    const record = battleRecords.get(low);
    const base = FIELD_PREVIEW_LAYOUT.battleRecordsOffset + (low - 0x80) * FIELD_PREVIEW_LAYOUT.battleRecordBytes;
    data.writeUInt16LE(record.pre, base);
    data.writeUInt16LE(record.middle, base + 2);
    data.writeUInt16LE(record.post, base + 4);
  }
  for (let index = 0; index < FIELD_PREVIEW_LAYOUT.cityRecordCount; index += 1) {
    const low = 0x60 + index;
    const record = cityRecords.get(low);
    const base = FIELD_PREVIEW_LAYOUT.cityRecordsOffset + index * FIELD_PREVIEW_LAYOUT.cityRecordBytes;
    data[base] = record.sound;
    data.writeUInt16LE(record.word, base + 1);
  }
  magicNamePointers.copy(data, FIELD_PREVIEW_LAYOUT.magicNameOffsetsOffset);
  magicPrices.copy(data, FIELD_PREVIEW_LAYOUT.magicPricesOffset);
  magicLevels.copy(data, FIELD_PREVIEW_LAYOUT.magicLevelsOffset);
  magicSchoolPointers.copy(data, FIELD_PREVIEW_LAYOUT.magicSchoolOffsetsOffset);
  for (const chunk of magicChunks) chunk.bytes.copy(data, chunk.offset);
  return data;
}

// Build the bank-$28 audio-track metadata block from the tracked sidecar.
// Each of the 45 entries is [albumTrack, line1Ptr LE16, line2Ptr LE16]; zero
// means no album track or no title line. Pointers are low-16 addresses in
// bank $28, and title strings are interned as $FF-terminated glyph bytes.
export function buildAudioTrackData(metadata = loadAudioTrackMetadata()) {
  const layout = AUDIO_TRACKS_LAYOUT;
  const entries = Buffer.alloc(layout.trackCount * layout.entryBytes, 0);
  const chunks = [];
  const interned = new Map();
  let cursor = layout.stringsOffset;
  let titleLineCount = 0;
  const pointerOffsets = [layout.line1PointerOffset, layout.line2PointerOffset];
  const intern = (raw, label) => {
    const display = previewGlyphText(raw);
    if (display.length === 0) throw new Error(`Audio title ${label} has no drawable glyphs`);
    if (display.length > layout.maxTitleLength) {
      throw new Error(
        `Audio title ${label} is ${display.length} glyphs (max ${layout.maxTitleLength}): ${JSON.stringify(raw)}`
      );
    }
    if (interned.has(display)) return interned.get(display);
    const bytes = encodePreviewString(display);
    const cpu = LAYOUT.audioTracksCpu + cursor;
    if ((cpu >> 16) !== (LAYOUT.audioTracksCpu >> 16)) {
      throw new Error(`Audio title pool crosses bank $28 at ${label}`);
    }
    if (LAYOUT.audioTracksFile + cursor + bytes.length > LAYOUT.bank28EndFile) {
      throw new Error(`Audio title pool overflows bank $28 tail at ${label}`);
    }
    const pointer = cpu & 0xffff;
    chunks.push({ offset: cursor, bytes });
    interned.set(display, pointer);
    cursor += bytes.length;
    return pointer;
  };
  for (let low = 0; low < layout.trackCount; low += 1) {
    const key = low.toString(16).toUpperCase().padStart(2, '0');
    const track = metadata.tracks[key];
    if (!track) throw new Error(`Audio track metadata is missing track $${key}`);
    const base = low * layout.entryBytes;
    entries[base + layout.albumOffset] = track.albumTrack ?? layout.noneAlbum;
    if (track.titleLines.length > layout.maxTitleLines) {
      throw new Error(`Audio track $${key} has too many title lines`);
    }
    track.titleLines.forEach((line, index) => {
      const pointer = intern(line, `$${key} line ${index + 1}`);
      entries.writeUInt16LE(pointer, base + pointerOffsets[index]);
      titleLineCount += 1;
    });
  }
  const data = Buffer.alloc(cursor, 0xff);
  entries.copy(data, 0);
  for (const chunk of chunks) chunk.bytes.copy(data, chunk.offset);
  return { data, trackCount: layout.trackCount, titleLines: titleLineCount, stringCount: interned.size, bytes: data.length };
}

// Build the FRIENDLY contact quote block: a 1,536-byte sprite-class lookup
// table indexed by tilesetOffset + block * 2 + alt (value = stream id 0x88 +
// class index, default fallback 0xA9) followed by the 34 quote streams.
export function buildTalkQuoteData(reference = MONSTER_FAMILIES_REFERENCE) {
  if (!reference || !Array.isArray(reference.symbols) || !Array.isArray(reference.spriteClasses) || !Array.isArray(reference.objects)) {
    throw new Error('Monster-family reference is missing symbols, spriteClasses or objects');
  }
  if (TALK_QUOTES_LAYOUT.streamBase !== STREAM_IDS.talkQuoteBase) {
    throw new Error('Talk quote stream base does not match STREAM_IDS.talkQuoteBase');
  }
  const texts = buildTalkQuoteTexts(reference);
  const classCount = reference.spriteClasses.length;
  const fallbackStreamId = TALK_QUOTES_LAYOUT.streamBase + classCount;
  if (fallbackStreamId > 0xff) throw new Error('Talk quote stream ids exceed one byte');
  if (TALK_QUOTES_LAYOUT.tableBytes !== TALK_QUOTES_LAYOUT.objectSetCount * TALK_QUOTES_LAYOUT.entriesPerSet) {
    throw new Error('Talk quote lookup table size does not match its object-set dimensions');
  }
  const table = Buffer.alloc(TALK_QUOTES_LAYOUT.tableBytes, fallbackStreamId);
  const usedEntries = new Set();
  for (const object of reference.objects) {
    if (!/^[0-9A-F]{2}$/.test(object.objectSet ?? '')) {
      throw new Error(`Contact object ${object.map}:${object.object} has an invalid objectSet`);
    }
    if (!/^[0-9A-F]{2}$/.test(object.gfx ?? '') || !/^[0-9A-F]{2}$/.test(object.facingMove ?? '')) {
      throw new Error(`Contact object ${object.map}:${object.object} has invalid gfx/facingMove bytes`);
    }
    const objectSet = Number.parseInt(object.objectSet, 16);
    const block = Number.parseInt(object.gfx, 16) & 0x1f;
    const alt = (Number.parseInt(object.facingMove, 16) >> 7) & 1;
    if (objectSet >= TALK_QUOTES_LAYOUT.objectSetCount || block >= TALK_QUOTES_LAYOUT.blocksPerSet) {
      throw new Error(`Contact object ${object.map}:${object.object} is outside the sprite lookup dimensions`);
    }
    const spriteClass = reference.spriteClasses[object.spriteClassIndex];
    if (!spriteClass || spriteClass.key !== object.spriteClass) {
      throw new Error(`Contact object ${object.map}:${object.object} has an invalid spriteClassIndex`);
    }
    const index = objectSet * TALK_QUOTES_LAYOUT.entriesPerSet + block * 2 + alt;
    const streamId = TALK_QUOTES_LAYOUT.streamBase + object.spriteClassIndex;
    if (usedEntries.has(index) && table[index] !== streamId) {
      throw new Error(`Sprite lookup entry ${index} maps to conflicting quote streams`);
    }
    usedEntries.add(index);
    table[index] = streamId;
  }
  const chunks = [];
  const streamOffsets = [];
  let cursor = TALK_QUOTES_LAYOUT.streamOffset;
  for (let index = 0; index < texts.length; index += 1) {
    const bytes = buildTalkQuoteStream(index, texts);
    streamOffsets.push(cursor);
    chunks.push(bytes);
    cursor += bytes.length;
  }
  const streamData = Buffer.concat(chunks);
  if (TALK_QUOTES_LAYOUT.streamOffset !== TALK_QUOTES_LAYOUT.tableOffset + TALK_QUOTES_LAYOUT.tableBytes) {
    throw new Error('Talk quote streams must directly follow the lookup table');
  }
  const data = Buffer.concat([table, streamData]);
  return {
    data,
    table,
    streamData,
    streamOffsets,
    streamEndOffset: cursor,
    streamCount: texts.length,
    classCount,
    fallbackStreamId,
    usedEntries: usedEntries.size,
    tableBytes: table.length
  };
}

// ---------------------------------------------------------------------------
// 65816 mini-emitter (M=8, X/Y=16 for all generated code unless noted)
// ---------------------------------------------------------------------------

class Asm {
  constructor(baseCpu) {
    this.baseCpu = baseCpu;
    this.code = [];
    this.labels = new Map();
    this.fixups = [];
  }

  get pos() {
    return this.code.length;
  }

  label(name) {
    if (this.labels.has(name)) throw new Error(`Duplicate asm label ${name}`);
    this.labels.set(name, this.pos);
    return name;
  }

  emit(...bytes) {
    for (const byte of bytes) this.code.push(byte & 0xff);
  }

  imm(op, value) {
    this.emit(op, value & 0xff);
  }

  abs16(op, label) {
    this.emit(op);
    const pos = this.code.length;
    this.code.push(0, 0);
    this.fixups.push({ type: 'abs16', pos, label });
  }

  rel(op, label) {
    this.emit(op);
    const pos = this.code.length;
    this.code.push(0);
    this.fixups.push({ type: 'rel8', pos, label });
  }

  long(op, addr) {
    this.emit(op, addr & 0xff, (addr >> 8) & 0xff, (addr >> 16) & 0xff);
  }

  longLabel(op, label) {
    this.emit(op);
    const pos = this.code.length;
    this.code.push(0, 0, 0);
    this.fixups.push({ type: 'long27', pos, label });
  }

  // Addresses above $FFFF carry their bank (for the $7F scratch area); plain
  // 16-bit offsets default to the $7E work-RAM bank.
  static longAddr(addr) { return addr > 0xffff ? addr : (0x7e0000 | addr); }
  ldaLong(addr) { this.long(0xaf, Asm.longAddr(addr)); }
  ldaLongX(addr) { this.long(0xbf, addr); }
  staLong(addr) { this.long(0x8f, Asm.longAddr(addr)); }
  staLongX(addr) { this.long(0x9f, addr); }
  andLong(addr) { this.long(0x2f, Asm.longAddr(addr)); }
  oraLong(addr) { this.long(0x0f, Asm.longAddr(addr)); }
  eorLong(addr) { this.long(0x4f, Asm.longAddr(addr)); }
  cmpLong(addr) { this.long(0xcf, Asm.longAddr(addr)); }
  adcLong(addr) { this.long(0x6f, Asm.longAddr(addr)); }
  sbcLong(addr) { this.long(0xef, Asm.longAddr(addr)); }
  ldaImm(v) { this.imm(0xa9, v); }
  ldaImm16(v) { this.emit(0xa9, v & 0xff, (v >> 8) & 0xff); }
  andImm(v) { this.imm(0x29, v); }
  andImm16(v) { this.emit(0x29, v & 0xff, (v >> 8) & 0xff); }
  oraImm(v) { this.imm(0x09, v); }
  eorImm(v) { this.imm(0x49, v); }
  cmpImm(v) { this.imm(0xc9, v); }
  cmpImm16(v) { this.emit(0xc9, v & 0xff, (v >> 8) & 0xff); }
  adcImm(v) { this.imm(0x69, v); }
  sbcImm(v) { this.imm(0xe9, v); }
  sbcImm16(v) { this.emit(0xe9, v & 0xff, (v >> 8) & 0xff); }
  bitImm(v) { this.imm(0x89, v); }
  ldxImm(v) { this.emit(0xa2, v & 0xff, (v >> 8) & 0xff); }
  ldyImm(v) { this.emit(0xa0, v & 0xff, (v >> 8) & 0xff); }
  ldxImmLabel(label, offset = 0) {
    this.emit(0xa2);
    const pos = this.code.length;
    this.code.push(0, 0);
    this.fixups.push({ type: 'label16', pos, label, offset });
  }
  jsr(label) { this.abs16(0x20, label); }
  jmp(label) { this.abs16(0x4c, label); }
  bne(label) { this.rel(0xd0, label); }
  beq(label) { this.rel(0xf0, label); }
  bcc(label) { this.rel(0x90, label); }
  bcs(label) { this.rel(0xb0, label); }
  bra(label) { this.rel(0x80, label); }
  bmi(label) { this.rel(0x30, label); }
  bpl(label) { this.rel(0x10, label); }
  jsl(addr) { this.long(0x22, addr); }
  jml(addr) { this.long(0x5c, addr); }
  ldaLongLabelPlus(label, offset = 0) {
    this.emit(0xaf);
    const pos = this.code.length;
    this.code.push(0, 0, 0);
    this.fixups.push({ type: 'long27plus', pos, label, offset });
  }

  resolve() {
    for (const fixup of this.fixups) {
      const labelPos = this.labels.get(fixup.label);
      if (labelPos === undefined) throw new Error(`Missing asm label ${fixup.label}`);
      if (fixup.type === 'rel8') {
        const delta = labelPos - (fixup.pos + 1);
        if (delta < -128 || delta > 127) throw new Error(`Branch out of range to ${fixup.label}: ${delta}`);
        this.code[fixup.pos] = delta & 0xff;
      } else if (fixup.type === 'abs16') {
        const value = this.baseCpu + labelPos;
        this.code[fixup.pos] = value & 0xff;
        this.code[fixup.pos + 1] = (value >> 8) & 0xff;
      } else if (fixup.type === 'label16') {
        const value = this.baseCpu + labelPos + (fixup.offset ?? 0);
        this.code[fixup.pos] = value & 0xff;
        this.code[fixup.pos + 1] = (value >> 8) & 0xff;
      } else {
        const value = 0x270000 | (this.baseCpu + labelPos + (fixup.offset ?? 0));
        this.code[fixup.pos] = value & 0xff;
        this.code[fixup.pos + 1] = (value >> 8) & 0xff;
        this.code[fixup.pos + 2] = (value >> 16) & 0xff;
      }
    }
    return Buffer.from(this.code);
  }
}

// ---------------------------------------------------------------------------
// Stream builder
// ---------------------------------------------------------------------------

class Stream {
  constructor() { this.bytes = []; }
  emit(...bytes) { for (const b of bytes) this.bytes.push(b & 0xff); }
  text(str) { for (const c of str) this.bytes.push(glyph(c)); }
  fixed(str) {
    // SYS 09 mode 04 draws inline glyph bytes with the fixed-width putChar
    // path, avoiding the EN VWF pixel cursor that mid-row Col jumps leave stale.
    this.sys(0x09, 0x04);
    this.text(str);
    this.emit(0xff);
  }
  sys(id, ...operands) { this.emit(0x40, id, ...operands); }
  choice(label) { this.emit(0x18); this.text(label); }
  goto(id) { this.emit(0x00, id); }
  end() { this.emit(0x1a); }
  bytesOut() { return Buffer.from(this.bytes); }
}

function pairGoto(id) { return [0x00, id]; }
function pairEnd() { return [0x1a, 0x00]; }

function appendStreamPreamble(s, name) {
  const cfg = MENU_LAYOUT.streams[name];
  if (!cfg) throw new Error(`Missing debug-en stream layout: ${name}`);
  appendPreamble(s, cfg.title, cfg.subtitle, { showFace: Boolean(cfg.showFace), boxWidth: cfg.boxWidth });
}

function appendPreamble(s, title, subtitle, { showFace = false, boxWidth = 15 } = {}) {
  s.emit(0x15); // Close
  s.emit(0x10); // Top
  s.sys(0x05); // MenuScreenOn
  s.emit(0x27); // Redraw
  s.emit(0x21, 0x02, 0x02); // Linespace 2,2
  s.emit(0x20, boxWidth, 0x19); // Drawbox boxWidth x 25
  for (const [addr, val] of [[0x0e, 0x00], [0x0f, 0x00], [0x16, 0x00], [0x1e, 0x00], [0x1f, 0x00]]) {
    s.emit(0x47, 0x0f, addr, val); // Poke
  }
  s.emit(0x47, 0x18, 0x80, 0x06); // field frame freeze
  s.emit(0x21, 0x04, 0x04);
  if (showFace) {
    // currentMember ($12F2) drives DrawPose's face slot. Force it to roster
    // slot 1 (record 0) so the face follows that record's character id and
    // does not inherit a stale menu value (which could point at an empty
    // slot whose id 0 renders Albert). The stub restores $12F2 on exit.
    s.emit(0x42, 0x00); // SelectMember 0
    s.sys(0x25, 0x01); // DrawPose 1 -> FaceDraw(0)
  } else {
    // Sub-pages draw full-width text where the portrait sat; clear OAM so the
    // top page's face does not linger over it. Keeps the $168D face slots so
    // the top page can redraw the face when returning.
    s.sys(0x6b); // HideSprites
  }
  s.emit(0x22, 0x03);
  s.text(title);
  s.emit(0x10);
  s.emit(0x22, 0x04);
  if (subtitle === null) {
    s.sys(0x66); // AreaName: current save-screen label from $7E:11A3
  } else {
    s.text(subtitle);
  }
  s.emit(0x21, 0x03, 0x08); // Linespace 3,8
  s.emit(0x24); // Down -> row 1
}

function buildTopStream() {
  const s = new Stream();
  const cfg = MENU_LAYOUT.streams.top;
  appendStreamPreamble(s, 'top');
  s.emit(0x17); // Menu: initialise the list menu (returns at once)
  const actions = [
    () => { s.emit(0x22, 13 - 4); s.sys(0x09, 0x00, 0x10, 0x09); },
    () => { s.emit(0x22, 13 - 2); s.fixed('42'); },
    () => { s.emit(0x22, 13 - 5); s.sys(0x09, 0x02); s.fixed('/62'); },
    () => { s.emit(0x22, 13 - 1); s.fixed('8'); },
    () => { s.emit(0x22, 13 - 1); s.fixed('7'); },
    () => { s.emit(0x22, 13 - 1); s.fixed('5'); },
    () => { s.emit(0x22, 13 - 1); s.fixed('2'); },
    () => { s.emit(0x22, 13 - 4); s.sys(0x09, 0x00, 0x11, 0x25); }
  ];
  if (actions.length !== cfg.rows.length) {
    throw new Error(`Top menu layout has ${cfg.rows.length} rows but ${actions.length} actions`);
  }
  cfg.rows.forEach((label, index) => {
    s.choice(label);
    actions[index]();
    if (index !== cfg.rows.length - 1) s.emit(0x10);
  });
  s.emit(0x17); // Menu: wait for a pick or B cancel
  s.sys(0x0b); // SYS 0B: cancel -> $1614=0, confirm -> pick + 1
  s.emit(0x19); // OnChoice
  s.emit(...pairGoto(STREAM_IDS.exit)); // cancel (B)
  s.emit(...pairGoto(STREAM_IDS.warp));
  s.emit(...pairGoto(STREAM_IDS.party));
  s.emit(...pairGoto(STREAM_IDS.itemBase));
  s.emit(...pairGoto(STREAM_IDS.magic));
  s.emit(...pairGoto(STREAM_IDS.money));
  s.emit(...pairGoto(STREAM_IDS.fieldMenu));
  s.emit(...pairGoto(STREAM_IDS.toggles));
  s.emit(...pairGoto(STREAM_IDS.battleRank));
  return s.bytesOut();
}

function buildExitStream() {
  const s = new Stream();
  s.emit(0x15); // Close
  s.emit(0x1a); // End
  return s.bytesOut();
}

function buildWarpStream() {
  const s = new Stream();
  appendStreamPreamble(s, 'warp');
  s.sys(0x08);
  s.sys(0x0b); // SYS 0B: cancel -> $1614=0, confirm -> 1
  s.emit(0x19); // OnChoice consumes $1614/$1615
  s.emit(...pairGoto(STREAM_IDS.top)); // cancel (B) -> back to the top page
  s.emit(...pairGoto(STREAM_IDS.exit)); // confirm (A) -> Close/End, stub applies warp
  return s.bytesOut();
}

function buildMoneyStream() {
  const s = new Stream();
  appendStreamPreamble(s, 'money');
  s.sys(0x53); // gold/jewel digit editor overlay
  s.sys(0x0b); // SYS 0B: cancel -> $1614=0, confirm -> 1
  s.emit(0x19); // OnChoice consumes $1614/$1615
  s.emit(...pairGoto(STREAM_IDS.top)); // cancel (B) -> back to the top page
  s.emit(...pairGoto(STREAM_IDS.top)); // confirm (A) -> save and return to the top page
  return s.bytesOut();
}

function buildFieldMenuStream() {
  const s = new Stream();
  const cfg = MENU_LAYOUT.streams.fieldMenu;
  appendStreamPreamble(s, 'fieldMenu');
  s.emit(0x17); // Menu: initialise the list menu (returns at once)
  cfg.rows.forEach((row, index) => {
    s.choice(row.label);
    if (row.value) {
      s.emit(0x22, 13 - row.value.length);
      s.fixed(row.value);
    }
    if (index !== cfg.rows.length - 1) s.emit(0x10);
  });
  s.emit(0x17); // Menu: wait for a pick or B cancel
  s.sys(0x0b); // SYS 0B: cancel -> $1614=0, confirm -> pick + 1
  s.emit(0x19); // OnChoice
  const targets = [
    STREAM_IDS.top, // cancel (B)
    STREAM_IDS.fieldItem,
    STREAM_IDS.fieldGold,
    STREAM_IDS.fieldFlags,
    STREAM_IDS.fieldAudio,
    STREAM_IDS.fieldCity,
    STREAM_IDS.fieldMagic,
    STREAM_IDS.fieldWorld,
    STREAM_IDS.fieldBattles,
    STREAM_IDS.fieldFx
  ];
  if (targets.length !== cfg.rows.length + 1) {
    throw new Error(`Field Cmds layout has ${cfg.rows.length} rows but ${targets.length - 1} goto targets`);
  }
  for (const target of targets) s.emit(...pairGoto(target));
  return s.bytesOut();
}

function buildCityOverlayStream() {
  const s = new Stream();
  appendStreamPreamble(s, 'cityOverlay');
  s.sys(0x0f); // 0C low-byte selector with generated city-overlay preview and branch classification
  s.sys(0x0b); // SYS 0B: cancel -> $1614=0, confirm -> 1
  s.emit(0x19); // OnChoice consumes $1614/$1615
  s.emit(...pairGoto(STREAM_IDS.fieldMenu)); // cancel (B) -> back to Field Cmds
  s.emit(...pairGoto(STREAM_IDS.exit)); // confirm (A) -> stub applies the field command
  return s.bytesOut();
}

function buildRewardFlagsStream() {
  const s = new Stream();
  appendStreamPreamble(s, 'rewardFlags');
  s.sys(0x20); // 256-bit reward-flag overview (A toggles in place, B cancels)
  s.sys(0x0b); // SYS 0B: cancel -> $1614=0, confirm -> 1
  s.emit(0x19); // OnChoice consumes $1614/$1615
  s.emit(...pairGoto(STREAM_IDS.fieldMenu)); // cancel (B) -> back to Field Cmds
  s.emit(...pairGoto(STREAM_IDS.fieldMenu)); // confirm is unused by SYS 20 (A toggles in place)
  return s.bytesOut();
}

function buildMagicShopsStream() {
  const s = new Stream();
  appendStreamPreamble(s, 'magicShops');
  s.sys(0x5a); // 0C40-0C5F magic-shop stock preview (separate $27:9400 block)
  s.sys(0x0b); // SYS 0B: cancel -> $1614=0, confirm -> 1
  s.emit(0x19); // OnChoice consumes $1614/$1615
  s.emit(...pairGoto(STREAM_IDS.fieldMenu)); // cancel (B) -> back to Field Cmds
  s.emit(...pairGoto(STREAM_IDS.exit)); // confirm (A) -> stub applies the field command
  return s.bytesOut();
}

function buildPartyStream() {
  const s = new Stream();
  appendStreamPreamble(s, 'party');
  s.sys(0x09, 0x06); // party roster/stat editor in the $27:970F block
  s.sys(0x0b); // SYS 0B: cancel -> $1614=0, confirm -> 1
  s.emit(0x19); // OnChoice consumes $1614/$1615
  s.emit(...pairGoto(STREAM_IDS.top)); // cancel (B) -> back to the top page
  s.emit(...pairGoto(STREAM_IDS.top)); // confirm (A) -> back to the top page
  return s.bytesOut();
}

function buildMagicStream() {
  const s = new Stream();
  appendStreamPreamble(s, 'magic');
  s.sys(0x09, 0x07); // magic roster/school/spell editor in the $27:895C block
  s.sys(0x0b); // SYS 0B: cancel -> $1614=0, confirm -> 1
  s.emit(0x19); // OnChoice consumes $1614/$1615
  s.emit(...pairGoto(STREAM_IDS.top)); // cancel (B) -> back to the top page
  s.emit(...pairGoto(STREAM_IDS.top)); // confirm (A) -> back to the top page
  return s.bytesOut();
}

function buildTogglesStream() {
  const s = new Stream();
  appendStreamPreamble(s, 'toggles');
  s.sys(0x09, 0x08); // Walk Thru Walls + Symbol Aggro toggle screen in the $28:A2C4 block
  s.sys(0x0b); // SYS 0B: cancel -> $1614=0, confirm -> 1
  s.emit(0x19); // OnChoice consumes $1614/$1615
  s.emit(...pairGoto(STREAM_IDS.top)); // cancel (B) -> back to the top page
  s.emit(...pairGoto(STREAM_IDS.top)); // confirm (A) -> back to the top page
  return s.bytesOut();
}

function buildTalkQuoteStream(index, texts = TALK_QUOTE_TEXTS) {
  const lines = texts[index];
  if (!Array.isArray(lines) || lines.length === 0) throw new Error(`Missing talk quote for stream index ${index}`);
  const s = new Stream();
  lines.forEach((line, lineIndex) => {
    if (line.length === 0 || line.length > TALK_QUOTES_LAYOUT.maxLineLength) {
      throw new Error(`Talk quote ${index} line ${lineIndex + 1} must be 1-${TALK_QUOTES_LAYOUT.maxLineLength} glyphs: ${JSON.stringify(line)}`);
    }
    if (lineIndex > 0) s.emit(0x2e); // TextCmd_HalfLine
    s.text(line);
  });
  s.end();
  return s.bytesOut();
}

function buildWorldMapStream() {
  const s = new Stream();
  appendStreamPreamble(s, 'worldMap');
  s.sys(0x0e); // region / start-entry selector, then open the native 0D map screen
  s.sys(0x0b); // SYS 0B: cancel -> $1614=0, confirm -> 1
  s.emit(0x19); // OnChoice consumes $1614/$1615
  s.emit(...pairGoto(STREAM_IDS.fieldMenu)); // cancel (B) -> back to Field Cmds
  s.emit(...pairGoto(STREAM_IDS.exit)); // confirm (A) -> stub opens the picker and applies its result
  return s.bytesOut();
}

function buildFieldCommandPageStream(page) {
  const s = new Stream();
  appendStreamPreamble(s, 'fieldCommandPage');
  s.sys(0x0c, page);
  s.sys(0x0b); // SYS 0B: cancel -> $1614=0, confirm -> 1
  s.emit(0x19); // OnChoice consumes $1614/$1615
  s.emit(...pairGoto(STREAM_IDS.fieldMenu)); // cancel (B) -> back to Field Cmds
  s.emit(...pairGoto(STREAM_IDS.exit)); // confirm (A) -> stub applies the field command
  return s.bytesOut();
}

function buildScreenFxStream() {
  const s = new Stream();
  appendStreamPreamble(s, 'screenFx');
  s.sys(0x0d);
  s.sys(0x0b); // SYS 0B: cancel -> $1614=0, confirm -> 1
  s.emit(0x19); // OnChoice consumes $1614/$1615
  s.emit(...pairGoto(STREAM_IDS.fieldMenu)); // cancel (B) -> back to Field Cmds
  s.emit(...pairGoto(STREAM_IDS.exit)); // confirm (A) -> stub applies the field command
  return s.bytesOut();
}

function buildBattleRankStream() {
  const s = new Stream();
  appendStreamPreamble(s, 'battleRank');
  s.sys(0x09, 0x09); // Battle Rank editor in the $28:D300 block
  s.sys(0x0b); // SYS 0B: cancel -> $1614=0, confirm -> 1
  s.emit(0x19); // OnChoice consumes $1614/$1615
  s.emit(...pairGoto(STREAM_IDS.top)); // cancel (B) -> back to the top page
  s.emit(...pairGoto(STREAM_IDS.top)); // confirm (A) -> back to the top page
  return s.bytesOut();
}

function itemSlotStart(page) {
  return (page - 1) * SLOTS_PER_PAGE + 1;
}
function itemSlotCount(page) {
  const start = itemSlotStart(page);
  return Math.max(0, Math.min(SLOTS_PER_PAGE, TOTAL_SLOTS - start + 1));
}

function buildItemPageStream(page) {
  const s = new Stream();
  const cfg = MENU_LAYOUT.streams.itemPage;
  const slotCount = itemSlotCount(page);
  appendPreamble(s, `${cfg.titlePrefix}${page}${cfg.titleSeparator}${ITEM_PAGE_COUNT}`, cfg.subtitle, { boxWidth: cfg.boxWidth });
  s.emit(0x17); // Menu: initialise the list menu (returns at once)
  for (let i = 0; i < slotCount; i += 1) {
    const slot = itemSlotStart(page) + i;
    const addr = 0x101d + 2 * (slot - 1);
    s.choice(String(slot).padStart(2, '0'));
    s.text(' ');
    s.sys(0x09, 0x03, (addr >> 8) & 0xff, addr & 0xff);
    s.fixed(' ');
    s.sys(0x09, 0x03, ((addr + 1) >> 8) & 0xff, (addr + 1) & 0xff);
    s.fixed(' ');
    s.sys(0x09, 0x05, (addr >> 8) & 0xff, addr & 0xff);
    s.emit(0x10);
  }
  s.choice(cfg.choices.prev);
  s.emit(0x10);
  s.choice(cfg.choices.next);
  s.emit(0x10);
  s.choice(cfg.choices.back);
  s.emit(0x17); // Menu: wait for a pick or B cancel
  s.sys(0x0a, page); // slot overlay editor for the selected slot row
  s.sys(0x0b); // SYS 0B: cancel -> $1614=0, confirm -> pick + 1
  s.emit(0x19); // OnChoice
  s.emit(...pairGoto(STREAM_IDS.top)); // cancel (B)
  const selfId = STREAM_IDS.itemBase + (page - 1);
  for (let i = 0; i < slotCount; i += 1) s.emit(...pairGoto(selfId));
  const prevPage = page === 1 ? ITEM_PAGE_COUNT : page - 1;
  const nextPage = page === ITEM_PAGE_COUNT ? 1 : page + 1;
  s.emit(...pairGoto(STREAM_IDS.itemBase + (prevPage - 1)));
  s.emit(...pairGoto(STREAM_IDS.itemBase + (nextPage - 1)));
  s.emit(...pairGoto(STREAM_IDS.top));
  return s.bytesOut();
}

export function buildStreams() {
  const streams = new Map();
  streams.set(STREAM_IDS.top, buildTopStream());
  streams.set(STREAM_IDS.exit, buildExitStream());
  streams.set(STREAM_IDS.warp, buildWarpStream());
  streams.set(STREAM_IDS.battleRank, buildBattleRankStream());
  for (let page = 1; page <= ITEM_PAGE_COUNT; page += 1) {
    streams.set(STREAM_IDS.itemBase + (page - 1), buildItemPageStream(page));
  }
  streams.set(STREAM_IDS.fieldMenu, buildFieldMenuStream());
  streams.set(STREAM_IDS.fieldItem, buildFieldCommandPageStream(0));
  streams.set(STREAM_IDS.fieldGold, buildFieldCommandPageStream(1));
  streams.set(STREAM_IDS.fieldAudio, buildFieldCommandPageStream(2));
  streams.set(STREAM_IDS.fieldBattles, buildFieldCommandPageStream(3));
  streams.set(STREAM_IDS.fieldFx, buildScreenFxStream());
  streams.set(STREAM_IDS.fieldWorld, buildWorldMapStream());
  streams.set(STREAM_IDS.fieldCity, buildCityOverlayStream());
  streams.set(STREAM_IDS.fieldFlags, buildRewardFlagsStream());
  streams.set(STREAM_IDS.money, buildMoneyStream());
  streams.set(STREAM_IDS.fieldMagic, buildMagicShopsStream());
  streams.set(STREAM_IDS.party, buildPartyStream());
  streams.set(STREAM_IDS.magic, buildMagicStream());
  streams.set(STREAM_IDS.toggles, buildTogglesStream());
  for (let index = 0; index < TALK_QUOTE_TEXTS.length; index += 1) {
    streams.set(STREAM_IDS.talkQuoteBase + index, buildTalkQuoteStream(index));
  }
  return streams;
}

// ---------------------------------------------------------------------------
// Bank $27 code: trigger stub + custom SYS handler
// ---------------------------------------------------------------------------

export function buildStub() {
  const a = new Asm(LAYOUT.stubCpu);
  let skipId = 0;
  const farBne = (label) => {
    const skip = `stub_skip_${skipId++}`;
    a.beq(skip);
    a.jmp(label);
    a.label(skip);
  };
  const farBeq = (label) => {
    const skip = `stub_skip_${skipId++}`;
    a.bne(skip);
    a.jmp(label);
    a.label(skip);
  };
  const farBcs = (label) => {
    const skip = `stub_skip_${skipId++}`;
    a.bcc(skip);
    a.jmp(label);
    a.label(skip);
  };
  a.emit(0xe2, 0x20, 0xc2, 0x10); // SEP #$20; REP #$10
  a.emit(0x0b); // PHD
  a.emit(0x8b); // PHB
  // Combo check: L|R on $7E:1200 bits 0x30, Start on $7E:1201 bit 0x10.
  a.ldaLong(0x1200);
  a.andImm(0x30);
  a.cmpImm(0x30);
  farBne('normal');
  a.ldaLong(0x1201);
  a.bitImm(0x10);
  farBeq('normal');
  a.ldaLong(0x182f);
  a.bitImm(0x10);
  farBne('normal');

  // Save original field-map word and currentMember ($12F2), then clear stale
  // text-engine triggers. $12F2 is restored after the stream returns because
  // the top page forces SelectMember 0 for its portrait.
  a.ldaLong(0x1009);
  a.staLong(SCRATCH.origLo);
  a.ldaLong(0x100a);
  a.staLong(SCRATCH.origHi);
  a.ldaLong(0x12f2);
  a.staLong(SCRATCH.curMember);
  a.ldaImm(0x00);
  a.staLong(0x1202);
  a.staLong(0x1203);
  a.staLong(SCRATCH.warpConfirmed);
  a.staLong(SCRATCH.fieldCmdConfirmed);

  // Mirror FieldButtonStart's $80 bits #$34 around the stream call.
  a.ldaLong(0x1880);
  a.oraImm(0x34);
  a.staLong(0x1880);
  a.emit(0x8b); // PHB
  a.emit(0x0b); // PHD
  a.ldxImm(0x046b);
  a.emit(0xa4, 0x0e); // LDY $0E (DP, D=$1800)
  a.emit(0xa5, 0x0e); // LDA $0E (DP)
  a.jsl(0x00980c); // RunTextStream_Far
  a.emit(0x2b); // PLD
  a.emit(0xab); // PLB
  a.ldaLong(0x1880);
  a.andImm(0xcb);
  a.staLong(0x1880);
  a.ldaLong(SCRATCH.curMember);
  a.staLong(0x12f2);

  // Restore the field screen through the field command dispatcher, which ends
  // in RTL and is safe to call from bank $27. FieldMapReload ($01:C164) is a
  // near (RTS) routine, so it is reached through FieldCmd_Field4 (kind 4).
  // A confirmed Map Warp keeps its chosen word in scratch rather than writing
  // $7E:1009-$100A here: FieldCmd_Map must see the current map word so it can
  // copy it into the previous-map record ($7E:111D-$1120) before applying the
  // new word itself.
  a.ldaLong(SCRATCH.warpConfirmed);
  farBeq('fieldReload');
  a.ldaLong(SCRATCH.workLo);
  a.cmpLong(SCRATCH.origLo);
  a.bne('applyWarp');
  a.ldaLong(SCRATCH.workHi);
  a.cmpLong(SCRATCH.origHi);
  farBeq('fieldReload');
  a.label('applyWarp');
  // Preserve the pre-warp previous-map record; hub targets synthesize a new
  // one below and hub scenes restore this copy so a real $08FE/$08FF exit
  // cannot bounce back to a recently warped map.
  a.ldaLong(0x7e111d);
  a.staLong(SCRATCH.prev0);
  a.ldaLong(0x7e111e);
  a.staLong(SCRATCH.prev1);
  a.ldaLong(0x7e111f);
  a.staLong(SCRATCH.edge0);
  a.ldaLong(0x7e1120);
  a.staLong(SCRATCH.edge1);
  a.ldaLong(0x7e11a1);
  a.staLong(SCRATCH.tmp5);
  // Invalidate FieldCmd_Map's (record pointer, tileset, palette set) cache
  // keys: the debug menu overwrote CGRAM/VRAM text tiles, so a key match
  // would skip FieldBgPaletteLoad and leave the menu's palette behind.
  a.ldaImm(0xff);
  a.staLong(0x7e15e4);
  a.staLong(0x7e15e5);
  a.staLong(0x7e18d8);
  a.staLong(0x7e18da);
  a.ldaLong(SCRATCH.workLo);
  a.staLong(0x15f0);
  a.ldaLong(SCRATCH.workHi);
  a.staLong(0x15f1);
  a.jsl(0x018005); // FieldCommandDispatch -> FieldCmd_Map
  // Non-hub scenes return through a same-area _01 hub; hub scenes keep the
  // pre-warp previous record restored above.
  a.emit(0xc2, 0x30); // REP #$30: 16-bit A/X/Y for the 16-bit word math
  a.ldaLong(SCRATCH.workLo); // 16-bit target word
  a.emit(0x38); // SEC
  a.emit(0xe9, WARP_WORD_FIRST & 0xff, (WARP_WORD_FIRST >> 8) & 0xff); // SBC #$0500
  a.emit(0x0a); // ASL -> index*2
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(LAYOUT.gaiaCpu + GAIA_PREVIEW_LAYOUT.returnTableOffset);
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe8); // INX
  a.ldaLongX(LAYOUT.gaiaCpu + GAIA_PREVIEW_LAYOUT.returnTableOffset);
  a.staLong(SCRATCH.tmp1);
  a.ldaLong(SCRATCH.tmp0);
  a.oraLong(SCRATCH.tmp1);
  farBeq('restorePreviousMap');
  // Hub word nonzero: $111D-$111E = hub, $111F-$1120 = hub X/Y and
  // $11A1 = facing/speed from the hub entry.
  a.ldaLong(SCRATCH.tmp0);
  a.staLong(0x7e111d);
  a.ldaLong(SCRATCH.tmp1);
  a.staLong(0x7e111e);
  a.emit(0xc2, 0x30); // REP #$30
  a.ldaLong(SCRATCH.tmp0); // 16-bit hub word
  a.emit(0x38); // SEC
  a.emit(0xe9, WARP_WORD_FIRST & 0xff, (WARP_WORD_FIRST >> 8) & 0xff); // SBC #$0500
  a.emit(0x0a); // ASL
  a.emit(0x0a); // ASL -> entrance offset
  a.emit(0xaa); // TAX
  a.ldaLongX(0x0019e800); // map_entrances word 0
  a.emit(0x29, 0x00, 0xb0); // AND #$B000
  a.emit(0xeb); // XBA -> facing/speed bits in low byte
  a.staLong(SCRATCH.tmp2);
  a.ldaLongX(0x0019e802); // map_entrances word 1 (X low, Y high)
  a.staLong(SCRATCH.origLo);
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLong(SCRATCH.origLo);
  a.staLong(0x7e111f);
  a.ldaLong(SCRATCH.origHi);
  a.staLong(0x7e1120);
  a.ldaLong(SCRATCH.tmp2);
  a.oraImm(0x04);
  a.staLong(0x7e11a1);
  a.jmp('previousMapDone');
  a.label('restorePreviousMap');
  a.ldaLong(SCRATCH.prev0);
  a.staLong(0x7e111d);
  a.ldaLong(SCRATCH.prev1);
  a.staLong(0x7e111e);
  a.ldaLong(SCRATCH.edge0);
  a.staLong(0x7e111f);
  a.ldaLong(SCRATCH.edge1);
  a.staLong(0x7e1120);
  a.ldaLong(SCRATCH.tmp5);
  a.staLong(0x7e11a1);
  a.label('previousMapDone');
  a.jmp('afterWarp');
  a.label('fieldReload');
  a.ldaImm(0x00);
  a.staLong(0x15f0);
  a.ldaImm(0x04);
  a.staLong(0x15f1);
  a.jsl(0x018005); // FieldCommandDispatch -> FieldCmd_Field4 -> FieldMapReload
  // Clean field restored (palette/VRAM/menu tiles): now run the confirmed
  // non-warp field command, if any. Map Warp has its own apply path above.
  a.ldaLong(SCRATCH.fieldCmdConfirmed);
  farBeq('afterWarp');
  a.ldaLong(SCRATCH.workLo);
  a.staLong(0x15f0);
  a.ldaLong(SCRATCH.workHi);
  a.staLong(0x15f1);
  a.jsl(0x018005); // FieldCommandDispatch -> confirmed reward/audio/battle/FX command
  // A confirmed 0Dxx command opens the native world-map picker. The picker
  // leaves the chosen entry in $15F0-$15F1 and sets $15F2=1 (B returns the
  // region's saved default/highlighted entry word). Restore the field cleanly
  // before dispatching it.
  a.ldaLong(SCRATCH.workHi);
  a.cmpImm(0x0d);
  farBne('afterWarp');
  a.ldaLong(0x15f0);
  a.staLong(SCRATCH.chosenLo);
  a.ldaLong(0x15f1);
  a.staLong(SCRATCH.chosenHi);
  // Validate the returned picker word against the visible entries at
  // $7F:2B50 ($7E:1234 count) before dispatching it. Returned 0Dxx words are
  // region-switch entries that only trigger a clean field reload, so they are
  // safe; any other word must match a currently visible entry command.
  a.ldaImm(0);
  a.staLong(SCRATCH.worldPickerInvalid);
  a.ldaLong(SCRATCH.chosenHi);
  a.cmpImm(0x0d);
  farBeq('worldPickerValid');
  a.ldaLong(0x7e1234);
  farBeq('worldPickerBad');
  a.ldaImm(0);
  a.staLong(SCRATCH.worldIter);
  a.label('worldPickerCheck');
  a.ldaLong(SCRATCH.worldIter);
  a.cmpLong(0x7e1234);
  farBcs('worldPickerBad');
  a.ldaLong(SCRATCH.worldIter);
  a.emit(0xc2, 0x20);
  a.andImm16(0x00ff);
  a.emit(0x0a);
  a.emit(0x0a);
  a.emit(0x0a); // index * 8
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.ldaLongX(0x7f2b52); // command low at $7F:2B50 + index*8 + 2
  a.cmpLong(SCRATCH.chosenLo);
  farBne('worldPickerNext');
  a.emit(0xe8);
  a.ldaLongX(0x7f2b52); // command high at +3
  a.cmpLong(SCRATCH.chosenHi);
  farBne('worldPickerNext');
  a.jmp('worldPickerValid');
  a.label('worldPickerNext');
  a.ldaLong(SCRATCH.worldIter);
  a.emit(0x1a);
  a.staLong(SCRATCH.worldIter);
  a.jmp('worldPickerCheck');
  a.label('worldPickerBad');
  a.ldaImm(1);
  a.staLong(SCRATCH.worldPickerInvalid);
  a.label('worldPickerValid');
  // The native map screen reset VRAM/fonts and INIDISP; reload the current
  // field through kind 4 before executing the confirmed destination word.
  a.ldaImm(0x00);
  a.staLong(0x15f0);
  a.ldaImm(0x04);
  a.staLong(0x15f1);
  a.jsl(0x018005);
  // A rejected picker result stops after the clean field reload.
  a.ldaLong(SCRATCH.worldPickerInvalid);
  farBne('afterWarp');
  // A returned 0Dxx word is a region-switch entry, not a destination:
  // keep the clean field and stop instead of reopening the picker.
  a.ldaLong(SCRATCH.chosenHi);
  a.cmpImm(0x0d);
  farBeq('afterWarp');
  // The map screen overwrote CGRAM/VRAM text tiles; force cache misses so
  // a selected destination script reloads BG palettes/tiles and map data.
  a.ldaImm(0xff);
  a.staLong(0x7e15e4);
  a.staLong(0x7e15e5);
  a.staLong(0x7e18d8);
  a.staLong(0x7e18da);
  // Map words use the existing warp path (cache invalidation and hub/previous-
  // map repair); other command classes dispatch once from the clean field.
  a.ldaLong(SCRATCH.chosenHi);
  a.cmpImm(0x05);
  a.bcc('worldNotMap');
  a.cmpImm(0x09);
  a.bcs('worldNotMap');
  a.ldaLong(SCRATCH.chosenLo);
  a.staLong(SCRATCH.workLo);
  a.ldaLong(SCRATCH.chosenHi);
  a.staLong(SCRATCH.workHi);
  a.jmp('applyWarp');
  a.label('worldNotMap');
  a.ldaLong(SCRATCH.chosenLo);
  a.staLong(0x15f0);
  a.ldaLong(SCRATCH.chosenHi);
  a.staLong(0x15f1);
  a.jsl(0x018005);
  a.jmp('afterWarp');
  a.label('afterWarp');

  // FieldCmd_Map's FieldPositionReset clears $04 (STZ $04), and the normal
  // FieldEventRun tail that re-enables field input ($04 bit 7) does not run
  // when the command is invoked directly. Mirror that tail so the player can
  // walk (and reopen the menu) after the warp.
  a.emit(0xe2, 0x20); // SEP #$20: the command returns with M=8; be explicit
  a.ldaLong(0x1804);
  a.oraImm(0x80);
  a.staLong(0x1804);

  // Restore input latches so a held combo does not retrigger.
  a.ldaLong(0x1200);
  a.staLong(0x182e);
  a.ldaLong(0x1201);
  a.staLong(0x182f);
  a.emit(0x38); // SEC: input handled; skip walking
  a.emit(0xab); // PLB
  a.emit(0x2b); // PLD
  // The hook entered through JML, so PBR is still $27: a bare RTS would return
  // to the caller's offset inside bank $27 (running bank-$27 data) instead of
  // bank $01. Land on FieldNoOp ($01:8180 = RTS) so the RTS runs with PBR=$01
  // and pops the original JSR return address back into the input handler.
  a.jml(0x018180);

  a.label('normal');
  a.emit(0xab); // PLB
  a.emit(0x2b); // PLD
  a.ldaLong(0x1200); // displaced LDA $1200 (WRAM mirror)
  a.bitImm(0x80); // displaced BIT #$80
  a.jml(LAYOUT.padResumeCpu);
  return a.resolve();
}

function buildHandlerProgram() {
  const a = new Asm(LAYOUT.handlerCpu);
  let skipId = 0;
  const farBeq = (label) => {
    const skip = `handler_skip_${skipId++}`;
    a.bne(skip);
    a.jmp(label);
    a.label(skip);
  };
  const farBne = (label) => {
    const skip = `handler_skip_${skipId++}`;
    a.beq(skip);
    a.jmp(label);
    a.label(skip);
  };
  const farBcc = (label) => {
    const skip = `handler_skip_${skipId++}`;
    a.bcs(skip);
    a.jmp(label);
    a.label(skip);
  };
  const farBcs = (label) => {
    const skip = `handler_skip_${skipId++}`;
    a.bcc(skip);
    a.jmp(label);
    a.label(skip);
  };

  // --- helpers ---------------------------------------------------------------
  const emitSetCursor = (row, col) => {
    a.ldaImm(col);
    a.staLong(0x1607);
    a.ldaImm(row);
    a.staLong(0x1608);
  };
  const emitChars = (str) => {
    for (const ch of str) {
      a.ldaImm(glyph(ch));
      a.jsr('putChar');
    }
  };
  const emitStringAt = (row, col, str) => {
    emitSetCursor(row, col);
    emitChars(str);
  };
  const emitLabel = (cell) => emitStringAt(cell.row, cell.col, cell.text);
  const emitInc = (addr) => {
    a.ldaLong(addr);
    a.emit(0x1a); // INC A
    a.staLong(addr);
  };
  const emitDec = (addr) => {
    a.ldaLong(addr);
    a.emit(0x3a); // DEC A
    a.staLong(addr);
  };

  // Packed glyph strings for SYS 0x20 (one byte per character, $FF end). Each
  // reference is a 16-bit bank-$27 offset loaded into X for printPackedString.
  const flagText = MENU_LAYOUT.screens.rewardFlags.strings;
  const emitPacked = (name) => {
    a.ldxImmLabel(`flagText${name}`);
    a.jsr('printPackedString');
  };
  const emitPackedAt = (row, col, name) => {
    emitSetCursor(row, col);
    emitPacked(name);
  };
  const emitPackedLabel = (cell) => emitPackedAt(cell.row, cell.col, cell.key);

  // Entry: restore stream-index X, save it again, force DB=0, keep D=$1200.
  a.emit(0xfa); // PLX (restores original stream level index)
  a.emit(0xda); // PHX (save our working X)
  a.emit(0x8b); // PHB
  a.emit(0x0b); // PHD
  a.emit(0x08); // PHP
  a.emit(0xe2, 0x20, 0xc2, 0x10); // SEP #$20; REP #$10
  a.ldaImm(0x00);
  a.emit(0x48); // PHA
  a.emit(0xab); // PLB
  a.ldaLong(0x1219); // SYS id (DP $19 with D=$1200)
  a.cmpImm(0x08);
  farBeq('sys08');
  a.cmpImm(0x09);
  farBeq('sys09');
  a.cmpImm(0x0a);
  farBeq('sys0a');
  a.cmpImm(0x0b);
  farBeq('sys0b');
  a.cmpImm(0x0c);
  farBeq('sys0c');
  a.cmpImm(0x0d);
  farBeq('sys0d');
  a.cmpImm(0x0e);
  farBeq('sys0e');
  a.cmpImm(0x0f);
  farBeq('sys0f');
  a.cmpImm(0x20);
  farBeq('sys20');
  a.cmpImm(0x53);
  const skip53 = `handler_skip_${skipId++}`;
  a.bne(skip53);
  a.jml(LAYOUT.moneyEditorCpu);
  a.label(skip53);
  a.cmpImm(0x5a);
  const skip5a = `handler_skip_${skipId++}`;
  a.bne(skip5a);
  a.jml(LAYOUT.magicPreviewCpu);
  a.label(skip5a);
  a.jmp('exitHandler');

  // --- common exit -----------------------------------------------------------
  a.label('exitHandler');
  a.bra('reallyExit');
  a.label('exitHandlerClearTriggers');
  a.ldaImm(0x00);
  a.staLong(0x1202);
  a.staLong(0x1203);
  a.label('reallyExit');
  a.emit(0x28); // PLP
  a.emit(0x2b); // PLD
  a.emit(0xab); // PLB
  a.emit(0xfa); // PLX (restore stream index)
  a.jml(LAYOUT.sysDispatchCpu);

  // --- helper: read next stream byte ----------------------------------------
  // Local copy of TextStreamRead ($00:A16B) = TextStreamAdvance + TextStreamPeek.
  // TextStreamRead is a near (RTS) routine: a JSL to it leaves PBR = $00 after
  // its RTS and leaks one stack byte, so both steps run here with DP ($1200
  // based) and long addressing instead.
  a.label('readByte');
  a.emit(0x5a); // PHY
  a.emit(0xb4, 0x9c); // LDY $9C,X   (stream pointer lo/hi for this level)
  a.emit(0xc8); // INY
  a.emit(0x94, 0x9c); // STY $9C,X
  a.bmi('rb_wrapped'); // bit 15 set: pointer still in $8000-$FFFF
  a.emit(0xb5, 0x9d); // LDA $9D,X
  a.oraImm(0x80); // ORA #$80
  a.emit(0x95, 0x9d); // STA $9D,X
  a.emit(0xf6, 0x9e); // INC $9E,X  (next bank on wrap)
  a.label('rb_wrapped');
  a.emit(0xb5, 0x9e); // LDA $9E,X  (stream bank)
  a.emit(0x48); // PHA
  a.emit(0xab); // PLB
  a.emit(0xa1, 0x9c); // LDA ($9C,X)  (byte at stream pointer)
  a.emit(0x48); // PHA
  a.ldaImm(0x00); // LDA #$00
  a.emit(0x48); // PHA
  a.emit(0xab); // PLB  (restore DB = $00)
  a.emit(0x68); // PLA  (byte)
  a.emit(0x7a); // PLY
  a.emit(0x60); // RTS

  // putChar: A = glyph code. Local subset of TextPutChar/TextGlyphWrite for
  // window 0 in menu-show mode ($166C != 0): no window opening, no scroll, no
  // glyph delay; looks the tile+mark up in the EN glyph table at $00:9000 and
  // advances the cursor ($1607 col, $1608 row).
  a.label('putChar');
  a.emit(0xda); // PHX
  a.emit(0x48); // PHA
  // TextCursorTileAddr
  a.emit(0xae, 0x07, 0x16); // LDX $1607  (low = col, high = row)
  a.emit(0x86, 0x25); // STX $25
  a.ldaLong(0x1226); // LDA $26  (row)
  a.emit(0x18); // CLC
  a.emit(0x65, 0x1b); // ADC $1B  (window row base)
  a.emit(0xc2, 0x20); // REP #$20
  a.emit(0x29, 0x3f, 0x00); // AND #$003F
  a.emit(0xeb); // XBA
  a.emit(0x4a); // LSR
  a.emit(0x4a); // LSR
  a.emit(0x85, 0x22); // STA $22
  a.emit(0x29, 0x00, 0x08); // AND #$0800
  a.emit(0x18); // CLC
  a.emit(0x65, 0x22); // ADC $22
  a.emit(0x85, 0x22); // STA $22
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0xa5, 0x25); // LDA $25  (col)
  a.emit(0x18); // CLC
  a.emit(0x65, 0x1a); // ADC $1A  (window col base)
  a.emit(0x29, 0x1f); // AND #$1F
  a.emit(0x0a); // ASL
  a.emit(0x18); // CLC
  a.emit(0x65, 0x22); // ADC $22
  a.emit(0x85, 0x22); // STA $22
  a.emit(0xa6, 0x22); // LDX $22  (text layer tile offset)
  a.emit(0x68); // PLA  (glyph code)
  // TextGlyphWrite glyph lookup
  a.emit(0xda); // PHX
  a.emit(0xc2, 0x20); // REP #$20
  a.emit(0x29, 0xff, 0x00); // AND #$00FF
  a.emit(0x0a); // ASL
  a.emit(0xaa); // TAX
  a.ldaLongX(0x00009000); // LDA $009000,X  (EN glyph table)
  a.emit(0x85, 0x1c); // STA $1C
  a.emit(0xfa); // PLX
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0xa5, 0x1c); // LDA $1C  (tile)
  a.staLongX(0x7f0b48); // STA $7F0B48,X
  a.emit(0xe8); // INX
  a.emit(0xa5, 0x96); // LDA $96  (attribute)
  a.staLongX(0x7f0b48); // STA $7F0B48,X
  a.emit(0xa5, 0x1d); // LDA $1D  (mark)
  a.beq('pc_noMark');
  a.emit(0xca); // DEX
  a.emit(0x48); // PHA  (mark)
  // TextRowAboveAddr: X = tile directly above (same 32-row page)
  a.emit(0xc2, 0x20); // REP #$20
  a.emit(0x8a); // TXA
  a.emit(0x29, 0x00, 0x08); // AND #$0800
  a.emit(0x85, 0x1c); // STA $1C
  a.emit(0x8a); // TXA
  a.emit(0x29, 0xff, 0x17); // AND #$17FF
  a.emit(0x38); // SEC
  a.emit(0xe9, 0x40, 0x00); // SBC #$0040
  a.emit(0x29, 0xff, 0x17); // AND #$17FF
  a.emit(0x05, 0x1c); // ORA $1C
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0x68); // PLA  (mark)
  a.emit(0x18); // CLC
  a.emit(0x69, 0xf3); // ADC #$F3
  a.staLongX(0x7f0b48); // STA $7F0B48,X
  a.emit(0xe8); // INX
  a.emit(0xa5, 0x96); // LDA $96
  a.staLongX(0x7f0b48); // STA $7F0B48,X
  a.label('pc_noMark');
  // TextCursorAdvance
  a.ldaLong(0x1607);
  a.emit(0x1a); // INC A
  a.staLong(0x1607);
  a.cmpLong(0x1605);
  a.bcc('pc_advDone');
  a.ldaImm(0x00);
  a.staLong(0x1607);
  a.ldaLong(0x1608);
  a.emit(0x1a); // INC A
  a.emit(0x1a); // INC A
  a.andImm(0x3f);
  a.staLong(0x1608);
  a.ldaLong(0x160f);
  a.cmpLong(0x1606);
  a.bcs('pc_advDone');
  a.emit(0x1a);
  a.emit(0x1a);
  a.staLong(0x160f);
  a.label('pc_advDone');
  a.emit(0xfa); // PLX
  a.emit(0x60); // RTS

  // putDigit: A = 0..9 (or 0..15 for hex) -> glyph $80+A
  a.label('putDigit');
  a.emit(0x18); // CLC
  a.adcImm(0x80);
  a.jsr('putChar');
  a.emit(0x60);

  // printByte2: A = value 0..99 -> two decimal digits at current cursor
  a.label('printByte2');
  a.staLong(SCRATCH.tmp2);
  a.ldaImm(0x00);
  a.staLong(SCRATCH.tmp3);
  a.label('p2_tens');
  a.ldaLong(SCRATCH.tmp2);
  a.cmpImm(10);
  a.bcc('p2_tensDone');
  a.emit(0x38); // SEC
  a.sbcImm(10);
  a.staLong(SCRATCH.tmp2);
  emitInc(SCRATCH.tmp3);
  a.bra('p2_tens');
  a.label('p2_tensDone');
  a.ldaLong(SCRATCH.tmp3);
  a.jsr('putDigit');
  a.ldaLong(SCRATCH.tmp2);
  a.jsr('putDigit');
  a.emit(0x60);

  // printByte3: A = 0..255 -> three decimal digits at current cursor
  a.label('printByte3');
  a.staLong(SCRATCH.tmp2);
  a.ldaImm(0x00);
  a.staLong(SCRATCH.tmp3);
  a.label('p3_hundreds');
  a.ldaLong(SCRATCH.tmp2);
  a.cmpImm(100);
  a.bcc('p3_hundredsDone');
  a.emit(0x38);
  a.sbcImm(100);
  a.staLong(SCRATCH.tmp2);
  emitInc(SCRATCH.tmp3);
  a.bra('p3_hundreds');
  a.label('p3_hundredsDone');
  a.ldaLong(SCRATCH.tmp3);
  a.jsr('putDigit');
  a.ldaImm(0x00);
  a.staLong(SCRATCH.tmp3);
  a.label('p3_tens');
  a.ldaLong(SCRATCH.tmp2);
  a.cmpImm(10);
  a.bcc('p3_tensDone');
  a.emit(0x38);
  a.sbcImm(10);
  a.staLong(SCRATCH.tmp2);
  emitInc(SCRATCH.tmp3);
  a.bra('p3_tens');
  a.label('p3_tensDone');
  a.ldaLong(SCRATCH.tmp3);
  a.jsr('putDigit');
  a.ldaLong(SCRATCH.tmp2);
  a.jsr('putDigit');
  a.emit(0x60);

  // printItemName: A = item ID. Reads the EN 504-slot shared item/technique
  // name table directly from the base ROM at $21:8000 (16-byte records,
  // $FF-terminated; full 16-byte records have no terminator). Prints EMPTY
  // for ID $FF or an empty table slot. Uses Y as a 16-byte count; putChar
  // preserves X and does not use Y.
  a.label('printItemName');
  a.emit(0x5a); // PHY: the text interpreter keeps its window index in Y
  a.cmpImm(0xff);
  a.beq('pin_empty');
  a.emit(0xc2, 0x20); // REP #$20
  a.andImm16(0x00ff);
  a.emit(0x0a, 0x0a, 0x0a, 0x0a); // ASL x4 -> id * 16
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldyImm(0x0010);
  a.label('pin_loop');
  a.ldaLongX(0x218000); // LDA $21:8000,X
  a.cmpImm(0xff);
  a.beq('pin_maybeEmpty');
  a.jsr('putChar');
  a.emit(0xe8); // INX
  a.emit(0x88); // DEY
  a.bne('pin_loop');
  a.label('pin_done');
  a.emit(0x7a); // PLY
  a.emit(0x60); // RTS
  a.label('pin_maybeEmpty');
  a.emit(0xc0, 0x10, 0x00); // CPY #$0010
  a.bne('pin_done');
  a.label('pin_empty');
  emitChars(MENU_LAYOUT.screens.itemOverlay.strings.emptyName);
  a.emit(0x7a); // PLY
  a.emit(0x60); // RTS

  // printHexByte: A = byte -> two hex digits at current cursor
  a.label('printHexByte');
  a.emit(0x48); // PHA
  for (let i = 0; i < 4; i += 1) a.emit(0x4a); // LSR A x4
  a.andImm(0x0f);
  a.jsr('putDigit');
  a.emit(0x68); // PLA
  a.andImm(0x0f);
  a.jsr('putDigit');
  a.emit(0x60);

  // printHexWordTmp0: print the 16-bit word in tmp0/tmp1 as four hex digits
  a.label('printHexWordTmp0');
  a.ldaLong(SCRATCH.tmp1);
  a.jsr('printHexByte');
  a.ldaLong(SCRATCH.tmp0);
  a.jsr('printHexByte');
  a.emit(0x60);

  // printWorkWordSpaced: print workHi/workLo as " 0 6 1 2" (same style as
  // the Map Warp word row)
  a.label('printWorkWordSpaced');
  emitChars(' ');
  a.ldaLong(SCRATCH.workHi);
  for (let i = 0; i < 4; i += 1) a.emit(0x4a);
  a.andImm(0x0f);
  a.jsr('putDigit');
  emitChars(' ');
  a.ldaLong(SCRATCH.workHi);
  a.andImm(0x0f);
  a.jsr('putDigit');
  emitChars(' ');
  a.ldaLong(SCRATCH.workLo);
  for (let i = 0; i < 4; i += 1) a.emit(0x4a);
  a.andImm(0x0f);
  a.jsr('putDigit');
  emitChars(' ');
  a.ldaLong(SCRATCH.workLo);
  a.andImm(0x0f);
  a.jsr('putDigit');
  a.emit(0x60);

  // printDec16: print the 16-bit word in tmp0/tmp1 as four decimal digits
  // (entry and exit M=8; uses tmp0/tmp1 value and tmp4/tmp5 digit counter)
  a.label('printDec16');
  a.emit(0xc2, 0x20); // REP #$20
  for (const div of [1000, 100, 10]) {
    const loop = `pd_${div}_loop`;
    const done = `pd_${div}_done`;
    a.ldaImm16(0);
    a.staLong(SCRATCH.tmp4);
    a.label(loop);
    a.ldaLong(SCRATCH.tmp0);
    a.cmpImm16(div);
    a.bcc(done);
    a.emit(0x38); // SEC
    a.sbcImm16(div);
    a.staLong(SCRATCH.tmp0);
    a.ldaLong(SCRATCH.tmp4);
    a.emit(0x1a); // INC A
    a.staLong(SCRATCH.tmp4);
    a.bra(loop);
    a.label(done);
    a.emit(0xe2, 0x20); // SEP #$20
    a.ldaLong(SCRATCH.tmp4);
    a.jsr('putDigit');
    a.emit(0xc2, 0x20); // REP #$20
  }
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLong(SCRATCH.tmp0);
  a.jsr('putDigit');
  a.emit(0x60);

  // rewardFlagSet: return A=1 when the 256-bit flag for workLo's low byte is
  // set in $10FD-$111C, else A=0 (Z reflects the result)
  a.label('rewardFlagSet');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.workLo);
  a.andImm16(0x00ff);
  a.staLong(SCRATCH.tmp4);
  for (let i = 0; i < 3; i += 1) a.emit(0x4a); // LSR x3 -> byte index
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(0x7e10fd);
  a.staLong(SCRATCH.tmp0);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp4);
  a.andImm16(0x0007);
  a.emit(0xaa); // TAX = bit index
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLong(SCRATCH.tmp0);
  a.label('rfs_loop');
  a.emit(0xe0, 0x00, 0x00); // CPX #$0000
  a.beq('rfs_done');
  a.emit(0x4a); // LSR A
  a.emit(0xca); // DEX
  a.bra('rfs_loop');
  a.label('rfs_done');
  a.andImm(0x01);
  a.emit(0x60);

  // rewardFlagClear: clear the 256-bit flag for workLo's low byte in
  // $10FD-$111C (same indexing as rewardFlagSet) so the reward can fire again.
  a.label('rewardFlagClear');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.workLo);
  a.andImm16(0x00ff);
  a.staLong(SCRATCH.tmp4);
  for (let i = 0; i < 3; i += 1) a.emit(0x4a); // LSR x3 -> byte index
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0xaa); // TAX = byte index
  a.emit(0xda); // PHX
  a.ldaLongX(0x7e10fd);
  a.staLong(SCRATCH.tmp0);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp4);
  a.andImm16(0x0007);
  a.emit(0xaa); // TAX = bit index
  a.ldaImm16(0x0001); // 16-bit mask
  a.label('rfc_shift');
  a.emit(0xe0, 0x00, 0x00); // CPX #$0000
  a.beq('rfc_shiftDone');
  a.emit(0x0a); // ASL A
  a.emit(0xca); // DEX
  a.bra('rfc_shift');
  a.label('rfc_shiftDone');
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0x49, 0xff); // EOR #$FF -> inverted mask
  a.andLong(SCRATCH.tmp0);
  a.emit(0xfa); // PLX = byte index
  a.staLongX(0x7e10fd);
  a.emit(0x60);

  // rewardFlagToggle: flip the 256-bit flag for workLo's low byte in
  // $10FD-$111C (same indexing as rewardFlagSet / rewardFlagClear).
  a.label('rewardFlagToggle');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.workLo);
  a.andImm16(0x00ff);
  a.staLong(SCRATCH.tmp4);
  for (let i = 0; i < 3; i += 1) a.emit(0x4a); // LSR x3 -> byte index
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0xaa); // TAX = byte index
  a.emit(0xda); // PHX
  a.ldaLongX(0x7e10fd);
  a.staLong(SCRATCH.tmp0);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp4);
  a.andImm16(0x0007);
  a.emit(0xaa); // TAX = bit index
  a.ldaImm16(0x0001);
  a.label('rft_shift');
  a.emit(0xe0, 0x00, 0x00); // CPX #$0000
  a.beq('rft_shiftDone');
  a.emit(0x0a); // ASL A
  a.emit(0xca); // DEX
  a.bra('rft_shift');
  a.label('rft_shiftDone');
  a.emit(0xe2, 0x20); // SEP #$20
  a.eorLong(SCRATCH.tmp0);
  a.emit(0xfa); // PLX = byte index
  a.staLongX(0x7e10fd);
  a.emit(0x60);

  // loadRewardFlagPos: set flagPage/flagRow/flagBit from the reward low byte
  // in workLo (low >> 5; (low >> 3) & 3; low & 7), matching the overview's
  // page*32 + row*8 + bit layout.
  a.label('loadRewardFlagPos');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.workLo);
  a.andImm16(0x00ff);
  a.staLong(SCRATCH.tmp0); // tmp0/tmp1 = reward low byte
  a.emit(0x4a, 0x4a, 0x4a); // LSR x3 -> byte index 0..31
  a.andImm16(0x0003);
  a.emit(0xe2, 0x20); // SEP #$20
  a.staLong(SCRATCH.flagRow);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp0);
  for (let i = 0; i < 5; i += 1) a.emit(0x4a); // LSR x5 -> page 0..7
  a.emit(0xe2, 0x20); // SEP #$20
  a.staLong(SCRATCH.flagPage);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp0);
  a.andImm16(0x0007);
  a.emit(0xe2, 0x20); // SEP #$20
  a.staLong(SCRATCH.flagBit);
  a.emit(0x60);

  // loadSelectedFlag: workLo = overview low byte (flagPage*32 +
  // flagRow*8 + flagBit) with workHi = 0 for the 16-bit loads below.
  a.label('loadSelectedFlag');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.flagPage);
  a.andImm16(0x00ff);
  for (let i = 0; i < 5; i += 1) a.emit(0x0a); // ASL x5 -> *32
  a.staLong(SCRATCH.tmp0);
  a.ldaLong(SCRATCH.flagRow);
  a.andImm16(0x00ff);
  for (let i = 0; i < 3; i += 1) a.emit(0x0a); // ASL x3 -> *8
  a.oraLong(SCRATCH.tmp0);
  a.staLong(SCRATCH.tmp0);
  a.ldaLong(SCRATCH.flagBit);
  a.andImm16(0x00ff);
  a.oraLong(SCRATCH.tmp0);
  a.staLong(SCRATCH.workLo); // low byte + zero high byte
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0x60);

  // printPackedString: X = bank-$27 offset of a $FF-terminated glyph string.
  a.label('printPackedString');
  a.ldaLongX(LAYOUT.handlerCpu & 0xff0000); // LDA $27:0000,X
  a.cmpImm(0xff);
  a.beq('pps_done');
  a.jsr('putChar');
  a.emit(0xe8); // INX
  a.bra('printPackedString');
  a.label('pps_done');
  a.emit(0x60);

  // loadFxValue: workLo/workHi = $0F + FIELD_SCREEN_EFFECTS[fxIndex].low
  a.label('loadFxValue');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.fxIndex);
  a.andImm16(0x00ff);
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(LAYOUT.fieldPreviewCpu + FIELD_PREVIEW_LAYOUT.fxValuesOffset);
  a.staLong(SCRATCH.workLo);
  a.ldaImm(0x0f);
  a.staLong(SCRATCH.workHi);
  a.emit(0x60);

  // printFxName: print the current screen-effect name at the cursor
  a.label('printFxName');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.fxIndex);
  a.andImm16(0x00ff);
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(LAYOUT.fieldPreviewCpu + FIELD_PREVIEW_LAYOUT.fxNameOffsetsOffset);
  a.staLong(SCRATCH.tmp0);
  a.ldaImm(0x00);
  a.staLong(SCRATCH.tmp1);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp0);
  a.emit(0xaa); // TAX = name offset
  a.emit(0xe2, 0x20); // SEP #$20
  a.label('pfn_loop');
  a.ldaLongX(LAYOUT.fieldPreviewCpu);
  a.cmpImm(0xff);
  a.beq('pfn_done');
  a.jsr('putChar');
  a.emit(0xe8); // INX
  a.bra('pfn_loop');
  a.label('pfn_done');
  a.emit(0x60);

  // buildAddress: read hi,lo operands into tmp1,tmp0; leave X = 16-bit address
  a.label('buildAddressX');
  a.jsr('readByte');
  a.staLong(SCRATCH.tmp1);
  a.jsr('readByte');
  a.staLong(SCRATCH.tmp0);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp0);
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0x60);

  // save / restore text cursor state
  const savedFields = [0x121a, 0x121b, 0x129a, 0x1605, 0x1606, 0x1607, 0x1608, 0x160f];
  a.label('saveTextState');
  savedFields.forEach((addr, index) => {
    a.ldaLong(addr);
    a.staLong(SCRATCH.saved + index);
  });
  a.emit(0x60);

  a.label('restoreTextState');
  savedFields.forEach((addr, index) => {
    a.ldaLong(SCRATCH.saved + index);
    a.staLong(addr);
  });
  a.emit(0x60);

  a.label('setOverlayTextState');
  for (const addr of [0x121a, 0x121b, 0x129a, 0x160f]) {
    a.ldaImm(0x00);
    a.staLong(addr);
  }
  a.ldaImm(0x20);
  a.staLong(0x1605);
  a.staLong(0x1606);
  a.emit(0x60);

  a.label('beginOverlayDraw');
  a.jsr('layerClear'); // local TextLayerClear equivalent
  a.jsr('setOverlayTextState');
  a.emit(0x60);

  a.label('endOverlayDraw');
  a.jsr('layerUpload'); // local TextLayerUpload equivalent
  a.emit(0x60);

  // layerClear + layerFill: TextLayerClear ($00:C708) / TextLayerFill copy.
  // Fills $800 bytes at $7F:0B48 and $7F:1B48 (or $1348/$2348 when $8C is set)
  // with tile $FF and the attribute byte in $98.
  a.label('layerClear');
  a.emit(0xda); // PHX
  a.emit(0x5a); // PHY
  a.ldxImm(0x0b48);
  a.ldaLong(0x128c); // LDA $8C
  a.beq('lc_first');
  a.ldxImm(0x1348);
  a.label('lc_first');
  a.jsr('layerFill');
  a.emit(0xc2, 0x20); // REP #$20
  a.emit(0x8a); // TXA
  a.emit(0x18); // CLC
  a.emit(0x69, 0x00, 0x10); // ADC #$1000
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.jsr('layerFill');
  a.emit(0x7a); // PLY
  a.emit(0xfa); // PLX
  a.emit(0x60); // RTS

  a.label('layerFill'); // X = start offset of the $800-byte half
  a.ldaLong(0x1298); // LDA $98  (attribute byte)
  a.emit(0xc2, 0x20); // REP #$20
  a.emit(0x29, 0xff, 0x00); // AND #$00FF  (clear stale B so only the attr byte remains)
  a.emit(0xeb); // XBA  -> attr in the high byte
  a.emit(0x09, 0xff, 0x00); // ORA #$00FF  -> tile $FF | attr << 8
  a.ldyImm(0x0400); // LDY #$0400  (words per half)
  a.label('lf_loop');
  a.staLongX(0x7f0000); // STA $7F0000,X
  a.emit(0xe8); // INX
  a.emit(0xe8); // INX
  a.emit(0x88); // DEY
  a.bne('lf_loop');
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0x60); // RTS

  // layerUpload: TextLayerUpload ($00:A334) copy; queues the two $800-byte
  // text-layer DMAs through channel 7 and waits one frame for each.
  a.label('layerUpload');
  a.emit(0xda); // PHX
  a.emit(0x5a); // PHY
  a.ldaImm(0x80);
  a.emit(0x14, 0x04); // TRB $04 (direct page)
  a.ldxImm(0x5000);
  a.ldyImm(0x0b48);
  a.ldaLong(0x128c); // LDA $8C
  a.beq('lu_check0f');
  a.ldxImm(0x5400);
  a.ldyImm(0x1348);
  a.bra('lu_first');
  a.label('lu_check0f');
  a.ldaLong(0x120f); // LDA $0F
  a.beq('lu_first');
  a.ldxImm(0x4000);
  a.ldyImm(0x0b48);
  a.label('lu_first');
  a.ldaImm(0xc0);
  a.emit(0x8d, 0xc8, 0x16); // STA $16C8  (queued VRAM DMA)
  a.emit(0x8e, 0xc9, 0x16); // STX $16C9
  a.ldaImm(0x01);
  a.emit(0x8d, 0x70, 0x43); // STA DMAP7
  a.ldaImm(0x18);
  a.emit(0x8d, 0x71, 0x43); // STA BBAD7
  a.emit(0x8c, 0x72, 0x43); // STY A1T7L  (source)
  a.ldaImm(0x7f);
  a.emit(0x8d, 0x74, 0x43); // STA A1B7
  a.ldxImm(0x0800);
  a.emit(0x8e, 0x75, 0x43); // STX DAS7L
  a.ldaImm(0x80);
  a.emit(0x04, 0x04); // TSB $04 (direct page)
  a.jsl(0x008003); // WaitFrame_Far (ends RTL)
  a.ldaImm(0x80);
  a.emit(0x14, 0x04); // TRB $04 (direct page)
  a.ldaLong(0x120f); // LDA $0F
  a.beq('lu_second');
  a.ldaLong(0x128c); // LDA $8C
  a.bne('lu_second');
  a.emit(0x7a); // PLY
  a.emit(0xfa); // PLX
  a.emit(0x60); // RTS
  a.label('lu_second');
  a.ldxImm(0x5800);
  a.ldyImm(0x1b48);
  a.ldaLong(0x128c); // LDA $8C
  a.beq('lu_second_go');
  a.ldxImm(0x5c00);
  a.ldyImm(0x2348);
  a.label('lu_second_go');
  a.ldaImm(0xc0);
  a.emit(0x8d, 0xc8, 0x16); // STA $16C8
  a.emit(0x8e, 0xc9, 0x16); // STX $16C9
  a.ldaImm(0x01);
  a.emit(0x8d, 0x70, 0x43); // STA DMAP7
  a.ldaImm(0x18);
  a.emit(0x8d, 0x71, 0x43); // STA BBAD7
  a.emit(0x8c, 0x72, 0x43); // STY A1T7L
  a.ldaImm(0x7f);
  a.emit(0x8d, 0x74, 0x43); // STA A1B7
  a.ldxImm(0x0800);
  a.emit(0x8e, 0x75, 0x43); // STX DAS7L
  a.ldaImm(0x80);
  a.emit(0x04, 0x04); // TSB $04 (direct page)
  a.jsl(0x008003); // WaitFrame_Far (ends RTL)
  a.emit(0x7a); // PLY
  a.emit(0xfa); // PLX
  a.emit(0x60); // RTS

  // readJoyEdge: wait a frame, compute new-press bits into edge0/edge1
  a.label('waitInput');
  a.jsl(0x008003); // WaitFrame_Far
  a.ldaLong(0x1200);
  a.staLong(SCRATCH.tmp4);
  a.ldaLong(0x1201);
  a.staLong(SCRATCH.tmp5);
  a.ldaLong(SCRATCH.prev0);
  a.eorImm(0xff);
  a.andLong(SCRATCH.tmp4);
  a.staLong(SCRATCH.edge0);
  a.ldaLong(SCRATCH.prev1);
  a.eorImm(0xff);
  a.andLong(SCRATCH.tmp5);
  a.staLong(SCRATCH.edge1);
  a.ldaLong(SCRATCH.tmp4);
  a.staLong(SCRATCH.prev0);
  a.ldaLong(SCRATCH.tmp5);
  a.staLong(SCRATCH.prev1);
  a.ldaLong(SCRATCH.edge0);
  a.oraLong(SCRATCH.edge1);
  a.beq('waitInput');
  a.emit(0x60);

  a.label('initPrevJoy');
  a.ldaLong(0x1200);
  a.staLong(SCRATCH.prev0);
  a.ldaLong(0x1201);
  a.staLong(SCRATCH.prev1);
  a.ldaImm(0x00);
  a.staLong(0x1202);
  a.staLong(0x1203);
  a.emit(0x60);

  // nibble helpers -----------------------------------------------------------
  // getNibble: A = selected nibble value 0..15 using SCRATCH.nib
  a.label('getNibble');
  a.ldaLong(SCRATCH.nib);
  a.cmpImm(2);
  a.bcc('gn_highByte');
  a.ldaLong(SCRATCH.workLo);
  a.bra('gn_gotByte');
  a.label('gn_highByte');
  a.ldaLong(SCRATCH.workHi);
  a.label('gn_gotByte');
  a.staLong(SCRATCH.tmp2);
  a.ldaLong(SCRATCH.nib);
  a.andImm(0x01);
  a.bne('gn_lowNibble');
  a.ldaLong(SCRATCH.tmp2);
  for (let i = 0; i < 4; i += 1) a.emit(0x4a); // LSR A
  a.andImm(0x0f);
  a.emit(0x60);
  a.label('gn_lowNibble');
  a.ldaLong(SCRATCH.tmp2);
  a.andImm(0x0f);
  a.emit(0x60);

  // setNibble: A = new nibble value; updates selected byte using SCRATCH.nib
  a.label('setNibble');
  a.staLong(SCRATCH.tmp3);
  a.ldaLong(SCRATCH.nib);
  a.cmpImm(2);
  a.bcc('sn_highByte');
  a.ldaLong(SCRATCH.workLo);
  a.bra('sn_gotByte');
  a.label('sn_highByte');
  a.ldaLong(SCRATCH.workHi);
  a.label('sn_gotByte');
  a.staLong(SCRATCH.tmp2);
  a.ldaLong(SCRATCH.nib);
  a.andImm(0x01);
  a.bne('sn_lowNibble');
  // high nibble: (new << 4) | old low nibble
  a.ldaLong(SCRATCH.tmp3);
  for (let i = 0; i < 4; i += 1) a.emit(0x0a); // ASL A
  a.staLong(SCRATCH.tmp3);
  a.ldaLong(SCRATCH.tmp2);
  a.andImm(0x0f);
  a.oraLong(SCRATCH.tmp3);
  a.staLong(SCRATCH.tmp4);
  a.bra('sn_store');
  a.label('sn_lowNibble');
  // low nibble: (old & 0xF0) | new
  a.ldaLong(SCRATCH.tmp2);
  a.andImm(0xf0);
  a.oraLong(SCRATCH.tmp3);
  a.staLong(SCRATCH.tmp4);
  a.label('sn_store');
  a.ldaLong(SCRATCH.nib);
  a.cmpImm(2);
  a.bcc('sn_storeHi');
  a.ldaLong(SCRATCH.tmp4);
  a.staLong(SCRATCH.workLo);
  a.emit(0x60);
  a.label('sn_storeHi');
  a.ldaLong(SCRATCH.tmp4);
  a.staLong(SCRATCH.workHi);
  a.emit(0x60);

  // applyDelta: A = byte value, SCRATCH.tmp4 action 0=+1 1=-1 2=+10 3=-10 -> A
  a.label('applyDelta');
  a.staLong(SCRATCH.tmp2);
  a.ldaLong(SCRATCH.tmp4);
  a.cmpImm(0);
  a.beq('ad_plus1');
  a.cmpImm(1);
  a.beq('ad_minus1');
  a.cmpImm(2);
  a.beq('ad_plus10');
  a.ldaLong(SCRATCH.tmp2);
  a.emit(0x38);
  a.sbcImm(10);
  a.emit(0x60);
  a.label('ad_plus10');
  a.ldaLong(SCRATCH.tmp2);
  a.emit(0x18);
  a.adcImm(10);
  a.emit(0x60);
  a.label('ad_minus1');
  a.ldaLong(SCRATCH.tmp2);
  a.emit(0x38);
  a.sbcImm(1);
  a.emit(0x60);
  a.label('ad_plus1');
  a.ldaLong(SCRATCH.tmp2);
  a.emit(0x18);
  a.adcImm(1);
  a.emit(0x60);

  // modifySelected: A = action; adjust ID or QTY
  a.label('modifySelected');
  a.staLong(SCRATCH.tmp4);
  a.ldaLong(SCRATCH.field);
  a.bne('ms_qty');
  a.ldaLong(SCRATCH.itemId);
  a.jsr('applyDelta');
  a.staLong(SCRATCH.itemId);
  a.emit(0x60);
  a.label('ms_qty');
  a.ldaLong(SCRATCH.itemQty);
  a.jsr('applyDelta');
  a.staLong(SCRATCH.itemQty);
  a.emit(0x60);

  // -------------------------------------------------------------------------
  // SYS 09: print helper
  // -------------------------------------------------------------------------
  a.label('sys09');
  a.jsr('readByte');
  a.staLong(SCRATCH.tmp2);
  a.cmpImm(0x00);
  a.beq('s09_hexWord');
  a.cmpImm(0x02);
  a.beq('s09_count');
  a.cmpImm(0x03);
  farBeq('s09_byte3');
  a.cmpImm(0x04);
  farBeq('s09_inline');
  a.cmpImm(0x05);
  farBeq('s09_itemName');
  a.cmpImm(0x06);
  const s09SkipParty = `handler_skip_${skipId++}`;
  a.bne(s09SkipParty);
  a.jml(LAYOUT.partyEditorCpu);
  a.label(s09SkipParty);
  a.cmpImm(0x07);
  const s09SkipMagic = `handler_skip_${skipId++}`;
  a.bne(s09SkipMagic);
  a.jml(LAYOUT.magicEditorCpu);
  a.label(s09SkipMagic);
  a.cmpImm(0x08);
  const s09SkipToggles = `handler_skip_${skipId++}`;
  a.bne(s09SkipToggles);
  a.jml(LAYOUT.toggleCpu);
  a.label(s09SkipToggles);
  a.cmpImm(0x09);
  const s09SkipBattleRank = `handler_skip_${skipId++}`;
  a.bne(s09SkipBattleRank);
  a.jml(LAYOUT.battleRankCpu);
  a.label(s09SkipBattleRank);
  a.jmp('exitHandler');

  a.label('s09_hexWord');
  a.jsr('buildAddressX');
  a.ldaLongX(0x7e0000);
  a.staLong(SCRATCH.tmp3); // low byte
  a.ldaLongX(0x7e0001);
  a.staLong(SCRATCH.tmp4); // high byte
  // high byte high nibble
  a.ldaLong(SCRATCH.tmp4);
  for (let i = 0; i < 4; i += 1) a.emit(0x4a);
  a.andImm(0x0f);
  a.jsr('putDigit');
  // high byte low nibble
  a.ldaLong(SCRATCH.tmp4);
  a.andImm(0x0f);
  a.jsr('putDigit');
  // low byte high nibble
  a.ldaLong(SCRATCH.tmp3);
  for (let i = 0; i < 4; i += 1) a.emit(0x4a);
  a.andImm(0x0f);
  a.jsr('putDigit');
  // low byte low nibble
  a.ldaLong(SCRATCH.tmp3);
  a.andImm(0x0f);
  a.jsr('putDigit');
  a.jsr('layerUpload');
  a.jmp('exitHandler');

  a.label('s09_count');
  a.ldxImm(0);
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp2);
  a.label('s09_countLoop');
  a.emit(0xe0, 0x7c, 0x00); // CPX #$007C
  a.bcs('s09_countDone');
  a.ldaLongX(0x7e101d);
  a.cmpImm(0xff);
  a.beq('s09_countSkip');
  emitInc(SCRATCH.tmp2);
  a.label('s09_countSkip');
  a.emit(0xe8); // INX
  a.emit(0xe8); // INX
  a.bra('s09_countLoop');
  a.label('s09_countDone');
  a.ldaLong(SCRATCH.tmp2);
  a.jsr('printByte2');
  a.jsr('layerUpload');
  a.jmp('exitHandler');

  a.label('s09_byte3');
  a.jsr('buildAddressX');
  a.ldaLongX(0x7e0000);
  a.jsr('printByte3');
  a.jsr('layerUpload');
  a.jmp('exitHandler');

  // SYS 09 mode 04: draw inline glyph bytes at the current cursor through
  // putChar (fixed-width, does not touch the EN VWF pixel cursor) until $FF.
  a.label('s09_inline');
  a.jsr('readByte');
  a.cmpImm(0xff);
  a.beq('s09_inlineDone');
  a.jsr('putChar');
  a.bra('s09_inline');
  a.label('s09_inlineDone');
  a.jsr('layerUpload');
  a.jmp('exitHandler');

  // SYS 09 mode 05: read the item ID byte at the operand $7E address and
  // print its name from the ROM table at $21:8000.
  a.label('s09_itemName');
  a.jsr('buildAddressX');
  a.ldaLongX(0x7e0000);
  a.jsr('printItemName');
  a.jsr('layerUpload');
  a.jmp('exitHandler');

  // -------------------------------------------------------------------------
  // Map Warp preview helpers. Pointers are 16-bit offsets into the bank-$27
  // preview pool at $27:A000.
  //
  // printWarpPreview: A = 0 selects the Area ID + literal record area name,
  // A = 1 selects the Gaia scene key for the current $0500-$08FF word.
  // tmp0/tmp1 = string offset, tmp4 = selector (0 regular digits, 1 thin digits).
  // -------------------------------------------------------------------------
  a.label('printWarpPreview');
  a.staLong(SCRATCH.tmp4);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.workLo);
  a.emit(0x38); // SEC
  a.sbcImm16(WARP_WORD_FIRST); // SBC #$0500
  a.bcc('pwp_bad');
  a.cmpImm16(0x0400);
  a.bcs('pwp_bad');
  a.emit(0x0a); // ASL -> row index * 2
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLong(SCRATCH.tmp4);
  a.bne('pwp_scene');
  a.ldaLongX(LAYOUT.gaiaCpu);
  a.emit(0xc2, 0x20); // REP #$20
  a.andImm16(GAIA_PREVIEW_LAYOUT.areaIndexMask);
  a.emit(0x0a); // area index -> offset table byte offset
  a.emit(0xaa); // TAX
  a.ldaLongX(LAYOUT.gaiaCpu + GAIA_PREVIEW_LAYOUT.areaOffsetTableOffset);
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe2, 0x20); // SEP #$20
  a.bra('pwp_print');
  a.label('pwp_scene');
  a.ldaLongX(LAYOUT.gaiaCpu + 1);
  a.emit(0xc2, 0x20); // REP #$20
  a.andImm16(0x00ff);
  a.emit(0x0a); // scene index -> offset table byte offset
  a.emit(0xaa); // TAX
  a.ldaLongX(LAYOUT.gaiaCpu + GAIA_PREVIEW_LAYOUT.sceneOffsetTableOffset);
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe2, 0x20); // SEP #$20
  a.bra('pwp_print');
  a.label('pwp_bad');
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLong(SCRATCH.tmp4);
  a.bne('pwp_bad_scene');
  a.ldaImm(GAIA_PREVIEW_LAYOUT.outOfRangeOffset & 0xff);
  a.staLong(SCRATCH.tmp0);
  a.ldaImm((GAIA_PREVIEW_LAYOUT.outOfRangeOffset >> 8) & 0xff);
  a.staLong(SCRATCH.tmp1);
  a.bra('pwp_print');
  a.label('pwp_bad_scene');
  a.ldaImm(GAIA_PREVIEW_LAYOUT.noneOffset & 0xff);
  a.staLong(SCRATCH.tmp0);
  a.ldaImm((GAIA_PREVIEW_LAYOUT.noneOffset >> 8) & 0xff);
  a.staLong(SCRATCH.tmp1);
  a.label('pwp_print');
  a.jmp('printGaiaString');

  // printGaiaString: tmp0/tmp1 = string offset, tmp4 = 0 (regular digits) or
  // 1 (map digits $80-$89 to the thin $BE-$C7 glyphs). Ends with RTS.
  a.label('printGaiaString');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp0);
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.label('pgs_loop');
  a.ldaLongX(LAYOUT.gaiaCpu);
  a.cmpImm(0xff);
  a.beq('pgs_done');
  a.staLong(SCRATCH.tmp5);
  a.ldaLong(SCRATCH.tmp4);
  a.beq('pgs_emit_plain');
  a.ldaLong(SCRATCH.tmp5);
  a.cmpImm(0x80);
  a.bcc('pgs_emit');
  a.cmpImm(0x8a);
  a.bcs('pgs_emit');
  a.emit(0x18); // CLC
  a.adcImm(0x3e); // map digits $80-$89 to the thin $BE-$C7 glyphs
  a.bra('pgs_emit');
  a.label('pgs_emit_plain');
  a.ldaLong(SCRATCH.tmp5);
  a.label('pgs_emit');
  a.jsr('putChar');
  a.emit(0xe8); // INX
  a.bra('pgs_loop');
  a.label('pgs_done');
  a.emit(0x60); // RTS

  // printWarpSubMap: scan the sparse (word LE16, string offset LE16) table at
  // $1300 for the current word; print UNLABELED on a miss.
  a.label('printWarpSubMap');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.workLo);
  a.staLong(SCRATCH.tmp2);
  a.ldxImm(GAIA_PREVIEW_LAYOUT.labelTableOffset);
  a.label('pws_loop');
  a.ldaLongX(LAYOUT.gaiaCpu);
  a.cmpImm16(GAIA_PREVIEW_LAYOUT.labelSentinel);
  a.beq('pws_missing');
  a.cmpLong(SCRATCH.tmp2);
  a.beq('pws_found');
  a.emit(0xe8, 0xe8, 0xe8, 0xe8); // INX x4 -> next 4-byte entry
  a.bra('pws_loop');
  a.label('pws_found');
  a.ldaLongX(LAYOUT.gaiaCpu + 2);
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp4);
  a.jmp('printGaiaString');
  a.label('pws_missing');
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaImm(GAIA_PREVIEW_LAYOUT.unlabeledOffset & 0xff);
  a.staLong(SCRATCH.tmp0);
  a.ldaImm((GAIA_PREVIEW_LAYOUT.unlabeledOffset >> 8) & 0xff);
  a.staLong(SCRATCH.tmp1);
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp4);
  a.jmp('printGaiaString');

  // printWarpCoords: print either the 3-digit X/Y decimal pair from the ROM
  // entrance record at $19:E802 + index*4, or N/A when the row is non-normal.
  a.label('printWarpCoords');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.workLo);
  a.emit(0x38); // SEC
  a.sbcImm16(WARP_WORD_FIRST);
  a.emit(0x0a); // ASL -> row index * 2
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(LAYOUT.gaiaCpu);
  a.bitImm(GAIA_PREVIEW_LAYOUT.nonNormalFlag);
  a.beq('pwc_normal');
  emitChars(MENU_LAYOUT.screens.mapWarp.strings.coordsNone);
  a.emit(0x60); // RTS
  a.label('pwc_normal');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.workLo);
  a.emit(0x38); // SEC
  a.sbcImm16(WARP_WORD_FIRST);
  a.emit(0x0a); // ASL
  a.emit(0x0a); // ASL -> index * 4
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(0x19e802); // start X byte
  a.staLong(SCRATCH.tmp4);
  a.emit(0xe8); // INX
  a.ldaLongX(0x19e802); // start Y byte
  a.staLong(SCRATCH.tmp5);
  a.ldaLong(SCRATCH.tmp4);
  a.jsr('printByte3');
  emitChars(MENU_LAYOUT.screens.mapWarp.strings.coordsY);
  a.ldaLong(SCRATCH.tmp5);
  a.jsr('printByte3');
  a.emit(0x60); // RTS

  // -------------------------------------------------------------------------
  // SYS 08: Map Warp three-digit hex editor (thousands nibble fixed at 0,
  // hundreds 5-8, tens/ones 0-F; active digit highlighted red).
  // -------------------------------------------------------------------------
  a.label('drawWarpOverlay');
  const warp = MENU_LAYOUT.screens.mapWarp;
  if (warp.layout.activeDigitColStep !== 2) {
    throw new Error('Map Warp activeDigitColStep must be 2');
  }
  a.jsr('beginOverlayDraw');
  emitLabel(warp.labels.title);
  emitLabel(warp.labels.word);
  emitSetCursor(warp.layout.valueRow, warp.layout.valueCol);
  a.jsr('printWorkWordSpaced');
  // Redraw only the active digit in red (attribute $24 = palette 1 color 3).
  a.ldaLong(SCRATCH.nib);
  a.emit(0x0a); // ASL
  a.emit(0x18);
  a.adcImm(warp.layout.activeDigitColStart); // col = start + step*nib
  a.staLong(0x1607);
  a.ldaImm(warp.layout.valueRow);
  a.staLong(0x1608);
  a.ldaLong(0x1296);
  a.staLong(SCRATCH.textAttr);
  a.ldaImm(0x24);
  a.staLong(0x1296);
  a.jsr('getNibble');
  a.jsr('putDigit');
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);
  emitLabel(warp.labels.areaId);
  a.ldaImm(0);
  a.jsr('printWarpPreview');
  emitLabel(warp.labels.scene);
  a.ldaImm(1);
  a.jsr('printWarpPreview');
  emitLabel(warp.labels.x);
  a.jsr('printWarpCoords');
  emitLabel(warp.labels.sub);
  a.jsr('printWarpSubMap');
  emitLabel(warp.labels.controlsDigit);
  emitLabel(warp.labels.controlsValue);
  emitLabel(warp.labels.controlsApply);
  a.jsr('endOverlayDraw');
  a.emit(0x60);

  a.label('sys08');
  a.jsr('saveTextState');
  a.ldaLong(0x1009);
  a.staLong(SCRATCH.origLo);
  a.staLong(SCRATCH.workLo);
  a.ldaLong(0x100a);
  a.staLong(SCRATCH.origHi);
  a.staLong(SCRATCH.workHi);
  // Clamp an out-of-range field word into $0500-$08FF and clear the high nibble.
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.workLo);
  a.cmpImm16(WARP_WORD_FIRST);
  a.bcs('w08_rangeHi');
  a.ldaImm16(WARP_WORD_FIRST);
  a.bra('w08_rangeStore');
  a.label('w08_rangeHi');
  a.cmpImm16(WARP_WORD_LAST + 1);
  a.bcc('w08_rangeDone');
  a.ldaImm16(WARP_WORD_LAST);
  a.label('w08_rangeStore');
  a.staLong(SCRATCH.workLo);
  a.label('w08_rangeDone');
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaImm(3); // start on the 1s digit
  a.staLong(SCRATCH.nib);
  a.jsr('initPrevJoy');

  a.label('w08_loop');
  a.jsr('drawWarpOverlay');
  a.jsr('waitInput');
  // A confirm? ($1200 bit 0x80)
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80);
  farBne('w08_confirm');
  // B cancel? ($1201 bit 0x80)
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80);
  farBne('w08_cancel');
  // Left ($1201 bit 0x02)
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x02);
  farBne('w08_left');
  // Right ($1201 bit 0x01)
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x01);
  farBne('w08_right');
  // Up ($1201 bit 0x08)
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08);
  farBne('w08_up');
  // Down ($1201 bit 0x04)
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04);
  farBne('w08_down');
  a.bra('w08_loop');

  a.label('w08_left');
  a.ldaLong(SCRATCH.nib);
  a.emit(0x3a); // DEC A (1 wraps to 3)
  a.bne('w08_leftStore');
  a.ldaImm(3);
  a.label('w08_leftStore');
  a.staLong(SCRATCH.nib);
  a.jmp('w08_loop');

  a.label('w08_right');
  a.ldaLong(SCRATCH.nib);
  a.emit(0x1a); // INC A (3 wraps to 1)
  a.cmpImm(4);
  a.bcc('w08_rightStore');
  a.ldaImm(1);
  a.label('w08_rightStore');
  a.staLong(SCRATCH.nib);
  a.jmp('w08_loop');

  a.label('w08_up');
  a.ldaLong(SCRATCH.nib);
  a.cmpImm(1); // hundreds nibble
  a.bne('w08_upGeneric');
  a.jsr('getNibble');
  a.cmpImm(8);
  a.bne('w08_upHundredsInc');
  a.ldaImm(5); // wrap 8 -> 5
  a.bra('w08_upSet');
  a.label('w08_upHundredsInc');
  a.emit(0x1a); // INC A
  a.bra('w08_upSet');
  a.label('w08_upGeneric');
  a.jsr('getNibble');
  a.emit(0x18); // CLC
  a.adcImm(1);
  a.andImm(0x0f);
  a.label('w08_upSet');
  a.jsr('setNibble');
  a.jmp('w08_loop');

  a.label('w08_down');
  a.ldaLong(SCRATCH.nib);
  a.cmpImm(1); // hundreds nibble
  a.bne('w08_downGeneric');
  a.jsr('getNibble');
  a.cmpImm(5);
  a.bne('w08_downHundredsDec');
  a.ldaImm(8); // wrap 5 -> 8
  a.bra('w08_downSet');
  a.label('w08_downHundredsDec');
  a.emit(0x3a); // DEC A
  a.bra('w08_downSet');
  a.label('w08_downGeneric');
  a.jsr('getNibble');
  a.emit(0x38); // SEC
  a.sbcImm(1);
  a.andImm(0x0f);
  a.label('w08_downSet');
  a.jsr('setNibble');
  a.jmp('w08_loop');

  a.label('w08_confirm');
  a.ldaImm(0x01);
  a.staLong(SCRATCH.warpConfirmed);
  a.ldaImm(0x00);
  a.staLong(0x1614);
  a.staLong(0x1615);
  a.bra('w08_finish');
  a.label('w08_cancel');
  a.ldaImm(0x00);
  a.staLong(0x1614);
  a.ldaImm(0xff);
  a.staLong(0x1615);
  a.label('w08_finish');
  a.jsr('restoreTextState');
  a.jmp('exitHandlerClearTriggers');

  // -------------------------------------------------------------------------
  // SYS 0A <page>: item slot overlay editor
  // -------------------------------------------------------------------------
  a.label('drawItemOverlay');
  const item = MENU_LAYOUT.screens.itemOverlay;
  a.jsr('beginOverlayDraw');
  // ITEMS pp/11
  emitLabel(item.labels.itemsPrefix);
  a.ldaLong(SCRATCH.page);
  a.jsr('printByte2');
  emitChars(item.labels.itemsSuffix.text);
  // SLOT nn
  emitLabel(item.labels.slotPrefix);
  a.ldaLong(SCRATCH.slot);
  a.jsr('printByte2');
  // ID ddd
  emitLabel(item.labels.idPrefix);
  a.ldaLong(SCRATCH.itemId);
  a.jsr('printByte3');
  // QTY ddd
  emitLabel(item.labels.qtyPrefix);
  a.ldaLong(SCRATCH.itemQty);
  a.jsr('printByte3');
  // NAME <ROM item name>
  emitLabel(item.labels.namePrefix);
  a.ldaLong(SCRATCH.itemId);
  a.jsr('printItemName');
  // FIELD ID / QTY
  emitLabel(item.labels.fieldPrefix);
  a.ldaLong(SCRATCH.field);
  a.bne('dio_fieldQty');
  emitChars(item.labels.fieldId.text);
  a.bra('dio_fieldDone');
  a.label('dio_fieldQty');
  emitChars(item.labels.fieldQty.text);
  a.label('dio_fieldDone');
  emitLabel(item.labels.controlsDigit);
  emitLabel(item.labels.controlsStep);
  emitLabel(item.labels.controlsPage);
  emitLabel(item.labels.controlsSaveBack);
  a.jsr('endOverlayDraw');
  a.emit(0x60);

  a.label('sys0a');
  a.jsr('readByte');
  a.staLong(SCRATCH.page);
  // validate page 1..11
  a.cmpImm(1);
  farBcc('s0a_noop');
  a.cmpImm(ITEM_PAGE_COUNT + 1);
  farBcs('s0a_noop');
  // cancel/nav rows do not open the overlay
  a.ldaLong(0x1615);
  farBne('s0a_noop');
  a.ldaLong(SCRATCH.page);
  a.cmpImm(11); // page 11 has 2 slots; pages 1-10 have 6
  a.beq('s0a_page11');
  a.ldaImm(SLOTS_PER_PAGE);
  a.bra('s0a_haveCount');
  a.label('s0a_page11');
  a.ldaImm(2);
  a.label('s0a_haveCount');
  a.staLong(SCRATCH.tmp2);
  a.ldaLong(0x1614);
  a.cmpLong(SCRATCH.tmp2);
  farBcs('s0a_noop');
  // slot = (page-1)*6 + selection + 1
  a.ldaLong(SCRATCH.page);
  a.emit(0x3a); // DEC A -> page-1
  a.staLong(SCRATCH.tmp3);
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp4);
  a.label('s0a_mul');
  a.ldaLong(SCRATCH.tmp3);
  a.beq('s0a_mulDone');
  a.ldaLong(SCRATCH.tmp4);
  a.emit(0x18);
  a.adcImm(6);
  a.staLong(SCRATCH.tmp4);
  emitDec(SCRATCH.tmp3);
  a.bra('s0a_mul');
  a.label('s0a_mulDone');
  a.ldaLong(SCRATCH.tmp4);
  a.emit(0x18);
  a.adcImm(1);
  a.staLong(SCRATCH.tmp4); // base slot start
  a.ldaLong(0x1614);
  a.emit(0x18);
  a.adcLong(SCRATCH.tmp4);
  a.staLong(SCRATCH.slot);
  // compute byte offset (slot-1)*2 into origLo/origHi (reused as offset word)
  a.ldaLong(SCRATCH.slot);
  a.emit(0x3a); // DEC -> slot-1
  a.staLong(SCRATCH.tmp2);
  a.ldaImm(0);
  a.staLong(SCRATCH.origLo);
  a.label('s0a_mul2bytes');
  a.ldaLong(SCRATCH.tmp2);
  a.beq('s0a_mul2bytesDone');
  a.ldaLong(SCRATCH.origLo);
  a.emit(0x18);
  a.adcImm(2);
  a.staLong(SCRATCH.origLo);
  emitDec(SCRATCH.tmp2);
  a.bra('s0a_mul2bytes');
  a.label('s0a_mul2bytesDone');
  a.ldaImm(0);
  a.staLong(SCRATCH.origHi);
  // load current ID/QTY at $7E:101D + offset
  a.emit(0xc2, 0x20);
  a.ldaLong(SCRATCH.origLo);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.ldaLongX(0x7e101d);
  a.staLong(SCRATCH.itemId);
  a.ldaLongX(0x7e101e);
  a.staLong(SCRATCH.itemQty);
  a.ldaImm(0);
  a.staLong(SCRATCH.field);
  a.jsr('initPrevJoy');

  a.label('s0a_loop');
  a.jsr('drawItemOverlay');
  a.jsr('waitInput');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80);
  a.bne('s0a_confirm');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80);
  a.bne('s0a_cancel');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x02);
  a.bne('s0a_left');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x01);
  a.bne('s0a_right');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x20);
  a.bne('s0a_l');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x10);
  a.bne('s0a_r');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08);
  a.bne('s0a_up');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04);
  a.bne('s0a_down');
  a.bra('s0a_loop');

  a.label('s0a_left');
  a.ldaImm(0);
  a.staLong(SCRATCH.field);
  a.bra('s0a_loop');
  a.label('s0a_right');
  a.ldaImm(1);
  a.staLong(SCRATCH.field);
  a.bra('s0a_loop');
  a.label('s0a_up');
  a.ldaImm(0);
  a.jsr('modifySelected');
  a.bra('s0a_loop');
  a.label('s0a_down');
  a.ldaImm(1);
  a.jsr('modifySelected');
  a.bra('s0a_loop');
  a.label('s0a_l');
  a.ldaImm(3); // -10
  a.jsr('modifySelected');
  a.bra('s0a_loop');
  a.label('s0a_r');
  a.ldaImm(2); // +10
  a.jsr('modifySelected');
  a.bra('s0a_loop');

  a.label('s0a_confirm');
  // write current bytes back at $7E:101D + offset
  a.emit(0xc2, 0x20);
  a.ldaLong(SCRATCH.origLo);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.ldaLong(SCRATCH.itemId);
  a.staLongX(0x7e101d);
  a.ldaLong(SCRATCH.itemQty);
  a.staLongX(0x7e101e);
  a.bra('s0a_finish');
  a.label('s0a_cancel');
  // memory was not modified while editing
  a.label('s0a_finish');
  // Re-enter the page through the menu selection: clear the cancel flag so
  // SYS 0B bumps the row index and OnChoice returns to this page stream.
  a.ldaImm(0x00);
  a.staLong(0x1615);
  a.jsr('restoreTextState');
  a.jmp('exitHandlerClearTriggers');

  a.label('s0a_noop');
  a.jmp('exitHandler');

  // -------------------------------------------------------------------------
  // SYS 0C <class>: field-command overlay editor for $09xx/$0Axx/$0Bxx/$0Exx.
  // The class byte is fixed in workHi; left/right selects the high or low
  // nibble of workLo and up/down changes it.
  // -------------------------------------------------------------------------
  a.label('drawFieldOverlay');
  const fc = MENU_LAYOUT.screens.fieldCommandPage;
  a.jsr('beginOverlayDraw');
  emitLabel(fc.labels.title);
  a.ldaLong(SCRATCH.field);
  a.cmpImm(0);
  farBeq('dfo_titleItem');
  a.cmpImm(1);
  farBeq('dfo_titleGold');
  a.cmpImm(2);
  farBeq('dfo_titleAudio');
  emitLabel(fc.labels.titles.battles);
  a.jmp('dfo_titleDone');
  a.label('dfo_titleItem');
  emitLabel(fc.labels.titles.item);
  a.jmp('dfo_titleDone');
  a.label('dfo_titleGold');
  emitLabel(fc.labels.titles.gold);
  a.jmp('dfo_titleDone');
  a.label('dfo_titleAudio');
  emitLabel(fc.labels.titles.audio);
  a.label('dfo_titleDone');
  emitLabel(fc.labels.word);
  emitSetCursor(fc.layout.valueRow, fc.layout.valueCol);
  a.jsr('printWorkWordSpaced');
  a.ldaLong(SCRATCH.field);
  a.cmpImm(0);
  farBeq('dfo_item');
  a.cmpImm(1);
  farBeq('dfo_gold');
  a.cmpImm(2);
  farBeq('dfo_audio');
  a.jmp('dfo_battle');

  a.label('dfo_item');
  emitLabel(fc.labels.itemId);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.workLo);
  a.andImm16(0x00ff);
  a.emit(0xaa); // TAX = low byte
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(0x1dfac0); // reward byte table -> item id
  a.staLong(SCRATCH.tmp5); // printByte3 clobbers tmp2/tmp3; keep the id for the NAME row
  a.jsr('printByte3');
  emitLabel(fc.labels.itemName);
  a.ldaLong(SCRATCH.tmp5);
  a.jsr('printItemName');
  emitLabel(fc.labels.itemFlag);
  a.jsr('rewardFlagSet');
  farBne('dfo_item_set');
  emitChars(fc.strings.newFlag);
  a.jmp('dfo_controls');
  a.label('dfo_item_set');
  emitChars(fc.strings.setFlag);
  a.jmp('dfo_controls');

  a.label('dfo_gold');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.workLo);
  a.andImm16(0x00ff);
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(0x1dfac0);
  a.staLong(SCRATCH.tmp0);
  a.ldaImm(0x00);
  a.staLong(SCRATCH.tmp1);
  a.ldaLong(SCRATCH.tmp0);
  a.bitImm(0x80);
  farBne('dfo_gold_jewels');
  emitLabel(fc.labels.gold);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp0); // 16-bit byte value (tmp1 is zero)
  a.emit(0x0a);
  a.emit(0x0a); // *4
  a.staLong(SCRATCH.tmp2);
  a.emit(0x0a);
  a.emit(0x0a); // *16
  a.emit(0x18);
  a.adcLong(SCRATCH.tmp2); // *20
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe2, 0x20); // SEP #$20
  a.jsr('printDec16');
  a.jmp('dfo_gold_flag');
  a.label('dfo_gold_jewels');
  emitLabel(fc.labels.jewels);
  a.ldaLong(SCRATCH.tmp0);
  a.andImm(0x7f);
  a.jsr('printByte3');
  a.label('dfo_gold_flag');
  emitLabel(fc.labels.goldFlag);
  a.jsr('rewardFlagSet');
  farBne('dfo_gold_set');
  emitChars(fc.strings.newFlag);
  a.jmp('dfo_controls');
  a.label('dfo_gold_set');
  emitChars(fc.strings.setFlag);
  a.jmp('dfo_controls');

  a.label('dfo_audio');
  emitLabel(fc.labels.audioType);
  a.ldaLong(SCRATCH.workLo);
  a.cmpImm(0x2d);
  farBcc('dfo_audio_seq');
  a.cmpImm(0x40);
  farBcc('dfo_audio_zero');
  a.cmpImm(0x80);
  farBcc('dfo_audio_oob');
  emitChars(fc.strings.audioRaw);
  a.jmp('dfo_audio_controls');
  a.label('dfo_audio_seq');
  emitChars(fc.strings.audioSequence);
  a.jsr('printAudioTrackInfo');
  a.jmp('dfo_audio_controls');
  a.label('dfo_audio_zero');
  emitChars(fc.strings.audioZeroPointer);
  a.jmp('dfo_audio_controls');
  a.label('dfo_audio_oob');
  emitChars(fc.strings.audioOutOfBounds);
  a.jmp('dfo_audio_controls');
  a.label('dfo_audio_controls');
  for (const cell of fc.labels.controlsAudioRows) emitLabel(cell);
  a.jmp('dfo_controls_end');

  a.label('dfo_battle');
  a.ldaLong(SCRATCH.workLo);
  a.cmpImm(0x80);
  farBcc('dfo_battle_normal');
  emitLabel(fc.labels.battleEventType);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.workLo);
  a.andImm16(0x00ff);
  a.emit(0x38); // SEC
  a.sbcImm16(0x0080);
  a.staLong(SCRATCH.tmp4); // offset index (low-0x80)
  a.emit(0x0a); // *2
  a.staLong(SCRATCH.tmp2);
  a.emit(0x0a); // *4
  a.emit(0x18); // CLC
  a.adcLong(SCRATCH.tmp2); // *6
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(0x09ac00);
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe8); // INX
  a.ldaLongX(0x09ac00);
  a.staLong(SCRATCH.tmp1);
  a.emit(0xe8); // INX
  emitLabel(fc.labels.battleW0);
  a.jsr('printHexWordTmp0');
  a.ldaLongX(0x09ac00);
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe8);
  a.ldaLongX(0x09ac00);
  a.staLong(SCRATCH.tmp1);
  a.emit(0xe8);
  emitChars(' ');
  emitChars(fc.strings.battleW1);
  a.jsr('printHexWordTmp0');
  a.ldaLongX(0x09ac00);
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe8);
  a.ldaLongX(0x09ac00);
  a.staLong(SCRATCH.tmp1);
  emitChars(' ');
  emitChars(fc.strings.battleW2);
  a.jsr('printHexWordTmp0');
  a.jmp('dfo_controls');
  a.label('dfo_battle_normal');
  emitLabel(fc.labels.battleNormalType);

  a.label('dfo_controls');
  a.ldaLong(SCRATCH.field);
  a.cmpImm(2);
  farBcs('dfo_controls_plain');
  for (const cell of fc.labels.controlsRewardRows) emitLabel(cell);
  a.bra('dfo_controls_end');
  a.label('dfo_controls_plain');
  for (const cell of fc.labels.controlsPlainRows) emitLabel(cell);
  a.label('dfo_controls_end');
  emitLabel(fc.labels.controlsApply);
  a.jsr('endOverlayDraw');
  a.emit(0x60);

  a.label('sys0c');
  a.jsr('readByte');
  a.staLong(SCRATCH.field);
  a.cmpImm(4);
  farBcs('s0c_noop');
  a.jsr('saveTextState');
  a.ldaLong(SCRATCH.field);
  a.cmpImm(0);
  farBeq('s0c_initItem');
  a.cmpImm(1);
  farBeq('s0c_initGold');
  a.cmpImm(2);
  farBeq('s0c_initAudio');
  a.ldaImm(0x00);
  a.staLong(SCRATCH.workLo);
  a.ldaImm(0x0e);
  a.staLong(SCRATCH.workHi);
  a.bra('s0c_initDone');
  a.label('s0c_initItem');
  a.ldaImm(0x00);
  a.staLong(SCRATCH.workLo);
  a.ldaImm(0x09);
  a.staLong(SCRATCH.workHi);
  a.bra('s0c_initDone');
  a.label('s0c_initGold');
  a.ldaImm(0x00);
  a.staLong(SCRATCH.workLo);
  a.ldaImm(0x0a);
  a.staLong(SCRATCH.workHi);
  a.bra('s0c_initDone');
  a.label('s0c_initAudio');
  a.ldaImm(0x00);
  a.staLong(SCRATCH.workLo);
  a.ldaImm(0x0b);
  a.staLong(SCRATCH.workHi);
  a.label('s0c_initDone');
  a.ldaImm(3);
  a.staLong(SCRATCH.nib);
  a.ldaImm(0);
  a.staLong(SCRATCH.fieldCmdConfirmed);
  a.jsr('initPrevJoy');

  a.label('s0c_loop');
  a.jsr('drawFieldOverlay');
  a.jsr('waitInput');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80);
  farBne('s0c_confirm');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80);
  farBne('s0c_cancel');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x02);
  a.bne('s0c_left');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x01);
  a.bne('s0c_right');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08);
  a.bne('s0c_up');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04);
  a.bne('s0c_down');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x40);
  a.bne('s0c_reset');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x40);
  a.bne('s0c_flags');
  a.bra('s0c_loop');

  a.label('s0c_left');
  a.ldaImm(2);
  a.staLong(SCRATCH.nib);
  a.bra('s0c_loop');
  a.label('s0c_right');
  a.ldaImm(3);
  a.staLong(SCRATCH.nib);
  a.bra('s0c_loop');
  a.label('s0c_up');
  a.jsr('getNibble');
  a.emit(0x18);
  a.adcImm(1);
  a.andImm(0x0f);
  a.jsr('setNibble');
  a.bra('s0c_loop');
  a.label('s0c_down');
  a.jsr('getNibble');
  a.emit(0x38);
  a.sbcImm(1);
  a.andImm(0x0f);
  a.jsr('setNibble');
  a.bra('s0c_loop');

  a.label('s0c_reset');
  a.ldaLong(SCRATCH.field);
  a.cmpImm(2);
  farBcs('s0c_loop');
  a.jsr('rewardFlagClear');
  a.jmp('s0c_loop');

  // Y opens the Reward Flags overview at the selected reward's flag bit and
  // returns to this reward page on B, restoring the edited word and nibble.
  a.label('s0c_flags');
  a.ldaLong(SCRATCH.field);
  a.cmpImm(2);
  farBcs('s0c_loop');
  a.ldaLong(SCRATCH.workLo);
  a.staLong(SCRATCH.origLo);
  a.ldaLong(SCRATCH.workHi);
  a.staLong(SCRATCH.origHi);
  a.jsr('loadRewardFlagPos');
  a.jsr('flagOverviewLoop');
  a.ldaLong(SCRATCH.origLo);
  a.staLong(SCRATCH.workLo);
  a.ldaLong(SCRATCH.origHi);
  a.staLong(SCRATCH.workHi);
  a.jmp('s0c_loop');

  a.label('s0c_confirm');
  a.ldaImm(1);
  a.staLong(SCRATCH.fieldCmdConfirmed);
  a.ldaImm(0);
  a.staLong(0x1614);
  a.staLong(0x1615);
  a.bra('s0c_finish');
  a.label('s0c_cancel');
  a.ldaImm(0);
  a.staLong(SCRATCH.fieldCmdConfirmed);
  a.ldaImm(0);
  a.staLong(0x1614);
  a.ldaImm(0xff);
  a.staLong(0x1615);
  a.label('s0c_finish');
  a.jsr('restoreTextState');
  a.jmp('exitHandlerClearTriggers');
  a.label('s0c_noop');
  a.jmp('exitHandler');

  // -------------------------------------------------------------------------
  // SYS 0F: 0Cxx city-overlay selector. Left/Right selects the high/low nibble
  // of the low byte and Up/Down changes it. 0C60-0C7F previews the generated
  // 32 x 3-byte table copied into the field preview block; the BRANCH line
  // mirrors event script 12's eight special checks and the $78 table gate.
  // -------------------------------------------------------------------------
  a.label('drawCityOverlay');
  const city = MENU_LAYOUT.screens.cityOverlay;
  a.jsr('beginOverlayDraw');
  emitLabel(city.labels.title);
  emitLabel(city.labels.subtitle);
  emitLabel(city.labels.word);
  emitSetCursor(city.layout.valueRow, city.layout.valueCol);
  a.jsr('printWorkWordSpaced');
  a.ldaLong(SCRATCH.workLo);
  a.cmpImm(0x60);
  farBcc('dcity_no_row');
  a.cmpImm(0x80);
  farBcs('dcity_no_row');
  // Table row index = low - 0x60; byte offset = index * 3.
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.workLo);
  a.andImm16(0x00ff);
  a.emit(0x38); // SEC
  a.sbcImm16(0x0060);
  a.staLong(SCRATCH.tmp4);
  a.emit(0x0a); // ASL -> *2
  a.emit(0x18); // CLC
  a.adcLong(SCRATCH.tmp4); // *3
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(LAYOUT.fieldPreviewCpu + FIELD_PREVIEW_LAYOUT.cityRecordsOffset);
  a.staLong(SCRATCH.tmp0); // sound byte
  a.emit(0xe8); // INX
  a.ldaLongX(LAYOUT.fieldPreviewCpu + FIELD_PREVIEW_LAYOUT.cityRecordsOffset);
  a.staLong(SCRATCH.tmp1); // field word low
  a.emit(0xe8); // INX
  a.ldaLongX(LAYOUT.fieldPreviewCpu + FIELD_PREVIEW_LAYOUT.cityRecordsOffset);
  a.staLong(SCRATCH.tmp2); // field word high
  emitLabel(city.labels.sndPrefix);
  a.ldaLong(SCRATCH.tmp0);
  a.jsr('printHexByte');
  emitChars(city.labels.fieldPrefix.text);
  a.ldaLong(SCRATCH.tmp2);
  a.jsr('printHexByte');
  a.ldaLong(SCRATCH.tmp1);
  a.jsr('printHexByte');
  a.ldaLong(SCRATCH.workLo);
  a.cmpImm(0x78);
  farBcc('dcity_row_fallback');
  emitLabel(city.labels.branchTable);
  a.jmp('dfo_controls');
  a.label('dcity_row_fallback');
  emitLabel(city.labels.branchFallback);
  a.jmp('dfo_controls');

  a.label('dcity_no_row');
  emitLabel(city.labels.noTableRow);
  a.ldaLong(SCRATCH.workLo);
  a.cmpImm(0x2c);
  farBeq('dcity_b2c');
  a.cmpImm(0xf0);
  farBeq('dcity_bf0');
  a.cmpImm(0xf4);
  farBeq('dcity_bf4');
  a.cmpImm(0xf8);
  farBeq('dcity_bf8');
  a.cmpImm(0xfd);
  farBeq('dcity_bfd');
  a.cmpImm(0x40);
  farBcc('dcity_blt40');
  a.cmpImm(0x60);
  farBcc('dcity_blt60');
  a.cmpImm(0x80);
  farBcs('dcity_bge80');
  a.jmp('dfo_controls');
  a.label('dcity_b2c');
  emitLabel(city.labels.branchSpecialB2C);
  a.jmp('dfo_controls');
  a.label('dcity_bf0');
  emitLabel(city.labels.branchSpecialBF0);
  a.jmp('dfo_controls');
  a.label('dcity_bf4');
  emitLabel(city.labels.branchSpecialBF4);
  a.jmp('dfo_controls');
  a.label('dcity_bf8');
  emitLabel(city.labels.branchSpecialBF8);
  a.jmp('dfo_controls');
  a.label('dcity_bfd');
  emitLabel(city.labels.branchSpecialBFD);
  a.jmp('dfo_controls');
  a.label('dcity_blt40');
  emitLabel(city.labels.branchLow);
  a.jmp('dfo_controls');
  a.label('dcity_blt60');
  emitLabel(city.labels.branchMid);
  a.jmp('dfo_controls');
  a.label('dcity_bge80');
  emitLabel(city.labels.branchHigh);
  a.jmp('dfo_controls');

  // -------------------------------------------------------------------------
  // SYS 0D: screen-effect selector (fixed FieldSub_ScreenEffect parameters)
  // -------------------------------------------------------------------------
  a.label('drawFxOverlay');
  const fx = MENU_LAYOUT.screens.screenFx;
  a.jsr('beginOverlayDraw');
  emitLabel(fx.labels.title);
  emitLabel(fx.labels.subtitle);
  emitLabel(fx.labels.word);
  emitSetCursor(fx.layout.valueRow, fx.layout.valueCol);
  a.jsr('printWorkWordSpaced');
  emitLabel(fx.labels.fxPrefix);
  a.ldaLong(SCRATCH.fxIndex);
  a.emit(0x18);
  a.adcImm(1);
  a.jsr('printByte2');
  emitChars(fx.labels.fxCountSuffix.text);
  emitLabel(fx.labels.namePrefix);
  a.jsr('printFxName');
  emitLabel(fx.labels.controlsSelect);
  emitLabel(fx.labels.controlsApply);
  a.jsr('endOverlayDraw');
  a.emit(0x60);

  a.label('sys0d');
  a.jsr('saveTextState');
  a.ldaImm(0);
  a.staLong(SCRATCH.fxIndex);
  a.jsr('loadFxValue');
  a.ldaImm(0);
  a.staLong(SCRATCH.fieldCmdConfirmed);
  a.jsr('initPrevJoy');

  a.label('s0d_loop');
  a.jsr('drawFxOverlay');
  a.jsr('waitInput');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80);
  a.bne('s0d_confirm');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80);
  a.bne('s0d_cancel');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08);
  a.bne('s0d_up');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04);
  a.bne('s0d_down');
  a.bra('s0d_loop');

  a.label('s0d_up');
  a.ldaLong(SCRATCH.fxIndex);
  a.cmpImm(FIELD_SCREEN_EFFECTS.length - 1);
  farBcc('s0d_upInc');
  a.ldaImm(0);
  a.staLong(SCRATCH.fxIndex);
  a.bra('s0d_changed');
  a.label('s0d_upInc');
  emitInc(SCRATCH.fxIndex);
  a.bra('s0d_changed');
  a.label('s0d_down');
  a.ldaLong(SCRATCH.fxIndex);
  a.beq('s0d_downWrap');
  emitDec(SCRATCH.fxIndex);
  a.bra('s0d_changed');
  a.label('s0d_downWrap');
  a.ldaImm(FIELD_SCREEN_EFFECTS.length - 1);
  a.staLong(SCRATCH.fxIndex);
  a.label('s0d_changed');
  a.jsr('loadFxValue');
  a.bra('s0d_loop');

  a.label('s0d_confirm');
  a.ldaImm(1);
  a.staLong(SCRATCH.fieldCmdConfirmed);
  a.ldaImm(0);
  a.staLong(0x1614);
  a.staLong(0x1615);
  a.bra('s0d_finish');
  a.label('s0d_cancel');
  a.ldaImm(0);
  a.staLong(SCRATCH.fieldCmdConfirmed);
  a.ldaImm(0);
  a.staLong(0x1614);
  a.ldaImm(0xff);
  a.staLong(0x1615);
  a.label('s0d_finish');
  a.jsr('restoreTextState');
  a.jmp('exitHandlerClearTriggers');

  // ---------------------------------------------------------------------------
  // SYS 0E: world-map setup and World Unlocks editor (bank-$28 $28:AC00).
  // ---------------------------------------------------------------------------
  a.label('sys0e');
  a.jml(LAYOUT.worldCpu);

  // -------------------------------------------------------------------------
  // SYS 0F: city-overlay low-byte editor (starts at 0C60)
  // -------------------------------------------------------------------------
  a.label('sys0f');
  a.jsr('saveTextState');
  a.ldaImm(0x60);
  a.staLong(SCRATCH.workLo);
  a.ldaImm(0x0c);
  a.staLong(SCRATCH.workHi);
  a.ldaImm(3);
  a.staLong(SCRATCH.nib);
  a.ldaImm(0);
  a.staLong(SCRATCH.fieldCmdConfirmed);
  a.jsr('initPrevJoy');

  a.label('s0f_loop');
  a.jsr('drawCityOverlay');
  a.jsr('waitInput');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80);
  farBne('s0f_confirm');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80);
  farBne('s0f_cancel');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x02);
  farBne('s0f_left');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x01);
  farBne('s0f_right');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08);
  farBne('s0f_up');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04);
  farBne('s0f_down');
  a.jmp('s0f_loop');

  a.label('s0f_left');
  a.ldaImm(2);
  a.staLong(SCRATCH.nib);
  a.jmp('s0f_loop');
  a.label('s0f_right');
  a.ldaImm(3);
  a.staLong(SCRATCH.nib);
  a.jmp('s0f_loop');
  a.label('s0f_up');
  a.jsr('getNibble');
  a.emit(0x18);
  a.adcImm(1);
  a.andImm(0x0f);
  a.jsr('setNibble');
  a.jmp('s0f_loop');
  a.label('s0f_down');
  a.jsr('getNibble');
  a.emit(0x38);
  a.sbcImm(1);
  a.andImm(0x0f);
  a.jsr('setNibble');
  a.jmp('s0f_loop');

  a.label('s0f_confirm');
  a.ldaImm(1);
  a.staLong(SCRATCH.fieldCmdConfirmed);
  a.ldaImm(0);
  a.staLong(0x1614);
  a.staLong(0x1615);
  a.jmp('s0f_finish');
  a.label('s0f_cancel');
  a.ldaImm(0);
  a.staLong(SCRATCH.fieldCmdConfirmed);
  a.ldaImm(0);
  a.staLong(0x1614);
  a.ldaImm(0xff);
  a.staLong(0x1615);
  a.label('s0f_finish');
  a.jsr('restoreTextState');
  a.jmp('exitHandlerClearTriggers');

  // -------------------------------------------------------------------------
  // SYS 0x20: reward-flag overview ($10FD-$111C, 256 bits in 8 pages of 4
  // bytes). Each row shows the byte address and its 8 bits (bit 0 left).
  // Up/Down selects a byte row, Left/Right a bit, L/R the page; A toggles
  // the selected bit and B returns to Field Cmds.
  // -------------------------------------------------------------------------
  a.label('drawFlagOverlay');
  const reward = MENU_LAYOUT.screens.rewardFlags;
  if (reward.layout.rowStep !== 2 || reward.layout.bitColStep !== 2) {
    throw new Error('Reward-flag layout rowStep/bitColStep must be 2');
  }
  a.jsr('beginOverlayDraw');
  emitPackedLabel(reward.labels.title);
  emitPackedLabel(reward.labels.subtitle);
  emitPackedLabel(reward.labels.page);
  a.ldaLong(SCRATCH.flagPage);
  a.emit(0x1a); // INC A -> page 1..8
  a.jsr('putDigit');
  emitPacked('PageOf');
  emitPacked('BitOrder');

  a.ldaImm(0);
  a.staLong(SCRATCH.tmp2); // row 0..3
  a.label('dflag_rowLoop');
  // cursor row = rowStart + row*rowStep, col rowCol
  a.ldaLong(SCRATCH.tmp2);
  a.emit(0x0a); // ASL -> row*2
  a.emit(0x18); // CLC
  a.adcImm(reward.layout.rowStart);
  a.staLong(0x1608);
  a.ldaImm(reward.layout.rowCol);
  a.staLong(0x1607);
  // byte index = flagPage*4 + row
  a.ldaLong(SCRATCH.flagPage);
  a.emit(0x0a, 0x0a); // ASL x2 -> *4
  a.emit(0x18); // CLC
  a.adcLong(SCRATCH.tmp2);
  a.staLong(SCRATCH.workLo);
  a.ldaImm(0x00);
  a.staLong(SCRATCH.workHi);
  // row address = $10FD + byte index
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaImm16(0x10fd);
  a.emit(0x18); // CLC
  a.adcLong(SCRATCH.workLo);
  a.staLong(SCRATCH.tmp0); // tmp0 = low, tmp1 = high
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLong(SCRATCH.tmp1);
  a.jsr('printHexByte');
  a.ldaLong(SCRATCH.tmp0);
  a.jsr('printHexByte');
  emitChars(' ');
  // load byte at $7E:10FD + index
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.workLo);
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(0x7e10fd);
  a.staLong(SCRATCH.tmp0);
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp3); // bit 0..7
  a.label('dflag_bitLoop');
  a.ldaLong(SCRATCH.tmp0);
  a.andImm(0x01);
  a.jsr('putDigit');
  emitChars(' ');
  a.ldaLong(SCRATCH.tmp0);
  a.emit(0x4a); // LSR A -> next bit
  a.staLong(SCRATCH.tmp0);
  emitInc(SCRATCH.tmp3);
  a.ldaLong(SCRATCH.tmp3);
  a.cmpImm(8);
  a.bcc('dflag_bitLoop');
  emitInc(SCRATCH.tmp2);
  a.ldaLong(SCRATCH.tmp2);
  a.cmpImm(reward.layout.rowCount);
  farBcc('dflag_rowLoop');

  // selected readout: LOW xx BIT n SET/NEW
  a.jsr('loadSelectedFlag');
  emitPackedLabel(reward.labels.low);
  a.ldaLong(SCRATCH.workLo);
  a.jsr('printHexByte');
  emitPacked('Bit');
  a.ldaLong(SCRATCH.flagBit);
  a.jsr('putDigit');
  emitChars(' ');
  a.jsr('rewardFlagSet');
  farBne('dflag_stateSet');
  emitPacked('New');
  a.jmp('dflag_stateDone');
  a.label('dflag_stateSet');
  emitPacked('Set');
  a.label('dflag_stateDone');

  // redraw the selected bit in red (attribute $24), restoring $1296
  a.ldaLong(SCRATCH.flagBit);
  a.emit(0x0a); // ASL -> bit*bitColStep
  a.emit(0x18); // CLC
  a.adcImm(reward.layout.bitColStart); // col = bitColStart + bitColStep*bit
  a.staLong(0x1607);
  a.ldaLong(SCRATCH.flagRow);
  a.emit(0x0a); // ASL -> row*rowStep
  a.emit(0x18); // CLC
  a.adcImm(reward.layout.rowStart); // row = rowStart + rowStep*row
  a.staLong(0x1608);
  a.ldaLong(0x1296);
  a.staLong(SCRATCH.textAttr);
  a.ldaImm(0x24);
  a.staLong(0x1296);
  a.jsr('rewardFlagSet'); // workLo still holds the selected low byte
  a.jsr('putDigit');
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);

  // selected reward value: ITEM ddd  GOLD dddd / JEWELS ddd
  emitPackedLabel(reward.labels.item);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.workLo);
  a.andImm16(0x00ff);
  a.emit(0xaa); // TAX = selected low byte
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(0x1dfac0); // reward byte table
  a.staLong(SCRATCH.tmp5);
  a.staLong(SCRATCH.tmp0); // reward byte for the gold *20 math
  a.ldaImm(0x00);
  a.staLong(SCRATCH.tmp1); // zero high byte -> tmp0/tmp1 = reward byte
  a.ldaLong(SCRATCH.tmp5);
  a.jsr('printByte3');
  a.ldaLong(SCRATCH.tmp5);
  a.bitImm(0x80);
  farBne('dflag_reward_jewel');
  emitPackedLabel(reward.labels.gold);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp0);
  a.emit(0x0a, 0x0a); // *4
  a.staLong(SCRATCH.tmp2);
  a.emit(0x0a, 0x0a); // *16
  a.emit(0x18); // CLC
  a.adcLong(SCRATCH.tmp2); // *20
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe2, 0x20); // SEP #$20
  a.jsr('printDec16');
  a.bra('dflag_reward_done');
  a.label('dflag_reward_jewel');
  emitPackedLabel(reward.labels.jewels);
  a.ldaLong(SCRATCH.tmp5);
  a.andImm(0x7f);
  a.jsr('printByte3');
  a.label('dflag_reward_done');

  emitPackedLabel(reward.labels.navRow);
  emitPackedLabel(reward.labels.navButtons);
  a.jsr('endOverlayDraw');
  a.emit(0x60);

  a.label('sys20');
  a.jsr('saveTextState');
  a.ldaImm(0);
  a.staLong(SCRATCH.flagPage);
  a.staLong(SCRATCH.flagRow);
  a.staLong(SCRATCH.flagBit);
  a.staLong(SCRATCH.fieldCmdConfirmed);
  a.jsr('initPrevJoy');
  a.jsr('flagOverviewLoop');
  a.ldaImm(0);
  a.staLong(SCRATCH.fieldCmdConfirmed);
  a.staLong(0x1614);
  a.ldaImm(0xff);
  a.staLong(0x1615);
  a.jsr('restoreTextState');
  a.jmp('exitHandlerClearTriggers');

  a.label('flagOverviewLoop');
  a.label('s20_loop');
  a.jsr('drawFlagOverlay');
  a.jsr('waitInput');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80);
  farBne('s20_toggle');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80);
  farBne('s20_cancel');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x20);
  farBne('s20_prevPage');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x10);
  farBne('s20_nextPage');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x02);
  farBne('s20_left');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x01);
  farBne('s20_right');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08);
  farBne('s20_up');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04);
  farBne('s20_down');
  a.jmp('s20_loop');

  a.label('s20_toggle');
  a.jsr('loadSelectedFlag');
  a.jsr('rewardFlagToggle');
  a.jmp('s20_loop');

  a.label('s20_prevPage');
  a.ldaLong(SCRATCH.flagPage);
  a.emit(0x3a); // DEC A
  a.bpl('s20_prevStore');
  a.ldaImm(7);
  a.label('s20_prevStore');
  a.staLong(SCRATCH.flagPage);
  a.jmp('s20_loop');

  a.label('s20_nextPage');
  a.ldaLong(SCRATCH.flagPage);
  a.emit(0x1a); // INC A
  a.cmpImm(8);
  a.bcc('s20_nextStore');
  a.ldaImm(0);
  a.label('s20_nextStore');
  a.staLong(SCRATCH.flagPage);
  a.jmp('s20_loop');

  a.label('s20_up');
  a.ldaLong(SCRATCH.flagRow);
  a.emit(0x3a); // DEC A -> wrap 0..3
  a.andImm(0x03);
  a.staLong(SCRATCH.flagRow);
  a.jmp('s20_loop');

  a.label('s20_down');
  a.ldaLong(SCRATCH.flagRow);
  a.emit(0x1a); // INC A -> wrap 0..3
  a.andImm(0x03);
  a.staLong(SCRATCH.flagRow);
  a.jmp('s20_loop');

  a.label('s20_left');
  a.ldaLong(SCRATCH.flagBit);
  a.emit(0x3a); // DEC A -> wrap 0..7
  a.andImm(0x07);
  a.staLong(SCRATCH.flagBit);
  a.jmp('s20_loop');

  a.label('s20_right');
  a.ldaLong(SCRATCH.flagBit);
  a.emit(0x1a); // INC A -> wrap 0..7
  a.andImm(0x07);
  a.staLong(SCRATCH.flagBit);
  a.jmp('s20_loop');

  a.label('s20_cancel');
  a.emit(0x60); // RTS to SYS20 cleanup or SYS0C reward-page shortcut

  // -------------------------------------------------------------------------
  // SYS 0B: no-op between the page's selection and OnChoice.
  // OnChoice itself treats $1614 as the 0-based row (it skips $1614+1 pairs,
  // with pair 0 as the cancel target) and checks $1615 for cancel, so the
  // menu/handler values must be passed through untouched. The SYS id stays
  // implemented so every stream can keep its `40 0B` marker.
  // -------------------------------------------------------------------------
  a.label('sys0b');
  a.jmp('exitHandler');

  // Audio-track metadata helpers. Entries live at $28:E200, five bytes each
  // (albumTrack byte 0=none, LE16 line1 pointer, LE16 line2 pointer), with
  // $FF-terminated glyph strings in the same bank. X is a low-16 pointer.
  a.label('audioTrackEntryX');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.workLo);
  a.andImm16(0x00ff);
  a.staLong(SCRATCH.tmp4);
  a.emit(0x0a, 0x0a); // ASL x2 -> *4
  a.emit(0x18); // CLC
  a.adcLong(SCRATCH.tmp4); // *5
  a.emit(0xaa); // TAX = entry offset
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0x60);

  // printAudioTrackString: X = bank-$28 pointer to a $FF-terminated string.
  a.label('printAudioTrackString');
  a.label('parts_loop');
  a.ldaLongX(LAYOUT.audioTracksCpu & 0xff0000); // base $28:0000 + X
  a.cmpImm(0xff);
  a.beq('parts_done');
  a.jsr('putChar');
  a.emit(0xe8); // INX
  a.bra('parts_loop');
  a.label('parts_done');
  a.emit(0x60);

  // printAudioTrackEntryLine: X = entry offset + pointer offset. Read the
  // 16-bit pointer and print it, or nothing when the pointer is zero.
  a.label('printAudioTrackEntryLine');
  a.ldaLongX(LAYOUT.audioTracksCpu);
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe8);
  a.ldaLongX(LAYOUT.audioTracksCpu);
  a.staLong(SCRATCH.tmp1);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp0);
  a.emit(0xaa); // TAX = pointer low16
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0xe0, 0x00, 0x00); // CPX #$0000
  farBeq('patl_done');
  a.jsr('printAudioTrackString');
  a.label('patl_done');
  a.emit(0x60);

  // printAudioTrackInfo: workLo (0..44) -> ALBUM row, title line rows 16/18.
  a.label('printAudioTrackInfo');
  emitLabel(fc.labels.audioAlbum);
  a.jsr('audioTrackEntryX');
  a.ldaLongX(LAYOUT.audioTracksCpu + AUDIO_TRACKS_LAYOUT.albumOffset);
  a.cmpImm(AUDIO_TRACKS_LAYOUT.noneAlbum);
  farBeq('pati_none');
  a.jsr('printByte2');
  a.bra('pati_title1');
  a.label('pati_none');
  emitChars(fc.strings.audioNoTrack);
  a.label('pati_title1');
  emitSetCursor(fc.layout.audioTitle1Row, fc.layout.audioTitle1Col);
  a.jsr('audioTrackEntryX');
  a.emit(0xe8); // + line1 pointer offset
  a.jsr('printAudioTrackEntryLine');
  emitSetCursor(fc.layout.audioTitle2Row, fc.layout.audioTitle2Col);
  a.jsr('audioTrackEntryX');
  a.emit(0xe8, 0xe8, 0xe8); // + line2 pointer offset
  a.jsr('printAudioTrackEntryLine');
  a.emit(0x60);

  // Packed glyph strings for SYS 0x20 (unreachable after sys0b's JMP).
  for (const [name, text] of Object.entries(flagText)) {
    a.label(`flagText${name}`);
    for (const ch of text) a.emit(glyph(ch));
    a.emit(0xff);
  }

  return a;
}

export function buildHandler() {
  return buildHandlerProgram().resolve();
}

// SYS 0x53: Edit Money digit selector. The 7-decimal-digit editor runs from
// the free $27:8200 gap so the main handler keeps its remaining bytes; it
// calls the shared overlay/input/text helpers in the $27:CA00 handler.
export function buildMoneyEditor(handlerProgram) {
  const a = new Asm(LAYOUT.moneyEditorCpu);
  let skipId = 0;
  const farBne = (label) => {
    const skip = `money_skip_${skipId++}`;
    a.beq(skip);
    a.jmp(label);
    a.label(skip);
  };
  const farBeq = (label) => {
    const skip = `money_skip_${skipId++}`;
    a.bne(skip);
    a.jmp(label);
    a.label(skip);
  };
  const helperCpu = (name) => {
    const pos = handlerProgram.labels.get(name);
    if (pos === undefined) throw new Error(`Money editor needs handler label ${name}`);
    return handlerProgram.baseCpu + pos;
  };
  const jsrHelper = (name) => {
    const cpu = helperCpu(name);
    a.emit(0x20, cpu & 0xff, (cpu >> 8) & 0xff);
  };
  const emitSetCursor = (row, col) => {
    a.ldaImm(col);
    a.staLong(0x1607);
    a.ldaImm(row);
    a.staLong(0x1608);
  };
  const emitChars = (str) => {
    for (const ch of str) {
      a.ldaImm(glyph(ch));
      jsrHelper('putChar');
    }
  };
  const emitStringAt = (row, col, str) => {
    emitSetCursor(row, col);
    emitChars(str);
  };
  const emitLabel = (cell) => emitStringAt(cell.row, cell.col, cell.text);
  const emitInc = (addr) => {
    a.ldaLong(addr);
    a.emit(0x1a); // INC A
    a.staLong(addr);
  };
  const decompose = (prefix, divisors, digits, remainderAddr) => {
    divisors.forEach((div, index) => {
      a.ldaImm(0);
      a.staLong(digits[index]);
      a.label(`${prefix}_${div}_loop`);
      a.emit(0xc2, 0x20); // REP #$20
      a.ldaLong(SCRATCH.tmp0);
      a.cmpImm16(div);
      a.bcc(`${prefix}_${div}_done16`);
      a.emit(0x38); // SEC
      a.sbcImm16(div);
      a.staLong(SCRATCH.tmp0);
      a.emit(0xe2, 0x20); // SEP #$20
      emitInc(digits[index]);
      a.bra(`${prefix}_${div}_loop`);
      a.label(`${prefix}_${div}_done16`);
      a.emit(0xe2, 0x20); // SEP #$20
    });
    a.ldaLong(SCRATCH.tmp0);
    a.staLong(remainderAddr);
  };

  // $27:8200 entry: the SYS 0x53 JML lands here; skip the draw subroutine.
  a.jmp('sys53');
  a.label('drawMoneyOverlay');
  const moneyLayout = MENU_LAYOUT.screens.money;
  jsrHelper('beginOverlayDraw');
  emitLabel(moneyLayout.labels.title);
  emitLabel(moneyLayout.labels.subtitle);
  emitLabel(moneyLayout.labels.gold);
  emitLabel(moneyLayout.labels.jewels);
  a.ldaLong(0x1296);
  a.staLong(SCRATCH.textAttr);
  const moneyAddresses = [
    SCRATCH.moneyD0, SCRATCH.moneyD1, SCRATCH.moneyD2, SCRATCH.moneyD3,
    SCRATCH.moneyD4, SCRATCH.moneyD5, SCRATCH.moneyD6
  ];
  const digitCells = [
    ...moneyLayout.layout.goldDigits.cols.map((col) => ({ row: moneyLayout.layout.goldDigits.row, col })),
    ...moneyLayout.layout.jewelDigits.cols.map((col) => ({ row: moneyLayout.layout.jewelDigits.row, col }))
  ].map((cell, index) => ({ ...cell, addr: moneyAddresses[index] }));
  digitCells.forEach((cell, index) => {
    emitSetCursor(cell.row, cell.col);
    a.ldaLong(SCRATCH.moneyDigit);
    a.cmpImm(index);
    a.bne(`dm_plain_${index}`);
    a.ldaImm(0x24);
    a.staLong(0x1296);
    a.label(`dm_plain_${index}`);
    a.ldaLong(cell.addr);
    jsrHelper('putDigit');
    a.ldaLong(SCRATCH.textAttr);
    a.staLong(0x1296);
  });
  emitLabel(moneyLayout.labels.controlsDigit);
  emitLabel(moneyLayout.labels.controlsValue);
  emitLabel(moneyLayout.labels.controlsSaveBack);
  jsrHelper('endOverlayDraw');
  a.emit(0x60); // RTS

  // moneyAppendDigit: A = digit 0..9; tmp0/tmp1 = tmp0/tmp1 * 10 + digit.
  a.label('moneyAppendDigit');
  a.staLong(SCRATCH.origLo);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp0);
  a.staLong(SCRATCH.tmp2); // save old value pair
  a.emit(0x0a, 0x0a, 0x0a); // ASL x3 -> *8
  a.staLong(SCRATCH.tmp0);
  a.ldaLong(SCRATCH.tmp2);
  a.emit(0x0a); // ASL -> *2
  a.emit(0x18); // CLC
  a.adcLong(SCRATCH.tmp0); // *8 + *2 -> *10
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLong(SCRATCH.origLo);
  a.staLong(SCRATCH.tmp2);
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp3);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp0);
  a.emit(0x18); // CLC
  a.adcLong(SCRATCH.tmp2);
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0x60); // RTS

  a.label('sys53');
  jsrHelper('saveTextState');
  a.ldaLong(0x1006); // gold low byte
  a.staLong(SCRATCH.tmp0);
  a.ldaLong(0x1007); // gold high byte
  a.staLong(SCRATCH.tmp1);
  decompose('mg', [1000, 100, 10], [SCRATCH.moneyD0, SCRATCH.moneyD1, SCRATCH.moneyD2], SCRATCH.moneyD3);
  a.ldaLong(0x1008); // jewel counter
  a.staLong(SCRATCH.tmp0);
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp1);
  decompose('mj', [100, 10], [SCRATCH.moneyD4, SCRATCH.moneyD5], SCRATCH.moneyD6);
  a.ldaImm(3); // start on the gold 1s digit
  a.staLong(SCRATCH.moneyDigit);
  jsrHelper('initPrevJoy');

  a.label('s53_loop');
  a.jsr('drawMoneyOverlay');
  jsrHelper('waitInput');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80);
  farBne('s53_confirm');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80);
  farBne('s53_cancel');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x02);
  farBne('s53_left');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x01);
  farBne('s53_right');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08);
  farBne('s53_up');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04);
  farBne('s53_down');
  a.jmp('s53_loop');

  a.label('s53_left');
  a.ldaLong(SCRATCH.moneyDigit);
  a.bne('s53_left_dec');
  a.ldaImm(6);
  a.bra('s53_left_store');
  a.label('s53_left_dec');
  a.emit(0x3a); // DEC A
  a.label('s53_left_store');
  a.staLong(SCRATCH.moneyDigit);
  a.jmp('s53_loop');
  a.label('s53_right');
  a.ldaLong(SCRATCH.moneyDigit);
  a.emit(0x1a); // INC A
  a.cmpImm(7);
  a.bcc('s53_right_store');
  a.ldaImm(0);
  a.label('s53_right_store');
  a.staLong(SCRATCH.moneyDigit);
  a.jmp('s53_loop');

  a.label('s53_up');
  a.ldaLong(SCRATCH.moneyDigit);
  for (let i = 0; i < 7; i += 1) {
    a.cmpImm(i);
    farBeq(`s53_up_${i}`);
  }
  a.jmp('s53_loop');
  a.label('s53_down');
  a.ldaLong(SCRATCH.moneyDigit);
  for (let i = 0; i < 7; i += 1) {
    a.cmpImm(i);
    farBeq(`s53_down_${i}`);
  }
  a.jmp('s53_loop');

  const simpleDigit = (id, addr) => {
    a.label(`s53_up_${id}`);
    a.ldaLong(addr);
    a.cmpImm(9);
    a.bne(`s53_up_${id}_inc`);
    a.ldaImm(0);
    a.bra(`s53_up_${id}_store`);
    a.label(`s53_up_${id}_inc`);
    a.emit(0x1a);
    a.label(`s53_up_${id}_store`);
    a.staLong(addr);
    a.jmp('s53_loop');
    a.label(`s53_down_${id}`);
    a.ldaLong(addr);
    a.bne(`s53_down_${id}_dec`);
    a.ldaImm(9);
    a.bra(`s53_down_${id}_store`);
    a.label(`s53_down_${id}_dec`);
    a.emit(0x3a);
    a.label(`s53_down_${id}_store`);
    a.staLong(addr);
    a.jmp('s53_loop');
  };
  simpleDigit(0, SCRATCH.moneyD0);
  simpleDigit(1, SCRATCH.moneyD1);
  simpleDigit(2, SCRATCH.moneyD2);
  simpleDigit(3, SCRATCH.moneyD3);

  // Jewel hundreds (0..2). Entering 2 clamps lower digits to 55 (max 255).
  a.label('s53_up_4');
  a.ldaLong(SCRATCH.moneyD4);
  a.cmpImm(2);
  a.bne('s53_up_4_inc');
  a.ldaImm(0);
  a.staLong(SCRATCH.moneyD4);
  a.jmp('s53_loop');
  a.label('s53_up_4_inc');
  a.emit(0x1a);
  a.staLong(SCRATCH.moneyD4);
  a.cmpImm(2);
  a.beq('s53_j4_fix');
  a.jmp('s53_loop');
  a.label('s53_down_4');
  a.ldaLong(SCRATCH.moneyD4);
  a.bne('s53_down_4_dec');
  a.ldaImm(2);
  a.staLong(SCRATCH.moneyD4);
  a.jmp('s53_j4_fix');
  a.label('s53_down_4_dec');
  a.emit(0x3a);
  a.staLong(SCRATCH.moneyD4);
  a.jmp('s53_loop');
  a.label('s53_j4_fix');
  a.ldaLong(SCRATCH.moneyD5);
  a.cmpImm(5);
  a.bcc('s53_j4_done');
  a.bne('s53_j4_clamp');
  a.ldaLong(SCRATCH.moneyD6);
  a.cmpImm(5);
  a.bcc('s53_j4_done');
  a.label('s53_j4_clamp');
  a.ldaImm(5);
  a.staLong(SCRATCH.moneyD5);
  a.staLong(SCRATCH.moneyD6);
  a.label('s53_j4_done');
  a.jmp('s53_loop');

  const maxForTens = (prefix) => {
    a.ldaImm(9);
    a.staLong(SCRATCH.tmp2);
    a.ldaLong(SCRATCH.moneyD4);
    a.cmpImm(2);
    a.bne(`${prefix}_maxDone`);
    a.ldaImm(5);
    a.staLong(SCRATCH.tmp2);
    a.label(`${prefix}_maxDone`);
  };
  const maxForOnes = (prefix) => {
    a.ldaImm(9);
    a.staLong(SCRATCH.tmp2);
    a.ldaLong(SCRATCH.moneyD4);
    a.cmpImm(2);
    a.bne(`${prefix}_maxDone`);
    a.ldaLong(SCRATCH.moneyD5);
    a.cmpImm(5);
    a.bne(`${prefix}_maxDone`);
    a.ldaImm(5);
    a.staLong(SCRATCH.tmp2);
    a.label(`${prefix}_maxDone`);
  };

  // Jewel tens: 0..5 when hundreds is 2, else 0..9. Entering 5 clamps ones.
  a.label('s53_up_5');
  maxForTens('s53_up5');
  a.ldaLong(SCRATCH.moneyD5);
  a.cmpLong(SCRATCH.tmp2);
  a.bne('s53_up_5_inc');
  a.ldaImm(0);
  a.bra('s53_up_5_store');
  a.label('s53_up_5_inc');
  a.emit(0x1a);
  a.label('s53_up_5_store');
  a.staLong(SCRATCH.moneyD5);
  a.ldaLong(SCRATCH.moneyD4);
  a.cmpImm(2);
  a.bne('s53_up_5_done');
  a.ldaLong(SCRATCH.moneyD5);
  a.cmpImm(5);
  a.bne('s53_up_5_done');
  a.ldaLong(SCRATCH.moneyD6);
  a.cmpImm(5);
  a.bcc('s53_up_5_done');
  a.ldaImm(5);
  a.staLong(SCRATCH.moneyD6);
  a.label('s53_up_5_done');
  a.jmp('s53_loop');
  a.label('s53_down_5');
  maxForTens('s53_down5');
  a.ldaLong(SCRATCH.moneyD5);
  a.bne('s53_down_5_dec');
  a.ldaLong(SCRATCH.tmp2);
  a.bra('s53_down_5_store');
  a.label('s53_down_5_dec');
  a.emit(0x3a);
  a.label('s53_down_5_store');
  a.staLong(SCRATCH.moneyD5);
  a.jmp('s53_loop');

  // Jewel ones: 0..5 at 255-ish, else 0..9.
  a.label('s53_up_6');
  maxForOnes('s53_up6');
  a.ldaLong(SCRATCH.moneyD6);
  a.cmpLong(SCRATCH.tmp2);
  a.bne('s53_up_6_inc');
  a.ldaImm(0);
  a.bra('s53_up_6_store');
  a.label('s53_up_6_inc');
  a.emit(0x1a);
  a.label('s53_up_6_store');
  a.staLong(SCRATCH.moneyD6);
  a.jmp('s53_loop');
  a.label('s53_down_6');
  maxForOnes('s53_down6');
  a.ldaLong(SCRATCH.moneyD6);
  a.bne('s53_down_6_dec');
  a.ldaLong(SCRATCH.tmp2);
  a.bra('s53_down_6_store');
  a.label('s53_down_6_dec');
  a.emit(0x3a);
  a.label('s53_down_6_store');
  a.staLong(SCRATCH.moneyD6);
  a.jmp('s53_loop');

  a.label('s53_confirm');
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp0);
  a.staLong(SCRATCH.tmp1);
  for (const addr of [SCRATCH.moneyD0, SCRATCH.moneyD1, SCRATCH.moneyD2, SCRATCH.moneyD3]) {
    a.ldaLong(addr);
    a.jsr('moneyAppendDigit');
  }
  a.ldaLong(SCRATCH.tmp0);
  a.staLong(0x1006);
  a.ldaLong(SCRATCH.tmp1);
  a.staLong(0x1007);
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp0);
  a.staLong(SCRATCH.tmp1);
  for (const addr of [SCRATCH.moneyD4, SCRATCH.moneyD5, SCRATCH.moneyD6]) {
    a.ldaLong(addr);
    a.jsr('moneyAppendDigit');
  }
  a.ldaLong(SCRATCH.tmp0);
  a.staLong(0x1008);
  a.ldaImm(0);
  a.staLong(0x1614);
  a.staLong(0x1615);
  a.jmp('s53_finish');
  a.label('s53_cancel');
  a.ldaImm(0);
  a.staLong(0x1614);
  a.ldaImm(0xff);
  a.staLong(0x1615);
  a.label('s53_finish');
  jsrHelper('restoreTextState');
  a.jml(helperCpu('exitHandlerClearTriggers'));

  return a.resolve();
}

// SYS 0x5A: 0C40-0C5F magic-shop stock preview for schools 0-9. Runs in the
// $27:9400 gap between the trigger stub and the Gaia preview block so the main
// handler stays inside its $27:CA00-$27:F3FF window. workLo holds the low byte
// (school nibble 0-9 plus bit 4 basic/advanced), workHi stays $0C; Up/Down
// wraps the ten real schools (skipping the 0C4A-0C4F/0C5A-0C5F filler
// nibbles), Left/Right toggles basic/advanced, and A/B confirm/cancel.
export function buildMagicShopPreview(handlerProgram) {
  const a = new Asm(LAYOUT.magicPreviewCpu);
  let skipId = 0;
  const helperCpu = (name) => {
    const pos = handlerProgram.labels.get(name);
    if (pos === undefined) throw new Error(`Magic preview needs handler label ${name}`);
    return handlerProgram.baseCpu + pos;
  };
  const jsrHelper = (name) => {
    const cpu = helperCpu(name);
    a.emit(0x20, cpu & 0xff, (cpu >> 8) & 0xff);
  };
  const farBne = (label) => {
    const skip = `magic_skip_${skipId++}`;
    a.beq(skip);
    a.jmp(label);
    a.label(skip);
  };
  const farBeq = (label) => {
    const skip = `magic_skip_${skipId++}`;
    a.bne(skip);
    a.jmp(label);
    a.label(skip);
  };
  const farBcc = (label) => {
    const skip = `magic_skip_${skipId++}`;
    a.bcs(skip);
    a.jmp(label);
    a.label(skip);
  };
  const emitSetCursor = (row, col) => {
    a.ldaImm(col);
    a.staLong(0x1607);
    a.ldaImm(row);
    a.staLong(0x1608);
  };
  const emitChars = (str) => {
    for (const ch of str) {
      a.ldaImm(glyph(ch));
      jsrHelper('putChar');
    }
  };
  const emitStringAt = (row, col, str) => {
    emitSetCursor(row, col);
    emitChars(str);
  };
  const emitLabel = (cell) => emitStringAt(cell.row, cell.col, cell.text);
  const preview = (offset) => LAYOUT.fieldPreviewCpu + offset;

  // Entry: the SYS 0x5A dispatch JML lands at $27:9400.
  a.jmp('sys5a');

  // magicPrintName: magicIndex (0..79) -> name pointer -> packed glyph string.
  a.label('magicPrintName');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.magicIndex);
  a.andImm16(0x00ff);
  a.emit(0x0a); // ASL -> table word offset
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(preview(FIELD_PREVIEW_LAYOUT.magicNameOffsetsOffset));
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe8); // INX
  a.ldaLongX(preview(FIELD_PREVIEW_LAYOUT.magicNameOffsetsOffset));
  a.staLong(SCRATCH.tmp1);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp0);
  a.emit(0xaa); // TAX = bank-$27 string pointer
  a.emit(0xe2, 0x20); // SEP #$20
  jsrHelper('printPackedString');
  a.emit(0x60);

  // magicPrintSchoolName: magicIndex (0..9) -> school name pointer.
  a.label('magicPrintSchoolName');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.magicIndex);
  a.andImm16(0x00ff);
  a.emit(0x0a); // ASL -> table word offset
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(preview(FIELD_PREVIEW_LAYOUT.magicSchoolOffsetsOffset));
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe8); // INX
  a.ldaLongX(preview(FIELD_PREVIEW_LAYOUT.magicSchoolOffsetsOffset));
  a.staLong(SCRATCH.tmp1);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp0);
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  jsrHelper('printPackedString');
  a.emit(0x60);

  // magicPrintPrice: magicIndex -> 16-bit price word -> printDec16 (4 digits).
  a.label('magicPrintPrice');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.magicIndex);
  a.andImm16(0x00ff);
  a.emit(0x0a); // ASL
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(preview(FIELD_PREVIEW_LAYOUT.magicPricesOffset));
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe8); // INX
  a.ldaLongX(preview(FIELD_PREVIEW_LAYOUT.magicPricesOffset));
  a.staLong(SCRATCH.tmp1);
  jsrHelper('printDec16');
  a.emit(0x60);

  // magicPrintLevel: magicIndex -> level byte (1..10) as one or two digits.
  a.label('magicPrintLevel');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.magicIndex);
  a.andImm16(0x00ff);
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(preview(FIELD_PREVIEW_LAYOUT.magicLevelsOffset));
  a.cmpImm(10);
  a.bcc('m10_levelSingle');
  a.ldaImm(1);
  jsrHelper('putDigit');
  a.ldaImm(0);
  jsrHelper('putDigit');
  a.emit(0x60);
  a.label('m10_levelSingle');
  jsrHelper('putDigit');
  a.emit(0x60);

  a.label('drawMagicShops');
  const shop = MENU_LAYOUT.screens.magicShops;
  jsrHelper('beginOverlayDraw');
  // Header: MAGIC 0C40 BASIC FIRE (fits in 27 columns starting at headerCol).
  emitSetCursor(shop.layout.headerRow, shop.layout.headerCol);
  emitChars(shop.strings.headerPrefix);
  a.ldaLong(SCRATCH.workHi);
  jsrHelper('printHexByte');
  a.ldaLong(SCRATCH.workLo);
  jsrHelper('printHexByte');
  emitChars(shop.strings.headerSeparator);
  a.ldaLong(SCRATCH.workLo);
  a.bitImm(0x10);
  farBne('m10_headerAdvanced');
  emitChars(shop.strings.basic);
  a.jmp('m10_headerSchool');
  a.label('m10_headerAdvanced');
  emitChars(shop.strings.advanced);
  a.label('m10_headerSchool');
  a.ldaLong(SCRATCH.workLo);
  a.andImm(0x0f);
  a.staLong(SCRATCH.magicIndex);
  a.jsr('magicPrintSchoolName');

  // The selector visits only the ten real schools (nibbles 0-9), so the draw
  // path always has stock rows for slots 1-7 basic or 1-8 advanced.
  a.ldaLong(SCRATCH.workLo);
  a.andImm(0x0f);
  a.emit(0x0a, 0x0a, 0x0a); // ASL x3 -> school * 8
  a.staLong(SCRATCH.magicBase);
  a.ldaImm(0);
  a.staLong(SCRATCH.magicSlot);

  a.label('m10_rowLoop');
  a.ldaLong(SCRATCH.magicBase);
  a.emit(0x18); // CLC
  a.adcLong(SCRATCH.magicSlot);
  a.staLong(SCRATCH.magicIndex);
  // cursor row = rowStart + slot*rowStep, col rowCol
  if (shop.layout.rowStep !== 2) throw new Error('Magic shop layout rowStep must be 2');
  a.ldaLong(SCRATCH.magicSlot);
  a.emit(0x0a); // ASL
  a.emit(0x18); // CLC
  a.adcImm(shop.layout.rowStart);
  a.staLong(0x1608);
  a.ldaImm(shop.layout.rowCol);
  a.staLong(0x1607);
  // "n Name PPPP Ln"
  a.ldaLong(SCRATCH.magicSlot);
  a.emit(0x1a); // INC -> 1..8
  jsrHelper('putDigit');
  emitChars(shop.strings.rowSeparator);
  a.jsr('magicPrintName');
  emitChars(shop.strings.rowSeparator);
  a.jsr('magicPrintPrice');
  emitChars(shop.strings.levelPrefix);
  a.jsr('magicPrintLevel');

  a.ldaLong(SCRATCH.magicSlot);
  a.emit(0x1a); // INC
  a.staLong(SCRATCH.magicSlot);
  // Basic shops sell slots 1-7; advanced shops add slot 8 (the ultimate).
  a.ldaLong(SCRATCH.workLo);
  a.bitImm(0x10);
  farBne('m10_advancedLimit');
  a.ldaLong(SCRATCH.magicSlot);
  a.cmpImm(7);
  farBne('m10_rowLoop');
  a.jmp('m10_footer');
  a.label('m10_advancedLimit');
  a.ldaLong(SCRATCH.magicSlot);
  a.cmpImm(8);
  farBne('m10_rowLoop');

  a.label('m10_footer');
  emitLabel(shop.labels.footer);
  jsrHelper('endOverlayDraw');
  a.emit(0x60);

  a.label('sys5a');
  jsrHelper('saveTextState');
  a.ldaImm(0x40);
  a.staLong(SCRATCH.workLo);
  a.ldaImm(0x0c);
  a.staLong(SCRATCH.workHi);
  a.ldaImm(3);
  a.staLong(SCRATCH.nib); // low nibble of workLo = school
  a.ldaImm(0);
  a.staLong(SCRATCH.fieldCmdConfirmed);
  jsrHelper('initPrevJoy');

  a.label('m10_loop');
  a.jsr('drawMagicShops');
  jsrHelper('waitInput');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80);
  farBne('m10_confirm');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80);
  farBne('m10_cancel');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x02); // Left -> toggle basic/advanced
  farBne('m10_mode');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x01); // Right -> toggle basic/advanced
  farBne('m10_mode');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08); // Up -> next school nibble
  farBne('m10_up');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04); // Down -> previous school nibble
  farBne('m10_down');
  a.jmp('m10_loop');

  a.label('m10_mode');
  a.ldaLong(SCRATCH.workLo);
  a.eorImm(0x10);
  a.staLong(SCRATCH.workLo);
  a.jmp('m10_loop');
  a.label('m10_up');
  jsrHelper('getNibble');
  a.emit(0x18); // CLC
  a.adcImm(1);
  a.cmpImm(10);
  a.bcc('m10_upStore');
  a.ldaImm(0); // wrap 9 -> 0, skipping the filler nibbles A-F
  a.label('m10_upStore');
  jsrHelper('setNibble');
  a.jmp('m10_loop');
  a.label('m10_down');
  jsrHelper('getNibble');
  a.emit(0x38); // SEC
  a.sbcImm(1);
  a.bcs('m10_downStore');
  a.ldaImm(9); // wrap 0 -> 9, skipping the filler nibbles A-F
  a.label('m10_downStore');
  jsrHelper('setNibble');
  a.jmp('m10_loop');

  a.label('m10_confirm');
  a.ldaImm(1);
  a.staLong(SCRATCH.fieldCmdConfirmed);
  a.ldaImm(0);
  a.staLong(0x1614);
  a.staLong(0x1615);
  a.jmp('m10_finish');
  a.label('m10_cancel');
  a.ldaImm(0);
  a.staLong(SCRATCH.fieldCmdConfirmed);
  a.ldaImm(0);
  a.staLong(0x1614);
  a.ldaImm(0xff);
  a.staLong(0x1615);
  a.label('m10_finish');
  jsrHelper('restoreTextState');
  a.jml(helperCpu('exitHandlerClearTriggers'));

  return a.resolve();
}

// SYS 0x09 mode 0x06: Edit Party roster and per-slot editor. Runs from the
// free $27:970F gap between the magic-shop preview and the Gaia preview data.
// The roster lists the six $80-byte party records at $7E:0000-$7E:02FF with
// their stored 8-byte names, character id and current/max HP. A opens a slot
// editor for character id, current/max HP and the eight saved stats; the
// working copy lives in the unused scratch bytes $7F:E833-$7F:E83F and the live
// stat mirror at +$1E..+$25 is refreshed on save.
export function buildPartyEditor(handlerProgram) {
  const a = new Asm(LAYOUT.partyEditorCpu);
  let skipId = 0;
  const helperCpu = (name) => {
    const pos = handlerProgram.labels.get(name);
    if (pos === undefined) throw new Error(`Party editor needs handler label ${name}`);
    return handlerProgram.baseCpu + pos;
  };
  const jsrHelper = (name) => {
    const cpu = helperCpu(name);
    a.emit(0x20, cpu & 0xff, (cpu >> 8) & 0xff);
  };
  const farBne = (label) => {
    const skip = `party_skip_${skipId++}`;
    a.beq(skip);
    a.jmp(label);
    a.label(skip);
  };
  const farBeq = (label) => {
    const skip = `party_skip_${skipId++}`;
    a.bne(skip);
    a.jmp(label);
    a.label(skip);
  };
  const emitSetCursor = (row, col) => {
    a.ldaImm(col);
    a.staLong(0x1607);
    a.ldaImm(row);
    a.staLong(0x1608);
  };
  const emitChars = (str) => {
    for (const ch of str) {
      a.ldaImm(glyph(ch));
      jsrHelper('putChar');
    }
  };
  const emitPackedAt = (row, col, label) => {
    emitSetCursor(row, col);
    a.ldxImmLabel(label);
    jsrHelper('printPackedString');
  };
  const partyLayout = MENU_LAYOUT.screens.party;
  const emitPackedCell = (cell) => emitPackedAt(cell.row, cell.col, cell.key);
  const record = 0x7e0000;
  const OFF_ID = 0x0a;
  const OFF_HP = 0x0e;
  const OFF_MAX = 0x10;
  const OFF_STATS = 0x16;
  const OFF_STATS_LIVE = 0x1e;
  const stats = [
    SCRATCH.partyStat0,
    SCRATCH.partyStat1,
    SCRATCH.partyStat2,
    SCRATCH.partyStat3,
    SCRATCH.partyStat4,
    SCRATCH.partyStat5,
    SCRATCH.partyStat6,
    SCRATCH.partyStat7
  ];
  const emitRecordIndex = (scratchAddr) => {
    a.ldaLong(scratchAddr);
    a.emit(0xc2, 0x20); // REP #$20
    a.andImm16(0x00ff);
    for (let i = 0; i < 7; i += 1) a.emit(0x0a); // ASL x7 -> slot * 0x80
    a.emit(0xaa); // TAX
    a.emit(0xe2, 0x20); // SEP #$20
  };

  // Entry at +0x000: the SYS 0x09 mode 0x06 JML lands here.
  a.jmp('partyStart');

  a.label('partyStart');
  jsrHelper('saveTextState');
  a.ldaLong(0x1296);
  a.staLong(SCRATCH.textAttr);
  a.ldaImm(0);
  a.staLong(SCRATCH.workLo); // selected slot 0..5
  a.staLong(SCRATCH.workHi); // selected field 0..10
  jsrHelper('initPrevJoy');
  a.jmp('partyListLoop');

  // --- roster loop ----------------------------------------------------------
  a.label('partyListLoop');
  a.jsr('drawPartyList');
  jsrHelper('waitInput');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80);
  farBne('partyOpen');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80);
  farBne('partyExit');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08); // Up
  farBne('partyListUp');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04); // Down
  farBne('partyListDown');
  a.jmp('partyListLoop');

  a.label('partyListUp');
  a.ldaLong(SCRATCH.workLo);
  a.bne('pListUpDec');
  a.ldaImm(5);
  a.bra('pListUpStore');
  a.label('pListUpDec');
  a.emit(0x3a); // DEC A
  a.label('pListUpStore');
  a.staLong(SCRATCH.workLo);
  a.jmp('partyListLoop');

  a.label('partyListDown');
  a.ldaLong(SCRATCH.workLo);
  a.emit(0x1a); // INC A
  a.cmpImm(6);
  a.bcc('pListDownStore');
  a.ldaImm(0);
  a.label('pListDownStore');
  a.staLong(SCRATCH.workLo);
  a.jmp('partyListLoop');

  a.label('partyOpen');
  a.jsr('loadPartyWork');
  a.ldaImm(0);
  a.staLong(SCRATCH.workHi);
  a.jmp('partyEditLoop');

  a.label('partyExit');
  a.ldaImm(0);
  a.staLong(0x1614);
  a.ldaImm(0xff);
  a.staLong(0x1615);
  a.jmp('partyFinish');

  a.label('partyFinish');
  jsrHelper('restoreTextState');
  a.jml(helperCpu('exitHandlerClearTriggers'));

  // --- attribute helpers ----------------------------------------------------
  // A = current field index; red ($24) for the active field, else textAttr.
  a.label('partySetAttr');
  a.cmpLong(SCRATCH.workHi);
  a.bne('pFieldAttrPlain');
  a.ldaImm(0x24);
  a.staLong(0x1296);
  a.emit(0x60);
  a.label('pFieldAttrPlain');
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);
  a.emit(0x60);

  // A = current slot index; red ($24) for the roster cursor row, else textAttr.
  a.label('partySetListAttr');
  a.cmpLong(SCRATCH.workLo);
  a.bne('pListAttrPlain');
  a.ldaImm(0x24);
  a.staLong(0x1296);
  a.emit(0x60);
  a.label('pListAttrPlain');
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);
  a.emit(0x60);

  // --- print a stored 8-byte record name at X = record base ------------------
  a.label('printPartyName');
  a.emit(0xda); // PHX
  a.ldyImm(0);
  a.label('ppnLoop');
  a.emit(0xc0, 0x08, 0x00); // CPY #$0008
  a.bcs('ppnDone');
  a.ldaLongX(record);
  a.cmpImm(0x00);
  a.beq('ppnDone');
  a.cmpImm(0xff);
  a.beq('ppnDone');
  jsrHelper('putChar');
  a.emit(0xe8); // INX
  a.emit(0xc8); // INY
  a.bra('ppnLoop');
  a.label('ppnDone');
  a.emit(0xfa); // PLX
  a.emit(0x60); // RTS

  // --- roster draw ----------------------------------------------------------
  a.label('drawPartyList');
  const pl = partyLayout.layout;
  if (pl.listRowStep !== 2) throw new Error('Party list rowStep must be 2');
  jsrHelper('beginOverlayDraw');
  emitPackedCell(partyLayout.labels.title);
  emitPackedCell(partyLayout.labels.roster);
  a.ldaImm(0);
  a.staLong(SCRATCH.slot); // draw index
  a.ldaImm(pl.listRowStart);
  a.staLong(SCRATCH.page); // current row
  a.label('pListRow');
  a.ldaLong(SCRATCH.slot);
  a.jsr('partySetListAttr');
  emitRecordIndex(SCRATCH.slot);
  a.ldaLong(SCRATCH.page);
  a.staLong(0x1608);
  a.ldaImm(pl.slotCol);
  a.staLong(0x1607);
  a.ldaLong(SCRATCH.slot);
  a.emit(0x1a); // INC -> slot number 1..6
  jsrHelper('putDigit');
  a.ldaImm(pl.nameCol);
  a.staLong(0x1607);
  a.jsr('printPartyName');
  a.ldaImm(pl.idLabelCol);
  a.staLong(0x1607);
  emitChars(partyLayout.inline.idLabel);
  a.ldaImm(pl.idValueCol);
  a.staLong(0x1607);
  a.ldaLongX(record + OFF_ID);
  jsrHelper('printByte2');
  a.ldaImm(pl.hpLabelCol);
  a.staLong(0x1607);
  emitChars(partyLayout.inline.hpLabel);
  a.ldaImm(pl.hpValueCol);
  a.staLong(0x1607);
  a.ldaLongX(record + OFF_HP);
  a.staLong(SCRATCH.tmp0);
  a.ldaLongX(record + OFF_HP + 1);
  a.staLong(SCRATCH.tmp1);
  jsrHelper('printDec16');
  a.ldaImm(pl.slashCol);
  a.staLong(0x1607);
  a.ldaImm(glyph('/'));
  jsrHelper('putChar');
  a.ldaImm(pl.maxCol);
  a.staLong(0x1607);
  a.ldaLongX(record + OFF_MAX);
  a.staLong(SCRATCH.tmp0);
  a.ldaLongX(record + OFF_MAX + 1);
  a.staLong(SCRATCH.tmp1);
  jsrHelper('printDec16');
  a.ldaLong(SCRATCH.slot);
  a.emit(0x1a);
  a.staLong(SCRATCH.slot);
  a.ldaLong(SCRATCH.page);
  a.emit(0x18); // CLC
  a.adcImm(pl.listRowStep);
  a.staLong(SCRATCH.page);
  a.ldaLong(SCRATCH.slot);
  a.cmpImm(pl.listRowCount);
  a.beq('pListDone');
  a.jmp('pListRow');
  a.label('pListDone');
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);
  emitPackedCell(partyLayout.labels.hintList1);
  emitPackedCell(partyLayout.labels.hintList2);
  jsrHelper('endOverlayDraw');
  a.emit(0x60); // RTS

  // --- working copy load/save ------------------------------------------------
  a.label('loadPartyWork');
  emitRecordIndex(SCRATCH.workLo);
  a.ldaLongX(record + OFF_ID);
  a.staLong(SCRATCH.partyId);
  a.ldaLongX(record + OFF_HP);
  a.staLong(SCRATCH.partyHpLo);
  a.ldaLongX(record + OFF_HP + 1);
  a.staLong(SCRATCH.partyHpHi);
  a.ldaLongX(record + OFF_MAX);
  a.staLong(SCRATCH.partyMaxLo);
  a.ldaLongX(record + OFF_MAX + 1);
  a.staLong(SCRATCH.partyMaxHi);
  stats.forEach((addr, index) => {
    a.ldaLongX(record + OFF_STATS + index);
    a.staLong(addr);
  });
  a.emit(0x60);

  a.label('savePartyWork');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.partyHpLo);
  a.cmpLong(SCRATCH.partyMaxLo);
  a.bcc('pwsNoClamp');
  a.ldaLong(SCRATCH.partyMaxLo);
  a.staLong(SCRATCH.partyHpLo);
  a.label('pwsNoClamp');
  a.emit(0xe2, 0x20); // SEP #$20
  emitRecordIndex(SCRATCH.workLo);
  a.ldaLong(SCRATCH.partyId);
  a.staLongX(record + OFF_ID);
  a.ldaLong(SCRATCH.partyHpLo);
  a.staLongX(record + OFF_HP);
  a.ldaLong(SCRATCH.partyHpHi);
  a.staLongX(record + OFF_HP + 1);
  a.ldaLong(SCRATCH.partyMaxLo);
  a.staLongX(record + OFF_MAX);
  a.ldaLong(SCRATCH.partyMaxHi);
  a.staLongX(record + OFF_MAX + 1);
  stats.forEach((addr, index) => {
    a.ldaLong(addr);
    a.staLongX(record + OFF_STATS + index);
    a.staLongX(record + OFF_STATS_LIVE + index);
  });
  a.emit(0x60);

  // --- slot editor loop ------------------------------------------------------
  a.label('partyEditLoop');
  a.jsr('drawPartyEdit');
  jsrHelper('waitInput');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80);
  farBne('partySave');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80);
  farBne('partyCancel');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x02); // Left -> previous field
  farBne('partyFieldLeft');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x01); // Right -> next field
  farBne('partyFieldRight');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08); // Up -> increment value
  farBne('partyValueInc');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04); // Down -> decrement value
  farBne('partyValueDec');
  a.jmp('partyEditLoop');

  a.label('partyFieldLeft');
  a.ldaLong(SCRATCH.workHi);
  a.bne('pFieldLeftDec');
  a.ldaImm(10);
  a.bra('pFieldLeftStore');
  a.label('pFieldLeftDec');
  a.emit(0x3a);
  a.label('pFieldLeftStore');
  a.staLong(SCRATCH.workHi);
  a.jmp('partyEditLoop');

  a.label('partyFieldRight');
  a.ldaLong(SCRATCH.workHi);
  a.emit(0x1a);
  a.cmpImm(11);
  a.bcc('pFieldRightStore');
  a.ldaImm(0);
  a.label('pFieldRightStore');
  a.staLong(SCRATCH.workHi);
  a.jmp('partyEditLoop');

  a.label('partySave');
  a.jsr('savePartyWork');
  a.jmp('partyListLoop');

  a.label('partyCancel');
  a.jmp('partyListLoop');

  a.label('partyValueInc');
  a.ldaLong(SCRATCH.workHi);
  for (let i = 0; i <= 10; i += 1) {
    a.cmpImm(i);
    farBeq(`pInc${i}`);
  }
  a.jmp('partyEditLoop');

  a.label('partyValueDec');
  a.ldaLong(SCRATCH.workHi);
  for (let i = 0; i <= 10; i += 1) {
    a.cmpImm(i);
    farBeq(`pDec${i}`);
  }
  a.jmp('partyEditLoop');

  const emitByteInc = (index, addr, max) => {
    a.label(`pInc${index}`);
    a.ldaLong(addr);
    a.cmpImm(max);
    a.bne(`pInc${index}Go`);
    a.ldaImm(0);
    a.bra(`pInc${index}Store`);
    a.label(`pInc${index}Go`);
    a.emit(0x1a); // INC A
    a.label(`pInc${index}Store`);
    a.staLong(addr);
    a.jmp('partyEditLoop');
  };
  const emitByteDec = (index, addr, max) => {
    a.label(`pDec${index}`);
    a.ldaLong(addr);
    a.bne(`pDec${index}Go`);
    a.ldaImm(max);
    a.bra(`pDec${index}Store`);
    a.label(`pDec${index}Go`);
    a.emit(0x3a); // DEC A
    a.label(`pDec${index}Store`);
    a.staLong(addr);
    a.jmp('partyEditLoop');
  };
  const emitWordInc = (index, addr, max) => {
    a.label(`pInc${index}`);
    a.emit(0xc2, 0x20); // REP #$20
    a.ldaLong(addr);
    a.cmpImm16(max);
    a.bne(`pInc${index}Go`);
    a.ldaImm16(0);
    a.bra(`pInc${index}Store`);
    a.label(`pInc${index}Go`);
    a.emit(0x1a); // INC A (16-bit)
    a.label(`pInc${index}Store`);
    a.staLong(addr);
    a.emit(0xe2, 0x20); // SEP #$20
    a.jmp('partyEditLoop');
  };
  const emitWordDec = (index, addr, max) => {
    a.label(`pDec${index}`);
    a.emit(0xc2, 0x20); // REP #$20
    a.ldaLong(addr);
    a.cmpImm16(0);
    a.bne(`pDec${index}Go`);
    a.ldaImm16(max);
    a.bra(`pDec${index}Store`);
    a.label(`pDec${index}Go`);
    a.emit(0x3a); // DEC A (16-bit)
    a.label(`pDec${index}Store`);
    a.staLong(addr);
    a.emit(0xe2, 0x20); // SEP #$20
    a.jmp('partyEditLoop');
  };
  emitByteInc(0, SCRATCH.partyId, 59);
  emitByteDec(0, SCRATCH.partyId, 59);
  emitWordInc(1, SCRATCH.partyHpLo, 999);
  emitWordDec(1, SCRATCH.partyHpLo, 999);
  emitWordInc(2, SCRATCH.partyMaxLo, 999);
  emitWordDec(2, SCRATCH.partyMaxLo, 999);
  for (let i = 0; i < 8; i += 1) {
    emitByteInc(3 + i, stats[i], 99);
    emitByteDec(3 + i, stats[i], 99);
  }

  // --- slot editor draw ------------------------------------------------------
  a.label('drawPartyEdit');
  jsrHelper('beginOverlayDraw');
  emitPackedCell(partyLayout.labels.title);
  emitPackedCell(partyLayout.labels.editSlot);
  a.ldaLong(SCRATCH.workLo);
  a.emit(0x1a);
  jsrHelper('putDigit');
  const fieldAddrs = [
    SCRATCH.partyId, SCRATCH.partyHpLo, SCRATCH.partyMaxLo, SCRATCH.partyStat0,
    SCRATCH.partyStat1, SCRATCH.partyStat2, SCRATCH.partyStat3, SCRATCH.partyStat4,
    SCRATCH.partyStat5, SCRATCH.partyStat6, SCRATCH.partyStat7
  ];
  const fields = partyLayout.fields.map((field) => ({
    ...field,
    label: field.key,
    addr: fieldAddrs[field.index]
  }));
  for (const field of fields) {
    emitSetCursor(field.row, field.col);
    a.ldaImm(field.index);
    a.jsr('partySetAttr');
    a.ldxImmLabel(field.label);
    jsrHelper('printPackedString');
    if (field.kind === 'byte') {
      a.ldaLong(field.addr);
      jsrHelper('printByte2');
    } else {
      a.ldaLong(field.addr);
      a.staLong(SCRATCH.tmp0);
      a.ldaLong(field.addr + 1);
      a.staLong(SCRATCH.tmp1);
      jsrHelper('printDec16');
    }
  }
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);
  emitPackedCell(partyLayout.labels.hintEdit1);
  emitPackedCell(partyLayout.labels.hintEdit2);
  jsrHelper('endOverlayDraw');
  a.emit(0x60); // RTS

  // --- packed glyph strings ---------------------------------------------
  for (const [label, text] of Object.entries(partyLayout.strings)) {
    a.label(label);
    for (const ch of text) a.emit(glyph(ch));
    a.emit(0xff);
  }

  return a.resolve();
}

// $FF-terminated glyph strings and the ten 8-byte school names used by the Edit
// Magic editor. They occupy the free $27:926D-$27:93FF gap after the trigger stub.
export function buildMagicEditorStrings() {
  const offsets = {};
  const bytes = [];
  const push = (label, text) => {
    offsets[label] = bytes.length;
    for (const ch of text) bytes.push(glyph(ch));
    bytes.push(0xff);
  };
  for (const [label, text] of Object.entries(MENU_LAYOUT.screens.magic.strings)) {
    push(label, text);
  }
  offsets.magicSchoolNames = bytes.length;
  for (const name of MAGIC_SCHOOL_NAMES) {
    const padded = name.toUpperCase().padEnd(7, ' ');
    for (const ch of padded) bytes.push(glyph(ch));
    bytes.push(0xff);
  }
  return { data: Buffer.from(bytes), offsets };
}

// SYS 0x09 mode 0x07: Edit Magic roster, school list and school editor. Runs
// from the free $27:895C gap between the money editor and the trigger stub.
// The roster lists the six $80-byte party records at $7E:0000-$7E:02FF with
// their stored names and character ids. A opens the ten-school list (five
// schools per page, auto-flipping at 4/5) showing current/max magic levels
// (+$26..+$39) and the learned-spell mask byte (+$3A..+$43); A opens a school
// editor for current level, max level and the eight spell bits. Working bytes
// live at $7F:E840-$7F:E845 and are written back on A; B discards.
export function buildMagicEditor(handlerProgram) {
  const a = new Asm(LAYOUT.magicEditorCpu);
  let skipId = 0;
  const helperCpu = (name) => {
    const pos = handlerProgram.labels.get(name);
    if (pos === undefined) throw new Error(`Magic editor needs handler label ${name}`);
    return handlerProgram.baseCpu + pos;
  };
  const jsrHelper = (name) => {
    const cpu = helperCpu(name);
    a.emit(0x20, cpu & 0xff, (cpu >> 8) & 0xff);
  };
  const farBne = (label) => {
    const skip = `magic_skip_${skipId++}`;
    a.beq(skip);
    a.jmp(label);
    a.label(skip);
  };
  const farBeq = (label) => {
    const skip = `magic_skip_${skipId++}`;
    a.bne(skip);
    a.jmp(label);
    a.label(skip);
  };
  const farBcc = (label) => {
    const skip = `magic_skip_${skipId++}`;
    a.bcs(skip);
    a.jmp(label);
    a.label(skip);
  };
  const emitSetCursor = (row, col) => {
    a.ldaImm(col);
    a.staLong(0x1607);
    a.ldaImm(row);
    a.staLong(0x1608);
  };
  const emitChars = (str) => {
    for (const ch of str) {
      a.ldaImm(glyph(ch));
      jsrHelper('putChar');
    }
  };
  const magicStrings = buildMagicEditorStrings();
  const strAddr = (label) => {
    const offset = magicStrings.offsets[label];
    if (offset === undefined) throw new Error(`Missing Edit Magic string ${label}`);
    return (LAYOUT.magicEditorStringsCpu + offset) & 0xffff;
  };
  const emitPackedAt = (row, col, label) => {
    emitSetCursor(row, col);
    a.ldxImm(strAddr(label));
    jsrHelper('printPackedString');
  };
  const magicLayout = MENU_LAYOUT.screens.magic;
  const ml = magicLayout.layout;
  const emitPackedCell = (cell) => emitPackedAt(cell.row, cell.col, cell.key);
  const record = 0x7e0000;
  const OFF_ID = 0x0a;
  const OFF_CUR = 0x26;
  const OFF_MAX = 0x30;
  const OFF_MASK = 0x3a;
  // Entry at +0x000: the SYS 0x09 mode 0x07 JML lands here.
  a.jmp('magicStart');

  a.label('magicStart');
  jsrHelper('saveTextState');
  a.ldaLong(0x1296);
  a.staLong(SCRATCH.textAttr);
  a.ldaImm(0);
  a.staLong(SCRATCH.editMagicSlot);
  a.staLong(SCRATCH.editMagicSchool);
  jsrHelper('initPrevJoy');
  a.jmp('magicRosterLoop');

  // --- shared helpers --------------------------------------------------------
  // magicSlotToX: A = slot 0..5 -> X = slot * 0x80.
  a.label('magicSlotToX');
  a.emit(0xc2, 0x20); // REP #$20
  a.andImm16(0x00ff);
  for (let i = 0; i < 7; i += 1) a.emit(0x0a); // ASL x7
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0x60);

  // magicRecordX: A = school 0..9; X = selected slot * 0x80 + A.
  a.label('magicRecordX');
  a.emit(0x48); // PHA (M=8: one byte school)
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.editMagicSlot);
  a.andImm16(0x00ff);
  for (let i = 0; i < 7; i += 1) a.emit(0x0a); // ASL x7
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0x68); // PLA
  a.emit(0xc2, 0x20); // REP #$20
  a.andImm16(0x00ff);
  a.emit(0x18); // CLC
  a.adcLong(SCRATCH.tmp0);
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0x60);

  // Shared active-row highlight: red ($24) for the selected value, else textAttr.
  // magicSetListAttr: A = candidate slot; red for the selected slot.
  a.label('magicSetListAttr');
  a.cmpLong(SCRATCH.editMagicSlot);
  a.bne('magicAttrPlain');
  a.bra('magicAttrRed');

  // magicSetSchoolAttr: A = candidate school; red for the selected school.
  a.label('magicSetSchoolAttr');
  a.cmpLong(SCRATCH.editMagicSchool);
  a.bne('magicAttrPlain');
  a.bra('magicAttrRed');

  // magicSetFieldAttr: A = candidate field index; red for the active field.
  a.label('magicSetFieldAttr');
  a.cmpLong(SCRATCH.editMagicField);
  a.bne('magicAttrPlain');
  a.label('magicAttrRed');
  a.ldaImm(0x24);
  a.staLong(0x1296);
  a.emit(0x60);
  a.label('magicAttrPlain');
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);
  a.emit(0x60);

  // magicPrintName: X = record base; print up to 8 stored name glyphs.
  a.label('magicPrintName');
  a.emit(0xda); // PHX
  a.ldyImm(0);
  a.label('mpn_loop');
  a.emit(0xc0, 0x08, 0x00); // CPY #$0008
  a.bcs('mpn_done');
  a.ldaLongX(record);
  a.cmpImm(0x00);
  a.beq('mpn_done');
  a.cmpImm(0xff);
  a.beq('mpn_done');
  jsrHelper('putChar');
  a.emit(0xe8); // INX
  a.emit(0xc8); // INY
  a.bra('mpn_loop');
  a.label('mpn_done');
  a.emit(0xfa); // PLX
  a.emit(0x60);

  // magicPrintSchoolName: A = school 0..9; print its 7-char padded name.
  a.label('magicPrintSchoolName');
  a.emit(0xc2, 0x20); // REP #$20
  a.andImm16(0x00ff);
  a.emit(0x0a, 0x0a, 0x0a); // ASL x3 -> *8
  a.staLong(SCRATCH.tmp0);
  a.ldxImm(strAddr('magicSchoolNames'));
  a.emit(0x8a); // TXA
  a.emit(0x18); // CLC
  a.adcLong(SCRATCH.tmp0);
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  jsrHelper('printPackedString');
  a.emit(0x60);

  // magicPrintSpellName: A = spell index 0..79; print its name pointer from
  // the field-preview magic-shop name table.
  a.label('magicPrintSpellName');
  a.emit(0xc2, 0x20); // REP #$20
  a.andImm16(0x00ff);
  a.emit(0x0a); // ASL -> *2
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(LAYOUT.fieldPreviewCpu + FIELD_PREVIEW_LAYOUT.magicNameOffsetsOffset);
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe8); // INX
  a.ldaLongX(LAYOUT.fieldPreviewCpu + FIELD_PREVIEW_LAYOUT.magicNameOffsetsOffset);
  a.staLong(SCRATCH.tmp1);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp0);
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  jsrHelper('printPackedString');
  a.emit(0x60);

  // magicMaskTest: A = bit index 0..7 -> A = 0/1 for the selected mask bit.
  a.label('magicMaskTest');
  a.staLong(SCRATCH.tmp2);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp2);
  a.andImm16(0x00ff);
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLong(SCRATCH.editMagicMask);
  a.label('mmt_loop');
  a.emit(0xe0, 0x00, 0x00); // CPX #$0000
  a.beq('mmt_done');
  a.emit(0x4a); // LSR A
  a.emit(0xca); // DEX
  a.bra('mmt_loop');
  a.label('mmt_done');
  a.andImm(0x01);
  a.emit(0x60);

  // magicToggleBit: A = bit index 0..7; flip that bit in the working mask.
  a.label('magicToggleBit');
  a.staLong(SCRATCH.tmp2);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp2);
  a.andImm16(0x00ff);
  a.emit(0xaa); // TAX
  a.ldaImm16(0x0001);
  a.label('mtb_shift');
  a.emit(0xe0, 0x00, 0x00); // CPX #$0000
  a.beq('mtb_done');
  a.emit(0x0a); // ASL A
  a.emit(0xca); // DEX
  a.bra('mtb_shift');
  a.label('mtb_done');
  a.emit(0xe2, 0x20); // SEP #$20
  a.eorLong(SCRATCH.editMagicMask);
  a.staLong(SCRATCH.editMagicMask);
  a.emit(0x60);

  // --- roster loop and draw --------------------------------------------------
  a.label('magicRosterLoop');
  a.jsr('drawMagicRoster');
  jsrHelper('waitInput');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80);
  farBne('magicOpenSlot');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80);
  farBne('magicExit');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08); // Up
  farBne('magicPrevSlot');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04); // Down
  farBne('magicNextSlot');
  a.jmp('magicRosterLoop');

  a.label('magicPrevSlot');
  a.ldaLong(SCRATCH.editMagicSlot);
  a.bne('mps_dec');
  a.ldaImm(5);
  a.bra('mps_store');
  a.label('mps_dec');
  a.emit(0x3a); // DEC A
  a.label('mps_store');
  a.staLong(SCRATCH.editMagicSlot);
  a.jmp('magicRosterLoop');

  a.label('magicNextSlot');
  a.ldaLong(SCRATCH.editMagicSlot);
  a.emit(0x1a); // INC A
  a.cmpImm(6);
  a.bcc('mns_store');
  a.ldaImm(0);
  a.label('mns_store');
  a.staLong(SCRATCH.editMagicSlot);
  a.jmp('magicRosterLoop');

  a.label('magicOpenSlot');
  a.ldaImm(0);
  a.staLong(SCRATCH.editMagicSchool);
  a.jmp('magicSchoolLoop');

  a.label('magicExit');
  a.ldaImm(0);
  a.staLong(0x1614);
  a.ldaImm(0xff);
  a.staLong(0x1615);
  jsrHelper('restoreTextState');
  a.jml(helperCpu('exitHandlerClearTriggers'));

  a.label('drawMagicRoster');
  if (ml.rosterRowStep !== 2) throw new Error('Edit Magic roster rowStep must be 2');
  jsrHelper('beginOverlayDraw');
  emitPackedCell(magicLayout.labels.title);
  emitPackedCell(magicLayout.labels.roster);
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp4);
  a.label('dmr_rowLoop');
  a.ldaLong(SCRATCH.tmp4);
  a.jsr('magicSetListAttr');
  a.ldaLong(SCRATCH.tmp4);
  a.emit(0x0a); // ASL
  a.emit(0x18); // CLC
  a.adcImm(ml.rosterRowStart);
  a.staLong(0x1608);
  a.ldaImm(ml.rosterSlotCol);
  a.staLong(0x1607);
  a.ldaLong(SCRATCH.tmp4);
  a.emit(0x1a); // INC -> slot 1..6
  jsrHelper('putDigit');
  a.ldaImm(ml.rosterNameCol);
  a.staLong(0x1607);
  a.ldaLong(SCRATCH.tmp4);
  a.jsr('magicSlotToX');
  a.jsr('magicPrintName');
  a.ldaImm(ml.rosterIdLabelCol);
  a.staLong(0x1607);
  emitChars(magicLayout.inline.idLabel);
  a.ldaImm(ml.rosterIdValueCol);
  a.staLong(0x1607);
  a.ldaLongX(record + OFF_ID);
  jsrHelper('printByte2');
  a.ldaLong(SCRATCH.tmp4);
  a.emit(0x1a);
  a.staLong(SCRATCH.tmp4);
  a.cmpImm(ml.rosterRowCount);
  farBcc('dmr_rowLoop');
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);
  emitPackedCell(magicLayout.labels.hintList1);
  emitPackedCell(magicLayout.labels.hintList2);
  jsrHelper('endOverlayDraw');
  a.emit(0x60);

  // --- school list loop and draw --------------------------------------------
  a.label('magicSchoolLoop');
  a.jsr('drawMagicSchools');
  jsrHelper('waitInput');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80);
  farBne('magicOpenSchool');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80);
  farBne('magicBackRoster');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08); // Up
  farBne('magicSchoolPrev');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04); // Down
  farBne('magicSchoolNext');
  a.jmp('magicSchoolLoop');

  a.label('magicSchoolPrev');
  a.ldaLong(SCRATCH.editMagicSchool);
  a.bne('msp_dec');
  a.ldaImm(9);
  a.bra('msp_store');
  a.label('msp_dec');
  a.emit(0x3a); // DEC A
  a.label('msp_store');
  a.staLong(SCRATCH.editMagicSchool);
  a.jmp('magicSchoolLoop');

  a.label('magicSchoolNext');
  a.ldaLong(SCRATCH.editMagicSchool);
  a.emit(0x1a); // INC A
  a.cmpImm(10);
  a.bcc('msn_store');
  a.ldaImm(0);
  a.label('msn_store');
  a.staLong(SCRATCH.editMagicSchool);
  a.jmp('magicSchoolLoop');

  a.label('magicBackRoster');
  a.jmp('magicRosterLoop');

  a.label('magicOpenSchool');
  a.ldaLong(SCRATCH.editMagicSchool);
  a.jsr('magicRecordX');
  a.ldaLongX(record + OFF_CUR);
  a.staLong(SCRATCH.editMagicCur);
  a.ldaLongX(record + OFF_MAX);
  a.staLong(SCRATCH.editMagicMax);
  a.ldaLongX(record + OFF_MASK);
  a.staLong(SCRATCH.editMagicMask);
  a.ldaImm(0);
  a.staLong(SCRATCH.editMagicField);
  a.jmp('magicDetailLoop');

  a.label('drawMagicSchools');
  if (ml.schoolRowStep !== 2) throw new Error('Edit Magic school rowStep must be 2');
  jsrHelper('beginOverlayDraw');
  emitPackedCell(magicLayout.labels.title);
  emitPackedCell(magicLayout.labels.schoolsSlot);
  a.ldaLong(SCRATCH.editMagicSlot);
  a.emit(0x1a);
  jsrHelper('putDigit');
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp5);
  a.ldaLong(SCRATCH.editMagicSchool);
  a.cmpImm(5);
  a.bcc('dms_pageDone');
  a.ldaImm(1);
  a.staLong(SCRATCH.tmp5);
  a.label('dms_pageDone');
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp4);
  a.label('dms_rowLoop');
  a.ldaLong(SCRATCH.tmp4);
  a.staLong(SCRATCH.field);
  a.ldaLong(SCRATCH.tmp5);
  a.beq('dms_schoolDone');
  a.ldaLong(SCRATCH.field);
  a.emit(0x18); // CLC
  a.adcImm(ml.schoolRowCount);
  a.staLong(SCRATCH.field);
  a.label('dms_schoolDone');
  a.ldaLong(SCRATCH.field);
  a.jsr('magicSetSchoolAttr');
  a.ldaLong(SCRATCH.tmp4);
  a.emit(0x0a); // ASL
  a.emit(0x18); // CLC
  a.adcImm(ml.schoolRowStart);
  a.staLong(0x1608);
  a.ldaImm(ml.schoolNumberCol);
  a.staLong(0x1607);
  a.ldaLong(SCRATCH.field);
  a.emit(0x1a);
  jsrHelper('printByte2');
  a.ldaImm(ml.schoolNameCol);
  a.staLong(0x1607);
  a.ldaLong(SCRATCH.field);
  a.jsr('magicPrintSchoolName');
  a.ldaLong(SCRATCH.field);
  a.jsr('magicRecordX');
  a.ldaImm(ml.schoolCurCol);
  a.staLong(0x1607);
  a.ldaLongX(record + OFF_CUR);
  jsrHelper('printByte3');
  a.ldaImm(ml.schoolSlashCol);
  a.staLong(0x1607);
  a.ldaImm(glyph(magicLayout.inline.schoolSlash));
  jsrHelper('putChar');
  a.ldaImm(ml.schoolMaxCol);
  a.staLong(0x1607);
  a.ldaLongX(record + OFF_MAX);
  jsrHelper('printByte3');
  a.ldaImm(ml.schoolMaskCol);
  a.staLong(0x1607);
  a.ldaLongX(record + OFF_MASK);
  jsrHelper('printHexByte');
  a.ldaLong(SCRATCH.tmp4);
  a.emit(0x1a);
  a.staLong(SCRATCH.tmp4);
  a.cmpImm(ml.schoolRowCount);
  farBcc('dms_rowLoop');
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);
  emitSetCursor(ml.schoolPageRow, ml.schoolPageCol);
  a.ldxImm(strAddr('mPagePrefix'));
  jsrHelper('printPackedString');
  a.ldaLong(SCRATCH.tmp5);
  a.emit(0x1a);
  jsrHelper('putDigit');
  a.ldxImm(strAddr('mPageSuffix'));
  jsrHelper('printPackedString');
  emitPackedCell(magicLayout.labels.hintSchool);
  emitPackedCell(magicLayout.labels.hintList2);
  jsrHelper('endOverlayDraw');
  a.emit(0x60);

  // --- school editor loop ---------------------------------------------------
  a.label('magicDetailLoop');
  a.jsr('drawMagicDetail');
  jsrHelper('waitInput');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80);
  farBne('magicSaveSchool');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80);
  farBne('magicCancelSchool');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x02); // Left
  farBne('magicFieldPrev');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x01); // Right
  farBne('magicFieldNext');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08); // Up
  farBne('magicValueInc');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04); // Down
  farBne('magicValueDec');
  a.jmp('magicDetailLoop');

  a.label('magicFieldPrev');
  a.ldaLong(SCRATCH.editMagicField);
  a.bne('mfp_dec');
  a.ldaImm(9);
  a.bra('mfp_store');
  a.label('mfp_dec');
  a.emit(0x3a);
  a.label('mfp_store');
  a.staLong(SCRATCH.editMagicField);
  a.jmp('magicDetailLoop');

  a.label('magicFieldNext');
  a.ldaLong(SCRATCH.editMagicField);
  a.emit(0x1a);
  a.cmpImm(10);
  a.bcc('mfn_store');
  a.ldaImm(0);
  a.label('mfn_store');
  a.staLong(SCRATCH.editMagicField);
  a.jmp('magicDetailLoop');

  a.label('magicValueInc');
  a.ldaLong(SCRATCH.editMagicField);
  a.cmpImm(0);
  farBeq('magicCurInc');
  a.cmpImm(1);
  farBeq('magicMaxInc');
  a.jmp('magicSpellToggle');

  a.label('magicValueDec');
  a.ldaLong(SCRATCH.editMagicField);
  a.cmpImm(0);
  farBeq('magicCurDec');
  a.cmpImm(1);
  farBeq('magicMaxDec');
  a.jmp('magicSpellToggle');

  a.label('magicCurInc');
  a.ldaLong(SCRATCH.editMagicCur);
  a.cmpImm(0xff);
  a.bne('mci_go');
  a.ldaImm(0);
  a.bra('mci_store');
  a.label('mci_go');
  a.emit(0x1a);
  a.label('mci_store');
  a.staLong(SCRATCH.editMagicCur);
  a.jmp('magicDetailLoop');

  a.label('magicCurDec');
  a.ldaLong(SCRATCH.editMagicCur);
  a.bne('mcd_go');
  a.ldaImm(0xff);
  a.bra('mcd_store');
  a.label('mcd_go');
  a.emit(0x3a);
  a.label('mcd_store');
  a.staLong(SCRATCH.editMagicCur);
  a.jmp('magicDetailLoop');

  a.label('magicMaxInc');
  a.ldaLong(SCRATCH.editMagicMax);
  a.cmpImm(0xff);
  a.bne('mmi_go');
  a.ldaImm(0);
  a.bra('mmi_store');
  a.label('mmi_go');
  a.emit(0x1a);
  a.label('mmi_store');
  a.staLong(SCRATCH.editMagicMax);
  a.jmp('magicDetailLoop');

  a.label('magicMaxDec');
  a.ldaLong(SCRATCH.editMagicMax);
  a.bne('mmd_go');
  a.ldaImm(0xff);
  a.bra('mmd_store');
  a.label('mmd_go');
  a.emit(0x3a);
  a.label('mmd_store');
  a.staLong(SCRATCH.editMagicMax);
  a.jmp('magicDetailLoop');

  a.label('magicSpellToggle');
  a.ldaLong(SCRATCH.editMagicField);
  a.emit(0x38); // SEC
  a.sbcImm(2);
  a.jsr('magicToggleBit');
  a.jmp('magicDetailLoop');

  a.label('magicSaveSchool');
  a.ldaLong(SCRATCH.editMagicSchool);
  a.jsr('magicRecordX');
  a.ldaLong(SCRATCH.editMagicCur);
  a.staLongX(record + OFF_CUR);
  a.ldaLong(SCRATCH.editMagicMax);
  a.staLongX(record + OFF_MAX);
  a.ldaLong(SCRATCH.editMagicMask);
  a.staLongX(record + OFF_MASK);
  a.jmp('magicSchoolLoop');

  a.label('magicCancelSchool');
  a.jmp('magicSchoolLoop');

  // --- school editor draw ---------------------------------------------------
  a.label('drawMagicDetail');
  jsrHelper('beginOverlayDraw');
  emitPackedCell(magicLayout.labels.title);
  emitSetCursor(ml.detailSchoolRow, ml.detailSchoolCol);
  a.ldaLong(SCRATCH.editMagicSchool);
  a.jsr('magicPrintSchoolName');
  a.ldaImm(0);
  a.jsr('magicSetFieldAttr');
  emitSetCursor(magicLayout.inlineLabels.cur.row, magicLayout.inlineLabels.cur.col);
  emitChars(magicLayout.inlineLabels.cur.text);
  emitSetCursor(ml.detailSchoolRow, ml.detailCurValueCol);
  a.ldaLong(SCRATCH.editMagicCur);
  jsrHelper('printByte3');
  a.ldaImm(1);
  a.jsr('magicSetFieldAttr');
  emitSetCursor(magicLayout.inlineLabels.max.row, magicLayout.inlineLabels.max.col);
  emitChars(magicLayout.inlineLabels.max.text);
  emitSetCursor(ml.detailSchoolRow, ml.detailMaxValueCol);
  a.ldaLong(SCRATCH.editMagicMax);
  jsrHelper('printByte3');
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);
  emitPackedCell(magicLayout.labels.detailMask);
  a.ldaLong(SCRATCH.editMagicMask);
  jsrHelper('printHexByte');
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp5);
  a.ldaLong(SCRATCH.editMagicField);
  a.cmpImm(6);
  a.bcc('dmd_pageDone');
  a.ldaImm(1);
  a.staLong(SCRATCH.tmp5);
  a.label('dmd_pageDone');
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp4);
  a.label('dmd_rowLoop');
  if (ml.detailSpellRowStep !== 2) throw new Error('Edit Magic detail rowStep must be 2');
  a.ldaLong(SCRATCH.tmp4);
  a.staLong(SCRATCH.field);
  a.ldaLong(SCRATCH.tmp5);
  a.beq('dmd_slotDone');
  a.ldaLong(SCRATCH.field);
  a.emit(0x18);
  a.adcImm(ml.detailSpellCountPerPage);
  a.staLong(SCRATCH.field);
  a.label('dmd_slotDone');
  a.ldaLong(SCRATCH.field);
  a.emit(0x18);
  a.adcImm(2);
  a.jsr('magicSetFieldAttr');
  a.ldaLong(SCRATCH.tmp4);
  a.emit(0x0a);
  a.emit(0x18);
  a.adcImm(ml.detailSpellRowStart);
  a.staLong(0x1608);
  a.ldaImm(ml.detailSpellNumberCol);
  a.staLong(0x1607);
  a.ldaLong(SCRATCH.field);
  a.emit(0x1a);
  jsrHelper('putDigit');
  a.ldaImm(ml.detailSpellNameCol);
  a.staLong(0x1607);
  a.ldaLong(SCRATCH.field); // spell index 0..7
  a.staLong(SCRATCH.tmp2);
  a.ldaLong(SCRATCH.editMagicSchool);
  a.emit(0x0a, 0x0a, 0x0a);
  a.emit(0x18);
  a.adcLong(SCRATCH.tmp2);
  a.jsr('magicPrintSpellName');
  a.ldaImm(ml.detailSpellStatusCol);
  a.staLong(0x1607);
  a.ldaLong(SCRATCH.field);
  a.jsr('magicMaskTest');
  a.beq('dmd_off');
  a.ldxImm(strAddr('mOn'));
  a.bra('dmd_statusPrint');
  a.label('dmd_off');
  a.ldxImm(strAddr('mOff'));
  a.label('dmd_statusPrint');
  jsrHelper('printPackedString');
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);
  a.ldaLong(SCRATCH.tmp4);
  a.emit(0x1a);
  a.staLong(SCRATCH.tmp4);
  a.cmpImm(ml.detailSpellCountPerPage);
  farBcc('dmd_rowLoop');
  emitPackedCell(magicLayout.labels.hintEdit1);
  emitPackedCell(magicLayout.labels.hintEdit2);
  jsrHelper('endOverlayDraw');
  a.emit(0x60);

  return a.resolve();
}

// SYS 0x09 mode 0x08: Walk Thru Walls and Symbol Aggro toggles. The screen and the three
// bank-$01 hook stubs live in the bank-$28 tail at $28:A2C4 so bank $27 keeps
// its fragmented gaps intact. State lives at $7F:E850 (walk flag), $7F:E851
// (aggro mode 0 normal / 1 passive / 2 hunt / 3 friendly), $7F:E852 (init marker $A5) and
// $7F:E853 (selected row). Hooks stay on their vanilla paths until the marker
// is written by this screen, so power-on garbage cannot enable a toggle.
export function buildToggles(handlerProgram) {
  const a = new Asm(LAYOUT.toggleCpu);
  let skipId = 0;
  const helperCpu = (name) => {
    const pos = handlerProgram.labels.get(name);
    if (pos === undefined) throw new Error(`Toggles screen needs handler label ${name}`);
    return handlerProgram.baseCpu + pos;
  };
  const farBne = (label) => {
    const skip = `toggle_skip_${skipId++}`;
    a.beq(skip);
    a.jmp(label);
    a.label(skip);
  };
  const farBeq = (label) => {
    const skip = `toggle_skip_${skipId++}`;
    a.bne(skip);
    a.jmp(label);
    a.label(skip);
  };
  const farBcc = (label) => {
    const skip = `toggle_skip_${skipId++}`;
    a.bcs(skip);
    a.jmp(label);
    a.label(skip);
  };
  const farBcs = (label) => {
    const skip = `toggle_skip_${skipId++}`;
    a.bcc(skip);
    a.jmp(label);
    a.label(skip);
  };
  const emitSetCursor = (row, col) => {
    a.ldaImm(col);
    a.staLong(0x1607);
    a.ldaImm(row);
    a.staLong(0x1608);
  };
  const emitChars = (str) => {
    for (const ch of str) {
      a.ldaImm(glyph(ch));
      a.jsr('tPutChar');
    }
  };
  const emitStringAt = (row, col, str) => {
    emitSetCursor(row, col);
    emitChars(str);
  };
  const emitLabel = (cell) => emitStringAt(cell.row, cell.col, cell.text);

  // Entry at +0x000: the SYS 0x09 mode 0x08 JML lands here.
  a.jmp('togglesStart');

  a.label('togglesStart');
  a.jsr('tSaveTextState');
  a.ldaLong(0x1296);
  a.staLong(SCRATCH.textAttr);
  a.ldaLong(SCRATCH.toggleInit);
  a.cmpImm(0xa5);
  a.beq('tg_stateReady');
  a.ldaImm(0);
  a.staLong(SCRATCH.walkWalls);
  a.staLong(SCRATCH.symbolAggro);
  a.ldaImm(0xa5);
  a.staLong(SCRATCH.toggleInit);
  a.label('tg_stateReady');
  a.ldaImm(0);
  a.staLong(SCRATCH.toggleRow);
  a.jsr('tInitPrevJoy');

  a.label('togglesLoop');
  a.jsr('drawToggles');
  a.jsr('tWaitInput');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80); // B: back to top page
  farBne('togglesExit');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08); // Up
  farBne('tSelectRow');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04); // Down
  farBne('tSelectRow');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80); // A: change selected value
  farBne('tChangeForward');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x02); // Left: change selected value backward / toggle
  farBne('tChangeBack');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x01); // Right: change selected value forward / toggle
  farBne('tChangeForward');
  a.jmp('togglesLoop');

  a.label('tSelectRow');
  a.ldaLong(SCRATCH.toggleRow);
  a.eorImm(0x01);
  a.staLong(SCRATCH.toggleRow);
  a.jmp('togglesLoop');

  a.label('tChangeForward');
  a.ldaLong(SCRATCH.toggleRow);
  a.bne('tg_forwardAggro');
  a.ldaLong(SCRATCH.walkWalls);
  a.eorImm(0x01);
  a.staLong(SCRATCH.walkWalls);
  a.jmp('togglesLoop');
  a.label('tg_forwardAggro');
  a.ldaLong(SCRATCH.symbolAggro);
  a.emit(0x1a); // INC A
  a.cmpImm(4);
  a.bcc('tg_forwardStore');
  a.ldaImm(0);
  a.label('tg_forwardStore');
  a.staLong(SCRATCH.symbolAggro);
  a.jmp('togglesLoop');

  a.label('tChangeBack');
  a.ldaLong(SCRATCH.toggleRow);
  a.bne('tg_backAggro');
  a.ldaLong(SCRATCH.walkWalls);
  a.eorImm(0x01);
  a.staLong(SCRATCH.walkWalls);
  a.jmp('togglesLoop');
  a.label('tg_backAggro');
  a.ldaLong(SCRATCH.symbolAggro);
  a.beq('tg_backWrap');
  a.emit(0x3a); // DEC A
  a.bra('tg_backStore');
  a.label('tg_backWrap');
  a.ldaImm(3);
  a.label('tg_backStore');
  a.staLong(SCRATCH.symbolAggro);
  a.jmp('togglesLoop');

  // Red attribute for the selected row, inherited text attr otherwise.
  a.label('tSetWalkAttr');
  a.ldaLong(SCRATCH.toggleRow);
  a.bne('tPlainAttr');
  a.bra('tRedAttr');
  a.label('tSetAggroAttr');
  a.ldaLong(SCRATCH.toggleRow);
  a.cmpImm(1);
  a.bne('tPlainAttr');
  a.label('tRedAttr');
  a.ldaImm(0x24);
  a.staLong(0x1296);
  a.emit(0x60);
  a.label('tPlainAttr');
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);
  a.emit(0x60);

  a.label('drawToggles');
  const toggle = MENU_LAYOUT.screens.toggles;
  a.jsr('tBeginOverlayDraw');
  emitLabel(toggle.labels.title);
  emitLabel(toggle.labels.subtitle);
  a.jsr('tSetWalkAttr');
  emitLabel(toggle.labels.walkRow);
  a.ldaLong(SCRATCH.walkWalls);
  a.beq('tg_walkOff');
  emitChars(toggle.strings.on);
  a.bra('tg_walkDone');
  a.label('tg_walkOff');
  emitChars(toggle.strings.off);
  a.label('tg_walkDone');
  a.jsr('tPlainAttr');
  a.jsr('tSetAggroAttr');
  emitLabel(toggle.labels.aggroRow);
  a.ldaLong(SCRATCH.symbolAggro);
  a.cmpImm(1);
  a.beq('tg_aggPassive');
  a.cmpImm(2);
  a.beq('tg_aggHunt');
  a.cmpImm(3);
  a.beq('tg_aggFriendly');
  emitChars(toggle.strings.normal);
  a.bra('tg_aggDone');
  a.label('tg_aggPassive');
  emitChars(toggle.strings.passive);
  a.bra('tg_aggDone');
  a.label('tg_aggHunt');
  emitChars(toggle.strings.hunt);
  a.bra('tg_aggDone');
  a.label('tg_aggFriendly');
  emitChars(toggle.strings.friendly);
  a.label('tg_aggDone');
  a.jsr('tPlainAttr');
  emitLabel(toggle.labels.controlsSelect);
  emitLabel(toggle.labels.controlsValue);
  emitLabel(toggle.labels.controlsChange);
  a.jsr('tEndOverlayDraw');
  a.emit(0x60);

  a.label('togglesExit');
  a.ldaImm(0);
  a.staLong(0x1614);
  a.ldaImm(0xff);
  a.staLong(0x1615);
  a.jsr('tRestoreTextState');
  a.jml(helperCpu('exitHandlerClearTriggers'));

  // --- local text/overlay helpers (bank-$28 self-contained copies) ----------
  const savedFields = [0x121a, 0x121b, 0x129a, 0x1605, 0x1606, 0x1607, 0x1608, 0x160f];
  a.label('tSaveTextState');
  savedFields.forEach((addr, index) => {
    a.ldaLong(addr);
    a.staLong(SCRATCH.saved + index);
  });
  a.emit(0x60);

  a.label('tRestoreTextState');
  savedFields.forEach((addr, index) => {
    a.ldaLong(SCRATCH.saved + index);
    a.staLong(addr);
  });
  a.emit(0x60);

  a.label('tSetOverlayTextState');
  for (const addr of [0x121a, 0x121b, 0x129a, 0x160f]) {
    a.ldaImm(0x00);
    a.staLong(addr);
  }
  a.ldaImm(0x20);
  a.staLong(0x1605);
  a.staLong(0x1606);
  a.emit(0x60);

  a.label('tBeginOverlayDraw');
  a.jsr('tLayerClear');
  a.jsr('tSetOverlayTextState');
  a.emit(0x60);

  a.label('tEndOverlayDraw');
  a.jsr('tLayerUpload');
  a.emit(0x60);

  a.label('tLayerClear');
  a.emit(0xda); // PHX
  a.emit(0x5a); // PHY
  a.ldxImm(0x0b48);
  a.ldaLong(0x128c);
  a.beq('tlc_first');
  a.ldxImm(0x1348);
  a.label('tlc_first');
  a.jsr('tLayerFill');
  a.emit(0xc2, 0x20); // REP #$20
  a.emit(0x8a); // TXA
  a.emit(0x18); // CLC
  a.emit(0x69, 0x00, 0x10); // ADC #$1000
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.jsr('tLayerFill');
  a.emit(0x7a); // PLY
  a.emit(0xfa); // PLX
  a.emit(0x60);

  a.label('tLayerFill');
  a.ldaLong(0x1298);
  a.emit(0xc2, 0x20); // REP #$20
  a.emit(0x29, 0xff, 0x00); // AND #$00FF
  a.emit(0xeb); // XBA
  a.emit(0x09, 0xff, 0x00); // ORA #$00FF
  a.ldyImm(0x0400);
  a.label('tlf_loop');
  a.staLongX(0x7f0000);
  a.emit(0xe8);
  a.emit(0xe8);
  a.emit(0x88);
  a.bne('tlf_loop');
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0x60);

  a.label('tLayerUpload');
  a.emit(0xda);
  a.emit(0x5a);
  a.ldaImm(0x80);
  a.emit(0x14, 0x04); // TRB $04
  a.ldxImm(0x5000);
  a.ldyImm(0x0b48);
  a.ldaLong(0x128c);
  a.beq('tlu_check0f');
  a.ldxImm(0x5400);
  a.ldyImm(0x1348);
  a.bra('tlu_first');
  a.label('tlu_check0f');
  a.ldaLong(0x120f);
  a.beq('tlu_first');
  a.ldxImm(0x4000);
  a.ldyImm(0x0b48);
  a.label('tlu_first');
  a.ldaImm(0xc0);
  a.emit(0x8d, 0xc8, 0x16);
  a.emit(0x8e, 0xc9, 0x16);
  a.ldaImm(0x01);
  a.emit(0x8d, 0x70, 0x43);
  a.ldaImm(0x18);
  a.emit(0x8d, 0x71, 0x43);
  a.emit(0x8c, 0x72, 0x43);
  a.ldaImm(0x7f);
  a.emit(0x8d, 0x74, 0x43);
  a.ldxImm(0x0800);
  a.emit(0x8e, 0x75, 0x43);
  a.ldaImm(0x80);
  a.emit(0x04, 0x04); // TSB $04
  a.jsl(0x008003);
  a.ldaImm(0x80);
  a.emit(0x14, 0x04); // TRB $04
  a.ldaLong(0x120f);
  a.beq('tlu_second');
  a.ldaLong(0x128c);
  a.bne('tlu_second');
  a.emit(0x7a);
  a.emit(0xfa);
  a.emit(0x60);
  a.label('tlu_second');
  a.ldxImm(0x5800);
  a.ldyImm(0x1b48);
  a.ldaLong(0x128c);
  a.beq('tlu_second_go');
  a.ldxImm(0x5c00);
  a.ldyImm(0x2348);
  a.label('tlu_second_go');
  a.ldaImm(0xc0);
  a.emit(0x8d, 0xc8, 0x16);
  a.emit(0x8e, 0xc9, 0x16);
  a.ldaImm(0x01);
  a.emit(0x8d, 0x70, 0x43);
  a.ldaImm(0x18);
  a.emit(0x8d, 0x71, 0x43);
  a.emit(0x8c, 0x72, 0x43);
  a.ldaImm(0x7f);
  a.emit(0x8d, 0x74, 0x43);
  a.ldxImm(0x0800);
  a.emit(0x8e, 0x75, 0x43);
  a.ldaImm(0x80);
  a.emit(0x04, 0x04);
  a.jsl(0x008003);
  a.emit(0x7a);
  a.emit(0xfa);
  a.emit(0x60);

  a.label('tWaitInput');
  a.jsl(0x008003);
  a.ldaLong(0x1200);
  a.staLong(SCRATCH.tmp4);
  a.ldaLong(0x1201);
  a.staLong(SCRATCH.tmp5);
  a.ldaLong(SCRATCH.prev0);
  a.eorImm(0xff);
  a.andLong(SCRATCH.tmp4);
  a.staLong(SCRATCH.edge0);
  a.ldaLong(SCRATCH.prev1);
  a.eorImm(0xff);
  a.andLong(SCRATCH.tmp5);
  a.staLong(SCRATCH.edge1);
  a.ldaLong(SCRATCH.tmp4);
  a.staLong(SCRATCH.prev0);
  a.ldaLong(SCRATCH.tmp5);
  a.staLong(SCRATCH.prev1);
  a.ldaLong(SCRATCH.edge0);
  a.oraLong(SCRATCH.edge1);
  a.beq('tWaitInput');
  a.emit(0x60);

  a.label('tInitPrevJoy');
  a.ldaLong(0x1200);
  a.staLong(SCRATCH.prev0);
  a.ldaLong(0x1201);
  a.staLong(SCRATCH.prev1);
  a.ldaImm(0x00);
  a.staLong(0x1202);
  a.staLong(0x1203);
  a.emit(0x60);

  a.label('tPutChar');
  a.emit(0xda);
  a.emit(0x48);
  a.emit(0xae, 0x07, 0x16);
  a.emit(0x86, 0x25);
  a.ldaLong(0x1226);
  a.emit(0x18);
  a.emit(0x65, 0x1b);
  a.emit(0xc2, 0x20);
  a.emit(0x29, 0x3f, 0x00);
  a.emit(0xeb);
  a.emit(0x4a);
  a.emit(0x4a);
  a.emit(0x85, 0x22);
  a.emit(0x29, 0x00, 0x08);
  a.emit(0x18);
  a.emit(0x65, 0x22);
  a.emit(0x85, 0x22);
  a.emit(0xe2, 0x20);
  a.emit(0xa5, 0x25);
  a.emit(0x18);
  a.emit(0x65, 0x1a);
  a.emit(0x29, 0x1f);
  a.emit(0x0a);
  a.emit(0x18);
  a.emit(0x65, 0x22);
  a.emit(0x85, 0x22);
  a.emit(0xa6, 0x22);
  a.emit(0x68);
  a.emit(0xda);
  a.emit(0xc2, 0x20);
  a.emit(0x29, 0xff, 0x00);
  a.emit(0x0a);
  a.emit(0xaa);
  a.ldaLongX(0x00009000);
  a.emit(0x85, 0x1c);
  a.emit(0xfa);
  a.emit(0xe2, 0x20);
  a.emit(0xa5, 0x1c);
  a.staLongX(0x7f0b48);
  a.emit(0xe8);
  a.emit(0xa5, 0x96);
  a.staLongX(0x7f0b48);
  a.emit(0xa5, 0x1d);
  a.beq('tpc_noMark');
  a.emit(0xca);
  a.emit(0x48);
  a.emit(0xc2, 0x20);
  a.emit(0x8a);
  a.emit(0x29, 0x00, 0x08);
  a.emit(0x85, 0x1c);
  a.emit(0x8a);
  a.emit(0x29, 0xff, 0x17);
  a.emit(0x38);
  a.emit(0xe9, 0x40, 0x00);
  a.emit(0x29, 0xff, 0x17);
  a.emit(0x05, 0x1c);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.emit(0x68);
  a.emit(0x18);
  a.emit(0x69, 0xf3);
  a.staLongX(0x7f0b48);
  a.emit(0xe8);
  a.emit(0xa5, 0x96);
  a.staLongX(0x7f0b48);
  a.label('tpc_noMark');
  a.ldaLong(0x1607);
  a.emit(0x1a);
  a.staLong(0x1607);
  a.cmpLong(0x1605);
  a.bcc('tpc_advDone');
  a.ldaImm(0x00);
  a.staLong(0x1607);
  a.ldaLong(0x1608);
  a.emit(0x1a);
  a.emit(0x1a);
  a.andImm(0x3f);
  a.staLong(0x1608);
  a.ldaLong(0x160f);
  a.cmpLong(0x1606);
  a.bcs('tpc_advDone');
  a.emit(0x1a);
  a.emit(0x1a);
  a.staLong(0x160f);
  a.label('tpc_advDone');
  a.emit(0xfa);
  a.emit(0x60);

  // --- bank-$01 hook stubs --------------------------------------------------
  // PartyStepCheck ($01:8D71) enters with M=16 (source: AD A0 11 89 80 00 D0 3A).
  a.label('walkHook');
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLong(SCRATCH.toggleInit);
  a.cmpImm(0xa5);
  a.bne('walkReplay');
  a.ldaLong(SCRATCH.walkWalls);
  a.beq('walkReplay');
  a.emit(0xc2, 0x20); // REP #$20
  // Keep map edges inside the 128x128 map buffer. PartyTryStep* computes the
  // destination into $AA/$AC; an edge step can wrap to $FFFF or reach $80.
  a.emit(0xa5, 0xaa); // LDA $AA (destination X, direct page)
  a.cmpImm16(0x0080);
  a.bcs('walkBlocked');
  a.emit(0xa5, 0xac); // LDA $AC (destination Y, direct page)
  a.cmpImm16(0x0080);
  a.bcs('walkBlocked');
  a.jml(0x018de8); // on: in-bounds bypass of the tile/layer gate only
  a.label('walkBlocked');
  a.jml(0x018e4e); // blocked return (PLB; SEC; RTS)
  a.label('walkReplay');
  a.emit(0xc2, 0x20); // REP #$20
  a.emit(0xad, 0xa0, 0x11); // LDA $11A0 (DB=$7E)
  a.emit(0x89, 0x80, 0x00); // BIT #$0080
  a.bne('walkUpper');
  a.jml(0x018d79);
  a.label('walkUpper');
  a.jml(0x018db3);

  // NpcPath_Random ($01:C797) enters with M=8 (source: A5 CA C9 F0).
  a.label('symbolHook');
  a.ldaLong(SCRATCH.toggleInit);
  a.cmpImm(0xa5);
  farBne('sh_normal');
  a.ldaLong(SCRATCH.symbolAggro);
  a.beq('sh_normal');
  a.cmpImm(1);
  farBeq('sh_passive');
  a.cmpImm(2);
  farBeq('sh_hunt');
  a.cmpImm(3);
  farBeq('sh_friendly');
  a.jmp('sh_normal');

  a.label('sh_friendly');
  // FRIENDLY shares the passive calm movement and suppresses the queued
  // $0Exx contact battle at FieldEventStart (see eventHook).
  a.label('sh_passive');
  a.emit(0xa5, 0xca); // LDA $CA (DP)
  a.cmpImm(0xf3);
  a.beq('sh_passiveEvent');
  a.cmpImm(0xf4);
  farBne('sh_normal');
  a.label('sh_passiveEvent');
  a.jsr('sh_eventHigh');
  a.cmpImm(0x0e);
  a.beq('sh_passiveCalm');
  a.cmpImm(0x03);
  farBne('sh_normal');
  a.jsr('sh_eventLow');
  a.cmpImm(0x5b);
  farBne('sh_normal');
  a.label('sh_passiveCalm');
  a.jml(0x01c7cc);

  a.label('sh_hunt');
  a.emit(0xa5, 0xca); // LDA $CA (DP)
  a.cmpImm(0xf0);
  farBcc('sh_normal');
  a.cmpImm(0xf4);
  farBcs('sh_normal');
  a.jsr('sh_eventHigh');
  a.cmpImm(0x0e);
  farBne('sh_normal');
  a.jml(0x01c81d);

  // sh_eventHigh/sh_eventLow: A = the high/low event byte at $7E:147D/147C + 2*slot
  // (slot in $CE), X preserved. Passive mode calms both $0E combat symbols and
  // the dragon-quest $035B talk symbols, whose explicit $F3 path can chase.
  a.label('sh_eventHigh');
  a.emit(0xda); // PHX
  a.emit(0xa6, 0xce); // LDX $CE
  a.emit(0xc2, 0x20); // REP #$20
  a.emit(0x8a); // TXA
  a.emit(0x0a); // ASL A
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(0x7e147d);
  a.emit(0xfa); // PLX
  a.emit(0x60);

  a.label('sh_eventLow');
  a.emit(0xda); // PHX
  a.emit(0xa6, 0xce); // LDX $CE
  a.emit(0xc2, 0x20); // REP #$20
  a.emit(0x8a); // TXA
  a.emit(0x0a); // ASL A
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLongX(0x7e147c);
  a.emit(0xfa); // PLX
  a.emit(0x60);

  a.label('sh_normal');
  a.emit(0xa5, 0xca); // LDA $CA (DP)
  a.cmpImm(0xf0); // CMP #$F0
  a.jml(0x01c79b);

  // FieldEventStart ($01:C1AD) enters before REP #$20; LDA $F0 (source C2 20 A5 F0).
  // FRIENDLY cancels a queued $0Exx contact battle by clearing the run/delay
  // bytes at $7E:18F6-$18F7 and the frame-mode word at $7E:180A before the
  // event runner reaches FieldEventRun. Every other path replays the displaced
  // instructions and resumes at $01:C1B1. Recorded-tile and A-button events
  // have high bytes $09/$0A/$0C, not $0E, so scripted triggers stay intact.
  a.label('eventHook');
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLong(SCRATCH.toggleInit);
  a.cmpImm(0xa5);
  farBne('eh_replay');
  a.ldaLong(SCRATCH.symbolAggro);
  a.cmpImm(3);
  farBne('eh_replay');
  a.ldaLong(0x7e18f1); // pendingFieldCommand high byte
  a.cmpImm(0x0e);
  farBne('eh_replay');
  // FRIENDLY contact: save the current talk-window style, test whether the
  // player initiated the contact ($F6 bit 6: NpcTouchEventCheck sets $C1 for
  // a bump or A press; NpcLeaderTileCheck sets $81 when a symbol walks into
  // the party), and clear the queued battle in either case. Only a player
  // bump or A press falls through to the quote; NPC-initiated contact returns
  // silently. Save P before REP #$20/#$10 so the caller's widths are restored.
  a.emit(0x08); // PHP
  a.ldaLong(0x15fa);
  a.staLong(SCRATCH.talkStyle); // saved style to restore after the quote
  a.ldaLong(0x7e18f6); // fieldCommandRun (bit 6 = player-initiated)
  a.andImm(0x40);
  a.cmpImm(0x40); // carry set when bit 6 is set
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaImm16(0x0000);
  a.staLong(0x7e18f6); // clear fieldCommandRun and fieldCommandDelay
  a.staLong(0x7e180a); // clear fieldFrameMode
  a.emit(0xb0, 0x03); // BCS +3: player-initiated falls through; else far JMP
  a.jmp('eh_silent'); // NPC walked into the party: no quote, no battle
  a.emit(0xe2, 0x20); // SEP #$20 (8-bit coordinates for the style match)
  a.emit(0xc2, 0x10); // REP #$10 (16-bit X index)
  // Match FieldNpcEventStart's four window styles: party below the symbol 0,
  // left 1, above 2, right 3. Index the NPC Y:X word at $7E:1127 + 2*slot.
  a.ldaLong(0x7e15f9); // eventNpc slot
  a.emit(0x0a); // ASL A (slot * 2)
  a.emit(0xaa); // TAX
  a.ldaLong(0x7e100c); // partyY
  a.emit(0x48); // PHA (8-bit M: partyY is at 2,S after the partyX push)
  a.ldaLong(0x7e100b); // partyX
  a.emit(0x48); // PHA (8-bit M: partyX is at 1,S; SP points below the last push)
  a.ldaLongX(0x7e1128); // npcY
  a.emit(0xc3, 0x02); // CMP 2,S (partyY)
  a.bcc('eh_style0'); // npcY < partyY: party below
  a.bne('eh_style2'); // npcY > partyY: party above
  a.ldaLongX(0x7e1127); // same row: npcX
  a.emit(0xc3, 0x01); // CMP 1,S (partyX)
  a.bcc('eh_style3'); // npcX < partyX: party right
  a.ldaImm(1); // npcX >= partyX: party left
  a.bra('eh_styleDone');
  a.label('eh_style0');
  a.ldaImm(0);
  a.bra('eh_styleDone');
  a.label('eh_style2');
  a.ldaImm(2);
  a.bra('eh_styleDone');
  a.label('eh_style3');
  a.ldaImm(3);
  a.label('eh_styleDone');
  a.staLong(0x15fa); // set the vanilla talk-window style
  a.emit(0x68, 0x68); // PLA; PLA: discard saved partyX/partyY
  // Resolve the triggering NPC's visible sprite class at runtime: slot from
  // $7E:15F9, graphics block from $7E:145D+slot, Alt flag from $7E:143E+slot
  // bit 7, and the map tileset byte offset from $7E:182C (field direct page
  // is D=$1800, so !D_tilesetOffset $2C is D+$2C = $182C; objectSet * $30).
  // Table index = tilesetOffset + block * 2 + alt (32 sets x 24 blocks x 2).
  const quoteFallbackId = STREAM_IDS.talkQuoteBase + MONSTER_FAMILIES_REFERENCE.spriteClasses.length;
  a.emit(0xc2, 0x20); // REP #$20 (16-bit A/X/Y)
  a.ldaLong(0x7e15f9); // eventNpc slot
  a.andImm16(0x00ff);
  a.emit(0xaa); // TAX
  a.ldaLongX(0x7e145d); // NPC graphics byte; low byte = $145D + slot
  a.andImm16(0x001f); // graphics block
  a.cmpImm16(0x0018); // blocks $18+ use single_tile_blocks: fallback quote
  a.bcs('eh_quoteFallback');
  a.emit(0x0a); // ASL A: block * 2
  a.emit(0xa8); // TAY
  a.ldaLongX(0x7e143e); // facing/move byte; bit 7 selects the Alt sprite
  a.andImm16(0x0080);
  a.beq('eh_quoteNoAlt');
  a.emit(0xc8); // INY: alt = 1
  a.label('eh_quoteNoAlt');
  a.emit(0x98); // TYA: block * 2 + alt
  a.emit(0x18); // CLC
  a.adcLong(0x182c); // add current map tilesetOffset (D=$1800, DP $2C)
  a.emit(0xaa); // TAX
  a.ldaLongX(LAYOUT.talkQuoteCpu); // low byte = stream id 0x88 + sprite class
  a.andImm16(0x00ff);
  a.bra('eh_quoteStream');
  a.label('eh_quoteFallback');
  a.ldaImm16(quoteFallbackId);
  a.label('eh_quoteStream');
  a.emit(0x09, 0x00, 0x04); // ORA #$0400 -> RunTextStream X value 0x04xx
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20 (match FieldEventStart's $0Exx return)
  a.jsr('eh_sayQuote');
  a.ldaLong(SCRATCH.talkStyle);
  a.staLong(0x15fa); // restore pre-quote window style
  a.emit(0x28); // PLP (restore M=8 and the caller's X/Y width)
  // The hook was entered with JML, so PBR is still $28. Jump through bank
  // $01's FieldNoOp2 RTS so the caller's JSR return resumes in bank $01.
  a.jml(0x01c2a3);
  a.label('eh_silent');
  a.emit(0x28); // PLP (restore original widths; M is 16 after the clear)
  a.jml(0x01c2a3);

  // X: RunTextStream system-stream number (0x0488-0x048F). Preserve DP/DB
  // around the field text stream, keep the caller-set window style $15FA, and
  // hold field run flag bit 5 while TextWaitButton keeps the field alive.
  a.label('eh_sayQuote');
  a.emit(0x8b); // PHB
  a.emit(0x0b); // PHD
  a.ldaImm(0x20);
  a.emit(0x0c, 0x80, 0x18); // TSB $1880 (fieldRunFlags bit 5)
  a.ldyImm(0x0000); // LDY #$0000 (16-bit Y)
  a.jsl(0x00980c); // RunTextStream_Far
  a.ldaImm(0x20);
  a.emit(0x1c, 0x80, 0x18); // TRB $1880
  a.emit(0x2b); // PLD
  a.emit(0xab); // PLB
  a.emit(0x60); // RTS
  a.label('eh_replay');
  a.emit(0xc2, 0x20); // REP #$20
  a.emit(0xa5, 0xf0); // LDA $F0 (DP)
  a.jml(0x01c1b1);

  return {
    data: a.resolve(),
    walkHookOffset: a.labels.get('walkHook'),
    symbolHookOffset: a.labels.get('symbolHook'),
    eventHookOffset: a.labels.get('eventHook')
  };
}

// SYS 0x09 mode 0x09: Battle Rank digit editor, world-state check and
// deliberate world-state reset. The screen runs in the bank-$28 tail at
// $28:D300 so the handler and earlier blocks keep their gaps.
// State lives at $7F:E865-$7F:E87A: working decimal digits (thousands to
// ones), active digit, old/new stage from the world check or reset,
// check/reset marker, derived formation tier and the Y-reset replay temps.
// The editor clamps 0-9998; rank 9999 must never be written because stage
// 32's next threshold is 9999 and would advance past the 34-entry
// stage-record table. A saves the rank only; X saves and runs event script
// $16 through JSL $00:8021 without reloading the field; Y saves the working
// rank, sets $7E:10F5 directly to the stage implied by that rank, and
// rebuilds the 96 rank-stage nibbles at $7E:10BD-$10EC from the real
// $1C:F0A0 records while preserving non-rank sticky flags.
export function buildBattleRank(handlerProgram) {
  const a = new Asm(LAYOUT.battleRankCpu);
  let skipId = 0;
  const helperCpu = (name) => {
    const pos = handlerProgram.labels.get(name);
    if (pos === undefined) throw new Error(`Battle Rank needs handler label ${name}`);
    return handlerProgram.baseCpu + pos;
  };
  const farBne = (label) => {
    a.beq(`battle_skip_${skipId++}`);
    a.jmp(label);
    a.label(`battle_skip_${skipId - 1}`);
  };
  const farBeq = (label) => {
    a.bne(`battle_skip_${skipId++}`);
    a.jmp(label);
    a.label(`battle_skip_${skipId - 1}`);
  };
  const farBcc = (label) => {
    a.bcs(`battle_skip_${skipId++}`);
    a.jmp(label);
    a.label(`battle_skip_${skipId - 1}`);
  };
  const farBcs = (label) => {
    a.bcc(`battle_skip_${skipId++}`);
    a.jmp(label);
    a.label(`battle_skip_${skipId - 1}`);
  };
  const emitSetCursor = (row, col) => {
    a.ldaImm(col);
    a.staLong(0x1607);
    a.ldaImm(row);
    a.staLong(0x1608);
  };
  const emitChars = (str) => {
    for (const ch of str) {
      a.ldaImm(glyph(ch));
      a.jsr('brPutChar');
    }
  };
  const emitStringAt = (row, col, str) => {
    emitSetCursor(row, col);
    emitChars(str);
  };
  const emitLabel = (cell) => emitStringAt(cell.row, cell.col, cell.text);
  const emitInc = (addr) => {
    a.ldaLong(addr);
    a.emit(0x1a);
    a.staLong(addr);
  };
  const BR_DIGITS = [SCRATCH.battleD0, SCRATCH.battleD1, SCRATCH.battleD2, SCRATCH.battleD3];
  const TIER_THRESHOLDS = [0, 40, 84, 132, 184, 240, 300, 364, 432, 504, 580, 660, 744, 832, 924, 1020];

  // Entry at +0x000: the SYS 0x09 mode 0x09 JML lands here.
  a.jmp('brStart');

  a.label('brStart');
  a.jsr('brSaveTextState');
  a.ldaLong(0x1296);
  a.staLong(SCRATCH.textAttr);
  // Load the live rank and clamp an out-of-range value to 9998 before
  // decomposing it into the four editable decimal digits.
  a.ldaLong(0x7e1125);
  a.staLong(SCRATCH.tmp0);
  a.ldaLong(0x7e1126);
  a.staLong(SCRATCH.tmp1);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp0);
  a.cmpImm16(9999);
  a.bcc('br_rank_ok');
  a.ldaImm16(9998);
  a.staLong(SCRATCH.tmp0);
  a.label('br_rank_ok');
  a.emit(0xe2, 0x20); // SEP #$20
  for (const [div, digit] of [[1000, BR_DIGITS[0]], [100, BR_DIGITS[1]], [10, BR_DIGITS[2]]]) {
    a.ldaImm(0);
    a.staLong(digit);
    a.label(`br_dec_${div}_loop`);
    a.emit(0xc2, 0x20);
    a.ldaLong(SCRATCH.tmp0);
    a.cmpImm16(div);
    a.bcc(`br_dec_${div}_done16`);
    a.emit(0x38); // SEC
    a.sbcImm16(div);
    a.staLong(SCRATCH.tmp0);
    a.emit(0xe2, 0x20);
    emitInc(digit);
    a.bra(`br_dec_${div}_loop`);
    a.label(`br_dec_${div}_done16`);
    a.emit(0xe2, 0x20);
  }
  a.ldaLong(SCRATCH.tmp0);
  a.staLong(BR_DIGITS[3]);
  a.ldaImm(3); // start on the ones digit
  a.staLong(SCRATCH.battleDigit);
  a.ldaImm(0);
  a.staLong(SCRATCH.battleCheckRan);
  a.staLong(SCRATCH.battleOldStage);
  a.staLong(SCRATCH.battleNewStage);
  a.jsr('brInitPrevJoy');

  a.label('brLoop');
  a.jsr('drawBattleRank');
  a.jsr('brWaitInput');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80); // A save
  farBne('brConfirm');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80); // B back
  farBne('brCancel');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x40); // X save + world check
  farBne('brWorldCheck');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x40); // Y save + world reset
  farBne('brWorldReset');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x02); // Left
  farBne('brLeft');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x01); // Right
  farBne('brRight');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08); // Up
  farBne('brUp');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04); // Down
  farBne('brDown');
  a.jmp('brLoop');

  a.label('brConfirm');
  a.jsr('brSaveDigits');
  a.ldaImm(0);
  a.staLong(0x1614);
  a.staLong(0x1615);
  a.jmp('brFinish');

  a.label('brCancel');
  a.ldaImm(0);
  a.staLong(0x1614);
  a.ldaImm(0xff);
  a.staLong(0x1615);
  a.jmp('brFinish');

  a.label('brWorldCheck');
  a.jsr('brSaveDigits');
  a.ldaLong(0x7e10f5);
  a.staLong(SCRATCH.battleOldStage);
  a.ldaImm(0x16); // event script 0x16 -> event_script_2nd_08
  a.jsl(0x008021); // EventScriptRun_Bank00
  a.ldaLong(0x7e10f5);
  a.staLong(SCRATCH.battleNewStage);
  a.ldaImm(1);
  a.staLong(SCRATCH.battleCheckRan);
  a.jmp('brLoop');

  // Y world-state reset: save the working rank, set $7E:10F5 directly to
  // the threshold-implied stage, and rebuild the 96 nibbles at $7E:10BD-
  // $7E:10EC from the real $1C:F0A0 records. Non-rank sticky values (current
  // != 0 and != the canonical live-stage value) are left untouched.
  a.label('brWorldReset');
  a.jsr('brSaveDigits');
  a.ldaLong(0x7e10f5);
  a.staLong(SCRATCH.battleOldStage);
  a.cmpImm(32);
  a.bcc('br_reset_src_ok');
  a.ldaImm(32);
  a.label('br_reset_src_ok');
  a.staLong(SCRATCH.battleResetSource);
  a.jsr('brComputeTargetStage');
  a.staLong(SCRATCH.battleResetTarget);
  a.staLong(SCRATCH.battleNewStage);
  a.ldaImm(0);
  a.staLong(SCRATCH.battleResetIndex);
  a.staLong(SCRATCH.battleResetIndexHi);
  a.staLong(SCRATCH.battleResetByteIdxHi);
  a.label('br_reset_loop');
  // current nibble at $7E:10BD + index / 2
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.battleResetIndex);
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLong(SCRATCH.battleResetIndex);
  a.emit(0x4a); // LSR A
  a.staLong(SCRATCH.battleResetByteIdx);
  a.emit(0xc2, 0x20);
  a.ldaLong(SCRATCH.battleResetByteIdx);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.ldaLongX(0x7e10bd);
  a.staLong(SCRATCH.battleResetByte);
  a.ldaLong(SCRATCH.battleResetIndex);
  a.andImm(1);
  farBne('br_reset_cur_low');
  a.ldaLong(SCRATCH.battleResetByte);
  a.emit(0x4a, 0x4a, 0x4a, 0x4a);
  a.jmp('br_reset_cur_have');
  a.label('br_reset_cur_low');
  a.ldaLong(SCRATCH.battleResetByte);
  a.andImm(0x0f);
  a.label('br_reset_cur_have');
  a.staLong(SCRATCH.battleResetCur);
  // canonical live-stage value for this nibble
  a.emit(0xc2, 0x20);
  a.ldaLong(SCRATCH.battleResetIndex);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.ldaLong(SCRATCH.battleResetSource);
  a.jsr('brCanonNibble');
  a.staLong(SCRATCH.battleResetCurCanon);
  a.ldaLong(SCRATCH.battleResetCur);
  farBeq('br_reset_rebuild');
  a.cmpLong(SCRATCH.battleResetCurCanon);
  farBeq('br_reset_rebuild');
  a.jmp('br_reset_next');
  a.label('br_reset_rebuild');
  a.emit(0xc2, 0x20);
  a.ldaLong(SCRATCH.battleResetIndex);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.ldaLong(SCRATCH.battleResetTarget);
  a.jsr('brCanonNibble');
  a.staLong(SCRATCH.battleResetNew);
  a.cmpLong(SCRATCH.battleResetCur);
  farBeq('br_reset_next');
  a.emit(0xc2, 0x20);
  a.ldaLong(SCRATCH.battleResetByteIdx);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.ldaLongX(0x7e10bd);
  a.staLong(SCRATCH.battleResetByte);
  a.ldaLong(SCRATCH.battleResetIndex);
  a.andImm(1);
  farBne('br_reset_write_low');
  a.ldaLong(SCRATCH.battleResetByte);
  a.andImm(0x0f);
  a.staLong(SCRATCH.battleResetByte);
  a.ldaLong(SCRATCH.battleResetNew);
  a.emit(0x0a, 0x0a, 0x0a, 0x0a);
  a.oraLong(SCRATCH.battleResetByte);
  a.staLong(SCRATCH.battleResetByte);
  a.jmp('br_reset_write_store');
  a.label('br_reset_write_low');
  a.ldaLong(SCRATCH.battleResetByte);
  a.andImm(0xf0);
  a.staLong(SCRATCH.battleResetByte);
  a.ldaLong(SCRATCH.battleResetNew);
  a.andImm(0x0f);
  a.oraLong(SCRATCH.battleResetByte);
  a.staLong(SCRATCH.battleResetByte);
  a.label('br_reset_write_store');
  a.emit(0xc2, 0x20);
  a.ldaLong(SCRATCH.battleResetByteIdx);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.ldaLong(SCRATCH.battleResetByte);
  a.staLongX(0x7e10bd);
  a.label('br_reset_next');
  a.ldaLong(SCRATCH.battleResetIndex);
  a.emit(0x1a); // INC A
  a.staLong(SCRATCH.battleResetIndex);
  a.cmpImm(96);
  farBcc('br_reset_loop');
  a.ldaLong(SCRATCH.battleResetTarget);
  a.staLong(0x7e10f5);
  a.ldaImm(1);
  a.staLong(0x7e10bc);
  a.ldaImm(2);
  a.staLong(SCRATCH.battleCheckRan);
  a.jmp('brLoop');

  // Target stage for the live rank: stage 0-32 from the threshold words at
  // $09:BC60. Stops at 32 even if a corrupted rank word would exceed 9998.
  a.label('brComputeTargetStage');
  a.ldaImm(0);
  a.staLong(SCRATCH.battleResetCount);
  a.ldxImm(0);
  a.label('br_cts_loop');
  a.emit(0xbf, 0x60, 0xbc, 0x09); // LDA $09:BC60,X (threshold low)
  a.staLong(SCRATCH.tmp0);
  a.emit(0xbf, 0x61, 0xbc, 0x09); // LDA $09:BC61,X (threshold high)
  a.staLong(SCRATCH.tmp1);
  a.ldaLong(0x7e1126);
  a.cmpLong(SCRATCH.tmp1);
  farBcc('br_cts_stop');
  farBne('br_cts_advance');
  a.ldaLong(0x7e1125);
  a.cmpLong(SCRATCH.tmp0);
  farBcc('br_cts_stop');
  a.label('br_cts_advance');
  a.ldaLong(SCRATCH.battleResetCount);
  a.emit(0x1a); // INC A
  a.staLong(SCRATCH.battleResetCount);
  a.cmpImm(32);
  farBcs('br_cts_stop');
  a.emit(0xe8, 0xe8); // INX twice
  a.jmp('br_cts_loop');
  a.label('br_cts_stop');
  a.ldaLong(SCRATCH.battleResetCount);
  a.emit(0x60);

  // A = canonical nibble value for nibble index X (0..95) after applying
  // stages 1..A from a zero base using event_rank_stage_nibble's exact rules.
  a.label('brCanonNibble');
  a.staLong(SCRATCH.battleResetCount);
  a.emit(0x8a); // TXA (low byte of nibble index)
  a.staLong(SCRATCH.battleResetIndex);
  a.andImm(1);
  a.staLong(SCRATCH.battleResetParity);
  a.ldaLong(SCRATCH.battleResetIndex);
  a.emit(0x4a); // LSR A
  a.staLong(SCRATCH.battleResetByteIdx);
  a.ldaImm(0);
  a.staLong(SCRATCH.battleResetByteIdxHi);
  a.ldaLong(SCRATCH.battleResetCount);
  farBeq('br_cn_zero');
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.battleResetByteIdx);
  a.emit(0x18); // CLC
  a.emit(0x69, 0x30, 0x00); // ADC #$0030 (record 1 byte offset + 48)
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaImm(0);
  a.staLong(SCRATCH.battleResetVal);
  a.label('br_cn_loop');
  a.ldaLongX(0x1cf0a0); // LDA $1C:F0A0,X
  a.staLong(SCRATCH.tmp2);
  a.ldaLong(SCRATCH.battleResetParity);
  farBne('br_cn_low');
  a.ldaLong(SCRATCH.tmp2);
  a.emit(0x4a, 0x4a, 0x4a, 0x4a);
  a.jmp('br_cn_have');
  a.label('br_cn_low');
  a.ldaLong(SCRATCH.tmp2);
  a.andImm(0x0f);
  a.label('br_cn_have');
  a.staLong(SCRATCH.battleResetNew);
  a.cmpImm(0x0f);
  farBeq('br_cn_next');
  a.ldaLong(SCRATCH.battleResetVal);
  a.cmpImm(0x0d);
  farBcs('br_cn_next');
  a.ldaLong(SCRATCH.battleResetIndex);
  a.cmpImm(16);
  farBcc('br_cn_special');
  a.cmpImm(80);
  farBcs('br_cn_special');
  a.ldaLong(SCRATCH.battleResetNew);
  a.cmpImm(0x0e);
  farBeq('br_cn_up');
  a.cmpLong(SCRATCH.battleResetVal);
  farBcc('br_cn_next');
  a.staLong(SCRATCH.battleResetVal);
  a.jmp('br_cn_next');
  a.label('br_cn_up');
  a.ldaLong(SCRATCH.battleResetVal);
  a.emit(0x1a); // INC A
  a.staLong(SCRATCH.battleResetVal);
  a.jmp('br_cn_next');
  a.label('br_cn_special');
  a.ldaLong(SCRATCH.battleResetNew);
  a.staLong(SCRATCH.battleResetVal);
  a.label('br_cn_next');
  a.emit(0xc2, 0x20);
  a.emit(0x8a); // TXA (16-bit X)
  a.emit(0x18);
  a.emit(0x69, 0x30, 0x00);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.ldaLong(SCRATCH.battleResetCount);
  a.emit(0x3a); // DEC A
  a.staLong(SCRATCH.battleResetCount);
  farBne('br_cn_loop');
  a.ldaLong(SCRATCH.battleResetVal);
  a.emit(0x60);
  a.label('br_cn_zero');
  a.ldaImm(0);
  a.emit(0x60);

  a.label('brFinish');
  a.jsr('brRestoreTextState');
  a.jml(helperCpu('exitHandlerClearTriggers'));

  a.label('brLeft');
  a.ldaLong(SCRATCH.battleDigit);
  a.bne('br_left_dec');
  a.ldaImm(3);
  a.bra('br_left_store');
  a.label('br_left_dec');
  a.emit(0x3a); // DEC A
  a.label('br_left_store');
  a.staLong(SCRATCH.battleDigit);
  a.jmp('brLoop');

  a.label('brRight');
  a.ldaLong(SCRATCH.battleDigit);
  a.emit(0x1a); // INC A
  a.cmpImm(4);
  a.bcc('br_right_store');
  a.ldaImm(0);
  a.label('br_right_store');
  a.staLong(SCRATCH.battleDigit);
  a.jmp('brLoop');

  a.label('brUp');
  a.ldaLong(SCRATCH.battleDigit);
  for (let i = 0; i < 4; i += 1) {
    a.cmpImm(i);
    farBeq(`br_up_${i}`);
  }
  a.jmp('brLoop');

  a.label('brDown');
  a.ldaLong(SCRATCH.battleDigit);
  for (let i = 0; i < 4; i += 1) {
    a.cmpImm(i);
    farBeq(`br_down_${i}`);
  }
  a.jmp('brLoop');

  const simpleDigit = (id, addr) => {
    a.label(`br_up_${id}`);
    a.ldaLong(addr);
    a.cmpImm(9);
    a.bne(`br_up_${id}_inc`);
    a.ldaImm(0);
    a.bra(`br_up_${id}_store`);
    a.label(`br_up_${id}_inc`);
    a.emit(0x1a);
    a.label(`br_up_${id}_store`);
    a.staLong(addr);
    a.jmp('brAfterChange');
    a.label(`br_down_${id}`);
    a.ldaLong(addr);
    a.bne(`br_down_${id}_dec`);
    a.ldaImm(9);
    a.bra(`br_down_${id}_store`);
    a.label(`br_down_${id}_dec`);
    a.emit(0x3a);
    a.label(`br_down_${id}_store`);
    a.staLong(addr);
    a.jmp('brAfterChange');
  };
  simpleDigit(0, BR_DIGITS[0]);
  simpleDigit(1, BR_DIGITS[1]);
  simpleDigit(2, BR_DIGITS[2]);

  // Ones digit cycles 0-8 at 999x and 0-9 otherwise; upper-digit changes that
  // would form 9999 clamp back to 9998 in brAfterChange.
  a.label('brMaxOnes');
  a.ldaImm(9);
  a.staLong(SCRATCH.tmp2);
  a.ldaLong(BR_DIGITS[0]);
  a.cmpImm(9);
  a.bne('br_mo_done');
  a.ldaLong(BR_DIGITS[1]);
  a.cmpImm(9);
  a.bne('br_mo_done');
  a.ldaLong(BR_DIGITS[2]);
  a.cmpImm(9);
  a.bne('br_mo_done');
  a.ldaImm(8);
  a.staLong(SCRATCH.tmp2);
  a.label('br_mo_done');
  a.emit(0x60);

  a.label('br_up_3');
  a.jsr('brMaxOnes');
  a.ldaLong(BR_DIGITS[3]);
  a.cmpLong(SCRATCH.tmp2);
  a.bne('br_up_3_inc');
  a.ldaImm(0);
  a.bra('br_up_3_store');
  a.label('br_up_3_inc');
  a.emit(0x1a);
  a.label('br_up_3_store');
  a.staLong(BR_DIGITS[3]);
  a.jmp('brAfterChange');

  a.label('br_down_3');
  a.jsr('brMaxOnes');
  a.ldaLong(BR_DIGITS[3]);
  a.bne('br_down_3_dec');
  a.ldaLong(SCRATCH.tmp2);
  a.bra('br_down_3_store');
  a.label('br_down_3_dec');
  a.emit(0x3a);
  a.label('br_down_3_store');
  a.staLong(BR_DIGITS[3]);
  a.jmp('brAfterChange');

  a.label('brAfterChange');
  a.ldaLong(BR_DIGITS[0]);
  a.cmpImm(9);
  a.bne('br_clamp_done');
  a.ldaLong(BR_DIGITS[1]);
  a.cmpImm(9);
  a.bne('br_clamp_done');
  a.ldaLong(BR_DIGITS[2]);
  a.cmpImm(9);
  a.bne('br_clamp_done');
  a.ldaLong(BR_DIGITS[3]);
  a.cmpImm(9);
  a.bne('br_clamp_done');
  a.ldaImm(8);
  a.staLong(BR_DIGITS[3]);
  a.label('br_clamp_done');
  a.jmp('brLoop');

  // Assemble the four working digits into the live rank word.
  a.label('brSaveDigits');
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp0);
  a.staLong(SCRATCH.tmp1);
  for (const addr of BR_DIGITS) {
    a.ldaLong(addr);
    a.jsr('brAppendDigit');
  }
  a.ldaLong(SCRATCH.tmp0);
  a.staLong(0x7e1125);
  a.ldaLong(SCRATCH.tmp1);
  a.staLong(0x7e1126);
  a.emit(0x60);

  // brAppendDigit: A = digit 0..9; tmp0/tmp1 = tmp0/tmp1 * 10 + digit.
  a.label('brAppendDigit');
  a.staLong(SCRATCH.origLo);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp0);
  a.staLong(SCRATCH.tmp2);
  a.emit(0x0a, 0x0a, 0x0a); // ASL x3 -> *8
  a.staLong(SCRATCH.tmp0);
  a.ldaLong(SCRATCH.tmp2);
  a.emit(0x0a); // ASL -> *2
  a.emit(0x18); // CLC
  a.adcLong(SCRATCH.tmp0);
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe2, 0x20); // SEP #$20
  a.ldaLong(SCRATCH.origLo);
  a.staLong(SCRATCH.tmp2);
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp3);
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp0);
  a.emit(0x18);
  a.adcLong(SCRATCH.tmp2);
  a.staLong(SCRATCH.tmp0);
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0x60);

  // Derived formation tier from the working digits (before saving) and
  // formation_value_thresholds.
  a.label('brComputeTier');
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp0);
  a.staLong(SCRATCH.tmp1);
  for (const addr of BR_DIGITS) {
    a.ldaLong(addr);
    a.jsr('brAppendDigit');
  }
  a.emit(0xc2, 0x20); // REP #$20
  a.ldaLong(SCRATCH.tmp0);
  a.ldyImm(0);
  for (let i = 1; i < TIER_THRESHOLDS.length; i += 1) {
    a.cmpImm16(TIER_THRESHOLDS[i]);
    a.bcc(`br_tier_skip_${i}`);
    a.ldyImm(i);
    a.label(`br_tier_skip_${i}`);
  }
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0x98); // TYA
  a.staLong(SCRATCH.battleTier);
  a.emit(0x60);

  // A = stage byte -> two decimal digits, clamped to the stage-32 maximum.
  a.label('brPrintStage2');
  a.cmpImm(32);
  a.bcc('br_stage_ok');
  a.ldaImm(32);
  a.label('br_stage_ok');
  a.label('brPrint2Dec');
  a.staLong(SCRATCH.tmp2);
  a.ldaImm(0);
  a.staLong(SCRATCH.tmp3);
  a.label('br_p2_loop');
  a.ldaLong(SCRATCH.tmp2);
  a.cmpImm(10);
  a.bcc('br_p2_done');
  a.emit(0x38);
  a.sbcImm(10);
  a.staLong(SCRATCH.tmp2);
  a.ldaLong(SCRATCH.tmp3);
  a.emit(0x1a);
  a.staLong(SCRATCH.tmp3);
  a.bra('br_p2_loop');
  a.label('br_p2_done');
  a.ldaLong(SCRATCH.tmp3);
  a.jsr('brPutDigit');
  a.ldaLong(SCRATCH.tmp2);
  a.jsr('brPutDigit');
  a.emit(0x60);

  a.label('drawBattleRank');
  const rank = MENU_LAYOUT.screens.battleRank;
  a.jsr('brBeginOverlayDraw');
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);
  emitLabel(rank.labels.title);
  emitLabel(rank.labels.subtitle);
  emitLabel(rank.labels.rankPrefix);
  BR_DIGITS.forEach((addr, index) => {
    a.ldaLong(SCRATCH.textAttr);
    a.staLong(0x1296);
    a.ldaLong(SCRATCH.battleDigit);
    a.cmpImm(index);
    a.bne(`br_draw_plain_${index}`);
    a.ldaImm(0x24);
    a.staLong(0x1296);
    a.label(`br_draw_plain_${index}`);
    a.ldaLong(addr);
    a.jsr('brPutDigit');
  });
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);

  emitLabel(rank.labels.stagePrefix);
  a.ldaLong(0x7e10f5);
  a.cmpImm(32);
  a.bcs('br_draw_stage_max');
  a.jsr('brPrintStage2');
  emitChars(rank.strings.stageSuffix);
  a.bra('br_draw_stage_done');
  a.label('br_draw_stage_max');
  emitChars(rank.strings.stageMax);
  a.label('br_draw_stage_done');

  emitLabel(rank.labels.formationPrefix);
  a.jsr('brComputeTier');
  a.ldaLong(SCRATCH.battleTier);
  a.jsr('brPrint2Dec');
  emitChars(rank.strings.tierSuffix);

  emitSetCursor(rank.layout.statusRow, rank.layout.statusCol);
  a.ldaLong(SCRATCH.battleCheckRan);
  farBeq('br_draw_no_check');
  a.cmpImm(2);
  farBeq('br_draw_reset_status');
  emitChars(rank.strings.checkPrefix);
  a.jmp('br_draw_status_old_new');
  a.label('br_draw_reset_status');
  emitChars(rank.strings.resetPrefix);
  a.label('br_draw_status_old_new');
  a.ldaLong(SCRATCH.battleOldStage);
  a.jsr('brPrintStage2');
  emitChars(rank.strings.statusSeparator);
  a.ldaLong(SCRATCH.battleNewStage);
  a.jsr('brPrintStage2');
  a.jmp('br_draw_controls');
  a.label('br_draw_no_check');
  emitChars(rank.strings.checkNotRun);
  a.label('br_draw_controls');
  emitLabel(rank.labels.controlsDigit);
  emitLabel(rank.labels.controlsValue);
  emitLabel(rank.labels.controlsSaveCheck);
  emitLabel(rank.labels.controlsResetBack);
  emitLabel(rank.labels.controlsResetNote);
  a.jsr('brEndOverlayDraw');
  a.emit(0x60);

  // --- local text/overlay helpers (bank-$28 self-contained copies) ----------
  const savedFields = [0x121a, 0x121b, 0x129a, 0x1605, 0x1606, 0x1607, 0x1608, 0x160f];
  a.label('brSaveTextState');
  savedFields.forEach((addr, index) => {
    a.ldaLong(addr);
    a.staLong(SCRATCH.saved + index);
  });
  a.emit(0x60);

  a.label('brRestoreTextState');
  savedFields.forEach((addr, index) => {
    a.ldaLong(SCRATCH.saved + index);
    a.staLong(addr);
  });
  a.emit(0x60);

  a.label('brSetOverlayTextState');
  for (const addr of [0x121a, 0x121b, 0x129a, 0x160f]) {
    a.ldaImm(0x00);
    a.staLong(addr);
  }
  a.ldaImm(0x20);
  a.staLong(0x1605);
  a.staLong(0x1606);
  a.emit(0x60);

  a.label('brBeginOverlayDraw');
  a.jsr('brLayerClear');
  a.jsr('brSetOverlayTextState');
  a.emit(0x60);

  a.label('brEndOverlayDraw');
  a.jsr('brLayerUpload');
  a.emit(0x60);

  a.label('brLayerClear');
  a.emit(0xda); // PHX
  a.emit(0x5a); // PHY
  a.ldxImm(0x0b48);
  a.ldaLong(0x128c);
  a.beq('brlc_first');
  a.ldxImm(0x1348);
  a.label('brlc_first');
  a.jsr('brLayerFill');
  a.emit(0xc2, 0x20); // REP #$20
  a.emit(0x8a); // TXA
  a.emit(0x18); // CLC
  a.emit(0x69, 0x00, 0x10); // ADC #$1000
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20); // SEP #$20
  a.jsr('brLayerFill');
  a.emit(0x7a); // PLY
  a.emit(0xfa); // PLX
  a.emit(0x60);

  a.label('brLayerFill');
  a.ldaLong(0x1298);
  a.emit(0xc2, 0x20); // REP #$20
  a.emit(0x29, 0xff, 0x00); // AND #$00FF
  a.emit(0xeb); // XBA
  a.emit(0x09, 0xff, 0x00); // ORA #$00FF
  a.ldyImm(0x0400);
  a.label('brlf_loop');
  a.staLongX(0x7f0000);
  a.emit(0xe8);
  a.emit(0xe8);
  a.emit(0x88);
  a.bne('brlf_loop');
  a.emit(0xe2, 0x20); // SEP #$20
  a.emit(0x60);

  a.label('brLayerUpload');
  a.emit(0xda);
  a.emit(0x5a);
  a.ldaImm(0x80);
  a.emit(0x14, 0x04); // TRB $04
  a.ldxImm(0x5000);
  a.ldyImm(0x0b48);
  a.ldaLong(0x128c);
  a.beq('brlu_check0f');
  a.ldxImm(0x5400);
  a.ldyImm(0x1348);
  a.bra('brlu_first');
  a.label('brlu_check0f');
  a.ldaLong(0x120f);
  a.beq('brlu_first');
  a.ldxImm(0x4000);
  a.ldyImm(0x0b48);
  a.label('brlu_first');
  a.ldaImm(0xc0);
  a.emit(0x8d, 0xc8, 0x16);
  a.emit(0x8e, 0xc9, 0x16);
  a.ldaImm(0x01);
  a.emit(0x8d, 0x70, 0x43);
  a.ldaImm(0x18);
  a.emit(0x8d, 0x71, 0x43);
  a.emit(0x8c, 0x72, 0x43);
  a.ldaImm(0x7f);
  a.emit(0x8d, 0x74, 0x43);
  a.ldxImm(0x0800);
  a.emit(0x8e, 0x75, 0x43);
  a.ldaImm(0x80);
  a.emit(0x04, 0x04); // TSB $04
  a.jsl(0x008003);
  a.ldaImm(0x80);
  a.emit(0x14, 0x04); // TRB $04
  a.ldaLong(0x120f);
  a.beq('brlu_second');
  a.ldaLong(0x128c);
  a.bne('brlu_second');
  a.emit(0x7a);
  a.emit(0xfa);
  a.emit(0x60);
  a.label('brlu_second');
  a.ldxImm(0x5800);
  a.ldyImm(0x1b48);
  a.ldaLong(0x128c);
  a.beq('brlu_second_go');
  a.ldxImm(0x5c00);
  a.ldyImm(0x2348);
  a.label('brlu_second_go');
  a.ldaImm(0xc0);
  a.emit(0x8d, 0xc8, 0x16);
  a.emit(0x8e, 0xc9, 0x16);
  a.ldaImm(0x01);
  a.emit(0x8d, 0x70, 0x43);
  a.ldaImm(0x18);
  a.emit(0x8d, 0x71, 0x43);
  a.emit(0x8c, 0x72, 0x43);
  a.ldaImm(0x7f);
  a.emit(0x8d, 0x74, 0x43);
  a.ldxImm(0x0800);
  a.emit(0x8e, 0x75, 0x43);
  a.ldaImm(0x80);
  a.emit(0x04, 0x04);
  a.jsl(0x008003);
  a.emit(0x7a);
  a.emit(0xfa);
  a.emit(0x60);

  a.label('brWaitInput');
  a.jsl(0x008003);
  a.ldaLong(0x1200);
  a.staLong(SCRATCH.tmp4);
  a.ldaLong(0x1201);
  a.staLong(SCRATCH.tmp5);
  a.ldaLong(SCRATCH.prev0);
  a.eorImm(0xff);
  a.andLong(SCRATCH.tmp4);
  a.staLong(SCRATCH.edge0);
  a.ldaLong(SCRATCH.prev1);
  a.eorImm(0xff);
  a.andLong(SCRATCH.tmp5);
  a.staLong(SCRATCH.edge1);
  a.ldaLong(SCRATCH.tmp4);
  a.staLong(SCRATCH.prev0);
  a.ldaLong(SCRATCH.tmp5);
  a.staLong(SCRATCH.prev1);
  a.ldaLong(SCRATCH.edge0);
  a.oraLong(SCRATCH.edge1);
  a.beq('brWaitInput');
  a.emit(0x60);

  a.label('brInitPrevJoy');
  a.ldaLong(0x1200);
  a.staLong(SCRATCH.prev0);
  a.ldaLong(0x1201);
  a.staLong(SCRATCH.prev1);
  a.ldaImm(0x00);
  a.staLong(0x1202);
  a.staLong(0x1203);
  a.emit(0x60);

  a.label('brPutChar');
  a.emit(0xda);
  a.emit(0x48);
  a.emit(0xae, 0x07, 0x16);
  a.emit(0x86, 0x25);
  a.ldaLong(0x1226);
  a.emit(0x18);
  a.emit(0x65, 0x1b);
  a.emit(0xc2, 0x20);
  a.emit(0x29, 0x3f, 0x00);
  a.emit(0xeb);
  a.emit(0x4a);
  a.emit(0x4a);
  a.emit(0x85, 0x22);
  a.emit(0x29, 0x00, 0x08);
  a.emit(0x18);
  a.emit(0x65, 0x22);
  a.emit(0x85, 0x22);
  a.emit(0xe2, 0x20);
  a.emit(0xa5, 0x25);
  a.emit(0x18);
  a.emit(0x65, 0x1a);
  a.emit(0x29, 0x1f);
  a.emit(0x0a);
  a.emit(0x18);
  a.emit(0x65, 0x22);
  a.emit(0x85, 0x22);
  a.emit(0xa6, 0x22);
  a.emit(0x68);
  a.emit(0xda);
  a.emit(0xc2, 0x20);
  a.emit(0x29, 0xff, 0x00);
  a.emit(0x0a);
  a.emit(0xaa);
  a.ldaLongX(0x00009000);
  a.emit(0x85, 0x1c);
  a.emit(0xfa);
  a.emit(0xe2, 0x20);
  a.emit(0xa5, 0x1c);
  a.staLongX(0x7f0b48);
  a.emit(0xe8);
  a.emit(0xa5, 0x96);
  a.staLongX(0x7f0b48);
  a.emit(0xa5, 0x1d);
  a.beq('brpc_noMark');
  a.emit(0xca);
  a.emit(0x48);
  a.emit(0xc2, 0x20);
  a.emit(0x8a);
  a.emit(0x29, 0x00, 0x08);
  a.emit(0x85, 0x1c);
  a.emit(0x8a);
  a.emit(0x29, 0xff, 0x17);
  a.emit(0x38);
  a.emit(0xe9, 0x40, 0x00);
  a.emit(0x29, 0xff, 0x17);
  a.emit(0x05, 0x1c);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.emit(0x68);
  a.emit(0x18);
  a.emit(0x69, 0xf3);
  a.staLongX(0x7f0b48);
  a.emit(0xe8);
  a.emit(0xa5, 0x96);
  a.staLongX(0x7f0b48);
  a.label('brpc_noMark');
  a.ldaLong(0x1607);
  a.emit(0x1a);
  a.staLong(0x1607);
  a.cmpLong(0x1605);
  a.bcc('brpc_advDone');
  a.ldaImm(0x00);
  a.staLong(0x1607);
  a.ldaLong(0x1608);
  a.emit(0x1a);
  a.emit(0x1a);
  a.andImm(0x3f);
  a.staLong(0x1608);
  a.ldaLong(0x160f);
  a.cmpLong(0x1606);
  a.bcs('brpc_advDone');
  a.emit(0x1a);
  a.emit(0x1a);
  a.staLong(0x160f);
  a.label('brpc_advDone');
  a.emit(0xfa);
  a.emit(0x60);

  a.label('brPutDigit');
  a.emit(0x18);
  a.adcImm(0x80);
  a.jsr('brPutChar');
  a.emit(0x60);

  return { data: a.resolve() };
}

export function buildWorldUnlocks(handlerProgram, worldData) {
  const a = new Asm(LAYOUT.worldCpu);
  const D = WORLD_DATA_LAYOUT;
  const D_BASE = LAYOUT.worldDataCpu;
  const S = worldData.staticOffsets;
  let skipId = 0;
  const helperCpu = (name) => {
    const pos = handlerProgram.labels.get(name);
    if (pos === undefined) throw new Error(`World Unlocks needs handler label ${name}`);
    return handlerProgram.baseCpu + pos;
  };
  const farBne = (label) => {
    a.beq(`world_skip_${skipId++}`);
    a.jmp(label);
    a.label(`world_skip_${skipId - 1}`);
  };
  const farBeq = (label) => {
    a.bne(`world_skip_${skipId++}`);
    a.jmp(label);
    a.label(`world_skip_${skipId - 1}`);
  };
  const farBcc = (label) => {
    a.bcs(`world_skip_${skipId++}`);
    a.jmp(label);
    a.label(`world_skip_${skipId - 1}`);
  };
  const farBcs = (label) => {
    a.bcc(`world_skip_${skipId++}`);
    a.jmp(label);
    a.label(`world_skip_${skipId - 1}`);
  };
  const emitSetCursor = (row, col) => {
    a.ldaImm(col);
    a.staLong(0x1607);
    a.ldaImm(row);
    a.staLong(0x1608);
  };
  const emitPacked = (key) => {
    if (!(key in S)) throw new Error(`World Unlocks is missing static string ${key}`);
    a.ldxImm(S[key]);
    a.jsr('wPrintStringX');
  };
  const emitPackedAt = (row, col, key) => {
    emitSetCursor(row, col);
    emitPacked(key);
  };
  const emitPackedLabel = (cell) => emitPackedAt(cell.row, cell.col, cell.key);
  const emitTablePtrIndex = (tableOffset) => {
    a.emit(0xc2, 0x20); // REP #$20
    a.andImm16(0x00ff);
    a.emit(0x0a); // ASL -> index * 2
    a.emit(0x18); // CLC
    a.emit(0x69, tableOffset & 0xff, (tableOffset >> 8) & 0xff); // ADC #tableOffset
    a.emit(0xaa); // TAX
    a.emit(0xe2, 0x20); // SEP #$20
  };
  const emitSelectedRegionIndex = () => {
    a.ldaLong(SCRATCH.worldByte);
    a.andImm(0x01);
    for (let i = 0; i < 3; i += 1) a.emit(0x0a);
    a.staLong(SCRATCH.worldTmp2);
    a.ldaLong(SCRATCH.worldBit);
    a.andImm(0x07);
    a.oraLong(SCRATCH.worldTmp2);
    a.staLong(SCRATCH.worldTmp2);
  };
  const emitPresetBase = () => {
    a.ldaLong(SCRATCH.worldMode);
    a.emit(0x0a); // ASL -> mode * 2
    a.emit(0x18); // CLC
    a.adcLong(SCRATCH.worldMode); // + mode -> mode * 3
    a.staLong(SCRATCH.worldTmp2);
  };

  // Entry at +0x000: the SYS 0x0E dispatch JML lands here.
  a.jmp('worldMapStart');

  // --- World Map setup page (SYS 0x0E) ---------------------------------------
  a.label('worldMapStart');
  a.jsr('wSaveTextState');
  a.ldaLong(0x1296);
  a.staLong(SCRATCH.textAttr);
  a.ldaImm(0);
  a.staLong(SCRATCH.workLo);
  a.ldaImm(0x0d);
  a.staLong(SCRATCH.workHi);
  a.ldaImm(3);
  a.staLong(SCRATCH.nib);
  a.ldaImm(0);
  a.staLong(SCRATCH.fieldCmdConfirmed);
  a.staLong(SCRATCH.worldMode);
  a.staLong(SCRATCH.worldByte);
  a.staLong(SCRATCH.worldBit);
  a.staLong(SCRATCH.worldPreset);
  a.jsr('wInitPrevJoy');

  a.label('wm_loop');
  a.jsr('drawWorldOverlay');
  a.jsr('wWaitInput');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80); // A confirm
  farBne('wm_confirm');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80); // B back
  farBne('wm_cancel');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x40); // X World Unlocks editor
  farBne('wm_unlocks');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x02); // Left region
  farBne('wm_left');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x01); // Right region
  farBne('wm_right');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08); // Up entry
  farBne('wm_up');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04); // Down entry
  farBne('wm_down');
  a.jmp('wm_loop');

  a.label('wm_left');
  a.ldaLong(SCRATCH.workLo);
  a.andImm(0x0f);
  a.emit(0x38); // SEC
  a.sbcImm(1);
  a.andImm(0x0f);
  a.staLong(SCRATCH.worldTmp2);
  a.ldaLong(SCRATCH.workLo);
  a.andImm(0xf0);
  a.oraLong(SCRATCH.worldTmp2);
  a.staLong(SCRATCH.workLo);
  a.jmp('wm_loop');

  a.label('wm_right');
  a.ldaLong(SCRATCH.workLo);
  a.andImm(0x0f);
  a.emit(0x18); // CLC
  a.adcImm(1);
  a.andImm(0x0f);
  a.staLong(SCRATCH.worldTmp2);
  a.ldaLong(SCRATCH.workLo);
  a.andImm(0xf0);
  a.oraLong(SCRATCH.worldTmp2);
  a.staLong(SCRATCH.workLo);
  a.jmp('wm_loop');

  a.label('wm_up');
  a.ldaLong(SCRATCH.workLo);
  for (let i = 0; i < 4; i += 1) a.emit(0x4a);
  a.andImm(0x0f);
  a.emit(0x18); // CLC
  a.adcImm(1);
  a.andImm(0x0f);
  for (let i = 0; i < 4; i += 1) a.emit(0x0a);
  a.staLong(SCRATCH.worldTmp2);
  a.ldaLong(SCRATCH.workLo);
  a.andImm(0x0f);
  a.oraLong(SCRATCH.worldTmp2);
  a.staLong(SCRATCH.workLo);
  a.jmp('wm_loop');

  a.label('wm_down');
  a.ldaLong(SCRATCH.workLo);
  for (let i = 0; i < 4; i += 1) a.emit(0x4a);
  a.andImm(0x0f);
  a.emit(0x38); // SEC
  a.sbcImm(1);
  a.andImm(0x0f);
  for (let i = 0; i < 4; i += 1) a.emit(0x0a);
  a.staLong(SCRATCH.worldTmp2);
  a.ldaLong(SCRATCH.workLo);
  a.andImm(0x0f);
  a.oraLong(SCRATCH.worldTmp2);
  a.staLong(SCRATCH.workLo);
  a.jmp('wm_loop');

  a.label('wm_unlocks');
  a.ldaImm(0);
  a.staLong(SCRATCH.worldMode);
  a.staLong(SCRATCH.worldPreset);
  a.staLong(SCRATCH.worldByte);
  a.staLong(SCRATCH.worldBit);
  a.ldaLong(SCRATCH.workLo);
  a.andImm(0x0f);
  a.staLong(SCRATCH.worldTmp2);
  a.emit(0x4a);
  a.emit(0x4a);
  a.emit(0x4a);
  a.andImm(0x01);
  a.staLong(SCRATCH.worldByte);
  a.ldaLong(SCRATCH.worldTmp2);
  a.andImm(0x07);
  a.staLong(SCRATCH.worldBit);
  a.jsr('wInitPrevJoy');
  a.jmp('wu_loop');

  a.label('wm_confirm');
  a.ldaLong(0x7e109d);
  a.oraLong(0x7e109e);
  farBeq('wm_loop');
  a.jsr('wEvaluateSetup');
  a.ldaLong(SCRATCH.worldEff);
  a.cmpImm(0xff);
  farBeq('wm_loop');
  a.ldaLong(SCRATCH.worldRecCount);
  farBeq('wm_loop');
  a.ldaLong(SCRATCH.worldVisCount);
  farBeq('wm_loop');
  a.ldaLong(SCRATCH.worldEntryState);
  a.cmpImm(1);
  farBne('wm_loop');
  a.ldaImm(1);
  a.staLong(SCRATCH.fieldCmdConfirmed);
  a.ldaImm(0);
  a.staLong(0x1614);
  a.staLong(0x1615);
  a.jmp('wm_finish');

  a.label('wm_cancel');
  a.ldaImm(0);
  a.staLong(SCRATCH.fieldCmdConfirmed);
  a.staLong(0x1614);
  a.ldaImm(0xff);
  a.staLong(0x1615);

  a.label('wm_finish');
  a.jsr('wRestoreTextState');
  a.jml(helperCpu('exitHandlerClearTriggers'));

  // --- World Unlocks editor loop --------------------------------------------
  a.label('wu_loop');
  a.jsr('drawUnlocks');
  a.jsr('wWaitInput');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80); // A toggle bit
  farBne('wu_toggle');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80); // B back to World Map setup
  farBne('wu_exit');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x40); // X presets
  farBne('wu_presetStart');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x20); // L switch tab
  farBne('wu_tab');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x10); // R switch tab
  farBne('wu_tab');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x02); // Left bit
  farBne('wu_left');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x01); // Right bit
  farBne('wu_right');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08); // Up row / area byte
  farBne('wu_up');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04); // Down row / area byte
  farBne('wu_down');
  a.jmp('wu_loop');

  a.label('wu_exit');
  a.jsr('wInitPrevJoy');
  a.jmp('wm_loop');

  a.label('wu_tab');
  a.ldaLong(SCRATCH.worldMode);
  a.eorImm(0x01);
  a.staLong(SCRATCH.worldMode);
  farBne('wu_tabArea');
  a.ldaLong(SCRATCH.workLo);
  a.andImm(0x0f);
  a.staLong(SCRATCH.worldTmp2);
  a.emit(0x4a);
  a.emit(0x4a);
  a.emit(0x4a);
  a.andImm(0x01);
  a.staLong(SCRATCH.worldByte);
  a.ldaLong(SCRATCH.worldTmp2);
  a.andImm(0x07);
  a.staLong(SCRATCH.worldBit);
  a.jmp('wu_loop');
  a.label('wu_tabArea');
  a.ldaImm(0);
  a.staLong(SCRATCH.worldByte);
  a.staLong(SCRATCH.worldBit);
  a.jmp('wu_loop');

  a.label('wu_left');
  a.ldaLong(SCRATCH.worldBit);
  a.beq('wu_leftWrap');
  a.emit(0x3a); // DEC A
  a.bra('wu_leftStore');
  a.label('wu_leftWrap');
  a.ldaImm(0x07);
  a.label('wu_leftStore');
  a.staLong(SCRATCH.worldBit);
  a.jmp('wu_loop');

  a.label('wu_right');
  a.ldaLong(SCRATCH.worldBit);
  a.cmpImm(0x07);
  a.bcs('wu_rightWrap');
  a.emit(0x1a); // INC A
  a.bra('wu_rightStore');
  a.label('wu_rightWrap');
  a.ldaImm(0);
  a.label('wu_rightStore');
  a.staLong(SCRATCH.worldBit);
  a.jmp('wu_loop');

  a.label('wu_up');
  a.ldaLong(SCRATCH.worldMode);
  farBne('wu_upArea');
  a.ldaLong(SCRATCH.worldByte);
  a.eorImm(0x01);
  a.andImm(0x01);
  a.staLong(SCRATCH.worldByte);
  a.jmp('wu_loop');
  a.label('wu_upArea');
  a.ldaLong(SCRATCH.worldByte);
  a.beq('wu_upWrap');
  a.emit(0x3a); // DEC A
  a.bra('wu_upStore');
  a.label('wu_upWrap');
  a.ldaImm(9);
  a.label('wu_upStore');
  a.staLong(SCRATCH.worldByte);
  a.jmp('wu_loop');

  a.label('wu_down');
  a.ldaLong(SCRATCH.worldMode);
  farBne('wu_downArea');
  a.ldaLong(SCRATCH.worldByte);
  a.eorImm(0x01);
  a.andImm(0x01);
  a.staLong(SCRATCH.worldByte);
  a.jmp('wu_loop');
  a.label('wu_downArea');
  a.ldaLong(SCRATCH.worldByte);
  a.cmpImm(9);
  a.bcs('wu_downWrap');
  a.emit(0x1a); // INC A
  a.bra('wu_downStore');
  a.label('wu_downWrap');
  a.ldaImm(0);
  a.label('wu_downStore');
  a.staLong(SCRATCH.worldByte);
  a.jmp('wu_loop');

  a.label('wu_toggle');
  a.ldaLong(SCRATCH.worldMode);
  farBne('wu_toggleArea');
  a.ldaLong(SCRATCH.worldBit);
  a.emit(0xaa); // TAX
  a.ldaLongX(D_BASE + D.bitMasks);
  a.staLong(SCRATCH.worldTmp4);
  a.ldaLong(SCRATCH.worldByte);
  a.andImm(0x01);
  a.emit(0xaa); // TAX
  a.ldaLongX(0x7e109d);
  a.eorLong(SCRATCH.worldTmp4);
  a.staLongX(0x7e109d);
  a.jmp('wu_loop');
  a.label('wu_toggleArea');
  a.ldaLong(SCRATCH.worldBit);
  a.emit(0xaa); // TAX
  a.ldaLongX(D_BASE + D.bitMasks);
  a.staLong(SCRATCH.worldTmp4);
  a.ldaLong(SCRATCH.worldByte);
  a.emit(0xaa); // TAX
  a.ldaLongX(0x7e109f);
  a.eorLong(SCRATCH.worldTmp4);
  a.staLongX(0x7e109f);
  a.jmp('wu_loop');

  a.label('wu_presetStart');
  emitPresetBase();
  a.ldaLong(SCRATCH.worldTmp2);
  a.staLong(SCRATCH.worldPreset);
  a.jsr('wInitPrevJoy');
  a.jmp('wu_presetLoop');

  // --- World Unlocks preset screen ------------------------------------------
  a.label('wu_presetLoop');
  a.jsr('drawPresetOverlay');
  a.jsr('wWaitInput');
  a.ldaLong(SCRATCH.edge0);
  a.bitImm(0x80); // A apply
  farBne('wu_presetApply');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x80); // B back
  farBne('wu_presetBack');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x08); // Up previous
  farBne('wu_presetUp');
  a.ldaLong(SCRATCH.edge1);
  a.bitImm(0x04); // Down next
  farBne('wu_presetDown');
  a.jmp('wu_presetLoop');

  a.label('wu_presetBack');
  a.jsr('wInitPrevJoy');
  a.jmp('wu_loop');

  a.label('wu_presetUp');
  emitPresetBase();
  a.ldaLong(SCRATCH.worldPreset);
  a.cmpLong(SCRATCH.worldTmp2);
  a.bne('wu_presetUpDec');
  a.ldaLong(SCRATCH.worldTmp2);
  a.emit(0x18);
  a.adcImm(2);
  a.staLong(SCRATCH.worldPreset);
  a.jmp('wu_presetLoop');
  a.label('wu_presetUpDec');
  a.emit(0x3a); // DEC A
  a.staLong(SCRATCH.worldPreset);
  a.jmp('wu_presetLoop');

  a.label('wu_presetDown');
  emitPresetBase();
  a.ldaLong(SCRATCH.worldTmp2);
  a.emit(0x18);
  a.adcImm(2);
  a.staLong(SCRATCH.worldTmp3);
  a.ldaLong(SCRATCH.worldPreset);
  a.cmpLong(SCRATCH.worldTmp3);
  a.bcs('wu_presetDownWrap');
  a.emit(0x1a); // INC A
  a.staLong(SCRATCH.worldPreset);
  a.jmp('wu_presetLoop');
  a.label('wu_presetDownWrap');
  a.ldaLong(SCRATCH.worldTmp2);
  a.staLong(SCRATCH.worldPreset);
  a.jmp('wu_presetLoop');

  a.label('wu_presetApply');
  a.ldaLong(SCRATCH.worldPreset);
  a.cmpImm(3);
  farBcs('wu_presetApplyArea');
  // Region presets: X = regionPresetValues + preset * 2.
  a.ldaLong(SCRATCH.worldPreset);
  a.emit(0xc2, 0x20);
  a.andImm16(0x00ff);
  a.emit(0x0a); // ASL
  a.emit(0x18);
  a.emit(0x69, D.regionPresetValues & 0xff, (D.regionPresetValues >> 8) & 0xff);
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20);
  a.ldaLongX(D_BASE);
  a.staLong(0x7e109d);
  a.emit(0xe8);
  a.ldaLongX(D_BASE);
  a.staLong(0x7e109e);
  a.jsr('wInitPrevJoy');
  a.jmp('wu_loop');

  a.label('wu_presetApplyArea');
  // Area presets: X = areaPresetValues + (preset - 3) * 10.
  a.ldaLong(SCRATCH.worldPreset);
  a.emit(0x38); // SEC
  a.sbcImm(3);
  a.staLong(SCRATCH.worldTmp2);
  a.ldaLong(SCRATCH.worldTmp2);
  a.emit(0xc2, 0x20);
  a.andImm16(0x00ff);
  a.emit(0x0a);
  a.emit(0x0a);
  a.emit(0x0a); // idx * 8
  a.staLong(SCRATCH.worldTmp0);
  a.emit(0xe2, 0x20);
  a.ldaLong(SCRATCH.worldTmp2);
  a.emit(0xc2, 0x20);
  a.andImm16(0x00ff);
  a.emit(0x0a); // idx * 2
  a.emit(0x18);
  a.adcLong(SCRATCH.worldTmp0);
  a.emit(0x18);
  a.emit(0x69, D.areaPresetValues & 0xff, (D.areaPresetValues >> 8) & 0xff);
  a.emit(0xaa); // TAX
  a.emit(0xe2, 0x20);
  for (let i = 0; i < 10; i += 1) {
    a.ldaLongX(D_BASE);
    a.staLong(0x7e109f + i);
    if (i < 9) a.emit(0xe8);
  }
  a.jsr('wInitPrevJoy');
  a.jmp('wu_loop');

  // --- World Map setup overlay ----------------------------------------------
  a.label('drawWorldOverlay');
  const world = MENU_LAYOUT.screens.world;
  const wc = world.labels;
  const wl = world.layout;
  a.jsr('wBeginOverlayDraw');
  emitPackedLabel(wc.fieldCommands);
  emitPackedLabel(wc.worldMap);
  a.jsr('wEvaluateSetup');

  emitPackedLabel(wc.mapRegion);
  a.ldaLong(SCRATCH.workLo);
  a.andImm(0x0f);
  a.jsr('wPutDigit');
  emitPacked('space');
  a.ldaLong(SCRATCH.workLo);
  a.andImm(0x0f);
  a.jsr('wPrintRegionName');

  a.ldaLong(0x7e109d);
  a.oraLong(0x7e109e);
  farBeq('dw_noRegions');
  a.ldaLong(SCRATCH.workLo);
  a.andImm(0x0f);
  a.jsr('wRegionBitUnlocked');
  farBeq('dw_locked');
  a.ldaLong(SCRATCH.worldRecCount);
  farBeq('dw_openEmpty');
  emitPackedLabel(wc.mapOpen);
  a.ldaLong(SCRATCH.worldVisCount);
  a.jsr('wPutDigit');
  a.ldaImm(glyph('/'));
  a.jsr('wPutChar');
  a.ldaLong(SCRATCH.worldRecCount);
  a.jsr('wPutDigit');
  emitPacked('entriesSuffix');
  a.jmp('dw_entryRow');
  a.label('dw_openEmpty');
  emitPackedLabel(wc.mapOpenEmpty);
  a.jmp('dw_entryRow');
  a.label('dw_locked');
  emitPackedLabel(wc.mapLocked);
  a.ldaLong(SCRATCH.worldEff);
  a.jsr('wPutDigit');
  emitPacked('space');
  a.ldaLong(SCRATCH.worldEff);
  a.jsr('wPrintRegionName');
  a.jmp('dw_entryRow');
  a.label('dw_noRegions');
  emitPackedLabel(wc.mapNoRegions);

  a.label('dw_entryRow');
  emitPackedLabel(wc.mapEntry);
  a.ldaLong(SCRATCH.workLo);
  for (let i = 0; i < 4; i += 1) a.emit(0x4a);
  a.andImm(0x0f);
  a.jsr('wPutDigit');
  a.ldaLong(SCRATCH.worldEff);
  a.cmpImm(0xff);
  farBeq('dw_entryNone');
  a.ldaLong(SCRATCH.worldRecCount);
  farBeq('dw_entryNone');
  a.ldaLong(SCRATCH.workLo);
  for (let i = 0; i < 4; i += 1) a.emit(0x4a);
  a.andImm(0x0f);
  a.cmpLong(SCRATCH.worldRecCount);
  farBcs('dw_entryOOR');
  emitPacked('space');
  a.ldaLong(SCRATCH.workLo);
  for (let i = 0; i < 4; i += 1) a.emit(0x4a);
  a.andImm(0x0f);
  a.jsr('wRecordNamePtrX');
  a.jsr('wPrintStringX');
  a.jmp('dw_wordRow');
  a.label('dw_entryNone');
  emitPacked('noRecord');
  a.jmp('dw_wordRow');
  a.label('dw_entryOOR');
  emitPacked('outOfRange');

  a.label('dw_wordRow');
  emitPackedLabel(wc.mapWord);
  a.ldaLong(SCRATCH.workHi);
  a.jsr('wPrintHexByte');
  a.ldaLong(SCRATCH.workLo);
  a.jsr('wPrintHexByte');
  emitPackedLabel(wc.mapControlsRegion);
  emitPackedLabel(wc.mapControlsOpen);

  a.ldaLong(0x7e109d);
  a.oraLong(0x7e109e);
  farBeq('dw_hintNoRegions');
  a.ldaLong(SCRATCH.worldRecCount);
  farBeq('dw_hintNoEntries');
  a.ldaLong(SCRATCH.worldVisCount);
  farBeq('dw_hintNoEntries');
  a.ldaLong(SCRATCH.worldEntryState);
  farBeq('dw_hintBadEntry');
  a.cmpImm(2);
  farBeq('dw_hintHidden');
  emitPackedLabel(wc.mapHintReady);
  a.jmp('dw_hintDone');
  a.label('dw_hintNoRegions');
  emitPackedLabel(wc.mapHintNoRegions);
  a.jmp('dw_hintDone');
  a.label('dw_hintNoEntries');
  emitPackedLabel(wc.mapHintNoEntries);
  a.jmp('dw_hintDone');
  a.label('dw_hintBadEntry');
  emitPackedLabel(wc.mapHintBadEntry);
  a.jmp('dw_hintDone');
  a.label('dw_hintHidden');
  emitPackedLabel(wc.mapHintHidden);

  a.label('dw_hintDone');
  a.jsr('wEndOverlayDraw');
  a.emit(0x60);

  // --- World Unlocks overlay ------------------------------------------------
  a.label('drawUnlocks');
  a.jsr('wBeginOverlayDraw');
  emitPackedLabel(wc.fieldCommands);
  emitPackedLabel(wc.worldUnlocks);
  a.ldaLong(SCRATCH.worldMode);
  farBne('drawAreaMode');

  emitPackedLabel(wc.unlockRegionBits);
  a.ldaLong(0x7e109d);
  a.jsr('wPrintHexByte');
  emitPacked('space');
  a.ldaLong(0x7e109e);
  a.jsr('wPrintHexByte');
  const unlockRegion = wl.unlockRegion;
  if (unlockRegion.bitColStep !== 2) {
    throw new Error('World Unlocks region bitColStep must be 2');
  }
  emitPackedLabel(wc.unlockBitHeader);
  for (let bit = 0; bit < 8; bit += 1) {
    emitSetCursor(wc.unlockBitHeader.row, unlockRegion.bitHeaderColStart + bit * unlockRegion.bitHeaderColStep);
    a.ldaImm(bit);
    a.jsr('wPutDigit');
  }
  for (const rowDef of unlockRegion.rows) {
    const rowByte = rowDef.byte;
    const row = rowDef.row;
    emitSetCursor(row, unlockRegion.rowLabelCol);
    a.ldaLong(SCRATCH.textAttr);
    a.staLong(0x1296);
    emitPacked(rowDef.key);
    emitSetCursor(row, unlockRegion.bitColStart);
    a.ldaImm(0);
    a.staLong(SCRATCH.worldSub);
    a.label(`rg_r${rowByte}_loop`);
    a.ldaLong(SCRATCH.textAttr);
    a.staLong(0x1296);
    a.ldaLong(SCRATCH.worldByte);
    a.cmpImm(rowByte);
    a.bne(`rg_r${rowByte}_noRed`);
    a.ldaLong(SCRATCH.worldSub);
    a.cmpLong(SCRATCH.worldBit);
    a.bne(`rg_r${rowByte}_noRed`);
    a.ldaImm(0x24);
    a.staLong(0x1296);
    a.label(`rg_r${rowByte}_noRed`);
    a.ldaLong(SCRATCH.worldSub);
    a.emit(0xaa); // TAX
    a.ldaLongX(D_BASE + D.bitMasks);
    a.staLong(SCRATCH.worldTmp3);
    a.ldaLong(0x7e109d + rowByte);
    a.andLong(SCRATCH.worldTmp3);
    a.beq(`rg_r${rowByte}_state0`);
    a.ldaImm(1);
    a.bra(`rg_r${rowByte}_stateDone`);
    a.label(`rg_r${rowByte}_state0`);
    a.ldaImm(0);
    a.label(`rg_r${rowByte}_stateDone`);
    a.jsr('wPutDigit');
    a.ldaImm(glyph(' '));
    a.jsr('wPutChar');
    a.ldaLong(SCRATCH.worldSub);
    a.emit(0x1a);
    a.staLong(SCRATCH.worldSub);
    a.cmpImm(8);
    farBcc(`rg_r${rowByte}_loop`);
  }

  emitPackedLabel(wc.unlockRegionReadout);
  emitSelectedRegionIndex();
  a.ldaLong(SCRATCH.worldTmp2);
  a.jsr('wPutDigit');
  emitSelectedRegionIndex();
  a.ldaLong(SCRATCH.worldTmp2);
  a.jsr('wRegionBitUnlocked');
  farBeq('rg_readoutOff');
  emitPacked('on');
  a.jmp('rg_readoutDone');
  a.label('rg_readoutOff');
  emitPacked('off');
  a.label('rg_readoutDone');

  emitSetCursor(unlockRegion.detailRow, unlockRegion.detailCol);
  a.ldaLong(0x7e109d);
  a.oraLong(0x7e109e);
  farBeq('rg_zeroWarn');
  emitSelectedRegionIndex();
  a.ldaLong(SCRATCH.worldTmp2);
  a.jsr('wRegionBitUnlocked');
  farBeq('rg_printName');
  emitSelectedRegionIndex();
  a.ldaLong(SCRATCH.worldTmp2);
  a.emit(0xc2, 0x20);
  a.andImm16(0x00ff);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.ldaLongX(D_BASE + D.regionRecordCounts);
  farBne('rg_printName');
  a.ldaLong(SCRATCH.worldTmp2);
  emitTablePtrIndex(D.regionWarningPtrs);
  a.jsr('wLoadPtrAtX');
  a.emit(0xe0, 0x00); // CPX #$0000
  farBeq('rg_noTownsStatic');
  a.jsr('wPrintStringX');
  a.jmp('drawUnlockControls');
  a.label('rg_zeroWarn');
  emitPacked('warnNoRegions');
  a.jmp('drawUnlockControls');
  a.label('rg_noTownsStatic');
  emitPacked('noTownEntries');
  a.jmp('drawUnlockControls');
  a.label('rg_printName');
  emitSelectedRegionIndex();
  a.ldaLong(SCRATCH.worldTmp2);
  a.jsr('wPrintRegionName');
  a.jmp('drawUnlockControls');

  a.label('drawAreaMode');
  const unlockArea = wl.unlockArea;
  if (unlockArea.bitColStep !== 2) {
    throw new Error('World Unlocks area bitColStep must be 2');
  }
  emitPackedLabel(wc.unlockArea);
  emitPacked('hex10');
  a.ldaLong(SCRATCH.worldByte);
  a.emit(0x18);
  a.adcImm(0x9f);
  a.jsr('wPrintHexByte');
  emitPacked('space');
  a.ldaLong(SCRATCH.worldByte);
  a.emit(0xaa);
  a.ldaLongX(0x7e109f);
  a.jsr('wPrintHexByte');
  emitPacked('pageLabel');
  a.ldaLong(SCRATCH.worldByte);
  a.emit(0x4a);
  a.emit(0x4a);
  a.emit(0x1a);
  a.jsr('wPutDigit');
  emitPacked('pageSuffix');

  a.ldaLong(SCRATCH.worldByte);
  a.emit(0x4a);
  a.emit(0x4a);
  a.emit(0x0a);
  a.emit(0x0a);
  a.staLong(SCRATCH.worldIter);
  a.ldaImm(0);
  a.staLong(SCRATCH.worldSub);
  a.label('ag_rowLoop');
  if (unlockArea.rowStep !== 2) throw new Error('World Unlocks area rowStep must be 2');
  a.ldaLong(SCRATCH.worldSub);
  a.cmpImm(unlockArea.rowCount);
  farBcs('ag_done');
  a.ldaLong(SCRATCH.worldIter);
  a.cmpImm(10);
  farBcs('ag_nextRow');
  a.ldaLong(SCRATCH.worldSub);
  a.emit(0x0a);
  a.emit(0x18);
  a.adcImm(unlockArea.rowStart);
  a.staLong(0x1608);
  a.ldaImm(unlockArea.rowCol);
  a.staLong(0x1607);
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);
  emitPacked('hex10');
  a.ldaLong(SCRATCH.worldIter);
  a.emit(0x18);
  a.adcImm(0x9f);
  a.jsr('wPrintHexByte');
  a.ldaImm(unlockArea.bitColStart);
  a.staLong(0x1607);
  a.ldaLong(SCRATCH.worldIter);
  a.emit(0xaa);
  a.ldaLongX(0x7e109f);
  a.staLong(SCRATCH.worldTmp4);
  a.ldaImm(0);
  a.staLong(SCRATCH.worldTmp5);
  a.label('ag_bitLoop');
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);
  a.ldaLong(SCRATCH.worldIter);
  a.cmpLong(SCRATCH.worldByte);
  farBne('ag_noRed');
  a.ldaLong(SCRATCH.worldTmp5);
  a.cmpLong(SCRATCH.worldBit);
  farBne('ag_noRed');
  a.ldaImm(0x24);
  a.staLong(0x1296);
  a.label('ag_noRed');
  a.ldaLong(SCRATCH.worldTmp5);
  a.emit(0xaa);
  a.ldaLongX(D_BASE + D.bitMasks);
  a.andLong(SCRATCH.worldTmp4);
  a.beq('ag_bitOff');
  a.ldaImm(1);
  a.bra('ag_bitPrint');
  a.label('ag_bitOff');
  a.ldaImm(0);
  a.label('ag_bitPrint');
  a.jsr('wPutDigit');
  a.ldaImm(glyph(' '));
  a.jsr('wPutChar');
  a.ldaLong(SCRATCH.worldTmp5);
  a.emit(0x1a);
  a.staLong(SCRATCH.worldTmp5);
  a.cmpImm(8);
  farBcc('ag_bitLoop');
  a.label('ag_nextRow');
  a.ldaLong(SCRATCH.worldIter);
  a.emit(0x1a);
  a.staLong(SCRATCH.worldIter);
  a.ldaLong(SCRATCH.worldSub);
  a.emit(0x1a);
  a.staLong(SCRATCH.worldSub);
  a.jmp('ag_rowLoop');
  a.label('ag_done');

  emitSetCursor(unlockArea.readoutRow, unlockArea.readoutCol);
  emitPacked(unlockArea.readoutPrefixKey);
  a.ldaLong(SCRATCH.worldByte);
  a.emit(0x18);
  a.adcImm(0x9f);
  a.jsr('wPrintHexByte');
  emitPacked(unlockArea.readoutBitKey);
  a.ldaLong(SCRATCH.worldBit);
  a.jsr('wPutDigit');
  a.ldaLong(SCRATCH.worldByte);
  a.emit(0xaa);
  a.ldaLongX(0x7e109f);
  a.staLong(SCRATCH.worldTmp4);
  a.ldaLong(SCRATCH.worldBit);
  a.emit(0xaa);
  a.ldaLongX(D_BASE + D.bitMasks);
  a.andLong(SCRATCH.worldTmp4);
  farBeq('ag_readoutOff');
  emitPacked('on');
  a.jmp('ag_row20');
  a.label('ag_readoutOff');
  emitPacked('off');

  a.label('ag_row20');
  emitSetCursor(unlockArea.detailRow, unlockArea.detailCol);
  a.ldaLong(SCRATCH.worldByte);
  for (let i = 0; i < 3; i += 1) a.emit(0x0a);
  a.staLong(SCRATCH.worldTmp2);
  a.ldaLong(SCRATCH.worldBit);
  a.oraLong(SCRATCH.worldTmp2);
  a.staLong(SCRATCH.worldTmp2);
  a.ldaLong(SCRATCH.worldTmp2);
  emitTablePtrIndex(D.areaBitWarningPtrs);
  a.jsr('wLoadPtrAtX');
  a.emit(0xe0, 0x00); // CPX #$0000
  farBeq('ag_noWarn');
  a.jsr('wPrintStringX');
  a.jmp('drawUnlockControls');
  a.label('ag_noWarn');
  a.ldaLong(SCRATCH.worldTmp2);
  emitTablePtrIndex(D.areaBitNamePtrs);
  a.jsr('wLoadPtrAtX');
  a.jsr('wPrintStringX');

  a.label('drawUnlockControls');
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);
  emitPackedLabel(wc.unlockControls1);
  emitPackedLabel(wc.unlockControls2);
  a.jsr('wEndOverlayDraw');
  a.emit(0x60);

  a.label('drawPresetOverlay');
  a.jsr('wBeginOverlayDraw');
  emitPackedLabel(wc.fieldCommands);
  emitPackedLabel(wc.worldUnlocks);
  emitPackedLabel(wc.presets);
  a.ldaLong(SCRATCH.worldMode);
  farBne('dp_modeArea');
  emitPackedLabel(wc.presetRegionHeader);
  a.jmp('dp_list');
  a.label('dp_modeArea');
  emitPackedLabel(wc.presetAreaHeader);
  a.label('dp_list');
  emitPresetBase();
  for (let i = 0; i < wl.presets.rowCount; i += 1) {
    emitSetCursor(wl.presets.rowStart + i * wl.presets.rowStep, wl.presets.rowCol);
    a.ldaLong(SCRATCH.textAttr);
    a.staLong(0x1296);
    a.ldaLong(SCRATCH.worldPreset);
    a.emit(0x38); // SEC
    a.sbcLong(SCRATCH.worldTmp2);
    a.cmpImm(i);
    a.bne(`dp_noRed_${i}`);
    a.ldaImm(0x24);
    a.staLong(0x1296);
    a.label(`dp_noRed_${i}`);
    a.ldaLong(SCRATCH.worldTmp2);
    if (i > 0) {
      a.emit(0x18); // CLC
      a.adcImm(i);
    }
    a.jsr('wPrintPresetName');
  }
  a.ldaLong(SCRATCH.textAttr);
  a.staLong(0x1296);
  a.ldaLong(SCRATCH.worldMode);
  farBne('dp_warnArea');
  a.ldaLong(SCRATCH.worldPreset);
  a.beq('dp_warnSafeRegion');
  a.cmpImm(1);
  a.beq('dp_warnFake');
  emitPackedLabel(wc.presetWarnNoRegions);
  a.jmp('dp_warnDone');
  a.label('dp_warnSafeRegion');
  emitPackedLabel(wc.presetWarnSafeRegion);
  a.jmp('dp_warnDone');
  a.label('dp_warnFake');
  emitPackedLabel(wc.presetWarnFake);
  a.jmp('dp_warnDone');
  a.label('dp_warnArea');
  a.ldaLong(SCRATCH.worldPreset);
  a.cmpImm(3);
  a.beq('dp_warnSafeArea');
  a.cmpImm(4);
  a.beq('dp_warnBroken');
  emitPackedLabel(wc.presetWarnNoAreas);
  a.jmp('dp_warnDone');
  a.label('dp_warnSafeArea');
  emitPackedLabel(wc.presetWarnSafeArea);
  a.jmp('dp_warnDone');
  a.label('dp_warnBroken');
  emitPackedLabel(wc.presetWarnBroken);
  a.label('dp_warnDone');
  emitPackedLabel(wc.presetControls1);
  emitPackedLabel(wc.presetBack);
  a.jsr('wEndOverlayDraw');
  a.emit(0x60);

  // --- local text/overlay helpers (bank-$28 self-contained copies) ----------
  const savedFields = [0x121a, 0x121b, 0x129a, 0x1605, 0x1606, 0x1607, 0x1608, 0x160f];
  a.label('wSaveTextState');
  savedFields.forEach((addr, index) => {
    a.ldaLong(addr);
    a.staLong(SCRATCH.saved + index);
  });
  a.emit(0x60);

  a.label('wRestoreTextState');
  savedFields.forEach((addr, index) => {
    a.ldaLong(SCRATCH.saved + index);
    a.staLong(addr);
  });
  a.emit(0x60);

  a.label('wSetOverlayTextState');
  for (const addr of [0x121a, 0x121b, 0x129a, 0x160f]) {
    a.ldaImm(0x00);
    a.staLong(addr);
  }
  a.ldaImm(0x20);
  a.staLong(0x1605);
  a.staLong(0x1606);
  a.emit(0x60);

  a.label('wBeginOverlayDraw');
  a.jsr('wLayerClear');
  a.jsr('wSetOverlayTextState');
  a.emit(0x60);

  a.label('wEndOverlayDraw');
  a.jsr('wLayerUpload');
  a.emit(0x60);

  a.label('wLayerClear');
  a.emit(0xda);
  a.emit(0x5a);
  a.ldxImm(0x0b48);
  a.ldaLong(0x128c);
  a.beq('wlc_first');
  a.ldxImm(0x1348);
  a.label('wlc_first');
  a.jsr('wLayerFill');
  a.emit(0xc2, 0x20);
  a.emit(0x8a);
  a.emit(0x18);
  a.emit(0x69, 0x00, 0x10);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.jsr('wLayerFill');
  a.emit(0x7a);
  a.emit(0xfa);
  a.emit(0x60);

  a.label('wLayerFill');
  a.ldaLong(0x1298);
  a.emit(0xc2, 0x20);
  a.emit(0x29, 0xff, 0x00);
  a.emit(0xeb);
  a.emit(0x09, 0xff, 0x00);
  a.ldyImm(0x0400);
  a.label('wlf_loop');
  a.staLongX(0x7f0000);
  a.emit(0xe8);
  a.emit(0xe8);
  a.emit(0x88);
  a.bne('wlf_loop');
  a.emit(0xe2, 0x20);
  a.emit(0x60);

  a.label('wLayerUpload');
  a.emit(0xda);
  a.emit(0x5a);
  a.ldaImm(0x80);
  a.emit(0x14, 0x04);
  a.ldxImm(0x5000);
  a.ldyImm(0x0b48);
  a.ldaLong(0x128c);
  a.beq('wlu_check0f');
  a.ldxImm(0x5400);
  a.ldyImm(0x1348);
  a.bra('wlu_first');
  a.label('wlu_check0f');
  a.ldaLong(0x120f);
  a.beq('wlu_first');
  a.ldxImm(0x4000);
  a.ldyImm(0x0b48);
  a.label('wlu_first');
  a.ldaImm(0xc0);
  a.emit(0x8d, 0xc8, 0x16);
  a.emit(0x8e, 0xc9, 0x16);
  a.ldaImm(0x01);
  a.emit(0x8d, 0x70, 0x43);
  a.ldaImm(0x18);
  a.emit(0x8d, 0x71, 0x43);
  a.emit(0x8c, 0x72, 0x43);
  a.ldaImm(0x7f);
  a.emit(0x8d, 0x74, 0x43);
  a.ldxImm(0x0800);
  a.emit(0x8e, 0x75, 0x43);
  a.ldaImm(0x80);
  a.emit(0x04, 0x04);
  a.jsl(0x008003);
  a.ldaImm(0x80);
  a.emit(0x14, 0x04);
  a.ldaLong(0x120f);
  a.beq('wlu_second');
  a.ldaLong(0x128c);
  a.bne('wlu_second');
  a.emit(0x7a);
  a.emit(0xfa);
  a.emit(0x60);
  a.label('wlu_second');
  a.ldxImm(0x5800);
  a.ldyImm(0x1b48);
  a.ldaLong(0x128c);
  a.beq('wlu_second_go');
  a.ldxImm(0x5c00);
  a.ldyImm(0x2348);
  a.label('wlu_second_go');
  a.ldaImm(0xc0);
  a.emit(0x8d, 0xc8, 0x16);
  a.emit(0x8e, 0xc9, 0x16);
  a.ldaImm(0x01);
  a.emit(0x8d, 0x70, 0x43);
  a.ldaImm(0x18);
  a.emit(0x8d, 0x71, 0x43);
  a.emit(0x8c, 0x72, 0x43);
  a.ldaImm(0x7f);
  a.emit(0x8d, 0x74, 0x43);
  a.ldxImm(0x0800);
  a.emit(0x8e, 0x75, 0x43);
  a.ldaImm(0x80);
  a.emit(0x04, 0x04);
  a.jsl(0x008003);
  a.emit(0x7a);
  a.emit(0xfa);
  a.emit(0x60);

  a.label('wWaitInput');
  a.jsl(0x008003);
  a.ldaLong(0x1200);
  a.staLong(SCRATCH.tmp4);
  a.ldaLong(0x1201);
  a.staLong(SCRATCH.tmp5);
  a.ldaLong(SCRATCH.prev0);
  a.eorImm(0xff);
  a.andLong(SCRATCH.tmp4);
  a.staLong(SCRATCH.edge0);
  a.ldaLong(SCRATCH.prev1);
  a.eorImm(0xff);
  a.andLong(SCRATCH.tmp5);
  a.staLong(SCRATCH.edge1);
  a.ldaLong(SCRATCH.tmp4);
  a.staLong(SCRATCH.prev0);
  a.ldaLong(SCRATCH.tmp5);
  a.staLong(SCRATCH.prev1);
  a.ldaLong(SCRATCH.edge0);
  a.oraLong(SCRATCH.edge1);
  a.beq('wWaitInput');
  a.emit(0x60);

  a.label('wInitPrevJoy');
  a.ldaLong(0x1200);
  a.staLong(SCRATCH.prev0);
  a.ldaLong(0x1201);
  a.staLong(SCRATCH.prev1);
  a.ldaImm(0x00);
  a.staLong(0x1202);
  a.staLong(0x1203);
  a.emit(0x60);

  a.label('wPutChar');
  a.emit(0xda);
  a.emit(0x48);
  a.emit(0xae, 0x07, 0x16);
  a.emit(0x86, 0x25);
  a.ldaLong(0x1226);
  a.emit(0x18);
  a.emit(0x65, 0x1b);
  a.emit(0xc2, 0x20);
  a.emit(0x29, 0x3f, 0x00);
  a.emit(0xeb);
  a.emit(0x4a);
  a.emit(0x4a);
  a.emit(0x85, 0x22);
  a.emit(0x29, 0x00, 0x08);
  a.emit(0x18);
  a.emit(0x65, 0x22);
  a.emit(0x85, 0x22);
  a.emit(0xe2, 0x20);
  a.emit(0xa5, 0x25);
  a.emit(0x18);
  a.emit(0x65, 0x1a);
  a.emit(0x29, 0x1f);
  a.emit(0x0a);
  a.emit(0x18);
  a.emit(0x65, 0x22);
  a.emit(0x85, 0x22);
  a.emit(0xa6, 0x22);
  a.emit(0x68);
  a.emit(0xda);
  a.emit(0xc2, 0x20);
  a.emit(0x29, 0xff, 0x00);
  a.emit(0x0a);
  a.emit(0xaa);
  a.ldaLongX(0x00009000);
  a.emit(0x85, 0x1c);
  a.emit(0xfa);
  a.emit(0xe2, 0x20);
  a.emit(0xa5, 0x1c);
  a.staLongX(0x7f0b48);
  a.emit(0xe8);
  a.emit(0xa5, 0x96);
  a.staLongX(0x7f0b48);
  a.emit(0xa5, 0x1d);
  a.beq('wpc_noMark');
  a.emit(0xca);
  a.emit(0x48);
  a.emit(0xc2, 0x20);
  a.emit(0x8a);
  a.emit(0x29, 0x00, 0x08);
  a.emit(0x85, 0x1c);
  a.emit(0x8a);
  a.emit(0x29, 0xff, 0x17);
  a.emit(0x38);
  a.emit(0xe9, 0x40, 0x00);
  a.emit(0x29, 0xff, 0x17);
  a.emit(0x05, 0x1c);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.emit(0x68);
  a.emit(0x18);
  a.emit(0x69, 0xf3);
  a.staLongX(0x7f0b48);
  a.emit(0xe8);
  a.emit(0xa5, 0x96);
  a.staLongX(0x7f0b48);
  a.label('wpc_noMark');
  a.ldaLong(0x1607);
  a.emit(0x1a);
  a.staLong(0x1607);
  a.cmpLong(0x1605);
  a.bcc('wpc_advDone');
  a.ldaImm(0x00);
  a.staLong(0x1607);
  a.ldaLong(0x1608);
  a.emit(0x1a);
  a.emit(0x1a);
  a.andImm(0x3f);
  a.staLong(0x1608);
  a.ldaLong(0x160f);
  a.cmpLong(0x1606);
  a.bcs('wpc_advDone');
  a.emit(0x1a);
  a.emit(0x1a);
  a.staLong(0x160f);
  a.label('wpc_advDone');
  a.emit(0xfa);
  a.emit(0x60);

  a.label('wPutDigit');
  a.emit(0x18);
  a.adcImm(0x80);
  a.jsr('wPutChar');
  a.emit(0x60);

  a.label('wPrintHexByte');
  a.emit(0x48);
  for (let i = 0; i < 4; i += 1) a.emit(0x4a);
  a.andImm(0x0f);
  a.jsr('wPutDigit');
  a.emit(0x68);
  a.andImm(0x0f);
  a.jsr('wPutDigit');
  a.emit(0x60);

  a.label('wPrintStringX');
  a.ldaLongX(D_BASE);
  a.cmpImm(0xff);
  a.beq('wps_done');
  a.jsr('wPutChar');
  a.emit(0xe8);
  a.bra('wPrintStringX');
  a.label('wps_done');
  a.emit(0x60);

  a.label('wLoadPtrAtX');
  a.ldaLongX(D_BASE);
  a.staLong(SCRATCH.worldTmp4);
  a.emit(0xe8);
  a.ldaLongX(D_BASE);
  a.staLong(SCRATCH.worldTmp5);
  a.emit(0xc2, 0x20);
  a.ldaLong(SCRATCH.worldTmp4);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.emit(0x60);

  a.label('wPrintRegionName');
  a.emit(0xc2, 0x20);
  a.andImm16(0x00ff);
  a.emit(0x0a);
  a.emit(0x18);
  a.emit(0x69, D.regionNamePtrs & 0xff, (D.regionNamePtrs >> 8) & 0xff);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.jsr('wLoadPtrAtX');
  a.jsr('wPrintStringX');
  a.emit(0x60);

  a.label('wPrintPresetName');
  a.emit(0xc2, 0x20);
  a.andImm16(0x00ff);
  a.emit(0x0a);
  a.emit(0x18);
  a.emit(0x69, D.presetNamePtrs & 0xff, (D.presetNamePtrs >> 8) & 0xff);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.jsr('wLoadPtrAtX');
  a.jsr('wPrintStringX');
  a.emit(0x60);

  // X = record offset in the data block for entry A (0..7) of worldEff.
  a.label('wRecordOffsetX');
  a.emit(0xc2, 0x20);
  a.andImm16(0x00ff);
  a.staLong(SCRATCH.worldTmp0);
  a.ldaLong(SCRATCH.worldEff);
  a.andImm16(0x00ff);
  for (let i = 0; i < 3; i += 1) a.emit(0x0a); // *8 records per region
  a.emit(0x18);
  a.adcLong(SCRATCH.worldTmp0);
  a.emit(0x0a);
  a.emit(0x0a); // *4 bytes per record
  a.emit(0x18);
  a.emit(0x69, D.records & 0xff, (D.records >> 8) & 0xff);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.emit(0x60);

  a.label('wRecordNamePtrX');
  a.jsr('wRecordOffsetX');
  a.emit(0xe8);
  a.emit(0xe8); // name pointer at record +2
  a.jsr('wLoadPtrAtX');
  a.emit(0x60);

  // A = record index -> A nonzero if its FlagNibbleGet bit is set.
  a.label('wRecordVisible');
  a.jsr('wRecordOffsetX');
  a.ldaLongX(D_BASE);
  a.staLong(SCRATCH.worldTmp2); // flag nibble
  a.emit(0xe8);
  a.ldaLongX(D_BASE);
  a.staLong(SCRATCH.worldTmp3); // mask
  a.ldaLong(SCRATCH.worldTmp2);
  a.andImm(0x01);
  a.staLong(SCRATCH.worldTmp4); // odd nibble -> low half
  a.ldaLong(SCRATCH.worldTmp2);
  a.emit(0x4a); // LSR -> byte index flagNibble / 2
  a.staLong(SCRATCH.worldTmp2);
  a.emit(0xc2, 0x20);
  a.ldaLong(SCRATCH.worldTmp2);
  a.andImm16(0x00ff);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.ldaLongX(0x7e109d);
  a.staLong(SCRATCH.worldTmp0);
  a.ldaLong(SCRATCH.worldTmp4);
  farBne('wrv_low');
  a.ldaLong(SCRATCH.worldTmp0);
  for (let i = 0; i < 4; i += 1) a.emit(0x4a);
  a.jmp('wrv_nibble');
  a.label('wrv_low');
  a.ldaLong(SCRATCH.worldTmp0);
  a.andImm(0x0f);
  a.label('wrv_nibble');
  a.andLong(SCRATCH.worldTmp3);
  a.emit(0x60);

  // A = region 0..15 -> A nonzero (Z clear) when its $7E:109D-$109E bit is set.
  a.label('wRegionBitUnlocked');
  a.emit(0xc2, 0x20);
  a.andImm16(0x00ff);
  a.staLong(SCRATCH.worldTmp2);
  a.emit(0x4a);
  a.emit(0x4a);
  a.emit(0x4a); // /8 -> byte index
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.ldaLongX(0x7e109d);
  a.staLong(SCRATCH.worldTmp4);
  a.ldaLong(SCRATCH.worldTmp2);
  a.andImm(0x07);
  a.emit(0xaa);
  a.ldaLongX(D_BASE + D.bitMasks);
  a.andLong(SCRATCH.worldTmp4);
  a.emit(0x60);

  // Derive the effective region (locked-skip), record/visible counts and start
  // entry state for the current workLo setup byte.
  a.label('wEvaluateSetup');
  a.ldaLong(SCRATCH.workLo);
  a.andImm(0x0f);
  a.staLong(SCRATCH.worldTmp0); // requested region
  a.ldaImm(0xff);
  a.staLong(SCRATCH.worldEff);
  a.ldaImm(0x00);
  a.staLong(SCRATCH.worldRecCount);
  a.staLong(SCRATCH.worldVisCount);
  a.staLong(SCRATCH.worldEntryState);
  a.ldaLong(0x7e109d);
  a.oraLong(0x7e109e);
  farBeq('wes_return');
  a.ldaLong(SCRATCH.worldTmp0);
  a.jsr('wRegionBitUnlocked');
  farBne('wes_req');
  a.ldaImm(1);
  a.staLong(SCRATCH.worldSub);
  a.label('wes_scan');
  a.ldaLong(SCRATCH.worldSub);
  a.cmpImm(16);
  farBcs('wes_return');
  a.ldaLong(SCRATCH.worldTmp0);
  a.emit(0x18);
  a.adcLong(SCRATCH.worldSub);
  a.andImm(0x0f);
  a.staLong(SCRATCH.worldTmp1);
  a.jsr('wRegionBitUnlocked');
  farBne('wes_found');
  a.ldaLong(SCRATCH.worldSub);
  a.emit(0x1a);
  a.staLong(SCRATCH.worldSub);
  a.jmp('wes_scan');
  a.label('wes_found');
  a.ldaLong(SCRATCH.worldTmp1);
  a.staLong(SCRATCH.worldEff);
  a.jmp('wes_eff');
  a.label('wes_req');
  a.ldaLong(SCRATCH.worldTmp0);
  a.staLong(SCRATCH.worldEff);
  a.label('wes_eff');
  a.ldaLong(SCRATCH.worldEff);
  a.emit(0xc2, 0x20);
  a.andImm16(0x00ff);
  a.emit(0xaa);
  a.emit(0xe2, 0x20);
  a.ldaLongX(D_BASE + D.regionRecordCounts);
  a.staLong(SCRATCH.worldRecCount);
  a.ldaImm(0);
  a.staLong(SCRATCH.worldIter);
  a.label('wes_loop');
  a.ldaLong(SCRATCH.worldIter);
  a.cmpLong(SCRATCH.worldRecCount);
  farBcs('wes_return');
  a.ldaLong(SCRATCH.worldIter);
  a.jsr('wRecordVisible');
  farBeq('wes_hidden');
  a.ldaLong(SCRATCH.worldVisCount);
  a.emit(0x1a);
  a.staLong(SCRATCH.worldVisCount);
  a.ldaLong(SCRATCH.workLo);
  for (let i = 0; i < 4; i += 1) a.emit(0x4a);
  a.andImm(0x0f);
  a.cmpLong(SCRATCH.worldIter);
  farBne('wes_next');
  a.ldaImm(1);
  a.staLong(SCRATCH.worldEntryState);
  a.jmp('wes_next');
  a.label('wes_hidden');
  a.ldaLong(SCRATCH.workLo);
  for (let i = 0; i < 4; i += 1) a.emit(0x4a);
  a.andImm(0x0f);
  a.cmpLong(SCRATCH.worldIter);
  farBne('wes_next');
  a.ldaImm(2);
  a.staLong(SCRATCH.worldEntryState);
  a.label('wes_next');
  a.ldaLong(SCRATCH.worldIter);
  a.emit(0x1a);
  a.staLong(SCRATCH.worldIter);
  a.jmp('wes_loop');
  a.label('wes_return');
  a.emit(0x60);

  return { data: a.resolve() };
}

export function buildDebugMenu() {
  const gaiaPreview = buildGaiaPreviewData();
  const fieldPreview = buildFieldPreviewData();
  const talkQuotes = buildTalkQuoteData();
  const streams = buildStreams();
  const ids = [...streams.keys()].sort((a, b) => a - b);
  const firstId = STREAM_IDS.top;
  const lastId = ids[ids.length - 1];
  if (ids[0] !== firstId || ids.some((id, i) => id !== firstId + i)) {
    throw new Error('Stream ids are not contiguous');
  }
  if (STREAM_IDS.talkQuoteBase + talkQuotes.streamCount - 1 !== lastId) {
    throw new Error('Talk quote streams must be the last contiguous stream ids');
  }
  if (LAYOUT.streamFile - 0x140000 !== LAYOUT.streamOffset) throw new Error('Stream file offset mismatch');
  if (LAYOUT.talkQuoteFile - 0x140000 !== TALK_QUOTES_LAYOUT.tableOffset) throw new Error('Talk quote file offset mismatch');
  if (LAYOUT.talkQuoteStreamFile !== LAYOUT.talkQuoteFile + talkQuotes.tableBytes) {
    throw new Error('Talk quote stream file offset mismatch');
  }
  const table = new Array(lastId + 2).fill(0);
  for (let i = 0; i < BASE_BOUNDARY_WORDS.length; i += 1) table[i] = BASE_BOUNDARY_WORDS[i];
  table[STREAM_IDS.top] = LAYOUT.streamOffset;
  let offset = LAYOUT.streamOffset;
  let blob = Buffer.alloc(0);
  for (const id of ids) {
    const data = streams.get(id);
    if (id >= STREAM_IDS.talkQuoteBase) {
      const mask = id - STREAM_IDS.talkQuoteBase;
      const streamStart = talkQuotes.streamOffsets[mask];
      const relative = streamStart - talkQuotes.streamOffsets[0];
      if (!data.equals(talkQuotes.streamData.subarray(relative, relative + data.length))) {
        throw new Error(`Talk quote stream 0x${id.toString(16)} does not match the quote block`);
      }
      table[id] = streamStart;
    } else {
      table[id] = offset;
      blob = Buffer.concat([blob, data]);
      offset += data.length;
    }
  }
  table[lastId + 1] = talkQuotes.streamEndOffset;
  if (table[STREAM_IDS.top] !== 0x0f87) throw new Error('Stream table start mismatch');
  const tableBytes = Buffer.alloc(table.length * 2);
  table.forEach((value, i) => tableBytes.writeUInt16LE(value, i * 2));

  const stub = buildStub();
  const handlerProgram = buildHandlerProgram();
  const handler = handlerProgram.resolve();
  const moneyEditor = buildMoneyEditor(handlerProgram);
  const magicEditor = buildMagicEditor(handlerProgram);
  const magicEditorStrings = buildMagicEditorStrings();
  const magicPreview = buildMagicShopPreview(handlerProgram);
  const partyEditor = buildPartyEditor(handlerProgram);
  const toggles = buildToggles(handlerProgram);
  const toggleData = toggles.data;
  const worldData = buildWorldMapData();
  const worldUnlocks = buildWorldUnlocks(handlerProgram, worldData).data;
  const battleRank = buildBattleRank(handlerProgram).data;
  const audioTracks = buildAudioTrackData();
  const tableEndFile = LAYOUT.tableFile + tableBytes.length;
  const moneyEndFile = LAYOUT.moneyEditorFile + moneyEditor.length;
  const magicEditorEndFile = LAYOUT.magicEditorFile + magicEditor.length;
  const magicEditorStringsEndFile = LAYOUT.magicEditorStringsFile + magicEditorStrings.data.length;
  const magicEndFile = LAYOUT.magicPreviewFile + magicPreview.length;
  const partyEndFile = LAYOUT.partyEditorFile + partyEditor.length;
  const toggleEndFile = LAYOUT.toggleFile + toggleData.length;
  const worldEndFile = LAYOUT.worldFile + worldUnlocks.length;
  const worldDataEndFile = LAYOUT.worldDataFile + worldData.data.length;
  const battleRankEndFile = LAYOUT.battleRankFile + battleRank.length;
  const audioTracksEndFile = LAYOUT.audioTracksFile + audioTracks.data.length;
  const talkQuotesEndFile = LAYOUT.talkQuoteFile + talkQuotes.data.length;
  const gaiaEndFile = LAYOUT.gaiaFile + gaiaPreview.data.length;
  if (tableEndFile > LAYOUT.moneyEditorFile) throw new Error('Stream table overlaps Edit Money editor');
  if (LAYOUT.magicEditorStringsFile < LAYOUT.stubFile + stub.length) throw new Error('Edit Magic strings overlap trigger stub');
  if (magicEditorStringsEndFile > LAYOUT.magicPreviewFile) throw new Error('Edit Magic strings overlap magic preview code');
  if (moneyEndFile > LAYOUT.magicEditorFile) throw new Error('Money editor code overlaps Edit Magic editor code');
  if (magicEditorEndFile > LAYOUT.stubFile) throw new Error(`Edit Magic editor code overlaps trigger stub (${magicEditor.length} bytes at 0x${LAYOUT.magicEditorFile.toString(16)}, gap ${LAYOUT.stubFile - LAYOUT.magicEditorFile})`);
  if (LAYOUT.stubFile + stub.length > LAYOUT.magicPreviewFile) throw new Error('Trigger stub overlaps magic preview code');
  if (magicEndFile > LAYOUT.partyEditorFile) throw new Error('Magic preview code overlaps party editor code');
  if (partyEndFile > LAYOUT.gaiaFile) throw new Error('Party editor code overlaps Gaia preview data');
  if (gaiaEndFile > LAYOUT.handlerFile) throw new Error('Gaia preview data overlaps handler');
  if (LAYOUT.handlerFile + handler.length > LAYOUT.fieldPreviewFile) throw new Error('Handler overlaps field preview data');
  if (LAYOUT.fieldPreviewFile + fieldPreview.length > 0x140000) throw new Error('Field preview data does not fit bank $27');
  if (LAYOUT.streamFile + blob.length > LAYOUT.toggleFile) throw new Error('Stream blob overlaps Toggles screen');
  if (toggleEndFile > LAYOUT.worldFile) throw new Error('Toggles screen overlaps World Unlocks code');
  if (worldEndFile > LAYOUT.worldDataFile) throw new Error('World Unlocks code overlaps World Unlocks data');
  if (worldDataEndFile > LAYOUT.battleRankFile) throw new Error('World Unlocks data overlaps Battle Rank screen');
  if (battleRankEndFile > LAYOUT.audioTracksFile) throw new Error('Battle Rank screen overlaps Audio track metadata');
  if (audioTracksEndFile > LAYOUT.talkQuoteFile) throw new Error('Audio track metadata overlaps FRIENDLY talk quotes');
  if (talkQuotesEndFile > LAYOUT.bank28EndFile) throw new Error(`FRIENDLY talk quotes do not fit bank $28 tail (${talkQuotes.data.length} bytes at 0x${LAYOUT.talkQuoteFile.toString(16)})`);

  const padHook = Buffer.from([0x5c, ...wordBytes(LAYOUT.stubCpu & 0xffff), 0x27, 0xea]);
  const sysHook = Buffer.from([0x5c, ...wordBytes(LAYOUT.handlerCpu & 0xffff), 0x27]);
  const walkHookCpu = LAYOUT.toggleCpu + toggles.walkHookOffset;
  const symbolHookCpu = LAYOUT.toggleCpu + toggles.symbolHookOffset;
  const eventHookCpu = LAYOUT.toggleCpu + toggles.eventHookOffset;
  if (walkHookCpu > 0x28ffff || symbolHookCpu > 0x28ffff || eventHookCpu > 0x28ffff) {
    throw new Error('Toggles hook stub escapes bank $28');
  }
  const walkHook = Buffer.from([
    0x5c,
    ...wordBytes(walkHookCpu & 0xffff),
    (walkHookCpu >> 16) & 0xff,
    0xea, 0xea, 0xea, 0xea
  ]);
  const symbolHook = Buffer.from([
    0x5c,
    ...wordBytes(symbolHookCpu & 0xffff),
    (symbolHookCpu >> 16) & 0xff
  ]);
  const eventHook = Buffer.from([
    0x5c,
    ...wordBytes(eventHookCpu & 0xffff),
    (eventHookCpu >> 16) & 0xff
  ]);
  const streamIds = ids;
  const itemPages = [];
  for (let page = 1; page <= ITEM_PAGE_COUNT; page += 1) {
    itemPages.push({
      page,
      streamId: STREAM_IDS.itemBase + (page - 1),
      slotStart: itemSlotStart(page),
      slotCount: itemSlotCount(page)
    });
  }

  const module = {
    id: 'debug-en',
    tier: 3,
    releaseLabel: 'QoL',
    status: 'verifying',
    summary: 'EN-only development debug menu: Magic-style top page, three-digit Map Warp selector with rich area/scene/X-Y/Sub Map preview, six-slot Edit Party roster and stat editor, six-slot Edit Magic roster with per-school levels and spell masks, 11-page inventory editor with ROM item names, a gold/jewel counter digit editor, field-command subpages for rewards, audio with an album-track/two-line title preview, the 0C city overlay, the 0C40-0C5F magic-shop stocks, a guarded 0D world-map setup page with a named World Unlocks bitfield editor for $7E:109D-$10A8, battles and screen effects, a 256-bit reward-flag overview, Walk Thru Walls / Symbol Aggro (NORMAL/PASSIVE/HUNT/FRIENDLY with sprite-class FRIENDLY contact talk quotes) toggles, and a Battle Rank editor with stage/tier readouts, a safe world check and a Y world-state reset.',
    targets: ['en'],
    requires: [],
    recommends: [],
    provides: ['debug.en-menu'],
    conflicts: [],
    owns: {
      rom: [
        '0x86C4-0x86C8',
        '0x8D71-0x8D78',
        '0xC1AD-0xC1B0',
        '0xC797-0xC79A',
        '0x2223-0x2226',
        `0x138000-0x${(LAYOUT.tableFile + tableBytes.length - 1).toString(16).toUpperCase()}`,
        `0x${LAYOUT.moneyEditorFile.toString(16).toUpperCase()}-0x${(moneyEndFile - 1).toString(16).toUpperCase()}`,
        `0x${LAYOUT.magicEditorFile.toString(16).toUpperCase()}-0x${(magicEditorEndFile - 1).toString(16).toUpperCase()}`,
        `0x139000-0x${(LAYOUT.stubFile + stub.length - 1).toString(16).toUpperCase()}`,
        `0x${LAYOUT.magicEditorStringsFile.toString(16).toUpperCase()}-0x${(magicEditorStringsEndFile - 1).toString(16).toUpperCase()}`,
        `0x${LAYOUT.magicPreviewFile.toString(16).toUpperCase()}-0x${(magicEndFile - 1).toString(16).toUpperCase()}`,
        `0x${LAYOUT.partyEditorFile.toString(16).toUpperCase()}-0x${(partyEndFile - 1).toString(16).toUpperCase()}`,
        `0x${LAYOUT.gaiaFile.toString(16).toUpperCase()}-0x${(gaiaEndFile - 1).toString(16).toUpperCase()}`,
        `0x${LAYOUT.handlerFile.toString(16).toUpperCase()}-0x${(LAYOUT.handlerFile + handler.length - 1).toString(16).toUpperCase()}`,
        `0x${LAYOUT.fieldPreviewFile.toString(16).toUpperCase()}-0x${(LAYOUT.fieldPreviewFile + fieldPreview.length - 1).toString(16).toUpperCase()}`,
        `0x${LAYOUT.streamFile.toString(16).toUpperCase()}-0x${(LAYOUT.streamFile + blob.length - 1).toString(16).toUpperCase()}`,
        `0x${LAYOUT.toggleFile.toString(16).toUpperCase()}-0x${(toggleEndFile - 1).toString(16).toUpperCase()}`,
        `0x${LAYOUT.worldFile.toString(16).toUpperCase()}-0x${(worldEndFile - 1).toString(16).toUpperCase()}`,
        `0x${LAYOUT.worldDataFile.toString(16).toUpperCase()}-0x${(worldDataEndFile - 1).toString(16).toUpperCase()}`,
        `0x${LAYOUT.battleRankFile.toString(16).toUpperCase()}-0x${(battleRankEndFile - 1).toString(16).toUpperCase()}`,
        `0x${LAYOUT.audioTracksFile.toString(16).toUpperCase()}-0x${(audioTracksEndFile - 1).toString(16).toUpperCase()}`,
        `0x${LAYOUT.talkQuoteFile.toString(16).toUpperCase()}-0x${(talkQuotesEndFile - 1).toString(16).toUpperCase()}`,
        ...LAYOUT.boundaryReaderFiles.map((file) => `0x${file.toString(16).toUpperCase()}-0x${file.toString(16).toUpperCase()}`)
      ],
      ram: ['0x7FE800-0x7FE87B'],
      flags: [],
      text: []
    },
    mappingDebt: [
      'Edit Magic (SYS 0x09 mode 0x07 at $27:895C, file 0x13895C) lists the six $80-byte party records at $7E:0000-$7E:02FF with the stored 8-byte name and character ID (+$0A); Up/Down wraps the six slots, A opens the school list and B returns to the top page. The school list pages through the ten schools (five per page, auto-flipping at 4/5) showing current level (+$26..+$2F), max level (+$30..+$39) and learned-spell mask (+$3A..+$43); A opens the school editor. The editor edits current level and max level (0-255 wrapping) plus the eight learned-spell bits (0-7) with the active field red; Left/Right cycles fields, Up/Down adjusts values or toggles a spell bit, A writes current level, max level and mask to the record and returns to the list, and B discards the working copy and returns to the list. Working bytes live at $7F:E840-$7F:E845.',
      'Edit Party (SYS 0x09 mode 0x06 at $27:970F, file 0x13970F) lists the six $80-byte party records at $7E:0000-$7E:02FF with the stored 8-byte name, character ID (+$0A) and current/max HP (+$0E..+$11). Up/Down wraps the six slots, A opens the slot editor and B returns to the top page. The slot editor edits character ID 0-59, current HP 0-999, max HP 0-999 and the eight saved stats at +$16..+$1D (0-99 each) in a two-column grid with red active field; Left/Right cycles fields, Up/Down wraps values, A clamps HP to max, writes the record plus the live stat mirror at +$1E..+$25 and returns to the roster, and B discards the working copy stored in $7F:E833-$7F:E83F and returns to the roster.',
      'Edit Money opens a 7-decimal-digit editor over the live counters: gold is the 16-bit little-endian value at $7E:1006-$1007 (0000-9999) and jewels is the byte at $7E:1008 (000-255). The overlay shows GOLD dddd and JEWELS ddd with the active digit red; Left/Right wraps the 7 digits (starting on the gold 1s digit), Up/Down cycles the active digit, jewel digit ranges keep the value inside 0-255 (hundreds 0-2; tens 0-5 and ones 0-5 as needed, clamping lower digits at 255), A writes the computed gold bytes and jewel byte on confirm, and B cancels without writing; both return to the top page. Code lives in a separate $27:8200 block reached by SYS 0x53 from the $27:CA00 handler so the handler stays inside its remaining window.',
      'Edit Items shows each slot as slot, decimal ID, decimal quantity and the EN item name read live from the base-ROM 504-slot table at $21:8000 (16-byte records; EMPTY for ID $FF or an empty slot); the 29-column box has 27 interior columns and rows stop at 16 name glyphs so the longest entry fits.',
      'Warp apply path copies the confirmed scratch word to $15F0-$15F1 and calls $01:8005, leaves $7E:1009-$100A for FieldCmd_Map, invalidates the $7E:15E4/$7E:18D8/$7E:18DA visual cache keys, then rewrites the previous-map record ($7E:111D-$1120/$7E:11A1) to a same-area _01 hub (or restores the pre-warp copy for hub, sentinel and unmapped targets) so real $08FE/$08FF exits do not bounce through recent warps.',
      'Map Warp edits only the three low hex nibbles of the field word (thousands fixed at 0; hundreds 5-8, tens/ones 0-F; starts on the 1s digit with Left/Right wrapping through the hundreds, tens and ones digits) and clamps out-of-range entry words into $0500-$08FF; the active digit is redrawn in red via $7E:1296=$24 and restored from $7F:E824. The preview shows AREA ID with the raw area byte and literal record `+7` area name, SCENE as the GaiaLabs scene key in thin digits, X/Y from $19:E802 + index*4, and the manual Sub Map label from the sparse sidecar table (VOID for *unused* sidecar labels, UNLABELED on a miss). Area and scene strings are interned into 1,024 x 2-byte row indexes plus offset tables; shared-byte aliases (Kant Isle/Mazewood) keep literal area names and show the Gaia scene separately.',
      'Field Cmds subpages cover $0900-$09FF item rewards, $0A00-$0AFF gold/jewel rewards, $0B00-$0BFF audio with an album-track/two-line title preview, $0C00-$0CFF city overlay, the $0C40-$0C5F magic-shop stocks, $0D00-$0DFF the world-map picker, $0E00-$0EFF battles, the decoded $0Fxx screen-effect parameters, and the $10FD-$111C reward-flag overview; confirm reloads a clean field through kind 4 and then dispatches the selected word.',
      'The Field Cmds Audio (0B) page reads the tracked sidecar data/references/rs1-audio-tracks.json through tools/audio-track-metadata.mjs and embeds it at $28:E200 (file 0x146200): 45 x 5-byte entries for $0B00-$0B2C (album-track byte, 0 = none; LE16 line1 pointer; LE16 line2 pointer) followed by interned $FF-terminated glyph title strings. The 0B00-0B2C sequence type shows ALBUM dd (or NONE for [Inn]/[SFX]) at row 14 and the two-line title at rows 16 and 18 with the audio control rows L/R DIGIT  U/D VALUE and A APPLY  B BACK; RAW SOUND, ZERO POINTER and OUT OF BOUNDS show only the control rows. The validator enforces all 45 keys in ID order, album numbers 1-38, numeric album ordering with unnumbered last, and 26-character one-or-two-line titles before glyph cleanup.',
      'The Field Cmds top menu adds Magic Shops between City Ovl and World Map; it opens the 0C40-0C5F magic-shop stock preview through SYS 0x5A at $27:9400 ($139400). workLo holds the low byte 0C40 (school nibble 0-9 plus bit 4 for basic/advanced); Up/Down wraps the ten real schools (Fire through Mirage), skipping the filler nibbles 0C4A-0C4F/0C5A-0C5F, Left/Right toggles basic/advanced (0C4x/0C5x), and the header shows the word plus BASIC/ADVANCED and the school name. Basic rows show slots 1-7, advanced rows add slot 8 (the ultimate); each row shows slot, spell name (up to 18 glyphs), price and level. A confirms the selected 0C4x/0C5x word for dispatch through the clean kind-4 reload, and B returns to Field Cmds.',
      'Reward Flags (SYS 0x20) browses the 256 reward flags in $10FD-$111C as 8 pages of 4 bytes. Each row shows the byte address and its 8 bits (bit 0 left); Up/Down wraps the 4 rows, Left/Right wraps the 8 bits, L/R wraps the 8 pages, A toggles the selected bit through rewardFlagToggle, and B returns to the caller without dispatching a field command (Field Cmds for direct entry, or the originating reward page after the Y shortcut). Item Rwd/Gold Rwd show X RESET FLAG  Y FLAGS; Y calls loadRewardFlagPos (low >> 5, (low >> 3) & 3, low & 7) and shares flagOverviewLoop with SYS 0x20, saving/restoring workLo/workHi through origLo/origHi so B returns to the same reward page. The packed glyph-string helper reads $FF-terminated strings from bank $27 so the new overlay stays inside the $27:CA00 window.',
      'The Field Cmds City Overlay page edits the 0Cxx low byte (left/right nibble, up/down value), previews the generated 32-entry $09:BC00 sound/field-word table for 0C60-0C7F, and classifies the eight event-script-12 special checks plus the $78 table gate: 0C60-0C77 fall through to $0FF1 while 0C78-0C7F play the row sound and dispatch the row field word.',
      'The Field Cmds World Map setup page (SYS 0x0E at $28:AC00, file 0x142C00) edits the $0Dxx region/start entry and shows the readable region name, effective locked-skip region, visible/record entry counts, start-entry name or OUT OF RANGE, and a CANNOT OPEN reason when no region bits are set, the region has no visible entries, or the start entry is out of range/hidden. X opens the World Unlocks editor for $7E:109D-$109E (16 named region bits, LOW/HIGH rows) and $7E:109F-$10A8 (ten named area bytes, four-row bit grid): Left/Right picks a bit, Up/Down changes row/byte, A toggles the live bit, L/R switches tabs, X opens mode-filtered safe/all/none presets with broken-location and zero-region warnings, and B returns to setup. The stub validates the picker result against the visible entries at $7F:2B50 ($7E:1234 count), accepts returned 0Dxx region-switch words as a clean reload, reloads the current field through kind 4, and rejects unmatched, hidden or empty results without dispatching them; map words $0500-$08FF use the warp/hub path and other confirmed command classes dispatch once.',
      'Right-aligned debug values use SYS 09 mode 04 fixed-width putChar glyphs (ending at $FF), so mid-row Col jumps no longer leave the EN variable-width-font pixel cursor stale and garble the Field Cmds labels.',
      'Item names come from the untouched EN name table at $21:8000 (file 0x108000, 504 x 16 bytes): SYS 09 mode 05 reads the slot ID at the operand $7E address and printItemName walks at most 16 DDST glyph bytes until $FF, with an EMPTY fallback for $FF or an empty slot.',
      'The Field Cmds Item Rwd overlay adds a NAME row at row 14 col 3 (up to 16 glyphs) that prints the $21:8000 name for the reward byte at $1D:FAC0[workLo low] through the same printItemName helper as Edit Items (EMPTY for $FF or an empty record), and moves FLAG NEW/SET to row 16.',
      'Field Cmds Item Rwd and Gold Rwd add X RESET FLAG and Y FLAGS controls. X clears the 256-bit wear flag for the selected low byte in $10FD-$111C ($10FD + (low >> 3), bit low & 7) through rewardFlagClear so 09xx/0Axx rewards can re-trigger; the display flips back to FLAG NEW immediately. Y opens the Reward Flags overview at the matching flag bit and B returns to the same reward page with the edited word restored; Audio and Battles ignore X and Y, with Audio showing its two audio control rows and Battles keeping the two plain control rows. The SYS handler moved to $27:970F (file 0x13970F) to make room before the field preview at $27:F400.',
      'Battle Rank (SYS 0x09 mode 0x09 at $28:D300, file 0x145300) is the eighth top-page row, opened through stream 0x6E. It edits the 16-bit event rank at $7E:1125-$7E:1126 as four decimal digits (0-9998; rank 9999 is blocked because the stage-32 next threshold is 9999 and would advance past the 34-entry stage-record table). Left/Right selects the digit, Up/Down changes it, A writes the rank and returns to the top page, and B cancels. The screen shows the live stage ($7E:10F5, clamped display 32 as MAX) and the derived formation tier from formation_value_thresholds. X performs a safe world check: it saves the working rank, runs event script $16 ($00:8021 EventScriptRun_Bank00) without reloading the field, and displays the stage before and after the check. Y performs a deliberate world-state reset: it saves the working rank, computes the target stage 0-32 from $09:BC60, sets $7E:10F5 directly, replays the 34 x 48-byte $1C:F0A0 stage records over the 96 nibbles at $7E:10BD-$10EC from a zero base with the game rules (F skip, current >= D skip, local nibbles 0-15/80-95 overwrite, E increments, otherwise max), and preserves any non-zero nibble that differs from the live stage canonical value (sticky markers and non-rank flags). It sets $10BC=1, stays on the screen and shows WORLD RESET old TO new; state lives at $7F:E865-$7F:E87A.',
      'Toggles (SYS 0x09 mode 0x08 at $28:A2C4, file 0x1422C4) draws WALK THRU WALLS OFF/ON and SYMBOL AGGRO NORMAL/PASSIVE/HUNT/FRIENDLY with the selected row red; Up/Down wraps the two rows, Left/Right and A change the selected value, and B returns to the top page. State lives at $7F:E850 (walk flag), $7F:E851 (aggro mode 0 normal / 1 passive / 2 hunt / 3 friendly), $7F:E852 (init marker $A5) and $7F:E853 (selected row); the page initializes the state when the marker is not $A5. Hook $01:8D71 ($28 block) replays `LDA $11A0; BIT #$0080; BNE $01:8DB3` when off and, when on, blocks destinations outside 0..$7F ($AA/$AC) at $01:8E4E before jumping to $01:8DE8, bypassing only the tile/layer passability gate while leaving StepBlockFlagsCheck, NPC touch/step events and the 128x128 map-edge bound intact. Hook $01:C797 replays `LDA $CA; CMP #$F0` in normal mode; passive mode redirects $F3/$F4 symbols whose event high byte is $0E or whose event word is `$035B` (dragon-quest talk symbols) to the random-wander body at $01:C7CC; hunt mode redirects $F0-$F3 symbols with event high byte $0E to the chase body at $01:C81D; friendly mode shares passive calm movement and intercepts queued $0Exx contact events at FieldEventStart ($01:C1AD). For FRIENDLY it clears $7E:18F6-$18F7 and $7E:180A; when $7E:18F6 bit 6 is set (a player bump or A press through NpcTouchEventCheck) it computes the vanilla talk-window style from the party side relative to eventNpc, resolves the visible sprite class of the triggering NPC at runtime from eventNpc ($7E:15F9), its graphics block ($7E:145D+slot) and Alt bit ($7E:143E+slot bit 7) against the current map tileset offset ($7E:182C, field direct page D=$1800 + $2C), looks up that class in the $28:E63A sprite table, and speaks the matching $28:EC3A stream through RunTextStream_Far; when bit 6 is clear (a symbol walking into the party through NpcLeaderTileCheck) it returns silently without opening a quote or battle. It restores the caller style and returns through $01:C2A3; $035B talk and $09/$0A/$0C scripted triggers stay intact.',
      'FRIENDLY contact talk quotes live at $28:E63A (file 0x14663A): a 1,536-byte one-byte-per-entry sprite lookup table covers 32 object sets x 24 tile blocks x 2 Alt states (index tilesetOffset + block*2 + alt). Each entry holds the stream id 0x88 + sprite-class index (33 visible sprite classes from data/references/rs1-monster-families.json spriteClasses); unused entries and the single_tile_blocks path fall back to stream 0xA9. Thirty-four two-line quote streams 0x88-0xA9 follow at $28:EC3A (file 0x146C3A), ending in TextCmd_End. The FieldEventStart hook speaks the quote through RunTextStream_Far only for player-initiated contacts (bump or A press) with the vanilla window style $15FA computed from the party side (0 below, 1 left, 2 above, 3 right), holding $1880 bit 5 while FRIENDLY suppresses the battle.'
    ],
    patches: [
      {
        id: 'debug-en.pad-hook',
        op: 'write',
        offset: `0x${LAYOUT.padHookFile.toString(16)}`,
        bytes: hex(padHook),
        note: 'FieldPadAXLR ($01:86C4): JML $27:9000 + NOP; displaced LDA $1200; BIT #$80 is replayed in the stub.'
      },
      {
        id: 'debug-en.walk-hook',
        op: 'write',
        offset: `0x${LAYOUT.walkHookFile.toString(16)}`,
        bytes: hex(walkHook),
        note: `PartyStepCheck ($01:8D71): JML $28:${(walkHookCpu & 0xffff).toString(16).toUpperCase()}, four NOPs. With the Toggles marker/state active and WALK THRU WALLS ON it blocks destinations outside 0..$7F ($AA/$AC) at $01:8E4E and otherwise jumps to $01:8DE8; otherwise it replays LDA $11A0; BIT #$0080; BNE $01:8DB3 and resumes at $01:8D79.`
      },
      {
        id: 'debug-en.symbol-hook',
        op: 'write',
        offset: `0x${LAYOUT.symbolHookFile.toString(16)}`,
        bytes: hex(symbolHook),
        note: `NpcPath_Random ($01:C797): JML $28:${(symbolHookCpu & 0xffff).toString(16).toUpperCase()}. Normal mode replays LDA $CA; CMP #$F0 at $01:C79B; passive and friendly redirect $F3/$F4 combat symbols (event high byte $0E) or dragon-quest talk symbols (event word $035B) to $01:C7CC; hunt redirects $F0-$F3 combat symbols to $01:C81D.`
      },
      {
        id: 'debug-en.event-hook',
        op: 'write',
        offset: `0x${LAYOUT.eventHookFile.toString(16)}`,
        bytes: hex(eventHook),
        note: `FieldEventStart ($01:C1AD): JML $28:${(eventHookCpu & 0xffff).toString(16).toUpperCase()}. With the Toggles marker active, SYMBOL AGGRO FRIENDLY (mode 3) and a pending field command whose high byte is $0E, it clears $7E:18F6-$18F7 and $7E:180A. If $7E:18F6 bit 6 is set (player bump or A press), it computes the vanilla talk-window style $15FA from the party side relative to eventNpc, resolves the triggering NPC's visible sprite class from $7E:15F9, $7E:145D+slot, $7E:143E+slot and the current tilesetOffset at $7E:182C (field direct page D=$1800 + $2C), looks up the class stream id in the $28:E63A table, speaks the matching stream 0x88-0xA9 at $28:EC3A through RunTextStream_Far, restores $15FA, and returns through bank $01's FieldNoOp2 RTS ($01:C2A3) after restoring the caller's X/Y index width; if bit 6 is clear (symbol walked into the party), it returns silently without a quote or battle. Otherwise it replays REP #$20; LDA $F0 and resumes at $01:C1B1.`
      },
      {
        id: 'debug-en.stream-table',
        op: 'write',
        offset: `0x${LAYOUT.tableFile.toString(16)}`,
        bytes: hex(tableBytes),
        note: `Bank $27 system-stream boundary table: words 0x00..0x${(lastId + 1).toString(16)}; existing streams 0..0x6A copied unchanged.`
      },
      {
        id: 'debug-en.money-editor',
        op: 'write',
        offset: `0x${LAYOUT.moneyEditorFile.toString(16)}`,
        bytes: hex(moneyEditor),
        note: 'SYS 0x53 Edit Money digit editor at $27:8200: decomposes $7E:1006-$1007 (gold 0000-9999) and $7E:1008 (jewels 000-255) into seven decimal digits, red active digit, Left/Right selects, Up/Down changes, A saves the counters and B cancels, all returning to the top page.'
      },
      {
        id: 'debug-en.magic-editor',
        op: 'write',
        offset: `0x${LAYOUT.magicEditorFile.toString(16)}`,
        bytes: hex(magicEditor),
        note: 'SYS 0x09 mode 0x07 Edit Magic roster, school list and school editor at $27:895C: lists the six $7E:0000-$7E:02FF party records (stored name, character ID), opens the ten-school list with current/max levels (+$26..+$39) and learned-spell mask (+$3A..+$43) five schools per page (0C-0F/10-13 display style), and edits current level, max level (0-255) and the eight spell bits with A saving to the record and B discarding; B on the roster returns to the top page.'
      },
      {
        id: 'debug-en.magic-editor-strings',
        op: 'write',
        offset: `0x${LAYOUT.magicEditorStringsFile.toString(16)}`,
        bytes: hex(magicEditorStrings.data),
        note: 'Edit Magic string pool at $27:92E2: packed glyph strings for the roster/school/editor headers, hints and 0C-0F style status text, plus the ten 8-byte padded school names.'
      },
      {
        id: 'debug-en.magic-preview',
        op: 'write',
        offset: `0x${LAYOUT.magicPreviewFile.toString(16)}`,
        bytes: hex(magicPreview),
        note: 'SYS 0x5A magic-shop stock preview at $27:9400: browses the ten real schools 0-9 (0C40-0C49/0C50-0C59; Up/Down wraps 0-9 and skips the 0C4A-0C4F/0C5A-0C5F filler nibbles, Left/Right basic/advanced), draws 7 basic or 8 advanced stock rows with slot, spell name, 4-digit price and level; A confirms the field word and B cancels.'
      },
      {
        id: 'debug-en.party-editor',
        op: 'write',
        offset: `0x${LAYOUT.partyEditorFile.toString(16)}`,
        bytes: hex(partyEditor),
        note: 'SYS 0x09 mode 0x06 Edit Party roster and slot editor at $27:970F: lists the six $7E:0000-$7E:02FF party records (stored name, character ID, current/max HP), then edits character ID, HP, max HP and the eight saved stats (+$16..+$1D, refreshing the live mirror +$1E..+$25); A saves and B cancels, both return to the roster; B on the roster returns to the top page.'
      },
      {
        id: 'debug-en.trigger-stub',
        op: 'write',
        offset: `0x${LAYOUT.stubFile.toString(16)}`,
        bytes: hex(stub),
        note: 'L+R+Start trigger stub, original field-map word save, field reload, safe warp apply via $01:8005, and 0D world-picker result handling (validate $15F0-$15F1 against the $7F:2B50 visible entries and $7E:1234 count, clean kind-4 reload, map-word warp/hub routing, or non-map dispatch).'
      },
      {
        id: 'debug-en.sys-handler',
        op: 'write',
        offset: `0x${LAYOUT.handlerFile.toString(16)}`,
        bytes: hex(handler),
        note: 'TextSys_Nop replacement dispatch: SYS 08 Map Warp three-digit selector and rich preview, SYS 09 print helper (mode 04 inline fixed-width glyphs, mode 05 item-name lookup from $21:8000, mode 06 Edit Party dispatch, mode 07 Edit Magic dispatch, mode 08 Toggles dispatch, mode 09 Battle Rank dispatch), SYS 0A item slot editor with ROM item-name preview, SYS 0C field-command editor with the Item Rwd ROM item-name preview, dynamic GOLD/JEWELS reward label and X reward-flag reset, SYS 0D screen-effect selector, SYS 0E world-map picker setup, SYS 0F city-overlay table editor, SYS 0x20 reward-flag overview with selected reward readout and packed glyph strings, SYS 0x53 dispatch to the $27:8200 gold/jewel editor, and SYS 0x5A dispatch to the $27:9400 magic-shop preview; all other SYS ids fall through to code_0020D2.'
      },
      {
        id: 'debug-en.field-preview',
        op: 'write',
        offset: `0x${LAYOUT.fieldPreviewFile.toString(16)}`,
        bytes: hex(fieldPreview),
        note: 'Field-command preview data at $27:F400: 16 screen-effect values, one-byte name offsets and glyph names, 128 event-battle W0/W1/W2 records, then 32 city-overlay sound/field-word records at $27:F800, all copied from the generated reference table.'
      },
      {
        id: 'debug-en.gaia-preview',
        op: 'write',
        offset: `0x${LAYOUT.gaiaFile.toString(16)}`,
        bytes: hex(gaiaPreview.data),
        note: 'Map Warp preview lookup at $27:A000: 1,024 x two-byte interned area/scene row indexes, 1,024-word return-hub table, area/scene offset tables, sparse Sub Map label table (word, string offset, $FFFF terminator), special strings and glyph string pool.'
      },
      ...LAYOUT.boundaryReaderFiles.map((file, index) => ({
        id: `debug-en.boundary-reader-${index + 1}`,
        op: 'write',
        offset: `0x${file.toString(16)}`,
        bytes: '27',
        note: 'Redirect EN system-stream boundary reader from bank $28 to bank $27.'
      })),
      {
        id: 'debug-en.sys-hook',
        op: 'write',
        offset: `0x${LAYOUT.sysNopFile.toString(16)}`,
        bytes: hex(sysHook),
        note: `TextSys_Nop ($00:A223): JML $27:${(LAYOUT.handlerCpu & 0xffff).toString(16).toUpperCase().padStart(4, '0')} (SYS 0x09 mode 0x06 Edit Party, mode 0x07 Edit Magic, mode 0x08 Toggles and mode 0x09 Battle Rank screens, SYS 0x53 money editor and SYS 0x5A magic-shop stock browser are dispatched from this handler).`
      },
      {
        id: 'debug-en.streams',
        op: 'write',
        offset: `0x${LAYOUT.streamFile.toString(16)}`,
        bytes: hex(blob),
        note: `Bank $28 stream payload for stream ids 0x${firstId.toString(16)}..0x${lastId.toString(16)} (${blob.length} bytes); first stream starts at offset 0x0F87.`
      },
      {
        id: 'debug-en.toggles',
        op: 'write',
        offset: `0x${LAYOUT.toggleFile.toString(16)}`,
        bytes: hex(toggleData),
        note: `SYS 0x09 mode 0x08 Walk Thru Walls / Symbol Aggro toggle screen and the bank-$01 hook stubs at $28:A2C4 (${toggleData.length} bytes): walk hook at $28:${(walkHookCpu & 0xffff).toString(16).toUpperCase()}, symbol hook at $28:${(symbolHookCpu & 0xffff).toString(16).toUpperCase()}, event hook at $28:${(eventHookCpu & 0xffff).toString(16).toUpperCase()}.`
      },
      {
        id: 'debug-en.world-unlocks',
        op: 'write',
        offset: `0x${LAYOUT.worldFile.toString(16)}`,
        bytes: hex(worldUnlocks),
        note: `SYS 0x0E World Map setup page and World Unlocks editor at $28:AC00 (${worldUnlocks.length} bytes): readable region/entry labels, visible/record counts, locked-region feedback, no-region/no-entry/bad-entry/hidden-entry open guards, and the named region/area bitfield editor with live bit warnings and safe/all/none presets.`
      },
      {
        id: 'debug-en.world-data',
        op: 'write',
        offset: `0x${LAYOUT.worldDataFile.toString(16)}`,
        bytes: hex(worldData.data),
        note: `World Unlocks data block at $28:C800 (${worldData.data.length} bytes): 16 region labels/warnings/record counts, ${worldData.recordCount} named town records across 16 regions, 80 named area bits with broken-bit warnings, six preset value sets and the $FF-terminated glyph string pool.`
      },
      {
        id: 'debug-en.battle-rank',
        op: 'write',
        offset: `0x${LAYOUT.battleRankFile.toString(16)}`,
        bytes: hex(battleRank),
        note: `SYS 0x09 mode 0x09 Battle Rank editor at $28:D300 (${battleRank.length} bytes): four-digit decimal editor for $7E:1125-$7E:1126 clamped to 0-9998, live stage ($7E:10F5) and formation tier readouts, A save / B cancel, X safe world check through event script $16 ($00:8021), and Y world-state reset that sets the stage and rebuilds $7E:10BD-$7E:10EC from the $1C:F0A0 records while preserving non-rank flags, reporting the stage before and after.`
      },
      {
        id: 'debug-en.audio-tracks',
        op: 'write',
        offset: `0x${LAYOUT.audioTracksFile.toString(16)}`,
        bytes: hex(audioTracks.data),
        note: `Audio track metadata at $28:E200 (${audioTracks.data.length} bytes): ${audioTracks.trackCount} x 5-byte entries for $0B00-$0B2C (album-track byte 0=none, LE16 line1/line2 title pointers), then ${audioTracks.stringCount} interned $FF-terminated glyph title strings.`
      },
      {
        id: 'debug-en.talk-quotes',
        op: 'write',
        offset: `0x${LAYOUT.talkQuoteFile.toString(16)}`,
        bytes: hex(talkQuotes.data),
        note: `FRIENDLY contact talk quotes at $28:E63A (${talkQuotes.data.length} bytes): ${talkQuotes.tableBytes}-byte sprite-class lookup table (index tilesetOffset + block*2 + alt; byte = stream id 0x88 + class index 0-32, fallback 0xA9), then ${talkQuotes.streamCount} two-line glyph quote streams 0x88-0xA9 at $28:EC3A ending in TextCmd_End.`
      }
    ],
    evidence: [
      `Generator tools/build-debug-menu-en.mjs; stream ids 0x${firstId.toString(16)}..0x${lastId.toString(16)}; table ${tableBytes.length} bytes; money editor ${moneyEditor.length} bytes at $27:8200; stub ${stub.length} bytes; magic editor strings ${magicEditorStrings.data.length} bytes at $27:92E2; magic preview ${magicPreview.length} bytes at $27:9400; party editor ${partyEditor.length} bytes at $27:970F; handler ${handler.length} bytes; Gaia preview ${gaiaPreview.data.length} bytes; field preview ${fieldPreview.length} bytes; stream blob ${blob.length} bytes; toggles ${toggleData.length} bytes at $28:A2C4; World Unlocks ${worldUnlocks.length} bytes at $28:AC00; World Unlocks data ${worldData.data.length} bytes at $28:C800; Battle Rank ${battleRank.length} bytes at $28:D300; Audio tracks ${audioTracks.data.length} bytes at $28:E200; FRIENDLY talk quotes ${talkQuotes.data.length} bytes at $28:E63A.`,
      `FRIENDLY contact talk quotes at $28:E63A (file 0x14663A, ${talkQuotes.data.length} bytes): ${talkQuotes.tableBytes}-byte sprite-class lookup table indexed by tilesetOffset + block*2 + alt (value = stream id 0x88 + sprite-class index 0-32 from data/references/rs1-monster-families.json, fallback 0xA9 for unknown entries and blocks >= $18), followed by ${talkQuotes.streamCount} two-line quote streams 0x88-0xA9 at $28:EC3A using TextCmd_HalfLine ($2E) and TextCmd_End ($1A).`,

      `Audio track metadata at $28:E200 (file 0x146200, ${audioTracks.data.length} bytes): ${audioTracks.trackCount} 5-byte entries for $0B00-$0B2C and ${audioTracks.stringCount} interned title strings (${audioTracks.titleLines} title lines), validated from data/references/rs1-audio-tracks.json by tools/audio-track-metadata.mjs. The Field Cmds Audio (0B) overlay prints ALBUM dd or NONE on row 14 and the two title lines on rows 16 and 18 for SEQUENCE words; other classifications show no track readout.`,
      `World Map and World Unlocks: the SYS 0x0E setup page evaluates the $0Dxx setup against $7E:109D-$109E region bits and the $7E:109F-$10A8 FlagNibbleGet area bits using bank-$28 town record metadata built from data/en/text.json and tools/save-editor/catalog.mjs. It blocks A unless the requested/effective region is unlocked, has visible entries and the starting record is in range and visible; the stub validates $15F0-$15F1 against the $7F:2B50 visible entry commands ($7E:1234 count) and rejects unmatched results after a clean field reload. The World Unlocks editor toggles live bits in place, warns on zero regions, empty-town regions, and broken Doradol/Iron Rock/Kant Isle bits, and applies safe/all/none presets for regions ($FB1F/$FF1F/$0000) and corrected areas ($FF 37 EF 7F 1F FF 1F 1F 6F F0 / all FF / all 00).`,
      `Walk Thru Walls and Symbol Aggro toggles: the top-page Toggles row opens stream 0x87, which calls SYS 0x09 mode 0x08 and empties to the $28:A2C4 block; the screen edits $7F:E850-$7F:E853 and exits on B through the handler's exitHandlerClearTriggers. Hook $01:8D71 is an 8-byte JML+4 NOP replacement whose stub replays the vanilla 8 bytes until the $A5 marker is present; once active it blocks out-of-bounds $AA/$AC destinations at $01:8E4E before jumping to $01:8DE8; hook $01:C797 is a 4-byte JML whose stub replays LDA $CA; CMP #$F0 for normal mode and tests the $7E:147D/147C + 2*slot event bytes for passive/friendly/hunt redirects: passive and friendly accept event high byte $0E or event word $035B and redirect to $01:C7CC, while hunt accepts event high byte $0E only and redirects to $01:C81D; hook $01:C1AD is a 4-byte JML whose FieldEventStart stub handles FRIENDLY mode 3 with a $0Exx pending command by clearing $7E:18F6-$18F7 and $7E:180A, speaking the sprite-class quote with the vanilla party-side window style only for player-initiated contacts ($F6 bit 6 set), and suppressing silently when a symbol walks into the party; $035B talk and $09/$0A/$0C scripted events remain untouched. Original source bytes are verified by verifyRom.`,
      `Battle Rank: stream 0x6E calls SYS 0x09 mode 0x09 and jumps to the $28:D300 block (file 0x145300, ${battleRank.length} bytes); the handler dispatch compares mode 0x09 and JMLs to $28:D300. Editing is limited to 0-9998, the stage readout clamps to 32/MAX, and the X world check invokes event script $16 ($00:8021) and reports old/new stage from $7E:10F5. Y saves the working rank, derives the target stage from the $09:BC60 threshold words (clamped to 32), sets $7E:10F5 directly, and rebuilds the 96 nibbles at $7E:10BD-$10EC by replaying the 34 x 48-byte $1C:F0A0 records through $1C:F6FF with the game rules while preserving nibbles that differ from the live stage canonical value; it sets $10BC=1 and reports WORLD RESET old TO new.`,
      `Edit Party at $27:970F ($27:970F-$27:9FFF gap, ${partyEditor.length} bytes, entry JMP to its roster loop): the top-page Edit Party row opens stream 0x85, which calls SYS 0x09 mode 0x06. The roster reads the six $80-byte records at $7E:0000-$7E:02FF and shows slot, stored name (+$00..+$07, up to 8 glyphs), character ID (+$0A, 2 digits) and current/max HP (+$0E..+$11, 4-digit decimals) in rows 8/10/12/14/16/18; the selected row is red via $7E:1296=$24 and the inherited attribute is saved/restored through $7F:E824. A copies the selected record to the unused scratch working copy at $7F:E833-$7F:E83F and opens the two-column editor (ID, HP, MAX, STR, VIT, DEX on the left; AGI, INT, WIL, COM, CHA on the right), where Left/Right cycles fields, Up/Down wraps values (ID 0-59, HP/max 0-999, stats 0-99), the active field is red, A clamps HP to max and writes the record plus the live stat mirror at +$1E..+$25, and B discards the working copy; both return to the roster and B on the roster returns to the top page.`,
      'Static prototype verified in EN field state rs1-en-field-20261212.mss (2026-12-26); live verification of wired handlers recorded in session log.',
      'Scratch state moved to $7F:E800-$7F:E83F (untouched bank-$7F tail per 2026-12-27 field/menu/warp access-counter survey); $7E:2000 is the lower map-layer buffer and is no longer written by this module.',
      'Top-page portrait selects roster slot 1 (record 0) by character id; sub-pages call HideSprites so no face overlays page text; top subtitle prints the current save-screen area name from $7E:11A3 via SYS 0x66.',
      `Map Warp preview block at $27:A000 ($13A000): 1,024 x 2-byte rows (area index + non-normal bit, scene index), 1,024-word return-hub table at $0800, area/scene offset tables at $1000/$1100, sparse sorted Sub Map label table at $1300 terminated by $FFFF, specials at $1500/$1520/$1540 and the glyph pool from $1560. AREA ID strings carry the raw two-hex-digit ID (00 Melvir), SCENE digits use the thin glyphs, coordinates read $19:E802 + index*4, and sidecar *unused* labels render VOID while missing labels render UNLABELED; ${gaiaPreview.areaStrings} area strings, ${gaiaPreview.sceneStrings} scene strings, ${gaiaPreview.labelEntries.length} Sub Map labels.`,
      'Field Cmds preview data at $27:F400 ($13F400): screen-effect low bytes and names, 128 event-battle W0/W1/W2 records, and 32 city-overlay sound/field-word records at $27:F800 read from data/references/rs1-field-command-tables.md; reward bytes are read directly from $1D:FAC0 and reward flags from $10FD-$111C. Magic-shop preview data at $27:9400 ($139400) is ${magicPreview.length} bytes carrying 10 schools x 8 spell names, prices and levels (80 rows) plus school names for the 0C40-0C5F selector; the preview opens on 0C40 (basic Fire), shows slots 1-7 for basic and 1-8 for advanced, and cycles only the ten real schools (Up/Down wraps 0-9 and skips the filler nibbles 0C4A-0C4F/0C5A-0C5F).',
      'Field Cmds values render through SYS 09 mode 04 fixed-width glyphs so no mid-row TextCmd_Col VWF cursor state remains stale; the nine-row Field Cmds page (B returns to the top page) includes Reward Flags, City Ovl (0C), Magic Shops (SYS 0x5A) and World Map (0D), with the city page previewing the $09:BC00 table and the event-script-12 branch/fallback routes. Magic Shops opens a 30-column 0C40-0C5F stock preview (SYS 0x5A at $27:9400): Up/Down wraps the ten real schools 0-9 (skipping the filler nibbles A-F and wrapping 9<->0), Left/Right toggles basic/advanced, header shows MAGIC word + BASIC/ADVANCED + school name, slots 1-7 are listed for basic and 1-8 for advanced (ultimate), A confirms and B returns; the Item Rwd hex overlay shows ITEM ID, the ROM item name (printItemName from $21:8000) and FLAG NEW/SET, and the Gold Rwd overlay shows GOLD dddd (reward byte * 20) when bit 7 is clear or JEWELS ddd (reward byte & $7F) when bit 7 is set, with FLAG NEW/SET. SYS 0x20 shows the $10FD-$111C bits as 8 pages x 4 byte rows (address + 8 bits, bit 0 left) with a red cursor, Up/Down rows, Left/Right bits, L/R pages, A toggling through rewardFlagToggle and B returning to Field Cmds; the selected-bit readout shows ITEM ddd and GOLD dddd (reward byte * 20) or JEWELS ddd (reward byte & $7F) from $1D:FAC0[low], and packed glyph strings live in bank $27. The SYS handler starts at $27:CA00 (file 0x13CA00), leaving a 10,752-byte window to the $27:F400 field preview (511 bytes free after the 10,241-byte handler); its SYS 0x09 mode 0x06 branch jumps to the separate $27:970F (file 0x13970F) Edit Party editor, its SYS 0x53 branch jumps to a separate $27:8200 (file 0x138200) Edit Money editor, and its SYS 0x5A branch jumps to the separate $27:9400 (file 0x139400) magic-shop preview block. Edit Money decomposes $7E:1006-$1007 (gold LE16, 0000-9999) and $7E:1008 (jewels byte, 000-255) into seven decimal digits, starts on the gold 1s digit, draws the active digit red via $7E:1296=$24 (inherited attribute saved in $7F:E824), wraps Left/Right across all seven digits, cycles Up/Down within valid ranges (jewel ranges clamp lower digits on entering 2xx so the byte stays <=255), writes the recomputed gold bytes and jewel byte on A, and discards edits on B; both return to the top page; Item Rwd and Gold Rwd show X RESET FLAG  Y FLAGS: X clears the workLo low-byte bit in $10FD-$111C through rewardFlagClear, and Y opens the Reward Flags overview at that bit and returns to the reward page on B through the shared flagOverviewLoop (restoring workLo/workHi through origLo/origHi).'
    ],
    acceptance: [
      'L+R+Start opens the Magic-style debug page; Start alone keeps the normal field PAUSE stream.',
      'Map Warp edits $7E:1009-$7E:100A through a three-digit hex selector with the thousands digit fixed at 0 (hundreds 5-8, tens/ones 0-F, starting on the 1s digit with a red active-digit highlight); the preview shows AREA ID, SCENE, X/Y coordinates and the manual Sub Map label (UNLABELED when absent) as the digits change; A confirms and applies the warp, B cancels and returns.',
      'Top page shows the roster slot 1 character portrait (whatever that record\'s character id is) and the current save-screen area name; sub-pages hide the portrait.',
      'Edit Party lists the six party records at $7E:0000-$7E:02FF with stored name, 2-digit character ID and 4-digit current/max HP; Up/Down wraps the six slots, A opens the selected slot editor and B returns to the top page. The slot editor edits character ID 0-59, current HP 0-999, max HP 0-999 and the eight saved stats 0-99 in a two-column grid with the active field red; Left/Right cycles the 11 fields, Up/Down wraps values, A clamps HP to max and writes the record plus the live stat mirror at +$1E..+$25, and B discards the working copy; both return to the roster.',
      'Edit Items pages through all 11 pages covering slots 1-62 in 29-column boxes (27 interior columns) showing slot, three-digit ID, three-digit quantity and the ROM item name (or EMPTY); it edits ID and quantity at $7E:101D + 2*(slot-1), shows the live name in the slot editor, saves on A, and cancels on B.',
      'Edit Money shows GOLD dddd and JEWELS ddd with a red active digit (7 digits, starting on the gold 1s digit); Left/Right wraps digits and Up/Down cycles the active digit, jewel ranges stay within 000-255, A saves to $7E:1006-$1007 and $7E:1008 and B cancels without writing, both returning to the top page.',
      'Field Cmds opens a nine-row page (Item Rwd 09, Gold Rwd 0A, Reward Flags, Audio 0B, City Ovl 0C, Magic Shops, World Map 0D, Battles 0E, Screen FX 0F); B returns to the top page. The five hex editor pages edit the low byte of 09xx/0Axx/0Bxx/0Cxx/0Exx and show the Item Rwd item ID, ROM item name (or EMPTY) and flag, the Gold Rwd GOLD dddd (reward byte * 20) or JEWELS ddd (reward byte & $7F) label and flag, audio, city-overlay sound/field-word and branch/fallback previews, or battle previews; Screen FX selects the 16 decoded $0Fxx parameters; World Map selects the 0Dxx region/start entry and opens the native picker, whose selection reloads the field and dispatches cleanly (native B returns the region\'s saved default entry; a returned region-switch 0D word stops after the clean reload). Magic Shops opens the 0C40-0C5F stock preview (SYS 0x5A at $27:9400): Up/Down picks one of the ten real schools 0-9 (Fire, Water, Earth, Wind, Light, Dark, Evil, Spirit, Sorcery, Mirage; wrapping 9<->0 and skipping the filler nibbles 0C4A-0C4F/0C5A-0C5F), Left/Right toggles basic/advanced (0C4x/0C5x), the header shows MAGIC word plus BASIC/ADVANCED and the school name, and the 8 stock rows show slot, spell name, price and level for slots 1-7 (basic) or 1-8 (advanced, adding the ultimate); A confirms the selected word and B returns to Field Cmds. Reward Flags opens the 256-bit overview over $10FD-$111C in 8 pages of 4 byte rows showing address and 8 bits (bit 0 left, red cursor); Up/Down wraps rows, Left/Right wraps bits, L/R wraps pages, A toggles the selected bit, and B returns to Field Cmds; the readout shows the selected low byte, bit state and ITEM ddd plus GOLD dddd (reward byte * 20) or JEWELS ddd (reward byte & $7F) from $1D:FAC0. Item Rwd and Gold Rwd add X RESET FLAG, which clears the $10FD-$111C bit for the selected entry and flips the page to FLAG NEW so 09xx/0Axx rewards can trigger again, plus Y FLAGS, which opens the overview at that entry\'s bit and returns to the reward page on B. A confirms, B returns, and confirm reloads the field cleanly before dispatching the chosen field word.',
      'Field Cmds Audio (0B) edits the low byte of 0Bxx and classifies it as RAW SOUND, SEQUENCE, ZERO POINTER or OUT OF BOUNDS. For SEQUENCE ($0B00-$0B2C) the overlay shows ALBUM dd from the sidecar album track (or NONE for unnumbered [Inn]/[SFX] entries) and up to two title lines at rows 16 and 18; its control rows are L/R DIGIT  U/D VALUE / A APPLY  B BACK, and other audio classes show the two rows without a track readout.',
      'Top page adds a seventh Toggles row; it opens the Walk Thru Walls OFF/ON and Symbol Aggro NORMAL/PASSIVE/HUNT/FRIENDLY screen (red selected row), where Up/Down wraps the two rows, Left/Right or A changes the value, and B returns to the top page. WALK THRU WALLS ON blocks destinations outside 0..$7F ($AA/$AC) at $01:8E4E and otherwise bypasses the party tile/layer passability gate at $01:8D71 while still running the tile descriptor copy, StepBlockFlagsCheck, NPC touch/step events and map-edge checks; SYMBOL AGGRO PASSIVE calms event-high-byte $0E or event-word $035B F3/F4 symbols to random wander at $01:C7CC, HUNT routes event-high-byte $0E F0-F3 symbols to the chase body at $01:C81D, FRIENDLY shares the passive calm and suppresses queued $0Exx contact battles at FieldEventStart ($01:C1AD), speaking the per-sprite-class quote resolved at runtime from the triggering NPC graphics block, Alt bit and current map tileset offset (lookup table at $28:E63A, 34 streams 0x88-0xA9 at $28:EC3A) with the vanilla party-side talk-window style only when the player bumps into the symbol or presses A, returning silently with no conversation when a symbol walks into the party, and leaves $035B talk and scripted $09/$0A/$0C triggers untouched (returning via $01:C2A3 restores the caller bank), and NORMAL replays vanilla $01:C79B.',
      'Top page adds an eighth Battle Rank row (stream 0x6E) that opens the SYS 0x09 mode 0x09 screen: four red-highlighted decimal digits edit $7E:1125-$7E:1126 clamped to 0-9998, stage ($7E:10F5) and formation tier are displayed, A writes the rank and B cancels. X saves the working rank, runs event script $16 safely without reloading, and shows the stage before and after the check. Y saves the working rank, sets the stage to the target implied by that rank (0-32), rebuilds the $10BD-$10EC rank nibbles from the $1C:F0A0 stage records while preserving non-rank markers, sets $10BC=1, and shows WORLD RESET old TO new.',
      'World Map setup shows the region name, locked-to effective region when skipped, visible/total entry counts, start-entry name or OUT OF RANGE, and a CANNOT OPEN reason for no regions, no entries, bad entry or hidden entry; A only opens the picker when READY. X opens World Unlocks: the region tab shows 16 named bits in LOW/HIGH rows with the selected bit red, the area tab shows ten named bytes in a four-row bit grid (addresses $109F-$10A8), A toggles the live bit, L/R switches tabs, and X opens mode-filtered safe/all/none presets with warnings for zero regions, fake Ligau, and the three broken area bits. The picker return is validated against the visible $7F:2B50 entries before dispatch, and unmatched/hidden/empty results only restore the clean field.',
      'debug-en targets en only and is absent from all release presets; JP builds of the preset are rejected before any output.'
    ],
    generator: {
      tool: 'tools/build-debug-menu-en.mjs',
      streamIds: streamIds.map((id) => `0x${id.toString(16)}`),
      itemPages,
      layout: {
        tableFile: `0x${LAYOUT.tableFile.toString(16)}`,
        moneyEditorFile: `0x${LAYOUT.moneyEditorFile.toString(16)}`,
        magicEditorFile: `0x${LAYOUT.magicEditorFile.toString(16)}`,
        magicEditorStringsFile: `0x${LAYOUT.magicEditorStringsFile.toString(16)}`,
        stubFile: `0x${LAYOUT.stubFile.toString(16)}`,
        magicPreviewFile: `0x${LAYOUT.magicPreviewFile.toString(16)}`,
        partyEditorFile: `0x${LAYOUT.partyEditorFile.toString(16)}`,
        handlerFile: `0x${LAYOUT.handlerFile.toString(16)}`,
        fieldPreviewFile: `0x${LAYOUT.fieldPreviewFile.toString(16)}`,
        gaiaFile: `0x${LAYOUT.gaiaFile.toString(16)}`,
        streamFile: `0x${LAYOUT.streamFile.toString(16)}`,
        toggleFile: `0x${LAYOUT.toggleFile.toString(16)}`,
        worldFile: `0x${LAYOUT.worldFile.toString(16)}`,
        worldDataFile: `0x${LAYOUT.worldDataFile.toString(16)}`,
        battleRankFile: `0x${LAYOUT.battleRankFile.toString(16)}`,
        audioTracksFile: `0x${LAYOUT.audioTracksFile.toString(16)}`,
        talkQuoteFile: `0x${LAYOUT.talkQuoteFile.toString(16)}`,
        talkQuoteStreamFile: `0x${LAYOUT.talkQuoteStreamFile.toString(16)}`
      },
      magicEditor: {
        file: `0x${LAYOUT.magicEditorFile.toString(16)}`,
        bytes: magicEditor.length
      },
      magicEditorStrings: {
        file: `0x${LAYOUT.magicEditorStringsFile.toString(16)}`,
        bytes: magicEditorStrings.data.length
      },
      magicPreview: {
        file: `0x${LAYOUT.magicPreviewFile.toString(16)}`,
        bytes: magicPreview.length,
        rows: FIELD_PREVIEW_LAYOUT.magicRecordCount
      },
      partyEditor: {
        file: `0x${LAYOUT.partyEditorFile.toString(16)}`,
        bytes: partyEditor.length
      },
      gaiaPreview: {
        file: `0x${LAYOUT.gaiaFile.toString(16)}`,
        bytes: gaiaPreview.data.length,
        areaStrings: gaiaPreview.areaStrings,
        sceneStrings: gaiaPreview.sceneStrings,
        subMapLabels: gaiaPreview.labelEntries.length,
        stringCount: gaiaPreview.stringCount
      },
      fieldPreview: {
        file: `0x${LAYOUT.fieldPreviewFile.toString(16)}`,
        bytes: fieldPreview.length,
        screenEffects: FIELD_SCREEN_EFFECTS.length,
        eventBattleRecords: FIELD_PREVIEW_LAYOUT.battleRecordCount,
        cityOverlayRecords: FIELD_PREVIEW_LAYOUT.cityRecordCount
      },
      toggles: {
        file: `0x${LAYOUT.toggleFile.toString(16)}`,
        bytes: toggleData.length,
        walkHookCpu: `0x${walkHookCpu.toString(16).toUpperCase()}`,
        symbolHookCpu: `0x${symbolHookCpu.toString(16).toUpperCase()}`,
        eventHookCpu: `0x${eventHookCpu.toString(16).toUpperCase()}`
      },
      worldUnlocks: {
        file: `0x${LAYOUT.worldFile.toString(16)}`,
        bytes: worldUnlocks.length
      },
      worldData: {
        file: `0x${LAYOUT.worldDataFile.toString(16)}`,
        bytes: worldData.data.length,
        records: worldData.recordCount,
        stringCount: worldData.stringCount
      },
      battleRank: {
        file: `0x${LAYOUT.battleRankFile.toString(16)}`,
        bytes: battleRank.length
      },
      audioTracks: {
        file: `0x${LAYOUT.audioTracksFile.toString(16)}`,
        bytes: audioTracks.data.length,
        tracks: audioTracks.trackCount,
        titleLines: audioTracks.titleLines,
        stringCount: audioTracks.stringCount
      },
      talkQuotes: {
        file: `0x${LAYOUT.talkQuoteFile.toString(16)}`,
        streamFile: `0x${LAYOUT.talkQuoteStreamFile.toString(16)}`,
        bytes: talkQuotes.data.length,
        tableBytes: talkQuotes.tableBytes,
        streamCount: talkQuotes.streamCount,
        classCount: talkQuotes.classCount,
        fallbackStreamId: talkQuotes.fallbackStreamId,
        usedEntries: talkQuotes.usedEntries
      }
    }
  };
  return { module, streams, tableBytes, blob, stub, handler, moneyEditor, magicEditor, magicEditorStrings, magicPreview, partyEditor, toggles: toggleData, togglesBlock: toggles, walkHook, symbolHook, eventHook, table, itemPages, gaiaPreview, fieldPreview, worldUnlocks, worldData, battleRank, audioTracks, talkQuotes };
}

export function serializeModule(module) {
  return `${JSON.stringify(module, null, 2)}\n`;
}

function verifyRom(built) {
  if (!existsSync(EN_ROM_PATH)) throw new Error(`EN ROM not found: ${EN_ROM_PATH}`);
  const rom = readFileSync(EN_ROM_PATH);
  if (rom.length !== 0x180000) throw new Error(`Unexpected EN ROM size 0x${rom.length.toString(16)}`);
  for (let i = 0; i < BASE_BOUNDARY_WORDS.length; i += 1) {
    const actual = rom.readUInt16LE(0x140000 + i * 2);
    if (actual !== BASE_BOUNDARY_WORDS[i]) {
      throw new Error(`EN boundary word ${i} mismatch: 0x${actual.toString(16)} != 0x${BASE_BOUNDARY_WORDS[i].toString(16)}`);
    }
  }
  if (rom.readUInt16LE(0x140000 + 0x6b * 2) !== 0x0f87) throw new Error('EN stream 0x6B start word is not 0x0F87');
  if (rom[LAYOUT.padHookFile] !== 0xad || rom[LAYOUT.padHookFile + 1] !== 0x00 || rom[LAYOUT.padHookFile + 2] !== 0x12) {
    throw new Error('Unexpected FieldPadAXLR bytes at 0x86C4');
  }
  if (rom.readUInt8(LAYOUT.sysNopFile) !== 0xfa) throw new Error('Unexpected TextSys_Nop bytes at 0x2223');
  for (let i = LAYOUT.padHookFile; i < LAYOUT.padHookFile + 5; i += 1) {
    if (rom[i] !== [0xad, 0x00, 0x12, 0x89, 0x80][i - LAYOUT.padHookFile]) throw new Error('Pad hook source mismatch');
  }
  for (let i = LAYOUT.walkHookFile; i < LAYOUT.walkHookFile + 8; i += 1) {
    if (rom[i] !== [0xad, 0xa0, 0x11, 0x89, 0x80, 0x00, 0xd0, 0x3a][i - LAYOUT.walkHookFile]) {
      throw new Error('Walk hook source mismatch at $01:8D71');
    }
  }
  for (let i = LAYOUT.symbolHookFile; i < LAYOUT.symbolHookFile + 4; i += 1) {
    if (rom[i] !== [0xa5, 0xca, 0xc9, 0xf0][i - LAYOUT.symbolHookFile]) {
      throw new Error('Symbol hook source mismatch at $01:C797');
    }
  }
  for (let i = LAYOUT.eventHookFile; i < LAYOUT.eventHookFile + 4; i += 1) {
    if (rom[i] !== [0xc2, 0x20, 0xa5, 0xf0][i - LAYOUT.eventHookFile]) {
      throw new Error('Event hook source mismatch at $01:C1AD');
    }
  }
  // Ensure free areas are still all $FF.
  for (let i = LAYOUT.tableFile; i < LAYOUT.stubFile; i += 1) {
    if (rom[i] !== 0xff) throw new Error(`Bank $27 table area not free at 0x${i.toString(16)}`);
  }
  for (let i = LAYOUT.streamFile; i < LAYOUT.bank28EndFile; i += 1) {
    if (rom[i] !== 0xff) throw new Error(`Bank $28 tail not free at 0x${i.toString(16)}`);
  }
  if (built.blob.length > LAYOUT.bank28EndFile - LAYOUT.streamFile) throw new Error('Stream blob does not fit');
  for (let i = LAYOUT.gaiaFile; i < LAYOUT.gaiaFile + built.gaiaPreview.data.length; i += 1) {
    if (rom[i] !== 0xff) throw new Error(`Bank $27 Gaia preview area not free at 0x${i.toString(16)}`);
  }
  for (let i = LAYOUT.handlerFile; i < LAYOUT.fieldPreviewFile; i += 1) {
    if (rom[i] !== 0xff) throw new Error(`Bank $27 handler area not free at 0x${i.toString(16)}`);
  }
  for (let i = LAYOUT.magicEditorStringsFile; i < LAYOUT.magicPreviewFile; i += 1) {
    if (rom[i] !== 0xff) throw new Error(`Bank $27 Edit Magic strings area not free at 0x${i.toString(16)}`);
  }
  for (let i = LAYOUT.magicPreviewFile; i < LAYOUT.magicPreviewFile + built.magicPreview.length; i += 1) {
    if (rom[i] !== 0xff) throw new Error(`Bank $27 magic preview area not free at 0x${i.toString(16)}`);
  }
  for (let i = LAYOUT.partyEditorFile; i < LAYOUT.partyEditorFile + built.partyEditor.length; i += 1) {
    if (rom[i] !== 0xff) throw new Error(`Bank $27 party editor area not free at 0x${i.toString(16)}`);
  }
  for (let i = LAYOUT.fieldPreviewFile; i < LAYOUT.fieldPreviewFile + built.fieldPreview.length; i += 1) {
    if (rom[i] !== 0xff) throw new Error(`Bank $27 field preview area not free at 0x${i.toString(16)}`);
  }
  for (const file of LAYOUT.boundaryReaderFiles) {
    if (rom[file] !== 0x28 && rom[file] !== 0x27) throw new Error(`Unexpected boundary reader byte at 0x${file.toString(16)}`);
  }
}

function optionValue(args, name) {
  const prefix = `${name}=`;
  const found = args.find((arg) => arg.startsWith(prefix));
  if (!found) return null;
  const value = found.slice(prefix.length);
  if (!value) throw new Error(`${name} needs a path.`);
  return value;
}

function main() {
  const args = process.argv.slice(2);
  const built = buildDebugMenu();
  const json = serializeModule(built.module);
  const ipsOut = optionValue(args, '--ips-out');
  if (args.includes('--verify-rom')) {
    verifyRom(built);
    console.log('EN ROM base table and free-space assumptions verified.');
  }
  if (args.includes('--write')) {
    mkdirSync(dirname(MODULE_PATH), { recursive: true });
    writeFileSync(MODULE_PATH, json, 'utf8');
    console.log(`Wrote ${MODULE_PATH}`);
  }
  if (args.includes('--check')) {
    if (!existsSync(MODULE_PATH)) throw new Error(`Missing ${MODULE_PATH}`);
    const current = readFileSync(MODULE_PATH, 'utf8');
    if (current !== json) throw new Error('modules/debug-en/module.json is out of date; run node tools/build-debug-menu-en.mjs --write');
    console.log('debug-en module JSON matches generator output.');
  }
  if (ipsOut) {
    const patchPath = resolve(ipsOut);
    const patch = createIpsPatchFromPatches(built.module.patches);
    mkdirSync(dirname(patchPath), { recursive: true });
    writeFileSync(patchPath, patch);
    console.log(`Wrote ${patchPath} (${patch.length} bytes)`);
  }
  if (!args.includes('--write') && !args.includes('--check') && !args.includes('--verify-rom') && !ipsOut) {
    console.log(JSON.stringify({
      tableBytes: built.tableBytes.length,
      stubBytes: built.stub.length,
      handlerBytes: built.handler.length,
      streamBytes: built.blob.length,
      gaiaBytes: built.gaiaPreview.data.length,
      magicEditorBytes: built.magicEditor.length,
      magicEditorStringBytes: built.magicEditorStrings.data.length,
      magicPreviewBytes: built.magicPreview.length,
      partyEditorBytes: built.partyEditor.length,
      togglesBytes: built.toggles.length,
      worldUnlocksBytes: built.worldUnlocks.length,
      worldDataBytes: built.worldData.data.length,
      battleRankBytes: built.battleRank.length,
      audioTracksBytes: built.audioTracks.data.length,
      talkQuoteBytes: built.talkQuotes.data.length,
      fieldPreviewBytes: built.fieldPreview.length,
      streamIds: built.module.generator.streamIds,
      itemPages: built.itemPages
    }, null, 2));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

export { verifyRom };

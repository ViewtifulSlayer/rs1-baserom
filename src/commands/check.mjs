import { join } from 'node:path';
import { boolFlag, exists, parseNumber, PATHS, readJson, ROOT, targetDir, writeJson } from '../lib/io.mjs';
import { buildRegions, loadRegionSpec } from '../lib/regions.mjs';
import { loadModules, loadPresets, loadTiers, validateModules } from '../lib/modules.mjs';
import { checkTigerIndex } from '../lib/tigers.mjs';
import { decodeHex, getCodec } from '../lib/text.mjs';
import { validatePoolHandlersIndex, validatePoolIndex } from '../lib/command-pool.mjs';
import { validateDisplayObjectsIndex } from '../lib/display-object.mjs';
import { validateEventScriptsIndex } from '../lib/event-scripts.mjs';
import { codeAsmSpec, validateCodeAsmIndex } from '../lib/code-asm.mjs';
import { heading, info, kv, ok, printJson, warn } from '../lib/report.mjs';

const ROLES = new Set([
  'protagonist',
  'subcharacter',
  'npc-data',
  'empty',
  'unused-data',
  'unused-boss-data',
  'enemy-data',
  'generic-name'
]);

const SOURCE_TYPES = new Set(['sfc-rom', 'wsc', 'jp-patch', 'en-patch', 'remake', 'research', 'handoff-claim', 'design']);
const CATEGORIES = new Set(['bugfix', 'qol', 'restoration', 'expansion', 'randomizer', 'platform', 'claim']);
const EVIDENCE = new Set(['confirmed', 'corroborated', 'reported', 'contradicted', 'blocked', 'design']);
const DECISIONS = new Set(['adopt', 'decompose', 'reimplement', 'reject', 'defer', 'reference-only', 'record']);

function checkCharacterSeed(seed) {
  const errors = [];
  const warnings = [];
  if (!Array.isArray(seed.records) || seed.records.length !== 31) {
    errors.push(`Character seed should have 31 records (0x00-0x1E), found ${seed.records?.length ?? 0}.`);
    return { errors, warnings };
  }
  const ids = new Set();
  seed.records.forEach((record, index) => {
    const expected = `0x${index.toString(16).toUpperCase().padStart(2, '0')}`;
    if (record.id !== expected) errors.push(`Character record ${index} has id ${record.id}, expected ${expected}.`);
    if (ids.has(record.id)) errors.push(`Duplicate character id ${record.id}.`);
    ids.add(record.id);
    if (!ROLES.has(record.role)) errors.push(`Character ${record.id} has invalid role "${record.role}".`);
    if (record.role === 'empty' && record.nameEn !== null) warnings.push(`Empty character ${record.id} has a name.`);
    if (record.role !== 'empty' && !record.nameEn) warnings.push(`Character ${record.id} has no English name.`);
    for (const field of ['fatherClass', 'motherClass']) {
      if (record[field] && !seed.classKeys[record[field]]) {
        errors.push(`Character ${record.id} uses unknown class "${record[field]}".`);
      }
    }
    if (record.hp !== undefined && record.hp !== null && !Number.isInteger(record.hp)) {
      errors.push(`Character ${record.id} HP is not an integer.`);
    }
  });
  if (!Array.isArray(seed.genericNames) || seed.genericNames.length !== 6) {
    errors.push('Expected six generic name entries.');
  }
  for (const generic of seed.genericNames ?? []) {
    if (generic.id !== null) errors.push(`Generic name "${generic.nameEn}" should not have an ID until the table dump.`);
  }
  for (const required of ['0x12', '0x13']) {
    const record = seed.records.find((candidate) => candidate.id === required);
    if (!record || record.role !== 'npc-data') errors.push(`Character ${required} should be an npc-data record.`);
  }
  return { errors, warnings };
}

const HEX_BYTE_KEY = /^0x[0-9A-F]{2}$/i;

function checkGlyphMap(family) {
  const errors = [];
  const warnings = [];
  const glyphs = family.glyphs;
  if (!glyphs) {
    if (family.codec === 'rs1-kana-kanji') {
      warnings.push(`${family.id} has no glyph map; decoded text will use placeholders.`);
    }
    return { errors, warnings, present: false, kana: 0, kanji: 0 };
  }
  if (typeof glyphs !== 'object' || Array.isArray(glyphs)) {
    errors.push(`${family.id} glyphs must be an object.`);
    return { errors, warnings, present: true, kana: 0, kanji: 0 };
  }

  const kana = glyphs.kana;
  const digits = glyphs.digits;
  const kanji = glyphs.kanji;
  if (!kana || typeof kana !== 'object' || Array.isArray(kana)) errors.push(`${family.id} glyphs.kana must be an object.`);
  if (digits !== undefined && (typeof digits !== 'object' || Array.isArray(digits))) errors.push(`${family.id} glyphs.digits must be an object when present.`);
  if (!kanji || typeof kanji !== 'object' || Array.isArray(kanji)) errors.push(`${family.id} glyphs.kanji must be an object.`);

  const kanaChars = new Set();
  for (const [key, value] of Object.entries(kana ?? {})) {
    if (!HEX_BYTE_KEY.test(key)) errors.push(`${family.id} glyphs.kana key "${key}" is not a byte.`);
    if (typeof value !== 'string' || [...value].length !== 1) {
      errors.push(`${family.id} glyphs.kana[${key}] must be exactly one character.`);
    } else {
      if (kanaChars.has(value)) errors.push(`${family.id} glyphs.kana maps more than one byte to "${value}".`);
      kanaChars.add(value);
    }
  }
  const digitChars = new Set();
  for (const [key, value] of Object.entries(digits ?? {})) {
    if (!HEX_BYTE_KEY.test(key)) errors.push(`${family.id} glyphs.digits key "${key}" is not a byte.`);
    if (typeof value !== 'string' || [...value].length !== 1 || !/^[0-9]$/.test(value)) {
      errors.push(`${family.id} glyphs.digits[${key}] must be exactly one digit.`);
    } else {
      if (digitChars.has(value)) errors.push(`${family.id} glyphs.digits maps more than one byte to "${value}".`);
      digitChars.add(value);
    }
  }
  const kanjiChars = new Set();
  for (const [key, value] of Object.entries(kanji ?? {})) {
    if (!HEX_BYTE_KEY.test(key)) errors.push(`${family.id} glyphs.kanji key "${key}" is not a byte.`);
    if (typeof value !== 'string' || [...value].length !== 1) {
      errors.push(`${family.id} glyphs.kanji[${key}] must be exactly one character.`);
    } else {
      if (kanjiChars.has(value)) errors.push(`${family.id} glyphs.kanji maps more than one index to "${value}".`);
      kanjiChars.add(value);
    }
  }

  const coverage = glyphs.coverage ?? {};
  const kanaCodes = Object.keys(kana ?? {}).length;
  const digitCodes = Object.keys(digits ?? {}).length;
  const kanjiIndices = Object.keys(kanji ?? {}).length;
  if (coverage.kanaCodes !== kanaCodes) {
    errors.push(`${family.id} glyphs.coverage.kanaCodes is ${coverage.kanaCodes}, but the map has ${kanaCodes}.`);
  }
  if (coverage.digitCodes !== digitCodes) {
    errors.push(`${family.id} glyphs.coverage.digitCodes is ${coverage.digitCodes}, but the map has ${digitCodes}.`);
  }
  if (coverage.kanjiIndices !== kanjiIndices) {
    errors.push(`${family.id} glyphs.coverage.kanjiIndices is ${coverage.kanjiIndices}, but the map has ${kanjiIndices}.`);
  }
  if (coverage.tableSlots !== family.slotCount) {
    errors.push(`${family.id} glyphs.coverage.tableSlots does not match slotCount.`);
  }
  const proofNonEmpty = family.proof?.slots?.nonEmpty ?? family.slotCount;
  if (coverage.nonEmptySlots !== proofNonEmpty) {
    errors.push(`${family.id} glyphs.coverage.nonEmptySlots does not match the proof's non-empty slot count.`);
  }
  if (coverage.unresolvedTokens !== 0) {
    errors.push(`${family.id} glyphs.coverage.unresolvedTokens is ${coverage.unresolvedTokens}, expected 0.`);
  }

  const kanaEvidence = glyphs.kanaEvidence ?? {};
  const digitEvidence = glyphs.digitEvidence ?? {};
  const kanjiEvidence = glyphs.kanjiEvidence ?? {};
  const missingKana = Object.keys(kana ?? {}).filter((key) => !(key in kanaEvidence));
  const missingDigits = Object.keys(digits ?? {}).filter((key) => !(key in digitEvidence));
  const missingKanji = Object.keys(kanji ?? {}).filter((key) => !(key in kanjiEvidence));
  if (missingKana.length) errors.push(`${family.id} glyphs.kanaEvidence is missing ${missingKana.join(', ')}.`);
  if (missingDigits.length) errors.push(`${family.id} glyphs.digitEvidence is missing ${missingDigits.join(', ')}.`);
  if (missingKanji.length) errors.push(`${family.id} glyphs.kanjiEvidence is missing ${missingKanji.join(', ')}.`);
  const kanaCount = Object.values(kanaEvidence).reduce((sum, entry) => sum + (entry?.count ?? 0), 0);
  const digitCount = Object.values(digitEvidence).reduce((sum, entry) => sum + (entry?.count ?? 0), 0);
  const kanjiCount = Object.values(kanjiEvidence).reduce((sum, entry) => sum + (entry?.count ?? 0), 0);
  if (coverage.totalTokens !== undefined && kanaCount + digitCount + kanjiCount !== coverage.totalTokens) {
    errors.push(`${family.id} glyph evidence counts ${kanaCount + digitCount + kanjiCount} tokens, but coverage.totalTokens is ${coverage.totalTokens}.`);
  }
  if (coverage.kanjiPairs !== undefined && kanjiCount !== coverage.kanjiPairs) {
    errors.push(`${family.id} glyph evidence counts ${kanjiCount} kanji, but coverage.kanjiPairs is ${coverage.kanjiPairs}.`);
  }

  for (const crib of family.cribs ?? []) {
    if (!crib.rawHex || !crib.text) continue;
    const decoded = decodeHex(crib.rawHex, glyphs);
    if (decoded === null) errors.push(`${family.id} crib slot ${crib.slot} has an undecodable rawHex.`);
    else if (decoded !== crib.text) {
      errors.push(`${family.id} crib slot ${crib.slot} decodes to "${decoded}", expected "${crib.text}".`);
    }
  }

  return { errors, warnings, present: true, kana: kanaCodes, kanji: kanjiIndices };
}

function checkEnTownLabels(family) {
  const errors = [];
  const warnings = [];
  const page = family.fontPage;
  if (!page || typeof page !== 'object' || Array.isArray(page)) {
    errors.push(`${family.id} rs1-town-en family has no fontPage object.`);
    return { errors, warnings };
  }
  if (page.status !== 'decoded') errors.push(`${family.id} fontPage.status must be "decoded".`);
  const tiles = page.tiles;
  if (!tiles || typeof tiles !== 'object' || Array.isArray(tiles)) {
    errors.push(`${family.id} fontPage.tiles must be an object.`);
  } else {
    if (Object.keys(tiles).length === 0) errors.push(`${family.id} fontPage.tiles must not be empty.`);
    for (const [key, value] of Object.entries(tiles)) {
      if (!/^0x[0-9A-F]{3}$/i.test(key)) errors.push(`${family.id} fontPage.tiles key "${key}" is not a tile number.`);
      if (typeof value !== 'string' || [...value].length !== 1) {
        errors.push(`${family.id} fontPage.tiles[${key}] must be exactly one character.`);
      }
    }
  }
  const pairs = page.lowPairs;
  if (!pairs || typeof pairs !== 'object' || Array.isArray(pairs)) {
    errors.push(`${family.id} fontPage.lowPairs must be an object.`);
  } else {
    if (Object.keys(pairs).length !== 57) {
      errors.push(`${family.id} fontPage.lowPairs must have 57 entries, found ${Object.keys(pairs).length}.`);
    }
    for (const [key, pair] of Object.entries(pairs)) {
      if (!HEX_BYTE_KEY.test(key)) errors.push(`${family.id} fontPage.lowPairs key "${key}" is not a byte.`);
      if (!pair || typeof pair !== 'object' || Array.isArray(pair)) {
        errors.push(`${family.id} fontPage.lowPairs[${key}] must be an object.`);
        continue;
      }
      for (const field of ['top', 'bottom']) {
        if (typeof pair[field] !== 'string' || [...pair[field]].length !== 1) {
          errors.push(`${family.id} fontPage.lowPairs[${key}].${field} must be exactly one character.`);
        }
      }
    }
  }
  const labels = family.labels;
  if (!Array.isArray(labels) || labels.length !== family.slotCount) {
    errors.push(`${family.id} labels must have ${family.slotCount} entries.`);
    return { errors, warnings };
  }
  const samples = family.proof?.samples;
  if (!Array.isArray(samples)) {
    errors.push(`${family.id} proof.samples must be an array for the label check.`);
  }
  const samplesByKey = new Map((Array.isArray(samples) ? samples : []).map((sample) => [
    `${sample?.map}:${sample?.index}`,
    sample
  ]));
  for (const [index, label] of labels.entries()) {
    const prefix = `${family.id} labels[${index}]`;
    if (!label || typeof label !== 'object' || Array.isArray(label)) {
      errors.push(`${prefix} must be an object.`);
      continue;
    }
    if (!Number.isInteger(label.map) || label.map < 0 || label.map > 15) errors.push(`${prefix}.map is not a map index.`);
    if (!Number.isInteger(label.block) || label.block < 0 || label.block > 63) errors.push(`${prefix}.block is not a block index.`);
    if (!Number.isInteger(label.offset) || label.offset < 0) errors.push(`${prefix}.offset must be a non-negative integer.`);
    if (typeof label.rawHex !== 'string' || !/^[0-9A-F]+$/i.test(label.rawHex) || label.rawHex.length % 2 !== 0) {
      errors.push(`${prefix}.rawHex is not an even-length hex string.`);
    }
    if (!Array.isArray(label.lines) || label.lines.length < 1 || label.lines.length > 2) {
      errors.push(`${prefix}.lines must have one or two strings.`);
    } else if (label.lines.some((line) => typeof line !== 'string' || line.length === 0)) {
      errors.push(`${prefix}.lines must contain non-empty strings.`);
    }
    if (typeof label.text !== 'string' || label.text.length === 0) {
      errors.push(`${prefix}.text must be a non-empty string.`);
    } else {
      if (label.text.includes('{')) errors.push(`${prefix}.text still has a glyph placeholder.`);
      if (Array.isArray(label.lines) && label.text !== label.lines.join(' ')) {
        errors.push(`${prefix}.text does not join its lines.`);
      }
    }
    const sample = samplesByKey.get(`${label.map}:${label.block}`);
    if (sample) {
      if (sample.offset !== label.offset) errors.push(`${prefix}.offset does not match its proof sample.`);
      if (sample.rawHex !== label.rawHex) errors.push(`${prefix}.rawHex does not match its proof sample.`);
      if (sample.text !== label.text) errors.push(`${prefix}.text does not match its proof sample.`);
      if (Array.isArray(sample.lines) && Array.isArray(label.lines) && sample.lines.join('\n') !== label.lines.join('\n')) {
        errors.push(`${prefix}.lines do not match its proof sample.`);
      }
    }
  }
  return { errors, warnings };
}

function checkTownBlocks(family) {
  const errors = [];
  const warnings = [];
  if (family.codec === 'rs1-town-en') {
    const labelCheck = checkEnTownLabels(family);
    errors.push(...labelCheck.errors);
    warnings.push(...labelCheck.warnings);
  }
  const table = family.pointerTable;
  if (!table || typeof table !== 'object' || Array.isArray(table)) {
    errors.push(`${family.id} town family has no pointerTable object.`);
    return { errors, warnings };
  }
  for (const field of ['offset', 'count', 'entrySize', 'base']) {
    if (!Number.isInteger(table[field]) || table[field] < 0) {
      errors.push(`${family.id} pointerTable.${field} must be a non-negative integer.`);
    }
  }
  if (table.offset !== family.offset) {
    errors.push(`${family.id} pointerTable.offset must equal the family offset.`);
  }
  if (table.entrySize !== 2) {
    errors.push(`${family.id} pointerTable.entrySize must be 2.`);
  }
  if (!family.blockPool || !Number.isInteger(family.blockPool.start) || !Number.isInteger(family.blockPool.end)) {
    errors.push(`${family.id} must record blockPool.start and blockPool.end.`);
  } else if (family.blockPool.start >= family.blockPool.end) {
    errors.push(`${family.id} blockPool.start must be before blockPool.end.`);
  }
  const proof = family.proof;
  if (family.roundTrip === true) {
    if (!proof) {
      errors.push(`${family.id} is roundTrip: true but has no proof.`);
    } else {
      if (proof.codec !== family.codec) errors.push(`${family.id} proof codec does not match.`);
      if (proof.slotCount !== family.slotCount) errors.push(`${family.id} proof slotCount does not match.`);
      if (proof.blocks !== family.slotCount) errors.push(`${family.id} proof.blocks does not match slotCount.`);
      if (proof.eob !== table.count) errors.push(`${family.id} proof.eob does not match pointerTable.count.`);
      if (proof.records !== proof.blocks + proof.eob) errors.push(`${family.id} proof.records is not blocks + eob.`);
      if (!Array.isArray(proof.maps) || proof.maps.length !== table.count) {
        errors.push(`${family.id} proof.maps must have one entry per pointer.`);
      }
      if (!proof.pointerTable || proof.pointerTable.match !== true) {
        errors.push(`${family.id} proof.pointerTable.match is not true.`);
      } else {
        const source = proof.pointerTable.sourceSha256;
        const encoded = proof.pointerTable.encodedSha256;
        if (!/^[0-9a-f]{64}$/i.test(source ?? '')) errors.push(`${family.id} proof.pointerTable.sourceSha256 is not a SHA-256.`);
        if (!/^[0-9a-f]{64}$/i.test(encoded ?? '')) errors.push(`${family.id} proof.pointerTable.encodedSha256 is not a SHA-256.`);
        if (source !== encoded) errors.push(`${family.id} proof.pointerTable hashes differ.`);
      }
    }
  }
  return { errors, warnings };
}

export function checkCountryTownSymbols(inventory, size, target) {
  const errors = [];
  const warnings = [];
  const label = `${target.toUpperCase()} countryTownSymbols`;
  if (!inventory || typeof inventory !== 'object' || Array.isArray(inventory)) {
    return { errors: [`${label} must be an object.`], warnings, present: false };
  }

  if (!inventory.id) errors.push(`${label} has no id.`);
  if (inventory.kind !== 'country-town-symbols') errors.push(`${label}.kind must be "country-town-symbols".`);
  if (!['unlocated', 'partial', 'located'].includes(inventory.status)) {
    errors.push(`${label} has invalid status "${inventory.status}".`);
  } else if (inventory.status !== 'located') {
    warnings.push(`${label} is ${inventory.status}.`);
  }
  if (!Number.isInteger(inventory.offset) || inventory.offset < 0) errors.push(`${label}.offset must be a non-negative integer.`);
  if (inventory.stride !== 5) errors.push(`${label}.stride must be 5.`);
  if (inventory.recordCount !== 42) errors.push(`${label}.recordCount must be 42.`);
  if (inventory.countryCount !== 7) errors.push(`${label}.countryCount must be 7.`);
  if (inventory.symbolCount !== 35) errors.push(`${label}.symbolCount must be 35.`);
  const decode = inventory.countryLabelDecode;
  if (!decode || typeof decode !== 'object' || Array.isArray(decode)) {
    errors.push(`${label}.countryLabelDecode must be an object.`);
  } else if (target === 'en') {
    // The EN labels come from the patch's own 8x16 OAM pages. The Latin glyphs
    // are proportional, so charCount is a cell count, not a letter count.
    if (decode.status !== 'decoded') {
      errors.push(`${label}.countryLabelDecode.status must be "decoded" for EN.`);
    }
    if (!/^[0-9a-f]{64}$/i.test(decode.sourceSha256 ?? '')) {
      errors.push(`${label}.countryLabelDecode.sourceSha256 is not a SHA-256.`);
    }
    for (const field of ['source', 'state', 'render']) {
      if (typeof decode[field] !== 'string' || decode[field].length === 0) {
        errors.push(`${label}.countryLabelDecode.${field} must name a file.`);
      }
    }
    if (typeof decode.jpCounterpart !== 'string' || decode.jpCounterpart.length === 0) {
      errors.push(`${label}.countryLabelDecode.jpCounterpart must name the decoded JP counterpart.`);
    }
    if (decode.recordLabels !== 7) errors.push(`${label}.countryLabelDecode.recordLabels must be 7.`);
    if (decode.uniqueLabels !== 6) errors.push(`${label}.countryLabelDecode.uniqueLabels must be 6.`);
  } else {
    if (decode.status !== 'decoded') errors.push(`${label}.countryLabelDecode.status must be "decoded".`);
    if (!/^[0-9a-f]{64}$/i.test(decode.sourceSha256 ?? '')) {
      errors.push(`${label}.countryLabelDecode.sourceSha256 is not a SHA-256.`);
    }
    if (decode.recordLabels !== 7) errors.push(`${label}.countryLabelDecode.recordLabels must be 7.`);
    if (decode.uniqueLabels !== 6) errors.push(`${label}.countryLabelDecode.uniqueLabels must be 6.`);
  }

  let terminator = null;
  try {
    terminator = parseNumber(String(inventory.terminator), `${label}.terminator`);
  } catch {
    errors.push(`${label}.terminator is not a number.`);
  }
  if (terminator !== 0xFF) errors.push(`${label}.terminator must be 0xFF.`);

  let countryMarker = null;
  try {
    countryMarker = parseNumber(String(inventory.countryMarker), `${label}.countryMarker`);
  } catch {
    errors.push(`${label}.countryMarker is not a number.`);
  }
  if (countryMarker !== 0xFE) errors.push(`${label}.countryMarker must be 0xFE.`);

  const table = inventory.pointerTable;
  if (!table || typeof table !== 'object' || Array.isArray(table)) {
    errors.push(`${label}.pointerTable must be an object.`);
  } else {
    for (const field of ['offset', 'count', 'entrySize', 'base']) {
      if (!Number.isInteger(table[field]) || table[field] < 0) {
        errors.push(`${label}.pointerTable.${field} must be a non-negative integer.`);
      }
    }
    if (table.offset !== inventory.offset) errors.push(`${label}.pointerTable.offset must equal the inventory offset.`);
    if (table.count !== 16) errors.push(`${label}.pointerTable.count must be 16.`);
    if (table.entrySize !== 2) errors.push(`${label}.pointerTable.entrySize must be 2.`);
    if (table.base !== 0xC0000) errors.push(`${label}.pointerTable.base must be 0xC0000.`);
    if (Number.isInteger(table.offset) && Number.isInteger(table.count) && Number.isInteger(table.entrySize)) {
      const end = table.offset + table.count * table.entrySize;
      if (end > size) errors.push(`${label}.pointerTable ends at 0x${end.toString(16).toUpperCase()}, past the ROM.`);
    }
  }

  const maps = Array.isArray(inventory.maps) ? inventory.maps : [];
  const records = Array.isArray(inventory.records) ? inventory.records : [];
  if (maps.length !== 16) errors.push(`${label}.maps must have 16 entries.`);
  if (records.length !== 42) errors.push(`${label}.records must have 42 entries.`);
  if (inventory.recordCount !== records.length) {
    errors.push(`${label}.recordCount is ${inventory.recordCount}, but records has ${records.length}.`);
  }

  const mapByIndex = new Map();
  for (const [index, map] of maps.entries()) {
    const prefix = `${label}.maps[${index}]`;
    if (!map || typeof map !== 'object' || Array.isArray(map)) {
      errors.push(`${prefix} must be an object.`);
      continue;
    }
    mapByIndex.set(index, map);
    if (map.map !== index) errors.push(`${prefix}.map must be ${index}.`);
    for (const field of ['pointer', 'start', 'records', 'countries', 'symbols', 'eobOffset']) {
      if (!Number.isInteger(map[field]) || map[field] < 0) {
        errors.push(`${prefix}.${field} must be a non-negative integer.`);
      }
    }
    if (Number.isInteger(map.pointer) && map.pointer > 0xFFFF) errors.push(`${prefix}.pointer is not a 16-bit value.`);
    if (Number.isInteger(table?.base) && Number.isInteger(map.pointer) && Number.isInteger(map.start) && map.start !== table.base + map.pointer) {
      errors.push(`${prefix}.start does not equal pointerTable.base + pointer.`);
    }
    if (Number.isInteger(map.start) && map.startHex !== `0x${map.start.toString(16).toUpperCase().padStart(6, '0')}`) {
      errors.push(`${prefix}.startHex does not match start.`);
    }
    if (Number.isInteger(map.pointer) && map.pointerHex !== `0x${map.pointer.toString(16).toUpperCase().padStart(4, '0')}`) {
      errors.push(`${prefix}.pointerHex does not match pointer.`);
    }
    if (Number.isInteger(map.records) && map.records !== map.countries + map.symbols) {
      errors.push(`${prefix}.records must equal countries + symbols.`);
    }
    if (Number.isInteger(map.start) && map.start >= size) errors.push(`${prefix}.start is past the ROM.`);
    if (Number.isInteger(map.eobOffset) && Number.isInteger(map.start) && Number.isInteger(map.records)) {
      const expected = map.start + map.records * inventory.stride;
      if (map.eobOffset !== expected) errors.push(`${prefix}.eobOffset must be start + records * stride.`);
      if (map.eobOffset >= size) errors.push(`${prefix}.eobOffset is past the ROM.`);
    }
  }

  const identities = inventory.townSymbolIdentities;
  if (!identities || typeof identities !== 'object' || Array.isArray(identities)) {
    errors.push(`${label}.townSymbolIdentities must be an object.`);
  } else {
    if (target === 'en') {
      if (identities.status !== 'transferred') {
        errors.push(`${label}.townSymbolIdentities.status must be "transferred" for EN.`);
      }
      if (typeof identities.source !== 'string' || identities.source.length === 0) {
        errors.push(`${label}.townSymbolIdentities.source must name the JP identities it was transferred from.`);
      }
    } else if (identities.status !== 'decoded') {
      errors.push(`${label}.townSymbolIdentities.status must be "decoded".`);
    }
    if (!/^[0-9a-f]{64}$/i.test(identities.sourceSha256 ?? '')) {
      errors.push(`${label}.townSymbolIdentities.sourceSha256 is not a SHA-256.`);
    }
    if (identities.stateFrame !== 9769) errors.push(`${label}.townSymbolIdentities.stateFrame must be 9769.`);
    if (identities.pairs !== 35) errors.push(`${label}.townSymbolIdentities.pairs must be 35.`);
    const identityRecords = Array.isArray(identities.records) ? identities.records : [];
    if (identityRecords.length !== 35) {
      errors.push(`${label}.townSymbolIdentities.records must have 35 entries.`);
    }
    const seen = new Set();
    const labels = new Set();
    const glyphVariantKeys = [];
    if (typeof identities.labelPolicy !== 'string' || identities.labelPolicy.length === 0) {
      errors.push(`${label}.townSymbolIdentities.labelPolicy must be a non-empty string.`);
    }
    for (const [index, entry] of identityRecords.entries()) {
      const prefix = `${label}.townSymbolIdentities.records[${index}]`;
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        errors.push(`${prefix} must be an object.`);
        continue;
      }
      if (!Number.isInteger(entry.map) || !mapByIndex.has(entry.map)) {
        errors.push(`${prefix}.map is not a valid map index.`);
        continue;
      }
      const map = mapByIndex.get(entry.map);
      if (!Number.isInteger(entry.index) || entry.index < 0 || entry.index >= map.records) {
        errors.push(`${prefix}.index is outside map ${entry.map}.`);
        continue;
      }
      const key = `${entry.map}:${entry.index}`;
      if (seen.has(key)) errors.push(`${prefix} duplicates symbol ${key}.`);
      seen.add(key);
      if (typeof entry.identity !== 'string' || entry.identity.length === 0) {
        errors.push(`${prefix}.identity must be a non-empty string.`);
      } else {
        labels.add(entry.identity);
      }
      if (!Number.isInteger(entry.pairedBlock) || entry.pairedBlock < 0 || entry.pairedBlock > 63) {
        errors.push(`${prefix}.pairedBlock must be an integer from 0 to 63.`);
      }
      if (typeof entry.pairedRawHex !== 'string' || !/^[0-9A-F]+$/i.test(entry.pairedRawHex) || entry.pairedRawHex.length % 2 !== 0) {
        errors.push(`${prefix}.pairedRawHex is not an even-length hex string.`);
      }
      if (entry.glyphText !== undefined && (typeof entry.glyphText !== 'string' || entry.glyphText.length === 0)) {
        errors.push(`${prefix}.glyphText must be a non-empty string when present.`);
      }
      const glyphText = typeof entry.glyphText === 'string' && entry.glyphText.length > 0 ? entry.glyphText : entry.identity;
      if (typeof glyphText === 'string' && typeof entry.pairedRawHex === 'string' && entry.pairedRawHex.length % 2 === 0) {
        const glyphCount = [...glyphText].length;
        const byteCount = entry.pairedRawHex.length / 2;
        if (glyphCount !== byteCount) {
          errors.push(`${prefix}.glyphText has ${glyphCount} characters, but pairedRawHex has ${byteCount} bytes.`);
        }
      }
      if (typeof entry.glyphText === 'string' && entry.glyphText !== entry.identity) {
        if (typeof entry.glyphVariant !== 'string' || entry.glyphVariant.length === 0) {
          errors.push(`${prefix}.glyphVariant must explain why glyphText differs from identity.`);
        }
        glyphVariantKeys.push(key);
      }
    }
    if (Number.isInteger(identities.glyphVariants) && glyphVariantKeys.length !== identities.glyphVariants) {
      errors.push(`${label}.townSymbolIdentities.glyphVariants is ${identities.glyphVariants}, but ${glyphVariantKeys.length} records differ.`);
    }
    const declaredVariantKeys = Array.isArray(identities.glyphVariantKeys) ? identities.glyphVariantKeys : [];
    if (declaredVariantKeys.length !== glyphVariantKeys.length || declaredVariantKeys.some((key, index) => key !== glyphVariantKeys[index])) {
      errors.push(`${label}.townSymbolIdentities.glyphVariantKeys does not match the records with glyphText.`);
    }
    if (Number.isInteger(identities.uniqueLabels) && labels.size !== identities.uniqueLabels) {
      errors.push(`${label}.townSymbolIdentities.uniqueLabels is ${identities.uniqueLabels}, but ${labels.size} unique labels are recorded.`);
    }
    for (const record of records.filter((candidate) => candidate?.type === 'symbol')) {
      const key = `${record.map}:${record.index}`;
      if (!seen.has(key)) errors.push(`${label}.townSymbolIdentities is missing symbol ${key}.`);
    }
  }

  const declaredEmpty = Array.isArray(inventory.emptyMaps) ? inventory.emptyMaps : [];
  const computedEmpty = maps.filter((map) => map?.records === 0).map((map) => map.map);
  if (declaredEmpty.length !== computedEmpty.length || declaredEmpty.some((value, index) => value !== computedEmpty[index])) {
    errors.push(`${label}.emptyMaps does not match the maps with zero records.`);
  }

  const offsets = new Set();
  for (const [index, record] of records.entries()) {
    const prefix = `${label}.records[${index}]`;
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      errors.push(`${prefix} must be an object.`);
      continue;
    }
    if (!Number.isInteger(record.map) || !mapByIndex.has(record.map)) {
      errors.push(`${prefix}.map is not a valid map index.`);
      continue;
    }
    const map = mapByIndex.get(record.map);
    if (!Number.isInteger(record.index) || record.index < 0 || record.index >= map.records) {
      errors.push(`${prefix}.index is outside map ${record.map}.`);
    }
    if (Number.isInteger(record.offset)) {
      const expected = map.start + record.index * inventory.stride;
      if (record.offset !== expected) errors.push(`${prefix}.offset does not equal start + index * stride.`);
      if (record.offsetHex !== `0x${record.offset.toString(16).toUpperCase().padStart(6, '0')}`) {
        errors.push(`${prefix}.offsetHex does not match offset.`);
      }
      if (record.offset + inventory.stride > size) errors.push(`${prefix}.offset is past the ROM.`);
      if (offsets.has(record.offset)) errors.push(`${prefix}.offset ${record.offsetHex} is duplicated.`);
      offsets.add(record.offset);
    } else {
      errors.push(`${prefix}.offset must be a non-negative integer.`);
    }
    if (!/^[0-9A-F]{10}$/i.test(record.rawHex ?? '')) {
      errors.push(`${prefix}.rawHex is not a 5-byte hex string.`);
      continue;
    }
    const raw = record.rawHex.toUpperCase();
    if (raw.startsWith('FF')) errors.push(`${prefix}.rawHex starts with the terminator 0xFF.`);
    const expectedType = raw.startsWith('FE') ? 'country' : 'symbol';
    if (record.type !== expectedType) errors.push(`${prefix}.type is ${record.type}, expected ${expectedType}.`);
    if (record.byte0 !== `0x${raw.slice(0, 2)}`) errors.push(`${prefix}.byte0 does not match rawHex.`);
    if (record.tileH !== Number.parseInt(raw.slice(4, 6), 16)) errors.push(`${prefix}.tileH does not match rawHex.`);
    if (record.tileV !== Number.parseInt(raw.slice(6, 8), 16)) errors.push(`${prefix}.tileV does not match rawHex.`);
    if (record.objName !== Number.parseInt(raw.slice(8, 10), 16)) errors.push(`${prefix}.objName does not match rawHex.`);
    if (expectedType === 'country') {
      if (record.conditionMask !== null) errors.push(`${prefix}.conditionMask must be null for a country record.`);
      if (record.charCount !== Number.parseInt(raw.slice(2, 4), 16)) errors.push(`${prefix}.charCount does not match rawHex.`);
      if (target === 'en') {
        if (typeof record.text !== 'string' || record.text.length === 0) {
          errors.push(`${prefix}.text is missing.`);
        }
        // charCount is the number of 8x16 cells, not the letter count, because
        // the EN glyphs are proportional.
      } else if (typeof record.text !== 'string' || record.text.length === 0) {
        errors.push(`${prefix}.text is missing.`);
      } else if ([...record.text].length !== record.charCount) {
        errors.push(`${prefix}.text length does not match charCount.`);
      }
      if (record.glyphPage !== 0x100 + record.objName) errors.push(`${prefix}.glyphPage does not equal 0x100 + objName.`);
    } else {
      if (record.charCount !== null) errors.push(`${prefix}.charCount must be null for a town symbol.`);
      if (record.conditionMask !== `0x${raw.slice(2, 4)}`) errors.push(`${prefix}.conditionMask does not match rawHex.`);
    }
  }

  for (const [index, map] of maps.entries()) {
    const mapRecords = records.filter((record) => record?.map === index);
    if (mapRecords.length !== map.records) {
      errors.push(`${label}.maps[${index}].records is ${map.records}, but ${mapRecords.length} records point at it.`);
    }
    const countryCount = mapRecords.filter((record) => record.type === 'country').length;
    if (map.countries !== countryCount) {
      errors.push(`${label}.maps[${index}].countries is ${map.countries}, but ${countryCount} records are countries.`);
    }
    const symbolCount = mapRecords.filter((record) => record.type === 'symbol').length;
    if (map.symbols !== symbolCount) {
      errors.push(`${label}.maps[${index}].symbols is ${map.symbols}, but ${symbolCount} records are symbols.`);
    }
    const indices = new Set(mapRecords.map((record) => record.index));
    for (let recordIndex = 0; recordIndex < map.records; recordIndex += 1) {
      if (!indices.has(recordIndex)) errors.push(`${label}.maps[${index}] is missing record index ${recordIndex}.`);
    }
  }

  const countryCount = records.filter((record) => record?.type === 'country').length;
  const symbolCount = records.filter((record) => record?.type === 'symbol').length;
  if (countryCount !== inventory.countryCount) {
    errors.push(`${label}.countryCount is ${inventory.countryCount}, but ${countryCount} records are countries.`);
  }
  if (symbolCount !== inventory.symbolCount) {
    errors.push(`${label}.symbolCount is ${inventory.symbolCount}, but ${symbolCount} records are symbols.`);
  }

  if (target === 'en') {
    const comparison = inventory.comparisonToJp;
    if (!comparison || typeof comparison !== 'object' || Array.isArray(comparison)) {
      errors.push(`${label}.comparisonToJp must be an object for EN.`);
    } else {
      if (comparison.pointersIdentical !== 16) errors.push(`${label}.comparisonToJp.pointersIdentical must be 16.`);
      if (comparison.symbolRecordsIdentical !== 35) errors.push(`${label}.comparisonToJp.symbolRecordsIdentical must be 35.`);
      if (comparison.countryRecordsChanged !== 7) errors.push(`${label}.comparisonToJp.countryRecordsChanged must be 7.`);
      const changed = Array.isArray(comparison.changedRecords) ? comparison.changedRecords : [];
      if (changed.length !== 7) errors.push(`${label}.comparisonToJp.changedRecords must have 7 entries.`);
      for (const [index, entry] of changed.entries()) {
        const prefix = `${label}.comparisonToJp.changedRecords[${index}]`;
        if (!entry || !records.some((record) => record.map === entry.map && record.index === entry.index)) {
          errors.push(`${prefix} does not name a parsed record.`);
        }
        if (typeof entry?.jpRawHex !== 'string' || typeof entry?.enRawHex !== 'string') {
          errors.push(`${prefix} must name both raw hex values.`);
        }
      }
    }
    const proof = inventory.romProof;
    if (!proof || typeof proof !== 'object' || Array.isArray(proof)) {
      errors.push(`${label}.romProof must be an object for EN.`);
    } else {
      if (proof.match !== true) errors.push(`${label}.romProof.match must be true.`);
      for (const field of ['pointerTableSha256', 'recordsSha256']) {
        if (!/^[0-9a-f]{64}$/i.test(proof[field] ?? '')) errors.push(`${label}.romProof.${field} is not a SHA-256.`);
      }
      if (proof.recordBytes !== inventory.recordCount * inventory.stride) {
        errors.push(`${label}.romProof.recordBytes must equal recordCount * stride.`);
      }
    }
  }

  return {
    errors,
    warnings,
    present: true,
    maps: maps.length,
    records: records.length,
    countries: countryCount,
    symbols: symbolCount,
    emptyMaps: computedEmpty
  };
}

function checkTextMap(text, size, target, expectedSize = size) {
  const errors = [];
  const warnings = [];
  const families = Array.isArray(text.families) ? text.families : [];
  const ids = new Set();
  const ranges = [];
  const glyphSummaries = [];

  if (!['unlocated', 'partial', 'located'].includes(text.status)) {
    errors.push(`${target.toUpperCase()} text map has invalid status "${text.status}".`);
  }
  if (!Array.isArray(text.families)) {
    errors.push(`${target.toUpperCase()} text map families must be an array.`);
  }

  for (const family of families) {
    const label = family.id ?? '(unnamed)';
    for (const field of ['id', 'kind', 'codec', 'offset', 'stride', 'slotCount', 'terminator']) {
      if (!(field in family)) errors.push(`${target.toUpperCase()} text family ${label} is missing ${field}.`);
    }
    if (family.id) {
      if (ids.has(family.id)) errors.push(`${target.toUpperCase()} duplicate text family id "${family.id}".`);
      ids.add(family.id);
    }

    const codec = getCodec(family.codec);
    if (!codec) {
      errors.push(`${target.toUpperCase()} text family ${label} uses unknown codec "${family.codec}".`);
      continue;
    }

    const { offset, stride, slotCount } = family;
    if (!Number.isInteger(offset) || offset < 0) {
      errors.push(`${target.toUpperCase()} text family ${label} has invalid offset.`);
    }
    if (!Number.isInteger(stride) || stride < 1) {
      errors.push(`${target.toUpperCase()} text family ${label} has invalid stride.`);
    }
    if (!Number.isInteger(slotCount) || slotCount < 1) {
      errors.push(`${target.toUpperCase()} text family ${label} has invalid slotCount.`);
    }
    if (Number.isInteger(offset) && Number.isInteger(stride) && Number.isInteger(slotCount)) {
      const end = offset + stride * slotCount;
      if (end > size) {
        errors.push(`${target.toUpperCase()} text family ${label} ends at 0x${end.toString(16).toUpperCase()}, past the ROM.`);
      }
      if (end > offset) ranges.push({ id: family.id ?? label, start: offset, end });
    }

    let terminator = null;
    try {
      terminator = parseNumber(String(family.terminator), 'terminator');
    } catch {
      terminator = null;
    }
    if (terminator !== codec.terminator) {
      errors.push(`${target.toUpperCase()} text family ${label} terminator does not match codec ${codec.id}.`);
    }

    const glyphCheck = checkGlyphMap(family);
    errors.push(...glyphCheck.errors);
    warnings.push(...glyphCheck.warnings);
    glyphSummaries.push({ id: family.id ?? label, ...glyphCheck });

    if (family.kind === 'town-blocks') {
      const townCheck = checkTownBlocks(family);
      errors.push(...townCheck.errors);
      warnings.push(...townCheck.warnings);
    }

    if (family.roundTrip === true) {
      if (!family.proof) {
        errors.push(`${target.toUpperCase()} text family ${label} is roundTrip: true but has no proof.`);
      } else {
        const source = family.proof.sourceSha256;
        const encoded = family.proof.encodedSha256;
        if (!/^[0-9a-f]{64}$/i.test(source ?? '')) {
          errors.push(`${target.toUpperCase()} text family ${label} proof.sourceSha256 is not a SHA-256.`);
        }
        if (!/^[0-9a-f]{64}$/i.test(encoded ?? '')) {
          errors.push(`${target.toUpperCase()} text family ${label} proof.encodedSha256 is not a SHA-256.`);
        }
        if (source !== encoded) {
          errors.push(`${target.toUpperCase()} text family ${label} proof source and encoded hashes differ.`);
        }
        if (family.proof.match !== true) {
          errors.push(`${target.toUpperCase()} text family ${label} proof.match is not true.`);
        }
        if (family.proof.codec !== family.codec) {
          errors.push(`${target.toUpperCase()} text family ${label} proof codec does not match.`);
        }
        if (family.proof.slotCount !== family.slotCount) {
          errors.push(`${target.toUpperCase()} text family ${label} proof slotCount does not match.`);
        }
        if (family.glyphs && family.proof.glyphsComplete !== true) {
          errors.push(`${target.toUpperCase()} text family ${label} has a glyph map but proof.glyphsComplete is not true.`);
        }
        if (family.glyphs && family.proof.unresolvedGlyphs !== 0) {
          errors.push(`${target.toUpperCase()} text family ${label} has ${family.proof.unresolvedGlyphs} unresolved glyph tokens.`);
        }
      }
    }
  }

  ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  for (let i = 1; i < ranges.length; i += 1) {
    if (ranges[i].start < ranges[i - 1].end) {
      errors.push(`${target.toUpperCase()} text families "${ranges[i - 1].id}" and "${ranges[i].id}" overlap.`);
    }
  }

  const verified = families.some((family) => (
    family.roundTrip === true
    && family.proof
    && family.proof.match === true
    && family.proof.sourceSha256
    && family.proof.sourceSha256 === family.proof.encodedSha256
  ));
  if (text.status === 'located' && !verified) {
    errors.push(`${target.toUpperCase()} text map is located but no family has roundTrip: true with matching source/encoded hashes.`);
  }
  if (text.status !== 'located') {
    warnings.push(`${target.toUpperCase()} text-family map is ${text.status}.`);
  }

  let countryTownSymbols = { present: false };
  if (text.countryTownSymbols === undefined) {
    if (target === 'jp') errors.push(`${target.toUpperCase()} text map is missing countryTownSymbols.`);
  } else {
    countryTownSymbols = checkCountryTownSymbols(text.countryTownSymbols, expectedSize, target);
    errors.push(...countryTownSymbols.errors);
    warnings.push(...countryTownSymbols.warnings);
  }

  return { errors, warnings, families: families.length, verified, glyphs: glyphSummaries, countryTownSymbols };
}

function checkInventory(inventory) {
  const errors = [];
  const warnings = [];
  const ids = new Set();
  const counts = { byStatus: {}, byTier: {}, byDecision: {} };
  if (!Array.isArray(inventory.entries)) {
    return { errors: ['Inventory entries must be an array.'], warnings, counts };
  }
  for (const entry of inventory.entries) {
    if (!entry.id) errors.push('Inventory entry without an id.');
    if (ids.has(entry.id)) errors.push(`Duplicate inventory id "${entry.id}".`);
    ids.add(entry.id);
    if (!SOURCE_TYPES.has(entry.sourceType)) errors.push(`Inventory "${entry.id}" has invalid sourceType.`);
    if (!CATEGORIES.has(entry.category)) errors.push(`Inventory "${entry.id}" has invalid category.`);
    if (!EVIDENCE.has(entry.evidenceStatus)) errors.push(`Inventory "${entry.id}" has invalid evidenceStatus.`);
    if (!DECISIONS.has(entry.decision)) errors.push(`Inventory "${entry.id}" has invalid decision.`);
    if (entry.tier !== null && (!Number.isInteger(entry.tier) || entry.tier < 1 || entry.tier > 5)) {
      errors.push(`Inventory "${entry.id}" has invalid tier.`);
    }
    if (!Array.isArray(entry.refs) || entry.refs.length === 0) {
      errors.push(`Inventory "${entry.id}" needs at least one reference.`);
    }
    if (!entry.summary || entry.summary.length < 20) errors.push(`Inventory "${entry.id}" needs a substantive summary.`);
    if (entry.evidenceStatus === 'contradicted' && entry.decision === 'adopt') {
      errors.push(`Inventory "${entry.id}" is contradicted but marked adopt.`);
    }
    counts.byStatus[entry.evidenceStatus] = (counts.byStatus[entry.evidenceStatus] ?? 0) + 1;
    counts.byTier[String(entry.tier)] = (counts.byTier[String(entry.tier)] ?? 0) + 1;
    counts.byDecision[entry.decision] = (counts.byDecision[entry.decision] ?? 0) + 1;
  }
  if (inventory.entries.length < 20) warnings.push('Inventory is smaller than expected.');
  return { errors, warnings, counts };
}

const RAM_EVIDENCE = new Set(['confirmed', 'observed', 'reported', 'contradicted']);

function checkRamMap(map, target) {
  const errors = [];
  const warnings = [];
  const ids = new Set();
  const spans = [];
  if (map.target !== target) errors.push(`${target.toUpperCase()} RAM map declares target "${map.target}".`);
  if (!['unmapped', 'partial', 'mapped'].includes(map.status)) {
    errors.push(`${target.toUpperCase()} RAM map has invalid status "${map.status}".`);
  }
  for (const entry of map.entries ?? []) {
    if (!entry.id) errors.push('RAM entry without an id.');
    if (ids.has(entry.id)) errors.push(`Duplicate RAM id "${entry.id}".`);
    ids.add(entry.id);
    if (!RAM_EVIDENCE.has(entry.evidenceStatus)) errors.push(`RAM "${entry.id}" has invalid evidenceStatus.`);
    if (typeof entry.cpuAddress !== 'string' || !/^0x7[EF][0-9A-F]{4}$/.test(entry.cpuAddress)) {
      errors.push(`RAM "${entry.id}" needs a $7E or $7F cpuAddress such as 0x7E0096 or 0x7F600E.`);
    } else if (Number.parseInt(entry.cpuAddress.slice(2), 16) !== 0x7E0000 + entry.wramOffset) {
      errors.push(
        `RAM "${entry.id}" wramOffset does not match its cpuAddress; ` +
          `expected 0x${(0x7E0000 + entry.wramOffset).toString(16).toUpperCase()}.`
      );
    }
    // A value is at most one 65816 word; a code row (kind "code") is a run of
    // instructions, so it may be longer.
    const maxWidth = entry.kind === 'code' ? 8 : 4;
    if (!Number.isInteger(entry.width) || entry.width < 1 || entry.width > maxWidth) {
      errors.push(`RAM "${entry.id}" has an invalid width.`);
      continue;
    }
    const end = entry.wramOffset + entry.width - 1;
    if (end > 0x1FFFF) errors.push(`RAM "${entry.id}" runs past the end of WRAM.`);
    for (const span of spans) {
      if (entry.wramOffset <= span.end && end >= span.start) warnings.push(`RAM "${entry.id}" overlaps "${span.id}"; confirm that is intended.`);
    }
    spans.push({ id: entry.id, start: entry.wramOffset, end });
    if (entry.evidenceStatus === 'confirmed' && (!Array.isArray(entry.verifiedBy) || entry.verifiedBy.length === 0)) {
      warnings.push(`RAM "${entry.id}" is confirmed but records no verifiedBy method.`);
    }
  }
  const debt = map.mappingDebt ?? [];
  const debtIds = new Set();
  for (const item of debt) {
    if (!item.id) errors.push('RAM mapping debt without an id.');
    if (debtIds.has(item.id)) errors.push(`Duplicate RAM mapping debt id "${item.id}".`);
    debtIds.add(item.id);
    if (!item.question || item.question.length < 15) errors.push(`RAM mapping debt "${item.id}" needs a substantive question.`);
  }
  const entries = map.entries ?? [];
  if (entries.length === 0) warnings.push(`${target.toUpperCase()} RAM map has no entries.`);
  return {
    errors,
    warnings,
    counts: {
      entries: entries.length,
      confirmed: entries.filter((entry) => entry.evidenceStatus === 'confirmed').length,
      debt: debt.length
    }
  };
}

function checkTableIndex(index, target) {
  const errors = [];
  const warnings = [];
  const ids = new Set();
  if (index.target !== target) errors.push(`${target.toUpperCase()} table index declares target "${index.target}".`);
  for (const entry of index.entries ?? []) {
    if (!entry.id) errors.push('Table entry without an id.');
    if (ids.has(entry.id)) errors.push(`Duplicate table id "${entry.id}".`);
    ids.add(entry.id);
    if (!RAM_EVIDENCE.has(entry.evidenceStatus)) errors.push(`Table "${entry.id}" has invalid evidenceStatus.`);
    if (typeof entry.location?.fileOffset !== 'string' || !/^0x[0-9A-F]+$/.test(entry.location.fileOffset)) {
      errors.push(`Table "${entry.id}" needs a hex fileOffset.`);
    }
    if (!Number.isInteger(entry.record?.stride) || entry.record.stride < 1) {
      errors.push(`Table "${entry.id}" has an invalid stride.`);
    }
    if (entry.record?.count !== undefined && (!Number.isInteger(entry.record.count) || entry.record.count < 0)) {
      errors.push(`Table "${entry.id}" has an invalid record count.`);
    }
    if (entry.dataHome === undefined) {
      warnings.push(`Table "${entry.id}" names no dataHome; extracted data has no stated home.`);
    } else if (entry.dataHome !== null) {
      const file = entry.dataHome.split('#')[0];
      if (!exists(join(ROOT, file))) errors.push(`Table "${entry.id}" dataHome does not exist: ${file}`);
    }
  }
  const entries = index.entries ?? [];
  if (entries.length === 0) warnings.push(`${target.toUpperCase()} table index has no entries.`);
  return { errors, warnings, counts: { tables: entries.length } };
}

function checkCommandPool(index) {
  const result = validatePoolIndex(index);
  return {
    errors: result.errors,
    warnings: result.warnings,
    counts: {
      entries: index.entries?.length ?? 0,
      decoded: index.summary?.decoded ?? 0,
      blocks: index.summary?.blocks ?? 0,
      commands: index.summary?.allCommands ?? 0,
      switches: index.summary?.switches ?? 0,
      unresolved: index.unresolved?.length ?? 0
    }
  };
}

function checkCommandHandlers(index) {
  const result = validatePoolHandlersIndex(index);
  return {
    errors: result.errors,
    warnings: result.warnings,
    counts: {
      handlers: index.handlers?.length ?? 0,
      instructions: index.summary?.instructions ?? 0,
      bytes: index.summary?.bytes ?? 0,
      withExits: index.summary?.withExits ?? 0,
      exits: index.summary?.exits ?? 0
    }
  };
}

function checkDisplayObjects(index) {
  const result = validateDisplayObjectsIndex(index);
  return {
    errors: result.errors,
    warnings: result.warnings,
    counts: {
      entries: index.entries?.length ?? 0,
      streams: index.summary?.streams ?? 0,
      tokens: index.summary?.tokens ?? 0,
      coveredBytes: index.summary?.coveredBytes ?? 0,
      holes: index.summary?.holes ?? 0,
      conflicts: index.summary?.conflicts ?? 0
    }
  };
}

function checkEventScripts(index) {
  const result = validateEventScriptsIndex(index);
  return {
    errors: result.errors,
    warnings: result.warnings,
    counts: {
      entries: index.entries?.length ?? 0,
      secondaryPointers: index.secondaryTable?.count ?? 0,
      secondaryDecoded: index.summary?.secondaryDecoded ?? 0,
      commands: index.summary?.entryCommands ?? 0,
      coveredBytes: index.summary?.coveredBytes ?? 0,
      scriptJsrTargets: index.summary?.scriptJsr?.targets ?? 0,
      scriptJsrSegments: index.summary?.scriptJsr?.segments ?? 0,
      tables: Object.keys(index.tables ?? {}).length,
      leadNonzero: index.enemySpellUsageLead?.nonzeroBytes ?? 0
    }
  };
}

function checkCodeAsm(index, context = {}) {
  const result = validateCodeAsmIndex(index, context);
  return {
    errors: result.errors,
    warnings: result.warnings,
    counts: {
      entries: index.entries?.length ?? 0,
      confirmed: index.summary?.confirmed ?? 0,
      observed: index.summary?.observed ?? 0,
      instructions: index.summary?.instructions ?? 0,
      bytes: index.summary?.bytes ?? 0,
      sparse: index.summary?.sparse ?? 0,
      stubs: index.summary?.stubs ?? 0
    }
  };
}

const CODE_SOURCES = new Set(['entry', 'cdl', 'jsr', 'jsl', 'jml']);
const CODE_OPS = new Set(['JSR', 'JSL', 'JML']);
const CODE_RESOLUTIONS = new Set([
  'entry', 'jumptable', 'inside-entry', 'trampoline', 'runtime', 'unindexed', 'no-instruction',
  'outside-indexed-banks'
]);
const CODE_RESOLVED = new Set(['entry', 'jumptable', 'inside-entry', 'trampoline', 'runtime']);

// A runtime edge has no ROM address: the bytes are written into work RAM at run
// time, so only $0000-$1FFF (the low mirror) or $7E/$7F can hold them.
function isWorkRam(addr) {
  const bank = Math.floor(addr / 0x10000);
  const offset = addr & 0xFFFF;
  return bank === 0x7E || bank === 0x7F || (bank <= 0x3F && offset < 0x2000);
}

function checkCodeIndex(index, target) {
  const errors = [];
  const warnings = [];
  if (index.target !== target) errors.push(`${target.toUpperCase()} code index declares target "${index.target}".`);
  const entries = index.entries ?? [];
  const calls = index.calls ?? [];
  const byId = new Map();
  const bankNumbers = new Set((index.banks ?? []).map((bank) => bank.bank));
  for (const entry of entries) {
    const id = entry.id ?? '';
    if (!/^(jp|en)-b[0-9a-f]{2}-[0-9a-f]{4}$/.test(id)) {
      errors.push(`Code entry "${id}" has an invalid id.`);
      continue;
    }
    if (byId.has(id)) errors.push(`Duplicate code entry id "${id}".`);
    byId.set(id, entry);
    const addr = parseNumber(entry.address, `${id}.address`);
    if (addr < 0x8000 || addr > 0xFFFF) errors.push(`Code entry "${id}" is outside $8000-$FFFF.`);
    const expectedId = `${target}-b${Number(entry.bank).toString(16).padStart(2, '0')}-${addr.toString(16).padStart(4, '0')}`;
    if (id !== expectedId) errors.push(`Code entry "${id}" does not match its bank and address; expected "${expectedId}".`);
    if (parseNumber(entry.cpuAddress, `${id}.cpuAddress`) !== (entry.bank << 16) + addr) {
      errors.push(`Code entry "${id}" cpuAddress does not match bank ${entry.bank} and address ${entry.address}.`);
    }
    if (parseNumber(entry.fileOffset, `${id}.fileOffset`) !== entry.bank * 0x8000 + (addr - 0x8000)) {
      errors.push(`Code entry "${id}" fileOffset does not match its bank and address.`);
    }
    if (!bankNumbers.has(entry.bank)) errors.push(`Code entry "${id}" names bank ${entry.bank}, which the bank list omits.`);
    if (!['confirmed', 'observed'].includes(entry.evidenceStatus)) {
      errors.push(`Code entry "${id}" has invalid evidenceStatus.`);
    }
    if (!Array.isArray(entry.sources) || entry.sources.length === 0) {
      errors.push(`Code entry "${id}" records no discovery source.`);
    } else {
      for (const source of entry.sources) {
        if (!CODE_SOURCES.has(source)) errors.push(`Code entry "${id}" has invalid source "${source}".`);
      }
      if (entry.evidenceStatus === 'confirmed' && !entry.sources.includes('entry')) {
        errors.push(`Code entry "${id}" is confirmed without an entry-point source.`);
      }
      if (entry.evidenceStatus === 'observed' && entry.sources.includes('entry')) {
        errors.push(`Code entry "${id}" is a declared entry point but is marked observed.`);
      }
    }
    if (!Number.isInteger(entry.instructions) || entry.instructions < 1) {
      errors.push(`Code entry "${id}" has an invalid instruction count.`);
    }
  }
  for (const call of calls) {
    if (!/^0x[0-9A-F]{6}$/.test(call.from ?? '') || !/^0x[0-9A-F]{6}$/.test(call.target ?? '')) {
      errors.push(`Call ${call.from} -> ${call.target} needs 24-bit hex from and target addresses.`);
    }
    if (!CODE_OPS.has(call.op)) errors.push(`Call ${call.from} has invalid op "${call.op}".`);
    if (!CODE_RESOLUTIONS.has(call.resolution)) {
      errors.push(`Call ${call.from} -> ${call.target} has invalid resolution "${call.resolution}".`);
    }
    if (call.entryId && !byId.has(call.entryId)) {
      errors.push(`Call ${call.from} -> ${call.target} names missing entry "${call.entryId}".`);
    }
    if (call.resolution === 'runtime' && !isWorkRam(parseNumber(call.target))) {
      errors.push(`Call ${call.from} -> ${call.target} is marked runtime but the address is not work RAM.`);
    }
    if (call.resolution === 'entry') {
      const entry = call.entryId ? byId.get(call.entryId) : null;
      if (!entry) errors.push(`Call ${call.from} -> ${call.target} resolves to an entry but names none.`);
      else if (entry.bank !== call.targetBank || parseNumber(entry.address) !== (parseNumber(call.target) & 0xFFFF)) {
        errors.push(`Call ${call.from} resolves to "${entry.id}", which is not its target address.`);
      }
    }
    if (call.resolution === 'trampoline') {
      if (!call.entryId || !byId.has(call.entryId)) {
        errors.push(`Call ${call.from} -> ${call.target} is marked trampoline without a destination entry.`);
      }
      if (!call.through || !byId.has(call.through)) {
        errors.push(`Call ${call.from} -> ${call.target} is marked trampoline without the jump it followed.`);
      } else {
        const via = byId.get(call.through);
        const targetBank = Math.floor(parseNumber(call.target) / 0x10000);
        const targetAddr = parseNumber(call.target) & 0xFFFF;
        const inTable = via.kind === 'jumptable'
          && targetBank === via.bank
          && targetAddr >= parseNumber(via.address)
          && targetAddr < parseNumber(via.address) + 0x100;
        const isStub = via.kind === 'routine'
          && via.stub === true
          && targetBank === via.bank
          && targetAddr === parseNumber(via.address);
        if (!inTable && !isStub) {
          errors.push(`Call ${call.from} -> ${call.target} names "${via.id}" as its trampoline, which is not a jump at that address.`);
        }
      }
    }
  }
  const summary = index.summary ?? {};
  if (summary.routines !== entries.length) errors.push(`Code index summary says ${summary.routines} routines, found ${entries.length}.`);
  if (summary.callSites !== calls.length) errors.push(`Code index summary says ${summary.callSites} call sites, found ${calls.length}.`);
  if (entries.length === 0) warnings.push(`${target.toUpperCase()} code index has no entries.`);
  if (entries.length > 0 && !entries.some((entry) => entry.evidenceStatus === 'confirmed')) {
    warnings.push(`${target.toUpperCase()} code index has no confirmed routine; every entry is inferred.`);
  }
  return {
    errors,
    warnings,
    counts: {
      entries: entries.length,
      confirmed: entries.filter((entry) => entry.evidenceStatus === 'confirmed').length,
      calls: calls.length,
      unresolved: calls.filter((call) => !CODE_RESOLVED.has(call.resolution)).length
    }
  };
}

export function runCheck(flags = {}) {
  const json = boolFlag(flags, 'json');
  const silent = boolFlag(flags, 'silent');
  const errors = [];
  const warnings = [];
  const sections = {};

  const modules = loadModules();
  const tiers = loadTiers();
  const presets = loadPresets();
  const moduleValidation = validateModules(modules, tiers, presets);
  errors.push(...moduleValidation.errors);
  warnings.push(...moduleValidation.warnings);
  sections.modules = { count: modules.length, errors: moduleValidation.errors.length };

  const seed = readJson(join(PATHS.dbCommon, 'characters', 'seed.json'));
  const seedCheck = checkCharacterSeed(seed);
  errors.push(...seedCheck.errors);
  warnings.push(...seedCheck.warnings);
  sections.characters = { records: seed.records.length, errors: seedCheck.errors.length };

  const inventory = readJson(join(PATHS.references, 'patches', 'inventory.json'));
  const inventoryCheck = checkInventory(inventory);
  errors.push(...inventoryCheck.errors);
  warnings.push(...inventoryCheck.warnings);
  sections.inventory = { entries: inventory.entries.length, counts: inventoryCheck.counts };

  for (const target of ['jp', 'en']) {
    const config = readJson(join(targetDir(target), 'config.json'));
    const spec = loadRegionSpec(target);
    const size = config.rom.expectedSize ?? config.rom.sizeRange[0];
    const maxSize = config.rom.sizeRange?.[1] ?? size;
    try {
      const regions = buildRegions(size, spec);
      const hasHeader = regions.some((region) => region.kind === 'header');
      const hasVectors = regions.some((region) => region.kind === 'vectors');
      if (!hasHeader) errors.push(`${target.toUpperCase()} region map has no header region.`);
      if (!hasVectors) errors.push(`${target.toUpperCase()} region map has no vector region.`);
      sections[`regions_${target}`] = { size, regions: regions.length, valid: true };
    } catch (error) {
      errors.push(`${target.toUpperCase()} region map: ${error.message}`);
      sections[`regions_${target}`] = { size, valid: false };
    }

    const locator = readJson(join(targetDir(target), 'character-locator.json'));
    const text = readJson(join(targetDir(target), 'text.json'));
    if (!['unlocated', 'candidate', 'confirmed'].includes(locator.status)) {
      errors.push(`${target.toUpperCase()} character locator has invalid status "${locator.status}".`);
    }
    if (locator.status === 'confirmed') {
      for (const field of ['tableOffset', 'stride', 'hpOffset', 'slotCount']) {
        if (!Number.isInteger(locator[field]) || locator[field] < 0) {
          errors.push(`${target.toUpperCase()} confirmed character locator has invalid ${field}.`);
        }
      }
      if (!Array.isArray(locator.confirmedBy) || locator.confirmedBy.length === 0) {
        errors.push(`${target.toUpperCase()} confirmed character locator needs confirmedBy evidence.`);
      }
    }
    const textCheck = checkTextMap(text, maxSize, target, size);
    errors.push(...textCheck.errors);
    warnings.push(...textCheck.warnings);
    sections[`text_${target}`] = {
      status: text.status,
      families: textCheck.families,
      verified: textCheck.verified,
      glyphs: textCheck.glyphs,
      countryTownSymbols: textCheck.countryTownSymbols,
      errors: textCheck.errors.length
    };
    if (locator.status !== 'confirmed') warnings.push(`${target.toUpperCase()} character table is ${locator.status}.`);
  }

  const tigerPath = join(PATHS.references, 'tigers', 'index.json');
  if (!exists(tigerPath)) {
    errors.push('Tiger manifest is missing. Run: npm run index:tigers');
    sections.tigers = { present: false };
  } else {
    const index = readJson(tigerPath);
    const tigerCheck = checkTigerIndex(index);
    errors.push(...tigerCheck.errors);
    warnings.push(...tigerCheck.warnings);
    sections.tigers = { pageCount: index.pageCount, dataPageCount: index.dataPageCount, deepExtractCount: index.deepExtractCount, complete: index.complete, rights: Boolean(index.rights) };
  }

  for (const fatedFile of ['behavior-inventory.json', 'address-evidence.json']) {
    const path = join(PATHS.references, 'fated', fatedFile);
    if (!exists(path)) errors.push(`Missing Fated reference: ${fatedFile}`);
    else readJson(path);
  }

  const leadsPath = join(PATHS.references, 'offsets', 'leads.json');
  if (!exists(leadsPath)) {
    errors.push('Missing offset leads file: data/references/offsets/leads.json');
    sections.leads = { present: false };
  } else {
    const leads = readJson(leadsPath);
    const leadIds = new Set();
    for (const lead of leads.entries ?? []) {
      if (!lead.id) errors.push('Offset lead without an id.');
      if (leadIds.has(lead.id)) errors.push(`Duplicate offset lead id "${lead.id}".`);
      leadIds.add(lead.id);
      if (!lead.claim || lead.claim.length < 20) errors.push(`Offset lead "${lead.id}" needs a substantive claim.`);
      if (!lead.source) errors.push(`Offset lead "${lead.id}" needs a source.`);
      if (!EVIDENCE.has(lead.evidenceStatus)) errors.push(`Offset lead "${lead.id}" has an invalid evidence status.`);
      if (lead.range) {
        const start = parseNumber(lead.range.start, `${lead.id}.start`);
        const end = parseNumber(lead.range.end, `${lead.id}.end`);
        if (end <= start) errors.push(`Offset lead "${lead.id}" has an invalid range.`);
        if (lead.range.size !== end - start + 1) errors.push(`Offset lead "${lead.id}" range size is inconsistent.`);
      }
    }
    if (leads.status !== 'unverified-against-rom') {
      warnings.push(`Offset leads are marked "${leads.status}"; confirm each one before promoting it to a region.`);
    }
    sections.leads = { entries: leads.entries?.length ?? 0 };
  }

  for (const target of ['jp', 'en']) {
    const ramPath = join(targetDir(target), 'ram-map.json');
    if (!exists(ramPath)) {
      warnings.push(`${target.toUpperCase()} RAM map is missing; the data model expects data/${target}/ram-map.json.`);
      sections[`ram_${target}`] = { present: false };
    } else {
      const ramCheck = checkRamMap(readJson(ramPath), target);
      errors.push(...ramCheck.errors);
      warnings.push(...ramCheck.warnings);
      sections[`ram_${target}`] = { present: true, ...ramCheck.counts };
    }

    const tablePath = join(targetDir(target), 'tables', 'index.json');
    if (!exists(tablePath)) {
      warnings.push(`${target.toUpperCase()} table index is missing; the data model expects data/${target}/tables/index.json.`);
      sections[`tables_${target}`] = { present: false };
    } else {
      const tableCheck = checkTableIndex(readJson(tablePath), target);
      errors.push(...tableCheck.errors);
      warnings.push(...tableCheck.warnings);
      sections[`tables_${target}`] = { present: true, ...tableCheck.counts };
    }

    const codePath = join(targetDir(target), 'code', 'index.json');
    if (!exists(codePath)) {
      warnings.push(`${target.toUpperCase()} code index is missing; run npm run ghidra:index after the bank passes.`);
      sections[`code_${target}`] = { present: false };
    } else {
      const codeCheck = checkCodeIndex(readJson(codePath), target);
      errors.push(...codeCheck.errors);
      warnings.push(...codeCheck.warnings);
      sections[`code_${target}`] = { present: true, ...codeCheck.counts };
    }

    const codeAsmPath = join(targetDir(target), 'code', 'code-asm.json');
    if (!exists(codeAsmPath)) {
      warnings.push(`${target.toUpperCase()} code-ASM index is missing; run ${target === 'en' ? 'node src/cli.mjs code --write --target=en' : 'npm run code:write'}.`);
      sections[`code_asm_${target}`] = { present: false };
    } else {
      const context = {};
      if (exists(codePath)) context.codeIndex = readJson(codePath);
      const entryPointsPath = join(PATHS.root, codeAsmSpec(target).source.entryPoints);
      if (exists(entryPointsPath)) context.entryPoints = readJson(entryPointsPath);
      const codeAsmCheck = checkCodeAsm(readJson(codeAsmPath), context);
      errors.push(...codeAsmCheck.errors);
      warnings.push(...codeAsmCheck.warnings);
      sections[`code_asm_${target}`] = { present: true, ...codeAsmCheck.counts };
    }

    if (target === 'jp') {
      const poolPath = join(targetDir(target), 'code', 'pool.json');
      if (!exists(poolPath)) {
        warnings.push('JP command-pool index is missing; run npm run pool:write.');
        sections.pool_jp = { present: false };
      } else {
        const poolCheck = checkCommandPool(readJson(poolPath));
        errors.push(...poolCheck.errors);
        warnings.push(...poolCheck.warnings);
        sections.pool_jp = { present: true, ...poolCheck.counts };
      }

      const poolHandlersPath = join(targetDir(target), 'code', 'pool-handlers.json');
      if (!exists(poolHandlersPath)) {
        warnings.push('JP command-handler index is missing; rebuild data/jp/code/pool-handlers.json.');
        sections.pool_handlers_jp = { present: false };
      } else {
        const handlersCheck = checkCommandHandlers(readJson(poolHandlersPath));
        errors.push(...handlersCheck.errors);
        warnings.push(...handlersCheck.warnings);
        sections.pool_handlers_jp = { present: true, ...handlersCheck.counts };
      }

      const objectsPath = join(targetDir(target), 'code', 'display-objects.json');
      if (!exists(objectsPath)) {
        warnings.push('JP display-object index is missing; run npm run objects:write.');
        sections.display_objects_jp = { present: false };
      } else {
        const objectsCheck = checkDisplayObjects(readJson(objectsPath));
        errors.push(...objectsCheck.errors);
        warnings.push(...objectsCheck.warnings);
        sections.display_objects_jp = { present: true, ...objectsCheck.counts };
      }

      const eventsPath = join(targetDir(target), 'code', 'event-scripts.json');
      if (!exists(eventsPath)) {
        warnings.push('JP event-script index is missing; run npm run events:write.');
        sections.event_scripts_jp = { present: false };
      } else {
        const eventsCheck = checkEventScripts(readJson(eventsPath));
        errors.push(...eventsCheck.errors);
        warnings.push(...eventsCheck.warnings);
        sections.event_scripts_jp = { present: true, ...eventsCheck.counts };
      }

    }
  }

  const result = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    ok: errors.length === 0,
    errors,
    warnings,
    sections
  };
  writeJson(join(PATHS.artifacts, 'check.json'), result);

  if (json) {
    if (!silent) printJson(result);
    return { ok: result.ok, errors, warnings, sections };
  }

  heading('Project check');
  kv('Modules', `${sections.modules.count} (${sections.modules.errors} contract errors)`);
  kv('Character seed', `${sections.characters.records} records`);
  kv('Patch inventory', `${sections.inventory.entries} entries`);
  kv('Offset leads', sections.leads?.present === false ? 'missing' : `${sections.leads.entries} reported leads`);
  kv('Tiger manifest', sections.tigers.present === false ? 'missing' : `${sections.tigers.pageCount} pages, ${sections.tigers.dataPageCount} data, ${sections.tigers.deepExtractCount} capture candidates`);
  for (const target of ['jp', 'en']) {
    const section = sections[`regions_${target}`];
    kv(`${target.toUpperCase()} region map`, section.valid ? `${section.regions} regions over ${section.size} bytes` : 'invalid');
  }
  for (const target of ['jp', 'en']) {
    const ram = sections[`ram_${target}`];
    kv(`${target.toUpperCase()} RAM map`, ram?.present
      ? `${ram.entries} entries (${ram.confirmed} confirmed), ${ram.debt} open questions`
      : 'missing');
    const tables = sections[`tables_${target}`];
    kv(`${target.toUpperCase()} table index`, tables?.present ? `${tables.tables} tables` : 'missing');
    const code = sections[`code_${target}`];
    kv(`${target.toUpperCase()} code index`, code?.present
      ? `${code.entries} routines (${code.confirmed} confirmed), ${code.calls} call sites, ${code.unresolved} unresolved`
      : 'missing');
  }
  if (sections.pool_jp?.present) {
    kv('JP command pool', `${sections.pool_jp.entries} entries, ${sections.pool_jp.decoded} decoded, ${sections.pool_jp.blocks} blocks, ${sections.pool_jp.commands} commands, ${sections.pool_jp.switches} switches, ${sections.pool_jp.unresolved} unresolved`);
  }
  if (sections.pool_handlers_jp?.present) {
    kv('JP command handlers', `${sections.pool_handlers_jp.handlers} handlers, ${sections.pool_handlers_jp.instructions} instructions, ${sections.pool_handlers_jp.bytes} bytes, ${sections.pool_handlers_jp.withExits} handlers with ${sections.pool_handlers_jp.exits} branch exits`);
  }
  if (sections.display_objects_jp?.present) {
    kv('JP display objects', `${sections.display_objects_jp.entries} pointer entries, ${sections.display_objects_jp.streams} streams, ${sections.display_objects_jp.tokens} tokens, ${sections.display_objects_jp.coveredBytes} bytes decoded, ${sections.display_objects_jp.holes} holes, ${sections.display_objects_jp.conflicts} conflicts`);
  }
  if (sections.event_scripts_jp?.present) {
    kv('JP event scripts', `${sections.event_scripts_jp.entries} entries, ${sections.event_scripts_jp.commands} entry commands, ${sections.event_scripts_jp.secondaryDecoded}/${sections.event_scripts_jp.secondaryPointers} secondary pointers, ${sections.event_scripts_jp.coveredBytes} pool bytes covered, ${sections.event_scripts_jp.scriptJsrTargets} script-jsr targets / ${sections.event_scripts_jp.scriptJsrSegments} segments, ${sections.event_scripts_jp.tables} record tables, F550 lead ${sections.event_scripts_jp.leadNonzero} nonzero bytes`);
  }
  for (const target of ['jp', 'en']) {
    const codeAsm = sections[`code_asm_${target}`];
    if (codeAsm?.present) {
      kv(`${target.toUpperCase()} code asm`, `${codeAsm.entries} entries (${codeAsm.confirmed} confirmed, ${codeAsm.observed} observed), ${codeAsm.instructions} instructions, ${codeAsm.bytes} bytes, ${codeAsm.sparse} sparse`);
    }
  }
  for (const target of ['jp', 'en']) {
    const symbolSection = sections[`text_${target}`]?.countryTownSymbols;
    kv(`${target.toUpperCase()} country/town symbols`, symbolSection?.present
      ? `${symbolSection.records} records across ${symbolSection.maps} maps (${symbolSection.countries} country, ${symbolSection.symbols} town), ${symbolSection.emptyMaps.length} empty`
      : 'missing');
  }
  for (const warning of warnings) warn(warning);
  for (const error of errors) warn(error);
  if (result.ok) ok('Project data is internally consistent.');
  else info('Fix the errors above; warnings are expected while the ROM map is unmapped.');
  return { ok: result.ok, errors, warnings, sections };
}

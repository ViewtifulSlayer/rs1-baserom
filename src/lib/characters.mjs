import { join } from 'node:path';
import { hex, PATHS, readJson, sha256, targetDir } from './io.mjs';

const STRIDES = [];
for (let stride = 16; stride <= 128; stride += 2) STRIDES.push(stride);
const HP_OFFSETS = [0, 1, 2, 4, 6, 8];
const FIRST_HP = 50;
const MIN_MATCHES = 20;

function u16(data, offset) {
  if (offset < 0 || offset + 1 >= data.length) return -1;
  return data[offset] | (data[offset + 1] << 8);
}

export function loadSeed() {
  return readJson(join(PATHS.dbCommon, 'characters', 'seed.json'));
}

export function loadLocator(target) {
  return readJson(`${targetDir(target)}/character-locator.json`);
}

function seedLayoutsFor(seed) {
  const rows = seed.records.map((record, index) => ({ index, record }));
  const sparse = rows.map(({ index, record }) => ({ index, id: record.id, hp: record.hp ?? null }));
  const compact = rows
    .filter(({ record }) => Number.isInteger(record.hp))
    .map(({ record }, index) => ({ index, id: record.id, hp: record.hp }));
  return [
    { name: 'sparse-0x00-0x1E', entries: sparse, expected: seed.records.filter((record) => Number.isInteger(record.hp)).length },
    { name: 'compact', entries: compact, expected: compact.length }
  ];
}

function scoreCandidate(data, tableStart, hpOffset, stride, layout) {
  let matches = 0;
  const missing = [];
  for (const entry of layout.entries) {
    if (entry.hp === null) continue;
    const value = u16(data, tableStart + entry.index * stride + hpOffset);
    if (value === entry.hp) matches += 1;
    else missing.push({ id: entry.id, expected: entry.hp, found: value });
  }
  return { matches, missing };
}

export function discoverCharacterTable(data, seed, options = {}) {
  const layouts = seedLayoutsFor(seed);
  const candidates = [];
  const seen = new Set();
  const maxCandidates = options.maxCandidates ?? 12;

  // 65816 tables are not required to be even-aligned; the RS1 HP fingerprint
  // begins at an odd file offset, so every byte offset must be considered.
  for (let offset = 0; offset + 1 < data.length; offset += 1) {
    for (const hpOffset of HP_OFFSETS) {
      if (u16(data, offset + hpOffset) !== FIRST_HP) continue;
      const tableStart = offset;
      for (const layout of layouts) {
        for (const stride of STRIDES) {
          const key = `${tableStart}:${hpOffset}:${stride}:${layout.name}`;
          if (seen.has(key)) continue;
          seen.add(key);

          // Cheap prune on the first four records before scanning the sequence.
          let early = true;
          for (let i = 0; i < 4; i += 1) {
            const entry = layout.entries[i];
            if (!entry || entry.hp === null) continue;
            if (u16(data, tableStart + entry.index * stride + hpOffset) !== entry.hp) {
              early = false;
              break;
            }
          }
          if (!early) continue;

          const { matches, missing } = scoreCandidate(data, tableStart, hpOffset, stride, layout);
          if (matches < MIN_MATCHES) continue;

          candidates.push({
            tableStart,
            tableStartHex: hex(tableStart),
            hpOffset,
            stride,
            layout: layout.name,
            matches,
            expected: layout.expected,
            confidence: Number((matches / layout.expected).toFixed(3)),
            missing: missing.slice(0, 6),
            plausibleStride: stride % 4 === 0 && stride >= 32
          });
        }
      }
    }
  }

  candidates.sort((a, b) => (
    b.matches - a.matches
    || b.confidence - a.confidence
    || a.hpOffset - b.hpOffset
    || a.tableStart - b.tableStart
  ));
  return {
    method: 'stat-fingerprint',
    fingerprint: layouts.map((layout) => ({ layout: layout.name, entries: layout.expected })),
    scannedBytes: data.length,
    caveat: 'An HP-only sequence can alias by shifting tableStart and hpOffset together. The confirmed RS1 table starts at the sex/hand byte, so HP is at +1; the built-in scan is an alias finder, not a confirmation. Use the confirmed locator for dumps.',
    candidates: candidates.slice(0, maxCandidates)
  };
}

const FIELD_LAYOUT_V0 = [
  { key: 'hp', offset: 0, type: 'u16le' },
  { key: 'byte02', offset: 2, type: 'u8' },
  { key: 'byte03', offset: 3, type: 'u8' },
  { key: 'byte04', offset: 4, type: 'u8' },
  { key: 'byte05', offset: 5, type: 'u8' },
  { key: 'byte06', offset: 6, type: 'u8' },
  { key: 'byte07', offset: 7, type: 'u8' },
  { key: 'byte08', offset: 8, type: 'u8' },
  { key: 'growthRatesCandidate', offset: 9, type: 'u8[8]' },
  { key: 'baseStatsCandidate', offset: 17, type: 'u8[8]' },
  { key: 'resistancesCandidate', offset: 25, type: 'u8[16]' }
];

const FIELD_LAYOUT_V1 = [
  { key: 'sexHand', offset: 0, type: 'u8' },
  { key: 'hp', offset: 1, type: 'u16le' },
  { key: 'parents', offset: 3, type: 'u8' },
  { key: 'bytes04to06', offset: 4, type: 'u8[3]' },
  { key: 'baseStats', offset: 7, type: 'u8[8]' },
  { key: 'bytes15to35', offset: 15, type: 'u8[21]' },
  { key: 'bytes36to51', offset: 36, type: 'u8[16]' },
  { key: 'bytes52to57', offset: 52, type: 'u8[6]' },
  { key: 'defense', offset: 58, type: 'u8' },
  { key: 'weight', offset: 59, type: 'u8' },
  { key: 'bytes60to63', offset: 60, type: 'u8[4]' }
];

const LAYOUT_NOTES = {
  v1: 'Confirmed record layout: +0 packed sex/hand (X0), +1-2 HP (u16le), +3 packed parents (XY), +7-14 base stats, +58 defense, +59 weight.',
  sexHand: 'High nibble: 8 female, 4 left-handed, 3 equipment-change disabled, 0 male/right. The low nibble is zero on populated records; 0x1A carries a lone 0x01 and is not a decoded sex/hand value.',
  parents: 'High nibble is the mother class, low nibble is the father class. The mapping is documented in data/common/characters/seed.json.',
  baseStats: 'Confirmed against 24 of 25 famous records. Schiele has 愛/魅 swapped relative to the Tiger page; the raw bytes are authoritative until that row is rechecked.',
  unmapped: 'Bytes +4-6 and +15-57 are not decoded. They contain equipment, technique, resistance or other state; do not treat them as growth or resistance data yet.',
  blank: 'A blank slot is either all zeroes or the observed template: 36 zero bytes, 14 bytes of 0xFF, then 14 zero bytes.',
  slotCount: 'The table is 60 slots (0x00-0x3B). Slots 0x1F-0x3B are blank; the next table begins at 0x0F3108.'
};

function readField(record, field) {
  if (field.type === 'u16le') return record.readUInt16LE(field.offset);
  if (field.type === 'u8') return record.readUInt8(field.offset);
  const count = Number(field.type.match(/\[(\d+)\]/)?.[1] ?? 0);
  return [...record.subarray(field.offset, field.offset + count)];
}

function decodeRecord(record, fieldLayout) {
  const fields = {};
  for (const field of fieldLayout) {
    if (field.offset >= record.length) continue;
    fields[field.key] = readField(record, field);
  }
  return fields;
}

function fieldLayoutFor(locator) {
  if (locator.recordLayout === 'layout-v1' || locator.recordLayout === 'layout-v1-confirmed' || locator.hpOffset === 1) {
    return { name: 'layout-v1', fields: FIELD_LAYOUT_V1 };
  }
  return { name: 'layout-v0', fields: FIELD_LAYOUT_V0 };
}

function isBlankRecord(raw) {
  if (raw.length < 64) return false;
  if (raw.every((byte) => byte === 0)) return true;
  for (let i = 0; i < 36; i += 1) if (raw[i] !== 0) return false;
  for (let i = 36; i < 50; i += 1) if (raw[i] !== 0xFF) return false;
  for (let i = 50; i < 64; i += 1) if (raw[i] !== 0) return false;
  return true;
}

function slotId(slot) {
  return `0x${slot.toString(16).toUpperCase().padStart(2, '0')}`;
}

function summarizeSlots(records) {
  const groups = [];
  for (const record of records) {
    const status = record.slotStatus ?? 'unknown';
    const last = groups[groups.length - 1];
    if (last && last.status === status) {
      last.end = record.id;
      last.count += 1;
    } else {
      groups.push({ start: record.id, end: record.id, status, count: 1 });
    }
  }
  return groups;
}

function emptySeedRecord(id) {
  return {
    id,
    nameEn: null,
    nameJp: null,
    aliases: [],
    role: 'empty',
    recruitable: false,
    vanillaPlayable: false,
    battleSpriteId: null,
    statsComplete: false,
    evidenceStatus: 'confirmed',
    notes: ['Blank character slot observed in the ROM; no seed record exists for this ID.']
  };
}

export function dumpCharacterTable(data, seed, locator, discovery) {
  const candidate = discovery?.candidates?.[0] ?? null;
  const tableOffset = locator.tableOffset ?? candidate?.tableStart ?? null;
  const stride = locator.stride ?? candidate?.stride ?? null;
  const hpOffset = locator.hpOffset ?? candidate?.hpOffset ?? 0;
  const slotCount = locator.slotCount ?? seed.records.length;
  const confidence = locator.confidence || candidate?.confidence || 0;
  const fieldLayout = fieldLayoutFor(locator);

  if (tableOffset === null || stride === null) {
    const error = new Error('Character table is not located. Run characters discover and confirm a candidate first.');
    error.code = 'CHARACTER_TABLE_UNLOCATED';
    throw error;
  }

  const seedById = new Map(seed.records.map((record) => [record.id, record]));
  const records = [];

  for (let slot = 0; slot < slotCount; slot += 1) {
    const id = slotId(slot);
    const seedRecord = seedById.get(id) ?? null;
    const offset = tableOffset + slot * stride;
    const end = offset + stride;

    if (end > data.length) {
      records.push({
        ...(seedRecord ?? emptySeedRecord(id)),
        offset: null,
        offsetHex: null,
        rawHex: null,
        fields: null,
        slotStatus: 'out-of-range',
        hpMatchesSeed: null
      });
      continue;
    }

    const raw = data.subarray(offset, end);
    const fields = decodeRecord(raw, fieldLayout.fields);
    const seedHp = Number.isInteger(seedRecord?.hp) ? seedRecord.hp : null;
    const blank = isBlankRecord(raw);
    let slotStatus = 'blank';
    if (seedHp !== null) slotStatus = 'populated';
    else if (!blank) slotStatus = seedRecord ? 'unused' : 'unmapped';

    const baseRecord = seedRecord ?? emptySeedRecord(id);
    records.push({
      ...baseRecord,
      offset,
      offsetHex: hex(offset),
      rawHex: raw.toString('hex').toUpperCase(),
      fields,
      slotStatus,
      hpMatchesSeed: seedHp === null ? null : fields.hp === seedHp
    });
  }

  const populatedCount = records.filter((record) => record.slotStatus === 'populated').length;
  const blankCount = records.filter((record) => record.slotStatus === 'blank').length;
  const unusedCount = records.filter((record) => record.slotStatus === 'unused').length;
  const unmappedCount = records.filter((record) => record.slotStatus === 'unmapped').length;
  const tableEnd = tableOffset + slotCount * stride;
  const tableHash = tableEnd <= data.length ? sha256(data.subarray(tableOffset, tableEnd)) : null;

  return {
    schemaVersion: 1,
    target: locator.target,
    generatedAt: new Date().toISOString(),
    table: {
      offset: tableOffset,
      offsetHex: hex(tableOffset),
      endOffset: tableEnd,
      endOffsetHex: hex(tableEnd),
      sha256: tableHash,
      stride,
      hpOffset,
      layout: fieldLayout.name,
      recordLayout: locator.recordLayout ?? null,
      slotCount,
      recordCount: records.length,
      seedRecordCount: seed.records.length,
      populatedCount,
      blankCount,
      unusedCount,
      unmappedCount,
      confidence,
      confirmedBy: locator.confirmedBy ?? [],
      method: locator.status === 'confirmed' ? 'confirmed-locator' : 'stat-fingerprint',
      slotMap: summarizeSlots(records),
      layoutNotes: LAYOUT_NOTES
    },
    discovery,
    records,
    genericNames: seed.genericNames,
    sources: seed.sources,
    unresolved: seed.unresolved,
    caveat: confidence < 0.9
      ? 'Low-confidence locator. Do not assign B-side protagonist IDs from this dump until a second field confirms the record layout.'
      : 'Layout-v1 is confirmed for HP, sex/hand, parents, base stats, defense and weight. Bytes +4-6 and +15-57 remain unmapped; blank slots are not playable characters.'
  };
}

export { FIELD_LAYOUT_V0, FIELD_LAYOUT_V1 };

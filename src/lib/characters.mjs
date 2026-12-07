import { join } from 'node:path';
import { hex, PATHS, readJson, targetDir } from './io.mjs';

const STRIDES = [];
for (let stride = 16; stride <= 128; stride += 2) STRIDES.push(stride);
const HP_OFFSETS = [0, 2, 4, 6, 8];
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

function layoutsFor(seed) {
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
  const layouts = layoutsFor(seed);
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
    caveat: 'An HP-only sequence can alias by shifting tableStart and hpOffset together. The documented layout puts HP at offset 0, so hpOffset 0 is preferred; confirm the record origin with a second field.',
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

const LAYOUT_NOTES = {
  hp: 'Confirmed by the 25-value fingerprint.',
  packedBytes: 'Parents are one packed byte (documented as XY: mother high nibble, father low nibble) and sex/handedness is one packed byte (documented as X0). Byte order and offsets inside the record are unconfirmed.',
  candidateSpans: 'Growth, base stat and resistance spans are candidates. The romancing @Wiki struct supplement documents the encodings, not the exact record offsets.',
  confirmation: 'Confirm the packed parent and sex/hand bytes against at least four documented records before decoding semantic fields.'
};

function readField(record, field) {
  if (field.type === 'u16le') return record.readUInt16LE(field.offset);
  if (field.type === 'u8') return record.readUInt8(field.offset);
  const count = Number(field.type.match(/\[(\d+)\]/)?.[1] ?? 0);
  return [...record.subarray(field.offset, field.offset + count)];
}

function decodeRecord(record) {
  const fields = {};
  for (const field of FIELD_LAYOUT_V0) {
    if (field.offset >= record.length) continue;
    fields[field.key] = readField(record, field);
  }
  return fields;
}

export function dumpCharacterTable(data, seed, locator, discovery) {
  const candidate = discovery?.candidates?.[0] ?? null;
  const tableOffset = locator.tableOffset ?? candidate?.tableStart ?? null;
  const stride = locator.stride ?? candidate?.stride ?? null;
  const hpOffset = locator.hpOffset ?? candidate?.hpOffset ?? 0;
  const layoutName = locator.recordLayout ?? candidate?.layout ?? 'layout-v0-unconfirmed';
  const confidence = locator.confidence || candidate?.confidence || 0;

  if (tableOffset === null || stride === null) {
    const error = new Error('Character table is not located. Run characters discover and confirm a candidate first.');
    error.code = 'CHARACTER_TABLE_UNLOCATED';
    throw error;
  }

  const layout = layoutsFor(seed).find((entry) => entry.name === layoutName) ?? layoutsFor(seed)[0];
  const sparselyIndexed = layout.name !== 'compact';

  const records = seed.records.map((seedRecord, seedIndex) => {
    const recordIndex = sparselyIndexed
      ? seedIndex
      : seed.records.slice(0, seedIndex).filter((record) => Number.isInteger(record.hp)).length;
    const offset = tableOffset + recordIndex * stride;
    const end = offset + stride;
    if (end > data.length) {
      return {
        ...seedRecord,
        offset: null,
        rawHex: null,
        fields: null,
        decodeStatus: 'out-of-range'
      };
    }
    const raw = data.subarray(offset, end);
    const fields = decodeRecord(raw);
    return {
      ...seedRecord,
      offset,
      offsetHex: hex(offset),
      rawHex: raw.toString('hex').toUpperCase(),
      fields,
      decodeStatus: 'decoded-layout-v0-unconfirmed',
      hpMatchesSeed: fields.hp === seedRecord.hp
    };
  });

  return {
    schemaVersion: 1,
    target: locator.target,
    generatedAt: new Date().toISOString(),
    table: {
      offset: tableOffset,
      offsetHex: hex(tableOffset),
      stride,
      hpOffset,
      layout: layoutName,
      recordCount: seed.records.length,
      confidence,
      confirmedBy: locator.confirmedBy ?? [],
      method: locator.status === 'confirmed' ? 'confirmed-locator' : 'stat-fingerprint',
      layoutNotes: LAYOUT_NOTES
    },
    discovery,
    records,
    genericNames: seed.genericNames,
    sources: seed.sources,
    unresolved: seed.unresolved,
    caveat: confidence < 0.9
      ? 'Low-confidence locator. Do not assign B-side protagonist IDs from this dump until a second field confirms the record layout.'
      : 'Layout still requires manual confirmation against two known records before it is treated as authoritative.'
  };
}

export { FIELD_LAYOUT_V0 };

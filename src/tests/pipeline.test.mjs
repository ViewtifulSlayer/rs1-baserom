import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { loadTarget, validateKnownIdentity, validateTarget } from '../lib/rom.mjs';
import { buildRegions, loadRegionSpec, regionStats } from '../lib/regions.mjs';
import { extractTo, rebuildFrom, applyPatches } from '../lib/pipeline.mjs';
import { loadModules, loadPresets, resolvePreset } from '../lib/modules.mjs';
import { discoverCharacterTable, dumpCharacterTable, loadSeed } from '../lib/characters.mjs';
import { encodeSlot, getCodec, loadTextMap, scanSlot, verifyTextFamily } from '../lib/text.mjs';
import { ROOT, readJson, sha256 } from '../lib/io.mjs';
import { checkCountryTownSymbols, runCheck } from '../commands/check.mjs';
import { findPlaceholderTokens, runDump } from '../commands/dump.mjs';
import { page13Names, scriptEntries, scriptSegments } from '../lib/scripts.mjs';
import { buildScriptVariableTable, collectScriptGraphs } from '../../tools/build-page13-table.mjs';

const work = mkdtempSync(join(tmpdir(), 'rs1-baserom-'));
const jpRomPath = join(ROOT, 'roms', 'romancing-saga-jp.sfc');
const enRomPath = join(ROOT, 'roms', 'romancing-saga-en.sfc');
after(() => rmSync(work, { recursive: true, force: true }));

function makeSyntheticRom() {
  const rom = Buffer.alloc(0x100000, 0);
  for (let i = 0; i < rom.length; i += 1) rom[i] = (i * 31 + 7) & 0xFF;

  const title = Buffer.from('ROMANCING SAGA'.padEnd(21, ' '), 'ascii');
  title.copy(rom, 0x7FC0);
  rom[0x7FD5] = 0x20; // LoROM, slow
  rom[0x7FD6] = 0x02; // ROM + RAM + SRAM
  rom[0x7FD7] = 0x0A; // 1 MiB
  rom[0x7FD8] = 0x03; // 8 KiB SRAM
  rom[0x7FD9] = 0x00; // Japan
  rom[0x7FDA] = 0x33;
  rom[0x7FDB] = 0x01; // v1.1
  rom.writeUInt16LE(0x8000, 0x7FEA); // native NMI
  rom.writeUInt16LE(0x8000, 0x7FEE); // native IRQ
  rom.writeUInt16LE(0x8000, 0x7FFC); // reset

  rom.fill(0, 0x7FDC, 0x7FE0);
  let sum = 0;
  for (const byte of rom) sum = (sum + byte) & 0xFFFF;
  rom.writeUInt16LE(sum, 0x7FDE);
  rom.writeUInt16LE((~sum) & 0xFFFF, 0x7FDC);
  return rom;
}

function makeFullFileChecksumRom() {
  const rom = makeSyntheticRom();
  rom.fill(0, 0x7FDC, 0x7FE0);
  let sum = 0;
  for (const byte of rom) sum = (sum + byte) & 0xFFFF;
  // The four bytes of a one's-complement pair sum to 0x1FE.
  const checksum = (sum + 0x1FE) & 0xFFFF;
  rom.writeUInt16LE(checksum, 0x7FDE);
  rom.writeUInt16LE((~checksum) & 0xFFFF, 0x7FDC);
  return rom;
}

test('synthetic LoROM preflight and byte-perfect extract/rebuild', () => {
  const romPath = join(work, 'synthetic.sfc');
  const rom = makeSyntheticRom();
  writeFileSync(romPath, rom);

  const loaded = loadTarget('jp', { rom: romPath });
  assert.equal(loaded.size, 0x100000);
  assert.equal(loaded.header.title, 'ROMANCING SAGA');
  assert.equal(loaded.header.checksumValid, true);
  const validation = validateTarget(loaded);
  assert.equal(validation.ok, true, validation.errors.join('; '));

  const regions = buildRegions(loaded.size, loadRegionSpec('jp'));
  const stats = regionStats(regions, loaded.size);
  assert.equal(stats.regionCount, regions.length);
  assert.equal(regions[0].start, 0);
  assert.equal(regions.at(-1).end, loaded.size);
  for (let i = 1; i < regions.length; i += 1) assert.equal(regions[i].start, regions[i - 1].end);

  const extracted = join(work, 'extracted');
  const manifest = extractTo(loaded, regions, extracted);
  assert.equal(manifest.regions.length, regions.length);

  const rebuilt = join(work, 'rebuilt.sfc');
  const report = rebuildFrom(extracted, rebuilt);
  assert.equal(report.byteIdentical, true);
  assert.equal(report.sha256, loaded.sha256);
  assert.deepEqual(readFileSync(rebuilt), rom);
});

test('full-file checksum variant is accepted', () => {
  const romPath = join(work, 'synthetic-full-file.sfc');
  writeFileSync(romPath, makeFullFileChecksumRom());
  const loaded = loadTarget('jp', { rom: romPath });

  assert.equal(loaded.header.checksumSums.sumAsIs, loaded.header.checksum);
  assert.notEqual(loaded.header.checksumSums.sumZeroed, loaded.header.checksum);
  assert.notEqual(loaded.header.checksumSums.sumFF, loaded.header.checksum);
  assert.equal(loaded.header.checksumVariant, 'full-file');
  assert.equal(loaded.header.checksumValid, true);

  const validation = validateTarget(loaded);
  assert.equal(validation.ok, true, validation.errors.join('; '));
  assert.ok(!validation.warnings.some((warning) => warning.startsWith('Stored checksum')));
});

test('pinned identity accepts matching hashes and rejects mismatches', () => {
  const config = {
    rom: {
      identityStatus: 'verified',
      knownCrc32: ['9684526D'],
      knownSha256: ['c4f6339bc8ca41874cfb2922018da5ff695e9208e00c94e3abfdd7907fa04c8b']
    }
  };
  const loaded = {
    config,
    crc32: '9684526D',
    sha256: 'c4f6339bc8ca41874cfb2922018da5ff695e9208e00c94e3abfdd7907fa04c8b'
  };
  assert.equal(validateKnownIdentity(loaded).ok, true);

  const caseInsensitive = {
    ...loaded,
    crc32: '9684526d',
    sha256: loaded.sha256.toUpperCase()
  };
  assert.equal(validateKnownIdentity(caseInsensitive).ok, true);

  const mismatched = validateKnownIdentity({
    ...loaded,
    crc32: 'DEADBEEF',
    sha256: '0'.repeat(64)
  });
  assert.equal(mismatched.ok, false);
  assert.equal(mismatched.errors.length, 2);
  assert.match(mismatched.errors[0], /CRC32/);
  assert.match(mismatched.errors[1], /SHA-256/);
});

test('verified identity requires both pinned hashes', () => {
  const result = validateKnownIdentity({
    config: { rom: { identityStatus: 'verified' } },
    crc32: '9684526D',
    sha256: 'c4f6339bc8ca41874cfb2922018da5ff695e9208e00c94e3abfdd7907fa04c8b'
  });
  assert.equal(result.ok, false);
  assert.match(result.errors[0], /knownCrc32 and knownSha256/);
});

test('known-good JP v1.1 dump uses the full-file checksum variant', {
  skip: existsSync(jpRomPath) ? false : 'local JP ROM not present'
}, () => {
  const loaded = loadTarget('jp', { rom: jpRomPath });

  assert.equal(loaded.crc32, '9684526D');
  assert.equal(loaded.sha256, 'c4f6339bc8ca41874cfb2922018da5ff695e9208e00c94e3abfdd7907fa04c8b');
  assert.equal(loaded.header.checksum, 0xE893);
  assert.equal(loaded.header.checksumComplement, 0x176C);
  assert.equal(loaded.header.checksumSums.sumZeroed, 0xE695);
  assert.equal(loaded.header.checksumSums.sumFF, 0xEA91);
  assert.equal(loaded.header.checksumSums.sumAsIs, 0xE893);
  assert.equal(loaded.header.checksumVariant, 'full-file');
  assert.equal(loaded.header.checksumValid, true);

  const identity = validateKnownIdentity(loaded);
  assert.equal(identity.ok, true, identity.errors.join('; '));
  const validation = validateTarget(loaded);
  assert.ok(!validation.warnings.some((warning) => warning.startsWith('Stored checksum')));
});

test('rebuild refuses a modified region file', () => {
  const romPath = join(work, 'synthetic-2.sfc');
  writeFileSync(romPath, makeSyntheticRom());
  const loaded = loadTarget('jp', { rom: romPath });
  const regions = buildRegions(loaded.size, loadRegionSpec('jp'));
  const extracted = join(work, 'extracted-drift');
  extractTo(loaded, regions, extracted);

  const target = join(extracted, 'regions', 'bank_01.bin');
  const bytes = readFileSync(target);
  bytes[0] ^= 0xFF;
  writeFileSync(target, bytes);

  assert.throws(() => rebuildFrom(join(extracted), join(work, 'drift.sfc')), /hash changed/);
});

test('project check exposes sections for gate consumers', () => {
  const result = runCheck({ json: true, silent: true });
  assert.equal(result.ok, true, result.errors.join('; '));
  assert.equal(result.sections.tigers.complete, true);
  assert.equal(result.sections.tigers.pageCount, 98);
  assert.ok(result.sections.inventory.entries >= 20);
});

test('EN region check uses the expanded 1.5 MiB size', () => {
  const result = runCheck({ json: true, silent: true });
  assert.equal(result.ok, true, result.errors.join('; '));
  assert.equal(result.sections.regions_en.valid, true);
  assert.equal(result.sections.regions_en.size, 0x180000);
  assert.equal(result.sections.regions_en.regions, 64);
});

test('project check validates the 0xC8060 inventory without a ROM', () => {
  const result = runCheck({ json: true, silent: true });
  assert.equal(result.ok, true, result.errors.join('; '));
  const section = result.sections.text_jp.countryTownSymbols;
  assert.equal(section.present, true);
  assert.equal(section.maps, 16);
  assert.equal(section.records, 42);
  assert.equal(section.countries, 7);
  assert.equal(section.symbols, 35);
  assert.deepEqual(section.emptyMaps, [2, 5, 6, 7, 10]);
});

test('0xC8060 check rejects a record offset that drifts from its map', () => {
  const inventory = JSON.parse(JSON.stringify(loadTextMap('jp').countryTownSymbols));
  inventory.records[0].offset += 1;
  const result = checkCountryTownSymbols(inventory, 0x100000, 'jp');
  assert.equal(result.present, true);
  assert.ok(
    result.errors.some((error) => error.includes('offset does not equal start + index * stride')),
    result.errors.join('; ')
  );
});

test('0xC8060 check rejects a country text length that disagrees with charCount', () => {
  const inventory = JSON.parse(JSON.stringify(loadTextMap('jp').countryTownSymbols));
  const country = inventory.records.find((record) => record.map === 8 && record.type === 'country');
  country.text += '。';
  const result = checkCountryTownSymbols(inventory, 0x100000, 'jp');
  assert.ok(
    result.errors.some((error) => error.includes('text length does not match charCount')),
    result.errors.join('; ')
  );
});

test('0xC8060 check rejects a glyphText that disagrees with pairedRawHex', () => {
  const inventory = JSON.parse(JSON.stringify(loadTextMap('jp').countryTownSymbols));
  const entry = inventory.townSymbolIdentities.records.find((record) => record.map === 3 && record.index === 1);
  entry.glyphText = 'ウェイププ';
  const result = checkCountryTownSymbols(inventory, 0x100000, 'jp');
  assert.ok(
    result.errors.some((error) => error.includes('glyphText has 5 characters')),
    result.errors.join('; ')
  );
});

test('preset resolution closes dependencies and keeps exclusivity', () => {
  const modules = loadModules();
  const presets = loadPresets();
  const vanilla = resolvePreset('vanilla', modules, presets);
  assert.equal(vanilla.modules.length, 0);

  const expansion = resolvePreset('expansion', modules, presets);
  const expansionIds = expansion.modules.map((module) => module.id);
  assert.ok(expansionIds.includes('systems'));
  assert.ok(expansionIds.includes('protagonists'));
  assert.ok(expansionIds.indexOf('systems') < expansionIds.indexOf('protagonists'));

  const mastered = resolvePreset('mastered', modules, presets);
  assert.ok(!mastered.modules.some((module) => module.id === 'randomizer'));

  const conflicting = {
    presets: {
      bad: { label: 'Bad', description: 'conflict test', tiers: [2, 3, 5], modules: ['fixes', 'protagonists', 'randomizer'] }
    }
  };
  assert.throws(() => resolvePreset('bad', modules, conflicting), /conflict/);
});

test('applyPatches writes bytes and rejects overlap', () => {
  const base = Buffer.alloc(32, 0);
  const plan = {
    modules: [
      { id: 'a', patches: [{ id: 'p1', op: 'write', offset: '0x10', bytes: 'DEADBEEF' }] }
    ]
  };
  const result = applyPatches(base, plan);
  assert.equal(result.buffer.subarray(0x10, 0x14).toString('hex').toUpperCase(), 'DEADBEEF');
  assert.equal(base.subarray(0x10, 0x14).toString('hex'), '00000000');

  const overlap = {
    modules: [
      { id: 'a', patches: [{ id: 'p1', op: 'write', offset: '0x10', bytes: 'DEADBEEF' }] },
      { id: 'b', patches: [{ id: 'p2', op: 'write', offset: '0x12', bytes: 'FFFF' }] }
    ]
  };
  assert.throws(() => applyPatches(base, overlap), /overlaps/);
});

test('character discovery finds the synthetic HP fingerprint', () => {
  const seed = loadSeed();
  const data = Buffer.alloc(0x40000, 0);
  const tableStart = 0x20000;
  const stride = 64;
  seed.records.forEach((record, index) => {
    if (Number.isInteger(record.hp)) data.writeUInt16LE(record.hp, tableStart + index * stride);
  });

  const discovery = discoverCharacterTable(data, seed);
  assert.ok(discovery.candidates.length > 0);
  const best = discovery.candidates[0];
  assert.equal(best.tableStart, tableStart);
  assert.equal(best.stride, stride);
  assert.equal(best.hpOffset, 0);
  assert.equal(best.layout, 'sparse-0x00-0x1E');
  assert.equal(best.matches, 25);

  const locator = {
    target: 'jp',
    status: 'unlocated',
    tableOffset: null,
    stride: null,
    hpOffset: null,
    confidence: 0
  };
  const dump = dumpCharacterTable(data, seed, locator, discovery);
  assert.equal(dump.records.length, 31);
  assert.equal(dump.records[0].fields.hp, 50);
  assert.equal(dump.records[0x12].fields.hp, 100);
  assert.equal(dump.records[0x16].nameEn, null);
});

test('layout-v1 dumps all 60 slots with confirmed fields', () => {
  const seed = loadSeed();
  const data = Buffer.alloc(0x40000, 0);
  const tableStart = 0x20000;
  const stride = 64;
  const slotCount = 60;
  const fatherCodes = { warrior: 0, 'holy-warrior': 1, 'martial-artist': 2, 'magic-warrior': 3, priest: 4, thief: 5, poet: 6, magician: 7 };
  const motherCodes = { 'female-warrior': 0, 'holy-warrior': 1, 'martial-artist': 2, 'magic-warrior': 3, priest: 4, thief: 5, magician: 6, diviner: 7 };

  for (let slot = 0; slot < slotCount; slot += 1) {
    const base = tableStart + slot * stride;
    const record = seed.records[slot];
    if (record && Number.isInteger(record.hp)) {
      data[base] = (record.sex === 'female' ? 0x80 : 0) | (record.handedness === 'left' ? 0x40 : 0);
      data.writeUInt16LE(record.hp, base + 1);
      data[base + 3] = (motherCodes[record.motherClass] << 4) | fatherCodes[record.fatherClass];
      data[base + 58] = record.defense;
      data[base + 59] = record.weight;
    } else {
      data.fill(0xFF, base + 36, base + 50);
    }
  }
  // Make slot 0x1A a flag-only placeholder, matching the ROM.
  data[tableStart + 0x1A * stride] = 0x01;
  // Fill Albert's confirmed base-stat row.
  Buffer.from([4, 5, 4, 4, 5, 5, 5, 4]).copy(data, tableStart + 0x00 * stride + 7);

  const locator = {
    target: 'jp',
    status: 'confirmed',
    tableOffset: tableStart,
    stride,
    hpOffset: 1,
    recordLayout: 'layout-v1',
    slotCount,
    confidence: 1,
    confirmedBy: ['synthetic layout-v1 fixture']
  };
  const dump = dumpCharacterTable(data, seed, locator, null);

  assert.equal(dump.records.length, 60);
  assert.equal(dump.table.slotCount, 60);
  assert.equal(dump.table.sha256.length, 64);
  assert.equal(dump.table.populatedCount, 25);
  assert.equal(dump.table.blankCount, 34);
  assert.equal(dump.table.unusedCount, 1);
  assert.equal(dump.records[0].slotStatus, 'populated');
  assert.equal(dump.records[0].fields.sexHand, 0x40);
  assert.equal(dump.records[0].fields.hp, 50);
  assert.equal(dump.records[0].fields.parents, 0x41);
  assert.deepEqual(dump.records[0].fields.baseStats, [4, 5, 4, 4, 5, 5, 5, 4]);
  assert.equal(dump.records[0].fields.defense, 6);
  assert.equal(dump.records[0].fields.weight, 39);
  assert.equal(dump.records[0x1C].fields.hp, 500);
  assert.equal(dump.records[0x1A].slotStatus, 'unused');
  assert.equal(dump.records[0x3B].slotStatus, 'blank');
  assert.deepEqual(dump.table.slotMap.find((group) => group.start === '0x1F'), {
    start: '0x1F',
    end: '0x3B',
    status: 'blank',
    count: 29
  });
});

test('ddst-latin decodes a crib and round-trips a fixed-width slot', () => {
  const codec = getCodec('ddst-latin');
  const raw = Buffer.from('9BA4B3ACA8B5FFFFFFFFFFFFFFFFFFFF'.slice(0, 32), 'hex');
  const scan = scanSlot(codec, raw);

  assert.equal(scan.full, false);
  assert.equal(scan.tokens.map((token) => token.text).join(''), 'Rapier');
  assert.deepEqual(encodeSlot(codec, scan.tokens, raw.length), raw);
});

test('ddst-latin decodes the digit row and the le/ll/in ligatures', () => {
  const codec = getCodec('ddst-latin');
  const raw = Buffer.from('BEC7D7D8DC' + 'FF'.repeat(11), 'hex');
  const scan = scanSlot(codec, raw);

  assert.equal(scan.tokens.map((token) => token.kind).join(','), 'digit,digit,ligature,ligature,ligature');
  assert.equal(scan.tokens.map((token) => token.text).join(''), '09lellin');
  assert.deepEqual(encodeSlot(codec, scan.tokens, raw.length), raw);
});

test('rs1-kana-kanji round-trips kana and kanji tokens', () => {
  const codec = getCodec('rs1-kana-kanji');
  const kana = Buffer.from('6BE872FFFFFFFFFF', 'hex');
  const kanaScan = scanSlot(codec, kana);
  assert.deepEqual(kanaScan.tokens.map((token) => token.kind), ['kana-high', 'kana', 'kana-high']);
  assert.deepEqual(encodeSlot(codec, kanaScan.tokens, kana.length), kana);

  const kanji = Buffer.from('3F363FBBFFFFFFFF', 'hex');
  const kanjiScan = scanSlot(codec, kanji);
  assert.deepEqual(kanjiScan.tokens.map((token) => token.kind), ['kanji', 'kanji']);
  assert.deepEqual(kanjiScan.tokens.map((token) => token.bytes), [[0x3F, 0x36], [0x3F, 0xBB]]);
  assert.deepEqual(encodeSlot(codec, kanjiScan.tokens, kanji.length), kanji);

  const glyphs = {
    kana: { '0x6B': 'ゾ', '0xE8': 'ン', '0x72': 'ビ' },
    kanaEvidence: {
      '0x6B': { row: 'katakana', count: 1, slots: [0] },
      '0xE8': { row: 'katakana', count: 1, slots: [0] },
      '0x72': { row: 'katakana', count: 1, slots: [0] }
    },
    kanji: { '0x36': '海', '0xBB': '賊' },
    kanjiEvidence: {
      '0x36': { count: 1, slots: [167] },
      '0xBB': { count: 1, slots: [167] }
    }
  };
  const textScan = scanSlot(codec, kana, glyphs);
  assert.equal(textScan.tokens.map((token) => token.text).join(''), 'ゾンビ');
  assert.deepEqual(textScan.tokens.map((token) => token.kind), ['katakana', 'katakana', 'katakana']);
  assert.deepEqual(encodeSlot(codec, textScan.tokens, kana.length, glyphs), kana);

  const kanjiTextScan = scanSlot(codec, kanji, glyphs);
  assert.equal(kanjiTextScan.tokens.map((token) => token.text).join(''), '海賊');
  assert.deepEqual(encodeSlot(codec, kanjiTextScan.tokens, kanji.length, glyphs), kanji);

  assert.throws(() => scanSlot(codec, Buffer.from([0x3F])), /Truncated 0x3F/);
});

test('rs1-kana-kanji resolves the full monster glyph map', {
  skip: existsSync(jpRomPath) ? false : 'local JP ROM not present'
}, () => {
  const jp = loadTarget('jp', { rom: jpRomPath });
  const family = loadTextMap('jp').families.find((candidate) => candidate.id === 'jp-monster-names');
  const glyphs = family.glyphs;
  assert.ok(glyphs, 'JP monster family should have a glyph map');
  assert.equal(Object.keys(glyphs.kana).length, 160);
  assert.equal(Object.keys(glyphs.digits).length, 10);
  assert.equal(Object.keys(glyphs.kanji).length, 105);
  assert.equal(glyphs.coverage.katakanaCodes, 58);
  assert.equal(glyphs.coverage.unresolvedTokens, 0);

  const codec = getCodec('rs1-kana-kanji');
  const decodeSlot = (slot) => scanSlot(
    codec,
    jp.data.subarray(family.offset + slot * family.stride, family.offset + (slot + 1) * family.stride),
    glyphs
  );
  const text = (slot) => decodeSlot(slot).tokens.map((token) => token.text).join('');

  assert.equal(text(0), 'ゾンビ');
  assert.equal(text(8), 'のろわれたししゃ');
  assert.equal(text(9), 'だらくしたししゃ');
  assert.equal(text(10), 'うらみもつししゃ');
  assert.equal(text(28), 'ひのファンダム');
  assert.equal(text(55), 'くらやみぐも');
  assert.equal(text(60), 'きょだいがえる');
  assert.equal(text(63), 'ベノマスネーク');
  assert.equal(text(100), 'おおだこ');
  assert.equal(text(124), 'じゅれい');
  assert.equal(text(154), 'かせきうお');
  assert.equal(text(156), 'かいぞく');
  assert.equal(text(157), '帝国兵');
  assert.equal(text(160), 'ごうとう');
  assert.equal(text(165), 'まほうつかい');
  assert.equal(text(167), '海賊');
  assert.equal(text(186), '巨人');
  assert.equal(text(188), 'ミノタウロス');

  const usedKana = new Set();
  const usedKanji = new Set();
  for (let slot = 0; slot < family.slotCount; slot += 1) {
    for (const token of decodeSlot(slot).tokens) {
      assert.equal(token.resolved, true, `slot ${slot} token ${token.glyphKey} is unresolved`);
      if (token.kind === 'kanji') usedKanji.add(token.glyphKey);
      else usedKana.add(token.glyphKey);
    }
  }
  assert.equal(usedKana.size, 115);
  assert.equal(usedKanji.size, 7);

  const result = verifyTextFamily(jp.data, family);
  assert.equal(result.ok, true, result.errors.map((error) => error.error).join('; '));
  assert.equal(result.proof.glyphsComplete, true);
  assert.equal(result.proof.unresolvedGlyphs, 0);
  assert.equal(result.proof.glyphs.kanji, 9);
});

test('rs1-kana-kanji resolves the 504-slot item and technique table', {
  skip: existsSync(jpRomPath) ? false : 'local JP ROM not present'
}, () => {
  const jp = loadTarget('jp', { rom: jpRomPath });
  const family = loadTextMap('jp').families.find((candidate) => candidate.id === 'jp-item-technique-names');
  const glyphs = family.glyphs;
  assert.ok(glyphs, 'JP item family should have a glyph map');
  assert.equal(family.slotCount, 504);
  assert.equal(Object.keys(glyphs.kana).length, 160);
  assert.equal(Object.keys(glyphs.digits).length, 10);
  assert.equal(Object.keys(glyphs.kanji).length, 105);
  assert.equal(glyphs.coverage.nonEmptySlots, 471);
  assert.equal(glyphs.coverage.unresolvedTokens, 0);

  const codec = getCodec('rs1-kana-kanji');
  const decodeSlot = (slot) => scanSlot(
    codec,
    jp.data.subarray(family.offset + slot * family.stride, family.offset + (slot + 1) * family.stride),
    glyphs
  );
  const text = (slot) => decodeSlot(slot).tokens.map((token) => token.text).join('');

  assert.equal(text(0), 'レイピア');
  assert.equal(text(2), 'ヴェルニーレイピア');
  assert.equal(text(3), '大地の剣');
  assert.equal(text(28), 'きのたて');
  assert.equal(text(64), 'きずぐすり');
  assert.equal(text(77), 'せきかをとく');
  assert.equal(text(137), '死のよろい');
  assert.equal(text(150), '火神防御輪');
  assert.equal(text(176), 'デステニィストーン');
  assert.equal(text(203), '騎士団領');
  assert.equal(text(219), 'アイテム219');
  assert.equal(text(343), '三星衝');
  assert.equal(text(391), '地ずり残月');
  assert.equal(text(431), '夢想弓');
  assert.equal(text(503), '撃剣波');

  let unresolved = 0;
  for (let slot = 0; slot < family.slotCount; slot += 1) {
    for (const token of decodeSlot(slot).tokens) {
      if (token.resolved !== true) unresolved += 1;
    }
  }
  assert.equal(unresolved, 0);

  const result = verifyTextFamily(jp.data, family);
  assert.equal(result.ok, true, result.errors.map((error) => error.error).join('; '));
  assert.equal(result.proof.slots.nonEmpty, 471);
  assert.equal(result.proof.glyphs.kanji, 415);
  assert.equal(result.proof.glyphsComplete, true);
  assert.equal(result.proof.unresolvedGlyphs, 0);
  assert.equal(result.proof.sourceSha256, '361f3e37fc3cdcfeccb36b4274d369c6366b5b2e733b1b9840cbb4980b782eb5');

  const decoded = JSON.parse(readFileSync(join(ROOT, 'data/jp', 'item-technique-names.json'), 'utf8'));
  assert.equal(decoded.slots.length, 504);
  assert.equal(decoded.decodedSlots, 471);
  assert.equal(decoded.emptySlots, 33);
  assert.equal(decoded.jpUnresolvedSlots, 0);
  assert.equal(decoded.slots[28].text, 'きのたて');
  assert.equal(decoded.slots[28].en, 'Wood Shield');
  assert.equal(decoded.slots[52].text, null);
  assert.equal(decoded.slots[150].text, '火神防御輪');

  for (let slot = 0; slot < family.slotCount; slot += 1) {
    const scan = decodeSlot(slot);
    const expected = scan.tokens.length === 0 ? null : scan.tokens.map((token) => token.text).join('');
    assert.equal(decoded.slots[slot].slot, slot);
    assert.equal(decoded.slots[slot].offset, family.offset + slot * family.stride);
    assert.equal(decoded.slots[slot].text, expected, `JP slot ${slot}`);
  }

  if (existsSync(enRomPath)) {
    const en = loadTarget('en', { rom: enRomPath });
    const enFamily = loadTextMap('en').families.find((candidate) => candidate.id === 'en-item-technique-names');
    const enCodec = getCodec('ddst-latin');
    for (let slot = 0; slot < enFamily.slotCount; slot += 1) {
      const scan = scanSlot(
        enCodec,
        en.data.subarray(enFamily.offset + slot * enFamily.stride, enFamily.offset + (slot + 1) * enFamily.stride)
      );
      const expected = scan.tokens.length === 0 ? null : scan.tokens.map((token) => token.text).join('');
      assert.equal(decoded.slots[slot].en, expected, `EN slot ${slot}`);
    }
  }
});

test('ddst-latin resolves the EN item table without placeholders', {
  skip: existsSync(enRomPath) ? false : 'local EN ROM not present'
}, () => {
  const en = loadTarget('en', { rom: enRomPath });
  const family = loadTextMap('en').families.find((candidate) => candidate.id === 'en-item-technique-names');
  const codec = getCodec('ddst-latin');
  const scanSlotAt = (slot) => scanSlot(
    codec,
    en.data.subarray(family.offset + slot * family.stride, family.offset + (slot + 1) * family.stride)
  );
  const text = (slot) => scanSlotAt(slot).tokens.map((token) => token.text).join('');

  assert.equal(text(0), 'Rapier');
  assert.equal(text(42), 'Item 42');
  assert.equal(text(82), 'Intelligence Book');
  assert.equal(text(138), 'Special Armor 2');
  assert.equal(text(163), 'Special Gauntlet1');
  assert.equal(text(172), 'Neck 3');
  assert.equal(text(219), 'Item 219');
  assert.equal(text(253), 'Item 253');
  assert.equal(text(334), 'Illusory Lightning');

  let unresolved = 0;
  let special = 0;
  for (let slot = 0; slot < family.slotCount; slot += 1) {
    const tokens = scanSlotAt(slot).tokens;
    if (tokens.some((token) => token.kind === 'unresolved')) unresolved += 1;
    if (tokens.some((token) => token.kind === 'digit' || token.kind === 'ligature')) special += 1;
  }
  assert.equal(unresolved, 0);
  assert.equal(special, 21);
});

test('placeholder detector recognizes every EN dump placeholder form', () => {
  assert.deepEqual(findPlaceholderTokens(['42  Item 42', '82  Intelligence Book']), []);
  const hits = findPlaceholderTokens([
    '1  0x1082A0  7  Item {D7}',
    '2  0xC80D0  0x00 {T1A}',
    '3  0x0C8060  0x01 {symbol 0:1}'
  ]);
  assert.deepEqual(hits.map((hit) => hit.tokens), [['{D7}'], ['{T1A}'], ['{symbol 0:1}']]);
  assert.deepEqual(hits.map((hit) => hit.line), [1, 2, 3]);
});

test('EN content dump contains no placeholder tokens', {
  skip: existsSync(enRomPath) ? false : 'local EN ROM not present'
}, () => {
  const outDir = join(work, 'en-dump');
  const result = runDump(['en'], { rom: enRomPath, outDir, json: true });
  assert.equal(result.ok, true, result.results[0]?.errors?.join('; ') ?? 'EN dump failed');
  const files = result.results[0].files;
  assert.ok(files.length > 0);
  for (const path of files) {
    const hits = findPlaceholderTokens(readFileSync(path, 'utf8').split(/\r?\n/));
    assert.deepEqual(hits, [], `${path} contains ${hits[0]?.tokens?.join(', ') ?? 'a placeholder'}`);
  }

  const townFamily = loadTextMap('en').families.find((family) => family.id === 'en-town-blocks');
  assert.ok(townFamily, 'EN text map should have the en-town-blocks family');
  const rows = new Map();
  for (const line of readFileSync(join(outDir, 'en-town-blocks.txt'), 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*(\d+)\s+(\d+)\s+(0x[0-9A-F]+)\s/);
    if (!match) continue;
    const parts = line.split(/\s{2,}/);
    rows.set(`${match[1]}:${match[2]}`, { offset: match[3], text: parts[parts.length - 1].trim() });
  }
  assert.equal(rows.size, townFamily.labels.length);
  for (const label of townFamily.labels) {
    const row = rows.get(`${label.map}:${label.block}`);
    assert.ok(row, `missing dump row ${label.map}:${label.block}`);
    assert.equal(row.offset.toUpperCase(), label.offsetHex.toUpperCase());
    const expected = label.lines.length > 1 ? label.lines.join(' / ') : label.text;
    assert.equal(row.text, expected, `dump text ${label.map}:${label.block}`);
  }
});

test('0xC8060 country/town-symbol inventory matches the JP ROM', { skip: !existsSync(jpRomPath) }, () => {
  const rom = readFileSync(jpRomPath);
  const inventory = loadTextMap('jp').countryTownSymbols;
  assert.ok(inventory, 'JP text map should record countryTownSymbols');
  assert.equal(inventory.id, 'jp-country-town-symbols');
  assert.equal(inventory.kind, 'country-town-symbols');
  assert.equal(inventory.status, 'located');
  assert.equal(inventory.offset, 0xC8060);
  assert.equal(inventory.stride, 5);
  assert.equal(inventory.pointerTable.offset, 0xC8060);
  assert.equal(inventory.pointerTable.count, 16);
  assert.equal(inventory.pointerTable.entrySize, 2);
  assert.equal(inventory.pointerTable.base, 0xC0000);
  assert.equal(inventory.maps.length, 16);
  assert.equal(inventory.records.length, 42);
  assert.equal(inventory.countryCount, 7);
  assert.equal(inventory.symbolCount, 35);
  assert.deepEqual(inventory.emptyMaps, [2, 5, 6, 7, 10]);

  const labels = new Map(inventory.records
    .filter((record) => record.type === 'country')
    .map((record) => [record.map, record.text]));
  assert.equal(labels.get(0), 'エスタミル');
  assert.equal(labels.get(1), 'エスタミル');
  assert.equal(labels.get(8), 'クリスタルシティ');
  assert.equal(labels.get(9), 'イスマス王国。');
  assert.equal(labels.get(11), 'タルミッタ王国');
  assert.equal(labels.get(12), 'サラマンダー王国。');
  assert.equal(labels.get(15), 'ローザリア。');
  for (const record of inventory.records) {
    if (record.type !== 'country') continue;
    assert.equal([...record.text].length, record.charCount, `map ${record.map} text length`);
    assert.equal(record.glyphPage, 0x100 + record.objName, `map ${record.map} glyph page`);
  }
  assert.equal(inventory.countryLabelDecode.status, 'decoded');
  assert.equal(inventory.countryLabelDecode.source, 'work/artifacts/rs1-worldmap-vram-fresh-20261208.bin');
  assert.equal(inventory.countryLabelDecode.stateFrame, 9769);
  assert.equal(inventory.countryLabelDecode.sourceSha256, '6326692b4457c7c8700bdf5e05de938473d9cfe5ed7868a19442df6d8d288838');
  assert.equal(inventory.countryLabelDecode.recordLabels, 7);
  assert.equal(inventory.countryLabelDecode.uniqueLabels, 6);

  const identities = inventory.townSymbolIdentities;
  assert.equal(identities.status, 'decoded');
  assert.equal(identities.pairs, 35);
  assert.equal(identities.uniqueLabels, 33);
  assert.equal(identities.sourceSha256, '6326692b4457c7c8700bdf5e05de938473d9cfe5ed7868a19442df6d8d288838');
  const identityBySymbol = new Map(identities.records.map((entry) => [`${entry.map}:${entry.index}`, entry]));
  assert.equal(identityBySymbol.size, 35);
  for (const record of inventory.records.filter((candidate) => candidate.type === 'symbol')) {
    const entry = identityBySymbol.get(`${record.map}:${record.index}`);
    assert.ok(entry, `symbol ${record.map}:${record.index} should have an identity`);
    assert.equal(typeof entry.identity, 'string');
    assert.ok(entry.identity.length > 0);
  }
  assert.equal(identityBySymbol.get('0:0').identity, 'メルビル');
  assert.equal(identityBySymbol.get('8:5').identity, 'バンパイア');
  assert.equal(identityBySymbol.get('11:1').identity, 'オイゲンシュタット');
  assert.equal(identityBySymbol.get('11:5').identity, 'テオドール');
  assert.equal(identityBySymbol.get('14:1').identity, 'オールドキャッスル');
  assert.equal(identityBySymbol.get('15:0').identity, 'クリスタルシティ');
  assert.equal(identityBySymbol.get('15:3').identity, 'イスマス');
  assert.equal(identityBySymbol.get('15:5').identity, 'エスタミル');

  assert.equal(typeof identities.labelPolicy, 'string');
  assert.match(identities.labelPolicy, /glyphText/);
  assert.equal(identities.glyphVariants, 1);
  assert.deepEqual(identities.glyphVariantKeys, ['3:1']);
  const variant31 = identityBySymbol.get('3:1');
  assert.equal(variant31.identity, 'ウェイプ');
  assert.equal(variant31.glyphText, 'ウェィプ');
  assert.match(variant31.glyphVariant, /0x1BA/);
  // 8:3 pairs with the どうくつ block (10 8F 8E 84); the page reads the last four
  // tiles as と(゛) う く つ, so there is no glyph/identity split to record.
  const symbol83 = identityBySymbol.get('8:3');
  assert.equal(symbol83.identity, 'どうくつ');
  assert.equal(symbol83.glyphText, undefined);
  assert.equal(symbol83.pairedRawHex, '108F8E84');
  for (const entry of identityBySymbol.values()) {
    const glyphText = entry.glyphText ?? entry.identity;
    assert.equal([...glyphText].length, entry.pairedRawHex.length / 2, `glyph count for ${entry.map}:${entry.index}`);
  }

  for (const entry of identityBySymbol.values()) {
    const pointer = rom.readUInt16LE(0xC8040 + entry.map * 2);
    let offset = 0xC0000 + pointer;
    let block = 0;
    let found = null;
    while (rom[offset] !== 0xFF) {
      if (block === entry.pairedBlock) {
        const raw = rom.subarray(offset + 4, offset + 14);
        const end = raw.indexOf(0xFF);
        found = raw.subarray(0, end < 0 ? raw.length : end).toString('hex').toUpperCase();
        break;
      }
      offset += 16;
      block += 1;
    }
    assert.equal(found, entry.pairedRawHex, `paired town block for symbol ${entry.map}:${entry.index}`);
  }

  const pointers = Array.from({ length: 16 }, (_, map) => rom.readUInt16LE(0xC8060 + map * 2));
  assert.deepEqual(pointers, inventory.maps.map((entry) => entry.pointer));

  const parsed = [];
  for (const [map, pointer] of pointers.entries()) {
    let offset = 0xC0000 + pointer;
    let index = 0;
    while (rom[offset] !== 0xFF) {
      parsed.push({ map, index, offset, raw: rom.subarray(offset, offset + 5) });
      index += 1;
      offset += 5;
    }
  }
  assert.equal(parsed.length, 42);
  assert.deepEqual(parsed.map((entry) => entry.offset), inventory.records.map((entry) => entry.offset));
  assert.deepEqual(
    parsed.map((entry) => entry.raw.toString('hex').toUpperCase()),
    inventory.records.map((entry) => entry.rawHex)
  );

  const countries = parsed.filter((entry) => entry.raw[0] === 0xFE);
  const symbols = parsed.filter((entry) => entry.raw[0] !== 0xFE);
  assert.equal(countries.length, 7);
  assert.equal(symbols.length, 35);

  const countryAt = (map) => countries.find((entry) => entry.map === map).raw.toString('hex').toUpperCase();
  assert.equal(countryAt(0), countryAt(1));
  assert.equal(countryAt(0), 'FE0509092C');
  assert.equal(countryAt(12), 'FE09080D00');

  // The old session log said every town symbol used ObjName 125 or 126. Map 4
  // has one at 127, so pin the actual distribution.
  const objNames = new Map();
  for (const entry of symbols) {
    objNames.set(entry.raw[4], (objNames.get(entry.raw[4]) ?? 0) + 1);
  }
  assert.deepEqual([...objNames.entries()].sort((a, b) => a[0] - b[0]), [[125, 24], [126, 10], [127, 1]]);
});

test('0xC8060 EN country/town-symbol inventory matches the EN ROM', { skip: !existsSync(enRomPath) }, () => {
  const rom = readFileSync(enRomPath);
  const inventory = loadTextMap('en').countryTownSymbols;
  assert.ok(inventory, 'EN text map should record countryTownSymbols');
  assert.equal(inventory.id, 'en-country-town-symbols');
  assert.equal(inventory.kind, 'country-town-symbols');
  assert.equal(inventory.status, 'located');
  assert.equal(inventory.offset, 0xC8060);
  assert.equal(inventory.stride, 5);
  assert.equal(inventory.pointerTable.offset, 0xC8060);
  assert.equal(inventory.pointerTable.count, 16);
  assert.equal(inventory.pointerTable.entrySize, 2);
  assert.equal(inventory.pointerTable.base, 0xC0000);
  assert.equal(inventory.maps.length, 16);
  assert.equal(inventory.records.length, 42);
  assert.equal(inventory.countryCount, 7);
  assert.equal(inventory.symbolCount, 35);
  assert.deepEqual(inventory.emptyMaps, [2, 5, 6, 7, 10]);

  const parsed = [];
  for (let map = 0; map < 16; map += 1) {
    let offset = 0xC0000 + rom.readUInt16LE(0xC8060 + map * 2);
    let index = 0;
    while (rom[offset] !== 0xFF) {
      parsed.push({ map, index, offset, raw: rom.subarray(offset, offset + 5) });
      index += 1;
      offset += 5;
    }
  }
  assert.equal(parsed.length, 42);
  assert.deepEqual(parsed.map((entry) => entry.offset), inventory.records.map((entry) => entry.offset));
  assert.deepEqual(
    parsed.map((entry) => entry.raw.toString('hex').toUpperCase()),
    inventory.records.map((entry) => entry.rawHex)
  );

  const jpInventory = loadTextMap('jp').countryTownSymbols;
  const jpRecords = new Map(jpInventory.records.map((record) => [`${record.map}:${record.index}`, record]));
  const symbols = inventory.records.filter((record) => record.type === 'symbol');
  assert.equal(symbols.length, 35);
  for (const record of symbols) {
    assert.equal(record.rawHex, jpRecords.get(`${record.map}:${record.index}`).rawHex, `symbol ${record.map}:${record.index}`);
  }
  const changed = inventory.records.filter((record) => record.rawHex !== jpRecords.get(`${record.map}:${record.index}`).rawHex);
  assert.deepEqual(changed.map((record) => `${record.map}:${record.index}`), ['0:2', '1:3', '8:7', '9:4', '11:6', '12:0', '15:6']);
  assert.ok(changed.every((record) => record.type === 'country'));

  assert.equal(inventory.countryLabelDecode.status, 'decoded');
  assert.equal(inventory.countryLabelDecode.sourceSha256, 'a6528ae8d107cf908d87e966563e3a955d6309bc3349d049c60fd64bfe3cc5fc');
  assert.equal(inventory.countryLabelDecode.renderSha256, '5e329af97db9d8cd22f15a93a69a9c9cc9d1a85a95487313c98ac48a031044c3');
  assert.equal(inventory.countryLabelDecode.recordLabels, 7);
  assert.equal(inventory.countryLabelDecode.uniqueLabels, 6);
  const labels = new Map(inventory.records.filter((record) => record.type === 'country').map((record) => [record.map, record.text]));
  assert.equal(labels.get(0), 'Bafal');
  assert.equal(labels.get(1), 'Bafal');
  assert.equal(labels.get(8), 'Frontier');
  assert.equal(labels.get(9), 'Kjaraht');
  assert.equal(labels.get(11), 'Knights Dominion');
  assert.equal(labels.get(12), 'Valhalland');
  assert.equal(labels.get(15), 'Rosalia');
  for (const record of inventory.records.filter((candidate) => candidate.type === 'country')) {
    assert.equal(typeof record.text, 'string');
    assert.ok(record.text.length > 0);
    assert.equal(record.glyphPage, 0x100 + record.objName);
  }
  // The EN glyphs are proportional: charCount is the number of 8x16 cells.
  assert.equal(inventory.records.find((record) => record.map === 12 && record.type === 'country').charCount, 7);
  assert.equal([...labels.get(12)].length, 10);
  assert.equal(inventory.records.find((record) => record.map === 0 && record.type === 'country').charCount, 4);
  assert.equal([...labels.get(0)].length, 5);

  const identities = inventory.townSymbolIdentities;
  assert.equal(identities.status, 'transferred');
  assert.equal(identities.pairs, 35);
  assert.equal(identities.records.length, 35);
  const identityKeys = new Set(identities.records.map((entry) => `${entry.map}:${entry.index}`));
  for (const record of symbols) assert.ok(identityKeys.has(`${record.map}:${record.index}`));

  assert.equal(inventory.comparisonToJp.pointersIdentical, 16);
  assert.equal(inventory.comparisonToJp.symbolRecordsIdentical, 35);
  assert.equal(inventory.comparisonToJp.countryRecordsChanged, 7);
  assert.equal(inventory.romProof.recordBytes, 42 * 5);
  assert.equal(inventory.romProof.pointerTableSha256, sha256(rom.subarray(0xC8060, 0xC8080)));
  assert.equal(inventory.romProof.recordsSha256, sha256(Buffer.concat(parsed.map((entry) => entry.raw))));

  const checked = checkCountryTownSymbols(inventory, rom.length, 'en');
  assert.deepEqual(checked.errors, []);
});

test('rs1-kana-kanji resolves the 108-slot area-name block', {
  skip: existsSync(jpRomPath) ? false : 'local JP ROM not present'
}, () => {
  const jp = loadTarget('jp', { rom: jpRomPath });
  const family = loadTextMap('jp').families.find((candidate) => candidate.id === 'jp-area-names');
  const glyphs = family.glyphs;
  assert.ok(glyphs, 'JP area family should have a glyph map');
  assert.equal(family.offset, 0xE6D40);
  assert.equal(family.stride, 8);
  assert.equal(family.slotCount, 108);
  assert.equal(Object.keys(glyphs.kana).length, 160);
  assert.equal(Object.keys(glyphs.digits).length, 10);
  assert.equal(Object.keys(glyphs.kanji).length, 105);
  assert.equal(glyphs.coverage.nonEmptySlots, 100);
  assert.equal(glyphs.coverage.unresolvedTokens, 0);

  const codec = getCodec('rs1-kana-kanji');
  const decodeSlot = (slot) => scanSlot(
    codec,
    jp.data.subarray(family.offset + slot * family.stride, family.offset + (slot + 1) * family.stride),
    glyphs
  );
  const text = (slot) => decodeSlot(slot).tokens.map((token) => token.text).join('');

  assert.equal(text(0), 'メルビル');
  assert.equal(text(0x01), '迷いの森');
  assert.equal(text(0x07), 'パイレーツコー…');
  assert.equal(text(0x1D), 'マラル湖');
  assert.equal(text(0x22), 'オイゲンシュタ…');
  assert.equal(text(0x27), 'オールドキャッ…');
  assert.equal(text(0x32), '水竜の神…');
  assert.equal(text(0x37), 'シルバーのどう…');
  assert.equal(text(0x3A), 'タラールぞくの…');
  assert.equal(text(0x45), '');
  assert.equal(text(0x58), '女戦士');
  assert.equal(text(0x60), '男');
  assert.equal(text(0x61), '女');
  assert.equal(text(0x6B), 'ばんぞく');

  const markerScan = decodeSlot(0x07);
  const marker = markerScan.tokens[markerScan.tokens.length - 1];
  assert.equal(marker.kind, 'marker');
  assert.equal(marker.resolved, true);
  assert.equal(marker.glyphKey, '0xF7');

  let unresolved = 0;
  for (let slot = 0; slot < family.slotCount; slot += 1) {
    for (const token of decodeSlot(slot).tokens) {
      if (token.resolved !== true) unresolved += 1;
    }
  }
  assert.equal(unresolved, 0);

  const result = verifyTextFamily(jp.data, family);
  assert.equal(result.ok, true, result.errors.map((error) => error.error).join('; '));
  assert.equal(result.proof.slots.nonEmpty, 100);
  assert.equal(result.proof.slots.full, 18);
  assert.equal(result.proof.glyphs.marker, 6);
  assert.equal(result.proof.glyphs.kanji, 36);
  assert.equal(result.proof.glyphsComplete, true);
  assert.equal(result.proof.unresolvedGlyphs, 0);
});

test('canonical charset matches every JP family glyph map', () => {
  const canonical = readJson(join(ROOT, 'data/jp', 'charset', 'rs1-kana-kanji.json'));
  const jp = loadTextMap('jp');

  assert.equal(canonical.schemaVersion, 1);
  assert.equal(canonical.id, 'rs1-kana-kanji');
  assert.equal(canonical.counts.kana, 160);
  assert.equal(canonical.counts.digits, 10);
  assert.equal(canonical.counts.kanji, 105);
  assert.equal(Object.keys(canonical.kana).length, 160);
  assert.equal(Object.keys(canonical.digits).length, 10);
  assert.equal(Object.keys(canonical.kanji).length, 105);

  // Every identity map key must be a single byte, and the digits must be exactly
  // 0x80-0x89 mapping to 0-9.
  for (const table of ['kana', 'digits', 'kanji']) {
    for (const key of Object.keys(canonical[table])) {
      assert.match(key, /^0x[0-9A-F]{2}$/, `${table} key ${key}`);
    }
  }
  const digitKeys = ['0x80', '0x81', '0x82', '0x83', '0x84', '0x85', '0x86', '0x87', '0x88', '0x89'];
  assert.deepEqual(Object.keys(canonical.digits).sort(), digitKeys.sort());
  digitKeys.forEach((key, index) => assert.equal(canonical.digits[key], String(index), key));

  // One character per code, and one code per character: an alias here would hide a
  // second tile behind the same glyph.
  const seen = new Map();
  for (const [key, char] of Object.entries(canonical.kana)) {
    assert.equal(seen.has(char), false, `kana ${char} is mapped twice (${seen.get(char)} and ${key})`);
    seen.set(char, key);
  }
  assert.equal(canonical.kana['0xF3'], undefined, '0xF3 is the unused duplicate of ヴ');
  assert.equal(canonical.kana['0x4D'], 'ヴ');

  // The family maps in data/jp/text.json keep their own usage evidence, but their
  // identity maps must not drift from this file.
  for (const id of ['jp-monster-names', 'jp-item-technique-names', 'jp-technique-names-80', 'jp-template-names', 'jp-area-names']) {
    const glyphs = jp.families.find((family) => family.id === id).glyphs;
    assert.ok(glyphs, `${id} should have a glyph map`);
    assert.deepEqual(glyphs.kana, canonical.kana, `${id} kana`);
    assert.deepEqual(glyphs.digits, canonical.digits, `${id} digits`);
    assert.deepEqual(glyphs.kanji, canonical.kanji, `${id} kanji`);
  }

  // The codes read from the live OBJ page must decode to the character that was
  // read there, straight through the codec.
  const codec = getCodec('rs1-kana-kanji');
  for (const [key, char] of Object.entries(canonical.verification.spotChecks)) {
    const byte = Number(key);
    const scan = scanSlot(codec, Buffer.from([byte, 0xFF]), canonical);
    assert.equal(scan.tokens.length, 1, key);
    assert.equal(scan.tokens[0].text, char, key);
    assert.equal(scan.tokens[0].resolved, true, key);
  }
});

test('real monster-name families round-trip byte-identically', {
  skip: existsSync(jpRomPath) ? false : 'local JP ROM not present'
}, () => {
  const jp = loadTarget('jp', { rom: jpRomPath });
  const jpFamily = loadTextMap('jp').families.find((family) => family.id === 'jp-monster-names');
  const jpResult = verifyTextFamily(jp.data, jpFamily);

  assert.equal(jpResult.ok, true, jpResult.errors.map((error) => error.error).join('; '));
  assert.equal(jpResult.proof.slots.nonEmpty, 192);
  assert.equal(jpResult.proof.slots.empty, 0);
  assert.equal(jpResult.proof.glyphs.kanji, 9);
  assert.equal(jpResult.proof.glyphsComplete, true);
  assert.equal(jpResult.proof.unresolvedGlyphs, 0);
  assert.equal(jpResult.proof.sourceSha256, '6809cfcdf845008aa5347e8620a8f6941121c72966b4251bc6efab28012b422e');
  assert.equal(jpResult.proof.encodedSha256, jpResult.proof.sourceSha256);

  if (!existsSync(enRomPath)) return;
  const en = loadTarget('en', { rom: enRomPath });
  const enFamily = loadTextMap('en').families.find((family) => family.id === 'en-monster-names');
  const enResult = verifyTextFamily(en.data, enFamily);

  assert.equal(enResult.ok, true, enResult.errors.map((error) => error.error).join('; '));
  assert.equal(enResult.proof.slots.nonEmpty, 192);
  assert.equal(enResult.proof.slots.empty, 0);
  assert.equal(enResult.proof.sourceSha256, '6dc95f1b08b9aab5e39fdca86f5cfa22c699bf476bb85eb8f66c8edf344425eb');
  assert.equal(enResult.proof.encodedSha256, enResult.proof.sourceSha256);

  const codec = getCodec('ddst-latin');
  const slotText = (slot) => scanSlot(
    codec,
    en.data.subarray(enFamily.offset + slot * enFamily.stride, enFamily.offset + (slot + 1) * enFamily.stride)
  ).tokens.map((token) => token.text).join('');
  assert.equal(slotText(0), 'Zombie');
  assert.equal(slotText(157), 'Imperial Soldier');
  assert.equal(slotText(186), 'Giant');

  const jpSlotHex = (slot) => jp.data
    .subarray(jpFamily.offset + slot * jpFamily.stride, jpFamily.offset + (slot + 1) * jpFamily.stride)
    .subarray(0, jpFamily.stride)
    .toString('hex')
    .replace(/ff+$/, '')
    .toUpperCase();
  assert.equal(jpSlotHex(0), '6BE872');
  assert.equal(jpSlotHex(157), '3F4E3F4D3F74');
  assert.equal(jpSlotHex(186), '3F323F33');
});

test('jp-town-blocks parses the 16 screen pointers and 65 blocks', {
  skip: existsSync(jpRomPath) ? false : 'local JP ROM not present'
}, () => {
  const jp = loadTarget('jp', { rom: jpRomPath });
  const family = loadTextMap('jp').families.find((candidate) => candidate.id === 'jp-town-blocks');
  assert.ok(family, 'JP town family should exist');
  assert.equal(family.kind, 'town-blocks');
  assert.equal(family.pointerTable.count, 16);

  const result = verifyTextFamily(jp.data, family);
  assert.equal(result.ok, true, result.errors.map((error) => error.error).join('; '));
  assert.equal(result.proof.blocks, 65);
  assert.equal(result.proof.eob, 16);
  assert.equal(result.proof.records, 81);
  assert.equal(result.proof.maps.length, 16);
  assert.equal(result.proof.conditions['0x01'], 19);
  assert.equal(result.proof.positions.maxH, 19);
  assert.equal(result.proof.positions.maxV, 23);
  assert.equal(result.proof.pointerTable.match, true);
  assert.equal(result.proof.sourceSha256, result.proof.encodedSha256);

  const codec = getCodec('rs1-town');
  const block = Buffer.from('0F011105B1B52AB5FFFFFFFFFFFF2C03', 'hex');
  const scan = scanSlot(codec, block.subarray(4, 14));
  assert.equal(scan.terminatorIndex, 4);
  assert.deepEqual(scan.tokens.map((token) => token.kind), ['base-unresolved', 'base-unresolved', 'dakuten', 'base-unresolved']);
  assert.deepEqual(encodeSlot(codec, scan.tokens, 10), block.subarray(4, 14));
});

test('en-town-blocks decodes the 65 labels from the two-line font page', {
  skip: existsSync(enRomPath) ? false : 'local EN ROM not present'
}, () => {
  const en = loadTarget('en', { rom: enRomPath });
  const family = loadTextMap('en').families.find((candidate) => candidate.id === 'en-town-blocks');
  assert.ok(family, 'EN town family should exist');
  assert.equal(family.codec, 'rs1-town-en');
  assert.equal(family.fontPage.status, 'decoded');
  assert.equal(Object.keys(family.fontPage.tiles).length, 29);
  assert.equal(Object.keys(family.fontPage.lowPairs).length, 57);
  assert.equal(family.labels.length, 65);
  assert.equal(family.fontPage.tiles['0x19A'], "'");
  assert.equal(family.fontPage.tiles['0x19B'], '.');
  assert.equal(family.fontPage.tiles['0x19C'], ' ');
  assert.equal(family.fontPage.lowPairs['0x05'].top, 'T');
  assert.equal(family.fontPage.lowPairs['0x05'].bottom, 'F');
  assert.equal(family.fontPage.lowPairs['0x06'].top, 'O');
  assert.equal(family.fontPage.lowPairs['0x06'].bottom, 'R');
  assert.equal(family.fontPage.lowPairs['0x1E'].top, 'S');
  assert.equal(family.fontPage.lowPairs['0x1E'].bottom, 'G');
  assert.equal(family.fontPage.lowPairs['0x38'].top, ' ');
  assert.equal(family.fontPage.lowPairs['0x38'].bottom, ' ');

  const result = verifyTextFamily(en.data, family);
  assert.equal(result.ok, true, result.errors.map((error) => error.error).join('; '));
  assert.equal(result.proof.blocks, 65);
  assert.equal(result.proof.eob, 16);
  assert.equal(result.proof.records, 81);
  assert.equal(result.proof.glyphsComplete, true);
  assert.equal(result.proof.unresolvedGlyphs, 0);
  assert.equal(result.proof.glyphs.pair, 95);
  assert.equal(result.proof.glyphs.base, 407);

  const labelAt = (map, block) => family.labels.find((label) => label.map === map && label.block === block);
  const expected = [
    [0, 0, 'MELVIR', ['MELVIR']],
    [0, 2, 'MAZEWOOD', ['MAZEWOOD']],
    [0, 4, 'BAYRE PLATEAU', ['BAYRE', 'PLATEAU']],
    [2, 1, 'PIRATE COAST', ['PIRATE', 'COAST']],
    [8, 0, 'JEWEL BEAST', ['JEWEL', 'BEAST']],
    [9, 0, 'TO FRONTIER', ['TO', 'FRONTIER']],
    [9, 3, 'COPPER PASS', ['COPPER', 'PASS']],
    [9, 5, "ASSASSINS' GUILD", ["ASSASSINS'", 'GUILD']],
    [11, 7, 'TO VALHALLAND', ['TO', 'VALHALLAND']],
    [13, 1, 'KAKLIM DESERT', ['KAKLIM', 'DESERT']],
    [14, 4, 'STEPPES OF GALESSA', ['STEPPES OF', 'GALESSA']],
    [15, 2, 'CRYSTAL CITY', ['CRYSTAL', 'CITY']],
    [15, 3, 'CRYSTAL LAKE', ['CRYSTAL', 'LAKE']]
  ];
  for (const [map, block, text, lines] of expected) {
    const label = labelAt(map, block);
    assert.ok(label, `label ${map}:${block} should exist`);
    assert.equal(label.text, text, `label ${map}:${block}`);
    assert.deepEqual(label.lines, lines, `label ${map}:${block} lines`);
  }

  const walk = [];
  for (let map = 0; map < 16; map += 1) {
    let offset = 0xC0000 + en.data.readUInt16LE(0xC8040 + map * 2);
    let block = 0;
    while (en.data[offset] !== 0xFF) {
      const raw = en.data.subarray(offset, offset + 16);
      let end = 4;
      while (end < 14 && raw[end] !== 0xFF) end += 1;
      walk.push({ map, block, offset, rawHex: raw.subarray(4, end).toString('hex').toUpperCase() });
      offset += 16;
      block += 1;
    }
  }
  assert.equal(walk.length, 65);
  assert.deepEqual(
    family.labels.map((label) => `${label.map}:${label.block}:${label.offset}:${label.rawHex}`),
    walk.map((entry) => `${entry.map}:${entry.block}:${entry.offset}:${entry.rawHex}`)
  );
  const labelByKey = new Map(family.labels.map((label) => [`${label.map}:${label.block}`, label]));
  for (const sample of family.proof.samples) {
    const label = labelByKey.get(`${sample.map}:${sample.index}`);
    assert.ok(label, `proof sample ${sample.map}:${sample.index} should have a label`);
    assert.equal(label.text, sample.text, `proof sample ${sample.map}:${sample.index}`);
    if (sample.lines) assert.deepEqual(label.lines, sample.lines, `proof sample ${sample.map}:${sample.index} lines`);
  }
});

test('bank-$1D script table decodes every entry to a boundary', {
  skip: existsSync(jpRomPath) ? false : 'local JP ROM not present'
}, () => {
  const jp = loadTarget('jp', { rom: jpRomPath });
  const spec = readJson(join(ROOT, 'data/jp', 'code', 'opcodes.json'));
  const poolTail = Number.parseInt(spec.scriptTable.poolTail, 16);
  const entries = scriptEntries(jp.data, spec.scriptTable, poolTail);
  assert.equal(entries.length, 13);

  let commands = 0;
  for (const entry of entries) {
    const decoded = scriptSegments(jp.data, entry.pointer, entry.end, null);
    assert.equal(decoded.problems.length, 0, `entry ${entry.id}: ${decoded.problems[0]?.reason ?? ''}`);
    const truncated = decoded.segments.filter((segment) => segment.truncated);
    assert.equal(truncated.length, 0, `entry ${entry.id}: ${truncated[0]?.truncated?.reason ?? ''}`);
    commands += decoded.segments
      .filter((segment) => segment.withinEntry)
      .reduce((total, segment) => total + segment.commands.length, 0);
  }
  assert.equal(commands, 1432);
});

test('every page-$13 operand resolves through the variable table', {
  skip: existsSync(jpRomPath) ? false : 'local JP ROM not present'
}, () => {
  const jp = loadTarget('jp', { rom: jpRomPath });
  const spec = readJson(join(ROOT, 'data/jp', 'code', 'opcodes.json'));
  const eventIndex = readJson(join(ROOT, 'data/jp', 'code', 'event-scripts.json'));
  const variables = readJson(join(ROOT, 'data/jp', 'code', 'script-variables.json'));
  const names = page13Names(variables);
  const { graphs, records, uniqueCommands } = collectScriptGraphs(jp.data, spec, eventIndex, names);
  assert.equal(graphs.length, 39);
  assert.equal(uniqueCommands.length, 3062);

  // A named field renders as its name; an unnamed one keeps *$13:XX / $13:XX.
  const forms = variables.fields.map((field) => ({
    offset: field.offset,
    operands: field.operands,
    name: field.name,
    match: new RegExp(field.name ? `\\b${field.name}\\b` : `\\*?\\$13:${field.offset.slice(2)}`, 'g'),
    hex: new RegExp(`\\*?\\$13:${field.offset.slice(2)}`)
  }));

  const seen = new Map();
  for (const record of records.values()) {
    const command = record.command;
    for (const form of forms) {
      const hits = command.text.match(form.match)?.length ?? 0;
      if (!hits) continue;
      assert.equal(
        form.name === null || !form.hex.test(command.text), true,
        `${form.offset} rendered as an offset: ${command.text}`
      );
      seen.set(form.offset, (seen.get(form.offset) ?? 0) + hits);
    }
  }

  for (const form of forms) {
    assert.equal(form.operands, seen.get(form.offset) ?? 0, `${form.offset} operand count drifted`);
  }
  assert.equal(seen.size, variables.fields.length);
  assert.equal([...seen.values()].reduce((total, count) => total + count, 0), variables.summary.operands);

  const built = buildScriptVariableTable({ data: jp.data, spec, eventIndex, prior: variables });
  assert.deepEqual(built.table, variables, 'tracked script-variables.json is current');
});

test('EN code index resolves the bank-20 continuation calls and the expanded partial-bank transfer', () => {
  const index = readJson(join(ROOT, 'data/en', 'code', 'index.json'));
  assert.equal(index.target, 'en');
  assert.equal(index.summary.routines, 1774);
  assert.equal(index.summary.callSites, 3192);
  assert.equal(index.summary.unresolved, 0);
  assert.equal(index.summary.resolvedToEntry, 3040);
  assert.equal(index.summary.resolvedInsideEntry, 25);
  assert.equal(index.summary.resolvedThroughTrampoline, 126);
  assert.equal(index.summary.crossBank, 366);
  assert.equal(index.transfer.reviewedEntryPoints.calls, 159);
  assert.deepEqual(index.transfer.reviewedEntryPoints.resolutions, {
    entry: 147, jumptable: 0, insideEntry: 7, trampoline: 5, runtime: 0, unresolved: 0
  });
  assert.equal(index.transfer.continuationEntryPoints.calls, 17);
  assert.deepEqual(index.transfer.continuationEntryPoints.resolutions, {
    entry: 17, jumptable: 0, insideEntry: 0, trampoline: 0, runtime: 0, unresolved: 0
  });
  const pending = index.calls.filter((call) => ['unindexed', 'no-instruction', 'outside-indexed-banks'].includes(call.resolution));
  assert.equal(pending.length, 0);
  const identical = index.entries.filter((entry) => entry.bodySource === 'byte-identical-body');
  assert.equal(identical.length, 775);
  assert.equal(index.transfer.identicalBodyEntryPoints.entries, 775);
  assert.deepEqual(index.transfer.identicalBodyEntryPoints.banks, [0, 1, 3]);
  assert.equal(index.transfer.independentEntryPoints.entries, 140);
  assert.deepEqual(index.transfer.independentEntryPoints.banks, [0, 1, 3, 32]);
  for (const entry of identical) {
    assert.equal(entry.evidenceStatus, 'confirmed', `${entry.id} evidence`);
    assert.equal(entry.partial, true, `${entry.id} partial`);
    assert.equal(entry.transferredFrom, entry.id.replace(/^en-/, 'jp-'), `${entry.id} origin`);
  }
  const independent = index.entries.filter((entry) => entry.bodySource === 'independent-decode');
  assert.equal(independent.length, 98);
  assert.deepEqual([...new Set(independent.map((entry) => entry.bank))].sort((a, b) => a - b), [0, 1, 3]);
  assert.deepEqual(
    Object.fromEntries([0, 1, 3].map((bank) => [bank, independent.filter((entry) => entry.bank === bank).length])),
    { 0: 26, 1: 34, 3: 38 }
  );
  const deeperDriver = index.entries.find((entry) => entry.id === 'en-b03-80d4');
  assert.equal(deeperDriver.bodySource, 'independent-decode');
  assert.deepEqual(deeperDriver.body, ['0x80D4', '0x820C']);
  assert.equal(deeperDriver.instructions, 119);
  assert.equal(deeperDriver.callees.length, 35);
  for (const entry of independent) {
    assert.equal(entry.partial, true, `${entry.id} partial`);
    assert.equal(entry.evidenceStatus, 'confirmed', `${entry.id} evidence`);
    assert.equal(entry.transferredFrom, undefined, `${entry.id} origin`);
  }
  for (const [from, op, target, resolution, entryId] of [
    ['0x01C486', 'JSR', '0x01CAA6', 'entry', 'en-b01-caa6'],
    ['0x01F2E2', 'JSR', '0x01F31D', 'entry', 'en-b01-f31d'],
    ['0x01F425', 'JSR', '0x01F428', 'inside-entry', 'en-b01-f425'],
    ['0x01F515', 'JSR', '0x01F9DE', 'entry', 'en-b01-f9de'],
    ['0x03833C', 'JSR', '0x038362', 'entry', 'en-b03-8362'],
    ['0x03B815', 'JSR', '0x03B83D', 'entry', 'en-b03-b83d'],
    ['0x03B833', 'JSR', '0x03B867', 'entry', 'en-b03-b867'],
    ['0x018011', 'JSR', '0x01C137', 'entry', 'en-b01-c137'],
    ['0x01BFFB', 'JSR', '0x0182E2', 'entry', 'en-b01-82e2'],
    ['0x01C15E', 'JSR', '0x01C164', 'inside-entry', 'en-b01-823b'],
    ['0x038304', 'JSL', '0x00800C', 'entry', 'en-b00-800c'],
    ['0x0380D5', 'JSR', '0x038B15', 'entry', 'en-b03-8b15'],
    ['0x038149', 'JSR', '0x038255', 'entry', 'en-b03-8255'],
    ['0x03820C', 'JML', '0x009842', 'entry', 'en-b00-9842']
  ]) {
    const call = index.calls.find((candidate) => candidate.from === from);
    assert.ok(call, `missing independent-entry call from ${from}`);
    assert.equal(call.op, op);
    assert.equal(call.target, target);
    assert.equal(call.resolution, resolution);
    assert.equal(call.entryId, entryId);
  }
  for (const site of ['0x00A524', '0x00B5BC', '0x00B5C9', '0x00B5CC', '0x00D7EA', '0x03BC1D', '0x03BC29']) {
    assert.equal(index.calls.some((call) => call.from === site), false, `${site} should not be a live EN call site`);
  }

  const ae35 = index.entries.find((entry) => entry.id === 'en-b01-ae35');
  assert.equal(ae35.transferredFrom, 'jp-b01-ae35');
  assert.equal(ae35.bodySource, 'byte-identical-body');
  assert.equal(ae35.instructions, 23);
  const ae35Call = index.calls.find((call) => call.from === '0x01AE49');
  assert.equal(ae35Call.target, '0x00A943');
  assert.equal(ae35Call.resolution, 'entry');
  assert.equal(ae35Call.entryId, 'en-b01-a943');
  const slotCall = index.calls.find((call) => call.from === '0x009996');
  assert.equal(slotCall.target, '0x008006');
  assert.equal(slotCall.resolution, 'trampoline');
  assert.equal(slotCall.entryId, 'en-b00-8312');
  assert.equal(slotCall.through, 'en-b00-8006');
  for (const [bank, routines, stubs, callSites, crossBankCalls, instructionCount] of [
    [0, 560, 45, 1065, 59, 11729],
    [1, 257, 4, 554, 25, 11144],
    [3, 128, 12, 252, 83, 3794]
  ]) {
    const row = index.banks.find((candidate) => candidate.bank === bank);
    assert.equal(row.routines, routines, `bank ${bank} routines`);
    assert.equal(row.stubs, stubs, `bank ${bank} stubs`);
    assert.equal(row.callSites, callSites, `bank ${bank} call sites`);
    assert.equal(row.crossBankCalls, crossBankCalls, `bank ${bank} cross-bank calls`);
    assert.equal(row.instructionCount, instructionCount, `bank ${bank} instructions`);
    assert.equal(row.partial, true, `bank ${bank} partial`);
    assert.equal(row.unresolvedCalls, 0, `bank ${bank} unresolved`);
  }
  const uncoveredGapChecks = [
    ['en-b01-82e2', 71, 18],
    ['en-b01-bff4', 29, 11],
    ['en-b01-c137', 22, 1],
    ['en-b03-821a', 2, 0],
    ['en-b03-8301', 1, 0],
    ['en-b03-8304', 10, 1]
  ];
  for (const [id, instructionCount, calleeCount] of uncoveredGapChecks) {
    const entry = index.entries.find((candidate) => candidate.id === id);
    assert.ok(entry, `missing uncovered-gap entry ${id}`);
    assert.equal(entry.bodySource, 'independent-decode', `${id} bodySource`);
    assert.equal(entry.instructions, instructionCount, `${id} instructions`);
    assert.equal(entry.callees.length, calleeCount, `${id} callees`);
  }
  const helper82e2 = index.entries.find((entry) => entry.id === 'en-b01-82e2');
  assert.deepEqual(helper82e2.callers, [{ from: '0x01BFFB', fromBank: 1, op: 'JSR' }]);
  assert.equal(index.entries.find((entry) => entry.id === 'en-b03-8301').stub, true);
  assert.equal(index.calls.filter((call) => call.from === '0x018311').length, 1);
  const wrapperCallers = new Map([
    ['en-b00-ff00', ['0x00C637']],
    ['en-b00-ff10', ['0x00A0D7', '0x00B991', '0x00B9AA']],
    ['en-b00-ff20', ['0x00AFD5']]
  ]);
  for (const [id, callers] of wrapperCallers) {
    const entry = index.entries.find((candidate) => candidate.id === id);
    assert.ok(entry, `missing wrapper ${id}`);
    assert.equal(entry.bodySource, 'entry-point-continuation');
    assert.equal(entry.partial, true);
    assert.equal(entry.instructions, 3);
    assert.deepEqual(entry.callers.map((caller) => caller.from).sort(), [...callers].sort());
    for (const from of callers) {
      const call = index.calls.find((candidate) => candidate.from === from);
      assert.ok(call, `missing wrapper call from ${from}`);
      assert.equal(call.target, `0x00${entry.address.slice(2)}`);
      assert.equal(call.resolution, 'entry');
      assert.equal(call.entryId, id);
    }
  }
  for (const [from, target, resolution, entryId, through] of [
    ['0x00A05D', '0x208350', 'entry', 'en-b20-8350', null],
    ['0x038A71', '0x038CE8', 'entry', 'en-b03-8ce8', null],
    ['0x038A9A', '0x00983C', 'trampoline', 'en-b00-944a', 'en-b00-983c'],
    ['0x038AB3', '0x008024', 'trampoline', 'en-b00-897b', 'en-b00-8024'],
    ['0x038ACF', '0x008003', 'trampoline', 'en-b00-88f3', 'en-b00-8003'],
    ['0x00A163', '0x00A3E4', 'inside-entry', 'en-b00-a3d3', null]
  ]) {
    const call = index.calls.find((candidate) => candidate.from === from);
    assert.ok(call, `missing reviewed-body call from ${from}`);
    assert.equal(call.target, target);
    assert.equal(call.resolution, resolution);
    assert.equal(call.entryId, entryId);
    if (through) assert.equal(call.through, through);
    else assert.equal(call.through, undefined);
  }

  const continuationEntryCalls = [
    ['0x00BEA8', 'JSR', '0x00C744', 'en-b00-c744'],
    ['0x00BEB3', 'JSR', '0x00A334', 'en-b00-a334'],
    ['0x00BEC2', 'JSR', '0x00C744', 'en-b00-c744'],
    ['0x00BECD', 'JSR', '0x00A334', 'en-b00-a334'],
    ['0x00C6E0', 'JSR', '0x008C97', 'en-b00-8c97'],
    ['0x00C6F5', 'JSR', '0x00986D', 'en-b00-986d'],
    ['0x00C6F9', 'JSR', '0x009FC1', 'en-b00-9fc1'],
    ['0x00C6FC', 'JSR', '0x00C708', 'en-b00-c708'],
    ['0x00C6FF', 'JSR', '0x00CA0B', 'en-b00-ca0b'],
    ['0x00C702', 'JSR', '0x00A334', 'en-b00-a334'],
    ['0x00FF00', 'JSL', '0x208240', 'en-b20-8240'],
    ['0x00FF04', 'JSR', '0x00A334', 'en-b00-a334'],
    ['0x00FF10', 'JSL', '0x208410', 'en-b20-8410'],
    ['0x00FF14', 'JSR', '0x00A334', 'en-b00-a334'],
    ['0x00FF20', 'JSL', '0x208240', 'en-b20-8240'],
    ['0x00FF24', 'JSR', '0x00A16B', 'en-b00-a16b'],
    ['0x00FF44', 'JSR', '0x00A334', 'en-b00-a334']
  ];
  for (const [from, op, target, entryId] of continuationEntryCalls) {
    const call = index.calls.find((candidate) => candidate.from === from);
    assert.ok(call, `missing continuation-entry call at ${from}`);
    assert.equal(call.op, op);
    assert.equal(call.target, target);
    assert.equal(call.resolution, 'entry');
    assert.equal(call.entryId, entryId);
  }

  const continuationCalls = [
    ['0x20848B', '0x00BEA8', 'en-b00-bea8'],
    ['0x20848F', '0x00BEAD', 'en-b00-bead'],
    ['0x208FED', '0x00BEC2', 'en-b00-bec2'],
    ['0x208FF1', '0x00BEC7', 'en-b00-bec7'],
    ['0x208CF7', '0x00C6E0', 'en-b00-c6e0'],
    ['0x208CFB', '0x00C6F0', 'en-b00-c6f0'],
    ['0x208E80', '0x00CAC5', 'en-b00-cac5'],
    ['0x20910E', '0x00ED92', 'en-b00-ed92'],
    ['0x209142', '0x00ED96', 'en-b00-ed96'],
    ['0x209112', '0x00EDBB', 'en-b00-edbb'],
    ['0x208DA4', '0x00FF30', 'en-b00-ff30'],
    ['0x208DD0', '0x038000', 'en-b03-8000'],
    ['0x208DD5', '0x038009', 'en-b03-8009'],
    ['0x208DDA', '0x038012', 'en-b03-8012'],
    ['0x208F37', '0x03BC2C', 'en-b03-bc2c'],
    ['0x208F06', '0x03BC3C', 'en-b03-bc3c']
  ];
  for (const [from, target, entryId] of continuationCalls) {
    const call = index.calls.find((candidate) => candidate.from === from);
    assert.ok(call, `missing bank-20 continuation call from ${from}`);
    assert.equal(call.target, target);
    assert.equal(call.resolution, 'entry');
    assert.equal(call.entryId, entryId);
    const entry = index.entries.find((candidate) => candidate.id === entryId);
    assert.equal(entry?.bodySource, 'entry-point-continuation', `${entryId} is not a continuation entry`);
    assert.ok(entry.callers.some((caller) => caller.from === from), `${entryId} is missing its caller ${from}`);
  }

  const cases = [
    {
      id: 'en-b00-88f3',
      from: '0x02BCB8',
      target: '0x008003',
      resolution: 'trampoline',
      through: 'en-b00-8003'
    },
    {
      id: 'en-b00-9432',
      from: '0x02C275',
      target: '0x009827',
      resolution: 'trampoline',
      through: 'en-b00-9800'
    },
    {
      id: 'en-b03-b800',
      from: '0x09F50B',
      target: '0x03B800',
      resolution: 'entry',
      through: null
    }
  ];

  for (const expected of cases) {
    const entry = index.entries.find((candidate) => candidate.id === expected.id);
    assert.ok(entry, `missing ${expected.id}`);
    assert.equal(entry.partial, true, `${expected.id} should be a partial transfer`);
    assert.equal(entry.transferredFrom, expected.id.replace(/^en-/, 'jp-'));

    const call = index.calls.find((candidate) => candidate.from === expected.from && candidate.entryId === expected.id);
    assert.ok(call, `missing call ${expected.from} -> ${expected.id}`);
    assert.equal(call.target, expected.target);
    assert.equal(call.resolution, expected.resolution);
    if (expected.through) assert.equal(call.through, expected.through);
  }
});

test('JP code index records bank 25 as a data-only row', () => {
  const index = readJson(join(ROOT, 'data/jp', 'code', 'index.json'));
  assert.equal(index.summary.banks, index.banks.length);
  assert.deepEqual(index.banks.filter((bank) => bank.dataOnly).map((bank) => bank.bank), [25]);

  const bank = index.banks.find((candidate) => candidate.bank === 25);
  assert.ok(bank, 'bank 25 row is missing');
  assert.equal(bank.cpuBank, '0x19');
  assert.equal(bank.routines, 0);
  assert.equal(bank.callSites, 0);
  assert.deepEqual(
    bank.dataStructures.map((entry) => entry.split(':')[0]),
    ['0xC8040-0xC805F', '0xC8060-0xC807F', '0xC80D0-0xC85DF']
  );

  // The row must describe the mapped text families, not a parallel guess.
  const text = readJson(join(ROOT, 'data/jp', 'text.json'));
  const town = text.families.find((family) => family.id === 'jp-town-blocks');
  const symbols = text.countryTownSymbols;
  assert.ok(town && symbols);
  assert.equal(town.pointerTable.offsetHex, '0xC8040');
  assert.equal(town.pointerTable.count, 16);
  assert.equal(town.blockPool.startHex, '0xC80D0');
  assert.equal(town.blockPool.endHex, '0xC85E0');
  assert.equal(town.proof.blocks, 65);
  assert.equal(town.proof.eob, 16);
  assert.equal(symbols.pointerTable.offsetHex, '0xC8060');
  assert.equal(symbols.pointerTable.count, 16);
  assert.equal(symbols.records.length, 42);
});

test('party records pin the packed sex/handedness byte at +$0B', () => {
  const records = [0, 1, 2, 3];
  const baseOffset = 0x0B;
  const stride = 0x80;

  for (const target of ['jp', 'en']) {
    const map = readJson(join(ROOT, `data/${target}`, 'ram-map.json'));
    assert.equal(map.target, target);

    const rows = map.entries.filter((entry) => entry.id.endsWith('_sex_hand'));
    assert.deepEqual(
      rows.map((entry) => entry.id),
      records.map((record) => `party_record${record}_sex_hand`)
    );

    for (const record of records) {
      const index = map.entries.findIndex((entry) => entry.id === `party_record${record}_sex_hand`);
      assert.ok(index > 0, `${target} record ${record} sex/handedness row is missing`);

      const entry = map.entries[index];
      const offset = baseOffset + record * stride;
      assert.equal(entry.wramOffset, offset);
      assert.equal(entry.cpuAddress, `0x7E${offset.toString(16).toUpperCase().padStart(4, '0')}`);
      assert.equal(entry.width, 1);
      assert.equal(entry.kind, 'map');
      assert.equal(entry.evidenceStatus, 'confirmed');
      assert.match(entry.name, /packed sex\/handedness/);

      // The row must sit in the same record as its character-id row, one byte later.
      const neighbour = map.entries[index - 1];
      assert.equal(neighbour.id, `party_record${record}_character_id`);
      assert.equal(entry.wramOffset - neighbour.wramOffset, 1);

      // Confirmed status rests on the two status-screen reads, not on the table.
      assert.ok(Array.isArray(entry.verifiedBy) && entry.verifiedBy.length > 0);
      assert.ok(entry.codeRefs?.some((ref) => ref.startsWith('0x00ABC4')), `${target} ${entry.id} lost the first reader`);
      assert.ok(entry.codeRefs?.some((ref) => ref.startsWith('0x00ABF7')), `${target} ${entry.id} lost the second reader`);
    }
  }
});

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test, { after } from 'node:test';
import { findPlaceholderTokens, runDump } from '../commands/dump.mjs';
import { PATHS } from '../lib/io.mjs';
import { getCodec, townLabelLines } from '../lib/text.mjs';

const work = mkdtempSync(join(tmpdir(), 'rs1-en-dump-guard-'));
after(() => rmSync(work, { recursive: true, force: true }));

// CI sets EN_DUMP_GUARD_OUT to a workspace path so a failed guard can upload
// the generated dump. Local runs stay in the temporary work directory.
const outputRoot = process.env.EN_DUMP_GUARD_OUT
  ? resolve(PATHS.root, process.env.EN_DUMP_GUARD_OUT)
  : work;

const textMap = JSON.parse(readFileSync(join(PATHS.root, 'data/en', 'text.json'), 'utf8'));
const townFamily = textMap.families.find((family) => family.id === 'en-town-blocks');
const lowPairs = townFamily.fontPage.lowPairs;
const pairCodes = Object.keys(lowPairs)
  .map((key) => Number.parseInt(key, 16))
  .sort((a, b) => a - b);
// 0x00 is the string EOT, so it cannot occur inside a block. The codec test
// below covers that entry directly; the ROM fixture carries the other 56.
const printablePairs = pairCodes.filter((code) => code !== 0x00);

// A 1.5 MiB LoROM with the EN family offsets populated by a few known names.
// It is synthetic: no bytes are copied from the commercial ROM. The item slot
// exercises the digit row and the le/ll/in ligatures so the guard covers the
// glyphs that previously decoded as placeholders.
function makeSyntheticEnRom({ item0 = [0x9B, 0xA4, 0xB3, 0xAC, 0xA8, 0xB5] } = {}) {
  const rom = Buffer.alloc(0x180000, 0);
  const title = Buffer.from('ROMANCING SAGA'.padEnd(21, ' '), 'ascii');
  title.copy(rom, 0x7FC0);
  rom[0x7FD5] = 0x20; // LoROM
  rom[0x7FD6] = 0x02; // ROM + RAM + SRAM
  rom[0x7FD7] = 0x0B;
  rom[0x7FD8] = 0x03;
  rom[0x7FD9] = 0x01; // North America
  rom[0x7FDA] = 0x33;
  rom[0x7FDB] = 0x01;
  rom.writeUInt16LE(0x8000, 0x7FEA); // native NMI
  rom.writeUInt16LE(0x8000, 0x7FEE); // native IRQ
  rom.writeUInt16LE(0x8000, 0x7FFC); // reset
  rom.fill(0, 0x7FDC, 0x7FE0);

  let sum = 0;
  for (const byte of rom) sum = (sum + byte) & 0xFFFF;
  rom.writeUInt16LE(sum, 0x7FDE);
  rom.writeUInt16LE((~sum) & 0xFFFF, 0x7FDC);

  const writeName = (offset, bytes) => {
    for (let i = 0; i < bytes.length; i += 1) rom[offset + i] = bytes[i];
  };

  writeName(0x108000, item0); // Rapier, or an unknown byte in the dirty fixture
  writeName(0x1082A0, [0x92, 0xB7, 0xA8, 0xB0, 0xD1, 0xC2, 0xC0]); // Item 42
  writeName(0x108520, [0x92, 0xB1, 0xB7, 0xA8, 0xD8, 0xAC, 0xAA, 0xA8, 0xB1, 0xA6, 0xA8, 0xD1, 0x8B, 0xB2, 0xB2, 0xAE]); // Intelligence Book
  writeName(0x1094E0, [0x92, 0xD8, 0xB8, 0xB6, 0xB2, 0xB5, 0xBC, 0xD1, 0x95, 0xAC, 0xAA, 0xAB, 0xB7, 0xB1, 0xDC, 0xAA]); // Illusory Lightning
  writeName(0x10A400, [0xA3, 0xB2, 0xB0, 0xA5, 0xAC, 0xA8]); // Zombie

  // Map 0 has a single-line label. Map 1 uses pair codes 0x05 and 0x06 plus
  // high tiles to draw TO over FRONTIER. Map 2 carries one block per printable
  // pair code, so every low code is exercised through the real dump path.
  const pairStart = 0xC8110;
  const pairEnd = pairStart + printablePairs.length * 16;
  rom.fill(0xFF, 0xC80D0, pairEnd + 1);
  rom.writeUInt16LE(0x80D0, 0xC8040);
  rom.writeUInt16LE(0x80F0, 0xC8042);
  rom.writeUInt16LE(pairStart - 0xC0000, 0xC8044);
  for (let map = 3; map < 16; map += 1) rom.writeUInt16LE(pairEnd - 0xC0000, 0xC8040 + map * 2);

  const block = 0xC80D0;
  rom[block + 0] = 0x01;
  rom[block + 1] = 0x01;
  rom[block + 2] = 0x00;
  rom[block + 3] = 0x00;
  const label = [0x8C, 0x84, 0x8B, 0x95, 0x88, 0x91]; // MELVIR
  for (let i = 0; i < 10; i += 1) rom[block + 4 + i] = i < label.length ? label[i] : 0xFF;
  rom[block + 14] = 0x00;
  rom[block + 15] = 0x00;
  rom[0xC80E0] = 0xFF;

  const twoLine = 0xC80F0;
  rom[twoLine + 0] = 0x01;
  rom[twoLine + 1] = 0x02;
  rom[twoLine + 2] = 0x00;
  rom[twoLine + 3] = 0x00;
  const pairLabel = [0x05, 0x06, 0x8E, 0x8D, 0x93, 0x88, 0x84, 0x91]; // TO / FRONTIER
  for (let i = 0; i < 10; i += 1) rom[twoLine + 4 + i] = i < pairLabel.length ? pairLabel[i] : 0xFF;
  rom[twoLine + 14] = 0x00;
  rom[twoLine + 15] = 0x00;
  rom[0xC8100] = 0xFF;

  printablePairs.forEach((code, index) => {
    const offset = pairStart + index * 16;
    rom[offset + 0] = 0x01;
    rom[offset + 1] = 0x01;
    rom[offset + 2] = 0x00;
    rom[offset + 3] = 0x00;
    rom[offset + 4] = code;
    // 0x38 is space/space. Add one high tile so the label still has text.
    if (code === 0x38) rom[offset + 5] = 0x93;
  });
  rom[pairEnd] = 0xFF;

  return rom;
}

test('EN dump guard passes a clean synthetic dump', () => {
  const romPath = join(work, 'clean.sfc');
  writeFileSync(romPath, makeSyntheticEnRom());
  const outDir = join(outputRoot, 'clean-dump');
  const result = runDump(['en'], { rom: romPath, outDir, json: true });

  assert.equal(result.ok, true, result.results[0]?.errors?.join('; ') ?? 'EN dump failed');
  const files = result.results[0].files;
  assert.ok(files.length > 0);
  for (const path of files) {
    const hits = findPlaceholderTokens(readFileSync(path, 'utf8').split(/\r?\n/));
    assert.deepEqual(hits, [], `${path} contains ${hits[0]?.tokens?.join(', ') ?? 'a placeholder'}`);
  }
  const items = readFileSync(join(outDir, 'en-item-technique-names.txt'), 'utf8');
  assert.match(items, /Rapier/);
  assert.match(items, /Item 42/);
  assert.match(items, /Intelligence Book/);
  assert.match(items, /Illusory Lightning/);

  const towns = readFileSync(join(outDir, 'en-town-blocks.txt'), 'utf8');
  assert.match(towns, /TO \/ FRONTIER/);

  const rows = towns.split(/\r?\n/).filter((line) => /^\s*2\s+\d+\s+0x/.test(line));
  assert.equal(rows.length, printablePairs.length);
  printablePairs.forEach((code, index) => {
    const key = `0x${code.toString(16).toUpperCase().padStart(2, '0')}`;
    const pair = lowPairs[key];
    const tokens = [{ kind: 'pair', top: pair.top, bottom: pair.bottom, text: pair.bottom }];
    if (code === 0x38) tokens.push({ kind: 'base', text: 'T' });
    const label = townLabelLines(tokens);
    const expected = label.lines.length > 1 ? label.lines.join(' / ') : label.text;
    assert.ok(rows[index].endsWith(expected), `${key} expected "${expected}" in ${rows[index]}`);
  });

  const symbols = readFileSync(join(outDir, 'en-country-town-symbols.txt'), 'utf8');
  assert.match(symbols, /7 country strings, 35 town symbols/);
  assert.match(symbols, /Bafal/);
  assert.match(symbols, /Rosalia/);
});

test('EN dump guard rejects a placeholder line', () => {
  const romPath = join(work, 'dirty.sfc');
  writeFileSync(romPath, makeSyntheticEnRom({ item0: [0x01] }));
  const outDir = join(outputRoot, 'dirty-dump');
  const result = runDump(['en'], { rom: romPath, outDir, json: true });

  assert.equal(result.ok, false);
  const errors = result.results[0].errors.join('\n');
  assert.match(errors, /en-item-technique-names\.txt:\d+ contains \{01\}/);
  assert.match(readFileSync(join(outDir, 'en-item-technique-names.txt'), 'utf8'), /\{01\}/);
});

test('EN town codec resolves every low-pair entry', () => {
  const codec = getCodec('rs1-town-en');
  assert.ok(codec);
  assert.equal(codec.eot, 0x00);
  assert.equal(pairCodes.length, 57);
  assert.equal(printablePairs.length, 56);

  for (const code of pairCodes) {
    const key = `0x${code.toString(16).toUpperCase().padStart(2, '0')}`;
    const pair = lowPairs[key];
    const { token } = codec.readToken(Buffer.from([code]), 0, townFamily.fontPage);
    assert.equal(token.kind, 'pair', key);
    assert.equal(token.resolved, true, key);
    assert.equal(token.lowCode, key);
    assert.equal(token.top, pair.top, key);
    assert.equal(token.bottom, pair.bottom, key);
    assert.equal(token.text, pair.bottom, key);
  }
});

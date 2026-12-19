import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { OPCODES, OPCODE_BY_OP } from '../lib/display-object-spec.mjs';
import {
  decodeDisplayObjects,
  renderDisplayObjectsAsm,
  renderObjectAsm,
  validateDisplayObjectsIndex
} from '../lib/display-object.mjs';
import { PATHS, readJson } from '../lib/io.mjs';
import { runObjects } from '../commands/objects.mjs';

const CLI = join(PATHS.src, 'cli.mjs');
const jpRomPath = join(PATHS.roms, 'romancing-saga-jp.sfc');
const objectsIndexPath = join(PATHS.dbJp, 'code', 'display-objects.json');
const hasRom = existsSync(jpRomPath);

function runCli(args) {
  return spawnSync(process.execPath, [CLI, 'objects', ...args], {
    cwd: PATHS.root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' }
  });
}

function referenceRows() {
  const ref = readFileSync(join(PATHS.references, 'rs1-bank02-display-object-opcodes.md'), 'utf8');
  const lines = ref.split(/\r?\n/);
  let inTable = false;
  const rows = [];
  for (const line of lines) {
    if (line.startsWith('### Opcode table:')) { inTable = true; continue; }
    if (inTable && (line.startsWith('## ') || line.startsWith('### '))) { inTable = false; continue; }
    if (!inTable || !line.startsWith('|')) continue;
    if (line.startsWith('| ---') || line.includes('| Opcode(s) |')) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells.length < 4) continue;
    const [opCell, handlerCell, widthCell, nameCell] = cells;
    const ops = [];
    for (const match of opCell.matchAll(/\$([0-9A-F]{2})(?:-\$([0-9A-F]{2}))?/g)) {
      const first = Number.parseInt(match[1], 16);
      const last = match[2] ? Number.parseInt(match[2], 16) : first;
      for (let value = first; value <= last; value += 1) ops.push(value);
    }
    if (ops.length === 0) continue;
    const handler = handlerCell.replaceAll('`', '').match(/\$[0-9A-F]{2}:[0-9A-F]{4}/)[0];
    const widthText = widthCell.replaceAll('`', '').trim();
    const width = /^\d/.test(widthText) ? Number.parseInt(widthText, 10) : 1;
    const name = nameCell.replaceAll('`', '').trim();
    for (const op of ops) rows.push({ op, handler, width, name });
  }
  rows.sort((a, b) => a.op - b.op);
  return rows;
}

test('display-object spec matches the bank-2 opcode reference and control-flow classes', () => {
  const rows = referenceRows();
  assert.equal(rows.length, 256, 'reference parses 256 opcodes');
  assert.equal(OPCODES.length, 256);
  for (let op = 0; op < 256; op += 1) {
    const expected = rows[op];
    const entry = OPCODE_BY_OP.get(op);
    assert.ok(entry, `opcode ${op} missing from spec`);
    assert.equal(entry.handler, expected.handler, `opcode ${op} handler`);
    assert.equal(entry.width, expected.width, `opcode ${op} width`);
    assert.equal(entry.name, expected.name, `opcode ${op} name`);
  }
  const flows = new Map();
  for (const entry of OPCODES) if (entry.flow) flows.set(entry.op, entry.flow);
  assert.deepEqual([...flows.entries()].sort((a, b) => a[0] - b[0]), [
    [0x3B, 'spawn'], [0x3F, 'spawn'], [0x40, 'spawn'], [0x41, 'spawn'], [0x42, 'spawn'], [0x43, 'spawn'],
    [0x44, 'gate'], [0xD0, 'spawn'], [0xD1, 'spawn'], [0xD2, 'spawn'], [0xD3, 'spawn'],
    [0xF0, 'call'], [0xF1, 'return'], [0xF4, 'repeat-start'], [0xF5, 'repeat-end'], [0xF6, 'loop-frame'],
    [0xF7, 'loop-tail'], [0xF8, 'wait'], [0xF9, 'jump'], [0xFA, 'subcall'], [0xFB, 'subreturn'],
    [0xFC, 'wait'], [0xFE, 'spawn'], [0xFF, 'end']
  ]);
});

test('tracked display-object index is current and valid', () => {
  const index = readJson(objectsIndexPath);
  const result = validateDisplayObjectsIndex(index);
  assert.deepEqual(result.errors, []);
  assert.equal(index.entries.length, 257);
  assert.equal(index.streams.length, 544);
  const summary = index.summary;
  assert.equal(summary.entries, 256);
  assert.equal(summary.extraEntries, 1);
  assert.equal(summary.distinctPointers, 252);
  assert.equal(summary.duplicatePointers, 5);
  assert.equal(summary.roots, 257);
  assert.equal(summary.targets, 287);
  assert.equal(summary.streams, 544);
  assert.equal(summary.tokens, 11809);
  assert.equal(summary.instructions, 4943);
  assert.equal(summary.coveredBytes, 11046);
  assert.equal(summary.holeBytes, 215);
  assert.equal(summary.holes, 14);
  assert.equal(summary.coveragePercent, 98.09);
  assert.equal(summary.conflicts, 0);
  assert.equal(summary.overlappingBytes, 0);
  assert.equal(summary.outOfBankTargets, 0);
  assert.deepEqual(summary.ends, { free: 454, 'return-top': 69, 'loop-tail': 21 });
  assert.deepEqual(summary.rootEnds, { free: 257 });
  assert.deepEqual(summary.sources, { table: 256, extra: 1, call: 69, gate: 32, spawn: 165, jump: 21 });
  assert.equal(Object.keys(summary.opCounts).length, 69);
  assert.equal(summary.opCounts['0x7D'], 1131);
  assert.equal(summary.opCounts['0xF0'], 554);
  assert.equal(summary.opCounts['0xFF'], 454);
  assert.equal(summary.opCounts['0x3F'], 41);

  assert.equal(index.table.extraWord.value, '0xFE90');
  assert.equal(index.table.extraWord.id, '$100');
  assert.equal(index.table.minPointer, '0xD2FA');
  assert.equal(index.table.maxPointer, '0xFE9E');
  assert.equal(index.entries[0].id, '$00');
  assert.equal(index.entries[0].start, '0xFB9A');
  assert.equal(index.entries[0].label, 'obj_00');
  assert.deepEqual(index.entries[256], { id: '$100', start: '0xFE90', label: 'obj_100' });
  assert.deepEqual(index.table.duplicatePointers, [
    { pointer: '0xD3D5', ids: ['$18', '$F9'] },
    { pointer: '0xD3E4', ids: ['$19', '$FA'] },
    { pointer: '0xF644', ids: ['$AA', '$FB'] },
    { pointer: '0xFA3C', ids: ['$D2', '$D3'] },
    { pointer: '0xFB9A', ids: ['$00', '$AF'] }
  ]);
  assert.equal(index.pool.bytes, 11261);
  assert.equal(index.pool.cpuStart, '0x1E:D2FA');
  assert.equal(index.pool.cpuEnd, '0x1E:FEF7');
  assert.deepEqual(index.holes.map((hole) => `${hole.start}-${hole.end}`), [
    '0xD380-0xD395', '0xD3DE-0xD3E4', '0xDBA7-0xDBB9', '0xEB27-0xEB40', '0xF02F-0xF040',
    '0xF40C-0xF444', '0xF59C-0xF5B3', '0xF8A1-0xF8A5', '0xF8B2-0xF8B6', '0xF921-0xF939',
    '0xFA33-0xFA3C', '0xFB09-0xFB0F', '0xFBB9-0xFBBA', '0xFBC5-0xFBC6'
  ]);

  const obj18 = index.streams.find((stream) => stream.label === 'obj_18');
  assert.equal(obj18.source, 'table');
  assert.equal(obj18.start, '0xD3D5');
  assert.equal(obj18.end, '0xD3DE');
  assert.equal(obj18.why, 'free');
  assert.equal(obj18.tokens, 'D3D5:F0:3 D3ED:3E:1 D3EE:44:3 D3F1:40:3 D3F4:F1:1 D3D8:40:3 D3DB:F8:1 D3DC:7D:1 D3DD:FF:1');
  assert.equal(index.streams.find((stream) => stream.label === 'sub_e95d').source, 'call');
  assert.equal(index.streams.find((stream) => stream.label === 'gate_d420').source, 'gate');
  assert.equal(index.streams.find((stream) => stream.label === 'spawn_d433').source, 'spawn');
  assert.equal(index.streams.find((stream) => stream.label === 'jump_d44a').source, 'jump');
  assert.equal(index.streams.find((stream) => stream.label === 'jump_d44a').start, '0xD44A');
});

test('tile records, aux tables and lookup tables are decoded from the ROM', () => {
  const index = readJson(objectsIndexPath);
  assert.equal(index.records.cpu, '0x1E:BDE8');
  assert.equal(index.records.fileOffset, '0x0F3DE8');
  assert.equal(index.records.entries.length, 32);
  assert.deepEqual(index.records.entries[0], { index: 0, tileRow: '0x29', flags: '0x02', arg: '0x09', word: '0x0000' });
  assert.deepEqual(index.records.entries[1], { index: 1, tileRow: '0x11', flags: '0x02', arg: '0x09', word: '0x0010' });
  assert.deepEqual(index.records.entries[31], { index: 31, tileRow: '0x2B', flags: '0x00', arg: '0x08', word: '0xC6B8' });

  assert.equal(index.auxTables.attr.cpu, '0x1E:B208');
  assert.equal(index.auxTables.descriptor.cpu, '0x1E:C678');
  assert.equal(index.auxTables.byteMap.cpu, '0x1E:B2E8');
  for (const table of Object.values(index.auxTables)) assert.equal(table.values.length, 256);
  assert.deepEqual(index.auxTables.attr.values.slice(0, 8), [0x00, 0x05, 0x07, 0x01, 0x03, 0x04, 0x02, 0x06]);
  assert.deepEqual(index.auxTables.descriptor.values.slice(0, 8), [0x00, 0x05, 0x07, 0x01, 0x03, 0x04, 0x02, 0x06]);

  assert.equal(index.lookupTables.thresholds8.bytes, '3B 85 C0 E4 F6 FD FF FF');
  assert.deepEqual(index.lookupTables.buckets16.values.slice(0, 4), [0, 40, 84, 132]);
  assert.equal(index.lookupTables.buckets16.values.length, 16);
  assert.equal(index.lookupTables.buckets16.values[15], 0x3FC);
  assert.equal(index.lookupTables.blocks16.bytes.length, 16 * 46 * 3 - 1);
  assert.ok(index.lookupTables.blocks16.bytes.startsWith('00 00 00 16 05 07 06 17 08 04 04 1C'));
  assert.deepEqual(index.lookupTables.words128.values.slice(0, 4), [3332, 15883, 13884, 572]);
  assert.equal(index.lookupTables.words128.values.length, 128);
});

test('display-object decoder reproduces the tracked index and renders ASCII ASM', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  const data = readFileSync(jpRomPath);
  const tracked = readJson(objectsIndexPath);
  const index = decodeDisplayObjects(data, { rom: tracked.rom });
  assert.deepEqual(index, tracked);

  const asm = renderDisplayObjectsAsm(index, data);
  assert.equal(asm, renderDisplayObjectsAsm(index, data), 'render is deterministic');
  assert.doesNotMatch(asm, /[^\x00-\x7F]/, 'ASM output must be ASCII-only');
  assert.match(asm, /^; Romancing SaGa \(JP\) \$1E display-object scripts$/m);
  assert.match(asm, /; Pool 0x1E:D2FA-0x1E:FEF7 \(11261 bytes\): 11046 decoded \(98\.09%\), 14 holes \/ 215 bytes; 11809 tokens, 4943 instructions/);
  assert.equal((asm.match(/^obj_[0-9a-f]{2}:$/gm) ?? []).length, 256);
  assert.equal((asm.match(/^obj_100:$/gm) ?? []).length, 1);
  assert.equal((asm.match(/^pool_hole_[0-9a-f]{4}:$/gm) ?? []).length, 14);
  assert.equal((asm.match(/^record_[0-9a-f]{2}:$/gm) ?? []).length, 32);
  assert.equal((asm.match(/^sub_[0-9a-f]{4}:$/gm) ?? []).length, 69);
  assert.equal((asm.match(/^gate_[0-9a-f]{4}:$/gm) ?? []).length, 32);
  assert.equal((asm.match(/^spawn_[0-9a-f]{4}:$/gm) ?? []).length, 165);
  assert.equal((asm.match(/^jump_[0-9a-f]{4}:$/gm) ?? []).length, 21);

  const single = renderObjectAsm(index, data, '$18');
  assert.match(single, /^; Object \$18 {2}0xD3D5-0xD3DE {2}ends free$/m);
  assert.match(single, /^obj_18:$/m);
  assert.match(single, /0xD3D5 {2}F0 ED D3 +op_F0 +; Call selector 0xD3ED -> sub_d3ed/);
  assert.match(single, /0xD3EE {2}44 F4 D3 +op_44 +; Class gate 0xD3F4 -> gate_d3f4/);
  assert.match(single, /0xD3F1 {2}40 F5 D3 +op_40 +; Spawn child \(alias FE\) 0xD3F5 -> spawn_d3f5/);

  const extra = renderObjectAsm(index, data, '$100');
  assert.match(extra, /^obj_100:$/m);
  assert.match(extra, /0xFE90 {2}FF +op_FF +; End\/free node/);

  assert.match(asm, /pool_hole_d380:\n {2}0xD380 {2}\.byte \$F0, \$2B, \$E7/);
  assert.match(asm, /record_00:\n {2}0xBDE8 {2}\.byte \$29, \$19, \$00, \$00 {2}; tileRow 0x29 {2}flags 0x02 {2}arg 0x09 {2}word 0x0000/);
  assert.match(asm, /record_1f:\n {2}0xBE64 {2}\.byte \$2B, \$08, \$B8, \$C6 {2}; tileRow 0x2B {2}flags 0x00 {2}arg 0x08 {2}word 0xC6B8/);
});

test('display-object validator rejects tampered summaries, holes and streams', () => {
  const index = readJson(objectsIndexPath);
  const clone = () => JSON.parse(JSON.stringify(index));

  const summary = clone();
  summary.summary.tokens += 1;
  assert.ok(validateDisplayObjectsIndex(summary).errors.some((error) => error.includes('tokens')));

  const hole = clone();
  hole.holes[0].start = '0xD381';
  assert.ok(validateDisplayObjectsIndex(hole).errors.some((error) => error.includes('hole 0')));

  const entry = clone();
  entry.entries[1].start = '0xE95D';
  assert.ok(validateDisplayObjectsIndex(entry).errors.some((error) => error.includes('does not match its stream')));

  const width = clone();
  width.streams[0].tokens = width.streams[0].tokens.replace('3E:1', '3E:2');
  assert.ok(validateDisplayObjectsIndex(width).errors.some((error) => error.includes('width')));

  const source = clone();
  source.streams.find((stream) => stream.label === 'sub_e95d').source = 'manual';
  assert.ok(validateDisplayObjectsIndex(source).errors.some((error) => error.includes('invalid source')));

  const record = clone();
  record.records.entries[0].flags = '0x20';
  assert.ok(validateDisplayObjectsIndex(record).errors.some((error) => error.includes('flags')));

  const missing = clone();
  missing.streams = missing.streams.filter((stream) => stream.label !== 'obj_01');
  assert.ok(validateDisplayObjectsIndex(missing).errors.length > 0);
});

test('objects --check validates the tracked index and rejects the EN target and bad ids', () => {
  const check = runCli(['--check', '--json']);
  assert.equal(check.status, 0, check.stdout);
  const parsed = JSON.parse(check.stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.summary.streams, 544);

  const en = runCli(['--target=en']);
  assert.equal(en.status, 1);
  assert.match(en.stdout, /mapped for JP only/);

  const badId = runCli(['--id=101']);
  assert.equal(badId.status, 1);
  assert.match(badId.stdout, /--id needs a display-object id/);
});

test('runObjects --id renders a single object and validates its flag', () => {
  const result = runObjects({ id: '$18' });
  if (hasRom) {
    assert.equal(result.ok, true);
    assert.equal(result.entry.id, '$18');
    assert.match(result.asm, /^; Object \$18/);
  } else {
    assert.equal(result.blocked, true);
  }
});

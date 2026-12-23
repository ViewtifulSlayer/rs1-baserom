import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  CODE_ASM,
  decodeCodeAsm,
  renderCodeAsm,
  renderCodeEntryAsm,
  validateCodeAsmIndex
} from '../lib/code-asm.mjs';
import { PATHS, readJson } from '../lib/io.mjs';
import { runCode } from '../commands/code.mjs';

const CLI = join(PATHS.src, 'cli.mjs');
const jpRomPath = join(PATHS.roms, 'romancing-saga-jp.sfc');
const codeIndexPath = join(PATHS.dbJp, 'code', 'index.json');
const codeAsmIndexPath = join(PATHS.dbJp, 'code', 'code-asm.json');
const entryPointsPath = join(PATHS.root, 'tools', 'ghidra', 'entry-points.json');
const hasRom = existsSync(jpRomPath);

function runCli(args) {
  return spawnSync(process.execPath, [CLI, 'code', ...args], {
    cwd: PATHS.root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' }
  });
}

test('tracked code-ASM index is current and valid', () => {
  const index = readJson(codeAsmIndexPath);
  const codeIndex = readJson(codeIndexPath);
  const entryPoints = readJson(entryPointsPath);
  const result = validateCodeAsmIndex(index, { codeIndex, entryPoints });
  assert.deepEqual(result.errors, []);

  assert.equal(index.schemaVersion, CODE_ASM.schemaVersion);
  assert.equal(index.target, 'jp');
  assert.deepEqual(index.source, CODE_ASM.source);
  assert.deepEqual(index.summary, {
    entries: 1608,
    confirmed: 1493,
    observed: 115,
    stubs: 31,
    sparse: 19,
    instructions: 48394,
    bytes: 93462,
    modeSources: { entryPoint: 1493, default: 115 },
    modeCounts: { mf0: 1015, mf1: 593, xf0: 1608, xf1: 0 },
    byBank: {
      0: { entries: 519, instructions: 11788, bytes: 25084 },
      1: { entries: 214, instructions: 9298, bytes: 19363 },
      2: { entries: 490, instructions: 15669, bytes: 27325 },
      3: { entries: 88, instructions: 3069, bytes: 6888 },
      4: { entries: 6, instructions: 598, bytes: 1223 },
      9: { entries: 291, instructions: 7972, bytes: 13579 }
    }
  });

  assert.equal(index.entries.length, 1608);
  const e612 = index.entries.find((entry) => entry.id === 'jp-b00-e612');
  assert.equal(e612.mf, 1);
  assert.equal(e612.xf, 0);
  assert.equal(e612.modeSource, 'entry-point');
  assert.equal(e612.instructions, 26);
  assert.equal(e612.bytes, 64);
  assert.deepEqual(e612.body, ['0xE612', '0xE655']);
  assert.equal(e612.rows[0], 'E612:1:PHA');
  assert.equal(e612.rows.at(-1), 'E652:3:JMP $E643');
  assert.equal(e612.rows.length, 26);

  const stub = index.entries.find((entry) => entry.id === 'jp-b00-8003');
  assert.equal(stub.modeSource, 'default');
  assert.equal(stub.mf, 0);
  assert.equal(stub.xf, 0);
  assert.equal(stub.kind, 'jumptable');
  assert.equal(stub.evidenceStatus, 'observed');
  assert.equal(stub.stub, true);
  assert.deepEqual(stub.rows, ['8003:3:JMP $88F3']);

  const terminalRows = index.entries
    .filter((entry) => entry.rows.some((row) => /:(?:BRK|COP|WDM)\b/.test(row)))
    .map((entry) => entry.id);
  assert.deepEqual(terminalRows, []);

  const b866f = index.entries.find((entry) => entry.id === 'jp-b01-866f');
  assert.equal(b866f.mf, 1);
  assert.equal(b866f.xf, 0);
  assert.equal(b866f.modeSource, 'entry-point');
  assert.equal(b866f.instructions, 355);
  assert.equal(b866f.bytes, 764);
  assert.deepEqual(b866f.body, ['0x866F', '0xAF0D']);
  assert.equal(b866f.rows[0], '866F:3:JSR $86C4');
  assert.equal(b866f.rows.at(-1), 'AF0C:1:RTS');
  assert.equal(b866f.rows.length, 355);
  assert.equal(b866f.rows.some((row) => row.startsWith('8AE0:')), false);

  const ae35 = index.entries.find((entry) => entry.id === 'jp-b01-ae35');
  assert.equal(ae35.modeSource, 'default');
  assert.equal(ae35.mf, 0);
  assert.equal(ae35.xf, 0);
  assert.equal(ae35.evidenceStatus, 'observed');
  assert.equal(ae35.instructions, 23);
  assert.equal(ae35.bytes, 54);
  assert.deepEqual(ae35.body, ['0xAE35', '0xAE6B']);
  assert.equal(ae35.rows.at(-1), 'AE6A:1:RTS');

  const cda2 = index.entries.find((entry) => entry.id === 'jp-b09-cda2');
  assert.deepEqual(cda2.body, ['0xCDA2', '0xCE24']);
  assert.equal(cda2.instructions, 69);
  assert.equal(cda2.bytes, 130);
  assert.equal(cda2.rows.at(-1), 'CE23:1:RTS');
  assert.equal(cda2.rows.find((row) => row.startsWith('CE1C:')), 'CE1C:3:ADC #$03');
  assert.equal(cda2.rows.find((row) => row.startsWith('CE1F:')), 'CE1F:1:TCS');

  for (const entry of index.entries) {
    const source = codeIndex.entries.find((candidate) => candidate.id === entry.id);
    assert.ok(source, `source entry ${entry.id} missing`);
    assert.equal(entry.instructions, source.instructions, `${entry.id} instruction count`);
  }
});

test('code-ASM decoder reproduces the tracked index and renders ASCII ASM', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  const data = readFileSync(jpRomPath);
  const tracked = readJson(codeAsmIndexPath);
  const codeIndex = readJson(codeIndexPath);
  const entryPoints = readJson(entryPointsPath);
  const index = decodeCodeAsm(data, codeIndex, entryPoints, { rom: tracked.rom });
  assert.deepEqual(index, tracked);

  const asm = renderCodeAsm(index, data);
  assert.equal(asm, renderCodeAsm(index, data), 'render is deterministic');
  assert.doesNotMatch(asm, /[^\x00-\x7F]/, 'ASM output must be ASCII-only');
  assert.match(asm, /^; Romancing SaGa \(JP\) code-index disassembly$/m);
  assert.match(asm, /^; Generated by npm run code:asm from data\/jp\/code\/code-asm\.json$/m);
  assert.match(asm, /^; 1608 entries \(1493 confirmed, 115 observed\), 31 stubs, 19 sparse, 48394 instructions, 93462 decoded bytes$/m);
  assert.match(asm, /^; Mode: MF=0 XF=0 1015, MF=1 XF=0 593 \(XF=0 1608, XF=1 0\); 1493 entry-point modes, 115 default M=0 X=0$/m);
  assert.match(asm, /^; Flow: conditional branches, BRA and BRL are followed; JMP\/JML end the entry; other declared function windows are masked$/m);
  assert.match(asm, /^; Bank \$00: 519 entries, 11788 instructions, 25084 bytes$/m);
  assert.match(asm, /^; Bank \$09: 291 entries, 7972 instructions, 13579 bytes$/m);
  assert.equal((asm.match(/^code_b[0-9a-f]{2}_[0-9a-f]{4}:$/gm) ?? []).length, 1608);
  assert.equal((asm.match(/^loc_b[0-9a-f]{2}_[0-9a-f]{4}:$/gm) ?? []).length, 2552);
  assert.equal((asm.match(/^; jp-b[0-9a-f]{2}-[0-9a-f]{4} /gm) ?? []).length, 1608);
  assert.match(asm, /^; jp-b00-e612 Bank00_Routine_E612 {2}0x00:E612-0x00:E655 \(26 instructions, 64 bytes; span 67\)$/m);
  assert.match(asm, /^code_b00_e612:$/m);
  assert.match(asm, /^  ; gap 0xE643-0xE646 \(not part of this entry\)$/m);
  assert.match(asm, /^loc_b00_e646:$/m);
  assert.match(asm, /^  0xE612 {2}48 +PHA$/m);
  assert.match(asm, /^  0xE621 {2}20 55 E6 +JSR \$E655 {2}; -> code_b00_e655 Bank00_Routine_E655$/m);
  assert.match(asm, /^; jp-b00-8003 \(unnamed\) {2}0x00:8003-0x00:8006 \(1 instructions, 3 bytes; span 3\)$/m);
  assert.match(asm, /^  0x8003 {2}4C F3 88 +JMP \$88F3 {2}; -> code_b00_88f3 Bank00_Routine_88F3$/m);
  assert.match(asm, /^; jp-b01-866f Bank01_Routine_866F {2}0x01:866F-0x01:AF0D \(355 instructions, 764 bytes; span 10398\)$/m);
  assert.match(asm, /^; Blocks: 0x866F-0x8680, 0x8798-0x87ED, 0x8A45-0x8C6F, 0xAE6B-0xAEA1, 0xAED7-0xAF0D$/m);
  assert.doesNotMatch(asm, /COP #\$A9/);
  assert.match(asm, /^  0xAF0C {2}60 +RTS$/m);
  assert.match(asm, /^; jp-b01-ae35 FUN_00ae35 {2}0x01:AE35-0x01:AE6B \(23 instructions, 54 bytes; span 54\)$/m);
  assert.match(asm, /^  0xAE6A {2}60 +RTS$/m);
  assert.match(asm, /^; jp-b09-cda2 Bank09_ResolveTilemapAddress {2}0x09:CDA2-0x09:CE24 \(69 instructions, 130 bytes; span 130\)$/m);
  assert.match(asm, /^  0xCE1F {2}1B +TCS$/m);
  assert.match(asm, /^  0xCE23 {2}60 +RTS$/m);

  const single = renderCodeEntryAsm(index, data, 'jp-b00-e612');
  assert.match(single, /^; jp-b00-e612 Bank00_Routine_E612 /);
  assert.match(single, /^code_b00_e612:$/m);
  assert.equal(renderCodeEntryAsm(index, data, 'jp-b99-8000'), '');
});

test('code-ASM validator rejects tampered summaries, entries, rows and source data', () => {
  const index = readJson(codeAsmIndexPath);
  const codeIndex = readJson(codeIndexPath);
  const entryPoints = readJson(entryPointsPath);
  const clone = () => JSON.parse(JSON.stringify(index));

  const summary = clone();
  summary.summary.instructions += 1;
  assert.ok(validateCodeAsmIndex(summary).errors.some((error) => error.includes('instructions')));

  const bank = clone();
  bank.summary.byBank['0'].entries += 1;
  assert.ok(validateCodeAsmIndex(bank).errors.some((error) => error.includes('byBank 0.entries')));

  const token = clone();
  token.entries[0].rows[0] = 'ZZZZ';
  assert.ok(validateCodeAsmIndex(token).errors.some((error) => error.includes('invalid row token')));

  const overlap = clone();
  const overlapEntry = overlap.entries.find((entry) => entry.id === 'jp-b00-e612');
  overlapEntry.rows[1] = overlapEntry.rows[0];
  assert.ok(validateCodeAsmIndex(overlap).errors.some((error) => error.includes('overlap or are unsorted')));

  const span = clone();
  const spanEntry = span.entries.find((entry) => entry.id === 'jp-b00-e612');
  spanEntry.body[1] = '0xE650';
  assert.ok(validateCodeAsmIndex(span).errors.some((error) => error.includes('leaves its body span')));

  const bytes = clone();
  bytes.entries.find((entry) => entry.id === 'jp-b00-e612').bytes += 1;
  assert.ok(validateCodeAsmIndex(bytes).errors.some((error) => error.includes('bytes 65 does not match 64')));

  const mode = clone();
  const modeEntry = mode.entries.find((entry) => entry.id === 'jp-b00-e612');
  modeEntry.modeSource = 'default';
  assert.ok(validateCodeAsmIndex(mode).errors.some((error) => error.includes('default mode must be M=0 X=0')));

  const id = clone();
  id.entries[0].id = 'jp-b00-8001';
  assert.ok(validateCodeAsmIndex(id).errors.some((error) => error.includes('id does not match its bank/address')));

  const sorted = clone();
  [sorted.entries[0], sorted.entries[1]] = [sorted.entries[1], sorted.entries[0]];
  assert.ok(validateCodeAsmIndex(sorted).errors.some((error) => error.includes('not sorted')));

  const sourceCount = clone();
  sourceCount.entries.pop();
  assert.ok(validateCodeAsmIndex(sourceCount, { codeIndex }).errors.some((error) => error.includes('1607 entries, code index has 1608')));

  const sourceInstruction = JSON.parse(JSON.stringify(codeIndex));
  sourceInstruction.entries.find((entry) => entry.id === 'jp-b00-e612').instructions = 99;
  assert.ok(validateCodeAsmIndex(index, { codeIndex: sourceInstruction, entryPoints }).errors.some((error) => error.includes('instructions does not match the code index')));

  const sourceMode = JSON.parse(JSON.stringify(entryPoints));
  sourceMode.entries.find((entry) => entry.bank === 0 && entry.address === '0xE612').mf = 0;
  assert.ok(validateCodeAsmIndex(index, { codeIndex, entryPoints: sourceMode }).errors.some((error) => error.includes('mode does not match the entry-point table')));
});

test('code --check validates the tracked index and rejects the EN target and bad ids', () => {
  const check = runCli(['--check', '--json']);
  assert.equal(check.status, 0, check.stdout);
  const parsed = JSON.parse(check.stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.summary.entries, 1608);
  assert.equal(parsed.summary.instructions, 48394);
  assert.equal(parsed.summary.bytes, 93462);
  assert.equal(parsed.summary.modeSources.default, 115);

  const en = runCli(['--target=en']);
  assert.equal(en.status, 1);
  assert.match(en.stdout, /mapped for JP only/);

  const badEntry = runCli(['--entry=not-an-entry']);
  assert.equal(badEntry.status, 1);
  assert.match(badEntry.stdout, /--entry needs a code-asm entry id/);
});

test('runCode --entry renders one entry and rejects an unknown id', () => {
  const bad = runCode({ entry: 'not-an-entry' });
  assert.equal(bad.ok, false);
  assert.match(bad.errors[0], /--entry needs a code-asm entry id/);

  const result = runCode({ entry: 'jp-b00-e612' });
  if (hasRom) {
    assert.equal(result.ok, true);
    assert.equal(result.entry.id, 'jp-b00-e612');
    assert.match(result.asm, /^; jp-b00-e612 Bank00_Routine_E612/);
    assert.match(result.asm, /^code_b00_e612:$/m);

    const missing = runCode({ entry: 'jp-b99-8000' });
    assert.equal(missing.ok, false);
    assert.match(missing.errors[0], /does not match a code-asm entry/);
  } else {
    assert.equal(result.blocked, true);
  }
});

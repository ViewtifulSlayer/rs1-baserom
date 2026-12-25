import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  CODE_ASM,
  codeAsmSpec,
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
const enRomPath = join(PATHS.roms, 'romancing-saga-en.sfc');
const enCodeIndexPath = join(PATHS.dbEn, 'code', 'index.json');
const enCodeAsmIndexPath = join(PATHS.dbEn, 'code', 'code-asm.json');
const enEntryPointsPath = join(PATHS.root, 'tools', 'ghidra', 'entry-points-en.json');
const hasEnRom = existsSync(enRomPath);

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
    entries: 1617,
    confirmed: 1502,
    observed: 115,
    stubs: 31,
    sparse: 19,
    instructions: 48566,
    bytes: 93872,
    modeSources: { entryPoint: 1502, default: 115 },
    modeCounts: { mf0: 1015, mf1: 602, xf0: 1617, xf1: 0 },
    byBank: {
      0: { entries: 519, instructions: 11788, bytes: 25084 },
      1: { entries: 223, instructions: 9470, bytes: 19773 },
      2: { entries: 490, instructions: 15669, bytes: 27325 },
      3: { entries: 88, instructions: 3069, bytes: 6888 },
      4: { entries: 6, instructions: 598, bytes: 1223 },
      9: { entries: 291, instructions: 7972, bytes: 13579 }
    }
  });

  assert.equal(index.entries.length, 1617);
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

test('tracked EN code-ASM index is current and valid', () => {
  const index = readJson(enCodeAsmIndexPath);
  const codeIndex = readJson(enCodeIndexPath);
  const entryPoints = readJson(enEntryPointsPath);
  const result = validateCodeAsmIndex(index, { codeIndex, entryPoints });
  assert.deepEqual(result.errors, []);

  assert.equal(index.schemaVersion, CODE_ASM.schemaVersion);
  assert.equal(index.target, 'en');
  assert.deepEqual(index.source, codeAsmSpec('en').source);
  assert.deepEqual(index.summary, {
    entries: 1774,
    confirmed: 1774,
    observed: 0,
    stubs: 61,
    sparse: 20,
    instructions: 52052,
    bytes: 101429,
    modeSources: { entryPoint: 1774, default: 0 },
    modeCounts: { mf0: 1052, mf1: 722, xf0: 1774, xf1: 0 },
    byBank: {
      0: { entries: 560, instructions: 11729, bytes: 24976 },
      1: { entries: 257, instructions: 11144, bytes: 23361 },
      2: { entries: 490, instructions: 15669, bytes: 27325 },
      3: { entries: 128, instructions: 3794, bytes: 8438 },
      4: { entries: 6, instructions: 598, bytes: 1223 },
      9: { entries: 291, instructions: 7972, bytes: 13579 },
      32: { entries: 42, instructions: 1146, bytes: 2527 }
    }
  });

  assert.equal(index.entries.length, 1774);
  assert.equal(entryPoints.target, 'en');
  assert.equal(entryPoints.entries.length, 1774);
  assert.equal(entryPoints.seed.entries, 1452);
  assert.equal(entryPoints.independent.entries, 255);
  assert.equal(entryPoints.entries.filter((ep) => ep.independent === true).length, 98);
  assert.equal(entryPoints.differingBodies.entries, 46);
  assert.equal(entryPoints.continuations.entries, 21);
  assert.equal(entryPoints.identicalBodies.entries, 775);
  assert.deepEqual(entryPoints.identicalBodies.banks, [0, 1, 3]);
  assert.equal(entryPoints.entries.filter((ep) => ep.continuation === true).length, 21);
  assert.equal(codeIndex.transfer.continuationEntryPoints.entries, 21);
  assert.deepEqual(codeIndex.transfer.continuationEntryPoints.banks, [0, 3]);
  assert.equal(codeIndex.transfer.continuationEntryPoints.calls, 17);
  assert.deepEqual(codeIndex.transfer.continuationEntryPoints.resolutions, {
    entry: 17, jumptable: 0, insideEntry: 0, trampoline: 0, runtime: 0, unresolved: 0
  });
  assert.equal(codeIndex.transfer.identicalBodyEntryPoints.entries, 775);
  assert.deepEqual(codeIndex.transfer.identicalBodyEntryPoints.banks, [0, 1, 3]);
  assert.equal(codeIndex.transfer.independentEntryPoints.entries, 140);
  assert.deepEqual(codeIndex.transfer.independentEntryPoints.banks, [0, 1, 3, 32]);
  assert.equal(entryPoints.dataBanks.length, 15);
  assert.deepEqual(entryPoints.dataBanks.map((row) => row.bank), [33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47]);
  assert.equal(codeIndex.entries.filter((entry) => entry.bank === 32).length, 42);
  const helper20 = index.entries.find((entry) => entry.id === 'en-b20-8100');
  assert.equal(helper20.mf, 1);
  assert.deepEqual(helper20.body, ['0x8100', '0x820B']);
  assert.equal(helper20.instructions, 123);
  assert.deepEqual(codeIndex.entries.find((entry) => entry.id === 'en-b20-8100').callers, [{ from: '0x208951', fromBank: 32, op: 'JSL' }]);
  const hook20 = index.entries.find((entry) => entry.id === 'en-b20-8450');
  assert.equal(hook20.mf, 1);
  assert.equal(hook20.instructions, 27);
  assert.equal(hook20.rows.at(-1), '848F:4:JML $00:BEAD');
  const reviewedIndexEntries = codeIndex.entries.filter((entry) => entry.bodySource === 'entry-point-review');
  assert.equal(reviewedIndexEntries.length, 46);
  const entryPointByKey = new Map(entryPoints.entries.map((ep) => [`${ep.bank}:${parseInt(ep.address, 16)}`, ep]));
  for (const entry of reviewedIndexEntries) {
    const ep = entryPointByKey.get(`${entry.bank}:${parseInt(entry.address, 16)}`);
    assert.ok(ep?.bodyRepair, `${entry.id} is missing its reviewed bodyRepair`);
    assert.deepEqual(entry.body, ep.bodyRepair.body, `${entry.id} reviewed body`);
    assert.equal(entry.instructions, ep.bodyRepair.instructions, `${entry.id} reviewed instruction count`);
    assert.equal(entry.partial, true);
    assert.equal(entry.transferredFrom, entry.id.replace(/^en-/, 'jp-'));
  }
  assert.deepEqual(
    codeIndex.transfer.reviewedEntryPoints.boundaries.map((row) => row.entryId),
    ['en-b00-a4b9', 'en-b00-bea3', 'en-b00-bebd', 'en-b00-c6db', 'en-b00-ed5a', 'en-b03-bbdc']
  );
  assert.equal(codeIndex.transfer.reviewedEntryPoints.calls, 159);
  assert.deepEqual(codeIndex.transfer.reviewedEntryPoints.resolutions, {
    entry: 147, jumptable: 0, insideEntry: 7, trampoline: 5, runtime: 0, unresolved: 0
  });
  const identicalIndexEntries = codeIndex.entries.filter((entry) => entry.bodySource === 'byte-identical-body');
  assert.equal(identicalIndexEntries.length, 775);
  assert.deepEqual([...new Set(identicalIndexEntries.map((entry) => entry.bank))].sort((a, b) => a - b), [0, 1, 3]);
  for (const entry of identicalIndexEntries) {
    assert.equal(entry.partial, true, `${entry.id} should be a partial transfer`);
    assert.equal(entry.transferredFrom, entry.id.replace(/^en-/, 'jp-'));
    assert.equal(entry.evidenceStatus, 'confirmed');
    const asmEntry = index.entries.find((candidate) => candidate.id === entry.id);
    assert.ok(asmEntry, `${entry.id} byte-identical body missing from code ASM`);
    assert.equal(entry.instructions, asmEntry.instructions, `${entry.id} byte-identical instruction count`);
  }
  const continuationIndexEntries = codeIndex.entries.filter((entry) => entry.bodySource === 'entry-point-continuation');
  assert.equal(continuationIndexEntries.length, 21);
  for (const entry of continuationIndexEntries) {
    const ep = entryPointByKey.get(`${entry.bank}:${parseInt(entry.address, 16)}`);
    assert.equal(ep?.continuation, true, `${entry.id} is missing its continuation record`);
    const end = parseInt(entry.address, 16) + ep.window;
    assert.deepEqual(entry.body, [entry.address, `0x${end.toString(16).toUpperCase().padStart(4, '0')}`], `${entry.id} continuation body`);
    const asmEntry = index.entries.find((candidate) => candidate.id === entry.id);
    assert.ok(asmEntry, `${entry.id} continuation missing from code ASM`);
    assert.equal(entry.instructions, asmEntry.instructions, `${entry.id} continuation instruction count`);
    assert.equal(entry.evidenceStatus, 'confirmed');
    assert.equal(entry.partial, true);
    assert.equal(Boolean(entry.stub), Boolean(ep.stub));
  }
  const independentIndexEntries = codeIndex.entries.filter((entry) => entry.bodySource === 'independent-decode');
  assert.equal(independentIndexEntries.length, 98);
  assert.deepEqual([...new Set(independentIndexEntries.map((entry) => entry.bank))].sort((a, b) => a - b), [0, 1, 3]);
  assert.deepEqual(
    Object.fromEntries([0, 1, 3].map((bank) => [bank, independentIndexEntries.filter((entry) => entry.bank === bank).length])),
    { 0: 26, 1: 34, 3: 38 }
  );
  for (const entry of independentIndexEntries) {
    const ep = entryPointByKey.get(`${entry.bank}:${parseInt(entry.address, 16)}`);
    assert.equal(ep?.independent, true, `${entry.id} is missing its independent record`);
    const end = parseInt(entry.address, 16) + ep.window;
    assert.deepEqual(entry.body, [entry.address, `0x${end.toString(16).toUpperCase().padStart(4, '0')}`], `${entry.id} body`);
    assert.equal(entry.partial, true);
    assert.equal(entry.evidenceStatus, 'confirmed');
    const asmEntry = index.entries.find((candidate) => candidate.id === entry.id);
    assert.ok(asmEntry, `${entry.id} independent entry missing from code ASM`);
    assert.equal(entry.instructions, asmEntry.instructions, `${entry.id} independent instruction count`);
  }
  const slot983c = index.entries.find((entry) => entry.id === 'en-b00-983c');
  assert.equal(slot983c.kind, 'jumptable');
  assert.equal(slot983c.stub, true);
  assert.deepEqual(slot983c.rows, ['983C:3:JMP $944A']);
  const f425 = index.entries.find((entry) => entry.id === 'en-b01-f425');
  assert.equal(f425.instructions, 222);
  assert.equal(f425.rows.at(-1), 'F5F3:3:BRL $FA15');
  const f5f6 = index.entries.find((entry) => entry.id === 'en-b01-f5f6');
  assert.equal(f5f6.rows.at(-1), 'F604:3:JMP ($F607,X)');
  const handler8f68 = index.entries.find((entry) => entry.id === 'en-b03-8f68');
  assert.equal(handler8f68.rows.at(-1), '8F7B:2:BRA $8FDD');
  const slotB803 = index.entries.find((entry) => entry.id === 'en-b03-b803');
  assert.equal(slotB803.stub, true);
  assert.deepEqual(slotB803.rows, ['B803:3:JMP $B806']);
  const routineB824 = index.entries.find((entry) => entry.id === 'en-b03-b824');
  assert.equal(routineB824.rows.at(-1), 'B83C:1:RTL');
  const wrapper800b = index.entries.find((entry) => entry.id === 'en-b01-800b');
  assert.equal(wrapper800b.instructions, 7);
  assert.equal(wrapper800b.rows.at(-1), '8015:1:RTL');
  const f607Handler = index.entries.find((entry) => entry.id === 'en-b01-f61b');
  assert.equal(f607Handler.instructions, 51);
  assert.equal(f607Handler.rows.at(-1), 'F68B:3:BRL $FA15');
  const bank3Driver = index.entries.find((entry) => entry.id === 'en-b03-80d4');
  assert.equal(bank3Driver.instructions, 119);
  assert.deepEqual(bank3Driver.body, ['0x80D4', '0x820C']);
  assert.equal(bank3Driver.rows.at(-1), '8208:4:JML $00:9836');
  assert.equal(index.entries.find((entry) => entry.id === 'en-b03-8028').rows.find((row) => row.startsWith('8067:')), '8067:3:JMP $80D4');
  const slot820c = index.entries.find((entry) => entry.id === 'en-b03-820c');
  assert.equal(slot820c.stub, true);
  assert.deepEqual(slot820c.rows, ['820C:4:JML $00:9842']);
  const slot8252 = index.entries.find((entry) => entry.id === 'en-b03-8252');
  assert.equal(slot8252.stub, true);
  assert.deepEqual(slot8252.rows, ['8252:3:JMP $8304']);
  const helper82e2 = index.entries.find((entry) => entry.id === 'en-b01-82e2');
  assert.equal(helper82e2.instructions, 71);
  assert.deepEqual(helper82e2.body, ['0x82E2', '0x838A']);
  assert.equal(helper82e2.rows.at(-1), '8389:1:RTS');
  const handlerBff4 = index.entries.find((entry) => entry.id === 'en-b01-bff4');
  assert.equal(handlerBff4.instructions, 29);
  assert.deepEqual(handlerBff4.body, ['0xBFF4', '0xC03D']);
  assert.equal(handlerBff4.rows.at(-1), 'C03C:1:RTS');
  const helperC137 = index.entries.find((entry) => entry.id === 'en-b01-c137');
  assert.equal(helperC137.instructions, 22);
  assert.deepEqual(helperC137.body, ['0xC137', '0xC164']);
  assert.equal(helperC137.rows.at(-1), 'C163:1:RTS');
  const tail821a = index.entries.find((entry) => entry.id === 'en-b03-821a');
  assert.equal(tail821a.instructions, 2);
  assert.deepEqual(tail821a.rows, ['821A:2:LDX $5D', '821C:1:TXS']);
  const slot8301 = index.entries.find((entry) => entry.id === 'en-b03-8301');
  assert.equal(slot8301.stub, true);
  assert.deepEqual(slot8301.rows, ['8301:3:JMP $8274']);
  const routine8304 = index.entries.find((entry) => entry.id === 'en-b03-8304');
  assert.equal(routine8304.instructions, 10);
  assert.deepEqual(routine8304.body, ['0x8304', '0x831B']);
  assert.equal(routine8304.rows.at(-1), '8319:2:BEQ $8333');
  const fallthrough9a12 = index.entries.find((entry) => entry.id === 'en-b03-9a12');
  assert.equal(fallthrough9a12.rows.at(-1), '9A3C:2:LDA #$00');
  assert.equal(index.entries.find((entry) => entry.id === 'en-b03-9a3e').rows.at(-1), '9A6D:1:RTS');

  const ae35 = index.entries.find((entry) => entry.id === 'en-b01-ae35');
  assert.equal(ae35.name, 'Bank01_Routine_AE35');
  assert.equal(ae35.modeSource, 'entry-point');
  assert.equal(ae35.mf, 1);
  assert.equal(ae35.xf, 0);
  assert.deepEqual(ae35.body, ['0xAE35', '0xAE6B']);
  assert.equal(ae35.instructions, 23);
  assert.equal(ae35.rows.at(-1), 'AE6A:1:RTS');
  const slot8006 = index.entries.find((entry) => entry.id === 'en-b00-8006');
  assert.equal(slot8006.name, 'Bank00_Slot_8006');
  assert.equal(slot8006.modeSource, 'entry-point');
  assert.equal(slot8006.kind, 'jumptable');
  assert.equal(slot8006.stub, true);
  assert.deepEqual(slot8006.rows, ['8006:3:JMP $8312']);
  const entryKeys = new Set(index.entries.map((entry) => `${entry.bank}:${entry.address}`));
  for (const ep of entryPoints.entries) {
    assert.ok(entryKeys.has(`${ep.bank}:${ep.address}`), `entry point ${ep.bank}:${ep.address} missing from EN code ASM`);
  }

  const stub = index.entries.find((entry) => entry.id === 'en-b00-8003');
  assert.equal(stub.name, 'Bank00_Slot_8003');
  assert.equal(stub.modeSource, 'entry-point');
  assert.equal(stub.kind, 'jumptable');
  assert.equal(stub.stub, true);
  assert.equal(stub.evidenceStatus, 'confirmed');
  assert.deepEqual(stub.rows, ['8003:3:JMP $88F3']);

  const mf1 = index.entries.find((entry) => entry.id === 'en-b00-88f3');
  assert.equal(mf1.mf, 1);
  assert.equal(mf1.xf, 0);
  assert.equal(mf1.modeSource, 'entry-point');
  assert.equal(mf1.instructions, 59);
  assert.equal(mf1.bytes, 113);

  const cda2 = index.entries.find((entry) => entry.id === 'en-b09-cda2');
  assert.equal(cda2.name, 'Bank09_ResolveTilemapAddress');
  assert.deepEqual(cda2.body, ['0xCDA2', '0xCE24']);
  assert.equal(cda2.instructions, 69);
  assert.equal(cda2.bytes, 130);
  assert.equal(cda2.rows.at(-1), 'CE23:1:RTS');

  const wrapper = index.entries.find((entry) => entry.id === 'en-b02-ab02');
  assert.equal(wrapper.name, 'Bank02_FarCall_D3E5');
  assert.equal(wrapper.modeSource, 'entry-point');
  assert.equal(wrapper.evidenceStatus, 'confirmed');
  assert.equal(wrapper.instructions, 2);
  assert.equal(wrapper.rows[0], 'AB02:4:JSL $09:D3E5');

  const routine = index.entries.find((entry) => entry.id === 'en-b02-af20');
  assert.equal(routine.name, 'Bank02_Routine_AF20');
  assert.equal(routine.modeSource, 'entry-point');
  assert.equal(routine.evidenceStatus, 'confirmed');
  assert.equal(routine.instructions, 24);
  assert.equal(routine.rows.at(-1), 'AF41:1:RTS');

  const clockTick = index.entries.find((entry) => entry.id === 'en-b00-856e');
  assert.equal(clockTick.name, 'Clock_Tick');
  assert.deepEqual(clockTick.body, ['0x856E', '0x862E']);
  assert.equal(clockTick.instructions, 48);
  assert.equal(clockTick.sparse, false);
  assert.equal(clockTick.rows.at(-1), '861C:1:RTS');

  const sparseCase = index.entries.find((entry) => entry.id === 'en-b00-a01a');
  assert.deepEqual(sparseCase.body, ['0xA01A', '0xA0A5']);
  assert.equal(sparseCase.instructions, 32);
  assert.equal(sparseCase.sparse, true);
  assert.equal(sparseCase.rows.at(-1), 'A096:3:JMP $A0A3');

  const jmpTail = index.entries.find((entry) => entry.id === 'en-b00-a4b9');
  assert.deepEqual(jmpTail.body, ['0xA4B9', '0xA522']);
  assert.equal(jmpTail.instructions, 52);
  assert.equal(jmpTail.rows.at(-1), 'A51F:3:JMP $A544');

  const hook = index.entries.find((entry) => entry.id === 'en-b00-bea3');
  assert.deepEqual(hook.body, ['0xBEA3', '0xBEA8']);
  assert.equal(hook.instructions, 2);
  assert.deepEqual(hook.rows, ['BEA3:1:PLX', 'BEA4:4:JML $20:8450']);

  const hookTail = index.entries.find((entry) => entry.id === 'en-b00-bea8');
  assert.equal(hookTail.name, 'Bank00_Routine_BEA8');
  assert.equal(hookTail.mf, 1);
  assert.deepEqual(hookTail.body, ['0xBEA8', '0xBEAD']);
  assert.equal(hookTail.instructions, 2);
  assert.deepEqual(hookTail.rows, ['BEA8:3:JSR $C744', 'BEAB:2:BRA $BEB3']);

  const ffWrappers = [
    ['en-b00-ff00', ['FF00:4:JSL $20:8240', 'FF04:3:JSR $A334', 'FF07:1:RTS']],
    ['en-b00-ff10', ['FF10:4:JSL $20:8410', 'FF14:3:JSR $A334', 'FF17:1:RTS']],
    ['en-b00-ff20', ['FF20:4:JSL $20:8240', 'FF24:3:JSR $A16B', 'FF27:1:RTS']]
  ];
  for (const [id, rows] of ffWrappers) {
    const ff = index.entries.find((entry) => entry.id === id);
    assert.ok(ff, `${id} wrapper missing`);
    const source = codeIndex.entries.find((entry) => entry.id === id);
    assert.equal(source?.partial, true);
    assert.equal(source?.bodySource, 'entry-point-continuation');
    assert.equal(ff.instructions, 3);
    assert.deepEqual(ff.rows, rows);
  }

  const ff30 = index.entries.find((entry) => entry.id === 'en-b00-ff30');
  assert.equal(ff30.name, 'Bank00_Routine_FF30');
  assert.equal(ff30.instructions, 12);
  assert.equal(ff30.bytes, 25);
  assert.equal(ff30.rows.at(-1), 'FF48:1:RTL');

  const cac5 = index.entries.find((entry) => entry.id === 'en-b00-cac5');
  assert.equal(cac5.name, 'Bank00_Routine_CAC5');
  assert.equal(cac5.instructions, 21);
  assert.equal(cac5.rows.at(-1), 'CAF6:1:RTL');

  const slot8000 = index.entries.find((entry) => entry.id === 'en-b03-8000');
  assert.equal(slot8000.name, 'Bank03_Slot_8000');
  assert.equal(slot8000.mf, 0);
  assert.equal(slot8000.kind, 'routine');
  assert.equal(slot8000.stub, true);
  assert.deepEqual(slot8000.rows, ['8000:3:JMP $8824']);

  const singleHook = index.entries.find((entry) => entry.id === 'en-b00-c6db');
  assert.deepEqual(singleHook.body, ['0xC6DB', '0xC6DF']);
  assert.equal(singleHook.instructions, 1);
  assert.deepEqual(singleHook.rows, ['C6DB:4:JML $20:8CD0']);

  const bank1 = index.entries.find((entry) => entry.id === 'en-b01-ed74');
  assert.equal(bank1.name, 'Bank01_Routine_ED74');
  assert.equal(bank1.mf, 0);
  assert.deepEqual(bank1.body, ['0xED74', '0xEE2B']);
  assert.equal(bank1.instructions, 98);
  assert.equal(bank1.rows.at(-1), 'EE2A:1:RTS');

  const bank3Hook = index.entries.find((entry) => entry.id === 'en-b03-bbdc');
  assert.equal(bank3Hook.mf, 0);
  assert.deepEqual(bank3Hook.body, ['0xBBDC', '0xBBFD']);
  assert.equal(bank3Hook.instructions, 18);
  assert.equal(bank3Hook.rows.at(-1), 'BBF9:4:JML $20:8F00');

  for (const entry of index.entries) {
    const source = codeIndex.entries.find((candidate) => candidate.id === entry.id);
    assert.ok(source, `source entry ${entry.id} missing`);
    assert.equal(entry.instructions, source.instructions, `${entry.id} instruction count`);
  }
});

test('every decoded EN JSR/JSL instruction has a matching call edge', () => {
  const asm = readJson(enCodeAsmIndexPath);
  const codeIndex = readJson(enCodeIndexPath);
  const callKey = (from, op, targetBank, targetAddr) =>
    `${from}|${op}|${targetBank}:${targetAddr.toString(16).toUpperCase()}`;
  const edges = new Set();
  for (const call of codeIndex.calls) {
    if (!['JSR', 'JSL'].includes(call.op)) continue;
    edges.add(callKey(call.from, call.op, call.targetBank, parseInt(call.target, 16) & 0xFFFF));
  }
  const indirect = [];
  let direct = 0;
  for (const entry of asm.entries) {
    for (const row of entry.rows) {
      const match = row.match(/^([0-9A-F]{4}):(\d+):(JSR|JSL) (.*)$/);
      if (!match) continue;
      const [, address, , op, operand] = match;
      const from = `0x${entry.bank.toString(16).toUpperCase().padStart(2, '0')}${address}`;
      if (/^\(\$[0-9A-F]{4},X\)$/.test(operand)) {
        indirect.push(`${entry.id} ${row}`);
        continue;
      }
      let targetBank;
      let targetAddr;
      if (/^\$[0-9A-F]{2}:[0-9A-F]{4}$/.test(operand)) {
        targetBank = parseInt(operand.slice(1, 3), 16);
        targetAddr = parseInt(operand.slice(4), 16);
      } else {
        assert.match(operand, /^\$[0-9A-F]{4}$/, `${entry.id} ${row} has an unexpected JSR/JSL operand`);
        targetBank = entry.bank;
        targetAddr = parseInt(operand.slice(1), 16);
      }
      const key = callKey(from, op, targetBank, targetAddr);
      assert.ok(edges.has(key), `${entry.id} ${row} has no matching call edge`);
      direct += 1;
    }
  }
  assert.ok(direct > 0, 'expected direct EN JSR/JSL rows');
  assert.equal(indirect.length, 13, `unexpected indirect JSR rows: ${indirect.join('; ')}`);
});

test('every EN inside-entry call target resolves to a decoded code-ASM row start', () => {
  const asm = readJson(enCodeAsmIndexPath);
  const codeIndex = readJson(enCodeIndexPath);
  const byId = new Map(asm.entries.map((entry) => [entry.id, entry]));
  const insideEntryCalls = codeIndex.calls.filter((call) => call.resolution === 'inside-entry');
  assert.ok(insideEntryCalls.length > 0, 'expected EN inside-entry call edges');
  for (const call of insideEntryCalls) {
    const entry = byId.get(call.entryId);
    assert.ok(entry, `${call.from} inside-entry call references missing entry ${call.entryId}`);
    assert.equal(entry.bank, call.targetBank, `${call.from} inside-entry call target bank`);
    const target = /^0x[0-9A-F]+$/i.test(call.target) ? parseInt(call.target, 16) : Number.NaN;
    assert.ok(Number.isInteger(target), `${call.from} inside-entry target ${call.target} is not a hex address`);
    const address = (target & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
    assert.ok(
      entry.rows.some((row) => row.startsWith(`${address}:`)),
      `${call.from} inside-entry target ${call.target} is not a decoded row start in ${call.entryId}`
    );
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
  assert.match(asm, /^; 1617 entries \(1502 confirmed, 115 observed\), 31 stubs, 19 sparse, 48566 instructions, 93872 decoded bytes$/m);
  assert.match(asm, /^; Mode: MF=0 XF=0 1015, MF=1 XF=0 602 \(XF=0 1617, XF=1 0\); 1502 entry-point modes, 115 default M=0 X=0$/m);
  assert.match(asm, /^; Flow: conditional branches, BRA and BRL are followed; JMP\/JML end the entry; other declared function windows are masked$/m);
  assert.match(asm, /^; Bank \$00: 519 entries, 11788 instructions, 25084 bytes$/m);
  assert.match(asm, /^; Bank \$09: 291 entries, 7972 instructions, 13579 bytes$/m);
  assert.equal((asm.match(/^code_b[0-9a-f]{2}_[0-9a-f]{4}:$/gm) ?? []).length, 1617);
  assert.equal((asm.match(/^loc_b[0-9a-f]{2}_[0-9a-f]{4}:$/gm) ?? []).length, 2582);
  assert.equal((asm.match(/^; jp-b[0-9a-f]{2}-[0-9a-f]{4} /gm) ?? []).length, 1617);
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

test('EN code-ASM decoder reproduces the tracked index and renders ASCII ASM', {
  skip: hasEnRom ? false : 'local EN ROM not present'
}, () => {
  const data = readFileSync(enRomPath);
  const tracked = readJson(enCodeAsmIndexPath);
  const codeIndex = readJson(enCodeIndexPath);
  const entryPoints = readJson(enEntryPointsPath);
  const index = decodeCodeAsm(data, codeIndex, entryPoints, { rom: tracked.rom });
  assert.deepEqual(index, tracked);

  const asm = renderCodeAsm(index, data);
  assert.equal(asm, renderCodeAsm(index, data), 'render is deterministic');
  assert.doesNotMatch(asm, /[^\x00-\x7F]/, 'ASM output must be ASCII-only');
  assert.match(asm, /^; Romancing SaGa \(EN\) code-index disassembly$/m);
  assert.match(asm, /^; Generated by npm run code:asm from data\/en\/code\/code-asm\.json$/m);
  assert.match(asm, /^; 1774 entries \(1774 confirmed, 0 observed\), 61 stubs, 20 sparse, 52052 instructions, 101429 decoded bytes$/m);
  assert.match(asm, /^; Mode: MF=0 XF=0 1052, MF=1 XF=0 722 \(XF=0 1774, XF=1 0\); 1774 entry-point modes, 0 default M=0 X=0$/m);
  assert.match(asm, /^; Bank \$00: 560 entries, 11729 instructions, 24976 bytes$/m);
  assert.match(asm, /^; Bank \$01: 257 entries, 11144 instructions, 23361 bytes$/m);
  assert.match(asm, /^; Bank \$03: 128 entries, 3794 instructions, 8438 bytes$/m);
  assert.match(asm, /^; Bank \$09: 291 entries, 7972 instructions, 13579 bytes$/m);
  assert.match(asm, /^; Bank \$20: 42 entries, 1146 instructions, 2527 bytes$/m);
  assert.equal((asm.match(/^code_b[0-9a-f]{2}_[0-9a-f]{4}:$/gm) ?? []).length, 1774);
  assert.equal((asm.match(/^loc_b[0-9a-f]{2}_[0-9a-f]{4}:$/gm) ?? []).length, 2797);
  assert.equal((asm.match(/^; en-b[0-9a-f]{2}-[0-9a-f]{4} /gm) ?? []).length, 1774);
  assert.match(asm, /^; en-b03-80d4 Bank03_Routine_80D4 {2}0x03:80D4-0x03:820C \(119 instructions, 312 bytes; span 312\)$/m);
  assert.match(asm, /^  0x8067 {2}4C D4 80 +JMP \$80D4 {2}; -> code_b03_80d4 Bank03_Routine_80D4$/m);
  assert.match(asm, /^; en-b01-f61b Bank01_Routine_F61B {2}0x01:F61B-0x01:F68E \(51 instructions, 115 bytes; span 115\)$/m);
  assert.match(asm, /^; en-b03-b824 Bank03_Routine_B824 {2}0x03:B824-0x03:B83D \(20 instructions, 25 bytes; span 25\)$/m);
  assert.match(asm, /^; en-b00-ff00 Bank00_Routine_FF00 {2}0x00:FF00-0x00:FF08 \(3 instructions, 8 bytes; span 8\)$/m);
  assert.match(asm, /^  0xFF00 {2}22 40 82 20 +JSL \$20:8240 {2}; -> code_b20_8240 Bank20_Routine_8240$/m);
  assert.match(asm, /^; en-b00-ff10 Bank00_Routine_FF10 {2}0x00:FF10-0x00:FF18 \(3 instructions, 8 bytes; span 8\)$/m);
  assert.match(asm, /^  0xFF14 {2}20 34 A3 +JSR \$A334 {2}; -> code_b00_a334 Bank00_Routine_A334$/m);
  assert.match(asm, /^; en-b00-ff20 Bank00_Routine_FF20 {2}0x00:FF20-0x00:FF28 \(3 instructions, 8 bytes; span 8\)$/m);
  assert.match(asm, /^  0xFF24 {2}20 6B A1 +JSR \$A16B {2}; -> code_b00_a16b Bank00_Routine_A16B$/m);
  assert.match(asm, /^; en-b00-8003 Bank00_Slot_8003 {2}0x00:8003-0x00:8006 \(1 instructions, 3 bytes; span 3\)$/m);
  assert.match(asm, /^code_b00_8003:$/m);
  assert.match(asm, /^  0x8003 {2}4C F3 88 +JMP \$88F3 {2}; -> code_b00_88f3 Bank00_Routine_88F3$/m);
  assert.match(asm, /^; en-b00-88f3 Bank00_Routine_88F3 {2}0x00:88F3-0x00:8964 \(59 instructions, 113 bytes; span 113\)$/m);
  assert.match(asm, /^; Mode MF=1 XF=0 \(entry-point\)  routine  confirmed  sparse=false  stub=false$/m);
  assert.match(asm, /^; en-b00-bea3 Bank00_Routine_BEA3 {2}0x00:BEA3-0x00:BEA8 \(2 instructions, 5 bytes; span 5\)$/m);
  assert.match(asm, /^  0xBEA4 {2}5C 50 84 20 +JML \$20:8450 {2}; -> code_b20_8450 Bank20_Routine_8450$/m);
  assert.match(asm, /^; en-b00-bea8 Bank00_Routine_BEA8 {2}0x00:BEA8-0x00:BEAD \(2 instructions, 5 bytes; span 5\)$/m);
  assert.match(asm, /^; en-b03-8000 Bank03_Slot_8000 {2}0x03:8000-0x03:8003 \(1 instructions, 3 bytes; span 3\)$/m);
  assert.match(asm, /^; Mode MF=0 XF=0 \(entry-point\)  routine  confirmed  sparse=false  stub=true$/m);
  assert.match(asm, /^; en-b00-8006 Bank00_Slot_8006 {2}0x00:8006-0x00:8009 \(1 instructions, 3 bytes; span 3\)$/m);
  assert.match(asm, /^  0x8006 {2}4C 12 83 +JMP \$8312 {2}; -> code_b00_8312 Bank00_Routine_8312$/m);
  assert.match(asm, /^; en-b01-ae35 Bank01_Routine_AE35 {2}0x01:AE35-0x01:AE6B \(23 instructions, 54 bytes; span 54\)$/m);
  assert.match(asm, /^  0xAE6A {2}60 +RTS$/m);
  assert.match(asm, /^; en-b00-a01a Bank00_Routine_A01A {2}0x00:A01A-0x00:A0A5 \(32 instructions, 70 bytes; span 139\)$/m);
  assert.match(asm, /^; Mode MF=1 XF=0 \(entry-point\)  routine  confirmed  sparse=true  stub=false$/m);
  assert.match(asm, /^; en-b00-a4b9 Bank00_Routine_A4B9 {2}0x00:A4B9-0x00:A522 \(52 instructions, 105 bytes; span 105\)$/m);
  assert.match(asm, /^; en-b09-cda2 Bank09_ResolveTilemapAddress {2}0x09:CDA2-0x09:CE24 \(69 instructions, 130 bytes; span 130\)$/m);
  assert.match(asm, /^  0xCE23 {2}60 +RTS$/m);
  assert.match(asm, /^; en-b20-8100 Bank20_Routine_8100 {2}0x20:8100-0x20:820B \(123 instructions, 267 bytes; span 267\)$/m);
  assert.match(asm, /^; en-b20-8450 Bank20_Routine_8450 {2}0x20:8450-0x20:8493 \(27 instructions, 67 bytes; span 67\)$/m);
  assert.match(asm, /^  0x848B {2}5C A8 BE 00 +JML \$00:BEA8 {2}; -> code_b00_bea8 Bank00_Routine_BEA8$/m);
  assert.match(asm, /^  0x848F {2}5C AD BE 00 +JML \$00:BEAD {2}; -> code_b00_bead Bank00_Routine_BEAD$/m);

  const single = renderCodeEntryAsm(index, data, 'en-b00-8003');
  assert.match(single, /^; en-b00-8003 Bank00_Slot_8003 /);
  assert.match(single, /^code_b00_8003:$/m);
  assert.equal(renderCodeEntryAsm(index, data, 'en-b99-8000'), '');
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
  assert.ok(validateCodeAsmIndex(sourceCount, { codeIndex }).errors.some((error) => error.includes('1616 entries, code index has 1617')));

  const sourceInstruction = JSON.parse(JSON.stringify(codeIndex));
  sourceInstruction.entries.find((entry) => entry.id === 'jp-b00-e612').instructions = 99;
  assert.ok(validateCodeAsmIndex(index, { codeIndex: sourceInstruction, entryPoints }).errors.some((error) => error.includes('instructions does not match the code index')));

  const sourceMode = JSON.parse(JSON.stringify(entryPoints));
  sourceMode.entries.find((entry) => entry.bank === 0 && entry.address === '0xE612').mf = 0;
  assert.ok(validateCodeAsmIndex(index, { codeIndex, entryPoints: sourceMode }).errors.some((error) => error.includes('mode does not match the entry-point table')));
});

test('code-ASM validator enforces EN target, ids and entry-point table', () => {
  const index = readJson(enCodeAsmIndexPath);
  const codeIndex = readJson(enCodeIndexPath);
  const entryPoints = readJson(enEntryPointsPath);
  const clone = () => JSON.parse(JSON.stringify(index));

  const target = clone();
  target.target = 'xx';
  assert.ok(validateCodeAsmIndex(target).errors.some((error) => error.includes('target must be jp or en')));

  const source = clone();
  source.source.codeIndex = 'data/jp/code/index.json';
  assert.ok(validateCodeAsmIndex(source).errors.some((error) => error.includes('source must name the EN code index')));

  const id = clone();
  id.entries[0].id = 'jp-b00-8003';
  assert.ok(validateCodeAsmIndex(id).errors.some((error) => error.includes('invalid id')));

  const wrongEntryPoints = validateCodeAsmIndex(index, { codeIndex, entryPoints: readJson(entryPointsPath) });
  assert.ok(wrongEntryPoints.errors.some((error) => error.includes('Entry-point table targets jp, expected en')));
  assert.deepEqual(validateCodeAsmIndex(index, { codeIndex, entryPoints }).errors, []);
});

test('code --check validates both tracked indexes and rejects bad targets and ids', () => {
  const check = runCli(['--check', '--json']);
  assert.equal(check.status, 0, check.stdout);
  const parsed = JSON.parse(check.stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.summary.entries, 1617);
  assert.equal(parsed.summary.instructions, 48566);
  assert.equal(parsed.summary.bytes, 93872);
  assert.equal(parsed.summary.modeSources.default, 115);

  const enCheck = runCli(['--target=en', '--check', '--json']);
  assert.equal(enCheck.status, 0, enCheck.stdout);
  const enParsed = JSON.parse(enCheck.stdout);
  assert.equal(enParsed.ok, true);
  assert.equal(enParsed.summary.entries, 1774);
  assert.equal(enParsed.summary.instructions, 52052);
  assert.equal(enParsed.summary.bytes, 101429);
  assert.equal(enParsed.summary.modeSources.entryPoint, 1774);
  assert.equal(enParsed.summary.modeSources.default, 0);

  const unknown = runCli(['--target=xx']);
  assert.equal(unknown.status, 1);
  assert.match(unknown.stdout, /Unknown target "xx"/);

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

  const enResult = runCode({ target: 'en', entry: 'en-b00-8003' });
  if (hasEnRom) {
    assert.equal(enResult.ok, true);
    assert.equal(enResult.entry.id, 'en-b00-8003');
    assert.match(enResult.asm, /^; en-b00-8003 Bank00_Slot_8003 /);
    assert.match(enResult.asm, /^code_b00_8003:$/m);
  } else {
    assert.equal(enResult.blocked, true);
  }
});

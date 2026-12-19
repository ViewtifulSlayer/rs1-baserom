import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { OPCODES, SUBS, OPCODE_BY_OP, SUB_BY_SUB } from '../lib/command-pool-spec.mjs';
import {
  POOL,
  POOL_HANDLERS,
  decodeCommandPool,
  readPoolTable,
  readWord,
  renderEntryAsm,
  renderHandlersAsm,
  renderPoolAsm,
  validatePoolHandlersIndex,
  validatePoolIndex
} from '../lib/command-pool.mjs';
import { PATHS, readJson } from '../lib/io.mjs';
import { runPool } from '../commands/pool.mjs';

const CLI = join(PATHS.src, 'cli.mjs');
const jpRomPath = join(PATHS.roms, 'romancing-saga-jp.sfc');
const poolIndexPath = join(PATHS.dbJp, 'code', 'pool.json');
const handlerIndexPath = join(PATHS.dbJp, 'code', 'pool-handlers.json');
const hasRom = existsSync(jpRomPath);

function runCli(args) {
  return spawnSync(process.execPath, [CLI, 'pool', ...args], {
    cwd: PATHS.root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' }
  });
}

function runbookTable(heading, nextHeading) {
  const text = readFileSync(join(PATHS.root, 'RUNBOOK.md'), 'utf8');
  const start = text.indexOf(heading);
  assert.notEqual(start, -1, `RUNBOOK heading ${heading} is missing`);
  const end = text.indexOf(nextHeading, start + heading.length);
  assert.notEqual(end, -1, `RUNBOOK heading ${nextHeading} is missing`);
  const section = text.slice(start, end);
  return section
    .split('\n')
    .filter((line) => line.startsWith('| ') && !line.startsWith('| ---') && !line.includes('| Op |') && !line.includes('| Sub |'))
    .map((line) => {
      const parts = line.split('|').slice(1, -1).map((cell) => cell.trim());
      // The $00-$03 effect cell contains a literal "|" inside a code span.
      return parts.length > 4 ? [parts[0], parts[1], parts[2], parts.slice(3).join(' | ')] : parts;
    });
}

function stripCode(text) {
  return text.replaceAll('`', '');
}

function expandCell(cell) {
  const codes = [];
  for (const match of cell.matchAll(/\$([0-9A-F]{2})(?:-\$([0-9A-F]{2}))?/g)) {
    const first = Number.parseInt(match[1], 16);
    const last = match[2] ? Number.parseInt(match[2], 16) : first;
    for (let value = first; value <= last; value += 1) codes.push(value);
  }
  return codes;
}

test('command-pool spec matches the RUNBOOK opcode and $40 sub tables', () => {
  const opRows = runbookTable('#### 5.24.3 The 60-opcode table', '#### 5.24.4');
  let opCount = 0;
  for (const [opCell, handlerCell, bytesCell, effectCell] of opRows) {
    const handler = stripCode(handlerCell);
    const operands = Number.parseInt(bytesCell, 10);
    assert.ok(Number.isInteger(operands), `unparsed operand count ${bytesCell}`);
    for (const op of expandCell(opCell)) {
      const entry = OPCODE_BY_OP.get(op);
      assert.ok(entry, `RUNBOOK opcode ${op} is missing from the spec`);
      assert.equal(entry.handler, handler, `opcode ${op} handler`);
      assert.equal(entry.operands, operands, `opcode ${op} operands`);
      assert.equal(entry.effect, stripCode(effectCell), `opcode ${op} effect`);
      opCount += 1;
    }
  }
  assert.equal(opCount, OPCODES.length, 'RUNBOOK opcode row count');
  assert.equal(new Set(OPCODES.map((entry) => entry.op)).size, OPCODES.length, 'duplicate spec opcode');

  const subRows = runbookTable('#### 5.24.5 The `$40` sub-table', '#### 5.24.6');
  let subCount = 0;
  for (const [subCell, handlerCell, opsCell, effectCell] of subRows) {
    const handler = stripCode(handlerCell);
    const operands = Number.parseInt(opsCell, 10);
    assert.ok(Number.isInteger(operands), `unparsed sub operand count ${opsCell}`);
    for (const sub of expandCell(subCell)) {
      const entry = SUB_BY_SUB.get(sub);
      assert.ok(entry, `RUNBOOK sub ${sub} is missing from the spec`);
      assert.equal(entry.handler, handler, `sub ${sub} handler`);
      assert.equal(entry.operands, operands, `sub ${sub} operands`);
      assert.equal(entry.effect, stripCode(effectCell), `sub ${sub} effect`);
      subCount += 1;
    }
  }
  assert.equal(subCount, SUBS.length, 'RUNBOOK sub row count');
  assert.equal(new Set(SUBS.map((entry) => entry.sub)).size, SUBS.length, 'duplicate spec sub');
});

test('boundary table reads the split word, 1025 words and the empty spans', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  const data = readFileSync(jpRomPath);
  const table = readPoolTable(data);
  assert.equal(table.split, 0x036A);
  assert.equal(table.words.length, POOL.boundaryWords);
  assert.equal(table.words.at(-1), 0x0000);
  assert.equal(table.entries[1023].limit, POOL.finalLimit);
  assert.equal(readWord(data, 0x1C, 0xA620), 0x0000);
  assert.equal(readWord(data, 0x1C, 0xAE20), 0x0000);
  assert.equal(table.words[0], 0x0000);
  assert.equal(table.words[1], 0x0025);
  for (let i = 1; i < table.words.length - 1; i += 1) {
    const previous = table.words[i - 1];
    const current = table.words[i];
    if (i === table.split) {
      // The split moves the pair from $1A/$1B to $1C; the raw word resets there.
      assert.equal(current, 0x01A0, 'entry 874 starts at $1C:$81A0');
      assert.equal(table.entries[874].bank, 0x1C);
      assert.equal(table.entries[874].start, 0x81A0);
    } else {
      assert.ok(current >= previous, `boundary word ${i} steps backwards`);
    }
  }
  const rawEmpty = table.entries.filter((entry) => entry.start >= entry.limit);
  assert.deepEqual(rawEmpty.map((entry) => entry.index), [146, 408, 873, 1023]);
  assert.deepEqual(table.entries.filter((entry) => entry.wrap).map((entry) => entry.index), [408, 873]);
  assert.deepEqual(table.entries.filter((entry) => entry.empty).map((entry) => entry.index), [146, 1023]);
  assert.equal(table.entries.length, 1024);
});

test('command-pool decoder reproduces the verified census', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  const data = readFileSync(jpRomPath);
  const index = decodeCommandPool(data, { rom: { path: 'roms/romancing-saga-jp.sfc' } });
  const summary = index.summary;
  assert.equal(summary.entries, 1024);
  assert.equal(summary.rawEmpty, 4);
  assert.equal(summary.decoded, 1020);
  assert.deepEqual(summary.byBank, { '0x1A': 407, '0x1B': 464, '0x1C': 149 });
  assert.equal(summary.blocks, 2578);
  assert.equal(summary.entryCommands, 23903);
  assert.equal(summary.allCommands, 58806);
  assert.equal(summary.glyphTokens, 41653);
  assert.equal(summary.kanjiTokens, 1787);
  assert.equal(summary.textRuns, 4862);
  assert.equal(summary.textRunsResolved, 1724);
  assert.equal(summary.textRunsUnresolved, 3138);
  assert.equal(summary.textTokens, 43440);
  assert.equal(summary.textBytes, 45227);
  assert.equal(summary.switches, 1698);
  assert.equal(summary.highSwitches, 37);
  assert.equal(summary.highEntrySwitches, 17);
  assert.equal(summary.pushes, 439);
  assert.equal(summary.pushHighInRange, 7);
  assert.equal(summary.pushOutOfRange, 10);
  assert.equal(summary.op1e, 257);
  assert.equal(summary.op1eEntry, 105);
  assert.equal(summary.sub40Entry, 181);
  assert.equal(summary.sub40All, 409);
  assert.equal(summary.sub40EntryDistinct, 20);
  assert.equal(summary.sub40AllDistinct, 38);
  assert.equal(summary.rosterEdits.entry, 12);
  assert.equal(summary.rosterEdits.entryEntries, 10);
  assert.equal(summary.rosterEdits.all, 67);
  assert.equal(summary.rosterEdits.allEntries, 52);
  assert.equal(summary.rosterEdits.sub45, 0);
  assert.equal(summary.rosterEdits.sub46, 36);
  assert.equal(summary.rosterEdits.sub47, 31);
  assert.equal(summary.rosterEdits.sub48, 0);
  assert.equal(summary.deadSpans, 39);
  assert.deepEqual(summary.entryEnd, {
    'limit-exact': 436,
    switch: 535,
    'switch-exact': 39,
    'restart-exact': 2,
    overran: 8
  });
  assert.equal(summary.entryEnd.stop, undefined);
  assert.equal(summary.overranWalks, 8);

  assert.equal(index.wrapSpans.length, 2);
  assert.deepEqual(index.wrapSpans.map((span) => span.index), [408, 873]);
  assert.equal(index.withWrap.decoded, 1022);
  assert.equal(index.withWrap.blocks, 2585);
  assert.equal(index.withWrap.entryCommands, 23907);
  assert.equal(index.withWrap.allCommands, 59241);
  assert.equal(index.withWrap.glyphTokens, 41993);
  assert.equal(index.withWrap.kanjiTokens, 1806);
  assert.equal(index.withWrap.textRuns, 4887);
  assert.equal(index.withWrap.textRunsResolved, 1727);
  assert.equal(index.withWrap.textRunsUnresolved, 3160);
  assert.equal(index.withWrap.switches, 1703);
  assert.equal(index.withWrap.pushes, 441);
  assert.equal(index.withWrap.rosterEdits.all, 69);
  assert.equal(index.withWrap.rosterEdits.allEntries, 53);
  assert.equal(index.withWrap.deadSpans, 39);

  // Entry 0 is the canonical first span: one block, with $3F pairs as kanji tokens.
  const first = index.entries[0];
  assert.equal(first.status, 'decoded');
  assert.equal(first.bank, '0x1A');
  assert.equal(first.start, '0x8000');
  assert.equal(first.limit, '0x8025');
  assert.equal(first.blocks.length, 1);
  assert.equal(first.blocks[0].why, 'limit');
  assert.ok(first.blocks[0].commands.startsWith(
    '0x1A:0x8000:0x11:-:1 0x1A:0x8001:0x40:0x73:3 0x1A:0x8004:0x3F:-:2 0x1A:0x8006:0x3F:-:2 0x1A:0x8008:0x12:-:1 0x1A:0x8009:0x10:-:1 0x1A:0x800A:0x8C:-:1 0x1A:0x800B:0xAA:-:1 0x1A:0x800C:0xFF:-:1'
  ));
  assert.equal(index.entries.some((entry) => entry.blocks.some((block) => block.why === 'stop')), false);

  // Text runs hold codec-decoded text; placeholders stay for unmapped glyphs.
  assert.equal(index.textRuns.length, 4887);
  assert.equal(index.textRuns.filter((run) => run.wrap).length, 25);
  const openingRun = index.textRuns.find((run) => run.entry === 0 && run.addr === '0x800A');
  assert.deepEqual(openingRun, {
    entry: 0,
    block: 0,
    bank: '0x1A',
    addr: '0x800A',
    wrap: false,
    tokens: 9,
    glyphs: 8,
    kanji: 1,
    bytes: 10,
    unresolved: 3,
    text: 'うむ{GFF}いい{K5B}だな{GFF}'
  });
  const wrapRun = index.textRuns.find((run) => run.entry === 873 && run.addr === '0xFFF7');
  assert.equal(wrapRun.wrap, true);
  assert.equal(wrapRun.kanji, 3);
  assert.equal(wrapRun.text, 'こちらに{GFF}{K62}の{K14}と{K15}が{GFF}ほうむられていると…');

  // Entry 876 is the map-record launch: 3 blocks and an overran $40 4B at the end.
  const mapLaunch = index.entries[876];
  assert.equal(mapLaunch.blocks.length, 3);
  assert.equal(mapLaunch.blocks.at(-1).why, 'overran');
  assert.ok(mapLaunch.blocks[0].commands.includes('0x1C:0x81C0:0x28:-:3 0x1C:0x81C3:0x03:-:2'));
  assert.ok(mapLaunch.blocks.at(-1).commands.startsWith('0x1C:0x81D0:0x40:0x4B:5'));
  assert.equal(index.unresolved.some((item) => item.entry === 876), true);
  assert.equal(index.unresolved.some((item) => item.entry === 367 && item.why.includes('no sub')), true);

  // The 17 entry-block high switches and the ten roster-edit entries.
  assert.equal(index.switches.filter((item) => item.target >= 0x036A && item.entryBlock).length, 17);
  assert.deepEqual(
    [...new Set(index.rosterEdits.filter((item) => item.entryBlock).map((item) => item.entry))],
    [1, 3, 66, 525, 533, 556, 579, 635, 661, 845]
  );
  assert.deepEqual(
    index.rosterEdits.filter((item) => item.entryBlock).map((item) => `${item.entry}:${item.sub}:${item.operand}`),
    [
      '1:0x47:0x08',
      '1:0x47:0x1D',
      '1:0x47:0x1E',
      '3:0x46:0x05',
      '66:0x46:0x07',
      '525:0x46:0x00',
      '533:0x46:0x01',
      '556:0x47:0x0D',
      '579:0x46:0x06',
      '635:0x46:0x0B',
      '661:0x46:0x33',
      '845:0x46:0x08'
    ]
  );
});

test('tracked command-pool index is current and valid', () => {
  const index = readJson(poolIndexPath);
  const result = validatePoolIndex(index);
  assert.deepEqual(result.errors, []);
  assert.equal(index.summary.blocks, 2578);
  assert.equal(index.summary.decoded, 1020);
  assert.equal(index.entries.length, 1024);
  assert.equal(index.textRuns.length, 4887);
});

test('tracked command-handler index covers the 5.24 handlers and cross-checks the code index', () => {
  const handlers = readJson(handlerIndexPath);
  const result = validatePoolHandlersIndex(handlers);
  assert.deepEqual(result.errors, []);
  assert.equal(POOL_HANDLERS.count, 171);
  assert.equal(handlers.handlers.length, 171);
  assert.deepEqual(handlers.summary, {
    handlers: 171,
    ghidraBodies: 167,
    indexedBodies: 4,
    instructions: 3309,
    bytes: 6981,
    spanBytes: 7056,
    gapBytes: 75,
    exits: 28,
    withExits: 25
  });

  const byAddress = new Map(handlers.handlers.map((handler) => [handler.address, handler]));
  const entryCommand = byAddress.get('0xA176');
  assert.deepEqual(entryCommand.labels, [
    'op_04', 'op_05', 'op_06', 'op_07', 'op_08', 'op_09', 'op_0A', 'op_0B', 'op_0C', 'op_0D', 'op_0E', 'op_0F'
  ]);
  assert.equal(entryCommand.rows[0], 'A176:3:STA $15F1');
  assert.equal(entryCommand.rows.includes('A184:4:JSL $01:8005'), true);
  assert.equal(entryCommand.rows.at(-1), 'A18D:3:JMP $A0D2');

  // op_1A is the restart tail inside Bank00_Routine_A0A5: PLX; BRA $A0D7.
  const restart = byAddress.get('0xA151');
  assert.deepEqual(restart.labels, ['op_1A']);
  assert.equal(restart.codeIndexId, 'jp-b00-a0a5');
  assert.deepEqual(restart.rows, ['A151:1:PLX', 'A152:2:BRA $A0D7']);

  // op_40 is the $40 sub-dispatch: the indexed jump becomes JMP ($A238,X).
  const dispatch = byAddress.get('0xA227');
  assert.equal(dispatch.codeIndexId, 'jp-b00-a227');
  assert.equal(dispatch.rows.at(-1), 'A235:3:JMP ($A238,X)');

  // op_3F is the $A443 kanji-prefix handler, traced in the same bank-0 project.
  const kanjiPrefix = byAddress.get('0xA443');
  assert.deepEqual(kanjiPrefix.labels, ['op_3F']);
  assert.equal(kanjiPrefix.codeIndexId, 'jp-b00-a443');
  assert.deepEqual(kanjiPrefix.codeIndexBody, ['0xA443', '0xA498']);
  assert.equal(kanjiPrefix.rows[0], 'A443:1:PHX');
  assert.equal(kanjiPrefix.rows[2], 'A445:2:CMP #$3F');
  assert.equal(kanjiPrefix.rows.at(-1), 'A497:1:RTS');

  // The shared no-op at $A223 carries the eleven subcommands that point to it.
  const noop = byAddress.get('0xA223');
  assert.equal(noop.labels.length, 11);
  assert.equal(noop.labels[0], 'sub_08');
  assert.equal(noop.labels.at(-1), 'sub_5A');

  // Only two handler bodies jump over undecoded bytes: $AE26 (3 bytes) and $D1A8 (62 + 10).
  const gaps = handlers.handlers.filter((handler) => handler.gaps);
  assert.deepEqual(gaps.map((handler) => handler.address), ['0xAE26', '0xD1A8']);
  assert.deepEqual(gaps[0].gaps, [{ start: '0xAEB7', end: '0xAEB9' }]);
  assert.deepEqual(gaps[1].gaps, [
    { start: '0xD364', end: '0xD3A1' },
    { start: '0xD3EA', end: '0xD3F3' }
  ]);

  const codeIndex = readJson(join(PATHS.dbJp, 'code', 'index.json'));
  const bank0 = codeIndex.entries.filter((entry) => entry.bank === 0);
  const byId = new Map(bank0.map((entry) => [entry.id, entry]));
  for (const handler of handlers.handlers) {
    if (handler.codeIndexId === undefined) continue;
    const entry = byId.get(handler.codeIndexId);
    assert.ok(entry, `missing code index entry ${handler.codeIndexId}`);
    assert.deepEqual(entry.body, handler.codeIndexBody, `${handler.address} code index body`);
    const start = Number.parseInt(handler.address, 16);
    assert.ok(start >= Number(entry.body[0]) && start < Number(entry.body[1]), `${handler.address} sits in ${entry.id}`);
  }
  // The 167 traced bodies avoid every bank-0 code-index body.
  for (const handler of handlers.handlers) {
    if (handler.codeIndexId !== undefined) continue;
    const start = Number.parseInt(handler.address, 16);
    const extent = Number.parseInt(handler.extent, 16);
    const owner = bank0.find((entry) => start < Number(entry.body[1]) && extent > Number(entry.body[0]));
    assert.equal(owner, undefined, `${handler.address} overlaps ${owner?.id}`);
  }
  // Every branch exit lands inside another handler or an indexed bank-0 routine.
  const handlerRanges = handlers.handlers.map((handler) => [
    Number.parseInt(handler.address, 16),
    Number.parseInt(handler.extent, 16)
  ]);
  const insideAny = (target) => handlerRanges.some(([start, end]) => target >= start && target < end)
    || bank0.some((entry) => target >= Number(entry.body[0]) && target < Number(entry.body[1]));
  for (const handler of handlers.handlers) {
    for (const exit of handler.exits) {
      assert.ok(insideAny(Number.parseInt(exit, 16)), `${handler.address} exit ${exit} is not inside mapped code`);
    }
  }
});

test('command-handler index validator rejects tampering', () => {
  const original = readJson(handlerIndexPath);
  const mutate = (change) => {
    const copy = JSON.parse(JSON.stringify(original));
    change(copy);
    return validatePoolHandlersIndex(copy).errors;
  };
  assert.ok(mutate((copy) => { copy.handlers.pop(); }).length > 0, 'missing handler');
  assert.ok(mutate((copy) => { copy.handlers[1].extent = '0xA191'; }).length > 0, 'extent');
  assert.ok(mutate((copy) => { copy.handlers[1].labels = ['op_04']; }).length > 0, 'labels');
  assert.ok(mutate((copy) => { copy.handlers[1].rows[0] = 'A176:9:STA $15F1'; }).length > 0, 'row length');
  assert.ok(mutate((copy) => { copy.handlers[1].rows[3] = 'A17F:1:BRK'; }).length > 0, 'BRK row');
  assert.ok(mutate((copy) => { copy.handlers[1].rows[0] = 'A17F:1:PHX'; }).length > 0, 'first row');
  assert.ok(mutate((copy) => { copy.handlers[1].rows[1] = 'A176:3:JSR $A16B'; }).length > 0, 'overlapping row');
  assert.ok(mutate((copy) => { copy.handlers[1].exits = ['0xA0D2']; }).length > 0, 'exit');
  assert.ok(mutate((copy) => { copy.handlers[0].mf = 0; }).length > 0, 'mode');
  assert.ok(mutate((copy) => { copy.summary.instructions += 1; }).length > 0, 'summary');
  assert.ok(mutate((copy) => { copy.handlers[2].address = copy.handlers[1].address; }).length > 0, 'duplicate');
});

test('command-pool ASM export is deterministic, ASCII-only and names control flow', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  const data = readFileSync(jpRomPath);
  const index = decodeCommandPool(data, { rom: { path: 'roms/romancing-saga-jp.sfc' } });

  const first = renderEntryAsm(index, data, 0);
  assert.match(first, /^; Entry 0000 {2}0x1A:0x8000-0x1A:0x8025 {2}\(37 bytes\) {2}status decoded/m);
  assert.match(first, /^entry_0000:$/m);
  assert.match(first, /0x1A:0x8000 {2}11 +op_11/);
  assert.match(first, /0x1A:0x8001 {2}40 73 E7 +sub_73 0xE7/);
  assert.match(first, /0x1A:0x8004 {2}3F 14 +kanji 0x14/);
  assert.match(first, /0x1A:0x8006 {2}3F 5A +kanji 0x5A/);
  assert.match(first, /0x1A:0x800A {2}8C +glyph 0x8C/);
  assert.doesNotMatch(first, /0x1A:0x8004 {2}3F +stop/);
  assert.ok(first.includes('; text 0x1A:0x800A (9 tokens, 10 bytes): "\\u3046\\u3080{GFF}\\u3044\\u3044{K5B}\\u3060\\u306A{GFF}"'));

  const empty = renderEntryAsm(index, data, 146);
  assert.match(empty, /empty span/);
  assert.match(empty, /^entry_0146:$/m);
  assert.doesNotMatch(empty, /\n {2}0x1A/);

  const wrap = renderEntryAsm(index, data, 408);
  assert.match(wrap, /status wrap/);
  assert.match(wrap, /0x1A:0xFFFB-0x1B:0x8042/);
  assert.match(wrap, /0x1A:0xFFFE {2}01 99 +switch 0x0199/);

  const overran = renderEntryAsm(index, data, 876);
  assert.match(overran, /; unresolved: overran at 0x1C:0x81D5/);
  assert.match(overran, /ends overran/);

  const dataIsland = renderEntryAsm(index, data, 367);
  assert.match(dataIsland, /; unresolved: no sub \$E9 at 0x1A:0xF9FC/);
  assert.match(dataIsland, /\.byte \$40, \$E9/);

  const asm = renderPoolAsm(index, data);
  assert.equal(asm, renderPoolAsm(index, data), 'render is deterministic');
  assert.doesNotMatch(asm, /[^\x00-\x7F]/, 'ASM output must be ASCII-only');
  assert.match(asm, /; Primary census: 1020 decoded, 4 raw-empty \(2 of them wrap spans\), 2578 blocks, 23903 entry commands, 58806 all-block commands/);
  assert.match(asm, /; With wrap spans: 1022 decoded, 2585 blocks, 23907 entry commands/);
  assert.match(asm, /; Text: 41653 single-tile glyph tokens, 1787 kanji-prefix tokens, 4862 text runs \(1724 resolved, 3138 unresolved\); with wrap spans 43799 tokens in 4887 runs/);
  assert.match(asm, /; Roster edits \(\$40 \$45-\$48\): 67 across 52 entries \(entry blocks: 12 across 10\)/);
  assert.doesNotMatch(asm, / +stop +;/);
  assert.equal((asm.match(/^entry_\d{4}:$/gm) ?? []).length, 1024);

  const handlers = readJson(handlerIndexPath);
  const withHandlers = renderPoolAsm(index, data, handlers);
  assert.equal(withHandlers, renderPoolAsm(index, data, handlers), 'handler render is deterministic');
  assert.doesNotMatch(withHandlers, /[^\x00-\x7F]/, 'handler ASM must be ASCII-only');
  assert.match(withHandlers, /; Command handlers: 171 \(4 inside indexed routines\), 3309 instructions, 6981 bytes, 25 handlers with 28 branch exits/);
  assert.match(withHandlers, /^handler_A176:$/m);
  assert.match(withHandlers, /^; Labels: op_3F$/m);
  assert.match(withHandlers, /^handler_A443:$/m);
  assert.match(withHandlers, /0xA443 {2}DA +PHX/);
  assert.match(withHandlers, /0xA445 {2}C9 3F +CMP #\$3F/);
  assert.match(withHandlers, /0xA176 {2}8D F1 15 +STA \$15F1/);
  assert.match(withHandlers, /^; Labels: op_04 op_05 op_06 /m);
  assert.match(withHandlers, /^; Branch exits: 0xA7BE$/m);
  assert.match(withHandlers, /^handler_A151:$/m);
  assert.match(withHandlers, /0xA152 {2}80 83 +BRA \$A0D7/);
  assert.match(withHandlers, /^; In code index: jp-b00-a0a5 \(0xA0A5-0xA16B\)$/m);
  assert.match(withHandlers, /^; Undecoded gaps: 0xD364-0xD3A1, 0xD3EA-0xD3F3$/m);
  assert.equal((withHandlers.match(/^handler_[0-9A-F]{4}:$/gm) ?? []).length, 171);
  assert.ok(withHandlers.indexOf('entry_1023:') < withHandlers.indexOf('handler_A151:'), 'pool entries come first');
  assert.equal(renderHandlersAsm(handlers, data).join('\n').includes('handler_CB7B:'), true);
});

test('pool --check validates the tracked index and rejects the EN target', () => {
  const check = runCli(['--check', '--json']);
  assert.equal(check.status, 0, check.stdout);
  const parsed = JSON.parse(check.stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.summary.blocks, 2578);
  assert.equal(parsed.handlers.handlers, 171);
  assert.equal(parsed.handlers.instructions, 3309);

  const en = runCli(['--target=en']);
  assert.equal(en.status, 1);
  assert.match(en.stdout, /mapped for JP only/);

  const badEntry = runCli(['--entry=1024']);
  assert.equal(badEntry.status, 1);
  assert.match(badEntry.stdout, /--entry needs an index from 0 to 1023/);
});

test('runPool --entry renders a single entry and validates its flag', () => {
  const ok = runPool({ entry: 0, silent: true, ...(hasRom ? {} : {}) });
  if (hasRom) {
    assert.equal(ok.ok, true);
    assert.match(ok.asm, /^; Entry 0000/);
  } else {
    assert.equal(ok.blocked, true);
  }
});

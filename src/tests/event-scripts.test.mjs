import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  EVENT_SCRIPTS,
  EVENT_TABLES,
  decodeEventScripts,
  renderEventScriptAsm,
  renderEventScriptsAsm,
  validateEventScriptsIndex
} from '../lib/event-scripts.mjs';
import { PATHS, readJson } from '../lib/io.mjs';
import { runEvents } from '../commands/events.mjs';

const CLI = join(PATHS.src, 'cli.mjs');
const jpRomPath = join(PATHS.roms, 'romancing-saga-jp.sfc');
const eventsIndexPath = join(PATHS.dbJp, 'code', 'event-scripts.json');
const opcodesPath = join(PATHS.dbJp, 'code', 'opcodes.json');
const hasRom = existsSync(jpRomPath);

function runCli(args) {
  return spawnSync(process.execPath, [CLI, 'events', ...args], {
    cwd: PATHS.root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' }
  });
}

test('tracked event-script index is current and valid', () => {
  const index = readJson(eventsIndexPath);
  const result = validateEventScriptsIndex(index);
  assert.deepEqual(result.errors, []);

  assert.equal(index.entries.length, 13);
  assert.equal(index.secondaryEntries.length, 26);
  assert.equal(index.table.cpu, '0x1D:8000');
  assert.equal(index.table.fileOffset, '0x0E8000');
  assert.equal(index.table.sentinel, '0x0000');
  assert.equal(index.table.poolTail, '0xBE42');
  assert.deepEqual(index.table.pointers, [
    '0xB6B9', '0xB4C9', '0xB9E9', '0xBD0A', '0xBD0E', '0xBD25', '0xBD29',
    '0xBE27', '0xBE2E', '0xB5BB', '0xB61B', '0xBCEF', '0xBA05'
  ]);

  const summary = index.summary;
  assert.equal(summary.entries, 13);
  assert.equal(summary.decodedEntries, 13);
  assert.equal(summary.entrySegments, 80);
  assert.equal(summary.withinEntrySegments, 50);
  assert.equal(summary.entryCommands, 1418);
  assert.equal(summary.entryAllCommands, 2319);
  assert.deepEqual(summary.targets, { goto: 61, scriptJsr: 26, call: 2 });
  assert.equal(summary.secondaryPointers, 26);
  assert.equal(summary.secondaryDecoded, 25);
  assert.equal(summary.secondaryInvalid, 1);
  assert.equal(summary.secondarySegments, 69);
  assert.equal(summary.secondaryCommands, 1064);
  assert.deepEqual(summary.scriptJsr, {
    seedCommands: 110,
    seedTargets: 27,
    targets: 97,
    segments: 363,
    commands: 60023,
    terminated: 286,
    truncated: 77,
    problems: 0
  });
  assert.equal(summary.coveredBytes, 14996);
  assert.equal(summary.coveragePercent, 66.05);
  assert.equal(index.pool.bytes, 22704);
  assert.equal(index.pool.cpuStart, '0x1D:8050');
  assert.equal(index.pool.cpuEnd, '0x1D:D900');

  assert.equal(index.entries[0].name, 'cave-overlay');
  assert.equal(index.entries[0].pointer, '0xB6B9');
  assert.equal(index.entries[0].end, '0xB9E9');
  assert.equal(index.entries[0].size, 816);
  assert.equal(index.entries[0].commands, 360);
  assert.deepEqual(index.entries[3], {
    id: 3,
    name: 'town-forwarder-a',
    pointer: '0xBD0A',
    end: '0xBD0E',
    size: 4,
    segments: 1,
    withinEntrySegments: 1,
    commands: 1,
    allCommands: 1,
    truncated: 0,
    problems: 0,
    status: 'decoded',
    targets: { goto: [], scriptJsr: ['0xD7A5'], call: [] }
  });
  assert.equal(index.entries[12].segments, 38);
  assert.equal(index.entries[12].commands, 704);
  assert.equal(index.entries[12].allCommands, 1586);

  const invalid = index.secondaryEntries.find((entry) => entry.status === 'invalid');
  assert.equal(invalid.id, 14);
  assert.equal(invalid.pointer, '0x8C7C');
  assert.match(invalid.reason, /truncated at 0x927B: opcode 0x13 is outside the 13-entry table/);
  assert.deepEqual(index.secondaryTable.pointers.slice(0, 5), ['0x8050', '0xBD05', '0xBE2E', '0xBE42', '0xBE47']);
  assert.equal(index.secondaryEntries[0].segments, 9);
  assert.equal(index.secondaryEntries[0].commands, 76);

  assert.equal(index.scriptJsr.limit, '0xD900');
  assert.equal(index.scriptJsr.seedCommands, 110);
  assert.deepEqual(index.scriptJsr.seedTargets, [
    '0x807C', '0xB44B', '0xBE19', '0xC08F', '0xC3B5', '0xC3E3', '0xC3EE', '0xC5AE', '0xD1A9',
    '0xD1B0', '0xD2B1', '0xD384', '0xD390', '0xD3F1', '0xD439', '0xD447', '0xD455', '0xD4FD',
    '0xD51F', '0xD52B', '0xD6BE', '0xD719', '0xD720', '0xD735', '0xD7A5', '0xD7DA', '0xD8BD'
  ]);
  assert.equal(index.scriptJsr.targets.length, 97);
  assert.equal(index.scriptJsr.targets[0], '0x807C');
  assert.equal(index.scriptJsr.segments.length, 363);
  assert.deepEqual(index.scriptJsr.sources, { seed: 27, goto: 267, jsr: 69 });
  assert.deepEqual(index.scriptJsr.truncations, [
    { address: '0x927B', reason: 'opcode 0x13 is outside the 13-entry table', segments: 41 },
    { address: '0x97F9', reason: 'opcode 0x16 is outside the 13-entry table', segments: 36 }
  ]);
  assert.deepEqual(index.scriptJsr.problems, []);
  assert.deepEqual(index.scriptJsr.segments[0], {
    start: '0x807C', source: 'seed', commands: 513, end: '0x8AAB', terminated: true, truncated: null
  });
  assert.deepEqual(index.scriptJsr.segments.find((segment) => segment.start === '0xD7A5'), {
    start: '0xD7A5', source: 'seed', commands: 80, end: '0xD8F8', terminated: true, truncated: null
  });
  assert.deepEqual(index.scriptJsr.segments[index.scriptJsr.segments.length - 1], {
    start: '0xD8F3', source: 'jsr', commands: 3, end: '0xD8F8', terminated: true, truncated: null
  });

  assert.equal(index.tables.eventRecords.cpu, '0x1D:D900');
  assert.equal(index.tables.eventRecords.stride, 12);
  assert.equal(index.tables.eventRecords.count, 128);
  assert.equal(index.tables.eventRecords.firstRecord, '840600000003FF100008800D');
  assert.equal(index.tables.eventRecords.lastRecord, '0000000000FFFF00000380BA');
  assert.equal(index.tables.eventAux.cpu, '0x1D:DF00');
  assert.equal(index.tables.eventAux.stride, 5);
  assert.equal(index.tables.eventAux.count, 128);
  assert.equal(index.tables.spellEntries.cpu, '0x1D:E180');
  assert.equal(index.tables.spellEntries.stride, 12);
  assert.equal(index.tables.spellEntries.count, 80);
  assert.equal(index.tables.eventBlocks.cpu, '0x1D:E540');
  assert.equal(index.tables.eventBlocks.stride, 48);
  assert.equal(index.tables.eventBlocks.count, 64);
  assert.equal(index.tables.eventWords.cpu, '0x1D:F140');
  assert.equal(index.tables.eventWords.stride, 2);
  assert.equal(index.tables.eventWords.count, 256);

  assert.equal(index.enemySpellUsageLead.status, 'reported');
  assert.equal(index.enemySpellUsageLead.nonzeroBytes, 21);
  assert.deepEqual(index.enemySpellUsageLead.values, [1]);
  assert.equal(index.enemySpellUsageLead.firstNonzero, '0xF630');
  assert.equal(index.enemySpellUsageLead.lastNonzero, '0xF64E');
  assert.equal(index.dialoguePool.status, 'located');
  assert.match(index.dialoguePool.where, /\$1A\/\$1B\/\$1C/);
});

test('event-script table matches the opcodes.json script table and EVENT_TABLES', () => {
  const index = readJson(eventsIndexPath);
  const spec = readJson(opcodesPath);
  assert.equal(spec.scriptTable.count, EVENT_SCRIPTS.tableCount);
  assert.equal(spec.scriptTable.poolTail, '0xBE42');
  assert.deepEqual(
    spec.scriptTable.pointers.map((pointer) => pointer.toLowerCase()),
    index.table.pointers.map((pointer) => pointer.toLowerCase())
  );
  assert.equal(spec.scriptTable.entries.length, 13);
  for (const entry of index.entries) {
    const specEntry = spec.scriptTable.entries.find((candidate) => candidate.id === entry.id);
    assert.ok(specEntry, `spec entry ${entry.id} missing`);
    assert.equal(entry.name, specEntry.name, `entry ${entry.id} name`);
    assert.equal(entry.pointer.toLowerCase(), specEntry.pointer.toLowerCase(), `entry ${entry.id} pointer`);
  }
  assert.equal(EVENT_TABLES.length, 5);
  for (const definition of EVENT_TABLES) {
    const tracked = index.tables[definition.key];
    assert.ok(tracked, `tracked table ${definition.key} missing`);
    assert.equal(tracked.id, definition.id);
    assert.equal(tracked.cpu, definition.cpu);
    assert.equal(tracked.fileOffset, definition.fileOffset);
    assert.equal(tracked.stride, definition.stride);
    assert.equal(tracked.count, definition.count);
    assert.deepEqual(tracked.codeRefs, definition.codeRefs);
  }
  assert.equal(EVENT_SCRIPTS.poolFileStart, 0x0e8050);
  assert.equal(EVENT_SCRIPTS.poolFileEnd, 0x0ed900);
});

test('event-script decoder reproduces the tracked index and renders ASCII ASM', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  const data = readFileSync(jpRomPath);
  const tracked = readJson(eventsIndexPath);
  const spec = readJson(opcodesPath);
  const index = decodeEventScripts(data, spec, { rom: tracked.rom });
  assert.deepEqual(index, tracked);

  const asm = renderEventScriptsAsm(index, data);
  assert.equal(asm, renderEventScriptsAsm(index, data), 'render is deterministic');
  assert.doesNotMatch(asm, /[^\x00-\x7F]/, 'ASM output must be ASCII-only');
  assert.match(asm, /^; Romancing SaGa \(JP\) \$1D event scripts$/m);
  assert.match(asm, /; Script table 0x1D:8000: 13 entries tiling 0x1D:B4C9-0x1D:BE42; secondary table 0x1D:801C: 26 words \(25 decoded, 1 invalid\)/);
  assert.match(asm, /; Pool 0x1D:8050-0x1D:D900 \(22704 bytes\): 14996 covered \(66\.05%\); 1418 entry commands, 2319 all-segment commands; script-jsr walk 27 seed targets, 363 segments, 60023 commands \(77 truncated\)/);
  assert.equal((asm.match(/^event_script_[0-9a-f]{2}_[a-z0-9_]+:$/gm) ?? []).length, 13);
  assert.equal((asm.match(/^secondary_[0-9a-f]{2}:$/gm) ?? []).length, 24);
  assert.match(asm, /^; secondary 14 0x8C7C invalid: truncated at 0x927B: opcode 0x13 is outside the 13-entry table$/m);
  assert.match(asm, /^; script-jsr walk: 27 seed targets, 97 distinct \$05 targets, 363 segments$/m);
  assert.equal((asm.match(/^jsr_[0-9a-f]{4}:$/gm) ?? []).length, 97);
  assert.match(asm, /^jsr_d7a5:\n/m);
  assert.equal((asm.match(/^ {2}; truncated at 0x927B: opcode 0x13 is outside the 13-entry table$/gm) ?? []).length, 41);
  assert.equal((asm.match(/^ {2}; truncated at 0x97F9: opcode 0x16 is outside the 13-entry table$/gm) ?? []).length, 36);
  assert.match(asm, /^event_script_03_town_forwarder_a:\n {2}0xBD0A {2}05 A5 D7 +script-jsr 0xD7A5$/m);
  assert.match(asm, /^event_script_01_dungeon_beast_overlay:/m);
  assert.match(asm, /call 01:0x8005|call 01:0x800B/);

  const single = renderEventScriptAsm(index, data, 3);
  assert.match(single, /^; Event script 3 town-forwarder-a {2}0xBD0A-0xBD0E {2}\(4 bytes, 1 segments, 1 entry commands\)$/m);
  assert.match(single, /^event_script_03_town_forwarder_a:$/m);
  assert.match(single, /0xBD0A {2}05 A5 D7 +script-jsr 0xD7A5/);
  assert.equal(renderEventScriptAsm(index, data, 99), '');
});

test('event-script validator rejects tampered summaries, entries and tables', () => {
  const index = readJson(eventsIndexPath);
  const clone = () => JSON.parse(JSON.stringify(index));

  const summary = clone();
  summary.summary.entryCommands += 1;
  assert.ok(validateEventScriptsIndex(summary).errors.some((error) => error.includes('entryCommands')));

  const pointer = clone();
  pointer.entries[1].pointer = pointer.table.pointers[1].replace('B4C9', 'B4CA');
  assert.ok(validateEventScriptsIndex(pointer).errors.some((error) => error.includes('does not match the tracked table')));

  const span = clone();
  span.entries[0].end = '0xB9E8';
  assert.ok(validateEventScriptsIndex(span).errors.some((error) => error.includes('size does not match')));

  const name = clone();
  name.entries[2].name = '';
  assert.ok(validateEventScriptsIndex(name).errors.some((error) => error.includes('has no name')));

  const tile = clone();
  tile.entries = tile.entries.filter((entry) => entry.id !== 7);
  assert.ok(validateEventScriptsIndex(tile).errors.length > 0);

  const secondary = clone();
  secondary.secondaryEntries[14].segments = 3;
  assert.ok(validateEventScriptsIndex(secondary).errors.some((error) => error.includes('invalid but still carries')));

  const table = clone();
  table.tables.eventRecords.stride = 6;
  assert.ok(validateEventScriptsIndex(table).errors.some((error) => error.includes('eventRecords')));

  const lead = clone();
  lead.enemySpellUsageLead.nonzeroBytes = 22;
  assert.ok(validateEventScriptsIndex(lead).errors.some((error) => error.includes('21 nonzero')));

  const dialogue = clone();
  dialogue.dialoguePool.status = 'unknown';
  assert.ok(validateEventScriptsIndex(dialogue).errors.some((error) => error.includes('dialogue pool')));

  const coverage = clone();
  coverage.summary.coveragePercent = 17.0;
  assert.ok(validateEventScriptsIndex(coverage).errors.some((error) => error.includes('coveragePercent')));

  const jsrSummary = clone();
  jsrSummary.summary.scriptJsr.truncated += 1;
  assert.ok(validateEventScriptsIndex(jsrSummary).errors.some((error) => error.includes('scriptJsr truncated')));

  const jsrSeed = clone();
  jsrSeed.scriptJsr.seedTargets = jsrSeed.scriptJsr.seedTargets.filter((target) => target !== '0xD7A5');
  assert.ok(validateEventScriptsIndex(jsrSeed).errors.some((error) => error.includes('seed segment 0xD7A5 is not listed in seedTargets')));

  const jsrTarget = clone();
  jsrTarget.scriptJsr.targets = jsrTarget.scriptJsr.targets.filter((target) => target !== '0xD7A5');
  assert.ok(validateEventScriptsIndex(jsrTarget).errors.some((error) => error.includes('seed target 0xD7A5 is missing from targets')));

  const jsrTruncations = clone();
  jsrTruncations.scriptJsr.truncations[0].segments = 40;
  assert.ok(validateEventScriptsIndex(jsrTruncations).errors.some((error) => error.includes('truncations do not match')));

  const jsrSources = clone();
  jsrSources.scriptJsr.sources.goto = 268;
  assert.ok(validateEventScriptsIndex(jsrSources).errors.some((error) => error.includes('source tally goto does not match')));

  const jsrSegment = clone();
  jsrSegment.scriptJsr.segments.find((segment) => segment.truncated).truncated = null;
  assert.ok(validateEventScriptsIndex(jsrSegment).errors.length > 0);
});

test('events --check validates the tracked index and rejects the EN target and bad entry ids', () => {
  const check = runCli(['--check', '--json']);
  assert.equal(check.status, 0, check.stdout);
  const parsed = JSON.parse(check.stdout);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.summary.entryCommands, 1418);
  assert.equal(parsed.summary.secondaryDecoded, 25);
  assert.equal(parsed.summary.scriptJsr.targets, 97);
  assert.equal(parsed.summary.coveredBytes, 14996);

  const en = runCli(['--target=en']);
  assert.equal(en.status, 1);
  assert.match(en.stdout, /mapped for JP only/);

  const badEntry = runCli(['--entry=99']);
  assert.equal(badEntry.status, 1);
  assert.match(badEntry.stdout, /--entry needs an event-script id from 0 to 12/);
});

test('runEvents --entry renders a single script and validates its flag', () => {
  const result = runEvents({ entry: '3' });
  if (hasRom) {
    assert.equal(result.ok, true);
    assert.equal(result.entry.id, 3);
    assert.match(result.asm, /^; Event script 3 town-forwarder-a/);
  } else {
    assert.equal(result.blocked, true);
  }
});

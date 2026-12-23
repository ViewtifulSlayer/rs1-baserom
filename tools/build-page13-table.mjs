// Recompute data/jp/code/script-variables.json from the full tracked script graph:
// 13 entry streams, every valid secondary graph, and the script-jsr target graph.
// Run with --write to update the tracked file; without it, print the summary and
// diff against the current table.
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, readJson, writeJson } from '../src/lib/io.mjs';
import { loadTarget } from '../src/lib/rom.mjs';
import { decodeScript, page13Names, scriptEntries, scriptSegments } from '../src/lib/scripts.mjs';

export const SCRIPT_VARIABLES_PATH = join(ROOT, 'data/jp', 'code', 'script-variables.json');

const MEANINGS = {
  '00': 'Page selector for the current map cell. $00:AE8D loads $41, masks $0380 and rotates the three bits down to 0-7 (bits 7-9 of the source pointer become the page number); the other path stores $80 when $161B,Y is $10. Streams use it as a multiplier, stride and address offset across 14 tracked graphs. The castle-prologue state reads $80, the same byte that branch stores.',
  '73': 'Low byte of the current map-cell value. $00:AE77 takes ($51 mod 10) OR $80; $00:AED4 takes $1619,Y instead. Streams mask it with #$7F and use it as a table index; entries 12/secondary 20 also overwrite it.',
  '74': 'Adjacent high byte of the engine cell word, and an offset in its own right: streams add it after scaling with $13:08. With the corrected field/width decoding it is accessed as a byte, not the word the old renderer showed, and the script-jsr target graph also writes it.',
  '75': 'Alternate cell byte. $00:AF40 tests $1684 bit 2, clears it, then stores $1614,Y here only when $1615,Y is 0; the script-jsr target graph reuses the slot as scratch.',
  '76': 'Half the entity extent: $00:AEDD loads the word at $161C,Y, subtracts the word at $161A,Y and shifts right. Entry 12 divides $13:D7 by it, and the script-jsr target graph also overwrites it.',
  '7F': 'Byte loaded by `var-7f` from the workPtr record and combined with $13:72 in the script-jsr target graph; under the corrected var-7f decoding it is script-written, not the read-only value the old table listed.',
  '80': 'Byte loaded by `var-7f` or `var` from the workPtr record in the script-jsr target graph and compared with #$5F; under the corrected var-7f decoding it is script-written, not read-only.',
  '96': 'Target address the interpreter copies into. The record-1 Strength row party_record1_strength records the target: $1396 held $0096 at battle end for the STA [$69] at $00:E0E2. Streams load it, walk it with `var *copyDest add ...` and store through it, so it is the copy pointer.',
  '98': '16-bit scratch pointer assigned from literals (for example #$0053 and #$0045), stepped by 2 or 13 and dereferenced; entry 0 and the script-jsr target graph copy records through it.',
  '9A': 'Scratch pointer built as #$FAC0 + $13:B6 and used as a bit field (`1 shl $13:B8` and `*workIndex` reads); the script-jsr target graph also touches it.',
  '9C': 'Address built as $13:D2 * 2 + $9891 (entry 1 / script-jsr) or $97F5 (script-jsr), then dereferenced; the old `$13:91` wording came from the pre-fix decoding.'
};

function entryGraph(data, start, end, limit, names) {
  const queue = [start];
  const seen = new Set();
  const commands = [];
  while (queue.length) {
    const target = queue.shift();
    if (seen.has(target)) continue;
    seen.add(target);
    const stop = target >= start && (end === null || target < end) ? end : limit;
    const decoded = decodeScript(data, target, stop, names);
    for (const command of decoded.commands) {
      commands.push(command);
      if (command.opcode === 0x02) {
        queue.push(data.readUInt16LE((0x1D & 0x7F) * 0x8000 + (command.address + 1 - 0x8000)));
      }
    }
  }
  return commands;
}

export function collectScriptGraphs(data, spec, eventIndex, names = new Map()) {
  const poolTail = Number.parseInt(spec.scriptTable.poolTail, 16);
  const specPoolEnd = Number.parseInt(spec.scriptTable.poolEnd, 16);
  const entries = scriptEntries(data, spec.scriptTable, poolTail);
  const graphs = [];
  const records = new Map(); // address -> { command, graphs }

  for (const entry of entries) {
    const decoded = scriptSegments(data, entry.pointer, entry.end, specPoolEnd, names).segments;
    const commands = decoded.flatMap((segment) => segment.commands);
    graphs.push({ start: entry.pointer, end: entry.end, commands });
  }

  for (const entry of eventIndex.secondaryEntries) {
    if (entry.status !== 'decoded') continue;
    const start = Number.parseInt(entry.pointer, 16);
    graphs.push({ start, end: null, commands: entryGraph(data, start, null, specPoolEnd, names) });
  }

  // The script-jsr graph is rooted at the seed targets listed in the index.
  const jsrLimit = Number.parseInt(eventIndex.scriptJsr.limit, 16);
  const jsrQueue = eventIndex.scriptJsr.seedTargets.map((value) => Number.parseInt(value, 16));
  const jsrSeen = new Set();
  const jsrCommands = [];
  const jsrStart = jsrQueue[0];
  while (jsrQueue.length) {
    const target = jsrQueue.shift();
    if (jsrSeen.has(target)) continue;
    jsrSeen.add(target);
    const decoded = decodeScript(data, target, jsrLimit, names);
    for (const command of decoded.commands) {
      jsrCommands.push(command);
      if (command.opcode === 0x02) {
        jsrQueue.push(data.readUInt16LE((0x1D & 0x7F) * 0x8000 + (command.address + 1 - 0x8000)));
      }
    }
  }
  graphs.push({ start: jsrStart, end: null, commands: jsrCommands });

  for (const graph of graphs) {
    for (const command of graph.commands) {
      let record = records.get(command.address);
      if (!record) {
        record = { command, graphs: new Set() };
        records.set(command.address, record);
      }
      record.graphs.add(graph.start);
    }
  }

  return { graphs, records, uniqueCommands: [...records.values()].map((record) => record.command) };
}

export function buildScriptVariableTable({ data, spec, eventIndex, prior, names = page13Names(prior) }) {
  const { graphs, records, uniqueCommands } = collectScriptGraphs(data, spec, eventIndex, names);
  const nameList = [...names.values()];
  const tokenPattern = new RegExp(
    `(\\*?)(?:\\b(${nameList.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b|\\$13:([0-9A-F]{2}))`,
    'g'
  );

  const tokenOffset = (match) => {
    if (match[3]) return match[3];
    for (const [offset, name] of names) if (name === match[2]) return offset;
    return null;
  };

  const fieldMap = new Map(); // offset -> stats
  const touch = (offset) => {
    let stats = fieldMap.get(offset);
    if (!stats) {
      stats = { operands: 0, reads: 0, wordReads: 0, writes: 0, maxWidth: 1, graphs: new Set() };
      fieldMap.set(offset, stats);
    }
    return stats;
  };

  const scan = (text, mode, commandGraphs) => {
    for (const match of text.matchAll(tokenPattern)) {
      const offset = tokenOffset(match);
      if (!offset) continue;
      const word = match[1] === '*';
      const stats = touch(offset);
      stats.operands += 1;
      stats.maxWidth = Math.max(stats.maxWidth, word ? 2 : 1);
      for (const graphId of commandGraphs) stats.graphs.add(graphId);
      if (mode === 'write') stats.writes += 1;
      else if (word) stats.wordReads += 1;
      else stats.reads += 1;
    }
  };

  for (const record of records.values()) {
    const text = record.command.text;
    const eq = text.indexOf(' = ');
    if (eq === -1) {
      scan(text, 'read', record.graphs);
    } else {
      scan(text.slice(0, eq), 'write', record.graphs);
      scan(text.slice(eq + 3), 'read', record.graphs);
    }
  }

  const oldByOffset = new Map(prior.fields.map((field) => [field.offset.replace(/^0x/i, ''), field]));
  const fields = [...fieldMap.entries()]
    .sort((a, b) => Number.parseInt(a[0], 16) - Number.parseInt(b[0], 16))
    .map(([offset, stats]) => {
      const previous = oldByOffset.get(offset);
      const engine = previous?.kind === 'engine';
      const field = {
        offset: `0x${offset}`,
        name: previous?.name ?? null,
        kind: engine ? 'engine' : stats.writes > 0 ? 'script' : 'read-only',
        width: stats.maxWidth,
        operands: stats.operands,
        reads: stats.reads,
        wordReads: stats.wordReads,
        writes: stats.writes,
        overlays: stats.graphs.size
      };
      const meaning = MEANINGS[offset];
      if (meaning) field.meaning = meaning;
      if (previous?.writtenBy) field.writtenBy = previous.writtenBy;
      return field;
    });

  const summary = {
    fields: fields.length,
    operands: fields.reduce((total, field) => total + field.operands, 0),
    namedFields: fields.filter((field) => field.name).length,
    namedOperands: fields.filter((field) => field.name).reduce((total, field) => total + field.operands, 0)
  };

  const page = {
    ...prior.page,
    evidence: prior.page.evidence.map((line) =>
      line.includes('operands over')
        ? `${summary.operands} operands over ${summary.fields} offsets across the 13 entry streams, 25 decoded secondary graphs and the script-jsr target graph (${graphs.length} graphs, ${uniqueCommands.length} unique commands); counts in each field below.`
        : line
    )
  };

  const table = {
    schemaVersion: prior.schemaVersion,
    target: prior.target,
    page,
    summary,
    observation: prior.observation,
    fields
  };

  return { table, summary, graphs, uniqueCommands, fieldMap, oldByOffset };
}

function reportDiffs({ fieldMap, oldByOffset }) {
  const diffs = [];
  for (const [offset, stats] of fieldMap) {
    const previous = oldByOffset.get(offset);
    const now = { width: stats.maxWidth, operands: stats.operands, reads: stats.reads, wordReads: stats.wordReads, writes: stats.writes, overlays: stats.graphs.size };
    if (!previous) diffs.push(`${offset} new ${JSON.stringify(now)}`);
    else if (previous.operands !== now.operands || previous.reads !== now.reads || previous.wordReads !== now.wordReads
      || previous.writes !== now.writes || previous.width !== now.width || previous.overlays !== now.overlays) {
      diffs.push(`${offset} ${JSON.stringify({ old: { width: previous.width, o: previous.operands, r: previous.reads, wr: previous.wordReads, w: previous.writes, ov: previous.overlays }, now })}`);
    }
  }
  for (const offset of oldByOffset.keys()) if (!fieldMap.has(offset)) diffs.push(`${offset} DROPPED`);
  return diffs;
}

function main() {
  const write = process.argv.includes('--write');
  const jp = loadTarget('jp', { rom: join(ROOT, 'roms', 'romancing-saga-jp.sfc') });
  const spec = readJson(join(ROOT, 'data/jp', 'code', 'opcodes.json'));
  const prior = readJson(SCRIPT_VARIABLES_PATH);
  const eventIndex = readJson(join(ROOT, 'data/jp', 'code', 'event-scripts.json'));
  const result = buildScriptVariableTable({ data: jp.data, spec, eventIndex, prior });
  for (const field of result.table.fields.filter((item) => item.name)) {
    const stats = result.fieldMap.get(field.offset.slice(2));
    console.log(`${field.offset} ${field.name.padEnd(10)} w=${field.width} ops=${stats.operands} r=${stats.reads} wr=${stats.wordReads} w=${stats.writes} ov=${stats.graphs.size}`);
  }
  console.log('graphs', result.graphs.length, 'uniqueCommands', result.uniqueCommands.length, 'summary', result.summary);
  const diffs = reportDiffs(result);
  console.log('diffs', diffs.length);
  if (diffs.length) console.log(diffs.join('\n'));
  if (write) {
    writeJson(SCRIPT_VARIABLES_PATH, result.table);
    console.log('wrote script-variables.json');
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) main();

#!/usr/bin/env node
// Merge the per-bank Ghidra call reports into one routine inventory.
//
// bank.mjs writes artifacts/ghidra/<target>-bankNN-calls.json. This script
// turns those into db-<target>/code/index.json: one entry per routine that a
// JSR, a JSL or a CDL run start reached inside the indexed banks, plus every
// call site and the cross-bank edges between them.
//
// The inventory is deliberately conservative. A routine found only because
// something called its address is "observed", not "confirmed"; an edge into a
// bank that was not indexed is recorded as unresolved rather than guessed.
import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  PATHS, ROOT, exists, hex, parseArgs, parseNumber, readJson, rel, targetDir, writeJson
} from '../../src/lib/io.mjs';

const BANK_SIZE = 0x8000;

function fail(message, code = 1) {
  console.error(`ghidra:index: ${message}`);
  process.exit(code);
}

function usage() {
  console.log(`Usage: node tools/ghidra/inventory.mjs [options]

  --banks=0,1       Banks to merge (default: every bank with a report
                    in --work)
  --target=jp|en    ROM target (default jp)
  --work=<dir>      Per-bank report directory (default artifacts/ghidra)
  --out=<path>      Output path (default db-<target>/code/index.json)
  --help            Show this text

Reads <work>/<target>-bankNN-calls.json and <work>/<target>-bankNN.json from
npm run ghidra:bank. Every JSR/JSL target inside an indexed bank becomes an
entry; every call site becomes a row in calls with the entry it lands on, or
the reason it does not.`);
}

const { positional, flags } = parseArgs(process.argv.slice(2));
if (flags.help) {
  usage();
  process.exit(0);
}
if (positional.length > 0) fail(`unexpected argument "${positional[0]}".`);

const target = String(flags.target ?? 'jp');
if (target !== 'jp' && target !== 'en') fail(`unknown target "${target}". Expected jp or en.`);

const workDir = flags.work ? resolve(String(flags.work)) : join(PATHS.artifacts, 'ghidra');

function reportedBanks() {
  if (!exists(workDir)) return [];
  const found = [];
  for (const name of readdirSync(workDir)) {
    const match = name.match(new RegExp(`^${target}-bank([0-9]{2})-calls\\.json$`));
    if (match) found.push(Number.parseInt(match[1], 10));
  }
  return found.sort((a, b) => a - b);
}

const bankList = flags.banks
  ? String(flags.banks).split(',').map((value) => value.trim()).filter(Boolean).map((value) => parseNumber(value, 'bank'))
  : reportedBanks();
if (bankList.length === 0) {
  fail(`no ${target} bank reports in ${rel(workDir)}. Run: npm run ghidra:bank -- --target=${target} --bank=0`);
}
if (new Set(bankList).size !== bankList.length) fail('--banks repeats a bank.');
const outPath = flags.out ? resolve(String(flags.out)) : join(targetDir(target), 'code', 'index.json');

const reports = [];
for (const bank of bankList.sort((a, b) => a - b)) {
  const tag = `${target}-bank${String(bank).padStart(2, '0')}`;
  const reportPath = join(workDir, `${tag}-calls.json`);
  const sidecarPath = join(workDir, `${tag}.json`);
  if (!exists(reportPath)) {
    fail(`missing ${rel(reportPath)}. Run: npm run ghidra:bank -- --target=${target} --bank=${bank}`);
  }
  if (!exists(sidecarPath)) fail(`missing ${rel(sidecarPath)}; re-run the bank to write its ROM provenance.`);
  const report = readJson(reportPath);
  const sidecar = readJson(sidecarPath);
  if (report.target !== target || sidecar.target !== target) {
    fail(`${rel(reportPath)} was produced for ${report.target}, not ${target}.`);
  }
  if (report.bank !== bank) fail(`${rel(reportPath)} declares bank ${report.bank}, expected ${bank}.`);
  reports.push({ bank, report, sidecar });
}

const rom = reports[0].sidecar.rom;
if (!rom?.sha256) fail(`${rel(join(workDir, `${target}-bank00.json`))} has no ROM hash.`);
for (const { sidecar } of reports) {
  if (sidecar.rom?.sha256 !== rom.sha256) {
    fail(`banks were sliced from different ROMs: ${sidecar.rom?.sha256 ?? '(none)'} vs ${rom.sha256}.`);
  }
}

const entriesPath = join(ROOT, 'tools', 'ghidra', 'entry-points.json');
const entrySpec = exists(entriesPath) ? readJson(entriesPath) : { entries: [] };
const declared = entrySpec.entries ?? [];
const entryKeys = new Set(declared.map((entry) => `${Number(entry.bank)}:${parseNumber(String(entry.address))}`));
const jumptables = declared
  .filter((entry) => String(entry.kind) === 'jumptable')
  .map((entry) => ({
    bank: Number(entry.bank),
    start: parseNumber(String(entry.address)),
    stop: parseNumber(String(entry.address)) + Number(entry.window ?? 0x80)
  }));

function jumptableFor(bank, addr) {
  return jumptables.find((table) => table.bank === bank && addr >= table.start && addr < table.stop) ?? null;
}

const indexedBanks = new Set(reports.map(({ bank }) => bank));
const entries = [];
const byKey = new Map();
for (const { bank, report } of reports) {
  for (const routine of report.routines ?? []) {
    const addr = parseNumber(String(routine.address));
    const id = `${target}-b${String(bank).padStart(2, '0')}-${addr.toString(16).padStart(4, '0')}`;
    const sources = [...new Set(routine.sources ?? [])];
    const entry = {
      id,
      bank,
      address: hex(addr, 4),
      cpuAddress: hex((bank << 16) | addr, 6),
      fileOffset: hex(Number(routine.fileOffset), 6),
      name: routine.name ?? null,
      nameSource: entryKeys.has(`${bank}:${addr}`) ? 'entry-point' : 'ghidra',
      kind: routine.kind ?? 'routine',
      stub: Boolean(routine.stub),
      evidenceStatus: sources.includes('entry') ? 'confirmed' : 'observed',
      sources,
      instructions: routine.instructions ?? 0,
      body: routine.body ?? null,
      // A 65816 instruction is at most 4 bytes. When the body's span exceeds
      // that, the function has holes: Ghidra fitted the routine around an
      // undecoded island. The entry is real, but its extent is not a claim.
      sparse: Boolean(
        routine.body && routine.instructions > 0
          && (parseNumber(String(routine.body[1])) - parseNumber(String(routine.body[0]))) > routine.instructions * 4
      ),
      callers: [],
      callees: []
    };
    byKey.set(`${bank}:${addr}`, entry);
    entries.push(entry);
  }
}

const calls = [];
for (const { bank, report } of reports) {
  for (const call of report.calls ?? []) {
    const from = parseNumber(String(call.from));
    const target24 = parseNumber(String(call.to));
    const targetBank = Number(call.targetBank);
    const targetAddr = target24 & 0xFFFF;
    const targetEntry = byKey.get(`${targetBank}:${targetAddr}`) ?? null;
    const table = targetEntry ? null : jumptableFor(targetBank, targetAddr);
    const tableId = table ? byKey.get(`${table.bank}:${table.start}`)?.id ?? null : null;
    const container = call.container ? byKey.get(`${targetBank}:${parseNumber(String(call.container))}`) : null;

    let resolution;
    if (targetEntry) resolution = 'entry';
    else if (tableId) resolution = 'jumptable';
    else if (container) resolution = 'inside-entry';
    else if (targetBank === bank) resolution = call.resolved ? 'unindexed' : 'no-instruction';
    else if (indexedBanks.has(targetBank)) resolution = 'unindexed';
    else resolution = 'outside-indexed-banks';

    calls.push({
      from: hex((bank << 16) | from, 6),
      fromBank: bank,
      op: String(call.op),
      target: hex(target24, 6),
      targetBank,
      resolution,
      entryId: targetEntry?.id ?? tableId ?? container?.id ?? null
    });
  }
}

const entriesByBank = new Map();
for (const entry of entries) {
  if (!entriesByBank.has(entry.bank)) entriesByBank.set(entry.bank, []);
  entriesByBank.get(entry.bank).push(entry);
}
for (const list of entriesByBank.values()) {
  list.sort((a, b) => parseNumber(a.address) - parseNumber(b.address));
}

function containingEntry(bank, addr) {
  const list = entriesByBank.get(bank) ?? [];
  let found = null;
  for (const entry of list) {
    const start = parseNumber(entry.address);
    if (start > addr) break;
    const end = entry.body ? parseNumber(entry.body[1]) : start + 1;
    if (addr < end) found = entry; // a later start is the inner routine
  }
  return found;
}

for (const call of calls) {
  const fromEntry = containingEntry(call.fromBank, parseNumber(call.from) & 0xFFFF);
  if (fromEntry) {
    fromEntry.callees.push({
      to: call.target,
      op: call.op,
      targetBank: call.targetBank,
      resolution: call.resolution,
      entryId: call.entryId
    });
  }
  if (call.entryId) {
    const targetEntry = entries.find((entry) => entry.id === call.entryId);
    if (targetEntry) {
      targetEntry.callers.push({ from: call.from, fromBank: call.fromBank, op: call.op });
    }
  }
}

const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
const banks = reports.map(({ bank, report }) => {
  const rows = entries.filter((entry) => entry.bank === bank);
  const edges = calls.filter((call) => call.fromBank === bank);
  return {
    bank,
    cpuBank: hex(bank, 2),
    fileOffsetStart: hex(bank * BANK_SIZE, 6),
    fileOffsetEnd: hex(bank * BANK_SIZE + BANK_SIZE - 1, 6),
    entryPoints: report.entryPoints ?? 0,
    cdlSeeds: report.cdlSeeds ?? 0,
    cdlCodeBytes: report.cdlCodeBytes ?? 0,
    instructionCount: report.instructionCount ?? 0,
    routines: rows.length,
    stubs: rows.filter((entry) => entry.stub).length,
    confirmed: rows.filter((entry) => entry.evidenceStatus === 'confirmed').length,
    callSites: edges.length,
    crossBankCalls: edges.filter((call) => call.targetBank !== bank).length,
    unresolvedCalls: edges.filter((call) => !['entry', 'jumptable', 'inside-entry'].includes(call.resolution)).length
  };
});

calls.sort((a, b) => parseNumber(a.from) - parseNumber(b.from) || parseNumber(a.target) - parseNumber(b.target));
for (const entry of entries) {
  entry.callers.sort((a, b) => parseNumber(a.from) - parseNumber(b.from));
  entry.callees.sort((a, b) => parseNumber(a.to) - parseNumber(b.to));
}

const crossBank = calls.filter((call) => call.targetBank !== call.fromBank);
const index = {
  schemaVersion: 1,
  target,
  description:
    'Routine inventory recovered from JSR, JSL and CDL run starts in the indexed banks. ' +
    'Entries are routines, not verified symbols: evidenceStatus is confirmed only for declared ' +
    'entry points whose bytes were checked, and observed for everything reached by a call or a ' +
    'code/data log run. calls records every site, including those that leave the indexed banks, ' +
    'so an edge is never silently dropped.',
  rom: {
    label: rom.label ?? null,
    sha256: rom.sha256,
    crc32: rom.crc32 ?? null,
    size: rom.size ?? null,
    copierHeader: Boolean(rom.copierHeader)
  },
  source: {
    entryPoints: rel(entriesPath),
    reports: reports.map(({ bank }) => rel(join(workDir, `${target}-bank${String(bank).padStart(2, '0')}-calls.json`)))
  },
  banks,
  summary: {
    banks: banks.length,
    routines: entries.length,
    confirmed: entries.filter((entry) => entry.evidenceStatus === 'confirmed').length,
    stubs: entries.filter((entry) => entry.stub).length,
    sparse: entries.filter((entry) => entry.sparse).length,
    instructions: sum(entries, (entry) => entry.instructions),
    callSites: calls.length,
    resolvedToEntry: calls.filter((call) => call.resolution === 'entry').length,
    resolvedToJumptable: calls.filter((call) => call.resolution === 'jumptable').length,
    resolvedInsideEntry: calls.filter((call) => call.resolution === 'inside-entry').length,
    crossBank: crossBank.length,
    unresolved: calls.filter((call) => !['entry', 'jumptable', 'inside-entry'].includes(call.resolution)).length
  },
  entries,
  calls
};

writeJson(outPath, index);

console.log(`ghidra:index: ${rel(outPath)}`);
for (const bank of banks) {
  console.log(
    `  bank ${String(bank.bank).padStart(2, '0')}  ${String(bank.routines).padStart(3)} routines ` +
      `(${bank.confirmed} confirmed, ${bank.stubs} stubs)  ${String(bank.callSites).padStart(3)} calls  ` +
      `${bank.crossBankCalls} cross-bank  ${bank.unresolvedCalls} unresolved`
  );
}
const gaps = calls.filter((call) => !['entry', 'jumptable', 'inside-entry'].includes(call.resolution));
console.log(
  `  total   ${index.summary.routines} routines, ${index.summary.callSites} call sites, ` +
    `${index.summary.crossBank} cross-bank, ${gaps.length} unresolved`
);
for (const call of gaps) {
  console.log(`  gap     ${call.from} ${call.op} -> ${call.target} (${call.resolution})`);
}

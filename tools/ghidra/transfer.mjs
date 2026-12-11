#!/usr/bin/env node
// Transfer a code inventory to the other target where the bank bytes are identical.
//
// A routine boundary derived from a byte-identical 32 KiB bank is the same
// boundary in both images, so the JP inventory can seed the EN one instead of
// re-running Ghidra against code it already knows. Banks that differ are never
// transferred: this tool compares every indexed bank byte for byte and refuses
// to copy one that is not identical.
//
// A call that leaves the transferred banks is kept, but marked
// outside-indexed-banks, because the destination bank is not part of this index.
// Incoming calls from banks that were not transferred are not recorded: those
// banks differ between the targets, so a JP call site there is not evidence for EN.
import { join, resolve } from 'node:path';
import {
  exists, hex, parseArgs, parseNumber, readJson, rel, targetDir, writeJson
} from '../../src/lib/io.mjs';
import { loadTarget } from '../../src/lib/rom.mjs';

const BANK_SIZE = 0x8000;
const RESOLVED = new Set(['entry', 'jumptable', 'inside-entry', 'trampoline', 'runtime']);

function fail(message) {
  console.error(`ghidra:transfer: ${message}`);
  process.exit(1);
}

function usage() {
  console.log(`Usage: node tools/ghidra/transfer.mjs [options]

  --from=jp|en        Source target whose code index is copied (default jp)
  --target=jp|en      Destination target (default en)
  --banks=2,4,9       Banks to transfer (default: every bank in the source
                      index whose bytes are identical in both ROMs)
  --out=<path>        Output path (default db-<target>/code/index.json)
  --help              Show this text

The source index must already exist. Every requested bank is compared byte for
byte between the two ROMs; an identical bank transfers, a differing one is
skipped (or is an error when --banks names it explicitly).`);
}

const { positional, flags } = parseArgs(process.argv.slice(2));
if (flags.help) {
  usage();
  process.exit(0);
}
if (positional.length > 0) fail(`unexpected argument "${positional[0]}".`);

const from = String(flags.from ?? 'jp');
const target = String(flags.target ?? 'en');
if (!['jp', 'en'].includes(from)) fail(`unknown source target "${from}". Expected jp or en.`);
if (!['jp', 'en'].includes(target)) fail(`unknown target "${target}". Expected jp or en.`);
if (from === target) fail('--from and --target must name different targets.');

const sourcePath = join(targetDir(from), 'code', 'index.json');
if (!exists(sourcePath)) {
  fail(`missing ${rel(sourcePath)}. Build it first: npm run ghidra:index -- --target=${from}`);
}
const source = readJson(sourcePath);
if (source.target !== from) fail(`${rel(sourcePath)} declares target "${source.target}", expected "${from}".`);

const fromRom = loadTarget(from, flags);
const targetRom = loadTarget(target, flags);

const indexed = (source.banks ?? []).map((bank) => Number(bank.bank)).sort((a, b) => a - b);
if (indexed.length === 0) fail(`${rel(sourcePath)} declares no banks.`);

const requested = flags.banks
  ? String(flags.banks).split(',').map((value) => value.trim()).filter(Boolean).map((value) => parseNumber(value, 'bank'))
  : indexed;
if (new Set(requested).size !== requested.length) fail('--banks repeats a bank.');

function differingBytes(bank) {
  const offset = bank * BANK_SIZE;
  if (offset + BANK_SIZE > fromRom.data.length || offset + BANK_SIZE > targetRom.data.length) return null;
  let diff = 0;
  for (let i = 0; i < BANK_SIZE; i += 1) {
    if (fromRom.data[offset + i] !== targetRom.data[offset + i]) diff += 1;
  }
  return diff;
}

const transferBanks = new Set();
const skipped = [];
const missing = [];
for (const bank of requested) {
  if (!indexed.includes(bank)) {
    missing.push(bank);
    continue;
  }
  const diff = differingBytes(bank);
  if (diff === null) {
    missing.push(bank);
    continue;
  }
  if (diff === 0) transferBanks.add(bank);
  else skipped.push({ bank, differingBytes: diff });
}
if (missing.length > 0) fail(`source index has no comparable row for bank(s) ${missing.join(', ')}.`);
if (flags.banks && skipped.length > 0) {
  fail(`bank(s) ${skipped.map((row) => `${row.bank} (${row.differingBytes} differing bytes)`).join(', ')} are not identical; refusing an explicit transfer.`);
}
if (transferBanks.size === 0) fail('no bank is byte-identical; nothing to transfer.');

const idFor = (bank, addr) => `${target}-b${String(bank).padStart(2, '0')}-${addr.toString(16).padStart(4, '0')}`;

const entries = [];
const byKey = new Map();
const idMap = new Map();
const sourceEntries = new Map();
for (const entry of source.entries ?? []) {
  if (!transferBanks.has(entry.bank)) continue;
  const addr = parseNumber(entry.address);
  const id = idFor(entry.bank, addr);
  const copy = {
    id,
    bank: entry.bank,
    address: hex(addr, 4),
    cpuAddress: hex((entry.bank << 16) | addr, 6),
    fileOffset: hex(entry.bank * BANK_SIZE + (addr - 0x8000), 6),
    name: entry.name ?? null,
    nameSource: entry.nameSource ?? (entry.sources?.includes('entry') ? 'entry-point' : 'ghidra'),
    kind: entry.kind ?? 'routine',
    stub: Boolean(entry.stub),
    evidenceStatus: entry.evidenceStatus,
    sources: [...(entry.sources ?? [])],
    instructions: entry.instructions,
    body: entry.body ?? null,
    sparse: Boolean(entry.sparse),
    callers: [],
    callees: []
  };
  idMap.set(entry.id, id);
  byKey.set(`${entry.bank}:${addr}`, copy);
  sourceEntries.set(entry.id, entry);
  entries.push(copy);
}

const entryById = new Map(entries.map((entry) => [entry.id, entry]));
for (const [oldId, newId] of idMap) {
  const original = sourceEntries.get(oldId);
  if (original?.forwardsTo && idMap.has(original.forwardsTo)) {
    entryById.get(newId).forwardsTo = idMap.get(original.forwardsTo);
  }
}

const calls = [];
for (const call of source.calls ?? []) {
  if (!transferBanks.has(call.fromBank)) continue;
  let { resolution, entryId = null, through = null } = call;
  if (resolution === 'runtime') {
    // Work RAM has no ROM address, so the stub transfers regardless of bank.
  } else if (!transferBanks.has(call.targetBank)) {
    resolution = 'outside-indexed-banks';
    entryId = null;
    through = null;
  } else {
    entryId = entryId ? idMap.get(entryId) ?? null : null;
    through = through ? idMap.get(through) ?? null : null;
    if (['entry', 'jumptable', 'inside-entry', 'trampoline'].includes(resolution) && !entryId) {
      resolution = 'unindexed';
    }
    if (resolution === 'trampoline' && !through) resolution = 'unindexed';
  }
  const row = {
    from: call.from,
    fromBank: call.fromBank,
    op: call.op,
    target: call.target,
    targetBank: call.targetBank,
    resolution,
    entryId
  };
  if (through) row.through = through;
  calls.push(row);
}

calls.sort((a, b) => parseNumber(a.from) - parseNumber(b.from) || parseNumber(a.target) - parseNumber(b.target));

const entriesByBank = new Map();
for (const entry of entries) {
  const list = entriesByBank.get(entry.bank) ?? [];
  list.push(entry);
  entriesByBank.set(entry.bank, list);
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
    if (addr < end) found = entry;
  }
  return found;
}

const entriesById = entryById;
for (const call of calls) {
  const fromEntry = containingEntry(call.fromBank, parseNumber(call.from) & 0xFFFF);
  if (fromEntry) {
    const callee = {
      to: call.target,
      op: call.op,
      targetBank: call.targetBank,
      resolution: call.resolution,
      entryId: call.entryId
    };
    if (call.through) callee.through = call.through;
    fromEntry.callees.push(callee);
  }
  if (call.entryId) {
    entriesById.get(call.entryId)?.callers.push({ from: call.from, fromBank: call.fromBank, op: call.op });
  }
  if (call.through && call.through !== call.entryId) {
    entriesById.get(call.through)?.callers.push({ from: call.from, fromBank: call.fromBank, op: call.op });
  }
}
for (const entry of entries) {
  entry.callers.sort((a, b) => parseNumber(a.from) - parseNumber(b.from));
  entry.callees.sort((a, b) => parseNumber(a.to) - parseNumber(b.to));
}

const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
const banks = [...transferBanks].sort((a, b) => a - b).map((bank) => {
  const row = (source.banks ?? []).find((sourceBank) => Number(sourceBank.bank) === bank) ?? {};
  const routines = entries.filter((entry) => entry.bank === bank);
  const edges = calls.filter((call) => call.fromBank === bank);
  return {
    bank,
    cpuBank: hex(bank, 2),
    fileOffsetStart: hex(bank * BANK_SIZE, 6),
    fileOffsetEnd: hex(bank * BANK_SIZE + BANK_SIZE - 1, 6),
    entryPoints: row.entryPoints ?? 0,
    cdlSeeds: row.cdlSeeds ?? 0,
    cdlCodeBytes: row.cdlCodeBytes ?? 0,
    instructionCount: row.instructionCount ?? 0,
    routines: routines.length,
    stubs: routines.filter((entry) => entry.stub).length,
    confirmed: routines.filter((entry) => entry.evidenceStatus === 'confirmed').length,
    callSites: edges.length,
    crossBankCalls: edges.filter((call) => call.targetBank !== bank).length,
    unresolvedCalls: edges.filter((call) => !RESOLVED.has(call.resolution)).length
  };
});

const crossBank = calls.filter((call) => call.targetBank !== call.fromBank);
const index = {
  schemaVersion: 1,
  target,
  description:
    `Routine inventory transferred from the ${from.toUpperCase()} index for banks whose bytes are ` +
    'identical in both ROMs. An entry is a routine boundary, not a verified symbol. A call that ' +
    'leaves the transferred banks is kept and marked outside-indexed-banks rather than guessed; ' +
    'incoming calls from banks that were not transferred are omitted, because those banks differ ' +
    'between the targets and a source-side call site there is not evidence for this image.',
  rom: {
    label: targetRom.label ?? null,
    sha256: targetRom.sha256,
    crc32: targetRom.crc32 ?? null,
    size: targetRom.size ?? null,
    copierHeader: Boolean(targetRom.copierHeader)
  },
  source: {
    entryPoints: 'tools/ghidra/entry-points.json',
    reports: [rel(sourcePath)]
  },
  transfer: {
    from: rel(sourcePath),
    fromRom: { sha256: fromRom.sha256, crc32: fromRom.crc32 ?? null },
    toRom: { sha256: targetRom.sha256, crc32: targetRom.crc32 ?? null },
    banks: banks.map((bank) => ({ bank: bank.bank, differingBytes: 0 })),
    skipped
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
    resolvedThroughTrampoline: calls.filter((call) => call.resolution === 'trampoline').length,
    crossBank: crossBank.length,
    unresolved: calls.filter((call) => !RESOLVED.has(call.resolution)).length
  },
  entries,
  calls
};

const outPath = flags.out ? resolve(String(flags.out)) : join(targetDir(target), 'code', 'index.json');
writeJson(outPath, index);

console.log(`ghidra:transfer: ${rel(outPath)}`);
for (const bank of banks) {
  console.log(
    `  bank ${String(bank.bank).padStart(2, '0')}  ${String(bank.routines).padStart(3)} routines ` +
      `(${bank.confirmed} confirmed)  ${String(bank.callSites).padStart(3)} calls  ` +
      `${bank.crossBankCalls} cross-bank  ${bank.unresolvedCalls} outside`
  );
}
for (const row of skipped) {
  console.log(`  skipped bank ${row.bank}: ${row.differingBytes} differing bytes`);
}
console.log(
  `  total   ${index.summary.routines} routines, ${index.summary.callSites} call sites, ` +
    `${index.summary.crossBank} cross-bank, ${index.summary.unresolved} outside-indexed-banks`
);

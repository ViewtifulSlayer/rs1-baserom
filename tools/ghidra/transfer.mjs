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
  exists, hex, parseArgs, parseNumber, readJson, rel, ROOT, targetDir, writeJson
} from '../../src/lib/io.mjs';
import { loadTarget } from '../../src/lib/rom.mjs';
import { decodeBodyRows } from '../../src/lib/code-asm.mjs';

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
  --out=<path>        Output path (default data/<target>/code/index.json)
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

// The destination entry-point table can confirm boundaries the source inventory
// only observed. Only apply declarations from a table that targets the
// destination ROM; a JP record must never be applied to a differing EN body.
const targetEntriesPath = join(ROOT, 'tools', 'ghidra', target === 'en' ? 'entry-points-en.json' : 'entry-points.json');
let targetEntrySpec = { target, entries: [] };
if (exists(targetEntriesPath)) {
  targetEntrySpec = readJson(targetEntriesPath);
  if (targetEntrySpec.target && targetEntrySpec.target !== target) {
    fail(`${rel(targetEntriesPath)} declares target "${targetEntrySpec.target}", expected "${target}".`);
  }
}
const targetEntries = new Map();
for (const record of targetEntrySpec.entries ?? []) {
  const bank = Number(record.bank);
  const addr = parseNumber(String(record.address));
  if (!Number.isInteger(bank) || !Number.isFinite(addr)) continue;
  targetEntries.set(`${bank}:${addr}`, record);
}

const fromRom = loadTarget(from, flags);
const targetRom = loadTarget(target, flags);

const indexed = (source.banks ?? []).map((bank) => Number(bank.bank)).sort((a, b) => a - b);
if (indexed.length === 0) fail(`${rel(sourcePath)} declares no banks.`);
const sourceBanks = new Set(indexed);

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

const idFor = (bank, addr) => `${target}-b${Number(bank).toString(16).padStart(2, '0')}-${Number(addr).toString(16).padStart(4, '0')}`;

const entries = [];
const byKey = new Map();
const idMap = new Map();
const sourceEntries = new Map();
const sourceByKey = new Map();
for (const entry of source.entries ?? []) {
  const addr = parseNumber(entry.address);
  sourceByKey.set(`${Number(entry.bank)}:${addr}`, entry);
}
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

// A call that leaves the transferred banks is normally left unresolved. Some
// targets sit in banks that differ between the images, but the target routine
// itself can still be byte-identical. Copy only the boundary (and its jump
// trampoline) after checking the body and target bytes, and mark the bank row
// partial so it is never mistaken for a full inventory.
const resolvedExternals = [];
const externalEntries = new Map();
const reviewedEntries = [];
const sourceEntriesById = new Map((source.entries ?? []).map((entry) => [entry.id, entry]));
const sourceCallsByKey = new Map(
  (source.calls ?? []).map((call) => [`${call.from}|${call.op}|${call.target}`, call])
);

function sameBytes(bank, start, end) {
  if (start < 0x8000 || end > 0x10000 || end <= start) return false;
  const offset = bank * BANK_SIZE + (start - 0x8000);
  const length = end - start;
  if (offset < 0 || offset + length > fromRom.data.length || offset + length > targetRom.data.length) return false;
  return fromRom.data.subarray(offset, offset + length).equals(targetRom.data.subarray(offset, offset + length));
}

function addExternalEntry(sourceEntry) {
  if (externalEntries.has(sourceEntry.id)) return externalEntries.get(sourceEntry.id);
  if (!sourceEntry.body) return null;
  if (!sameBytes(sourceEntry.bank, parseNumber(sourceEntry.body[0]), parseNumber(sourceEntry.body[1]))) return null;
  const addr = parseNumber(sourceEntry.address);
  const id = idFor(sourceEntry.bank, addr);
  if (entryById.has(id)) return entryById.get(id);
  const copy = {
    id,
    bank: sourceEntry.bank,
    address: hex(addr, 4),
    cpuAddress: hex((sourceEntry.bank << 16) | addr, 6),
    fileOffset: hex(sourceEntry.bank * BANK_SIZE + (addr - 0x8000), 6),
    name: sourceEntry.name ?? null,
    nameSource: sourceEntry.nameSource ?? (sourceEntry.sources?.includes('entry') ? 'entry-point' : 'ghidra'),
    kind: sourceEntry.kind ?? 'routine',
    stub: Boolean(sourceEntry.stub),
    evidenceStatus: sourceEntry.evidenceStatus,
    sources: [...(sourceEntry.sources ?? [])],
    instructions: sourceEntry.instructions,
    body: [...sourceEntry.body],
    sparse: Boolean(sourceEntry.sparse),
    callers: [],
    callees: [],
    partial: true,
    transferredFrom: sourceEntry.id
  };
  entries.push(copy);
  entryById.set(id, copy);
  externalEntries.set(sourceEntry.id, copy);
  return copy;
}

for (const call of calls) {
  if (call.resolution !== 'outside-indexed-banks') continue;
  const sourceCall = sourceCallsByKey.get(`${call.from}|${call.op}|${call.target}`);
  if (!sourceCall || !sourceCall.entryId) continue;
  if (!['entry', 'trampoline'].includes(sourceCall.resolution)) continue;
  const targetAddr = parseNumber(call.target) & 0xFFFF;
  if (!sameBytes(call.targetBank, targetAddr, targetAddr + 4)) continue;
  const sourceEntry = sourceEntriesById.get(sourceCall.entryId);
  if (!sourceEntry) continue;
  const sourceThrough = sourceCall.through ? sourceEntriesById.get(sourceCall.through) : null;
  if (sourceCall.resolution === 'trampoline' && (!sourceThrough
    || !sameBytes(sourceThrough.bank, parseNumber(sourceThrough.address), parseNumber(sourceThrough.address) + 4))) continue;
  const entry = addExternalEntry(sourceEntry);
  const through = sourceThrough ? addExternalEntry(sourceThrough) : null;
  if (!entry || (sourceThrough && !through)) continue;
  call.resolution = sourceCall.resolution;
  call.entryId = entry.id;
  if (through) call.through = through.id;
  else delete call.through;
  resolvedExternals.push({
    from: call.from,
    target: call.target,
    targetBank: call.targetBank,
    resolution: call.resolution,
    entryId: entry.id,
    through: through?.id ?? null
  });
}

for (const [sourceId, copy] of externalEntries) {
  const sourceEntry = sourceEntriesById.get(sourceId);
  const targetId = sourceEntry?.forwardsTo
    ? idMap.get(sourceEntry.forwardsTo) ?? externalEntries.get(sourceEntry.forwardsTo)?.id
    : null;
  if (targetId) copy.forwardsTo = targetId;
}

// A JP entry whose body bytes differ in EN cannot use the whole-bank transfer.
// Its destination entry-point record carries a reviewed bodyRepair with the EN
// boundary and instruction count; copy that boundary without claiming the rest
// of the skipped bank. Only records that explicitly repair the body opt in.
function addReviewedEntry(sourceEntry, record) {
  const id = idFor(sourceEntry.bank, parseNumber(sourceEntry.address));
  if (entryById.has(id)) return entryById.get(id);
  const repair = record.bodyRepair;
  if (!repair || !Array.isArray(repair.body) || repair.body.length !== 2
    || !Number.isInteger(repair.instructions) || repair.instructions < 1) {
    fail(`entry ${record.bank}:${record.address} has an invalid bodyRepair; expected body[2] and instructions.`);
  }
  const addr = parseNumber(sourceEntry.address);
  const bodyStart = parseNumber(String(repair.body[0]));
  const bodyEnd = parseNumber(String(repair.body[1]));
  if (!sourceEntry.body || bodyStart !== addr || bodyEnd <= bodyStart || bodyStart < 0x8000 || bodyEnd > 0x10000) {
    fail(`entry ${record.bank}:${record.address} bodyRepair does not name a valid EN body for ${sourceEntry.id}.`);
  }
  const copy = {
    id,
    bank: sourceEntry.bank,
    address: hex(addr, 4),
    cpuAddress: hex((sourceEntry.bank << 16) | addr, 6),
    fileOffset: hex(sourceEntry.bank * BANK_SIZE + (addr - 0x8000), 6),
    name: record.name ?? sourceEntry.name ?? null,
    nameSource: 'entry-point',
    kind: sourceEntry.kind ?? 'routine',
    stub: Boolean(sourceEntry.stub),
    evidenceStatus: 'confirmed',
    sources: ['entry', ...(sourceEntry.sources ?? []).filter((value) => value !== 'entry')],
    instructions: repair.instructions,
    body: [hex(bodyStart, 4), hex(bodyEnd, 4)],
    sparse: Boolean((bodyEnd - bodyStart) > repair.instructions * 4),
    callers: [],
    callees: [],
    partial: true,
    transferredFrom: sourceEntry.id,
    bodySource: 'entry-point-review'
  };
  entries.push(copy);
  entryById.set(id, copy);
  reviewedEntries.push({
    entryId: id,
    sourceId: sourceEntry.id,
    jpBody: [...sourceEntry.body],
    enBody: [...copy.body],
    instructions: repair.instructions
  });
  return copy;
}

for (const record of targetEntries.values()) {
  if (!record.bodyRepair) continue;
  const bank = Number(record.bank);
  if (transferBanks.has(bank)) continue;
  const addr = parseNumber(String(record.address));
  const sourceEntry = sourceByKey.get(`${bank}:${addr}`);
  if (!sourceEntry) continue;
  addReviewedEntry(sourceEntry, record);
}

// A bank the source index does not cover cannot be transferred at all. Its
// entry points are decoded directly from the target ROM using the destination
// entry-point table: `window` is the exact body span and the declared mode is
// the entry mode. Only body boundaries and calls proven by the target bytes
// are added; JP records for skipped source banks are never pulled in here.
// Records marked `continuation: true` use the same target-ROM decoding in a
// partial source bank; their call sites are decoded from the target ROM and
// resolved against the final destination index.
const independentEntries = [];
const continuationEntries = [];
const independentRows = new Map();
for (const record of targetEntries.values()) {
  const bank = Number(record.bank);
  const addr = parseNumber(String(record.address));
  if (!Number.isInteger(bank) || !Number.isFinite(addr)) continue;
  const continuation = record.continuation === true;
  const independent = record.independent === true;
  if (!continuation && !independent && sourceBanks.has(bank)) continue;
  if (bank < 0 || bank > 0x7F || addr < 0x8000 || addr > 0xFFFF) {
    fail(`entry-point ${record.bank}:${record.address} is outside the ROM bank range.`);
  }
  const id = idFor(bank, addr);
  if (entryById.has(id)) {
    if (continuation) fail(`continuation entry ${record.bank}:${record.address} duplicates an existing entry.`);
    if (independent) fail(`independent entry ${record.bank}:${record.address} duplicates an existing entry.`);
    continue;
  }
  const mf = Number(record.mf);
  const xf = Number(record.xf);
  if (![0, 1].includes(mf) || ![0, 1].includes(xf)) {
    fail(`entry ${record.bank}:${record.address} has an invalid mode; expected mf and xf in {0,1}.`);
  }
  const window = Number(record.window);
  if (!Number.isInteger(window) || window < 1 || addr + window > 0x10000) {
    fail(`entry ${record.bank}:${record.address} needs a positive window inside the bank.`);
  }
  const end = addr + window;
  const rows = decodeBodyRows(targetRom.data, bank, addr, end, mf, xf, targetEntrySpec);
  if (rows.length === 0 || rows[0].address !== addr) {
    fail(`entry ${record.bank}:${record.address} did not decode from its declared address.`);
  }
  const maxEnd = rows.reduce((max, row) => Math.max(max, row.address + row.length), addr);
  if (maxEnd !== end) {
    fail(`entry ${record.bank}:${record.address} window ends at ${hex(end, 4)}, but its CFG reaches ${hex(maxEnd, 4)}.`);
  }
  const copy = {
    id,
    bank,
    address: hex(addr, 4),
    cpuAddress: hex((bank << 16) | addr, 6),
    fileOffset: hex(bank * BANK_SIZE + (addr - 0x8000), 6),
    name: record.name ?? null,
    nameSource: 'entry-point',
    kind: record.kind === 'jumptable' ? 'jumptable' : 'routine',
    stub: Boolean(record.stub),
    evidenceStatus: 'confirmed',
    sources: ['entry'],
    instructions: rows.length,
    body: [hex(addr, 4), hex(end, 4)],
    sparse: Boolean((end - addr) > rows.length * 4),
    callers: [],
    callees: []
  };
  if (continuation) {
    copy.partial = true;
    copy.bodySource = 'entry-point-continuation';
  } else if (independent) {
    copy.partial = true;
    copy.bodySource = 'independent-decode';
  }
  entries.push(copy);
  entryById.set(id, copy);
  if (continuation) continuationEntries.push(copy);
  else {
    independentEntries.push(copy);
    independentRows.set(id, rows);
  }
}

// A single routine inside a skipped, byte-different bank can still match the
// destination ROM byte for byte. Copy every such JP entry boundary (the body
// span itself, not the surrounding bank) as a partial entry, just as an
// external target is copied. Existing reviewed, continuation and external
// entries already hold those addresses and are left untouched.
const identicalEntries = [];
const identicalSourceEntries = new Map();
for (const sourceEntry of source.entries ?? []) {
  const bank = Number(sourceEntry.bank);
  if (transferBanks.has(bank) || !sourceBanks.has(bank)) continue;
  if (!sourceEntry.body) continue;
  if (!sameBytes(bank, parseNumber(sourceEntry.body[0]), parseNumber(sourceEntry.body[1]))) continue;
  identicalSourceEntries.set(sourceEntry.id, sourceEntry);
  const addr = parseNumber(sourceEntry.address);
  const id = idFor(bank, addr);
  if (entryById.has(id)) continue;
  const copy = {
    id,
    bank,
    address: hex(addr, 4),
    cpuAddress: hex((bank << 16) | addr, 6),
    fileOffset: hex(bank * BANK_SIZE + (addr - 0x8000), 6),
    name: sourceEntry.name ?? null,
    nameSource: sourceEntry.nameSource ?? (sourceEntry.sources?.includes('entry') ? 'entry-point' : 'ghidra'),
    kind: sourceEntry.kind ?? 'routine',
    stub: Boolean(sourceEntry.stub),
    evidenceStatus: sourceEntry.evidenceStatus,
    sources: [...(sourceEntry.sources ?? [])],
    instructions: sourceEntry.instructions,
    body: [...sourceEntry.body],
    sparse: Boolean(sourceEntry.sparse),
    callers: [],
    callees: [],
    partial: true,
    transferredFrom: sourceEntry.id,
    bodySource: 'byte-identical-body'
  };
  entries.push(copy);
  entryById.set(id, copy);
  identicalEntries.push(copy);
}

// Call sites from those byte-identical bodies are the same instruction bytes
// in both ROMs, so transfer them and map every entry reference onto the final
// destination index. Calls from reviewed differing bodies and continuation
// entries are decoded from the EN ROM below instead.
const sourceEntriesByBank = new Map();
for (const entry of source.entries ?? []) {
  const bank = Number(entry.bank);
  const list = sourceEntriesByBank.get(bank) ?? [];
  list.push(entry);
  sourceEntriesByBank.set(bank, list);
}
for (const list of sourceEntriesByBank.values()) {
  list.sort((a, b) => parseNumber(a.address) - parseNumber(b.address));
}
function sourceContainingEntry(bank, addr) {
  let found = null;
  for (const entry of sourceEntriesByBank.get(bank) ?? []) {
    const start = parseNumber(entry.address);
    if (start > addr) break;
    const end = entry.body ? parseNumber(entry.body[1]) : start + 1;
    if (addr < end) found = entry;
  }
  return found;
}
function mapSourceEntryId(sourceId) {
  if (!sourceId) return null;
  const mapped = idMap.get(sourceId);
  if (mapped && entryById.has(mapped)) return mapped;
  const original = sourceEntriesById.get(sourceId);
  if (!original) return null;
  const candidate = idFor(original.bank, parseNumber(original.address));
  return entryById.has(candidate) ? candidate : null;
}
for (const call of source.calls ?? []) {
  if (transferBanks.has(call.fromBank)) continue;
  const callAddr = parseNumber(call.from) & 0xFFFF;
  // A nested independent or continuation entry decodes its own call sites from
  // the target ROM. If such an entry now owns this address (for example an
  // uncovered block inside a sparse byte-identical body), skip the stale
  // source call instead of duplicating it against the fresh EN decode.
  const targetDecodedOwner = entries.find((entry) => (
    entry.bank === Number(call.fromBank)
    && (entry.bodySource === 'independent-decode' || entry.bodySource === 'entry-point-continuation')
    && entry.body
    && callAddr >= parseNumber(entry.body[0])
    && callAddr < parseNumber(entry.body[1])
  ));
  if (targetDecodedOwner) continue;
  const fromEntry = sourceContainingEntry(Number(call.fromBank), callAddr);
  if (!fromEntry || !identicalSourceEntries.has(fromEntry.id)) continue;
  const enEntry = entryById.get(idFor(fromEntry.bank, parseNumber(fromEntry.address)));
  if (!enEntry || enEntry.bodySource === 'entry-point-continuation') continue;
  const row = {
    from: call.from,
    fromBank: call.fromBank,
    op: call.op,
    target: call.target,
    targetBank: call.targetBank,
    resolution: call.resolution,
    entryId: null
  };
  if (call.resolution !== 'runtime') {
    row.entryId = mapSourceEntryId(call.entryId);
    if (call.through) {
      const through = mapSourceEntryId(call.through);
      if (through) row.through = through;
    }
    if (call.resolution === 'inside-entry') {
      const container = row.entryId ? entryById.get(row.entryId) : null;
      const targetAddr = parseNumber(call.target) & 0xFFFF;
      const inside = container?.body
        && targetAddr >= parseNumber(container.body[0])
        && targetAddr < parseNumber(container.body[1]);
      if (!inside) {
        row.resolution = 'unindexed';
        row.entryId = null;
      }
    } else if (call.resolution === 'trampoline' && (!row.entryId || !row.through)) {
      row.resolution = 'unindexed';
      row.entryId = null;
      delete row.through;
    } else if (['entry', 'jumptable'].includes(call.resolution) && !row.entryId) {
      row.resolution = 'unindexed';
    }
  }
  calls.push(row);
}

const declaredEntryIds = [];
for (const entry of entries) {
  const record = targetEntries.get(`${entry.bank}:${parseNumber(entry.address)}`);
  if (!record) continue;
  if (typeof record.name === 'string' && record.name.length > 0) entry.name = record.name;
  entry.nameSource = 'entry-point';
  entry.evidenceStatus = 'confirmed';
  if (!entry.sources.includes('entry')) entry.sources = ['entry', ...entry.sources];
  declaredEntryIds.push(entry.id);
}

calls.sort((a, b) => parseNumber(a.from) - parseNumber(b.from) || parseNumber(a.target) - parseNumber(b.target));
entries.sort((a, b) => a.bank - b.bank || parseNumber(a.address) - parseNumber(b.address));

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

// Calls made by independently decoded entries. Resolve them against the final
// entry set; a target outside every indexed entry is kept as an unresolved
// edge rather than dropped.
const allEntryByKey = new Map(entries.map((entry) => [`${entry.bank}:${parseNumber(entry.address)}`, entry]));
const coveredCodeBanks = new Set(entries.map((entry) => entry.bank));
for (const independent of independentEntries) {
  const rows = independentRows.get(independent.id);
  const entry = independent;
  for (const row of rows) {
    if (!['JSR', 'JSL', 'JML'].includes(row.mn) || row.target === null) continue;
    const targetBank = row.mn === 'JSR' ? entry.bank : (row.target >> 16) & 0xFF;
    const targetAddr = row.target & 0xFFFF;
    const targetEntry = allEntryByKey.get(`${targetBank}:${targetAddr}`) ?? null;
    let resolution = 'unindexed';
    let entryId = null;
    if (targetEntry) {
      resolution = 'entry';
      entryId = targetEntry.id;
    } else {
      const container = containingEntry(targetBank, targetAddr);
      if (container) {
        resolution = 'inside-entry';
        entryId = container.id;
      } else if (!coveredCodeBanks.has(targetBank)) {
        resolution = 'outside-indexed-banks';
      }
    }
    calls.push({
      from: hex((entry.bank << 16) | row.address, 6),
      fromBank: entry.bank,
      op: row.mn,
      target: hex((targetBank << 16) | targetAddr, 6),
      targetBank,
      resolution,
      entryId
    });
  }
}

// Calls from reviewed differing-body entries are decoded from the EN ROM after
// the final entry set exists. The CFG walk covers each reviewed body; an
// intra-body JMP/JML tail target is also followed for its call sites, with the
// mode carried across the jump, because the reviewed boundary extends past it.
const reviewedCalls = [];
const reviewedCallResolutions = {
  entry: 0, jumptable: 0, insideEntry: 0, trampoline: 0, runtime: 0, unresolved: 0
};
const runtimeStubs = (targetEntrySpec.runtime ?? [])
  .filter((stub) => !stub.target || String(stub.target) === target);
const runtimeKeys = new Set(runtimeStubs.map((stub) => `${Number(stub.bank)}:${parseNumber(String(stub.address))}`));
const reviewedJumptables = (targetEntrySpec.entries ?? [])
  .filter((record) => String(record.kind) === 'jumptable')
  .map((record) => {
    const bank = Number(record.bank);
    const start = parseNumber(String(record.address));
    return { bank, start, stop: start + Number(record.window ?? 0x80) };
  });
function jumptableFor(bank, addr) {
  return reviewedJumptables.find((table) => table.bank === bank && addr >= table.start && addr < table.stop) ?? null;
}
function targetRomAt(bank, addr, count) {
  const offset = bank * BANK_SIZE + (addr - 0x8000);
  if (offset < 0 || offset + count > targetRom.data.length) return null;
  return targetRom.data.subarray(offset, offset + count);
}
function targetJumpAt(bank, addr) {
  const bytes = targetRomAt(bank, addr, 4);
  if (!bytes) return null;
  if (bytes[0] === 0x4c) return { bank, addr: bytes[1] | (bytes[2] << 8) };
  if (bytes[0] === 0x5c) return { bank: bytes[3], addr: bytes[1] | (bytes[2] << 8) };
  return null;
}
function reviewedTrampoline(bank, addr) {
  let throughId = null;
  let cursor = { bank, addr };
  for (let hop = 0; hop < 4; hop += 1) {
    const entry = allEntryByKey.get(`${cursor.bank}:${cursor.addr}`) ?? null;
    if (entry) {
      const jump = entry.instructions === 1 && entry.stub ? targetJumpAt(entry.bank, cursor.addr) : null;
      if (!jump) return throughId ? { entry, throughId } : null;
      throughId ??= entry.id;
      cursor = jump;
    } else {
      const table = jumptableFor(cursor.bank, cursor.addr);
      const jump = table ? targetJumpAt(cursor.bank, cursor.addr) : null;
      if (!jump) return null;
      throughId ??= allEntryByKey.get(`${table.bank}:${table.start}`)?.id ?? null;
      cursor = jump;
    }
  }
  return null;
}
function collectEntryCallRows(entry, record) {
  const mf = Number(record.mf);
  const xf = Number(record.xf);
  if (![0, 1].includes(mf) || ![0, 1].includes(xf)) {
    fail(`reviewed entry ${entry.id} has an invalid mode; expected mf and xf in {0,1}.`);
  }
  const start = parseNumber(entry.body[0]);
  const end = parseNumber(entry.body[1]);
  const pending = [{ addr: start, mf, xf, start }];
  const seen = new Set([start]);
  const callsByAddress = new Map();
  while (pending.length > 0) {
    const item = pending.shift();
    const rows = decodeBodyRows(
      targetRom.data, entry.bank, item.addr, end, item.mf, item.xf,
      item.start === start ? targetEntrySpec : null
    );
    for (const row of rows) {
      if (['JSR', 'JSL', 'JML'].includes(row.mn) && row.target !== null) {
        callsByAddress.set(row.address, row);
      }
      if ((row.mn === 'JMP' || row.mn === 'JML') && row.target !== null) {
        const targetBank = row.mn === 'JML' ? (row.target >> 16) & 0xFF : entry.bank;
        const targetAddr = row.target & 0xFFFF;
        if (targetBank === entry.bank && targetAddr >= start && targetAddr < end && !seen.has(targetAddr)) {
          seen.add(targetAddr);
          pending.push({ addr: targetAddr, mf: row.nextMf, xf: row.nextXf, start: targetAddr });
        }
      }
    }
  }
  return [...callsByAddress.values()].sort((a, b) => a.address - b.address);
}
function resolveEntryCall(entry, row) {
  const targetBank = row.mn === 'JSR' ? entry.bank : (row.target >> 16) & 0xFF;
  const targetAddr = row.target & 0xFFFF;
  const targetEntry = allEntryByKey.get(`${targetBank}:${targetAddr}`) ?? null;
  const table = targetEntry ? null : jumptableFor(targetBank, targetAddr);
  const tableId = table ? allEntryByKey.get(`${table.bank}:${table.start}`)?.id ?? null : null;
  const container = targetEntry ? null : containingEntry(targetBank, targetAddr);
  const runtime = runtimeKeys.has(`${targetBank}:${targetAddr}`);
  let resolution;
  if (runtime) resolution = 'runtime';
  else if (targetEntry) resolution = 'entry';
  else if (tableId) resolution = 'jumptable';
  else if (container) resolution = 'inside-entry';
  else if (targetBank === entry.bank || coveredCodeBanks.has(targetBank)) resolution = 'unindexed';
  else resolution = 'outside-indexed-banks';
  const walk = runtime ? null : reviewedTrampoline(targetBank, targetAddr);
  let entryId = walk?.entry.id ?? targetEntry?.id ?? tableId ?? container?.id ?? null;
  let through = walk?.throughId ?? null;
  if (walk) resolution = 'trampoline';
  if (runtime || ['unindexed', 'outside-indexed-banks'].includes(resolution)) {
    entryId = null;
    through = null;
  }
  const call = {
    from: hex((entry.bank << 16) | row.address, 6),
    fromBank: entry.bank,
    op: row.mn,
    target: hex((targetBank << 16) | targetAddr, 6),
    targetBank,
    resolution,
    entryId
  };
  if (through) call.through = through;
  return call;
}
function countCallResolution(resolutions, resolution) {
  if (resolution === 'entry') resolutions.entry += 1;
  else if (resolution === 'jumptable') resolutions.jumptable += 1;
  else if (resolution === 'inside-entry') resolutions.insideEntry += 1;
  else if (resolution === 'trampoline') resolutions.trampoline += 1;
  else if (resolution === 'runtime') resolutions.runtime += 1;
  else resolutions.unresolved += 1;
}
for (const reviewed of reviewedEntries) {
  const entry = entryById.get(reviewed.entryId);
  const record = entry ? targetEntries.get(`${entry.bank}:${parseNumber(entry.address)}`) : null;
  if (!entry || !record?.bodyRepair) fail(`reviewed entry ${reviewed.entryId} is missing its bodyRepair record.`);
  for (const row of collectEntryCallRows(entry, record)) {
    const call = resolveEntryCall(entry, row);
    reviewedCalls.push(call);
    countCallResolution(reviewedCallResolutions, call.resolution);
    calls.push(call);
  }
}
const continuationCalls = [];
const continuationCallResolutions = {
  entry: 0, jumptable: 0, insideEntry: 0, trampoline: 0, runtime: 0, unresolved: 0
};
for (const entry of continuationEntries) {
  const record = targetEntries.get(`${entry.bank}:${parseNumber(entry.address)}`);
  if (!record?.continuation) fail(`continuation entry ${entry.id} is missing its continuation record.`);
  for (const row of collectEntryCallRows(entry, record)) {
    const call = resolveEntryCall(entry, row);
    continuationCalls.push(call);
    countCallResolution(continuationCallResolutions, call.resolution);
    calls.push(call);
  }
}
calls.sort((a, b) => parseNumber(a.from) - parseNumber(b.from) || parseNumber(a.target) - parseNumber(b.target));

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

const partialBanks = [...new Set(entries.filter((entry) => entry.partial).map((entry) => entry.bank))]
  .sort((a, b) => a - b);
for (const bank of partialBanks) {
  const routines = entries.filter((entry) => entry.bank === bank);
  const edges = calls.filter((call) => call.fromBank === bank);
  banks.push({
    bank,
    cpuBank: hex(bank, 2),
    fileOffsetStart: hex(bank * BANK_SIZE, 6),
    fileOffsetEnd: hex(bank * BANK_SIZE + BANK_SIZE - 1, 6),
    entryPoints: 0,
    cdlSeeds: 0,
    cdlCodeBytes: 0,
    instructionCount: sum(routines, (entry) => entry.instructions),
    routines: routines.length,
    stubs: routines.filter((entry) => entry.stub).length,
    confirmed: routines.filter((entry) => entry.evidenceStatus === 'confirmed').length,
    callSites: edges.length,
    crossBankCalls: edges.filter((call) => call.targetBank !== bank).length,
    unresolvedCalls: edges.filter((call) => !RESOLVED.has(call.resolution)).length,
    partial: true,
    note: 'Byte-different source bank: every JP entry is present (byte-identical bodies copied as bodySource byte-identical-body, differing bodies imported from reviewed bodyRepair records), plus reviewed continuation entries and independently decoded EN entries (bodySource independent-decode); call edges come from the byte-identical bodies, the reviewed differing-body entries, the continuation entries and the independent entries (decoded from the EN ROM).'
  });
}

const independentBanks = [...new Set(independentEntries.map((entry) => entry.bank))].sort((a, b) => a - b);
for (const bank of independentBanks) {
  if (banks.some((row) => row.bank === bank)) continue;
  const routines = entries.filter((entry) => entry.bank === bank);
  const edges = calls.filter((call) => call.fromBank === bank);
  banks.push({
    bank,
    cpuBank: hex(bank, 2),
    fileOffsetStart: hex(bank * BANK_SIZE, 6),
    fileOffsetEnd: hex(bank * BANK_SIZE + BANK_SIZE - 1, 6),
    entryPoints: routines.length,
    cdlSeeds: 0,
    cdlCodeBytes: 0,
    instructionCount: sum(routines, (entry) => entry.instructions),
    routines: routines.length,
    stubs: routines.filter((entry) => entry.stub).length,
    confirmed: routines.filter((entry) => entry.evidenceStatus === 'confirmed').length,
    callSites: edges.length,
    crossBankCalls: edges.filter((call) => call.targetBank !== bank).length,
    unresolvedCalls: edges.filter((call) => !RESOLVED.has(call.resolution)).length,
    independent: true,
    note: 'EN-only bank decoded independently from the destination entry-point table; its confirmed entry points are indexed, with calls outside indexed entries left unresolved.'
  });
}

const dataBankRows = (targetEntrySpec.dataBanks ?? [])
  .filter((row) => !row.target || String(row.target) === target);
for (const row of dataBankRows) {
  const bank = Number(row.bank);
  if (!Number.isInteger(bank) || banks.some((candidate) => candidate.bank === bank)) continue;
  banks.push({
    bank,
    cpuBank: hex(bank, 2),
    fileOffsetStart: hex(bank * BANK_SIZE, 6),
    fileOffsetEnd: hex(bank * BANK_SIZE + BANK_SIZE - 1, 6),
    entryPoints: 0,
    cdlSeeds: 0,
    cdlCodeBytes: 0,
    instructionCount: 0,
    routines: 0,
    stubs: 0,
    confirmed: 0,
    callSites: 0,
    crossBankCalls: 0,
    unresolvedCalls: 0,
    dataOnly: true,
    note: row.note ?? null,
    dataStructures: row.dataStructures ?? []
  });
}
banks.sort((a, b) => a.bank - b.bank);

const crossBank = calls.filter((call) => call.targetBank !== call.fromBank);
const index = {
  schemaVersion: 1,
  target,
  description:
    `Routine inventory transferred from the ${from.toUpperCase()} index for banks whose bytes are ` +
    'identical in both ROMs. An entry is a routine boundary, not a verified symbol. A call that ' +
    'leaves the transferred banks is kept and marked outside-indexed-banks rather than guessed; ' +
    'incoming calls from banks that were not transferred are omitted, because those banks differ ' +
    'between the targets and a source-side call site there is not evidence for this image. Where ' +
    'such a call names a source routine whose bytes are identical in the target ROM, that entry ' +
    'boundary is copied and marked partial; a skipped-bank source entry whose destination entry ' +
    'point carries a reviewed bodyRepair for a differing EN body is copied the same way with its ' +
    'reviewed EN boundary and instruction count, and its call sites are decoded from the target ' +
    'ROM (including intra-body JMP/JML tail targets) and resolved against the destination index. ' +
    'Every other source entry in a skipped bank whose ' +
    'body span is byte-identical in the target ROM is likewise copied as a partial entry with ' +
    'bodySource byte-identical-body, and its source call sites are transferred with target ' +
    'references mapped to the destination index. Destination-only banks absent from the source ' +
    'index are decoded independently from the destination entry-point table; their confirmed ' +
    'entry points are added with target-ROM CFG boundaries and calls. Reviewed continuation ' +
    'records in that table (continuation: true) and independently decoded EN records in the ' +
    'partial source banks (independent: true) are likewise decoded from the target ROM into ' +
    'the partial source banks, and their call sites are decoded from the target ROM and ' +
    'resolved against the final destination index. Banks ' +
    'classified in that table\'s dataBanks block are listed as data-only rows. The bank row ' +
    'says the inventory is not complete.',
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
    banks: [...transferBanks].sort((a, b) => a - b).map((bank) => ({ bank, differingBytes: 0 })),
    skipped,
    externalTargets: resolvedExternals,
    reviewedEntryPoints: {
      entries: reviewedEntries.length,
      calls: reviewedCalls.length,
      resolutions: reviewedCallResolutions,
      note: 'JP entries in skipped banks whose differing EN bodies were reviewed; the destination entry-point bodyRepair supplies the EN boundary and instruction count, and their call sites are decoded from the target ROM, including intra-body JMP/JML tail targets, and resolved against the final destination index.',
      boundaries: reviewedEntries
        .filter((row) => JSON.stringify(row.jpBody) !== JSON.stringify(row.enBody))
        .map(({ entryId, jpBody, enBody, instructions }) => ({ entryId, jpBody, enBody, instructions }))
    },
    identicalBodyEntryPoints: {
      entries: identicalEntries.length,
      banks: [...new Set(identicalEntries.map((entry) => entry.bank))].sort((a, b) => a - b),
      note: 'JP entries in byte-different source banks whose body spans match the destination ROM byte for byte; copied as partial entries with bodySource byte-identical-body and their JP call sites transferred with target references mapped to the destination index.'
    },
    independentEntryPoints: {
      entries: independentEntries.length,
      banks: independentBanks,
      note: 'Entry points decoded from the target ROM with the same CFG rules as code-ASM: destination-only banks absent from the source index, plus independently decoded EN records (independent: true) in the partial source banks; their call sites are resolved against the final destination index.'
    },
    continuationEntryPoints: {
      entries: continuationEntries.length,
      banks: [...new Set(continuationEntries.map((entry) => entry.bank))].sort((a, b) => a - b),
      calls: continuationCalls.length,
      resolutions: continuationCallResolutions,
      note: 'Reviewed continuation entries (continuation: true) in partial source banks; decoded from the target ROM into the partial bank, with their call sites decoded from the target ROM and resolved against the final destination index.'
    },
    dataBanks: {
      rows: dataBankRows.length,
      banks: dataBankRows.map((row) => Number(row.bank)).filter(Number.isInteger).sort((a, b) => a - b),
      note: 'Destination-only banks classified as non-code in the destination entry-point table.'
    },
    targetEntryPoints: {
      path: exists(targetEntriesPath) ? rel(targetEntriesPath) : null,
      applied: declaredEntryIds.length
    }
  },
  banks,
  summary: {
    banks: banks.length,
    partialBanks: partialBanks.length,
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
if (independentEntries.length > 0) {
  console.log(`  independent entry points: ${independentEntries.length} in bank(s) ${independentBanks.join(', ')}`);
}
if (continuationEntries.length > 0) {
  const continuationBanks = [...new Set(continuationEntries.map((entry) => entry.bank))].sort((a, b) => a - b);
  console.log(`  continuation entry points: ${continuationEntries.length} in bank(s) ${continuationBanks.join(', ')}`);
}
if (identicalEntries.length > 0) {
  const identicalBanks = [...new Set(identicalEntries.map((entry) => entry.bank))].sort((a, b) => a - b);
  console.log(`  byte-identical entry points: ${identicalEntries.length} in bank(s) ${identicalBanks.join(', ')}`);
}
if (dataBankRows.length > 0) {
  console.log(`  data-only banks: ${dataBankRows.length}`);
}
console.log(
  `  total   ${index.summary.routines} routines, ${index.summary.callSites} call sites, ` +
    `${index.summary.crossBank} cross-bank, ${index.summary.unresolved} unresolved`
);

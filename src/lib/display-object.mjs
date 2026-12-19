import { OPCODE_BY_OP } from './display-object-spec.mjs';

// Bank $1E is the display-object data bank. The 256-word script pointer table
// sits at $1E:D0F8 (ids $00-$FF); one extra word at $1E:D2F8 (read by $02:8712
// with A=0) points at $FE90 and is labelled id $100. Streams fill
// $1E:D2FA-$1E:FEF7. The tile-record table at $1E:BDE8 and the per-id byte
// tables at $1E:B208/$1E:C678/$1E:B2E8 sit before the character table and the
// script table.
export const DISPLAY_OBJECTS = {
  bank: 0x1E,
  bankBaseFile: 0x0F0000,
  tableCpu: '0x1E:D0F8',
  tableOffset: 0x0F50F8,
  tableWords: 256,
  extraCpu: '0x1E:D2F8',
  extraOffset: 0x0F52F8,
  extraId: 0x100,
  poolCpuStart: '0x1E:D2FA',
  poolCpuEnd: '0x1E:FEF7',
  poolOffsetStart: 0x0F52FA,
  poolOffsetEnd: 0x0F7EF7,
  poolStart: 0xD2FA,
  poolEnd: 0xFEF7,
  poolBytes: 0x2BFD,
  recordCpu: '0x1E:BDE8',
  recordOffset: 0x0F3DE8,
  recordStride: 4,
  recordCount: 32,
  auxTables: {
    attr: {
      cpu: '0x1E:B208',
      addr: 0xB208,
      fileOffset: '0x0F3208',
      count: 256,
      note: '256-byte indexed view $1E:B208-$1E:B307 ($09:E40A: LDA $1E:B208,X with an 8-bit X). The structured data ends at $1E:B2E7; bytes $1E:B2E8-$1E:B307 are the start of the byteMap table, so the two 256-byte indexed views overlap by 32 bytes.'
    },
    descriptor: {
      cpu: '0x1E:C678',
      addr: 0xC678,
      fileOffset: '0x0F4678',
      count: 256,
      note: '256-byte indexed view $1E:C678-$1E:C777 ($09:E40A: LDA $1E:C678,X with an 8-bit X). The table bytes continue past this window; structured data runs from $1E:C6B8 onward.'
    },
    byteMap: {
      cpu: '0x1E:B2E8',
      addr: 0xB2E8,
      fileOffset: '0x0F32E8',
      count: 256,
      note: '256-byte map $1E:B2E8-$1E:B3E7 indexed by (A & 0xFF) from $02:D738 (entry D6EA record builder); its first 32 bytes coincide with the tail of the attr view above.'
    }
  },
  lookupTables: {
    thresholds8: { cpu: '0x1E:8000', fileOffset: '0x0F0000', count: 8 },
    buckets16: { cpu: '0x1E:8008', fileOffset: '0x0F0008', count: 16, stride: 2 },
    blocks16: { cpu: '0x1E:8028', fileOffset: '0x0F0028', count: 16, stride: 46, recordWords: 23 },
    words128: { cpu: '0x1E:8308', fileOffset: '0x0F0308', count: 128, stride: 2 }
  }
};

const hex2 = (value) => `0x${Number(value).toString(16).toUpperCase().padStart(2, '0')}`;
const hex4 = (value) => `0x${Number(value).toString(16).toUpperCase().padStart(4, '0')}`;
const hex6 = (value) => `0x${Number(value).toString(16).toUpperCase().padStart(6, '0')}`;
const plain2 = (value) => Number(value).toString(16).toUpperCase().padStart(2, '0');
const plain4 = (value) => Number(value).toString(16).toUpperCase().padStart(4, '0');
const bytesHex = (bytes) => bytes.map((value) => plain2(value ?? 0)).join(' ');

export function readByte(data, addr) {
  if (addr < 0x8000 || addr > 0xFFFF) return null;
  const offset = DISPLAY_OBJECTS.bankBaseFile + (addr - 0x8000);
  return offset >= 0 && offset < data.length ? data[offset] : null;
}

export function readWord(data, addr) {
  const lo = readByte(data, addr);
  const hi = readByte(data, addr + 1);
  return lo === null || hi === null ? null : lo | (hi << 8);
}

function readBytes(data, addr, count) {
  const bytes = [];
  for (let k = 0; k < count; k += 1) bytes.push(readByte(data, addr + k) ?? 0);
  return bytes;
}

export function readDisplayObjectTable(data) {
  const entries = [];
  for (let i = 0; i < DISPLAY_OBJECTS.tableWords; i += 1) {
    const start = readWord(data, 0xD0F8 + 2 * i);
    if (start === null) throw new Error(`Display-object table word ${i} is outside the ROM.`);
    entries.push({ index: i, id: `$${plain2(i)}`, start: hex4(start), label: `obj_${plain2(i).toLowerCase()}` });
  }
  const extra = readWord(data, 0xD2F8);
  if (extra === null) throw new Error('Display-object extra word $1E:D2F8 is outside the ROM.');
  return { entries, extra: hex4(extra) };
}

function streamEnd(tokens) {
  const last = tokens[tokens.length - 1];
  return last.pc + last.width;
}

function tokenString(tokens) {
  return tokens.map((token) => `${plain4(token.pc)}:${plain2(token.op)}:${token.width}`).join(' ');
}

function parseTokens(text) {
  if (!text) return [];
  return text.split(' ').filter(Boolean).map((token) => {
    const [addr, op, width] = token.split(':');
    return {
      pc: Number.parseInt(addr, 16),
      op: Number.parseInt(op, 16),
      width: Number.parseInt(width, 10)
    };
  });
}

function walkStreams(data, table) {
  const entries = table.entries.map((entry) => ({
    id: entry.id,
    start: Number.parseInt(entry.start, 16),
    label: entry.label
  }));
  entries.push({ id: '$100', start: Number.parseInt(table.extra, 16), label: 'obj_100' });

  const knownStarts = new Set(entries.map((entry) => entry.start));
  const streams = [];
  const queue = entries.map((entry) => ({
    label: entry.label,
    id: entry.id,
    source: entry.id === '$100' ? 'extra' : 'table',
    start: entry.start,
    stack: [],
    loops: []
  }));
  const outOfBank = [];

  const enqueue = (kind, target, stack, loops, fromPc) => {
    if (target === null || target < 0x8000 || target > 0xFFFF) {
      outOfBank.push({ from: hex4(fromPc), target: target === null ? null : hex4(target) });
      return;
    }
    if (knownStarts.has(target)) return;
    knownStarts.add(target);
    const hex = plain4(target).toLowerCase();
    queue.push({
      label: `${kind}_${hex}`,
      id: `${kind}_${hex}`,
      source: kind === 'sub' ? 'call' : kind,
      start: target,
      stack: [...stack],
      loops: [...loops]
    });
  };

  while (queue.length > 0) {
    const item = queue.shift();
    let pc = item.start;
    const stack = [...item.stack];
    const loops = [...item.loops];
    const tokens = [];
    const visited = new Set();
    let why = 'guard';
    for (let step = 0; step < 4096; step += 1) {
      if (pc < 0x8000 || pc > 0xFFFF) { why = 'out-of-bank'; break; }
      const stateKey = `${pc}|${stack.join(',')}|${loops.join(',')}`;
      if (visited.has(stateKey)) { why = 'repeat'; break; }
      visited.add(stateKey);
      const op = readByte(data, pc);
      if (op === null) { why = 'out-of-bank'; break; }
      const spec = OPCODE_BY_OP.get(op);
      const width = spec.width;
      tokens.push({ pc, op, width });
      switch (spec.flow) {
        case 'end':
          why = 'free';
          step = 4096;
          break;
        case 'return':
          if (stack.length > 0) pc = stack.pop();
          else { why = 'return-top'; step = 4096; }
          break;
        case 'subreturn':
          if (stack.length > 0) pc = stack.pop();
          else { why = 'subreturn-top'; step = 4096; }
          break;
        case 'loop-tail':
          why = 'loop-tail';
          step = 4096;
          break;
        case 'wait':
        case 'repeat-end':
          pc += width;
          break;
        case 'repeat-start':
        case 'loop-frame':
          loops.push(pc + width);
          pc += width;
          break;
        case 'jump': {
          const target = readWord(data, pc + 1);
          enqueue('jump', target, stack, loops, pc);
          if (target === null || target < 0x8000 || target > 0xFFFF) { why = 'out-of-bank'; step = 4096; break; }
          pc = target;
          break;
        }
        case 'call': {
          const target = readWord(data, pc + 1);
          enqueue('sub', target, [], [], pc);
          stack.push(pc + width);
          if (target === null || target < 0x8000 || target > 0xFFFF) { why = 'out-of-bank'; step = 4096; break; }
          pc = target;
          break;
        }
        case 'gate': {
          const target = readWord(data, pc + 1);
          enqueue('gate', target, stack, loops, pc);
          pc += width;
          break;
        }
        case 'spawn': {
          const target = readWord(data, pc + 1);
          enqueue('spawn', target, [], [], pc);
          pc += width;
          break;
        }
        case 'subcall': {
          const target = readWord(data, pc + 1);
          stack.push(pc + width);
          if (target === null || target < 0x8000 || target > 0xFFFF) { why = 'out-of-bank'; step = 4096; break; }
          pc = target;
          break;
        }
        default:
          pc += width;
          break;
      }
    }
    streams.push({
      label: item.label,
      id: item.id,
      source: item.source,
      start: hex4(item.start),
      end: hex4(streamEnd(tokens)),
      why,
      tokens: tokenString(tokens)
    });
  }

  return {
    entries: entries.map((entry) => ({ id: entry.id, start: hex4(entry.start), label: entry.label })),
    streams,
    outOfBank
  };
}

function buildCoverage(streams) {
  const instructions = new Map();
  const conflicts = [];
  let tokenCount = 0;
  for (const stream of streams) {
    for (const token of parseTokens(stream.tokens)) {
      tokenCount += 1;
      const previous = instructions.get(token.pc);
      if (previous) {
        if (previous.op !== token.op || previous.width !== token.width) {
          conflicts.push({ addr: hex4(token.pc), a: token.op, b: previous.op });
        }
      } else {
        instructions.set(token.pc, { op: token.op, width: token.width });
      }
    }
  }
  const seen = new Uint8Array(0x10000);
  let coveredBytes = 0;
  let overlappingBytes = 0;
  let outsidePool = 0;
  for (const [pc, instr] of instructions) {
    for (let k = 0; k < instr.width; k += 1) {
      const addr = pc + k;
      if (addr < DISPLAY_OBJECTS.poolStart || addr >= DISPLAY_OBJECTS.poolEnd) outsidePool += 1;
      if (seen[addr] === 1) overlappingBytes += 1;
      else if (seen[addr] === 0) { seen[addr] = 1; coveredBytes += 1; }
    }
  }
  const holes = [];
  let holeStart = -1;
  for (let addr = DISPLAY_OBJECTS.poolStart; addr < DISPLAY_OBJECTS.poolEnd; addr += 1) {
    if (seen[addr] === 0) {
      if (holeStart < 0) holeStart = addr;
    } else if (holeStart >= 0) {
      holes.push({ start: hex4(holeStart), end: hex4(addr) });
      holeStart = -1;
    }
  }
  if (holeStart >= 0) holes.push({ start: hex4(holeStart), end: hex4(DISPLAY_OBJECTS.poolEnd) });
  const holeBytes = holes.reduce((sum, hole) => sum + (Number.parseInt(hole.end, 16) - Number.parseInt(hole.start, 16)), 0);
  return { instructions, conflicts, tokenCount, coveredBytes, overlappingBytes, outsidePool, holes, holeBytes };
}

function tally(items, keyOf) {
  const out = {};
  for (const item of items) {
    const key = keyOf(item);
    out[key] = (out[key] ?? 0) + 1;
  }
  return out;
}

function sortedTally(map) {
  const out = {};
  const keys = [...map.keys()].sort((a, b) => a - b);
  for (const key of keys) out[`0x${plain2(key)}`] = map.get(key);
  return out;
}

export function decodeDisplayObjects(data, meta = {}) {
  const table = readDisplayObjectTable(data);
  const { entries, streams, outOfBank } = walkStreams(data, table);
  const coverage = buildCoverage(streams);

  const starts = entries.map((entry) => Number.parseInt(entry.start, 16));
  const byStart = new Map();
  for (const entry of entries) {
    const start = Number.parseInt(entry.start, 16);
    if (!byStart.has(start)) byStart.set(start, []);
    byStart.get(start).push(entry.id);
  }
  const duplicatePointers = [...byStart.entries()]
    .filter(([, ids]) => ids.length > 1)
    .sort((a, b) => a[0] - b[0])
    .map(([start, ids]) => ({ pointer: hex4(start), ids }));

  const opCounts = new Map();
  for (const stream of streams) {
    for (const token of parseTokens(stream.tokens)) {
      opCounts.set(token.op, (opCounts.get(token.op) ?? 0) + 1);
    }
  }

  const records = [];
  for (let i = 0; i < DISPLAY_OBJECTS.recordCount; i += 1) {
    const bytes = readBytes(data, 0xBDE8 + i * DISPLAY_OBJECTS.recordStride, 4);
    const b1 = bytes[1];
    records.push({
      index: i,
      tileRow: hex2(bytes[0]),
      flags: hex2((b1 >> 3) & 0x1E),
      arg: hex2(b1 & 0x0F),
      word: hex4(bytes[2] | (bytes[3] << 8))
    });
  }

  const auxTables = {};
  for (const [name, info] of Object.entries(DISPLAY_OBJECTS.auxTables)) {
    const values = [];
    for (let i = 0; i < info.count; i += 1) values.push(readByte(data, info.addr + i));
    auxTables[name] = { cpu: info.cpu, fileOffset: info.fileOffset, count: info.count, note: info.note, values };
  }

  const lookupTables = {
    thresholds8: {
      cpu: DISPLAY_OBJECTS.lookupTables.thresholds8.cpu,
      fileOffset: DISPLAY_OBJECTS.lookupTables.thresholds8.fileOffset,
      count: 8,
      bytes: bytesHex(readBytes(data, 0x8000, 8))
    },
    buckets16: {
      cpu: DISPLAY_OBJECTS.lookupTables.buckets16.cpu,
      fileOffset: DISPLAY_OBJECTS.lookupTables.buckets16.fileOffset,
      count: 16,
      stride: 2,
      values: Array.from({ length: 16 }, (_, i) => readWord(data, 0x8008 + 2 * i))
    },
    blocks16: {
      cpu: DISPLAY_OBJECTS.lookupTables.blocks16.cpu,
      fileOffset: DISPLAY_OBJECTS.lookupTables.blocks16.fileOffset,
      count: 16,
      stride: 46,
      recordWords: 23,
      bytes: bytesHex(readBytes(data, 0x8028, 16 * 46))
    },
    words128: {
      cpu: DISPLAY_OBJECTS.lookupTables.words128.cpu,
      fileOffset: DISPLAY_OBJECTS.lookupTables.words128.fileOffset,
      count: 128,
      stride: 2,
      values: Array.from({ length: 128 }, (_, i) => readWord(data, 0x8308 + 2 * i))
    }
  };

  const summary = {
    entries: DISPLAY_OBJECTS.tableWords,
    extraEntries: 1,
    distinctPointers: new Set(starts).size,
    duplicatePointers: duplicatePointers.length,
    roots: entries.length,
    targets: streams.length - entries.length,
    streams: streams.length,
    tokens: coverage.tokenCount,
    instructions: coverage.instructions.size,
    coveredBytes: coverage.coveredBytes,
    holeBytes: coverage.holeBytes,
    holes: coverage.holes.length,
    coveragePercent: Number(((coverage.coveredBytes / DISPLAY_OBJECTS.poolBytes) * 100).toFixed(2)),
    conflicts: coverage.conflicts.length,
    overlappingBytes: coverage.overlappingBytes,
    outsidePoolBytes: coverage.outsidePool,
    outOfBankTargets: outOfBank.length,
    ends: tally(streams, (stream) => stream.why),
    rootEnds: tally(streams.filter((stream) => stream.source === 'table' || stream.source === 'extra'), (stream) => stream.why),
    sources: tally(streams, (stream) => stream.source),
    opCounts: sortedTally(opCounts)
  };

  return {
    schemaVersion: 1,
    target: 'jp',
    description: 'Bank-$1E display-object script index: the 256-word pointer table at $1E:D0F8, the extra word at $1E:D2F8, every reachable stream in $1E:D2FA-$1E:FEF7, uncovered pool holes, the $1E:BDE8 tile-record table and the auxiliary byte tables. Each stream tokens field is a space-separated list of addr:op:width hex tokens.',
    rom: meta.rom ?? null,
    table: {
      cpu: DISPLAY_OBJECTS.tableCpu,
      fileOffset: hex6(DISPLAY_OBJECTS.tableOffset),
      entries: DISPLAY_OBJECTS.tableWords,
      minPointer: hex4(Math.min(...starts)),
      maxPointer: hex4(Math.max(...starts)),
      distinctPointers: new Set(starts).size,
      duplicatePointers,
      extraWord: {
        cpu: DISPLAY_OBJECTS.extraCpu,
        fileOffset: hex6(DISPLAY_OBJECTS.extraOffset),
        value: hex4(table.extra),
        id: '$100'
      }
    },
    pool: {
      cpuStart: DISPLAY_OBJECTS.poolCpuStart,
      cpuEnd: DISPLAY_OBJECTS.poolCpuEnd,
      fileStart: hex6(DISPLAY_OBJECTS.poolOffsetStart),
      fileEnd: hex6(DISPLAY_OBJECTS.poolOffsetEnd),
      bytes: DISPLAY_OBJECTS.poolBytes
    },
    summary,
    entries,
    streams,
    holes: coverage.holes,
    records: {
      cpu: DISPLAY_OBJECTS.recordCpu,
      fileOffset: hex6(DISPLAY_OBJECTS.recordOffset),
      stride: DISPLAY_OBJECTS.recordStride,
      count: DISPLAY_OBJECTS.recordCount,
      fields: 'tileRow = byte 0; flags = (byte 1 >> 3) & 0x1E; arg = byte 1 & 0x0F; word = bytes 2-3 LE (Bank09_RecordDispatch, $09:C6CA)',
      entries: records
    },
    auxTables,
    lookupTables
  };
}

function parseHex(value) {
  if (typeof value !== 'string' || !/^0x[0-9A-Fa-f]+$/.test(value)) return null;
  return Number.parseInt(value, 16);
}

export function validateDisplayObjectsIndex(index) {
  const errors = [];
  const warnings = [];
  if (!index || typeof index !== 'object' || Array.isArray(index)) {
    return { errors: ['Display-object index must be an object.'], warnings };
  }
  if (index.schemaVersion !== 1) errors.push('Display-object index schemaVersion must be 1.');
  if (index.target !== 'jp') errors.push('Display-object index target must be jp.');
  if (index.table?.entries !== DISPLAY_OBJECTS.tableWords) errors.push('Display-object table must have 256 entries.');
  if (index.table?.extraWord?.value !== '0xFE90') errors.push('Display-object extra word must be 0xFE90.');
  if (!Array.isArray(index.entries) || index.entries.length !== 257) {
    errors.push(`Display-object index must have 257 entries, found ${index.entries?.length ?? 0}.`);
    return { errors, warnings };
  }
  if (!Array.isArray(index.streams) || index.streams.length === 0) {
    errors.push('Display-object index has no streams.');
    return { errors, warnings };
  }
  if (index.pool?.bytes !== DISPLAY_OBJECTS.poolBytes) errors.push('Display-object pool must be 11261 bytes.');

  const entryIds = new Set();
  const entryLabels = new Set();
  for (const entry of index.entries) {
    if (entryIds.has(entry.id)) errors.push(`Duplicate display-object id ${entry.id}.`);
    entryIds.add(entry.id);
    if (entryLabels.has(entry.label)) errors.push(`Duplicate display-object label ${entry.label}.`);
    entryLabels.add(entry.label);
    const start = parseHex(entry.start);
    if (start === null || start < DISPLAY_OBJECTS.poolStart || start >= DISPLAY_OBJECTS.poolEnd) {
      errors.push(`Display-object entry ${entry.id} has an out-of-pool start ${entry.start}.`);
    }
  }
  const streamByLabel = new Map();
  for (const stream of index.streams) {
    if (streamByLabel.has(stream.label)) errors.push(`Duplicate display-object stream label ${stream.label}.`);
    streamByLabel.set(stream.label, stream);
    if (!['table', 'extra', 'call', 'jump', 'gate', 'spawn'].includes(stream.source)) {
      errors.push(`Display-object stream ${stream.label} has invalid source ${stream.source}.`);
    }
    const start = parseHex(stream.start);
    const end = parseHex(stream.end);
    if (start === null || end === null) { errors.push(`Display-object stream ${stream.label} has an invalid start or end.`); continue; }
    const tokens = parseTokens(stream.tokens ?? '');
    if (tokens.length === 0) { errors.push(`Display-object stream ${stream.label} has no tokens.`); continue; }
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      const spec = OPCODE_BY_OP.get(token.op);
      if (!spec) { errors.push(`Display-object stream ${stream.label} has unknown opcode ${hex2(token.op)}.`); continue; }
      if (token.width !== spec.width) errors.push(`Display-object stream ${stream.label} token ${hex4(token.pc)} width ${token.width} does not match spec ${spec.width}.`);
      if (token.pc < DISPLAY_OBJECTS.poolStart || token.pc + token.width > DISPLAY_OBJECTS.poolEnd) {
        errors.push(`Display-object stream ${stream.label} token ${hex4(token.pc)} lies outside the pool.`);
      }
    }
    if (tokens[0].pc !== start) errors.push(`Display-object stream ${stream.label} start does not match its first token.`);
    if (tokens[tokens.length - 1].pc + tokens[tokens.length - 1].width !== end) errors.push(`Display-object stream ${stream.label} end does not match its last token.`);
  }
  for (const entry of index.entries) {
    const stream = streamByLabel.get(entry.label);
    if (!stream) errors.push(`Display-object entry ${entry.id} has no stream ${entry.label}.`);
    else if (stream.start !== entry.start) errors.push(`Display-object entry ${entry.id} start does not match its stream.`);
  }

  const coverage = buildCoverage(index.streams);
  const summary = index.summary ?? {};
  if (summary.roots !== index.entries.length) errors.push(`Display-object summary roots ${summary.roots} does not match ${index.entries.length}.`);
  if (summary.streams !== index.streams.length) errors.push(`Display-object summary streams ${summary.streams} does not match ${index.streams.length}.`);
  if (summary.targets !== index.streams.length - index.entries.length) errors.push('Display-object summary targets does not match the stream count.');
  if (summary.tokens !== coverage.tokenCount) errors.push(`Display-object summary tokens ${summary.tokens} does not match ${coverage.tokenCount}.`);
  if (summary.instructions !== coverage.instructions.size) errors.push(`Display-object summary instructions ${summary.instructions} does not match ${coverage.instructions.size}.`);
  if (summary.coveredBytes !== coverage.coveredBytes) errors.push(`Display-object summary coveredBytes ${summary.coveredBytes} does not match ${coverage.coveredBytes}.`);
  if (summary.holes !== coverage.holes.length) errors.push(`Display-object summary holes ${summary.holes} does not match ${coverage.holes.length}.`);
  if (summary.holeBytes !== coverage.holeBytes) errors.push(`Display-object summary holeBytes ${summary.holeBytes} does not match ${coverage.holeBytes}.`);
  if (summary.conflicts !== coverage.conflicts.length) errors.push('Display-object summary conflicts does not match the streams.');
  if (summary.overlappingBytes !== coverage.overlappingBytes) errors.push('Display-object summary overlappingBytes does not match the streams.');
  if (coverage.outsidePool > 0) errors.push(`Display-object streams cover ${coverage.outsidePool} bytes outside the pool.`);
  if ((index.holes ?? []).length !== coverage.holes.length) errors.push('Display-object holes array does not match the coverage scan.');
  else {
    for (let i = 0; i < coverage.holes.length; i += 1) {
      if (index.holes[i].start !== coverage.holes[i].start || index.holes[i].end !== coverage.holes[i].end) {
        errors.push(`Display-object hole ${i} does not match the coverage scan.`);
      }
    }
  }
  const ends = tally(index.streams, (stream) => stream.why);
  const sources = tally(index.streams, (stream) => stream.source);
  if (JSON.stringify(summary.ends) !== JSON.stringify(ends)) errors.push('Display-object summary ends does not match the streams.');
  if (JSON.stringify(summary.sources) !== JSON.stringify(sources)) errors.push('Display-object summary sources does not match the streams.');
  const rootEnds = tally(index.streams.filter((stream) => stream.source === 'table' || stream.source === 'extra'), (stream) => stream.why);
  if (JSON.stringify(summary.rootEnds) !== JSON.stringify(rootEnds)) errors.push('Display-object summary rootEnds does not match the root streams.');
  const opCounts = new Map();
  for (const stream of index.streams) for (const token of parseTokens(stream.tokens)) opCounts.set(token.op, (opCounts.get(token.op) ?? 0) + 1);
  if (JSON.stringify(summary.opCounts) !== JSON.stringify(sortedTally(opCounts))) errors.push('Display-object summary opCounts does not match the streams.');
  const starts = index.entries.map((entry) => parseHex(entry.start));
  if (summary.distinctPointers !== new Set(starts).size) errors.push('Display-object summary distinctPointers does not match the entries.');
  if (index.table?.distinctPointers !== new Set(starts).size) errors.push('Display-object table distinctPointers does not match the entries.');
  if (index.table?.duplicatePointers?.length !== summary.duplicatePointers) errors.push('Display-object duplicatePointers count does not match the summary.');

  if (index.records?.count !== DISPLAY_OBJECTS.recordCount || index.records?.entries?.length !== DISPLAY_OBJECTS.recordCount) {
    errors.push('Display-object tile-record table must have 32 entries.');
  } else {
    for (let i = 0; i < DISPLAY_OBJECTS.recordCount; i += 1) {
      const record = index.records.entries[i];
      if (record.index !== i) errors.push(`Display-object record ${i} has index ${record.index}.`);
      for (const field of ['tileRow', 'flags', 'arg', 'word']) {
        if (parseHex(record[field]) === null) errors.push(`Display-object record ${i} has invalid ${field}.`);
      }
      if ((parseHex(record.flags) ?? 0x1E) & ~0x1E) errors.push(`Display-object record ${i} flags exceed 0x1E.`);
    }
  }
  for (const [name, info] of Object.entries(DISPLAY_OBJECTS.auxTables)) {
    const table = index.auxTables?.[name];
    if (!table || !Array.isArray(table.values) || table.values.length !== info.count) {
      errors.push(`Display-object aux table ${name} must have ${info.count} values.`);
    } else if (table.values.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) {
      errors.push(`Display-object aux table ${name} has a value outside 0-255.`);
    }
  }
  if (!index.lookupTables || !index.lookupTables.thresholds8 || !index.lookupTables.buckets16 || !index.lookupTables.blocks16 || !index.lookupTables.words128) {
    errors.push('Display-object lookup tables block is incomplete.');
  }
  return { errors, warnings };
}

function streamLabelLookup(index) {
  const byStart = new Map();
  for (const stream of index.streams) {
    const start = Number.parseInt(stream.start, 16);
    if (!byStart.has(start)) byStart.set(start, stream.label);
  }
  for (const entry of index.entries) {
    const start = Number.parseInt(entry.start, 16);
    if (!byStart.has(start)) byStart.set(start, entry.label);
  }
  return byStart;
}

function renderTokenLines(data, stream, labelByStart) {
  const lines = [];
  const tokens = parseTokens(stream.tokens);
  for (const token of tokens) {
    const spec = OPCODE_BY_OP.get(token.op);
    const bytes = readBytes(data, token.pc, token.width);
    const bytesText = bytesHex(bytes);
    let comment = spec.name;
    if (spec.flow && spec.flow !== 'end' && spec.flow !== 'return' && spec.flow !== 'subreturn' && spec.flow !== 'loop-tail' && spec.flow !== 'wait' && spec.flow !== 'repeat-start' && spec.flow !== 'repeat-end' && spec.flow !== 'loop-frame') {
      const target = readWord(data, token.pc + 1);
      const label = target === null ? null : labelByStart.get(target);
      const suffix = label ? `${hex4(target)} -> ${label}` : (target === null ? '??' : hex4(target));
      comment = `${spec.name} ${suffix}`;
    } else if (spec.flow === 'loop-frame' || spec.flow === 'repeat-start') {
      comment = `${spec.name} -> ${hex4(token.pc + token.width)}`;
    }
    lines.push(`  ${hex4(token.pc)}  ${bytesText.padEnd(20)} ${`op_${plain2(token.op)}`.padEnd(10)} ; ${comment}`);
  }
  return lines;
}

export function renderObjectAsm(index, data, id) {
  const entry = index.entries.find((candidate) => candidate.id === id);
  if (!entry) throw new Error(`Display-object id ${id} does not exist.`);
  const stream = index.streams.find((candidate) => candidate.label === entry.label);
  const labelByStart = streamLabelLookup(index);
  const lines = [];
  lines.push(`; Object ${entry.id}  ${stream.start}-${stream.end}  ends ${stream.why}`);
  lines.push(`${entry.label}:`);
  lines.push(...renderTokenLines(data, stream, labelByStart));
  return `${lines.join('\n')}\n`;
}

export function renderDisplayObjectsAsm(index, data) {
  const lines = [];
  const s = index.summary;
  const labelByStart = streamLabelLookup(index);
  lines.push('; Romancing SaGa (JP) $1E display-object scripts');
  lines.push(`; Pointer table ${index.table.cpu} (256 words) + extra word ${index.table.extraWord.cpu} = ${index.table.extraWord.value} (id $100)`);
  lines.push(`; ${s.entries} table entries, ${s.distinctPointers} distinct pointers (${s.duplicatePointers} duplicate pointer pairs); roots ${s.roots}, discovered targets ${s.targets}, streams ${s.streams}`);
  lines.push(`; Pool ${index.pool.cpuStart}-${index.pool.cpuEnd} (${index.pool.bytes} bytes): ${s.coveredBytes} decoded (${s.coveragePercent}%), ${s.holes} holes / ${s.holeBytes} bytes; ${s.tokens} tokens, ${s.instructions} instructions`);
  lines.push(`; Ends: ${Object.entries(s.ends).map(([why, count]) => `${why} ${count}`).join(', ')}`);
  lines.push('; Generated by: node src/cli.mjs objects --asm');
  lines.push('');

  const rootLabels = new Set(index.entries.map((entry) => entry.label));
  const rootStreams = index.entries.map((entry) => ({
    entry,
    stream: index.streams.find((candidate) => candidate.label === entry.label)
  }));
  const targetStreams = index.streams.filter((stream) => !rootLabels.has(stream.label));

  for (const { entry, stream } of rootStreams) {
    lines.push('; ---------------------------------------------------------------------------');
    lines.push(`; ${entry.label}  id ${entry.id}  ${stream.start}-${stream.end}  ends ${stream.why}`);
    lines.push(`${entry.label}:`);
    lines.push(...renderTokenLines(data, stream, labelByStart));
    lines.push('');
  }
  for (const stream of targetStreams) {
    lines.push('; ---------------------------------------------------------------------------');
    lines.push(`; ${stream.label}  ${stream.source} target  ${stream.start}-${stream.end}  ends ${stream.why}`);
    lines.push(`${stream.label}:`);
    lines.push(...renderTokenLines(data, stream, labelByStart));
    lines.push('');
  }

  lines.push('; ---------------------------------------------------------------------------');
  lines.push(`; Unreferenced stream-pool bytes (${index.holes.length} ranges, ${s.holeBytes} bytes; no pointer targets these)`);
  index.holes.forEach((hole, holeIndex) => {
    const start = Number.parseInt(hole.start, 16);
    const end = Number.parseInt(hole.end, 16);
    lines.push(`; hole ${holeIndex + 1}  ${hole.start}-${hole.end}  (${end - start} bytes)`);
    lines.push(`pool_hole_${plain4(start).toLowerCase()}:`);
    const bytes = readBytes(data, start, end - start);
    for (let offset = 0; offset < bytes.length; offset += 16) {
      const chunk = bytes.slice(offset, offset + 16);
      lines.push(`  ${hex4(start + offset)}  .byte ${chunk.map((value) => `$${plain2(value)}`).join(', ')}`);
    }
  });
  lines.push('');

  lines.push('; ---------------------------------------------------------------------------');
  lines.push(`; ${index.records.cpu} tile-record table (${index.records.count} x ${index.records.stride} bytes) read by Bank09_RecordDispatch ($09:C6CA)`);
  lines.push(`; ${index.records.fields}`);
  for (const record of index.records.entries) {
    const address = 0xBDE8 + record.index * 4;
    const bytes = readBytes(data, address, 4);
    lines.push(`record_${plain2(record.index).toLowerCase()}:`);
    lines.push(`  ${hex4(address)}  .byte ${bytes.map((value) => `$${plain2(value)}`).join(', ')}  ; tileRow ${record.tileRow}  flags ${record.flags}  arg ${record.arg}  word ${record.word}`);
  }

  const text = `${lines.join('\n')}\n`;
  if (/[^\x00-\x7F]/.test(text)) throw new Error('Display-object ASM output contains non-ASCII characters.');
  return text;
}

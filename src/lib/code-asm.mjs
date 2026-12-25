// General code-index disassembly for both targets: a 65816 CFG decoder over
// data/<target>/code/index.json using the entry-point modes in
// tools/ghidra/entry-points.json (JP) or entry-points-en.json (EN). Every
// indexed routine or table entry gets one tracked row list (ADDR:LENGTH:TEXT),
// matching the repo instruction syntax used by data/jp/code/pool-handlers.json.

const CODE_ASM_TARGETS = {
  jp: {
    source: {
      codeIndex: 'data/jp/code/index.json',
      entryPoints: 'tools/ghidra/entry-points.json'
    },
    codeAsm: 'data/jp/code/code-asm.json',
    idPattern: /^jp-b[0-9a-f]{2}-[0-9a-f]{4}$/
  },
  en: {
    source: {
      codeIndex: 'data/en/code/index.json',
      entryPoints: 'tools/ghidra/entry-points-en.json'
    },
    codeAsm: 'data/en/code/code-asm.json',
    idPattern: /^en-b[0-9a-f]{2}-[0-9a-f]{4}$/
  }
};

export const CODE_ASM = {
  schemaVersion: 1,
  source: { ...CODE_ASM_TARGETS.jp.source },
  rowPattern: /^([0-9A-F]{4}):([1-4]):([\x20-\x7E]+)$/,
  addressPattern: /^0x[0-9A-F]{4}$/,
  idPattern: CODE_ASM_TARGETS.jp.idPattern,
  branchPattern: /^(BPL|BMI|BVC|BVS|BCC|BCS|BNE|BEQ|BRA|BRL)\b/
};

export function codeAsmSpec(target = 'jp') {
  const spec = CODE_ASM_TARGETS[String(target)];
  if (!spec) throw new Error(`Unknown code-ASM target "${target}". Expected jp or en.`);
  return spec;
}

const CONDITIONAL = new Set(['BPL', 'BMI', 'BVC', 'BVS', 'BCC', 'BCS', 'BNE', 'BEQ']);
const BRANCH_LONG = new Set(['BRA', 'BRL']);
const TERMINAL = new Set(['RTS', 'RTL', 'RTI', 'BRK', 'COP', 'WDM', 'STP', 'WAI']);
const TARGET_OPS = new Set(['BPL', 'BMI', 'BVC', 'BVS', 'BCC', 'BCS', 'BNE', 'BEQ', 'BRA', 'BRL', 'JMP', 'JSR', 'JML', 'JSL']);

const MATRIX = [
  [['BRK','imm8'],['ORA','indDpX'],['COP','imm8'],['ORA','sr'],['TSB','dp'],['ORA','dp'],['ASL','dp'],['ORA','indLong'],['PHP','imp'],['ORA','immM'],['ASL','acc'],['PHD','imp'],['TSB','abs'],['ORA','abs'],['ASL','abs'],['ORA','long']],
  [['BPL','rel8'],['ORA','indDpY'],['ORA','indDp'],['ORA','srY'],['TRB','dp'],['ORA','dpX'],['ASL','dpX'],['ORA','indLongY'],['CLC','imp'],['ORA','absY'],['INC','acc'],['TCS','imp'],['TRB','abs'],['ORA','absX'],['ASL','absX'],['ORA','longX']],
  [['JSR','abs'],['AND','indDpX'],['JSL','long'],['AND','sr'],['BIT','dp'],['AND','dp'],['ROL','dp'],['AND','indLong'],['PLP','imp'],['AND','immM'],['ROL','acc'],['PLD','imp'],['BIT','abs'],['AND','abs'],['ROL','abs'],['AND','long']],
  [['BMI','rel8'],['AND','indDpY'],['AND','indDp'],['AND','srY'],['BIT','dpX'],['AND','dpX'],['ROL','dpX'],['AND','indLongY'],['SEC','imp'],['AND','absY'],['DEC','acc'],['TSC','imp'],['BIT','absX'],['AND','absX'],['ROL','absX'],['AND','longX']],
  [['RTI','imp'],['EOR','indDpX'],['WDM','imm8'],['EOR','sr'],['MVP','blockMove'],['EOR','dp'],['LSR','dp'],['EOR','indLong'],['PHA','imp'],['EOR','immM'],['LSR','acc'],['PHK','imp'],['JMP','abs'],['EOR','abs'],['LSR','abs'],['EOR','long']],
  [['BVC','rel8'],['EOR','indDpY'],['EOR','indDp'],['EOR','srY'],['MVN','blockMove'],['EOR','dpX'],['LSR','dpX'],['EOR','indLongY'],['CLI','imp'],['EOR','absY'],['PHY','imp'],['TCD','imp'],['JML','long'],['EOR','absX'],['LSR','absX'],['EOR','longX']],
  [['RTS','imp'],['ADC','indDpX'],['PER','rel16'],['ADC','sr'],['STZ','dp'],['ADC','dp'],['ROR','dp'],['ADC','indLong'],['PLA','imp'],['ADC','immM'],['ROR','acc'],['RTL','imp'],['JMP','absInd'],['ADC','abs'],['ROR','abs'],['ADC','long']],
  [['BVS','rel8'],['ADC','indDpY'],['ADC','indDp'],['ADC','srY'],['STZ','dpX'],['ADC','dpX'],['ROR','dpX'],['ADC','indLongY'],['SEI','imp'],['ADC','absY'],['PLY','imp'],['TDC','imp'],['JMP','absIndX'],['ADC','absX'],['ROR','absX'],['ADC','longX']],
  [['BRA','rel8'],['STA','indDpX'],['BRL','rel16'],['STA','sr'],['STY','dp'],['STA','dp'],['STX','dp'],['STA','indLong'],['DEY','imp'],['BIT','immM'],['TXA','imp'],['PHB','imp'],['STY','abs'],['STA','abs'],['STX','abs'],['STA','long']],
  [['BCC','rel8'],['STA','indDpY'],['STA','indDp'],['STA','srY'],['STY','dpX'],['STA','dpX'],['STX','dpY'],['STA','indLongY'],['TYA','imp'],['STA','absY'],['TXS','imp'],['TXY','imp'],['STZ','abs'],['STA','absX'],['STZ','absX'],['STA','longX']],
  [['LDY','immX'],['LDA','indDpX'],['LDX','immX'],['LDA','sr'],['LDY','dp'],['LDA','dp'],['LDX','dp'],['LDA','indLong'],['TAY','imp'],['LDA','immM'],['TAX','imp'],['PLB','imp'],['LDY','abs'],['LDA','abs'],['LDX','abs'],['LDA','long']],
  [['BCS','rel8'],['LDA','indDpY'],['LDA','indDp'],['LDA','srY'],['LDY','dpX'],['LDA','dpX'],['LDX','dpY'],['LDA','indLongY'],['CLV','imp'],['LDA','absY'],['TSX','imp'],['TYX','imp'],['LDY','absX'],['LDA','absX'],['LDX','absY'],['LDA','longX']],
  [['CPY','immX'],['CMP','indDpX'],['REP','imm8'],['CMP','sr'],['CPY','dp'],['CMP','dp'],['DEC','dp'],['CMP','indLong'],['INY','imp'],['CMP','immM'],['DEX','imp'],['WAI','imp'],['CPY','abs'],['CMP','abs'],['DEC','abs'],['CMP','long']],
  [['BNE','rel8'],['CMP','indDpY'],['CMP','indDp'],['CMP','srY'],['PEI','indDp'],['CMP','dpX'],['DEC','dpX'],['CMP','indLongY'],['CLD','imp'],['CMP','absY'],['PHX','imp'],['STP','imp'],['JML','absIndLong'],['CMP','absX'],['DEC','absX'],['CMP','longX']],
  [['CPX','immX'],['SBC','indDpX'],['SEP','imm8'],['SBC','sr'],['CPX','dp'],['SBC','dp'],['INC','dp'],['SBC','indLong'],['INX','imp'],['SBC','immM'],['NOP','imp'],['XBA','imp'],['CPX','abs'],['SBC','abs'],['INC','abs'],['SBC','long']],
  [['BEQ','rel8'],['SBC','indDpY'],['SBC','indDp'],['SBC','srY'],['PEA','abs'],['SBC','dpX'],['INC','dpX'],['SBC','indLongY'],['SED','imp'],['SBC','absY'],['PLX','imp'],['XCE','imp'],['JSR','absIndX'],['SBC','absX'],['INC','absX'],['SBC','longX']]
];

export const OPCODES = [];
for (let row = 0; row < 16; row += 1) {
  for (let col = 0; col < 16; col += 1) {
    const [mn, mode] = MATRIX[row][col];
    OPCODES.push({ op: row * 16 + col, mn, mode });
  }
}

const hex2 = (value) => value.toString(16).toUpperCase().padStart(2, '0');
const hex4 = (value) => value.toString(16).toUpperCase().padStart(4, '0');

function readBytes(data, bank, addr, length) {
  const bytes = [];
  for (let i = 0; i < length; i += 1) {
    const at = addr + i;
    if (at < 0x8000 || at > 0xFFFF) return null;
    const offset = (bank & 0x7F) * 0x8000 + (at - 0x8000);
    if (offset < 0 || offset >= data.length) return null;
    bytes.push(data[offset]);
  }
  return bytes;
}

function immediateText(value) {
  return value <= 0xFF ? hex2(value) : hex4(value);
}

export function disassembleOne(data, bank, addr, mf, xf) {
  const bytes = readBytes(data, bank, addr, 4);
  if (!bytes) return null;
  const op = bytes[0];
  const spec = OPCODES[op];
  let width;
  switch (spec.mode) {
    case 'immM': width = mf ? 2 : 3; break;
    case 'immX': width = xf ? 2 : 3; break;
    case 'imm8': width = 2; break;
    case 'dp': case 'dpX': case 'dpY': case 'sr': case 'srY':
    case 'indDp': case 'indDpX': case 'indDpY': case 'indLong': case 'indLongY':
    case 'rel8':
      width = 2; break;
    case 'rel16': case 'abs': case 'absX': case 'absY': case 'blockMove':
    case 'absInd': case 'absIndX': case 'absIndLong':
      width = 3; break;
    case 'long': case 'longX': width = 4; break;
    case 'imp': case 'acc': width = 1; break;
    default: throw new Error(`unknown 65816 mode ${spec.mode}`);
  }
  if (bytes.length < width) return null;
  const raw = bytes.slice(0, width);
  const w16 = raw[1] | ((raw[2] ?? 0) << 8);
  const w24 = raw[1] | ((raw[2] ?? 0) << 8) | ((raw[3] ?? 0) << 16);
  const dp = raw[1];
  let text;
  let target = null;
  const mn = spec.mn;
  switch (spec.mode) {
    case 'imp': text = mn; break;
    case 'acc': text = `${mn} A`; break;
    case 'immM':
      text = `${mn} #$${immediateText(width === 2 ? raw[1] : w16)}`;
      break;
    case 'immX':
      text = `${mn} #$${immediateText(width === 2 ? raw[1] : w16)}`;
      break;
    case 'imm8': text = `${mn} #$${hex2(raw[1])}`; break;
    case 'dp': text = `${mn} $${hex2(dp)}`; break;
    case 'dpX': text = `${mn} $${hex2(dp)},X`; break;
    case 'dpY': text = `${mn} $${hex2(dp)},Y`; break;
    case 'sr': text = `${mn} $${hex2(dp)},S`; break;
    case 'srY': text = `${mn} ($${hex2(dp)},S),Y`; break;
    case 'indDp': text = `${mn} ($${hex2(dp)})`; break;
    case 'indDpX': text = `${mn} ($${hex2(dp)},X)`; break;
    case 'indDpY': text = `${mn} ($${hex2(dp)}),Y`; break;
    case 'indLong': text = `${mn} [$${hex2(dp)}]`; break;
    case 'indLongY': text = `${mn} [$${hex2(dp)}],Y`; break;
    case 'rel8': {
      const rel = raw[1] < 0x80 ? raw[1] : raw[1] - 0x100;
      target = (addr + width + rel) & 0xFFFF;
      text = `${mn} $${hex4(target)}`;
      break;
    }
    case 'rel16': {
      const rel = w16 < 0x8000 ? w16 : w16 - 0x10000;
      target = (addr + width + rel) & 0xFFFF;
      text = `${mn} $${hex4(target)}`;
      break;
    }
    case 'abs':
      if (TARGET_OPS.has(mn)) target = w16;
      text = `${mn} $${hex4(w16)}`; break;
    case 'absX': text = `${mn} $${hex4(w16)},X`; break;
    case 'absY': text = `${mn} $${hex4(w16)},Y`; break;
    case 'blockMove': text = `${mn} $${hex2(raw[2])},$${hex2(raw[1])}`; break;
    case 'absInd': text = `${mn} ($${hex4(w16)})`; break;
    case 'absIndX': text = `${mn} ($${hex4(w16)},X)`; break;
    case 'absIndLong': text = `${mn} [$${hex4(w16)}]`; break;
    case 'long':
      if (TARGET_OPS.has(mn)) target = w24;
      text = `${mn} $${hex2((w24 >> 16) & 0xFF)}:${hex4(w24 & 0xFFFF)}`; break;
    case 'longX': text = `${mn} $${hex2((w24 >> 16) & 0xFF)}:${hex4(w24 & 0xFFFF)},X`; break;
    default: throw new Error(`unknown 65816 mode ${spec.mode}`);
  }
  let nextMf = mf;
  let nextXf = xf;
  if (mn === 'REP' || mn === 'SEP') {
    const clear = mn === 'REP';
    if (raw[1] & 0x20) nextMf = clear ? 0 : 1;
    if (raw[1] & 0x10) nextXf = clear ? 0 : 1;
  }
  return {
    address: addr,
    length: width,
    op,
    mn,
    mode: spec.mode,
    text,
    bytes: raw,
    mf,
    xf,
    nextMf,
    nextXf,
    target
  };
}

function parseHex(value) {
  if (typeof value === 'number') return value;
  const text = String(value ?? '').trim();
  if (!/^0x[0-9A-Fa-f]+$/.test(text)) return null;
  return Number.parseInt(text.slice(2), 16);
}

function buildWindowOwners(entryPoints) {
  const owners = new Map();
  for (const entry of entryPoints?.entries ?? []) {
    if (String(entry.kind) !== 'function') continue;
    const bank = Number(entry.bank);
    const start = parseHex(entry.address);
    const window = Number(entry.window);
    if (!Number.isInteger(bank) || start === null || !Number.isInteger(window) || window <= 0) continue;
    let map = owners.get(bank);
    if (!map) {
      map = new Int32Array(0x8000);
      map.fill(-1);
      owners.set(bank, map);
    }
    for (let i = 0; i < window; i += 1) {
      const addr = start + i;
      if (addr < 0x8000 || addr > 0xFFFF) break;
      map[addr - 0x8000] = start;
    }
  }
  return owners;
}

function rowAllowed(row, ownerMap, start) {
  if (!ownerMap) return true;
  for (let i = 0; i < row.length; i += 1) {
    const addr = row.address + i;
    if (addr < 0x8000 || addr > 0xFFFF) return false;
    const owner = ownerMap[addr - 0x8000];
    if (owner !== -1 && owner !== start) return false;
  }
  return true;
}

function walkEntryRows(data, bank, start, end, mf, xf, ownerMap) {
  const stack = [{ addr: start, mf, xf }];
  const seen = new Map();
  const rows = new Map();
  const push = (item) => {
    if (item.addr >= start && item.addr < end) stack.push(item);
  };
  while (stack.length) {
    const item = stack.pop();
    if (seen.has(item.addr)) continue; // first mode reached wins; LIFO visits fallthrough first (see RUNBOOK 5.35)
    seen.set(item.addr, `${item.mf}${item.xf}`);
    const row = disassembleOne(data, bank, item.addr, item.mf, item.xf);
    if (!row) continue;
    if (item.addr + row.length > end) continue; // clip at the indexed body end
    rows.set(item.addr, row);
    const next = { addr: item.addr + row.length, mf: row.nextMf, xf: row.nextXf };
    if (CONDITIONAL.has(row.mn)) {
      if (row.target !== null) push({ addr: row.target, mf: row.nextMf, xf: row.nextXf });
      push(next);
    } else if (BRANCH_LONG.has(row.mn)) {
      if (row.target !== null) push({ addr: row.target, mf: row.nextMf, xf: row.nextXf });
    } else if (row.mn === 'JMP' || row.mn === 'JML') {
      // A tail transfer ends the Ghidra function body; its target is not part
      // of this entry even when it sits inside the body span (RUNBOOK 5.35).
    } else if (TERMINAL.has(row.mn)) {
      // Return or stop: the path ends here.
    } else {
      push(next);
    }
  }
  return [...rows.values()]
    .filter((row) => rowAllowed(row, ownerMap, start))
    .sort((a, b) => a.address - b.address);
}

// Expose the same CFG walk used by the code-ASM decoder so other tools can
// decode an independently declared entry body with the identical row rules.
export function decodeBodyRows(data, bank, start, end, mf, xf, entryPoints = null) {
  const ownerMap = entryPoints ? buildWindowOwners(entryPoints).get(Number(bank)) ?? null : null;
  return walkEntryRows(data, bank, start, end, mf, xf, ownerMap);
}

function entryRows(entry, ep, data, ownerMap) {
  const start = parseHex(entry.body?.[0] ?? entry.address);
  const end = parseHex(entry.body?.[1]);
  if (start === null || end === null || start < 0x8000 || end > 0x10000 || end <= start) {
    throw new Error(`Code index entry ${entry.id} has an invalid body span.`);
  }
  const mf = ep ? Number(ep.mf) : 0;
  const xf = ep ? Number(ep.xf) : 0;
  if (![0, 1].includes(mf) || ![0, 1].includes(xf)) {
    throw new Error(`Code index entry ${entry.id} has an invalid mode.`);
  }
  const rows = walkEntryRows(data, entry.bank, start, end, mf, xf, ownerMap);
  return { start, end, mf, xf, rows };
}

function summarize(entries) {
  const byBank = {};
  const modeSources = { entryPoint: 0, default: 0 };
  const modeCounts = { mf0: 0, mf1: 0, xf0: 0, xf1: 0 };
  let confirmed = 0;
  let observed = 0;
  let stubs = 0;
  let sparse = 0;
  let instructions = 0;
  let bytes = 0;
  const sortedBanks = [...new Set(entries.map((entry) => entry.bank))].sort((a, b) => a - b);
  for (const bank of sortedBanks) byBank[String(bank)] = { entries: 0, instructions: 0, bytes: 0 };
  for (const entry of entries) {
    if (entry.evidenceStatus === 'confirmed') confirmed += 1;
    else observed += 1;
    if (entry.stub) stubs += 1;
    if (entry.sparse) sparse += 1;
    instructions += entry.instructions;
    bytes += entry.bytes;
    if (entry.modeSource === 'entry-point') modeSources.entryPoint += 1;
    else modeSources.default += 1;
    modeCounts[`mf${entry.mf}`] += 1;
    modeCounts[`xf${entry.xf}`] += 1;
    const bank = byBank[String(entry.bank)];
    bank.entries += 1;
    bank.instructions += entry.instructions;
    bank.bytes += entry.bytes;
  }
  return { entries: entries.length, confirmed, observed, stubs, sparse, instructions, bytes, modeSources, modeCounts, byBank };
}

export function decodeCodeAsm(data, codeIndex, entryPoints, meta = {}) {
  if (!codeIndex || !Array.isArray(codeIndex.entries)) throw new Error('Code index has no entries array.');
  if (!entryPoints || !Array.isArray(entryPoints.entries)) throw new Error('Entry-point table has no entries array.');
  const target = String(meta.target ?? codeIndex.target ?? 'jp');
  const spec = codeAsmSpec(target);
  if (codeIndex.target && codeIndex.target !== target) {
    throw new Error(`Code index targets ${codeIndex.target}, expected ${target}.`);
  }
  if (entryPoints.target && entryPoints.target !== target) {
    throw new Error(`Entry-point table targets ${entryPoints.target}, expected ${target}.`);
  }
  const epByKey = new Map();
  for (const ep of entryPoints.entries) {
    const addr = parseHex(ep.address);
    if (addr === null) continue;
    epByKey.set(`${Number(ep.bank)}:${addr}`, ep);
  }
  const owners = buildWindowOwners(entryPoints);
  const sorted = [...codeIndex.entries].sort((a, b) => (Number(a.bank) - Number(b.bank)) || (parseHex(a.address) - parseHex(b.address)));
  const entries = [];
  for (const entry of sorted) {
    const start = parseHex(entry.address);
    const ep = epByKey.get(`${Number(entry.bank)}:${start}`);
    const decoded = entryRows(entry, ep, data, owners.get(Number(entry.bank)));
    const tokens = decoded.rows.map((row) => `${hex4(row.address)}:${row.length}:${row.text}`);
    entries.push({
      id: entry.id,
      bank: Number(entry.bank),
      address: `0x${hex4(start)}`,
      cpuAddress: `0x${hex2(entry.bank)}${hex4(start)}`,
      name: entry.name ?? null,
      kind: entry.kind ?? 'routine',
      stub: Boolean(entry.stub),
      evidenceStatus: entry.evidenceStatus,
      sparse: Boolean(entry.sparse),
      body: [entry.body[0], entry.body[1]],
      mf: decoded.mf,
      xf: decoded.xf,
      modeSource: ep ? 'entry-point' : 'default',
      instructions: tokens.length,
      bytes: decoded.rows.reduce((sum, row) => sum + row.length, 0),
      rows: tokens
    });
  }
  const summary = summarize(entries);
  return {
    schemaVersion: CODE_ASM.schemaVersion,
    target,
    description: `${target.toUpperCase()} code-index disassembly: one row list per indexed routine or table entry, with CFG-decoded 65816 rows in ADDR:LENGTH:TEXT form. Declared entry-point modes come from ${spec.source.entryPoints}; entries without an entry-point record use default M=0 X=0.`,
    ...(meta.rom ? { rom: meta.rom } : {}),
    source: { ...spec.source },
    summary,
    entries
  };
}

function parseRowToken(token) {
  const match = typeof token === 'string' ? token.match(CODE_ASM.rowPattern) : null;
  if (!match) return null;
  return {
    address: Number.parseInt(match[1], 16),
    length: Number.parseInt(match[2], 10),
    text: match[3]
  };
}

function blockRanges(rows) {
  const ranges = [];
  for (const row of rows) {
    const last = ranges[ranges.length - 1];
    if (last && row.address === last.end) last.end = row.address + row.length;
    else ranges.push({ start: row.address, end: row.address + row.length });
  }
  return ranges;
}

function controlTarget(text, bank) {
  const mnemonic = text.slice(0, 3);
  if (!TARGET_OPS.has(mnemonic)) return null;
  if (mnemonic === 'JML' || mnemonic === 'JSL') {
    const match = text.match(/\$([0-9A-F]{2}):([0-9A-F]{4})/);
    if (!match) return null;
    return { bank: Number.parseInt(match[1], 16), address: Number.parseInt(match[2], 16) };
  }
  const match = text.match(/\$([0-9A-F]{4})$/);
  if (!match) return null;
  return { bank, address: Number.parseInt(match[1], 16) };
}

export function renderCodeAsm(index, data) {
  const lines = [];
  const s = index.summary;
  const target = String(index.target ?? 'jp');
  const entryByAddress = new Map(index.entries.map((entry) => [`${entry.bank}:${parseHex(entry.address)}`, entry]));
  lines.push(`; Romancing SaGa (${target.toUpperCase()}) code-index disassembly`);
  lines.push(`; Generated by npm run code:asm from ${codeAsmSpec(target).codeAsm}`);
  lines.push(`; ${s.entries} entries (${s.confirmed} confirmed, ${s.observed} observed), ${s.stubs} stubs, ${s.sparse} sparse, ${s.instructions} instructions, ${s.bytes} decoded bytes`);
  lines.push(`; Mode: MF=0 XF=0 ${s.modeCounts.mf0}, MF=1 XF=0 ${s.modeCounts.mf1} (XF=0 ${s.modeCounts.xf0}, XF=1 ${s.modeCounts.xf1}); ${s.modeSources.entryPoint} entry-point modes, ${s.modeSources.default} default M=0 X=0`);
  lines.push('; Flow: conditional branches, BRA and BRL are followed; JMP/JML end the entry; other declared function windows are masked');
  lines.push('');
  for (const [bankKey, bank] of Object.entries(s.byBank)) {
    lines.push('; ===========================================================================');
    lines.push(`; Bank $${hex2(Number(bankKey))}: ${bank.entries} entries, ${bank.instructions} instructions, ${bank.bytes} bytes`);
    lines.push('; ===========================================================================');
    lines.push('');
    for (const entry of index.entries) {
      if (entry.bank !== Number(bankKey)) continue;
      lines.push('; ---------------------------------------------------------------------------');
      lines.push(...renderEntryLines(entry, data, entryByAddress));
      lines.push('');
    }
  }
  const text = `${lines.join('\n').trimEnd()}\n`;
  if (/[^\x00-\x7F]/.test(text)) throw new Error('Code ASM output contains non-ASCII characters.');
  return text;
}

function entryLabel(entry) {
  return `code_${entry.id.replace(/^(?:jp|en)-/, '').replace(/-/g, '_')}`;
}

function localLabel(bank, address) {
  return `loc_b${hex2(bank)}_${hex4(address).toLowerCase()}`;
}

function renderEntryLines(entry, data, entryByAddress = new Map()) {
  const rows = entry.rows.map(parseRowToken);
  const blocks = blockRanges(rows);
  const start = parseHex(entry.body[0]);
  const end = parseHex(entry.body[1]);
  const lines = [];
  const title = entry.name ?? '(unnamed)';
  lines.push(`; ${entry.id} ${title}  0x${hex2(entry.bank)}:${hex4(start)}-0x${hex2(entry.bank)}:${hex4(end)} (${entry.instructions} instructions, ${entry.bytes} bytes; span ${end - start})`);
  lines.push(`; Mode MF=${entry.mf} XF=${entry.xf} (${entry.modeSource})  ${entry.kind}  ${entry.evidenceStatus}  sparse=${entry.sparse}  stub=${entry.stub}`);
  lines.push(`; Blocks: ${blocks.length ? blocks.map((block) => `0x${hex4(block.start)}-0x${hex4(block.end)}`).join(', ') : 'none'}`);
  lines.push(`${entryLabel(entry)}:`);
  const rowAddresses = new Set(rows.map((row) => row.address));
  const localTargets = new Set();
  for (const row of rows) {
    const target = controlTarget(row.text, entry.bank);
    if (!target) continue;
    if (target.bank === entry.bank && target.address !== start && rowAddresses.has(target.address)) {
      localTargets.add(target.address);
    }
  }
  let previousEnd = null;
  for (const row of rows) {
    if (previousEnd !== null && row.address > previousEnd) {
      lines.push(`  ; gap 0x${hex4(previousEnd)}-0x${hex4(row.address)} (not part of this entry)`);
    }
    if (localTargets.has(row.address)) lines.push(`${localLabel(entry.bank, row.address)}:`);
    const bytes = readBytes(data, entry.bank, row.address, row.length);
    const byteText = bytes ? bytes.map((value) => hex2(value)).join(' ') : '??';
    let comment = '';
    const target = controlTarget(row.text, entry.bank);
    if (target) {
      const targetEntry = entryByAddress.get(`${target.bank}:${target.address}`);
      if (targetEntry && targetEntry.id !== entry.id) {
        comment = `  ; -> ${entryLabel(targetEntry)} ${targetEntry.name ?? '(unnamed)'}`;
      }
    }
    lines.push(`  0x${hex4(row.address)}  ${byteText.padEnd(12)} ${row.text}${comment}`);
    previousEnd = row.address + row.length;
  }
  return lines;
}

export function renderCodeEntryAsm(index, data, entryId) {
  const entry = index.entries.find((candidate) => candidate.id === entryId);
  if (!entry) return '';
  const entryByAddress = new Map(index.entries.map((candidate) => [`${candidate.bank}:${parseHex(candidate.address)}`, candidate]));
  const lines = renderEntryLines(entry, data, entryByAddress);
  const text = `${lines.join('\n')}\n`;
  if (/[^\x00-\x7F]/.test(text)) throw new Error('Code ASM output contains non-ASCII characters.');
  return text;
}

function checkRows(entry, errors) {
  const start = parseHex(entry.body?.[0] ?? null);
  const end = parseHex(entry.body?.[1]);
  if (!Array.isArray(entry.rows) || entry.rows.length === 0) {
    errors.push(`Code entry ${entry.id} has no rows.`);
    return null;
  }
  const parsed = [];
  let previousEnd = null;
  let bytes = 0;
  for (const token of entry.rows) {
    const row = parseRowToken(token);
    if (!row) {
      errors.push(`Code entry ${entry.id} has invalid row token ${JSON.stringify(token)}.`);
      continue;
    }
    if (!CODE_ASM.addressPattern.test(`0x${hex4(row.address)}`) || row.length < 1 || row.length > 4) {
      errors.push(`Code entry ${entry.id} row ${token} has an invalid width.`);
      continue;
    }
    if (start !== null && end !== null && (row.address < start || row.address + row.length > end)) {
      errors.push(`Code entry ${entry.id} row ${token} leaves its body span.`);
      continue;
    }
    if (!/^[A-Z]{3}(?: |$)/.test(row.text)) {
      errors.push(`Code entry ${entry.id} row ${token} has no mnemonic.`);
    }
    if (previousEnd !== null && row.address < previousEnd) {
      errors.push(`Code entry ${entry.id} rows overlap or are unsorted at 0x${hex4(row.address)}.`);
    }
    previousEnd = row.address + row.length;
    bytes += row.length;
    parsed.push(row);
  }
  if (parsed.length && start !== null && parsed[0].address !== start) {
    errors.push(`Code entry ${entry.id} first row does not start at ${entry.body?.[0]}.`);
  }
  if (entry.instructions !== parsed.length) {
    errors.push(`Code entry ${entry.id} instructions ${entry.instructions} does not match ${parsed.length} rows.`);
  }
  if (entry.bytes !== bytes) {
    errors.push(`Code entry ${entry.id} bytes ${entry.bytes} does not match ${bytes}.`);
  }
  return { parsed, bytes };
}

export function validateCodeAsmIndex(index, context = {}) {
  const errors = [];
  const warnings = [];
  if (!index || typeof index !== 'object' || Array.isArray(index)) {
    return { errors: ['Code ASM index must be an object.'], warnings };
  }
  if (index.schemaVersion !== CODE_ASM.schemaVersion) errors.push(`Code ASM index schemaVersion must be ${CODE_ASM.schemaVersion}.`);
  const target = String(index.target ?? '');
  const spec = (target === 'jp' || target === 'en') ? codeAsmSpec(target) : null;
  if (!spec) errors.push('Code ASM index target must be jp or en.');
  if (spec && (!index.source || index.source.codeIndex !== spec.source.codeIndex || index.source.entryPoints !== spec.source.entryPoints)) {
    errors.push(`Code ASM index source must name the ${target.toUpperCase()} code index and entry-point table.`);
  }
  if (!Array.isArray(index.entries)) {
    errors.push('Code ASM index must have an entries array.');
    return { errors, warnings };
  }

  const idPattern = spec ? spec.idPattern : CODE_ASM.idPattern;
  const ids = new Set();
  let previousKey = null;
  for (const [i, entry] of index.entries.entries()) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`Code ASM entry ${i} must be an object.`);
      continue;
    }
    if (!idPattern.test(String(entry.id ?? ''))) {
      errors.push(`Code ASM entry ${i} has invalid id ${JSON.stringify(entry.id)}.`);
      continue;
    }
    if (ids.has(entry.id)) errors.push(`Duplicate code ASM entry id ${entry.id}.`);
    ids.add(entry.id);
    if (!Number.isInteger(entry.bank) || entry.bank < 0 || entry.bank > 0x7F) {
      errors.push(`Code ASM entry ${entry.id} has invalid bank ${entry.bank}.`);
    }
    if (!CODE_ASM.addressPattern.test(String(entry.address ?? ''))) {
      errors.push(`Code ASM entry ${entry.id} has invalid address ${JSON.stringify(entry.address)}.`);
      continue;
    }
    const addr = parseHex(entry.address);
    if (spec && entry.id !== `${target}-b${hex2(entry.bank)}-${hex4(addr).toLowerCase()}`) {
      errors.push(`Code ASM entry ${entry.id} id does not match its bank/address.`);
    }
    if (entry.cpuAddress !== `0x${hex2(entry.bank)}${hex4(addr)}`) {
      errors.push(`Code ASM entry ${entry.id} cpuAddress does not match its bank/address.`);
    }
    if (!Array.isArray(entry.body) || entry.body.length !== 2
      || !CODE_ASM.addressPattern.test(String(entry.body[0]))
      || !CODE_ASM.addressPattern.test(String(entry.body[1]))) {
      errors.push(`Code ASM entry ${entry.id} has invalid body span.`);
    } else {
      const start = parseHex(entry.body[0]);
      const end = parseHex(entry.body[1]);
      if (start !== addr) errors.push(`Code ASM entry ${entry.id} body does not start at its address.`);
      if (end <= start || end > 0x10000) errors.push(`Code ASM entry ${entry.id} has an invalid body end.`);
    }
    if (entry.name !== null && typeof entry.name !== 'string') errors.push(`Code ASM entry ${entry.id} name must be a string or null.`);
    if (!['routine', 'jumptable'].includes(entry.kind)) errors.push(`Code ASM entry ${entry.id} has invalid kind ${entry.kind}.`);
    if (typeof entry.stub !== 'boolean') errors.push(`Code ASM entry ${entry.id} stub must be boolean.`);
    if (!['confirmed', 'observed'].includes(entry.evidenceStatus)) errors.push(`Code ASM entry ${entry.id} has invalid evidenceStatus.`);
    if (typeof entry.sparse !== 'boolean') errors.push(`Code ASM entry ${entry.id} sparse must be boolean.`);
    if (![0, 1].includes(entry.mf) || ![0, 1].includes(entry.xf)) errors.push(`Code ASM entry ${entry.id} has invalid mode.`);
    if (!['entry-point', 'default'].includes(entry.modeSource)) errors.push(`Code ASM entry ${entry.id} has invalid modeSource.`);
    if (entry.modeSource === 'default' && (entry.mf !== 0 || entry.xf !== 0)) {
      errors.push(`Code ASM entry ${entry.id} default mode must be M=0 X=0.`);
    }
    if (!Number.isInteger(entry.instructions) || entry.instructions < 0) errors.push(`Code ASM entry ${entry.id} has invalid instructions.`);
    if (!Number.isInteger(entry.bytes) || entry.bytes < 0) errors.push(`Code ASM entry ${entry.id} has invalid bytes.`);
    const key = [entry.bank, addr];
    if (previousKey && (key[0] < previousKey[0] || (key[0] === previousKey[0] && key[1] <= previousKey[1]))) {
      errors.push(`Code ASM entries are not sorted at ${entry.id}.`);
    }
    previousKey = key;
    checkRows(entry, errors);
  }

  // Summary consistency.
  const summary = index.summary ?? {};
  const byBank = {};
  let confirmed = 0;
  let observed = 0;
  let stubs = 0;
  let sparse = 0;
  let instructions = 0;
  let bytes = 0;
  const modeSources = { entryPoint: 0, default: 0 };
  const modeCounts = { mf0: 0, mf1: 0, xf0: 0, xf1: 0 };
  for (const entry of index.entries) {
    if (!entry || typeof entry !== 'object') continue;
    if (entry.evidenceStatus === 'confirmed') confirmed += 1;
    else if (entry.evidenceStatus === 'observed') observed += 1;
    if (entry.stub === true) stubs += 1;
    if (entry.sparse === true) sparse += 1;
    if (Number.isInteger(entry.instructions)) instructions += entry.instructions;
    if (Number.isInteger(entry.bytes)) bytes += entry.bytes;
    if (entry.modeSource === 'entry-point') modeSources.entryPoint += 1;
    else if (entry.modeSource === 'default') modeSources.default += 1;
    if (entry.mf === 0 || entry.mf === 1) modeCounts[`mf${entry.mf}`] += 1;
    if (entry.xf === 0 || entry.xf === 1) modeCounts[`xf${entry.xf}`] += 1;
    const bankKey = String(entry.bank);
    if (!byBank[bankKey]) byBank[bankKey] = { entries: 0, instructions: 0, bytes: 0 };
    byBank[bankKey].entries += 1;
    byBank[bankKey].instructions += Number.isInteger(entry.instructions) ? entry.instructions : 0;
    byBank[bankKey].bytes += Number.isInteger(entry.bytes) ? entry.bytes : 0;
  }
  const expected = {
    entries: index.entries.length,
    confirmed,
    observed,
    stubs,
    sparse,
    instructions,
    bytes,
    modeSources,
    modeCounts,
    byBank
  };
  for (const key of ['entries', 'confirmed', 'observed', 'stubs', 'sparse', 'instructions', 'bytes']) {
    if (summary[key] !== expected[key]) errors.push(`Code ASM summary ${key} ${summary[key]} does not match ${expected[key]}.`);
  }
  for (const side of ['entryPoint', 'default']) {
    if (summary.modeSources?.[side] !== modeSources[side]) {
      errors.push(`Code ASM summary modeSources.${side} ${summary.modeSources?.[side]} does not match ${modeSources[side]}.`);
    }
  }
  for (const key of ['mf0', 'mf1', 'xf0', 'xf1']) {
    if (summary.modeCounts?.[key] !== modeCounts[key]) {
      errors.push(`Code ASM summary modeCounts.${key} ${summary.modeCounts?.[key]} does not match ${modeCounts[key]}.`);
    }
  }
  const bankKeys = Object.keys(byBank).sort((a, b) => Number(a) - Number(b));
  if (JSON.stringify(Object.keys(summary.byBank ?? {}).sort((a, b) => Number(a) - Number(b))) !== JSON.stringify(bankKeys)) {
    errors.push('Code ASM summary byBank keys do not match the entries.');
  } else {
    for (const bankKey of bankKeys) {
      const expectedBank = byBank[bankKey];
      const actualBank = summary.byBank[bankKey] ?? {};
      for (const field of ['entries', 'instructions', 'bytes']) {
        if (actualBank[field] !== expectedBank[field]) {
          errors.push(`Code ASM summary byBank ${bankKey}.${field} ${actualBank[field]} does not match ${expectedBank[field]}.`);
        }
      }
    }
  }

  // Cross-check the source index when supplied.
  if (context.codeIndex) {
    if (spec && context.codeIndex.target && context.codeIndex.target !== target) {
      errors.push(`Code index targets ${context.codeIndex.target}, expected ${target}.`);
    }
    const sourceEntries = context.codeIndex.entries ?? [];
    const sourceById = new Map(sourceEntries.map((entry) => [entry.id, entry]));
    if (entriesCount(index) !== sourceEntries.length) {
      errors.push(`Code ASM index has ${index.entries.length} entries, code index has ${sourceEntries.length}.`);
    }
    for (const entry of index.entries) {
      if (!entry || typeof entry !== 'object') continue;
      const source = sourceById.get(entry.id);
      if (!source) {
        errors.push(`Code ASM entry ${entry.id} is not in the code index.`);
        continue;
      }
      for (const field of ['bank', 'address', 'cpuAddress', 'name', 'kind', 'stub', 'evidenceStatus', 'sparse', 'instructions']) {
        const sourceValue = field === 'bank' ? Number(source.bank) : source[field];
        const actualValue = entry[field];
        if (JSON.stringify(actualValue) !== JSON.stringify(sourceValue)) {
          errors.push(`Code ASM entry ${entry.id} ${field} does not match the code index.`);
        }
      }
      if (JSON.stringify(entry.body) !== JSON.stringify(source.body)) {
        errors.push(`Code ASM entry ${entry.id} body does not match the code index.`);
      }
    }
    for (const source of sourceEntries) {
      if (!ids.has(source.id)) errors.push(`Code index entry ${source.id} is missing from the code ASM index.`);
    }
  }

  // Cross-check entry-point modes when supplied.
  if (context.entryPoints) {
    if (spec && context.entryPoints.target && context.entryPoints.target !== target) {
      errors.push(`Entry-point table targets ${context.entryPoints.target}, expected ${target}.`);
    }
    const epEntries = context.entryPoints.entries ?? [];
    const epByKey = new Map();
    for (const ep of epEntries) {
      const addr = parseHex(ep.address);
      if (addr === null) continue;
      epByKey.set(`${Number(ep.bank)}:${addr}`, ep);
    }
    const seenKeys = new Set();
    for (const entry of index.entries) {
      if (!entry || typeof entry !== 'object') continue;
      const addr = parseHex(entry.address);
      if (addr === null) continue;
      const key = `${Number(entry.bank)}:${addr}`;
      const ep = epByKey.get(key);
      if (ep) {
        seenKeys.add(key);
        if (entry.modeSource !== 'entry-point') errors.push(`Code ASM entry ${entry.id} should use its entry-point mode.`);
        if (entry.mf !== Number(ep.mf) || entry.xf !== Number(ep.xf)) {
          errors.push(`Code ASM entry ${entry.id} mode does not match the entry-point table.`);
        }
      } else {
        if (entry.modeSource !== 'default') errors.push(`Code ASM entry ${entry.id} has no entry-point record but is not default.`);
        if (entry.mf !== 0 || entry.xf !== 0) errors.push(`Code ASM entry ${entry.id} has no entry-point record but is not M=0 X=0.`);
      }
    }
    for (const [key, ep] of epByKey) {
      if (!seenKeys.has(key)) errors.push(`Entry-point ${ep.address} in bank ${ep.bank} is missing from the code ASM index.`);
    }
  }

  return { errors, warnings };
}

function entriesCount(index) {
  return Array.isArray(index.entries) ? index.entries.length : 0;
}

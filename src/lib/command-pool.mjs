import { join } from 'node:path';
import { CONTROL, OPCODES, OPCODE_BY_OP, SUBS, SUB_BY_SUB } from './command-pool-spec.mjs';
import { PATHS, readJson } from './io.mjs';
import { getCodec } from './text.mjs';

// The command pool is the 1024-entry boundary table at $1C:A620. The split word
// at $1C:A61E is $036A: entries 0-873 live in the $1A/$1B pair and 874-1023 in
// $1C. Entry i starts at word(i) and ends at word(i+1); the last limit is
// $8000. Bit 15 of a raw start selects the odd bank of its pair (RUNBOOK 5.24.9).
export const POOL = {
  splitWordOffset: 0x0E261E,
  splitWordCpu: '0x1C:A61E',
  boundaryTableOffset: 0x0E2620,
  boundaryTableCpu: '0x1C:A620',
  boundaryWords: 1025,
  entries: 1024,
  finalLimit: 0x8000,
  banks: [0x1A, 0x1B, 0x1C]
};

const hex2 = (value) => `0x${Number(value).toString(16).toUpperCase().padStart(2, '0')}`;
const hex4 = (value) => `0x${Number(value).toString(16).toUpperCase().padStart(4, '0')}`;

// Every unique handler address named by the 5.24.3 main table and the 5.24.5
// $40 sub-table. The tracked data/jp/code/pool-handlers.json index carries one
// traced body per address; the ASM dump appends them after the pool entries.
const HANDLER_LABELS = (() => {
  const map = new Map();
  const add = (address, label) => {
    const value = Number.parseInt(address.slice(1), 16);
    if (!map.has(value)) map.set(value, []);
    map.get(value).push(label);
  };
  for (const entry of OPCODES) add(entry.handler, `op_${entry.op.toString(16).toUpperCase().padStart(2, '0')}`);
  for (const entry of SUBS) add(entry.handler, `sub_${entry.sub.toString(16).toUpperCase().padStart(2, '0')}`);
  return map;
})();

export const POOL_HANDLERS = {
  count: HANDLER_LABELS.size,
  rowPattern: /^([0-9A-F]{4}):([1-4]):([\x20-\x7E]+)$/,
  addressPattern: /^0x[0-9A-F]{4}$/,
  branchPattern: /^(BPL|BMI|BVC|BVS|BCC|BCS|BNE|BEQ|BRA|BRL)\b/
};
const hex6 = (value) => `0x${Number(value).toString(16).toUpperCase().padStart(6, '0')}`;
const bankHex = (value) => `0x${Number(value).toString(16).toUpperCase().padStart(2, '0')}`;

export function readByte(data, bank, addr) {
  const offset = (bank & 0x7F) * 0x8000 + (addr - 0x8000);
  return offset >= 0 && offset < data.length ? data[offset] : null;
}

export function readWord(data, bank, addr) {
  const lo = readByte(data, bank, addr);
  const hi = readByte(data, bank, addr + 1);
  return lo === null || hi === null ? null : lo | (hi << 8);
}

function readNext(data, bank, addr, delta) {
  let b = bank;
  let a = addr;
  for (let k = 0; k < delta; k += 1) {
    a += 1;
    if (a > 0xFFFF) {
      a = 0x8000;
      b += 1;
    }
  }
  return { bank: b, addr: a, value: readByte(data, b, a) };
}

function readSpanBytes(data, bank, addr, length) {
  const bytes = [];
  let b = bank;
  let a = addr;
  for (let k = 0; k < length; k += 1) {
    const value = readByte(data, b, a);
    bytes.push(value === null ? null : value);
    a += 1;
    if (a > 0xFFFF) {
      a = 0x8000;
      b += 1;
    }
  }
  return bytes;
}

export function readPoolTable(data) {
  const split = readWord(data, 0x1C, 0xA61E);
  if (split === null) throw new Error('Command-pool split word is outside the ROM.');
  const words = [];
  for (let i = 0; i < POOL.boundaryWords; i += 1) {
    const word = readWord(data, 0x1C, 0xA620 + 2 * i);
    if (word === null) throw new Error(`Command-pool boundary word ${i} is outside the ROM.`);
    words.push(word);
  }
  const entries = [];
  for (let i = 0; i < POOL.entries; i += 1) {
    const rawStart = words[i];
    const rawLimit = words[i + 1];
    const bank = 0x1A + (i >= split ? 2 : 0) + ((rawStart & 0x8000) ? 1 : 0);
    const limitBank = i + 1 < POOL.entries
      ? 0x1A + (i + 1 >= split ? 2 : 0) + ((rawLimit & 0x8000) ? 1 : 0)
      : bank;
    const start = rawStart | 0x8000;
    const limit = rawLimit | 0x8000;
    const wrap = limitBank === bank + 1;
    const empty = !wrap && limitBank === bank && start >= limit;
    entries.push({ index: i, bank, start, limitBank, limit, wrap, empty });
  }
  return { split, words, entries };
}

function walkBlock(data, bank, start, limitBank, limitAddr) {
  const commands = [];
  let b = bank;
  let a = start;
  const advance = (count) => {
    for (let k = 0; k < count; k += 1) {
      a += 1;
      if (a > 0xFFFF) {
        a = 0x8000;
        b += 1;
      }
    }
  };
  for (let guard = 0; guard < 8192; guard += 1) {
    if (b === limitBank && a === limitAddr) return { commands, end: { bank: b, addr: a }, why: 'limit' };
    if (b > limitBank || (b === limitBank && a > limitAddr)) return { commands, end: { bank: b, addr: a }, why: 'overran' };
    const op = readByte(data, b, a);
    if (op === null) return { commands, end: { bank: b, addr: a }, why: 'past ROM' };
    if (op >= CONTROL.glyphMin) {
      // Bytes $4C and above are drawn as single-tile glyphs ($A0BC -> $A443).
      commands.push({ bank: b, addr: a, op, sub: null, width: 1 });
      advance(1);
      continue;
    }
    if (op <= CONTROL.switchMax) {
      commands.push({ bank: b, addr: a, op, sub: null, width: 2 });
      advance(2);
      return { commands, end: { bank: b, addr: a }, why: 'switch' };
    }
    if (op === CONTROL.restart) {
      commands.push({ bank: b, addr: a, op, sub: null, width: 1 });
      advance(1);
      return { commands, end: { bank: b, addr: a }, why: 'restart' };
    }
    if (op === CONTROL.kanji) {
      // $A0B6 routes $3F to $A443 before the table; it sets $167F so the next
      // byte is drawn as a 2x2-tile kanji glyph ($A50F). One command, two bytes.
      commands.push({ bank: b, addr: a, op, sub: null, width: 2 });
      advance(2);
      continue;
    }
    if (op === CONTROL.subDispatch) {
      const next = readNext(data, b, a, 1);
      if (next.value === null || !SUB_BY_SUB.has(next.value)) {
        return { commands, end: { bank: b, addr: a }, why: `no sub $${hex2(next.value ?? 0).slice(2)}` };
      }
      const width = 2 + SUB_BY_SUB.get(next.value).operands;
      commands.push({ bank: b, addr: a, op, sub: next.value, width });
      advance(width);
      continue;
    }
    const spec = OPCODE_BY_OP.get(op);
    if (!spec) return { commands, end: { bank: b, addr: a }, why: `no op $${hex2(op).slice(2)}` };
    let width = 1 + spec.operands;
    // $C5A0 ($2F) passes its operand to $A443; an operand of $3F sets $167F so
    // the following stream byte is the kanji glyph index ($2F $3F XX, 3 bytes).
    if (op === 0x2f && readNext(data, b, a, 1).value === CONTROL.kanji) width = 3;
    commands.push({ bank: b, addr: a, op, sub: null, width });
    advance(width);
  }
  return { commands, end: { bank: b, addr: a }, why: 'guard' };
}

// Token class from the opcode alone: 0x3F is the kanji prefix and 0x4C+ are
// single-tile glyphs, so every decoded block token keeps its meaning.
export function commandKind(command) {
  if (command.op <= CONTROL.switchMax) return 'switch';
  if (command.op === CONTROL.restart) return 'restart';
  if (command.op === CONTROL.kanji) return 'kanji';
  if (command.op === CONTROL.subDispatch) return 'sub';
  if (command.op >= CONTROL.glyphMin) return 'glyph';
  return 'op';
}

let canonicalGlyphsCache = null;

function canonicalGlyphs() {
  if (!canonicalGlyphsCache) {
    canonicalGlyphsCache = readJson(join(PATHS.dbJp, 'charset', 'rs1-kana-kanji.json'));
  }
  return canonicalGlyphsCache;
}

function glyphToken(command, data, codec, glyphs) {
  if (command.op === CONTROL.kanji) {
    const trail = readNext(data, command.bank, command.addr, 1).value;
    if (trail === null) return { kind: 'kanji', text: '{K??}', resolved: false };
    return codec.readToken([command.op, trail], 0, glyphs).token;
  }
  return codec.readToken([command.op], 0, glyphs).token;
}

function collectTextRuns(data, entryIndex, wrap, blocks, codec, glyphs) {
  const runs = [];
  blocks.forEach((block, blockIndex) => {
    let run = null;
    const flush = () => {
      if (!run) return;
      runs.push(run);
      run = null;
    };
    for (const command of block.commands) {
      const kind = commandKind(command);
      if (kind !== 'glyph' && kind !== 'kanji') {
        flush();
        continue;
      }
      if (!run) {
        run = {
          entry: entryIndex,
          block: blockIndex,
          bank: bankHex(command.bank),
          addr: hex4(command.addr),
          wrap,
          tokens: 0,
          glyphs: 0,
          kanji: 0,
          bytes: 0,
          unresolved: 0,
          text: ''
        };
      }
      const token = glyphToken(command, data, codec, glyphs);
      run.tokens += 1;
      run.bytes += command.width;
      if (kind === 'kanji') run.kanji += 1;
      else run.glyphs += 1;
      if (!token.resolved) run.unresolved += 1;
      run.text += token.text;
    }
    flush();
  });
  return runs;
}

function decodeEntry(data, entry) {
  if (entry.empty) return { blocks: [], dead: false, deadReason: null };
  const blocks = [];
  let b = entry.bank;
  let a = entry.start;
  let dead = false;
  let deadReason = null;
  while (b < entry.limitBank || (b === entry.limitBank && a < entry.limit)) {
    const result = walkBlock(data, b, a, entry.limitBank, entry.limit);
    blocks.push({
      start: { bank: b, addr: a },
      end: result.end,
      why: result.why,
      commands: result.commands
    });
    if (result.why === 'overran' || result.why.startsWith('no ') || result.why === 'past ROM' || result.why === 'guard') {
      dead = true;
      deadReason = result.why;
      break;
    }
    if (result.end.bank === b && result.end.addr <= a) break;
    b = result.end.bank;
    a = result.end.addr;
  }
  return { blocks, dead, deadReason };
}

function entryBytes(entry) {
  if (entry.empty) return 0;
  if (entry.limitBank === entry.bank) return Math.max(0, entry.limit - entry.start);
  return (0x10000 - entry.start) + (entry.limit - 0x8000);
}

function commandTarget(command, data) {
  if (command.op <= CONTROL.switchMax) {
    const operand = readNext(data, command.bank, command.addr, 1).value;
    return operand === null ? null : (command.op << 8) | operand;
  }
  if (command.op === 0x1B) {
    const hi = readNext(data, command.bank, command.addr, 1).value;
    const lo = readNext(data, command.bank, command.addr, 2).value;
    return hi === null || lo === null ? null : (hi << 8) | lo;
  }
  return null;
}

function newStats() {
  return {
    decoded: 0,
    byBank: {},
    blocks: 0,
    entryCommands: 0,
    allCommands: 0,
    glyphTokens: 0,
    kanjiTokens: 0,
    textRuns: 0,
    textRunsResolved: 0,
    textRunsUnresolved: 0,
    textTokens: 0,
    textBytes: 0,
    switches: 0,
    highSwitches: 0,
    highEntrySwitches: 0,
    pushes: 0,
    pushHighInRange: 0,
    pushOutOfRange: 0,
    op1e: 0,
    op1eEntry: 0,
    sub40Entry: 0,
    sub40All: 0,
    sub40EntrySet: new Set(),
    sub40AllSet: new Set(),
    rosterEntry: 0,
    rosterEntryEntries: new Set(),
    rosterAll: 0,
    rosterAllEntries: new Set(),
    rosterSubs: { 0x45: 0, 0x46: 0, 0x47: 0, 0x48: 0 },
    deadSpans: 0,
    entryEnd: {}
  };
}

function addCommand(stats, data, entry, command, entryBlock) {
  stats.allCommands += 1;
  if (entryBlock) stats.entryCommands += 1;
  if (command.op === 0x1E) {
    stats.op1e += 1;
    if (entryBlock) stats.op1eEntry += 1;
  }
  if (command.op === 0x40) {
    stats.sub40All += 1;
    stats.sub40AllSet.add(command.sub);
    if (entryBlock) {
      stats.sub40Entry += 1;
      stats.sub40EntrySet.add(command.sub);
    }
    if (command.sub >= 0x45 && command.sub <= 0x48) {
      stats.rosterAll += 1;
      stats.rosterAllEntries.add(entry.index);
      stats.rosterSubs[command.sub] += 1;
      if (entryBlock) {
        stats.rosterEntry += 1;
        stats.rosterEntryEntries.add(entry.index);
      }
    }
  }
  if (command.op <= CONTROL.switchMax) {
    stats.switches += 1;
    const target = commandTarget(command, data);
    if (target !== null && target >= 0x036A) {
      stats.highSwitches += 1;
      if (entryBlock) stats.highEntrySwitches += 1;
    }
  }
  if (command.op === 0x1B) {
    stats.pushes += 1;
    const target = commandTarget(command, data);
    if (target !== null) {
      if (target >= 0x036A && target < 1024) stats.pushHighInRange += 1;
      if (target >= 1024) stats.pushOutOfRange += 1;
    }
  }
}

function addEntry(stats, data, entry, decoded, runs = []) {
  stats.decoded += 1;
  const bankKey = bankHex(entry.bank);
  stats.byBank[bankKey] = (stats.byBank[bankKey] ?? 0) + 1;
  if (decoded.dead) stats.deadSpans += 1;
  for (const run of runs) {
    stats.textRuns += 1;
    stats.textTokens += run.tokens;
    stats.textBytes += run.bytes;
    stats.glyphTokens += run.glyphs;
    stats.kanjiTokens += run.kanji;
    if (run.unresolved === 0) stats.textRunsResolved += 1;
    else stats.textRunsUnresolved += 1;
  }
  decoded.blocks.forEach((block, blockIndex) => {
    stats.blocks += 1;
    const entryBlock = blockIndex === 0;
    if (entryBlock) {
      const exact = block.end.bank === entry.limitBank && block.end.addr === entry.limit;
      const key = `${block.why}${exact ? '-exact' : ''}`;
      stats.entryEnd[key] = (stats.entryEnd[key] ?? 0) + 1;
    }
    for (const command of block.commands) addCommand(stats, data, entry, command, entryBlock);
  });
}

function summarize(stats) {
  return {
    decoded: stats.decoded,
    byBank: stats.byBank,
    blocks: stats.blocks,
    entryCommands: stats.entryCommands,
    allCommands: stats.allCommands,
    glyphTokens: stats.glyphTokens,
    kanjiTokens: stats.kanjiTokens,
    textRuns: stats.textRuns,
    textRunsResolved: stats.textRunsResolved,
    textRunsUnresolved: stats.textRunsUnresolved,
    textTokens: stats.textTokens,
    textBytes: stats.textBytes,
    switches: stats.switches,
    highSwitches: stats.highSwitches,
    highEntrySwitches: stats.highEntrySwitches,
    pushes: stats.pushes,
    pushHighInRange: stats.pushHighInRange,
    pushOutOfRange: stats.pushOutOfRange,
    op1e: stats.op1e,
    op1eEntry: stats.op1eEntry,
    sub40Entry: stats.sub40Entry,
    sub40All: stats.sub40All,
    sub40EntryDistinct: stats.sub40EntrySet.size,
    sub40AllDistinct: stats.sub40AllSet.size,
    rosterEdits: {
      entry: stats.rosterEntry,
      entryEntries: stats.rosterEntryEntries.size,
      all: stats.rosterAll,
      allEntries: stats.rosterAllEntries.size,
      sub45: stats.rosterSubs[0x45],
      sub46: stats.rosterSubs[0x46],
      sub47: stats.rosterSubs[0x47],
      sub48: stats.rosterSubs[0x48]
    },
    deadSpans: stats.deadSpans,
    entryEnd: stats.entryEnd
  };
}

export function decodeCommandPool(data, meta = {}) {
  const table = readPoolTable(data);
  const codec = getCodec('rs1-kana-kanji');
  const glyphs = meta.glyphs ?? canonicalGlyphs();
  const entries = [];
  const switches = [];
  const pushes = [];
  const rosterEdits = [];
  const textRuns = [];
  const unresolved = [];
  const wrapSpans = [];
  const primary = newStats();
  const withWrap = newStats();

  for (const raw of table.entries) {
    const decoded = decodeEntry(data, raw);
    const status = raw.empty ? 'empty' : (raw.wrap ? 'wrap' : 'decoded');
    const entry = {
      index: raw.index,
      status,
      bank: bankHex(raw.bank),
      start: hex4(raw.start),
      limitBank: bankHex(raw.limitBank),
      limit: hex4(raw.limit),
      bytes: entryBytes(raw),
      blocks: decoded.blocks.map((block) => ({
        start: { bank: bankHex(block.start.bank), addr: hex4(block.start.addr) },
        end: { bank: bankHex(block.end.bank), addr: hex4(block.end.addr) },
        why: block.why,
        commands: block.commands.map((command) => [
          bankHex(command.bank),
          hex4(command.addr),
          hex2(command.op),
          command.sub === null ? '-' : hex2(command.sub),
          command.width
        ].join(':')).join(' ')
      })),
      dead: decoded.dead
    };
    if (decoded.dead) entry.deadReason = decoded.deadReason;
    entries.push(entry);

    if (status === 'empty') continue;
    const runs = collectTextRuns(data, raw.index, status === 'wrap', decoded.blocks, codec, glyphs);
    for (const run of runs) textRuns.push(run);
    if (status === 'decoded') addEntry(primary, data, raw, decoded, runs);
    addEntry(withWrap, data, raw, decoded, runs);

    if (status === 'wrap') {
      wrapSpans.push({
        index: raw.index,
        bank: bankHex(raw.bank),
        start: hex4(raw.start),
        limitBank: bankHex(raw.limitBank),
        limit: hex4(raw.limit),
        bytes: entryBytes(raw),
        blocks: decoded.blocks.length,
        commands: decoded.blocks.reduce((sum, block) => sum + block.commands.length, 0),
        dead: decoded.dead,
        note: raw.index === 408
          ? 'Crosses $1A:$FFFB-$1A:$FFFF into $1B:$8000-$1B:$8042; the raw start is above the raw limit.'
          : 'Crosses $1B:$FFEC-$1B:$FFFF into $1C:$8000-$1C:$819F; the $1C tail is text-like data decoded provisionally under the width rules.'
      });
    }

    decoded.blocks.forEach((block, blockIndex) => {
      const entryBlock = blockIndex === 0;
      for (const command of block.commands) {
        if (command.op <= CONTROL.switchMax) {
          switches.push({
            entry: raw.index,
            bank: bankHex(command.bank),
            addr: hex4(command.addr),
            op: hex2(command.op),
            target: commandTarget(command, data),
            entryBlock,
            wrap: status === 'wrap'
          });
        }
        if (command.op === 0x1B) {
          const target = commandTarget(command, data);
          pushes.push({
            entry: raw.index,
            bank: bankHex(command.bank),
            addr: hex4(command.addr),
            target,
            inRange: target !== null && target < 1024,
            entryBlock,
            wrap: status === 'wrap'
          });
        }
        if (command.op === 0x40 && command.sub >= 0x45 && command.sub <= 0x48) {
          const operand = readNext(data, command.bank, command.addr, 2).value;
          rosterEdits.push({
            entry: raw.index,
            bank: bankHex(command.bank),
            addr: hex4(command.addr),
            sub: hex2(command.sub),
            operand: operand === null ? null : hex2(operand),
            entryBlock,
            wrap: status === 'wrap'
          });
        }
      }
    });
    if (decoded.dead) {
      const last = decoded.blocks[decoded.blocks.length - 1];
      unresolved.push({
        entry: raw.index,
        bank: bankHex(last.end.bank),
        addr: hex4(last.end.addr),
        why: decoded.deadReason,
        wrap: status === 'wrap'
      });
    }
  }

  const primarySummary = summarize(primary);
  const withWrapSummary = summarize(withWrap);
  const rawEmpty = table.entries.filter((entry) => entry.start >= entry.limit).length;

  return {
    schemaVersion: 1,
    target: 'jp',
    description: 'Decoded bank-$1A/$1B/$1C command pool (text-aware): 1024 boundary-table entries, their command-aligned blocks, switches, $1B pushes, $40 roster edits, inline glyph/kanji text runs and unresolved walks. Each block commands field is a space-separated list of bank:addr:op:sub:width tokens; sub is - unless op is 0x40. Op 0x3F is the kanji prefix (width 2) and 0x4C and above are single-tile glyphs (width 1).',
    rom: meta.rom ?? null,
    table: {
      splitWord: { cpu: POOL.splitWordCpu, fileOffset: hex6(POOL.splitWordOffset), value: table.split },
      boundaryTable: {
        cpu: POOL.boundaryTableCpu,
        fileOffset: hex6(POOL.boundaryTableOffset),
        words: POOL.boundaryWords,
        entries: POOL.entries,
        finalLimit: hex4(POOL.finalLimit)
      },
      banks: POOL.banks.map(bankHex)
    },
    summary: {
      entries: POOL.entries,
      rawEmpty,
      ...primarySummary,
      overranWalks: primarySummary.entryEnd.overran ?? 0
    },
    withWrap: withWrapSummary,
    wrapSpans,
    entries,
    switches,
    pushes,
    rosterEdits,
    textRuns,
    unresolved
  };
}

function commandBytes(data, command) {
  const bytes = readSpanBytes(data, command.bank, command.addr, command.width);
  return bytes.map((value) => (value === null ? '??' : value.toString(16).toUpperCase().padStart(2, '0'))).join(' ');
}

function effectComment(text, limit = 72) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= limit) return clean;
  return `${clean.slice(0, limit - 3)}...`;
}

function commandMnemonic(command, data) {
  if (command.op <= CONTROL.switchMax) {
    const target = commandTarget(command, data);
    const label = target === null ? '??' : (target < 1024 ? `entry_${String(target).padStart(4, '0')}` : `out_of_range_${hex4(target)}`);
    return { text: `switch ${target === null ? '$????' : hex4(target)}`, comment: `-> ${label}` };
  }
  if (command.op === CONTROL.restart) return { text: 'restart', comment: '$A151 restarts the job at $A0D7' };
  if (command.op === CONTROL.kanji) {
    const trail = readNext(data, command.bank, command.addr, 1).value;
    return {
      text: `kanji ${trail === null ? '$??' : hex2(trail)}`,
      comment: '$A443 $3F kanji prefix; next byte is the kanji glyph index (5.34)'
    };
  }
  if (command.op >= CONTROL.glyphMin) {
    if (command.op === 0xFF) return { text: `glyph ${hex2(command.op)}`, comment: '$A4C1 line-break glyph ($98 -> $96)' };
    return { text: `glyph ${hex2(command.op)}`, comment: '$A443/$A4B9 single-tile glyph' };
  }
  if (command.op === 0x1B) {
    const target = commandTarget(command, data);
    const label = target === null ? '??' : (target < 1024 ? `entry_${String(target).padStart(4, '0')}` : `out_of_range_${hex4(target)}`);
    return { text: `push_job ${target === null ? '$????' : hex4(target)}`, comment: `-> ${label}` };
  }
  if (command.op === 0x1E) {
    const operand = readNext(data, command.bank, command.addr, 1).value;
    return { text: `event_script ${operand === null ? '$??' : hex2(operand)}`, comment: '$AF5A starts a bank-$1D event script' };
  }
  if (command.op === 0x40) {
    const spec = SUB_BY_SUB.get(command.sub);
    const operands = [];
    for (let k = 2; k < command.width; k += 1) {
      const value = readNext(data, command.bank, command.addr, k).value;
      operands.push(value === null ? '$??' : hex2(value));
    }
    return {
      text: `sub_${hex2(command.sub).slice(2)}${operands.length ? ` ${operands.join(' ')}` : ''}`,
      comment: `${spec.handler} ${effectComment(spec.effect)}`
    };
  }
  const spec = OPCODE_BY_OP.get(command.op);
  const operands = [];
  for (let k = 1; k < command.width; k += 1) {
    const value = readNext(data, command.bank, command.addr, k).value;
    operands.push(value === null ? '$??' : hex2(value));
  }
  if (command.op >= 0x04 && command.op <= 0x0F) {
    return {
      text: `entry_cmd ${hex2(command.op)}${operands.length ? ` ${operands.join(' ')}` : ''}`,
      comment: `${spec.handler} kind ${hex2(command.op)}, packed ${operands[0] ?? '$??'}`
    };
  }
  return {
    text: `op_${hex2(command.op).slice(2)}${operands.length ? ` ${operands.join(' ')}` : ''}`,
    comment: `${spec.handler} ${effectComment(spec.effect)}`
  };
}

function asciiEscaped(text) {
  let out = '';
  for (const char of String(text)) {
    const code = char.codePointAt(0);
    if (char === '\\') out += '\\\\';
    else if (char === '"') out += '\\"';
    else if (code >= 0x20 && code <= 0x7E) out += char;
    else if (code <= 0xFFFF) out += `\\u${code.toString(16).toUpperCase().padStart(4, '0')}`;
    else out += `\\U${code.toString(16).toUpperCase().padStart(8, '0')}`;
  }
  return out;
}

function renderBlock(data, entry, block, blockIndex, runs = []) {
  const lines = [];
  const startLabel = `${bankHex(block.start.bank)}:${hex4(block.start.addr)}`;
  const endLabel = `${bankHex(block.end.bank)}:${hex4(block.end.addr)}`;
  lines.push(`  ; block ${blockIndex}  ${startLabel}-${endLabel}  ends ${block.why}`);
  for (const command of block.commands) {
    const bytes = commandBytes(data, command);
    const mnemonic = commandMnemonic(command, data);
    const addr = `${bankHex(command.bank)}:${hex4(command.addr)}`;
    lines.push(`  ${addr}  ${bytes.padEnd(17)} ${mnemonic.text.padEnd(22)} ; ${mnemonic.comment}`);
  }
  for (const run of runs) {
    lines.push(`  ; text ${run.bank}:${run.addr} (${run.tokens} tokens, ${run.bytes} bytes): "${asciiEscaped(run.text)}"`);
  }
  if (block.why === 'overran' || block.why.startsWith('no ') || block.why === 'past ROM' || block.why === 'guard') {
    lines.push(`  ; unresolved: ${block.why} at ${endLabel}`);
    if (block.end.bank === entry.limitBank && block.end.addr < entry.limit) {
      const remaining = entry.limit - block.end.addr;
      const bytes = readSpanBytes(data, block.end.bank, block.end.addr, remaining);
      for (let offset = 0; offset < bytes.length; offset += 16) {
        const chunk = bytes.slice(offset, offset + 16);
        const text = chunk.map((value) => (value === null ? '??' : `$${value.toString(16).toUpperCase().padStart(2, '0')}`)).join(', ');
        lines.push(`  ${bankHex(block.end.bank)}:${hex4(block.end.addr + offset)}  .byte ${text}`);
      }
    }
  }
  return lines;
}

function parseCommands(text) {
  if (!text) return [];
  return text.split(' ').filter(Boolean).map((token) => {
    const [bank, addr, op, sub, width] = token.split(':');
    return {
      bank: Number.parseInt(bank, 16),
      addr: Number.parseInt(addr, 16),
      op: Number.parseInt(op, 16),
      sub: sub === '-' ? null : Number.parseInt(sub, 16),
      width: Number.parseInt(width, 10)
    };
  });
}

export function renderEntryAsm(index, data, entryIndex) {
  const entry = index.entries.find((candidate) => candidate.index === entryIndex);
  if (!entry) throw new Error(`Command-pool entry ${entryIndex} does not exist.`);
  const lines = [];
  lines.push(`; Entry ${String(entry.index).padStart(4, '0')}  ${entry.bank}:${entry.start}-${entry.limitBank}:${entry.limit}  (${entry.bytes} bytes)  status ${entry.status}`);
  lines.push(`entry_${String(entry.index).padStart(4, '0')}:`);
  if (entry.status === 'empty') {
    lines.push('  ; empty span (start >= limit)');
    return `${lines.join('\n')}\n`;
  }
  const numericEntry = {
    ...entry,
    limitBank: Number.parseInt(entry.limitBank, 16),
    limit: Number.parseInt(entry.limit, 16)
  };
  const entryRuns = (index.textRuns ?? []).filter((run) => run.entry === entry.index);
  entry.blocks.forEach((block, blockIndex) => {
    const rawBlock = {
      start: { bank: Number.parseInt(block.start.bank, 16), addr: Number.parseInt(block.start.addr, 16) },
      end: { bank: Number.parseInt(block.end.bank, 16), addr: Number.parseInt(block.end.addr, 16) },
      why: block.why,
      commands: parseCommands(block.commands)
    };
    const blockRuns = entryRuns.filter((run) => run.block === blockIndex);
    lines.push(...renderBlock(data, numericEntry, rawBlock, blockIndex, blockRuns));
  });
  return `${lines.join('\n')}\n`;
}

export function renderHandlersAsm(handlersIndex, data) {
  const summary = handlersIndex.summary;
  const lines = [];
  lines.push('; ===========================================================================');
  lines.push(`; Bank $00 command handlers: ${summary.handlers} unique addresses from RUNBOOK 5.24.3 and 5.24.5`);
  lines.push(`; ${summary.instructions} instructions, ${summary.bytes} bytes (${summary.spanBytes} span bytes, ${summary.gapBytes} undecoded), ${summary.withExits} handlers with ${summary.exits} branch exits`);
  lines.push(`; Entry mode MF=1 XF=0; ${summary.indexedBodies} handlers inside indexed routines (codeIndexId), ${summary.ghidraBodies} traced bodies`);
  lines.push('; Source: data/jp/code/pool-handlers.json; Ghidra traces normalized to repo syntax');
  lines.push('; ===========================================================================');
  lines.push('');
  for (const handler of handlersIndex.handlers) {
    lines.push('; ---------------------------------------------------------------------------');
    lines.push(`; Handler ${handler.address}  MF=${handler.mf} XF=${handler.xf}  extent ${handler.extent}  (${handler.instructions} instructions, ${handler.bytes} bytes)`);
    lines.push(`; Labels: ${handler.labels.join(' ')}`);
    if (handler.exits.length) lines.push(`; Branch exits: ${handler.exits.join(' ')}`);
    if (handler.codeIndexId) lines.push(`; In code index: ${handler.codeIndexId} (${handler.codeIndexBody[0]}-${handler.codeIndexBody[1]})`);
    if (handler.gaps?.length) lines.push(`; Undecoded gaps: ${handler.gaps.map((gap) => `${gap.start}-${gap.end}`).join(', ')}`);
    lines.push(`handler_${handler.address.slice(2)}:`);
    for (const token of handler.rows) {
      const [addrHex, lenText, ...rest] = token.split(':');
      const rowAddress = Number.parseInt(addrHex, 16);
      const length = Number.parseInt(lenText, 10);
      const bytes = readSpanBytes(data, 0, rowAddress, length)
        .map((value) => (value === null ? '??' : value.toString(16).toUpperCase().padStart(2, '0')))
        .join(' ');
      lines.push(`  0x${addrHex}  ${bytes.padEnd(12)} ${rest.join(':')}`);
    }
    lines.push('');
  }
  return lines;
}

export function renderPoolAsm(index, data, handlersIndex = null) {
  const lines = [];
  lines.push('; Romancing SaGa (JP) command pool');
  lines.push(`; Table ${index.table.boundaryTable.cpu}, split ${hex4(index.table.splitWord.value)}, ${index.summary.entries} entries`);
  lines.push(`; Primary census: ${index.summary.decoded} decoded, ${index.summary.rawEmpty} raw-empty (${index.wrapSpans.length} of them wrap spans), ${index.summary.blocks} blocks, ${index.summary.entryCommands} entry commands, ${index.summary.allCommands} all-block commands`);
  lines.push(`; With wrap spans: ${index.withWrap.decoded} decoded, ${index.withWrap.blocks} blocks, ${index.withWrap.entryCommands} entry commands, ${index.withWrap.allCommands} all-block commands`);
  lines.push(`; Text: ${index.summary.glyphTokens} single-tile glyph tokens, ${index.summary.kanjiTokens} kanji-prefix tokens, ${index.summary.textRuns} text runs (${index.summary.textRunsResolved} resolved, ${index.summary.textRunsUnresolved} unresolved); with wrap spans ${index.withWrap.glyphTokens + index.withWrap.kanjiTokens} tokens in ${index.withWrap.textRuns} runs`);
  lines.push(`; Roster edits ($40 $45-$48): ${index.summary.rosterEdits.all} across ${index.summary.rosterEdits.allEntries} entries (entry blocks: ${index.summary.rosterEdits.entry} across ${index.summary.rosterEdits.entryEntries})`);
  if (handlersIndex) {
    const h = handlersIndex.summary;
    lines.push(`; Command handlers: ${h.handlers} (${h.indexedBodies} inside indexed routines), ${h.instructions} instructions, ${h.bytes} bytes, ${h.withExits} handlers with ${h.exits} branch exits`);
  }
  lines.push('; Generated by: node src/cli.mjs pool --asm');
  lines.push('');
  for (const entry of index.entries) {
    lines.push('; ---------------------------------------------------------------------------');
    lines.push(...renderEntryAsm(index, data, entry.index).trimEnd().split('\n'));
    lines.push('');
  }
  if (handlersIndex) lines.push(...renderHandlersAsm(handlersIndex, data));
  const text = `${lines.join('\n')}\n`;
  if (/[^\x00-\x7F]/.test(text)) throw new Error('Command-pool ASM output contains non-ASCII characters.');
  return text;
}

export function validatePoolIndex(index) {
  const errors = [];
  const warnings = [];
  if (!index || typeof index !== 'object' || Array.isArray(index)) {
    return { errors: ['Command-pool index must be an object.'], warnings };
  }
  if (index.schemaVersion !== 1) errors.push('Command-pool index schemaVersion must be 1.');
  if (index.target !== 'jp') errors.push('Command-pool index target must be jp.');
  if (!index.table || index.table.splitWord?.value !== 0x036A) errors.push('Command-pool split word must be 0x036A.');
  if (index.table?.boundaryTable?.entries !== 1024) errors.push('Command-pool boundary table must have 1024 entries.');
  if (!Array.isArray(index.entries) || index.entries.length !== 1024) {
    errors.push(`Command-pool index must have 1024 entries, found ${index.entries?.length ?? 0}.`);
    return { errors, warnings };
  }
  const ids = new Set();
  for (const entry of index.entries) {
    if (!Number.isInteger(entry.index) || entry.index < 0 || entry.index >= 1024) errors.push(`Command-pool entry has invalid index ${entry.index}.`);
    if (ids.has(entry.index)) errors.push(`Duplicate command-pool entry ${entry.index}.`);
    ids.add(entry.index);
    if (!['decoded', 'wrap', 'empty'].includes(entry.status)) errors.push(`Command-pool entry ${entry.index} has invalid status ${entry.status}.`);
    if (!Array.isArray(entry.blocks)) errors.push(`Command-pool entry ${entry.index} has no blocks array.`);
    if (entry.status === 'empty' && entry.blocks?.length) errors.push(`Command-pool entry ${entry.index} is empty but has blocks.`);
    if (entry.status !== 'empty' && !entry.blocks?.length) errors.push(`Command-pool entry ${entry.index} is ${entry.status} but has no blocks.`);
  }
  const summary = index.summary ?? {};
  const decoded = index.entries.filter((entry) => entry.status === 'decoded');
  const wrap = index.entries.filter((entry) => entry.status === 'wrap');
  const empty = index.entries.filter((entry) => entry.status === 'empty');
  if (summary.decoded !== decoded.length) errors.push(`Command-pool summary decoded ${summary.decoded} does not match ${decoded.length}.`);
  if (summary.rawEmpty !== empty.length + wrap.length) errors.push(`Command-pool summary rawEmpty ${summary.rawEmpty} does not match ${empty.length + wrap.length}.`);
  if (index.wrapSpans?.length !== wrap.length) errors.push(`Command-pool wrapSpans ${index.wrapSpans?.length ?? 0} does not match ${wrap.length}.`);
  const blocks = decoded.reduce((sum, entry) => sum + entry.blocks.length, 0);
  if (summary.blocks !== blocks) errors.push(`Command-pool summary blocks ${summary.blocks} does not match ${blocks}.`);
  const countCommands = (block) => (block.commands ? block.commands.split(' ').filter(Boolean).length : 0);
  const allCommands = decoded.reduce((sum, entry) => sum + entry.blocks.reduce((inner, block) => inner + countCommands(block), 0), 0);
  if (summary.allCommands !== allCommands) errors.push(`Command-pool summary allCommands ${summary.allCommands} does not match ${allCommands}.`);
  const entryCommands = decoded.reduce((sum, entry) => sum + (entry.blocks[0] ? countCommands(entry.blocks[0]) : 0), 0);
  if (summary.entryCommands !== entryCommands) errors.push(`Command-pool summary entryCommands ${summary.entryCommands} does not match ${entryCommands}.`);
  if (summary.deadSpans !== decoded.filter((entry) => entry.dead).length) errors.push('Command-pool summary deadSpans does not match the entries.');
  if (summary.overranWalks !== (summary.entryEnd?.overran ?? 0)) errors.push('Command-pool summary overranWalks does not match entryEnd.overran.');
  if (index.switches?.length !== index.withWrap?.switches) errors.push(`Command-pool switches ${index.switches?.length ?? 0} does not match withWrap.switches ${index.withWrap?.switches}.`);
  if (index.pushes?.length !== index.withWrap?.pushes) errors.push(`Command-pool pushes ${index.pushes?.length ?? 0} does not match withWrap.pushes ${index.withWrap?.pushes}.`);
  if (index.rosterEdits?.length !== index.withWrap?.rosterEdits?.all) errors.push(`Command-pool rosterEdits ${index.rosterEdits?.length ?? 0} does not match withWrap.rosterEdits.all ${index.withWrap?.rosterEdits?.all}.`);
  if (index.unresolved?.length !== decoded.filter((entry) => entry.dead).length + wrap.filter((entry) => entry.dead).length) errors.push('Command-pool unresolved count does not match the dead entries.');
  if (!Array.isArray(index.textRuns)) {
    errors.push('Command-pool index must have a textRuns array.');
  } else if (index.textRuns.some((run) => !run || typeof run !== 'object' || typeof run.text !== 'string'
    || !Number.isInteger(run.entry) || !Number.isInteger(run.block) || !Number.isInteger(run.tokens)
    || !Number.isInteger(run.bytes) || !Number.isInteger(run.glyphs) || !Number.isInteger(run.kanji)
    || !Number.isInteger(run.unresolved))) {
    errors.push('Command-pool textRuns entries are malformed.');
  } else {
    const primaryRuns = index.textRuns.filter((run) => !run.wrap);
    if (index.textRuns.length !== index.withWrap?.textRuns) errors.push(`Command-pool textRuns ${index.textRuns.length} does not match withWrap.textRuns ${index.withWrap?.textRuns}.`);
    if (primaryRuns.length !== summary.textRuns) errors.push(`Command-pool summary textRuns ${summary.textRuns} does not match ${primaryRuns.length} non-wrap runs.`);
    const checkRuns = (label, stats, list) => {
      const sums = list.reduce((acc, run) => ({
        tokens: acc.tokens + run.tokens,
        bytes: acc.bytes + run.bytes,
        glyphs: acc.glyphs + run.glyphs,
        kanji: acc.kanji + run.kanji,
        resolved: acc.resolved + (run.unresolved === 0 ? 1 : 0),
        unresolved: acc.unresolved + (run.unresolved === 0 ? 0 : 1)
      }), { tokens: 0, bytes: 0, glyphs: 0, kanji: 0, resolved: 0, unresolved: 0 });
      if (stats.textTokens !== sums.tokens) errors.push(`Command-pool ${label} textTokens ${stats.textTokens} does not match the runs (${sums.tokens}).`);
      if (stats.textBytes !== sums.bytes) errors.push(`Command-pool ${label} textBytes ${stats.textBytes} does not match the runs (${sums.bytes}).`);
      if (stats.glyphTokens !== sums.glyphs) errors.push(`Command-pool ${label} glyphTokens ${stats.glyphTokens} does not match the runs (${sums.glyphs}).`);
      if (stats.kanjiTokens !== sums.kanji) errors.push(`Command-pool ${label} kanjiTokens ${stats.kanjiTokens} does not match the runs (${sums.kanji}).`);
      if (stats.textRunsResolved !== sums.resolved) errors.push(`Command-pool ${label} textRunsResolved ${stats.textRunsResolved} does not match the runs (${sums.resolved}).`);
      if (stats.textRunsUnresolved !== sums.unresolved) errors.push(`Command-pool ${label} textRunsUnresolved ${stats.textRunsUnresolved} does not match the runs (${sums.unresolved}).`);
    };
    checkRuns('summary', summary, primaryRuns);
    checkRuns('withWrap', index.withWrap ?? {}, index.textRuns);
  }
  return { errors, warnings };
}

export function validatePoolHandlersIndex(index) {
  const errors = [];
  const warnings = [];
  if (!index || typeof index !== 'object' || Array.isArray(index)) {
    return { errors: ['Command-handler index must be an object.'], warnings };
  }
  if (index.schemaVersion !== 1) errors.push('Command-handler index schemaVersion must be 1.');
  if (index.target !== 'jp') errors.push('Command-handler index target must be jp.');
  if (!Array.isArray(index.handlers)) {
    errors.push('Command-handler index must have a handlers array.');
    return { errors, warnings };
  }
  if (index.handlers.length !== POOL_HANDLERS.count) {
    errors.push(`Command-handler index must have ${POOL_HANDLERS.count} handlers, found ${index.handlers.length}.`);
  }

  const seen = new Set();
  const ranges = [];
  const totals = { handlers: 0, ghidraBodies: 0, indexedBodies: 0, instructions: 0, bytes: 0, spanBytes: 0, gapBytes: 0, exits: 0, withExits: 0 };
  let previousAddress = -1;

  for (const handler of index.handlers) {
    if (!handler || typeof handler !== 'object') {
      errors.push('Command-handler entry must be an object.');
      continue;
    }
    totals.handlers += 1;
    if (!POOL_HANDLERS.addressPattern.test(String(handler.address ?? ''))) {
      errors.push(`Command handler has invalid address ${JSON.stringify(handler.address)}.`);
      continue;
    }
    const address = Number.parseInt(handler.address.slice(2), 16);
    if (seen.has(address)) errors.push(`Command handler ${handler.address} is repeated.`);
    seen.add(address);
    if (address < 0x8000) errors.push(`Command handler ${handler.address} is outside bank $00 ($8000-$FFFF).`);
    if (address <= previousAddress) errors.push(`Command handlers are not sorted at ${handler.address}.`);
    previousAddress = address;

    const expectedLabels = HANDLER_LABELS.get(address);
    if (!expectedLabels) {
      errors.push(`Command handler ${handler.address} is not a RUNBOOK 5.24 handler address.`);
    } else if (!Array.isArray(handler.labels) || handler.labels.join(' ') !== expectedLabels.join(' ')) {
      errors.push(`Command handler ${handler.address} labels ${JSON.stringify(handler.labels)} do not match 5.24 (${expectedLabels.join(' ')}).`);
    }
    if (handler.mf !== 1 || handler.xf !== 0) errors.push(`Command handler ${handler.address} entry mode must be MF=1 XF=0.`);
    if (handler.codeIndexId === undefined) {
      totals.ghidraBodies += 1;
    } else {
      totals.indexedBodies += 1;
      if (!/^jp-b00-[0-9a-f]{4}$/.test(String(handler.codeIndexId))) {
        errors.push(`Command handler ${handler.address} codeIndexId ${JSON.stringify(handler.codeIndexId)} is not a bank-0 code-index id.`);
      }
      if (!Array.isArray(handler.codeIndexBody) || handler.codeIndexBody.length !== 2
        || handler.codeIndexBody.some((value) => !POOL_HANDLERS.addressPattern.test(String(value)))) {
        errors.push(`Command handler ${handler.address} codeIndexBody must be two 0x addresses.`);
      }
    }
    if (!Array.isArray(handler.rows) || handler.rows.length === 0) {
      errors.push(`Command handler ${handler.address} has no rows.`);
      continue;
    }
    if (!POOL_HANDLERS.addressPattern.test(String(handler.extent ?? ''))) {
      errors.push(`Command handler ${handler.address} has invalid extent ${JSON.stringify(handler.extent)}.`);
      continue;
    }
    const extent = Number.parseInt(handler.extent.slice(2), 16);
    const parsed = [];
    let rowBytes = 0;
    let first = null;
    let previousEnd = null;
    for (const token of handler.rows) {
      const match = typeof token === 'string' ? token.match(POOL_HANDLERS.rowPattern) : null;
      if (!match) {
        errors.push(`Command handler ${handler.address} has invalid row token ${JSON.stringify(token)}.`);
        continue;
      }
      const [, addrHex, lenText, text] = match;
      const rowAddress = Number.parseInt(addrHex, 16);
      const length = Number.parseInt(lenText, 10);
      if (rowAddress < 0x8000 || rowAddress + length > 0x10000) {
        errors.push(`Command handler ${handler.address} row ${addrHex} leaves bank $00.`);
        continue;
      }
      if (!/^[A-Z]{3}/.test(text)) errors.push(`Command handler ${handler.address} row ${addrHex} has no mnemonic.`);
      if (/^(BRK|COP|WDM)\b/.test(text)) errors.push(`Command handler ${handler.address} row ${addrHex} decodes as ${text.split(' ')[0]}.`);
      if (first === null) first = rowAddress;
      if (previousEnd !== null && rowAddress < previousEnd) errors.push(`Command handler ${handler.address} rows overlap or are unsorted at ${addrHex}.`);
      previousEnd = rowAddress + length;
      rowBytes += length;
      parsed.push({ address: rowAddress, length, text });
    }
    if (first !== address) errors.push(`Command handler ${handler.address} first row does not start at the handler.`);
    const lastEnd = parsed.length ? Math.max(...parsed.map((row) => row.address + row.length)) : address;
    if (extent !== lastEnd) errors.push(`Command handler ${handler.address} extent ${handler.extent} does not match the last row end ${hex4(lastEnd)}.`);
    if (handler.instructions !== parsed.length) errors.push(`Command handler ${handler.address} instructions ${handler.instructions} does not match ${parsed.length}.`);
    if (handler.bytes !== rowBytes) errors.push(`Command handler ${handler.address} bytes ${handler.bytes} does not match ${rowBytes}.`);

    const gapRanges = [];
    for (let i = 1; i < parsed.length; i += 1) {
      const previous = parsed[i - 1];
      const end = previous.address + previous.length;
      const current = parsed[i];
      if (current.address > end) gapRanges.push({ start: hex4(end), end: hex4(current.address - 1) });
    }
    const recordedGaps = Array.isArray(handler.gaps) ? handler.gaps : [];
    if (JSON.stringify(recordedGaps) !== JSON.stringify(gapRanges)) {
      errors.push(`Command handler ${handler.address} gaps do not match the row layout.`);
    }

    const exits = [];
    for (const row of parsed) {
      if (!POOL_HANDLERS.branchPattern.test(row.text)) continue;
      const targetMatch = row.text.match(/\$([0-9A-F]{4})\b/);
      if (!targetMatch) continue;
      const target = Number.parseInt(targetMatch[1], 16);
      if (target < address || target >= lastEnd) {
        const label = hex4(target);
        if (!exits.includes(label)) exits.push(label);
      }
    }
    const recordedExits = Array.isArray(handler.exits) ? handler.exits : [];
    if (recordedExits.some((value) => !POOL_HANDLERS.addressPattern.test(String(value)))) {
      errors.push(`Command handler ${handler.address} exits must be 0x addresses.`);
    }
    if (JSON.stringify([...recordedExits].sort()) !== JSON.stringify([...exits].sort())) {
      errors.push(`Command handler ${handler.address} exits ${JSON.stringify(recordedExits)} do not match the branch targets ${JSON.stringify(exits)}.`);
    }

    totals.instructions += parsed.length;
    totals.bytes += rowBytes;
    totals.spanBytes += lastEnd - address;
    totals.gapBytes += gapRanges.reduce((sum, gap) => sum + (Number.parseInt(gap.end.slice(2), 16) - Number.parseInt(gap.start.slice(2), 16) + 1), 0);
    if (exits.length) {
      totals.withExits += 1;
      totals.exits += exits.length;
    }
    ranges.push({ start: address, end: lastEnd, address: handler.address });
  }

  for (const [address, labels] of HANDLER_LABELS) {
    if (!seen.has(address)) errors.push(`Command handler ${hex4(address)} (${labels.join(' ')}) is missing from the index.`);
  }
  ranges.sort((a, b) => a.start - b.start);
  for (let i = 1; i < ranges.length; i += 1) {
    if (ranges[i].start < ranges[i - 1].end) {
      errors.push(`Command handlers ${ranges[i - 1].address} and ${ranges[i].address} overlap.`);
    }
  }

  const summary = index.summary ?? {};
  for (const [key, value] of Object.entries(totals)) {
    if (summary[key] !== value) errors.push(`Command-handler summary ${key} ${summary[key]} does not match ${value}.`);
  }
  return { errors, warnings };
}

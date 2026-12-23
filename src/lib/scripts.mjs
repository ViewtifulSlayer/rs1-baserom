// Event-script table mapping and command decode for bank $1D.
//
// The table at $1D:8000 holds 13 pointers. A stream is not one linear pass:
// opcode $02 jumps to another address, so an entry is the head of a segment
// graph. Everything here is read straight from the ROM; nothing is annotated by
// hand.
//
// Widths come from the bank-0 handlers, not from guesswork:
//   $00 $DF02  one address byte, plus a second (the address high byte) when the
//              length field is 5-7. Then a store block.
//   $0A $DEBA  two address bytes when the length field is 0-2; one when it is
//              3-7, the high byte coming from the word at $13:<byte>.
//   $01 $DF4A  no address, one $E42A operand, then a store block.
//   $07/$08 $DE3B  one address byte; the length field is a repeat count.
//   $09 $DF52  one index byte into the $1D:1300 table.
// Everything else is fixed.
//
// A store block is an expression: sub-commands dispatched through the table at
// $E018. The sub-command header byte is also the $E42A operand header for the
// general handlers: its top three bits pick the operand form and its low five
// bits pick the handler. $E42A consumes one operand byte (two when the header's
// field is 7); the special low-five handlers $12/$13/$14 consume one byte, a
// word and one byte respectively. Index 31 is the store handler at $E058, so
// the byte $1F ends the block and writes the result. Inside a block $1F is
// never an operand: those bytes dispatch first.

export const SCRIPT_BANK = 0x1D;

const FIXED_WIDTH = new Map([
  [0x02, 3],
  [0x03, 4],
  [0x04, 2],
  [0x05, 3],
  [0x06, 1],
  [0x07, 2],
  [0x08, 2],
  [0x09, 2],
  [0x0b, 2],
  [0x0c, 2]
]);

const STORE_PREFIX = new Set([0x00, 0x01, 0x0a]);

// $E018 entry names, each read from its handler:
//   0x00 $E17D push      operand to $164E
//   0x01 $E18F mul       $164E *= $1651, signed, via $E4FC ($4202/$4203/$4216)
//   0x02 $E223 div       $164E /= $1651, signed, via $E572
//   0x03 $E274 add       $164E += $1651 with carry into $1650
//   0x04 $E291 sub       $E59D compares then subtracts, carry dropped
//   0x05 $E2AE and
//   0x06 $E2CA or
//   0x07 $E2E6 and-not   AND then EOR #$FFFF
//   0x08 $E307 xor
//   0x09 $E323 not       EOR #$FFFF on the operand
//   0x0A $E33E shr       LSR/ROR loop, count = operand
//   0x0B $E357 shl       ASL/ROL loop, count = operand
//   0x11 $E29A sub-zero  $E59D then clamp to zero on borrow
//   0x0C-0x10, 0x12-0x14, 0x15-0x1E  see below
const VAR_INDICES = [0x0c, 0x0d, 0x0e, 0x0f, 0x10];
const PUSH_INDICES = [0x15, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x1b, 0x1c, 0x1d, 0x1e];

const SUB_NAMES = new Map([
  [0x00, 'push'],
  [0x01, 'mul'],
  [0x02, 'div'],
  [0x03, 'add'],
  [0x04, 'sub'],
  [0x05, 'and'],
  [0x06, 'or'],
  [0x07, 'and-not'],
  [0x08, 'xor'],
  [0x09, 'not'],
  [0x0a, 'shr'],
  [0x0b, 'shl'],
  [0x11, 'sub-zero'],
  [0x1f, 'store'],
  // 0x0C-0x10, 0x12-0x14 and 0x15-0x1E share handlers: $E36D for the variable
  // forms ($12/$13/$14 route to $E398/$E3BB/$E3D8, the rest to $E418 -> $E42A),
  // and $E17D for the high ten.
  ...VAR_INDICES.map((index) => [index, 'var']),
  [0x12, 'rand-var'],
  [0x13, 'var-abs'],
  [0x14, 'var-7f'],
  ...PUSH_INDICES.map((index) => [index, 'push'])
]);

const OPCODE_NAMES = new Map([
  [0x00, 'store-address'],
  [0x01, 'store-constant'],
  [0x02, 'goto'],
  [0x03, 'call'],
  [0x04, 'operand-bank'],
  [0x05, 'script-jsr'],
  [0x06, 'script-return'],
  [0x07, 'increment'],
  [0x08, 'decrement'],
  [0x09, 'jump-table'],
  [0x0a, 'store-block-copy'],
  [0x0b, 'mirror-low-to-high'],
  [0x0c, 'mirror-high-to-low']
]);

const word = (data, offset) => data.readUInt16LE(offset);

export function fileOffset(address) {
  return (SCRIPT_BANK & 0x7f) * 0x8000 + (address - 0x8000);
}

const hex4 = (value) => `0x${value.toString(16).toUpperCase().padStart(4, '0')}`;
const hex2 = (value) => value.toString(16).toUpperCase().padStart(2, '0');

export function hexBytes(data, address, count) {
  const at = fileOffset(address);
  return data
    .subarray(at, at + count)
    .toString('hex')
    .toUpperCase()
    .match(/../g)
    ?.join(' ') ?? '';
}

// How $E42A turns its one operand byte into a value. The header byte's field picks the
// addressing mode, so the dump spells it out rather than showing a bare byte.
// Field 5 is not a literal: $E4B8 passes the byte to $801B, slot 9 of the bank-0
// vector table (JMP $8888), with $07=0 and $08=<byte>. That routine steps the seed
// at DP $10/$11 and returns seed mod (hi - lo + 1) + lo, so the operand is a
// random value in 0..<byte>.
// Page $13 is the script work page. data/jp/code/script-variables.json names the
// fields whose purpose is proven; everything else keeps its offset.
export function page13Names(table) {
  const names = new Map();
  for (const field of table?.fields ?? []) {
    if (!field.name) continue;
    names.set(field.offset.replace(/^0x/i, '').toUpperCase(), field.name);
  }
  return names;
}

// Fields 0-2 address a byte in page $13, fields 3-4 the word at the same offset.
function page13Text(byte, word, names) {
  const offset = hex2(byte);
  const name = names?.get(offset);
  return `${word ? '*' : ''}${name ?? `$13:${offset}`}`;
}

function subOperand(data, at, field, index = null, names = null) {
  if (index === 0x12) {
    return page13Text(data[fileOffset(at)], false, names);
  }
  if (index === 0x13) {
    const lo = data[fileOffset(at)];
    const hi = data[fileOffset(at + 1)];
    return `${field >= 3 ? '*' : ''}$${hex2(hi)}${hex2(lo)}`;
  }
  if (index === 0x14) {
    return `${field >= 3 ? '*' : ''}${page13Text(data[fileOffset(at)], false, names)}`;
  }
  if (field === 7) {
    const lo = data[fileOffset(at)];
    const hi = data[fileOffset(at + 1)];
    return `#$${hex2(hi)}${hex2(lo)}`;
  }
  const byte = data[fileOffset(at)];
  if (field === 5) return `rand(${hex2(byte)})`;
  if (field === 6) return `#$${hex2(byte)}`;
  return page13Text(byte, field >= 3, names);
}

// One store block: sub-commands until the byte $1F, which is the store at
// $E018 index 31. Returns the sub-commands and the address just past the block.
// A subcommand byte is also the $E42A header: its top three bits (the field)
// choose the operand form/width, and its low five bits choose the handler. Low
// five $12/$13/$14 take one byte / a word / one byte respectively regardless
// of the field bits (see $E36D above).
export function decodeStore(data, start, limit, names = null) {
  const subs = [];
  let address = start;
  for (let guard = 0; guard < 64; guard += 1) {
    if (address >= limit) return { subs, end: address, problem: `store block ran past ${hex4(limit)}` };
    const byte = data[fileOffset(address)];
    if (byte === undefined) return { subs, end: address, problem: 'store block ran past the end of the ROM' };
    if (byte === 0x1f) {
      subs.push({ address, addressHex: hex4(address), index: 0x1f, name: 'store', width: 1, text: 'store' });
      return { subs, end: address + 1, problem: null };
    }
    const index = byte & 0x1f;
    const field = (byte >> 5) & 7;
    const width = index === 0x13 ? 3 : index === 0x12 || index === 0x14 ? 2 : field === 7 ? 3 : 2;
    if (address + width > limit) {
      return { subs, end: address, problem: `store subcommand at ${hex4(address)} crosses the block end ${hex4(limit)}` };
    }
    if (data[fileOffset(address + width - 1)] === undefined) {
      return { subs, end: address, problem: 'store block ran past the end of the ROM' };
    }
    const name = SUB_NAMES.get(index) ?? `expr-${hex2(index)}`;
    const operand = subOperand(data, address + 1, field, index, names);
    subs.push({
      address,
      addressHex: hex4(address),
      byte,
      index,
      field,
      name,
      width,
      text: `${name} ${operand}`
    });
    address += width;
  }
  return { subs, end: address, problem: 'store block did not reach a store' };
}

// Entry ranges run from each pointer to the next one, so the pool tiles exactly.
// The highest pointer has no successor; callers that know where the pool ends pass
// poolEnd, otherwise its size stays null rather than being invented.
export function scriptEntries(data, scriptTable, poolEnd = null) {
  const pointers = scriptTable.pointers.map((value) => Number.parseInt(value, 16));
  const order = pointers.map((pointer, id) => ({ id, pointer })).sort((a, b) => a.pointer - b.pointer);
  return order
    .map((entry, index) => {
      const next = index + 1 < order.length ? order[index + 1].pointer : poolEnd;
      return {
        id: entry.id,
        pointer: entry.pointer,
        pointerHex: hex4(entry.pointer),
        end: next,
        endHex: next === null ? null : hex4(next),
        size: next === null ? null : next - entry.pointer
      };
    })
    .sort((a, b) => a.id - b.id);
}

export function poolRange(entries) {
  const starts = entries.map((entry) => entry.pointer);
  const ends = entries.map((entry) => entry.end).filter((value) => value !== null);
  return {
    start: Math.min(...starts),
    end: ends.length ? Math.max(...ends) : null
  };
}

// One pass over a segment. Stops at the terminator or at an opcode the 13-entry
// table cannot reach; every other command consumes exactly the width its handler
// gives it.
export function decodeScript(data, start, stop, names = null) {
  const commands = [];
  const limit = stop ?? start + 4096;
  let address = start;
  let truncated = null;
  for (let guard = 0; guard < 4096; guard += 1) {
    // Landing exactly on the end is a clean stop: the body consumed its whole
    // tile. Only a command that crosses the end is a real overrun.
    if (address > limit) {
      truncated = { address, reason: `ran past the entry end ${hex4(limit)}` };
      break;
    }
    if (address === limit) return { commands, terminated: false, truncated: null, terminator: null };
    const byte = data[fileOffset(address)];
    if (byte === undefined) {
      truncated = { address, reason: 'past the end of the ROM' };
      break;
    }
    const opcode = byte & 0x1f;
    const field = (byte >> 5) & 7;
    // A goto may target the terminator itself as a stop, so its address is a
    // boundary too.
    if (opcode === 0x1f) return { commands, terminated: true, truncated: null, terminator: address };
    if (opcode > 0x0c) {
      truncated = { address, reason: `opcode 0x${hex2(opcode)} is outside the 13-entry table` };
      break;
    }
    if (STORE_PREFIX.has(opcode)) {
      const addressBytes = opcode === 0x01 ? 0 : opcode === 0x00 ? (field >= 5 ? 2 : 1) : (field < 3 ? 2 : 1);
      const prefixOperandBytes = opcode === 0x01 ? (field === 7 ? 2 : 1) : 0;
      const inner = address + 1 + addressBytes + prefixOperandBytes;
      if (inner > limit) {
        truncated = { address, reason: `command ran past the entry end ${hex4(limit)}` };
        break;
      }
      const store = decodeStore(data, inner, limit, names);
      if (store.problem) {
        truncated = { address, reason: store.problem, raw: hexBytes(data, address, 6) };
        break;
      }
      const width = store.end - address;
      commands.push({
        address,
        addressHex: hex4(address),
        byte,
        opcode,
        field,
        width,
        name: OPCODE_NAMES.get(opcode) ?? 'unknown',
        text: renderStore(data, address, opcode, store.subs, names),
        subs: store.subs
      });
      address = store.end;
      continue;
    }
    const width = FIXED_WIDTH.get(opcode) ?? 1;
    commands.push({
      address,
      addressHex: hex4(address),
      byte,
      opcode,
      field,
      width,
      name: OPCODE_NAMES.get(opcode) ?? 'unknown',
      text: renderCommand(data, address, opcode, width, names)
    });
    address += width;
  }
  return { commands, terminated: false, truncated, terminator: null };
}

// A store prefix's destination, read the way its handler reads it:
//   $00 field 0-4  the one address byte, taken as a pointer in page $13
//   $00 field 5-7  the address byte plus the high byte, a full 16-bit address
//   $0A field 0-2  a 16-bit address word, in bank $7F
//   $0A field 3-7  the one address byte, a pointer in page $13
// $01 writes where $1649/$164B already point and carries no address.
function renderStore(data, address, opcode, subs, names = null) {
  const at = fileOffset(address);
  const field = (data[at] >> 5) & 7;
  const body = subs.map((sub) => sub.text).join('; ');
  if (opcode === 0x01) {
    // $DF4A sets $164D = 1 and enters the push handler with $6F still on the
    // prefix byte, so the prefix byte is itself the first $E42A operand.
    const prefix = subOperand(data, address + 1, field, 0x00, names);
    return `${prefix}; ${body}`;
  }
  if (opcode === 0x0a) {
    const where = field < 3 ? `$7F:${hex4(word(data, at + 1))}` : page13Text(data[at + 1], true, names);
    return `${where} = ${body}`;
  }
  const where = field >= 5
    ? `$${hex2(data[at + 2])}${hex2(data[at + 1])}`
    : page13Text(data[at + 1], field >= 3, names);
  return `${where} = ${body}`;
}

function renderCommand(data, address, opcode, width, names = null) {
  const at = fileOffset(address);
  switch (opcode) {
    case 0x02:
      return `goto ${hex4(word(data, at + 1))}`;
    case 0x03:
      return `call ${hex2(data[at + 3])}:${hex4(word(data, at + 1))}`;
    case 0x04:
      return `operand-bank 0x${hex2(data[at + 1])}`;
    case 0x05:
      return `script-jsr ${hex4(word(data, at + 1))}`;
    case 0x07:
    case 0x08: {
      // $DE3B: the length field is a repeat count, $22 = field + 1. The address
      // byte is a page-$13 offset: the handler fixes the high byte at $13.
      const repeats = ((data[at] >> 5) & 7) + 1;
      const target = names?.get(hex2(data[at + 1])) ?? `$13:${hex2(data[at + 1])}`;
      return `variable ${target}${repeats > 1 ? ` x${repeats}` : ''}`;
    }
    case 0x09:
      return `jump-table index 0x${hex2(data[at + 1])}`;
    case 0x0b:
      return `mirror-low-to-high 0x${hex2(data[at + 1])}`;
    case 0x0c:
      return `mirror-high-to-low 0x${hex2(data[at + 1])}`;
    default:
      return OPCODE_NAMES.get(opcode) ?? `op 0x${hex2(opcode)}`;
  }
}

// Follow the opcode-$02 GOTO edges so a decode reaches segments the entry itself
// never falls into. The pool is shared, so a target outside the entry is decoded
// against followLimit (the bank by default) rather than being called a failure.
// Each target is decoded on its own; a target that lands inside an already-decoded
// command is reported, not silently merged.
export function scriptSegments(data, start, stop, followLimit = null, names = null) {
  const seen = new Set();
  const segments = [];
  const problems = [];
  const queue = [start];
  const within = (address) => address >= start && (stop === null || address < stop);
  while (queue.length) {
    const target = queue.shift();
    if (seen.has(target)) continue;
    seen.add(target);
    const decode = decodeScript(data, target, within(target) ? stop : followLimit, names);
    segments.push({ start: target, startHex: hex4(target), withinEntry: within(target), ...decode });
    for (const command of decode.commands) {
      if (command.opcode !== 0x02) continue;
      queue.push(word(data, fileOffset(command.address) + 1));
    }
  }
  const boundaries = new Set();
  for (const segment of segments) {
    for (const command of segment.commands) {
      for (let offset = 0; offset < command.width; offset += 1) boundaries.add(command.address + offset);
    }
    if (segment.truncated) boundaries.add(segment.truncated.address);
    if (segment.terminator !== null && segment.terminator !== undefined) boundaries.add(segment.terminator);
  }
  for (const segment of segments) {
    if (!boundaries.has(segment.start)) {
      problems.push({ address: segment.start, reason: 'segment start is not a command boundary' });
    }
  }
  return { segments, problems };
}

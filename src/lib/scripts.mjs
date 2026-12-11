// Event-script table mapping and command decode for bank $1D.
//
// The table at $1D:8000 holds 13 pointers. A stream is not one linear pass:
// opcode $02 jumps to another address, so an entry is the head of a segment
// graph. Everything here is read straight from the ROM; nothing is annotated by
// hand.
//
// Command width is fixed for every opcode except $00, $07, $08 and $0A, which
// read the length field in bits 7-5. The handlers fix those widths only partly:
// $E42A reads a 1-byte operand and $E0BB derives a 1-3 byte copy length from the
// field, while the streams at $1D:B6B9 and $1D:BE2E need 2 and 3 bytes. Until
// that is settled a decode stops at the first variable-width command instead of
// guessing, so a partial listing never claims a boundary it cannot back.

export const SCRIPT_BANK = 0x1D;

const VARIABLE_WIDTH = new Set([0x00, 0x07, 0x08, 0x0a]);

// Stream bytes per opcode where the handler fully determines the width.
const FIXED_WIDTH = new Map([
  [0x01, 1],
  [0x02, 3],
  [0x03, 4],
  [0x04, 2],
  [0x05, 3],
  [0x06, 1],
  [0x09, 3],
  [0x0b, 2],
  [0x0c, 2]
]);

const OPCODE_NAMES = new Map([
  [0x01, 'set-execute-flag'],
  [0x02, 'goto'],
  [0x03, 'call'],
  [0x04, 'operand-bank'],
  [0x05, 'script-jsr'],
  [0x06, 'script-return'],
  [0x09, 'jump-table'],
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

// One pass over a segment. Stops at the terminator, at the first command whose
// width the handlers do not fix, or at an opcode the 13-entry table cannot reach.
export function decodeScript(data, start, stop) {
  const commands = [];
  const limit = stop ?? start + 4096;
  let address = start;
  let truncated = null;
  for (let guard = 0; guard < 4096; guard += 1) {
    if (address >= limit) {
      truncated = { address, reason: `ran past the entry end ${hex4(limit)}` };
      break;
    }
    const byte = data[fileOffset(address)];
    if (byte === undefined) {
      truncated = { address, reason: 'past the end of the ROM' };
      break;
    }
    const opcode = byte & 0x1f;
    const field = (byte >> 5) & 7;
    if (opcode === 0x1f) return { commands, terminated: true, truncated: null };
    if (opcode > 0x0c) {
      truncated = { address, reason: `opcode 0x${hex2(opcode)} is outside the 13-entry table` };
      break;
    }
    if (VARIABLE_WIDTH.has(opcode)) {
      truncated = {
        address,
        reason: `opcode 0x${hex2(opcode)} width is not settled (length field ${field})`,
        raw: hexBytes(data, address, 6)
      };
      break;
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
      text: renderCommand(data, address, opcode, width)
    });
    address += width;
  }
  return { commands, terminated: false, truncated };
}

function renderCommand(data, address, opcode, width) {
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
    case 0x09:
      return `jump-table ${hex4(word(data, at + 1))}`;
    case 0x0b:
      return `mirror-low-to-high 0x${hex2(data[at + 1])}`;
    case 0x0c:
      return `mirror-high-to-low 0x${hex2(data[at + 1])}`;
    default:
      return OPCODE_NAMES.get(opcode) ?? `op 0x${hex2(opcode)}`;
  }
}

// Follow the opcode-$02 GOTO edges so a decode reaches segments the entry itself
// never falls into. Each target is decoded on its own; a target that lands inside
// an already-decoded command is reported, not silently merged.
export function scriptSegments(data, start, stop) {
  const seen = new Set();
  const segments = [];
  const problems = [];
  const queue = [start];
  while (queue.length) {
    const target = queue.shift();
    if (seen.has(target)) continue;
    seen.add(target);
    const decode = decodeScript(data, target, stop);
    segments.push({ start: target, startHex: hex4(target), ...decode });
    for (const command of decode.commands) {
      if (command.opcode !== 0x02) continue;
      const next = word(data, fileOffset(command.address) + 1);
      if (stop === null || next < stop) queue.push(next);
      else problems.push({ address: command.address, reason: `goto ${hex4(next)} leaves the entry` });
    }
  }
  const boundaries = new Set();
  for (const segment of segments) {
    for (const command of segment.commands) {
      for (let offset = 0; offset < command.width; offset += 1) boundaries.add(command.address + offset);
    }
    if (segment.truncated) boundaries.add(segment.truncated.address);
  }
  for (const segment of segments) {
    if (!boundaries.has(segment.start)) {
      problems.push({ address: segment.start, reason: 'segment start is not a command boundary' });
    }
  }
  return { segments, problems };
}

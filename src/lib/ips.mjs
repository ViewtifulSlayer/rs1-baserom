// IPS patch format: "PATCH", records of 24-bit BE offset + 16-bit BE size + data, then "EOF".
// Literal records are written for diffs and writes; fill patches use standard RLE records.
// The applier accepts both literal and RLE records.

import { parseNumber } from './io.mjs';

const IPS_HEADER = Buffer.from('PATCH', 'ascii');
const IPS_EOF = Buffer.from('EOF', 'ascii');
const IPS_MAX_RECORD = 0xFFFF;
const IPS_MAX_OFFSET = 0xFFFFFF;
const IPS_EOF_OFFSET = 0x454F46;

function asBuffer(value, label) {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  throw new TypeError(`${label} must be a Buffer or Uint8Array.`);
}

function invalid(message) {
  const error = new Error(message);
  error.code = 'IPS_INVALID';
  return error;
}

function assertOffset(offset) {
  if (offset > IPS_MAX_OFFSET) {
    const error = new Error(`IPS record offset 0x${offset.toString(16)} exceeds the 24-bit format limit.`);
    error.code = 'IPS_OFFSET_LIMIT';
    throw error;
  }
  if (offset === IPS_EOF_OFFSET) {
    const error = new Error('IPS record offset 0x454F46 collides with the EOF marker.');
    error.code = 'IPS_OFFSET_LIMIT';
    throw error;
  }
}

function appendRecord(chunks, offset, data) {
  if (!Number.isInteger(offset) || offset < 0) throw new Error(`Invalid IPS record offset "${offset}".`);
  for (let cursor = 0; cursor < data.length; cursor += IPS_MAX_RECORD) {
    const recordOffset = offset + cursor;
    assertOffset(recordOffset);
    const recordData = data.subarray(cursor, Math.min(data.length, cursor + IPS_MAX_RECORD));
    const header = Buffer.alloc(5);
    header.writeUIntBE(recordOffset, 0, 3);
    header.writeUInt16BE(recordData.length, 3);
    chunks.push(header, recordData);
  }
}

function appendFill(chunks, offset, length, value) {
  if (!Number.isInteger(offset) || offset < 0) throw new Error(`Invalid IPS record offset "${offset}".`);
  let cursor = offset;
  let remaining = length;
  while (remaining > 0) {
    assertOffset(cursor);
    const count = Math.min(remaining, IPS_MAX_RECORD);
    const record = Buffer.alloc(8);
    record.writeUIntBE(cursor, 0, 3);
    record.writeUInt16BE(0, 3);
    record.writeUInt16BE(count, 5);
    record[7] = value;
    chunks.push(record);
    cursor += count;
    remaining -= count;
  }
}

export function createIpsPatch(original, modified) {
  const source = asBuffer(original, 'original');
  const target = asBuffer(modified, 'modified');
  if (source.length !== target.length) {
    const error = new Error(`IPS patches require equal-length buffers (source ${source.length}, target ${target.length}).`);
    error.code = 'IPS_SIZE_MISMATCH';
    throw error;
  }

  const chunks = [IPS_HEADER];
  let cursor = 0;
  while (cursor < source.length) {
    while (cursor < source.length && source[cursor] === target[cursor]) cursor += 1;
    if (cursor >= source.length) break;
    const start = cursor;
    while (cursor < source.length && source[cursor] !== target[cursor]) cursor += 1;
    appendRecord(chunks, start, target.subarray(start, cursor));
  }

  chunks.push(IPS_EOF);
  return Buffer.concat(chunks);
}

export function createIpsPatchFromPatches(patches) {
  if (!Array.isArray(patches)) throw new TypeError('patches must be an array.');
  const chunks = [IPS_HEADER];
  for (const patch of patches) {
    if (!patch || typeof patch !== 'object') throw new TypeError('Each patch must be an object.');
    const id = patch.id ?? 'unnamed';
    const offset = parseNumber(patch.offset, `patch "${id}" offset`);
    if (!Number.isInteger(offset) || offset < 0) throw new Error(`Patch "${id}" offset must be a non-negative integer.`);

    if (patch.op === 'write') {
      if (typeof patch.bytes !== 'string' || !/^([0-9a-f]{2})+$/i.test(patch.bytes)) {
        throw new Error(`Patch "${id}" bytes must be whole hex bytes.`);
      }
      appendRecord(chunks, offset, Buffer.from(patch.bytes, 'hex'));
    } else if (patch.op === 'fill') {
      if (!Number.isInteger(patch.length) || patch.length <= 0) {
        throw new Error(`Patch "${id}" fill needs a positive length.`);
      }
      if (!/^[0-9a-f]{2}$/i.test(patch.value ?? '')) {
        throw new Error(`Patch "${id}" fill needs a one-byte value.`);
      }
      appendFill(chunks, offset, patch.length, Number.parseInt(patch.value, 16));
    } else {
      throw new Error(`Patch "${id}" has unsupported op "${patch.op}".`);
    }
  }
  chunks.push(IPS_EOF);
  return Buffer.concat(chunks);
}

export function applyIpsPatch(original, patch) {
  const source = asBuffer(original, 'original');
  const data = asBuffer(patch, 'patch');
  if (data.length < IPS_HEADER.length + IPS_EOF.length || !data.subarray(0, IPS_HEADER.length).equals(IPS_HEADER)) {
    throw invalid('Not an IPS patch: missing PATCH header.');
  }

  const output = Buffer.from(source);
  let cursor = IPS_HEADER.length;
  let terminated = false;

  while (cursor < data.length) {
    if (cursor + IPS_EOF.length <= data.length && data.subarray(cursor, cursor + IPS_EOF.length).equals(IPS_EOF)) {
      cursor += IPS_EOF.length;
      terminated = true;
      break;
    }
    if (cursor + 5 > data.length) throw invalid('Truncated IPS record header.');
    const offset = data.readUIntBE(cursor, 3);
    const size = data.readUInt16BE(cursor + 3);
    cursor += 5;

    if (size === 0) {
      if (cursor + 3 > data.length) throw invalid('Truncated IPS RLE record.');
      const runLength = data.readUInt16BE(cursor);
      const value = data[cursor + 2];
      cursor += 3;
      if (offset + runLength > output.length) throw invalid('IPS RLE record writes past the end of the source buffer.');
      output.fill(value, offset, offset + runLength);
    } else {
      if (cursor + size > data.length) throw invalid('Truncated IPS record data.');
      if (offset + size > output.length) throw invalid('IPS record writes past the end of the source buffer.');
      data.copy(output, offset, cursor, cursor + size);
      cursor += size;
    }
  }

  if (!terminated) throw invalid('IPS patch is missing the EOF marker.');
  if (cursor !== data.length) throw invalid('Unexpected bytes after the IPS EOF marker.');
  return output;
}

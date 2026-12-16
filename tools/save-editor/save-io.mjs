// Filesystem operations shared by the HTTP server and the batch CLI.

import { readFile, stat, writeFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  parseSaveFile, replaceSlot, copySlotBytes, checksumInfo, slotMarkerOk, SLOT_COUNT, SLOT_SIZE, MIN_FILE_SIZE
} from './save-format.mjs';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function resolveInputPath(input, baseDir) {
  if (typeof input !== 'string' || !input.trim()) throw new HttpError(400, 'A .srm file path is required.');
  const cleaned = input.trim();
  const resolved = path.isAbsolute(cleaned) ? path.normalize(cleaned) : path.resolve(baseDir, cleaned);
  if (!resolved.toLowerCase().endsWith('.srm')) throw new HttpError(400, 'Only .srm save files are supported.');
  return resolved;
}

export async function readSaveFile(resolved) {
  let info;
  try {
    info = await stat(resolved);
  } catch (error) {
    if (error.code === 'ENOENT') throw new HttpError(404, `File not found: ${resolved}`);
    throw new HttpError(400, `Cannot access file: ${error.message}`);
  }
  if (!info.isFile()) throw new HttpError(400, 'The selected path is not a regular file.');
  const buffer = await readFile(resolved);
  if (buffer.length < MIN_FILE_SIZE) {
    throw new HttpError(400, `Save file must be at least ${MIN_FILE_SIZE} bytes (0x1E00).`);
  }
  return buffer;
}

export function openPayload(resolved, buffer) {
  let parsed;
  try {
    parsed = parseSaveFile(buffer);
  } catch (error) {
    throw new HttpError(400, error.message);
  }
  return {
    ok: true,
    path: resolved,
    hash: sha256(buffer),
    size: buffer.length,
    slots: parsed.slots
  };
}

export async function openSaveFile(input, baseDir) {
  const resolved = resolveInputPath(input, baseDir);
  const buffer = await readSaveFile(resolved);
  return openPayload(resolved, buffer);
}

export function normalizeDroppedFileName(input) {
  if (typeof input !== 'string' || !input.trim()) throw new HttpError(400, 'A .srm file name is required.');
  const cleaned = input.trim();
  if (!cleaned.toLowerCase().endsWith('.srm')) throw new HttpError(400, 'Only .srm save files are supported.');
  const base = cleaned.split(/[\\/]/).filter(Boolean).pop() || '';
  if (!base || base === '.' || base === '..') throw new HttpError(400, 'A valid .srm file name is required.');
  return base;
}

export function decodeDroppedSaveData(dataBase64) {
  if (typeof dataBase64 !== 'string' || !dataBase64) {
    throw new HttpError(400, 'A base64 file payload is required.');
  }
  const cleaned = dataBase64.replace(/\s+/g, '');
  if (cleaned.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned)) {
    throw new HttpError(400, 'File payload must be valid base64.');
  }
  return Buffer.from(cleaned, 'base64');
}

export function openDroppedSaveFile({ fileName, dataBase64 }) {
  const safeName = normalizeDroppedFileName(fileName);
  const buffer = decodeDroppedSaveData(dataBase64);
  if (buffer.length < MIN_FILE_SIZE) {
    throw new HttpError(400, `Save file must be at least ${MIN_FILE_SIZE} bytes (0x1E00).`);
  }
  let parsed;
  try {
    parsed = parseSaveFile(buffer);
  } catch (error) {
    throw new HttpError(400, error.message);
  }
  return {
    ok: true,
    imported: true,
    fileName: safeName,
    hash: sha256(buffer),
    size: buffer.length,
    slots: parsed.slots
  };
}

export async function saveDroppedSlotFile({
  fileName,
  dataBase64,
  hash,
  slotNumber,
  model,
  baseDir,
  saveFileDialog
}) {
  const safeName = normalizeDroppedFileName(fileName);
  if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/i.test(hash)) {
    throw new HttpError(400, 'A valid file hash is required.');
  }
  if (!Number.isInteger(slotNumber) || slotNumber < 1 || slotNumber > SLOT_COUNT) {
    throw new HttpError(400, `Slot number must be between 1 and ${SLOT_COUNT}.`);
  }
  const originalBuffer = decodeDroppedSaveData(dataBase64);
  if (sha256(originalBuffer) !== hash.toLowerCase()) {
    throw new HttpError(409, 'The dropped file does not match its saved hash. Drop or reload it again before saving.');
  }
  const start = (slotNumber - 1) * SLOT_SIZE;
  const originalSlot = originalBuffer.subarray(start, start + SLOT_SIZE);
  if (originalSlot[0x9FE] !== 0xCD || originalSlot[0x9FF] !== 0xCD) {
    throw new HttpError(400, `Slot ${slotNumber} is empty or invalid and cannot be edited.`);
  }
  const checksumBefore = checksumInfo(originalSlot);
  let nextBuffer;
  try {
    nextBuffer = Buffer.from(replaceSlot(originalBuffer, slotNumber, model));
  } catch (error) {
    throw new HttpError(400, error.message);
  }
  const checksumAfter = checksumInfo(nextBuffer.subarray(start, start + SLOT_SIZE));
  if (typeof saveFileDialog !== 'function') {
    throw new HttpError(500, 'A save destination dialog is not configured.');
  }
  const chosen = await saveFileDialog(safeName);
  if (!chosen) {
    return { ok: true, cancelled: true };
  }
  const resolved = resolveInputPath(chosen, baseDir);
  let existingBytes = null;
  try {
    const info = await stat(resolved);
    if (!info.isFile()) throw new HttpError(400, 'The selected save destination is not a regular file.');
    existingBytes = await readFile(resolved);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (error.code !== 'ENOENT') throw new HttpError(400, `Cannot access save destination: ${error.message}`);
  }
  const backupPath = existingBytes ? await createBackup(resolved, existingBytes) : null;
  await atomicWrite(resolved, nextBuffer);
  return {
    ok: true,
    cancelled: false,
    path: resolved,
    slotNumber,
    hash: sha256(nextBuffer),
    size: nextBuffer.length,
    checksumBefore,
    checksumAfter,
    backupPath,
    slots: parseSaveFile(nextBuffer).slots
  };
}

export async function createBackup(filePath, originalBytes) {
  for (let index = 0; ; index += 1) {
    const candidate = `${filePath}${index === 0 ? '.bak' : `.bak.${index}`}`;
    try {
      await writeFile(candidate, originalBytes, { flag: 'wx' });
      return candidate;
    } catch (error) {
      if (error.code !== 'EEXIST') throw new HttpError(500, `Could not create backup: ${error.message}`);
    }
  }
}

export async function atomicWrite(filePath, bytes) {
  const tempPath = path.join(path.dirname(filePath), `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`);
  try {
    await writeFile(tempPath, bytes, { flag: 'wx' });
    await rename(tempPath, filePath);
  } catch (error) {
    try { await unlink(tempPath); } catch { /* temp file may not exist */ }
    throw new HttpError(500, `Could not write save file: ${error.message}`);
  }
}

export async function copySlotFile({ path: inputPath, baseDir, hash, sourceSlot, targetSlot, overwrite = false }) {
  const resolved = resolveInputPath(inputPath, baseDir);
  const expectedHash = typeof hash === 'string' ? hash.toLowerCase() : '';
  if (!/^[0-9a-f]{64}$/.test(expectedHash)) throw new HttpError(400, 'A valid file hash is required.');
  if (!Number.isInteger(sourceSlot) || sourceSlot < 1 || sourceSlot > SLOT_COUNT) {
    throw new HttpError(400, `Source slot must be between 1 and ${SLOT_COUNT}.`);
  }
  if (!Number.isInteger(targetSlot) || targetSlot < 1 || targetSlot > SLOT_COUNT) {
    throw new HttpError(400, `Target slot must be between 1 and ${SLOT_COUNT}.`);
  }
  if (sourceSlot === targetSlot) throw new HttpError(400, 'Source and target slots must be different.');
  const currentBuffer = await readSaveFile(resolved);
  if (sha256(currentBuffer) !== expectedHash) {
    throw new HttpError(409, 'The file changed on disk since it was opened. Re-open it before copying.');
  }
  const sourceStart = (sourceSlot - 1) * SLOT_SIZE;
  const targetStart = (targetSlot - 1) * SLOT_SIZE;
  const sourceSlotBytes = currentBuffer.subarray(sourceStart, sourceStart + SLOT_SIZE);
  const targetSlotBytes = currentBuffer.subarray(targetStart, targetStart + SLOT_SIZE);
  if (!slotMarkerOk(sourceSlotBytes)) {
    throw new HttpError(400, `Source slot ${sourceSlot} is empty or invalid and cannot be copied.`);
  }
  const targetActive = slotMarkerOk(targetSlotBytes);
  if (targetActive && !overwrite) {
    throw new HttpError(400, `Target slot ${targetSlot} is active; confirm overwrite before copying.`);
  }
  const sourceChecksum = checksumInfo(sourceSlotBytes);
  const checksumBefore = checksumInfo(targetSlotBytes);
  let nextBuffer;
  try {
    nextBuffer = Buffer.from(copySlotBytes(currentBuffer, sourceSlot, targetSlot));
  } catch (error) {
    throw new HttpError(400, error.message);
  }
  const checksumAfter = checksumInfo(nextBuffer.subarray(targetStart, targetStart + SLOT_SIZE));
  const backupPath = await createBackup(resolved, currentBuffer);
  await atomicWrite(resolved, nextBuffer);
  return {
    ok: true,
    path: resolved,
    sourceSlot,
    targetSlot,
    overwritten: targetActive,
    hash: sha256(nextBuffer),
    hashBefore: sha256(currentBuffer),
    size: nextBuffer.length,
    sourceChecksum,
    checksumBefore,
    checksumAfter,
    backupPath,
    slots: parseSaveFile(nextBuffer).slots
  };
}

export async function saveSlotFile({ path: inputPath, baseDir, hash, slotNumber, model }) {
  const resolved = resolveInputPath(inputPath, baseDir);
  const expectedHash = typeof hash === 'string' ? hash.toLowerCase() : '';
  if (!/^[0-9a-f]{64}$/.test(expectedHash)) throw new HttpError(400, 'A valid file hash is required.');
  if (!Number.isInteger(slotNumber) || slotNumber < 1 || slotNumber > SLOT_COUNT) {
    throw new HttpError(400, `Slot number must be between 1 and ${SLOT_COUNT}.`);
  }
  const currentBuffer = await readSaveFile(resolved);
  if (sha256(currentBuffer) !== expectedHash) {
    throw new HttpError(409, 'The file changed on disk since it was opened. Re-open it before saving.');
  }
  const start = (slotNumber - 1) * SLOT_SIZE;
  const originalSlot = currentBuffer.subarray(start, start + SLOT_SIZE);
  if (originalSlot[0x9FE] !== 0xCD || originalSlot[0x9FF] !== 0xCD) {
    throw new HttpError(400, `Slot ${slotNumber} is empty or invalid and cannot be edited.`);
  }
  const checksumBefore = checksumInfo(originalSlot);
  let nextBuffer;
  try {
    nextBuffer = Buffer.from(replaceSlot(currentBuffer, slotNumber, model));
  } catch (error) {
    throw new HttpError(400, error.message);
  }
  const checksumAfter = checksumInfo(nextBuffer.subarray(start, start + SLOT_SIZE));
  const backupPath = await createBackup(resolved, currentBuffer);
  await atomicWrite(resolved, nextBuffer);
  return {
    ok: true,
    path: resolved,
    slotNumber,
    hash: sha256(nextBuffer),
    size: nextBuffer.length,
    checksumBefore,
    checksumAfter,
    backupPath,
    slots: parseSaveFile(nextBuffer).slots
  };
}

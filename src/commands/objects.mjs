import { join } from 'node:path';
import { boolFlag, exists, PATHS, readJson, writeJson, writeText } from '../lib/io.mjs';
import { decodeDisplayObjects, renderDisplayObjectsAsm, renderObjectAsm, validateDisplayObjectsIndex } from '../lib/display-object.mjs';
import { loadTarget, validateTarget } from '../lib/rom.mjs';
import { blocked, fail, heading, info, kv, ok, printJson, warn } from '../lib/report.mjs';

const OBJECTS_INDEX = join(PATHS.dbJp, 'code', 'display-objects.json');
const OBJECTS_ASM = join(PATHS.artifacts, 'dump', 'jp-display-objects.asm');

function summaryLines(index) {
  const s = index.summary;
  return [
    ['Entries', `${s.entries} table words + ${s.extraEntries} extra word = ${s.roots} roots (${s.distinctPointers} distinct pointers, ${s.duplicatePointers} duplicate pairs)`],
    ['Streams', `${s.streams} (${s.targets} discovered targets)`],
    ['Sources', Object.entries(s.sources).map(([source, count]) => `${source} ${count}`).join(', ')],
    ['Pool', `${index.pool.cpuStart}-${index.pool.cpuEnd} (${index.pool.bytes} bytes): ${s.coveredBytes} decoded (${s.coveragePercent}%), ${s.holes} holes / ${s.holeBytes} bytes`],
    ['Tokens', `${s.tokens} (${s.instructions} instructions, ${s.conflicts} conflicts, ${s.overlappingBytes} overlapping bytes)`],
    ['Stream ends', Object.entries(s.ends).map(([why, count]) => `${why} ${count}`).join(', ')],
    ['Root ends', Object.entries(s.rootEnds).map(([why, count]) => `${why} ${count}`).join(', ')],
    ['Out-of-bank targets', String(s.outOfBankTargets)],
    ['Tile records', `${index.records.count} x ${index.records.stride} bytes at ${index.records.cpu}`],
    ['Aux tables', Object.entries(index.auxTables).map(([name, table]) => `${name} ${table.count}`).join(', ')],
    ['Lookup tables', Object.values(index.lookupTables).map((table) => `${table.cpu} (${table.count})`).join(', ')]
  ];
}

function parseObjectId(raw) {
  let text = String(raw).trim();
  if (text.startsWith('$')) text = text.slice(1);
  else if (/^0x/i.test(text)) text = text.slice(2);
  if (!/^[0-9A-Fa-f]{1,3}$/.test(text)) return null;
  const value = Number.parseInt(text, 16);
  if (value > 0x100) return null;
  return `$${value.toString(16).toUpperCase().padStart(2, '0')}`;
}

export function runObjects(flags = {}) {
  const json = boolFlag(flags, 'json');
  const write = boolFlag(flags, 'write');
  const check = boolFlag(flags, 'check');
  const asm = flags.asm;
  const idFlag = flags.id;
  const target = flags.target ? String(flags.target) : 'jp';

  if (target !== 'jp') {
    const message = 'The display-object table is mapped for JP only; EN banks are not decoded.';
    if (!json) fail(message);
    return { ok: false, errors: [message] };
  }

  if (check) {
    if (!exists(OBJECTS_INDEX)) {
      const message = `Display-object index is missing: ${OBJECTS_INDEX}. Run: npm run objects:write`;
      if (!json) fail(message);
      return { ok: false, errors: [message] };
    }
    const index = readJson(OBJECTS_INDEX);
    const result = validateDisplayObjectsIndex(index);
    if (json) {
      printJson({ ok: result.errors.length === 0, errors: result.errors, warnings: result.warnings, summary: index.summary });
    } else {
      heading('Display objects check: JP');
      for (const [key, value] of summaryLines(index)) kv(key, value);
      for (const warning of result.warnings) warn(warning);
      for (const error of result.errors) fail(error);
      if (result.errors.length === 0) ok('Display-object index is internally consistent.');
    }
    return { ok: result.errors.length === 0, errors: result.errors, warnings: result.warnings, index };
  }

  let objectId = null;
  if (idFlag !== undefined) {
    objectId = parseObjectId(idFlag);
    if (!objectId) {
      const message = `--id needs a display-object id from $00 to $FF or $100, got "${idFlag}".`;
      if (!json) fail(message);
      return { ok: false, errors: [message] };
    }
  }

  let loaded;
  try {
    loaded = loadTarget('jp', flags);
  } catch (error) {
    if (error.code !== 'ROM_MISSING') throw error;
    if (!json) blocked(error.message);
    return { ok: false, blocked: true, errors: [error.message] };
  }
  const validation = validateTarget(loaded);
  if (!validation.ok) {
    if (json) printJson({ ok: false, errors: validation.errors });
    else {
      heading('Display objects: JP');
      for (const error of validation.errors) fail(error);
    }
    return { ok: false, errors: validation.errors };
  }

  const index = decodeDisplayObjects(loaded.data, {
    rom: { path: loaded.path, size: loaded.size, sha256: loaded.sha256 }
  });
  const checkResult = validateDisplayObjectsIndex(index);
  if (checkResult.errors.length) {
    if (json) printJson({ ok: false, errors: checkResult.errors });
    else {
      heading('Display objects: JP');
      for (const error of checkResult.errors) fail(error);
    }
    return { ok: false, errors: checkResult.errors };
  }

  if (idFlag !== undefined) {
    const entry = index.entries.find((candidate) => candidate.id === objectId);
    if (!entry) {
      const message = `--id needs a display-object id from $00 to $FF or $100, got "${idFlag}".`;
      if (!json) fail(message);
      return { ok: false, errors: [message] };
    }
    const text = renderObjectAsm(index, loaded.data, objectId);
    if (json) printJson({ entry, asm: text });
    else console.log(text);
    return { ok: true, index, entry, asm: text };
  }

  let asmPath = null;
  if (write) writeJson(OBJECTS_INDEX, index);
  if (asm) {
    asmPath = typeof asm === 'string' && asm.length > 0 ? asm : OBJECTS_ASM;
    writeText(asmPath, renderDisplayObjectsAsm(index, loaded.data));
  }

  if (json) {
    printJson({
      ok: true,
      summary: index.summary,
      written: write ? OBJECTS_INDEX : null,
      asm: asmPath
    });
  } else {
    heading('Display objects: JP');
    for (const [key, value] of summaryLines(index)) kv(key, value);
    if (write) info(`Wrote ${OBJECTS_INDEX}.`);
    if (asmPath) info(`Wrote ${asmPath}.`);
    ok('Display-object scripts decoded and validated.');
  }
  return { ok: true, index, written: write ? OBJECTS_INDEX : null, asm: asmPath };
}

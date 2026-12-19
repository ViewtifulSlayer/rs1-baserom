import { join } from 'node:path';
import { boolFlag, exists, PATHS, readJson, writeJson, writeText } from '../lib/io.mjs';
import {
  decodeEventScripts,
  renderEventScriptAsm,
  renderEventScriptsAsm,
  validateEventScriptsIndex
} from '../lib/event-scripts.mjs';
import { loadTarget, validateTarget } from '../lib/rom.mjs';
import { blocked, fail, heading, info, kv, ok, printJson, warn } from '../lib/report.mjs';

const EVENTS_INDEX = join(PATHS.dbJp, 'code', 'event-scripts.json');
const OPCODES = join(PATHS.dbJp, 'code', 'opcodes.json');
const EVENTS_ASM = join(PATHS.artifacts, 'dump', 'jp-event-scripts.asm');

function firstPointer(index) {
  const sorted = [...index.entries].sort((a, b) => Number.parseInt(a.pointer, 16) - Number.parseInt(b.pointer, 16));
  return sorted[0]?.pointer ?? '?';
}

function summaryLines(index) {
  const s = index.summary;
  return [
    ['Script table', `${index.table.cpu}, ${s.entries} pointers (${s.decodedEntries} decoded), sentinel ${index.table.sentinel}, entries tile ${firstPointer(index)}-${index.table.poolTail}`],
    ['Entries', `${s.entrySegments} segments (${s.withinEntrySegments} within-entry), ${s.entryCommands} entry commands (${s.entryAllCommands} all-segment)`],
    ['Targets', `${s.targets.goto} goto, ${s.targets.scriptJsr} script-jsr, ${s.targets.call} call (distinct, entry graphs)`],
    ['Secondary table', `${index.secondaryTable.cpu}, ${s.secondaryPointers} words: ${s.secondaryDecoded} decoded, ${s.secondaryInvalid} invalid (0x${index.secondaryEntries.find((entry) => entry.status === 'invalid')?.pointer.slice(2) ?? '----'}); ${s.secondarySegments} segments, ${s.secondaryCommands} commands`],
    ['Script-jsr walk', `${s.scriptJsr.seedCommands} seed commands to ${s.scriptJsr.seedTargets} targets; ${s.scriptJsr.targets} distinct targets, ${s.scriptJsr.segments} segments, ${s.scriptJsr.commands} commands (${s.scriptJsr.terminated} terminated, ${s.scriptJsr.truncated} truncated)`],
    ['Pool', `${index.pool.cpuStart}-${index.pool.cpuEnd} (${index.pool.bytes} bytes): ${s.coveredBytes} covered (${s.coveragePercent}%)`],
    ['Record tables', Object.values(index.tables).map((table) => `${table.cpu} ${table.count}x${table.stride}`).join(', ')],
    ['F550 lead', `${index.enemySpellUsageLead.range.size} bytes, ${index.enemySpellUsageLead.nonzeroBytes} nonzero (0x${index.enemySpellUsageLead.values.map((value) => value.toString(16).toUpperCase().padStart(2, '0')).join(',')}) at ${index.enemySpellUsageLead.firstNonzero}-${index.enemySpellUsageLead.lastNonzero}; ${index.enemySpellUsageLead.status} lead, verified on JP ROM`],
    ['Dialogue pool', `${index.dialoguePool.status}: inline in the $1A-$1C command streams`]
  ];
}

export function runEvents(flags = {}) {
  const json = boolFlag(flags, 'json');
  const write = boolFlag(flags, 'write');
  const check = boolFlag(flags, 'check');
  const asm = flags.asm;
  const entryFlag = flags.entry;
  const target = flags.target ? String(flags.target) : 'jp';

  if (target !== 'jp') {
    const message = 'The bank-$1D event scripts are mapped for JP only; EN banks are not decoded.';
    if (!json) fail(message);
    return { ok: false, errors: [message] };
  }

  if (check) {
    if (!exists(EVENTS_INDEX)) {
      const message = `Event-script index is missing: ${EVENTS_INDEX}. Run: npm run events:write`;
      if (!json) fail(message);
      return { ok: false, errors: [message] };
    }
    const index = readJson(EVENTS_INDEX);
    const result = validateEventScriptsIndex(index);
    if (json) {
      printJson({ ok: result.errors.length === 0, errors: result.errors, warnings: result.warnings, summary: index.summary });
    } else {
      heading('Event scripts check: JP');
      for (const [key, value] of summaryLines(index)) kv(key, value);
      for (const warning of result.warnings) warn(warning);
      for (const error of result.errors) fail(error);
      if (result.errors.length === 0) ok('Event-script index is internally consistent.');
    }
    return { ok: result.errors.length === 0, errors: result.errors, warnings: result.warnings, index };
  }

  let entryId = null;
  if (entryFlag !== undefined) {
    entryId = Number.parseInt(String(entryFlag), 10);
    if (!Number.isInteger(entryId) || entryId < 0 || entryId >= 13) {
      const message = `--entry needs an event-script id from 0 to 12, got "${entryFlag}".`;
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
      heading('Event scripts: JP');
      for (const error of validation.errors) fail(error);
    }
    return { ok: false, errors: validation.errors };
  }

  const spec = readJson(OPCODES);
  const index = decodeEventScripts(loaded.data, spec, {
    rom: { path: loaded.path, size: loaded.size, sha256: loaded.sha256 }
  });
  const checkResult = validateEventScriptsIndex(index);
  if (checkResult.errors.length) {
    if (json) printJson({ ok: false, errors: checkResult.errors });
    else {
      heading('Event scripts: JP');
      for (const error of checkResult.errors) fail(error);
    }
    return { ok: false, errors: checkResult.errors };
  }

  if (entryFlag !== undefined) {
    const entry = index.entries.find((candidate) => candidate.id === entryId);
    if (!entry) {
      const message = `--entry needs an event-script id from 0 to 12, got "${entryFlag}".`;
      if (!json) fail(message);
      return { ok: false, errors: [message] };
    }
    const text = renderEventScriptAsm(index, loaded.data, entryId);
    if (json) printJson({ entry, asm: text });
    else console.log(text);
    return { ok: true, index, entry, asm: text };
  }

  let asmPath = null;
  if (write) writeJson(EVENTS_INDEX, index);
  if (asm) {
    asmPath = typeof asm === 'string' && asm.length > 0 ? asm : EVENTS_ASM;
    writeText(asmPath, renderEventScriptsAsm(index, loaded.data));
  }

  if (json) {
    printJson({
      ok: true,
      summary: index.summary,
      written: write ? EVENTS_INDEX : null,
      asm: asmPath
    });
  } else {
    heading('Event scripts: JP');
    for (const [key, value] of summaryLines(index)) kv(key, value);
    if (write) info(`Wrote ${EVENTS_INDEX}.`);
    if (asmPath) info(`Wrote ${asmPath}.`);
    ok('Bank-$1D event scripts decoded and validated.');
  }
  return { ok: true, index, written: write ? EVENTS_INDEX : null, asm: asmPath };
}

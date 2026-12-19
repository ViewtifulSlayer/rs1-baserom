import { join } from 'node:path';
import { boolFlag, exists, PATHS, readJson, writeJson, writeText } from '../lib/io.mjs';
import {
  decodeCommandPool,
  renderEntryAsm,
  renderPoolAsm,
  validatePoolHandlersIndex,
  validatePoolIndex
} from '../lib/command-pool.mjs';
import { loadTarget, validateTarget } from '../lib/rom.mjs';
import { blocked, fail, heading, info, kv, ok, printJson, warn } from '../lib/report.mjs';

const POOL_INDEX = join(PATHS.dbJp, 'code', 'pool.json');
const POOL_HANDLERS_INDEX = join(PATHS.dbJp, 'code', 'pool-handlers.json');
const POOL_ASM = join(PATHS.artifacts, 'dump', 'jp-command-pool.asm');

function handlerLine(handlers) {
  const s = handlers.summary;
  return `${s.handlers} (${s.indexedBodies} inside indexed routines), ${s.instructions} instructions, ${s.bytes} bytes, ${s.withExits} handlers with ${s.exits} branch exits`;
}

function summaryLines(index) {
  const s = index.summary;
  return [
    ['Entries', `${s.entries} (${s.decoded} decoded, ${s.rawEmpty} raw-empty; ${index.wrapSpans.length} wrap spans)`],
    ['Spans by bank', Object.entries(s.byBank).map(([bank, count]) => `${bank} ${count}`).join(', ')],
    ['Blocks', `${s.blocks} (with wrap spans: ${index.withWrap.blocks})`],
    ['Entry commands', `${s.entryCommands} (with wrap spans: ${index.withWrap.entryCommands})`],
    ['All-block commands', `${s.allCommands} (with wrap spans: ${index.withWrap.allCommands})`],
    ['Text tokens', `${s.glyphTokens} glyphs, ${s.kanjiTokens} kanji prefixes, ${s.textRuns} runs (${s.textRunsResolved} resolved, ${s.textRunsUnresolved} unresolved; ${s.textTokens} tokens, ${s.textBytes} bytes; with wrap spans: ${index.withWrap.textRuns} runs)`],
    ['Switches', `${s.switches} (${s.highSwitches} high, ${s.highEntrySwitches} entry-block; with wrap spans: ${index.withWrap.switches})`],
    ['$1B pushes', `${s.pushes} (${s.pushHighInRange} high in-range, ${s.pushOutOfRange} out-of-range; with wrap spans: ${index.withWrap.pushes})`],
    ['$1E event scripts', `${s.op1e} (${s.op1eEntry} entry-block)`],
    ['$40 subcommands', `${s.sub40Entry} entry-block / ${s.sub40All} all-block (${s.sub40EntryDistinct} / ${s.sub40AllDistinct} distinct)`],
    ['Roster edits $40 $45-$48', `${s.rosterEdits.all} across ${s.rosterEdits.allEntries} entries (entry blocks: ${s.rosterEdits.entry} across ${s.rosterEdits.entryEntries}); $46 ${s.rosterEdits.sub46}, $47 ${s.rosterEdits.sub47}, $45 ${s.rosterEdits.sub45}, $48 ${s.rosterEdits.sub48}`],
    ['Dead spans', `${s.deadSpans} (${s.overranWalks} entry-point overruns)`],
    ['Entry-block ends', Object.entries(s.entryEnd).map(([why, count]) => `${why} ${count}`).join(', ')]
  ];
}

export function runPool(flags = {}) {
  const json = boolFlag(flags, 'json');
  const write = boolFlag(flags, 'write');
  const check = boolFlag(flags, 'check');
  const asm = flags.asm;
  const entryFlag = flags.entry;
  const target = flags.target ? String(flags.target) : 'jp';

  if (target !== 'jp') {
    const message = 'The command pool is mapped for JP only; EN banks are not decoded.';
    if (!json) fail(message);
    return { ok: false, errors: [message] };
  }

  if (check) {
    if (!exists(POOL_INDEX)) {
      const message = `Command-pool index is missing: ${POOL_INDEX}. Run: npm run pool:write`;
      if (!json) fail(message);
      return { ok: false, errors: [message] };
    }
    const index = readJson(POOL_INDEX);
    const result = validatePoolIndex(index);
    const handlers = exists(POOL_HANDLERS_INDEX) ? readJson(POOL_HANDLERS_INDEX) : null;
    const handlerResult = handlers
      ? validatePoolHandlersIndex(handlers)
      : { errors: [`Command-handler index is missing: ${POOL_HANDLERS_INDEX}.`], warnings: [] };
    const errors = [...result.errors, ...handlerResult.errors];
    const warnings = [...result.warnings, ...handlerResult.warnings];
    if (json) {
      printJson({ ok: errors.length === 0, errors, warnings, summary: index.summary, handlers: handlers?.summary ?? null });
    } else {
      heading('Command pool check: JP');
      for (const [key, value] of summaryLines(index)) kv(key, value);
      if (handlers) kv('Command handlers', handlerLine(handlers));
      for (const warning of warnings) warn(warning);
      for (const error of errors) fail(error);
      if (errors.length === 0) ok('Command-pool and command-handler indexes are internally consistent.');
    }
    return { ok: errors.length === 0, errors, warnings, index, handlers };
  }

  let entryIndex = null;
  if (entryFlag !== undefined) {
    entryIndex = Number.parseInt(String(entryFlag), 10);
    if (!Number.isInteger(entryIndex) || entryIndex < 0 || entryIndex >= 1024) {
      const message = `--entry needs an index from 0 to 1023, got "${entryFlag}".`;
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
      heading('Command pool: JP');
      for (const error of validation.errors) fail(error);
    }
    return { ok: false, errors: validation.errors };
  }

  const index = decodeCommandPool(loaded.data, {
    rom: { path: loaded.path, size: loaded.size, sha256: loaded.sha256 }
  });
  const checkResult = validatePoolIndex(index);
  if (checkResult.errors.length) {
    if (json) printJson({ ok: false, errors: checkResult.errors });
    else {
      heading('Command pool: JP');
      for (const error of checkResult.errors) fail(error);
    }
    return { ok: false, errors: checkResult.errors };
  }

  if (entryFlag !== undefined) {
    const text = renderEntryAsm(index, loaded.data, entryIndex);
    if (json) printJson({ entry: index.entries[entryIndex], asm: text });
    else console.log(text);
    return { ok: true, index, entry: index.entries[entryIndex], asm: text };
  }

  let handlersIndex = null;
  if (asm) {
    if (!exists(POOL_HANDLERS_INDEX)) {
      const message = `Command-handler index is missing: ${POOL_HANDLERS_INDEX}.`;
      if (json) printJson({ ok: false, errors: [message] });
      else fail(message);
      return { ok: false, errors: [message] };
    }
    handlersIndex = readJson(POOL_HANDLERS_INDEX);
    const handlerCheck = validatePoolHandlersIndex(handlersIndex);
    if (handlerCheck.errors.length) {
      if (json) printJson({ ok: false, errors: handlerCheck.errors });
      else {
        heading('Command pool: JP');
        for (const error of handlerCheck.errors) fail(error);
      }
      return { ok: false, errors: handlerCheck.errors };
    }
  }

  let asmPath = null;
  if (write) writeJson(POOL_INDEX, index);
  if (asm) {
    asmPath = typeof asm === 'string' && asm.length > 0 ? asm : POOL_ASM;
    writeText(asmPath, renderPoolAsm(index, loaded.data, handlersIndex));
  }

  if (json) {
    printJson({
      ok: true,
      summary: index.summary,
      withWrap: index.withWrap,
      wrapSpans: index.wrapSpans,
      written: write ? POOL_INDEX : null,
      asm: asmPath,
      handlers: handlersIndex ? handlersIndex.summary : null
    });
  } else {
    heading('Command pool: JP');
    for (const [key, value] of summaryLines(index)) kv(key, value);
    if (handlersIndex) kv('Command handlers', handlerLine(handlersIndex));
    if (write) info(`Wrote ${POOL_INDEX}.`);
    if (asmPath) info(`Wrote ${asmPath}.`);
    ok('Command pool decoded and validated.');
  }
  return { ok: true, index, handlers: handlersIndex, written: write ? POOL_INDEX : null, asm: asmPath };
}

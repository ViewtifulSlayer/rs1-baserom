import { join } from 'node:path';
import { boolFlag, exists, PATHS, readJson, writeJson, writeText } from '../lib/io.mjs';
import { decodeCommandPool, renderEntryAsm, renderPoolAsm, validatePoolIndex } from '../lib/command-pool.mjs';
import { loadTarget, validateTarget } from '../lib/rom.mjs';
import { blocked, fail, heading, info, kv, ok, printJson, warn } from '../lib/report.mjs';

const POOL_INDEX = join(PATHS.dbJp, 'code', 'pool.json');
const POOL_ASM = join(PATHS.artifacts, 'dump', 'jp-command-pool.asm');

function summaryLines(index) {
  const s = index.summary;
  return [
    ['Entries', `${s.entries} (${s.decoded} decoded, ${s.rawEmpty} raw-empty; ${index.wrapSpans.length} wrap spans)`],
    ['Spans by bank', Object.entries(s.byBank).map(([bank, count]) => `${bank} ${count}`).join(', ')],
    ['Blocks', `${s.blocks} (with wrap spans: ${index.withWrap.blocks})`],
    ['Entry commands', `${s.entryCommands} (with wrap spans: ${index.withWrap.entryCommands})`],
    ['All-block commands', `${s.allCommands} (with wrap spans: ${index.withWrap.allCommands})`],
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
    if (json) {
      printJson({ ok: result.errors.length === 0, errors: result.errors, warnings: result.warnings, summary: index.summary });
    } else {
      heading('Command pool check: JP');
      for (const [key, value] of summaryLines(index)) kv(key, value);
      for (const warning of result.warnings) warn(warning);
      for (const error of result.errors) fail(error);
      if (result.errors.length === 0) ok('Command-pool index is internally consistent.');
    }
    return { ok: result.errors.length === 0, errors: result.errors, warnings: result.warnings, index };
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
    const entryIndex = Number.parseInt(String(entryFlag), 10);
    if (!Number.isInteger(entryIndex) || entryIndex < 0 || entryIndex >= 1024) {
      const message = `--entry needs an index from 0 to 1023, got "${entryFlag}".`;
      if (!json) fail(message);
      return { ok: false, errors: [message] };
    }
    const text = renderEntryAsm(index, loaded.data, entryIndex);
    if (json) printJson({ entry: index.entries[entryIndex], asm: text });
    else console.log(text);
    return { ok: true, index, entry: index.entries[entryIndex], asm: text };
  }

  let asmPath = null;
  if (write) writeJson(POOL_INDEX, index);
  if (asm) {
    asmPath = typeof asm === 'string' && asm.length > 0 ? asm : POOL_ASM;
    writeText(asmPath, renderPoolAsm(index, loaded.data));
  }

  if (json) {
    printJson({
      ok: true,
      summary: index.summary,
      withWrap: index.withWrap,
      wrapSpans: index.wrapSpans,
      written: write ? POOL_INDEX : null,
      asm: asmPath
    });
  } else {
    heading('Command pool: JP');
    for (const [key, value] of summaryLines(index)) kv(key, value);
    if (write) info(`Wrote ${POOL_INDEX}.`);
    if (asmPath) info(`Wrote ${asmPath}.`);
    ok('Command pool decoded and validated.');
  }
  return { ok: true, index, written: write ? POOL_INDEX : null, asm: asmPath };
}

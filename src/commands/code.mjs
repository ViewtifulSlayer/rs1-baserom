import { join } from 'node:path';
import { boolFlag, exists, PATHS, readJson, writeJson, writeText } from '../lib/io.mjs';
import {
  CODE_ASM,
  decodeCodeAsm,
  renderCodeAsm,
  renderCodeEntryAsm,
  validateCodeAsmIndex
} from '../lib/code-asm.mjs';
import { loadTarget, validateTarget } from '../lib/rom.mjs';
import { blocked, fail, heading, info, kv, ok, printJson, warn } from '../lib/report.mjs';

const CODE_INDEX = join(PATHS.dbJp, 'code', 'index.json');
const CODE_ASM_INDEX = join(PATHS.dbJp, 'code', 'code-asm.json');
const CODE_ASM_DUMP = join(PATHS.artifacts, 'dump', 'jp-code.asm');
const ENTRY_POINTS = join(PATHS.root, 'tools', 'ghidra', 'entry-points.json');

function bankHex(bank) {
  return String(Number(bank)).padStart(2, '0').toUpperCase();
}

function summaryLines(index) {
  const s = index.summary;
  const modes = Object.entries(s.byBank)
    .map(([bank, count]) => `$${bankHex(bank)} ${count.entries} entries / ${count.instructions} instructions / ${count.bytes} bytes`)
    .join('; ');
  return [
    ['Entries', `${s.entries} (${s.confirmed} confirmed, ${s.observed} observed; ${s.stubs} stubs, ${s.sparse} sparse)`],
    ['Instructions', `${s.instructions} (${s.bytes} decoded bytes)`],
    ['Modes', `MF=0 ${s.modeCounts.mf0}, MF=1 ${s.modeCounts.mf1} (XF=0 ${s.modeCounts.xf0}, XF=1 ${s.modeCounts.xf1}); ${s.modeSources.entryPoint} entry-point, ${s.modeSources.default} default M=0 X=0`],
    ['By bank', modes]
  ];
}

function sourceContext() {
  const context = {};
  if (exists(CODE_INDEX)) context.codeIndex = readJson(CODE_INDEX);
  if (exists(ENTRY_POINTS)) context.entryPoints = readJson(ENTRY_POINTS);
  return context;
}

export function runCode(flags = {}) {
  const json = boolFlag(flags, 'json');
  const write = boolFlag(flags, 'write');
  const check = boolFlag(flags, 'check');
  const asm = flags.asm;
  const entryFlag = flags.entry;
  const target = flags.target ? String(flags.target) : 'jp';

  if (target !== 'jp') {
    const message = 'The code-index disassembly is mapped for JP only; EN banks are not decoded.';
    if (!json) fail(message);
    return { ok: false, errors: [message] };
  }

  if (check) {
    if (!exists(CODE_ASM_INDEX)) {
      const message = `Code-ASM index is missing: ${CODE_ASM_INDEX}. Run: npm run code:write`;
      if (!json) fail(message);
      return { ok: false, errors: [message] };
    }
    const index = readJson(CODE_ASM_INDEX);
    const context = sourceContext();
    const result = validateCodeAsmIndex(index, context);
    const errors = [...result.errors];
    if (!context.codeIndex) errors.push(`JP code index is missing: ${CODE_INDEX}`);
    if (!context.entryPoints) errors.push(`Entry-point table is missing: ${ENTRY_POINTS}`);
    const warnings = result.warnings;
    if (json) {
      printJson({ ok: errors.length === 0, errors, warnings, summary: index.summary });
    } else {
      heading('Code ASM check: JP');
      for (const [key, value] of summaryLines(index)) kv(key, value);
      for (const warning of warnings) warn(warning);
      for (const error of errors) fail(error);
      if (errors.length === 0) ok('Code-ASM index is internally consistent.');
    }
    return { ok: errors.length === 0, errors, warnings, index };
  }

  let entryId = null;
  if (entryFlag !== undefined) {
    entryId = String(entryFlag).trim().toLowerCase();
    if (!CODE_ASM.idPattern.test(entryId)) {
      const message = `--entry needs a code-asm entry id such as jp-b00-8003, got "${entryFlag}".`;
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
      heading('Code ASM: JP');
      for (const error of validation.errors) fail(error);
    }
    return { ok: false, errors: validation.errors };
  }

  const codeIndex = readJson(CODE_INDEX);
  const entryPoints = readJson(ENTRY_POINTS);
  const index = decodeCodeAsm(loaded.data, codeIndex, entryPoints, {
    rom: { path: loaded.path, size: loaded.size, sha256: loaded.sha256 }
  });
  const checkResult = validateCodeAsmIndex(index, { codeIndex, entryPoints });
  if (checkResult.errors.length) {
    if (json) printJson({ ok: false, errors: checkResult.errors });
    else {
      heading('Code ASM: JP');
      for (const error of checkResult.errors) fail(error);
    }
    return { ok: false, errors: checkResult.errors };
  }

  if (entryFlag !== undefined) {
    const entry = index.entries.find((candidate) => candidate.id === entryId);
    if (!entry) {
      const message = `--entry "${entryId}" does not match a code-asm entry.`;
      if (!json) fail(message);
      return { ok: false, errors: [message] };
    }
    const text = renderCodeEntryAsm(index, loaded.data, entryId);
    if (json) printJson({ entry, asm: text });
    else console.log(text);
    return { ok: true, index, entry, asm: text };
  }

  let asmPath = null;
  if (write) writeJson(CODE_ASM_INDEX, index);
  if (asm) {
    asmPath = typeof asm === 'string' && asm.length > 0 ? asm : CODE_ASM_DUMP;
    writeText(asmPath, renderCodeAsm(index, loaded.data));
  }

  if (json) {
    printJson({
      ok: true,
      summary: index.summary,
      written: write ? CODE_ASM_INDEX : null,
      asm: asmPath
    });
  } else {
    heading('Code ASM: JP');
    for (const [key, value] of summaryLines(index)) kv(key, value);
    if (write) info(`Wrote ${CODE_ASM_INDEX}.`);
    if (asmPath) info(`Wrote ${asmPath}.`);
    ok('JP code index decoded and validated.');
  }
  return { ok: true, index, written: write ? CODE_ASM_INDEX : null, asm: asmPath };
}

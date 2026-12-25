import { join } from 'node:path';
import { boolFlag, exists, PATHS, readJson, targetDir, writeJson, writeText } from '../lib/io.mjs';
import {
  codeAsmSpec,
  decodeCodeAsm,
  renderCodeAsm,
  renderCodeEntryAsm,
  validateCodeAsmIndex
} from '../lib/code-asm.mjs';
import { loadTarget, validateTarget } from '../lib/rom.mjs';
import { blocked, fail, heading, info, kv, ok, printJson, warn } from '../lib/report.mjs';

function codePaths(target) {
  const spec = codeAsmSpec(target);
  const dir = targetDir(target);
  return {
    spec,
    codeIndex: join(dir, 'code', 'index.json'),
    codeAsmIndex: join(dir, 'code', 'code-asm.json'),
    codeAsmDump: join(PATHS.artifacts, 'dump', `${target}-code.asm`),
    entryPoints: join(PATHS.root, spec.source.entryPoints)
  };
}

function bankHex(bank) {
  return Number(bank).toString(16).padStart(2, '0').toUpperCase();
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

function sourceContext(target) {
  const paths = codePaths(target);
  const context = {};
  if (exists(paths.codeIndex)) context.codeIndex = readJson(paths.codeIndex);
  if (exists(paths.entryPoints)) context.entryPoints = readJson(paths.entryPoints);
  return context;
}

export function runCode(flags = {}) {
  const json = boolFlag(flags, 'json');
  const write = boolFlag(flags, 'write');
  const check = boolFlag(flags, 'check');
  const asm = flags.asm;
  const entryFlag = flags.entry;
  const target = flags.target ? String(flags.target) : 'jp';

  if (target !== 'jp' && target !== 'en') {
    const message = `Unknown target "${target}". Expected jp or en.`;
    if (!json) fail(message);
    return { ok: false, errors: [message] };
  }

  const paths = codePaths(target);
  const label = target.toUpperCase();

  if (check) {
    if (!exists(paths.codeAsmIndex)) {
      const message = `Code-ASM index is missing: ${paths.codeAsmIndex}. Run: ${target === 'en' ? 'node src/cli.mjs code --write --target=en' : 'npm run code:write'}`;
      if (!json) fail(message);
      return { ok: false, errors: [message] };
    }
    const index = readJson(paths.codeAsmIndex);
    const context = sourceContext(target);
    const result = validateCodeAsmIndex(index, context);
    const errors = [...result.errors];
    if (!context.codeIndex) errors.push(`${label} code index is missing: ${paths.codeIndex}`);
    if (!context.entryPoints) errors.push(`Entry-point table is missing: ${paths.entryPoints}`);
    const warnings = result.warnings;
    if (json) {
      printJson({ ok: errors.length === 0, errors, warnings, summary: index.summary });
    } else {
      heading(`Code ASM check: ${label}`);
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
    if (!paths.spec.idPattern.test(entryId)) {
      const message = `--entry needs a code-asm entry id such as ${target}-b00-8003, got "${entryFlag}".`;
      if (!json) fail(message);
      return { ok: false, errors: [message] };
    }
  }

  let loaded;
  try {
    loaded = loadTarget(target, flags);
  } catch (error) {
    if (error.code !== 'ROM_MISSING') throw error;
    if (!json) blocked(error.message);
    return { ok: false, blocked: true, errors: [error.message] };
  }
  const validation = validateTarget(loaded);
  if (!validation.ok) {
    if (json) printJson({ ok: false, errors: validation.errors });
    else {
      heading(`Code ASM: ${label}`);
      for (const error of validation.errors) fail(error);
    }
    return { ok: false, errors: validation.errors };
  }

  const codeIndex = readJson(paths.codeIndex);
  const entryPoints = readJson(paths.entryPoints);
  const index = decodeCodeAsm(loaded.data, codeIndex, entryPoints, {
    rom: { path: loaded.path, size: loaded.size, sha256: loaded.sha256 }
  });
  const checkResult = validateCodeAsmIndex(index, { codeIndex, entryPoints });
  if (checkResult.errors.length) {
    if (json) printJson({ ok: false, errors: checkResult.errors });
    else {
      heading(`Code ASM: ${label}`);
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
  if (write) writeJson(paths.codeAsmIndex, index);
  if (asm) {
    asmPath = typeof asm === 'string' && asm.length > 0 ? asm : paths.codeAsmDump;
    writeText(asmPath, renderCodeAsm(index, loaded.data));
  }

  if (json) {
    printJson({
      ok: true,
      summary: index.summary,
      written: write ? paths.codeAsmIndex : null,
      asm: asmPath
    });
  } else {
    heading(`Code ASM: ${label}`);
    for (const [key, value] of summaryLines(index)) kv(key, value);
    if (write) info(`Wrote ${paths.codeAsmIndex}.`);
    if (asmPath) info(`Wrote ${asmPath}.`);
    ok(`${label} code index decoded and validated.`);
  }
  return { ok: true, index, written: write ? paths.codeAsmIndex : null, asm: asmPath };
}

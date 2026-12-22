import { join } from 'node:path';
import { boolFlag, exists, readJson, targetDir } from '../lib/io.mjs';
import { loadTarget, validateTarget } from '../lib/rom.mjs';
import {
  GAIA_EXTRACT_STATE_FILE,
  countGaiaExtractionFiles,
  extractGaia,
  gaiaExtractDir,
  gaiaRebuildPath,
  gaiaSupportsTarget,
  loadGaiaCore,
  readExtractState,
  rebuildGaia,
  verifyGaiaExtraction
} from '../engines/gaia.mjs';
import { blocked, heading, info, kv, ok, printJson, warn } from '../lib/report.mjs';

function pinnedSha256(target) {
  const config = readJson(join(targetDir(target), 'config.json'));
  const hashes = config?.rom?.knownSha256 ?? [];
  return hashes[0] ? String(hashes[0]).toLowerCase() : null;
}

function blockUnsupportedTarget(target, results, json) {
  const message = `Gaia engine supports the JP target only (requested ${target}).`;
  results.push({ target, status: 'blocked', engine: 'gaia', error: message });
  if (!json) blocked(message);
}

export async function runGaiaExtract(targets, flags = {}) {
  const json = boolFlag(flags, 'json');
  const silent = boolFlag(flags, 'silent');
  const results = [];
  let okAll = true;
  let anyBlocked = false;

  for (const target of targets) {
    if (!json) heading(`Extract (Gaia): ${target.toUpperCase()}`);
    if (!gaiaSupportsTarget(target)) {
      anyBlocked = true;
      blockUnsupportedTarget(target, results, json);
      continue;
    }

    let loaded;
    try {
      loaded = loadTarget(target, flags);
    } catch (error) {
      if (error.code !== 'ROM_MISSING') throw error;
      anyBlocked = true;
      results.push({ target, status: 'blocked', engine: 'gaia', error: error.message, details: error.details });
      if (!json) {
        blocked(error.message);
        info('Run preflight for the expected path and size. Extraction never downloads a ROM.');
      }
      continue;
    }

    const validation = validateTarget(loaded);
    if (!validation.ok) {
      okAll = false;
      results.push({ target, status: 'failed', engine: 'gaia', validation });
      if (!json) {
        for (const error of validation.errors) warn(error);
      }
      continue;
    }

    const outDir = flags.out ? String(flags.out) : gaiaExtractDir(target);
    const mode = boolFlag(flags, 'linetracking') ? 'tagged' : 'plain';
    try {
      const core = await loadGaiaCore();
      const report = await extractGaia(core, {
        romPath: loaded.path,
        outDir,
        target,
        mode,
        source: {
          path: loaded.path,
          size: loaded.size,
          sha256: loaded.sha256,
          crc32: loaded.crc32
        }
      });
      results.push({
        target,
        status: 'ok',
        engine: 'gaia',
        outDir: report.outDir,
        mode: report.mode,
        files: report.files,
        source: report.source,
        stateFile: join(report.outDir, GAIA_EXTRACT_STATE_FILE)
      });
      if (!json) {
        kv('Output', report.outDir);
        kv('Files', report.files);
        kv('Mode', report.mode);
        kv('SHA-256', report.source.sha256);
        kv('CRC32', report.source.crc32);
        ok(`${target.toUpperCase()} extracted with Gaia.`);
      }
    } catch (error) {
      okAll = false;
      results.push({ target, status: 'failed', engine: 'gaia', error: error.message, code: error.code });
      if (!json) {
        warn(error.message);
        if (error.code === 'GAIA_CORE_MISSING') info('Run: npm install');
      }
    }
  }

  if (json && !silent) printJson({ ok: okAll, blocked: anyBlocked, results });
  return { ok: okAll, blocked: anyBlocked, results };
}

export async function runGaiaRebuild(targets, flags = {}) {
  const json = boolFlag(flags, 'json');
  const silent = boolFlag(flags, 'silent');
  const results = [];
  let okAll = true;
  let anyBlocked = false;

  for (const target of targets) {
    if (!json) heading(`Rebuild (Gaia): ${target.toUpperCase()}`);
    if (!gaiaSupportsTarget(target)) {
      anyBlocked = true;
      blockUnsupportedTarget(target, results, json);
      continue;
    }

    if (boolFlag(flags, 'with-copier-header')) {
      const message = '--with-copier-header is not supported with --engine=gaia.';
      okAll = false;
      results.push({ target, status: 'failed', engine: 'gaia', code: 'UNSUPPORTED_FLAG', error: message });
      if (!json) warn(message);
      continue;
    }

    const inDir = flags.in ? String(flags.in) : gaiaExtractDir(target);
    if (!exists(inDir)) {
      anyBlocked = true;
      const message = `No Gaia extraction at ${inDir}.`;
      results.push({ target, status: 'blocked', engine: 'gaia', error: message });
      if (!json) {
        blocked(message);
        info(`Run: node src/cli.mjs extract --engine=gaia --target=${target}`);
      }
      continue;
    }

    let state;
    try {
      state = readExtractState(inDir);
    } catch (error) {
      okAll = false;
      results.push({ target, status: 'failed', engine: 'gaia', code: error.code, error: error.message });
      if (!json) warn(error.message);
      continue;
    }

    if (state && state.status !== 'complete') {
      const message = `Gaia extraction at ${inDir} is incomplete (${GAIA_EXTRACT_STATE_FILE} says "${state.status}"). Extract it again.`;
      okAll = false;
      results.push({ target, status: 'failed', engine: 'gaia', code: 'EXTRACT_INCOMPLETE', error: message });
      if (!json) warn(message);
      continue;
    }
    if (countGaiaExtractionFiles(inDir) === 0) {
      anyBlocked = true;
      const message = `No Gaia extraction files at ${inDir}.`;
      results.push({ target, status: 'blocked', engine: 'gaia', error: message });
      if (!json) blocked(message);
      continue;
    }
    if (!state && !json) {
      warn(`No ${GAIA_EXTRACT_STATE_FILE} at ${inDir}; completeness is not checked.`);
    }

    const outPath = flags.out ? String(flags.out) : gaiaRebuildPath(target);
    const expectedSha256 = pinnedSha256(target);
    const allowModified = boolFlag(flags, 'allow-modified');
    try {
      const core = await loadGaiaCore();
      const report = await rebuildGaia(core, {
        inDir,
        outPath,
        target,
        expectedSha256,
        allowModified
      });
      results.push({
        target,
        status: 'ok',
        engine: 'gaia',
        inDir,
        outPath: report.outPath,
        size: report.size,
        sha256: report.sha256,
        sourceSha256: report.sourceSha256,
        byteIdentical: report.byteIdentical,
        modified: report.modified === true,
        fileCount: report.fileCount
      });
      if (!json) {
        kv('Input', inDir);
        kv('Output', report.outPath);
        kv('Files', report.fileCount ?? 'unknown');
        kv('SHA-256', report.sha256);
        kv('Source', report.sourceSha256 ?? 'unverified');
        if (report.byteIdentical) ok('Byte-identical to the pinned source ROM.');
        else if (report.modified) warn('Modified rebuild written; SHA-256 differs from the pinned source.');
        else warn('Output hash differs from the pinned source.');
      }
      if (report.byteIdentical === false && !allowModified) okAll = false;
    } catch (error) {
      okAll = false;
      results.push({ target, status: 'failed', engine: 'gaia', error: error.message, code: error.code });
      if (!json) {
        warn(error.message);
        if (error.code === 'GAIA_CORE_MISSING') info('Run: npm install');
      }
    }
  }

  if (json && !silent) printJson({ ok: okAll, blocked: anyBlocked, results });
  return { ok: okAll, blocked: anyBlocked, results };
}

export function runGaiaVerify(targets, flags = {}) {
  const json = boolFlag(flags, 'json');
  const silent = boolFlag(flags, 'silent');
  const results = [];
  let okAll = true;
  let anyBlocked = false;

  for (const target of targets) {
    if (!json) heading(`Verify (Gaia): ${target.toUpperCase()}`);
    if (!gaiaSupportsTarget(target)) {
      anyBlocked = true;
      blockUnsupportedTarget(target, results, json);
      continue;
    }

    const inDir = flags.in ? String(flags.in) : gaiaExtractDir(target);
    if (!exists(inDir)) {
      anyBlocked = true;
      const message = `No Gaia extraction at ${inDir}.`;
      results.push({ target, status: 'blocked', engine: 'gaia', error: message });
      if (!json) blocked(message);
      continue;
    }

    let state;
    try {
      state = readExtractState(inDir);
    } catch (error) {
      okAll = false;
      results.push({ target, status: 'failed', engine: 'gaia', code: error.code, error: error.message });
      if (!json) warn(error.message);
      continue;
    }

    const outPath = flags.out ? String(flags.out) : gaiaRebuildPath(target);
    const expectedSha256 = state?.source?.sha256 ?? pinnedSha256(target);
    const report = verifyGaiaExtraction({ inDir, outPath, expectedSha256 });
    results.push({ target, status: report.ok ? 'ok' : 'failed', engine: 'gaia', ...report });
    if (!report.ok) okAll = false;

    if (!json) {
      for (const warning of report.extraction.warnings) warn(warning);
      for (const error of report.extraction.errors) warn(error);
      kv('Extraction', inDir);
      kv('Files checked', report.extraction.files);
      kv('State', report.extraction.marker ? (report.extraction.state?.status ?? 'present') : 'no marker');
      if (report.rebuilt) {
        kv('Rebuilt', report.rebuilt.path);
        kv('Rebuilt SHA-256', report.rebuilt.sha256);
        kv('Source SHA-256', expectedSha256 ?? 'unverified');
      } else {
        info(`No Gaia rebuilt ROM at ${outPath}; extraction marker only.`);
      }
      if (report.ok) ok(`${target.toUpperCase()} verified (Gaia).`);
      else warn(`${target.toUpperCase()} verification failed (Gaia).`);
    }
  }

  if (json && !silent) printJson({ ok: okAll, blocked: anyBlocked, results });
  return { ok: okAll, blocked: anyBlocked, results };
}

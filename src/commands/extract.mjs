import { join } from 'node:path';
import { exists, PATHS, boolFlag } from '../lib/io.mjs';
import { buildRegions, loadRegionSpec, regionStats } from '../lib/regions.mjs';
import { loadTarget, validateTarget } from '../lib/rom.mjs';
import { extractTo } from '../lib/pipeline.mjs';
import { blocked, heading, info, kv, ok, printJson, warn } from '../lib/report.mjs';

export function runExtract(targets, flags = {}) {
  const json = boolFlag(flags, 'json');
  const silent = boolFlag(flags, 'silent');
  const results = [];
  let okAll = true;
  let anyBlocked = false;

  for (const target of targets) {
    if (!json) heading(`Extract: ${target.toUpperCase()}`);
    let loaded;
    try {
      loaded = loadTarget(target, flags);
    } catch (error) {
      if (error.code !== 'ROM_MISSING') throw error;
      anyBlocked = true;
      results.push({ target, status: 'blocked', error: error.message, details: error.details });
      if (!json) {
        blocked(error.message);
        info('Run preflight for the expected path and size. Extraction never downloads a ROM.');
      }
      continue;
    }

    const validation = validateTarget(loaded);
    if (!validation.ok) {
      okAll = false;
      results.push({ target, status: 'failed', validation });
      if (!json) {
        for (const error of validation.errors) warn(error);
      }
      continue;
    }

    const spec = loadRegionSpec(target);
    const regions = buildRegions(loaded.size, spec);
    const outDir = flags.out ? String(flags.out) : join(PATHS.extracted, target);
    const manifest = extractTo(loaded, regions, outDir);
    const stats = regionStats(regions, loaded.size);
    results.push({ target, status: 'ok', outDir, stats, manifest });
    if (!json) {
      kv('Output', outDir);
      kv('Regions', `${stats.regionCount} (${stats.mappedPercent}% mapped)`);
      kv('SHA-256', manifest.source.sha256);
      kv('CRC32', manifest.source.crc32);
      if (stats.mappedPercent < 100) {
        info(`${(100 - stats.mappedPercent).toFixed(2)}% of the ROM is still declared unmapped mapping debt.`);
      }
      ok(`${target.toUpperCase()} extracted.`);
    }
  }

  if (json && !silent) printJson({ ok: okAll, blocked: anyBlocked, results });
  return { ok: okAll, blocked: anyBlocked, results };
}

export function detectExtraction(target) {
  return exists(join(PATHS.extracted, target, 'rom.json'));
}

import { join } from 'node:path';
import { exists, PATHS, boolFlag, ensureDir } from '../lib/io.mjs';
import { rebuildFrom } from '../lib/pipeline.mjs';
import { blocked, heading, info, kv, ok, printJson, warn } from '../lib/report.mjs';

export function runRebuild(targets, flags = {}) {
  const json = boolFlag(flags, 'json');
  const silent = boolFlag(flags, 'silent');
  const results = [];
  let okAll = true;
  let anyBlocked = false;

  for (const target of targets) {
    if (!json) heading(`Rebuild: ${target.toUpperCase()}`);
    const inDir = flags.in ? String(flags.in) : join(PATHS.extracted, target);
    if (!exists(join(inDir, 'rom.json'))) {
      anyBlocked = true;
      results.push({ target, status: 'blocked', error: `No extraction at ${inDir}.` });
      if (!json) {
        blocked(`No extraction at ${inDir}.`);
        info(`Run: npm run extract:${target}`);
      }
      continue;
    }

    const outPath = flags.out
      ? String(flags.out)
      : join(PATHS.rebuilt, target, `${target}-vanilla.sfc`);
    ensureDir(join(outPath, '..'));

    try {
      const report = rebuildFrom(inDir, outPath, {
        withCopierHeader: boolFlag(flags, 'with-copier-header')
      });
      results.push({ target, status: 'ok', ...report });
      if (!json) {
        kv('Input', inDir);
        kv('Output', outPath);
        kv('Regions', report.regionCount);
        kv('SHA-256', report.sha256);
        kv('Source', report.sourceSha256);
        if (report.byteIdentical) ok('Byte-identical to the source ROM.');
        else warn('Output hash differs from the source.');
      }
      if (!report.byteIdentical) okAll = false;
    } catch (error) {
      okAll = false;
      results.push({ target, status: 'failed', error: error.message, code: error.code });
      if (!json) warn(error.message);
    }
  }

  if (json && !silent) printJson({ ok: okAll, blocked: anyBlocked, results });
  return { ok: okAll, blocked: anyBlocked, results };
}

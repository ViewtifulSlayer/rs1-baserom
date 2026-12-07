import { join } from 'node:path';
import { exists, PATHS, boolFlag, readFileSync, sha256 } from '../lib/io.mjs';
import { readManifest, verifyExtraction } from '../lib/pipeline.mjs';
import { blocked, heading, info, kv, ok, printJson, warn } from '../lib/report.mjs';

export function runVerify(targets, flags = {}) {
  const json = boolFlag(flags, 'json');
  const silent = boolFlag(flags, 'silent');
  const results = [];
  let okAll = true;
  let anyBlocked = false;

  for (const target of targets) {
    if (!json) heading(`Verify: ${target.toUpperCase()}`);
    const inDir = flags.in ? String(flags.in) : join(PATHS.extracted, target);
    if (!exists(join(inDir, 'rom.json'))) {
      anyBlocked = true;
      results.push({ target, status: 'blocked', error: `No extraction at ${inDir}.` });
      if (!json) blocked(`No extraction at ${inDir}.`);
      continue;
    }

    const extraction = verifyExtraction(inDir);
    const manifest = readManifest(inDir);
    const rebuiltPath = flags.out
      ? String(flags.out)
      : join(PATHS.rebuilt, target, `${target}-vanilla.sfc`);

    let rebuilt = null;
    if (exists(rebuiltPath)) {
      const data = readFileSync(rebuiltPath);
      rebuilt = {
        path: rebuiltPath,
        size: data.length,
        sha256: sha256(data),
        matchesSource: sha256(data) === manifest.source.sha256
      };
      if (!rebuilt.matchesSource) okAll = false;
    }

    if (!extraction.ok) okAll = false;
    results.push({ target, status: extraction.ok && (!rebuilt || rebuilt.matchesSource) ? 'ok' : 'failed', extraction, rebuilt });

    if (!json) {
      kv('Extraction', inDir);
      kv('Regions checked', extraction.regions.length);
      kv('Region hashes', extraction.ok ? 'all match' : 'mismatch');
      if (rebuilt) {
        kv('Rebuilt', rebuilt.path);
        kv('Rebuilt SHA-256', rebuilt.sha256);
        kv('Source SHA-256', manifest.source.sha256);
      } else {
        info(`No rebuilt ROM at ${rebuiltPath}; region hashes only.`);
      }
      if (extraction.ok && (!rebuilt || rebuilt.matchesSource)) ok(`${target.toUpperCase()} verified.`);
      else warn(`${target.toUpperCase()} verification failed.`);
    }
  }

  if (json && !silent) printJson({ ok: okAll, blocked: anyBlocked, results });
  return { ok: okAll, blocked: anyBlocked, results };
}

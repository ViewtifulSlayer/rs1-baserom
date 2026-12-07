import { join } from 'node:path';
import { boolFlag, exists, PATHS, readJson, writeJson } from '../lib/io.mjs';
import { buildTigerIndex, checkTigerIndex } from '../lib/tigers.mjs';
import { fail, heading, kv, ok, printJson, warn } from '../lib/report.mjs';

export function runTigers(flags = {}) {
  const json = boolFlag(flags, 'json');
  const indexPath = join(PATHS.references, 'tigers', 'index.json');

  if (boolFlag(flags, 'check')) {
    if (!exists(indexPath)) {
      const message = 'Tiger manifest is missing. Run: npm run index:tigers';
      if (json) printJson({ ok: false, error: message });
      else fail(message);
      return { ok: false, errors: [message] };
    }
    const index = readJson(indexPath);
    const check = checkTigerIndex(index);
    if (json) printJson({ ok: check.ok, errors: check.errors, warnings: check.warnings, index });
    else {
      heading("Tiger's Nest manifest check");
      kv('Pages', index.pageCount);
      kv('Data pages', index.dataPageCount);
      kv('Capture candidates', index.deepExtractCount);
      kv('Rights', index.rights?.holder ?? 'missing');
      for (const warning of check.warnings) warn(warning);
      for (const error of check.errors) warn(error);
      if (check.ok) ok('Manifest is complete and internally consistent.');
    }
    return { ok: check.ok, ...check, index };
  }

  const index = buildTigerIndex();
  writeJson(indexPath, index);
  const check = checkTigerIndex(index);

  if (json) {
    printJson({ ok: check.ok, indexPath, index, errors: check.errors, warnings: check.warnings });
    return { ok: check.ok, index };
  }

  heading("Tiger's Nest manifest");
  kv('Output', indexPath);
  kv('Pages', `${index.pageCount} (expected ${index.expectedPageCount})`);
  kv('Data pages', index.dataPageCount);
  kv('Capture candidates', index.deepExtractCount);
  kv('Text cached', index.textCachedCount);
  kv('Rights', index.rights?.holder ?? 'missing');
  for (const [category, count] of Object.entries(index.categories).sort()) kv(category, count);
  for (const warning of check.warnings) warn(warning);
  for (const error of check.errors) warn(error);
  if (check.ok) ok('All 98 pages manifested.');
  return { ok: check.ok, index };
}

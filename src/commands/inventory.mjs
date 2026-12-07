import { join } from 'node:path';
import { boolFlag, PATHS, readJson } from '../lib/io.mjs';
import { heading, kv, ok, printJson, warn } from '../lib/report.mjs';

export function runInventory(flags = {}) {
  const json = boolFlag(flags, 'json');
  const inventory = readJson(join(PATHS.references, 'patches', 'inventory.json'));
  let entries = inventory.entries;

  if (flags.tier) entries = entries.filter((entry) => String(entry.tier) === String(flags.tier));
  if (flags.status) entries = entries.filter((entry) => entry.evidenceStatus === flags.status);
  if (flags.decision) entries = entries.filter((entry) => entry.decision === flags.decision);
  if (flags.category) entries = entries.filter((entry) => entry.category === flags.category);

  const counts = {
    total: entries.length,
    byTier: {},
    byStatus: {},
    byDecision: {}
  };
  for (const entry of entries) {
    counts.byTier[String(entry.tier)] = (counts.byTier[String(entry.tier)] ?? 0) + 1;
    counts.byStatus[entry.evidenceStatus] = (counts.byStatus[entry.evidenceStatus] ?? 0) + 1;
    counts.byDecision[entry.decision] = (counts.byDecision[entry.decision] ?? 0) + 1;
  }

  if (json) {
    printJson({ counts, entries });
    return { ok: true, counts, entries };
  }

  heading('Patch and claim inventory');
  kv('Entries', counts.total);
  kv('By tier', Object.entries(counts.byTier).sort().map(([tier, count]) => `T${tier}:${count}`).join(' '));
  kv('By status', Object.entries(counts.byStatus).sort().map(([status, count]) => `${status}:${count}`).join(' '));
  kv('By decision', Object.entries(counts.byDecision).sort().map(([decision, count]) => `${decision}:${count}`).join(' '));

  const contradicted = entries.filter((entry) => entry.evidenceStatus === 'contradicted');
  if (contradicted.length) {
    warn(`${contradicted.length} contradicted claims are parked and must not ship as restored content:`);
    for (const entry of contradicted) console.log(`  - ${entry.id}`);
  }
  ok('Inventory loaded.');
  return { ok: true, counts, entries };
}

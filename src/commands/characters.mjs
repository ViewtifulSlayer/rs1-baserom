import { join } from 'node:path';
import { boolFlag, parseNumber, PATHS, writeJson } from '../lib/io.mjs';
import { discoverCharacterTable, dumpCharacterTable, loadLocator, loadSeed } from '../lib/characters.mjs';
import { loadTarget, validateTarget } from '../lib/rom.mjs';
import { blocked, heading, info, kv, ok, printJson, warn } from '../lib/report.mjs';

function manualLocator(base, flags) {
  if (!flags.offset && !flags.stride) return base;
  const tableOffset = flags.offset ? parseNumber(String(flags.offset), 'offset') : base.tableOffset;
  const stride = flags.stride ? parseNumber(String(flags.stride), 'stride') : base.stride;
  const hpOffset = flags['hp-offset'] ? parseNumber(String(flags['hp-offset']), 'hp-offset') : (base.hpOffset ?? 0);
  return {
    ...base,
    status: 'confirmed',
    tableOffset,
    stride,
    hpOffset,
    confidence: 1,
    confirmedBy: ['manual CLI override'],
    notes: [...(base.notes ?? []), 'Locator supplied on the command line; confirm it against two known records before committing.']
  };
}

export function runCharacters(subcommand, targets, flags = {}) {
  const json = boolFlag(flags, 'json');
  const silent = boolFlag(flags, 'silent');
  if (!['discover', 'dump'].includes(subcommand)) {
    const error = `Unknown characters subcommand "${subcommand}". Use discover or dump.`;
    if (!json) warn(error);
    return { ok: false, blocked: false, errors: [error] };
  }

  const results = [];
  let okAll = true;
  let anyBlocked = false;

  for (const target of targets) {
    if (!json) heading(`Characters ${subcommand}: ${target.toUpperCase()}`);
    let loaded;
    try {
      loaded = loadTarget(target, flags);
    } catch (error) {
      if (error.code !== 'ROM_MISSING') throw error;
      anyBlocked = true;
      results.push({ target, status: 'blocked', error: error.message });
      if (!json) blocked(error.message);
      continue;
    }

    const validation = validateTarget(loaded);
    if (!validation.ok) {
      okAll = false;
      results.push({ target, status: 'failed', errors: validation.errors });
      if (!json) for (const error of validation.errors) warn(error);
      continue;
    }

    const seed = loadSeed();
    const baseLocator = loadLocator(target);
    const locator = manualLocator(baseLocator, flags);

    try {
      const discovery = discoverCharacterTable(loaded.data, seed);
      const discoveryPath = join(PATHS.artifacts, `characters-discovery-${target}.json`);
      writeJson(discoveryPath, { schemaVersion: 1, target, generatedAt: new Date().toISOString(), ...discovery });
      const top = discovery.candidates[0] ?? null;

      if (!json) {
        kv('Candidates', discovery.candidates.length);
        if (subcommand === 'discover') {
          if (top) {
            kv('Best', `table ${top.tableStartHex}, stride ${top.stride}, HP offset ${top.hpOffset}, ${top.matches}/${top.expected} matches`);
            kv('Confidence', top.confidence);
            kv('Layout', top.layout);
          } else {
            warn('No candidate passed the 20/25 HP fingerprint.');
          }
        }
        kv('Discovery file', discoveryPath);
      }

      if (subcommand === 'discover') {
        results.push({ target, status: 'ok', candidates: discovery.candidates, path: discoveryPath });
        if (!json) info('Discovery is not a confirmation. Dump only after a second field agrees.');
        continue;
      }

      const dump = dumpCharacterTable(loaded.data, seed, locator, discovery);
      const dumpPath = join(PATHS.artifacts, `characters-${target}.json`);
      writeJson(dumpPath, dump);
      results.push({ target, status: 'ok', table: dump.table, path: dumpPath });

      if (!json) {
        kv('Table', `${dump.table.offsetHex}-${dump.table.endOffsetHex}, stride ${dump.table.stride}, layout ${dump.table.layout}`);
        kv('Confidence', dump.table.confidence);
        kv('Slots', `${dump.table.populatedCount} populated, ${dump.table.blankCount} blank, ${dump.table.unusedCount} unused, ${dump.table.unmappedCount} unmapped`);
        kv('Records', `${dump.records.length} (${dump.table.seedRecordCount} from seed)`);
        const decoded = dump.records.filter((record) => record.hpMatchesSeed).length;
        kv('HP matches seed', `${decoded}/${dump.records.filter((record) => Number.isInteger(record.hp)).length}`);
        kv('Dump', dumpPath);
        info(dump.caveat);
        ok(`${target.toUpperCase()} character dump written.`);
      }
    } catch (error) {
      okAll = false;
      results.push({ target, status: 'failed', error: error.message, code: error.code });
      if (!json) warn(error.message);
    }
  }

  if (json && !silent) printJson({ ok: okAll, blocked: anyBlocked, results });
  return { ok: okAll, blocked: anyBlocked, results };
}

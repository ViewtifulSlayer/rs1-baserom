import { join } from 'node:path';
import {
  PATHS, boolFlag, readJson, readText, targetDir, writeText
} from '../lib/io.mjs';
import { buildRegions, loadRegionSpec, regionStats } from '../lib/regions.mjs';
import { fail, heading, ok, printJson } from '../lib/report.mjs';

const README = join(PATHS.root, 'README.md');
const START = '<!-- progress:start -->';
const END = '<!-- progress:end -->';
const BANK_SIZE = 0x8000;

export function commas(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function percent(part, total) {
  if (!total) return '0';
  const value = (part / total) * 100;
  const digits = value < 5 ? 2 : 1;
  return value.toFixed(digits).replace(/\.?0+$/, '');
}

const BAR_CELLS = 10;
const BAR_EIGHTHS = ['', '▏', '▎', '▍', '▌', '▋', '▊', '▉'];

// Any nonzero coverage gets at least one eighth-block so tiny values stay visible.
export function bar(part, total, cells = BAR_CELLS) {
  const empty = '░'.repeat(cells);
  if (!total || part <= 0) return empty;
  const eighths = Math.min(cells * 8, Math.max(1, Math.round((part / total) * cells * 8)));
  const full = Math.floor(eighths / 8);
  const rest = eighths % 8;
  const used = full + (rest ? 1 : 0);
  return `${'█'.repeat(full)}${BAR_EIGHTHS[rest]}${'░'.repeat(cells - used)}`;
}

export function bodyCoverage(entries, bank) {
  const ranges = [];
  for (const entry of entries) {
    if (entry.bank !== bank) continue;
    if (!Array.isArray(entry.body) || entry.body.length !== 2) continue;
    const start = Math.max(Number.parseInt(entry.body[0], 16), 0x8000);
    const end = Math.min(Number.parseInt(entry.body[1], 16), 0x10000);
    if (end > start) ranges.push([start, end]);
  }
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let total = 0;
  let current = null;
  for (const [start, end] of ranges) {
    if (!current) {
      current = [start, end];
    } else if (start <= current[1]) {
      current[1] = Math.max(current[1], end);
    } else {
      total += current[1] - current[0];
      current = [start, end];
    }
  }
  if (current) total += current[1] - current[0];
  return total;
}

function roundTripFamilies(text) {
  return (text.families ?? []).filter((family) => (
    family.roundTrip === true
    && family.proof
    && family.proof.match === true
    && family.proof.sourceSha256
    && family.proof.sourceSha256 === family.proof.encodedSha256
  ));
}

function collectTarget(target) {
  const dir = targetDir(target);
  const config = readJson(join(dir, 'config.json'));
  const size = config.rom?.expectedSize;
  if (!size) throw new Error(`${target}: config.json has no rom.expectedSize.`);

  const regions = buildRegions(size, loadRegionSpec(target));
  const region = regionStats(regions, size);
  const code = readJson(join(dir, 'code', 'index.json'));
  const ram = readJson(join(dir, 'ram-map.json'));
  const tables = readJson(join(dir, 'tables', 'index.json'));
  const text = readJson(join(dir, 'text.json'));

  const entries = code.entries ?? [];
  const routines = code.summary?.routines ?? entries.length;
  const routinesConfirmed = code.summary?.confirmed
    ?? entries.filter((entry) => entry.evidenceStatus === 'confirmed').length;
  const bankRows = (code.banks ?? []).map((bank) => ({
    bank: bank.bank,
    routines: bank.routines ?? 0,
    bodyBytes: bodyCoverage(entries, bank.bank)
  })).sort((a, b) => a.bank - b.bank);
  const routineRows = bankRows.filter((bank) => bank.routines > 0);
  const routineBytes = routineRows.reduce((sum, bank) => sum + bank.bodyBytes, 0);
  const banks = bankRows.length;
  const totalBanks = Math.ceil(size / BANK_SIZE);
  const callSites = code.summary?.callSites ?? 0;
  const unresolved = code.summary?.unresolved ?? 0;
  const ramEntries = (ram.entries ?? []).length;
  const ramConfirmed = (ram.entries ?? []).filter((entry) => entry.evidenceStatus === 'confirmed').length;
  const ramDebt = (ram.mappingDebt ?? []).length;
  const tableEntries = (tables.entries ?? []).length;
  const characterEntry = (tables.entries ?? []).find((entry) => entry.id === 'character-table');
  const characterSlots = characterEntry?.record?.count ?? null;
  const families = (text.families ?? []).length;
  const familiesRoundTrip = roundTripFamilies(text).length;

  const namedBytes = (region.byStatus.mapped ?? 0) + (region.byStatus.partial ?? 0);
  return {
    size,
    namedBytes,
    mappedBytes: region.mappedBytes,
    banks,
    totalBanks,
    bankRows,
    routineBanks: routineRows.length,
    routineBytes,
    routines,
    routinesConfirmed,
    callSites,
    unresolved,
    ramEntries,
    ramConfirmed,
    ramDebt,
    tableEntries,
    characterSlots,
    families,
    familiesRoundTrip
  };
}

export function collectProgress() {
  return { jp: collectTarget('jp'), en: collectTarget('en') };
}

function row(axis, jp, en, basis) {
  return `| ${axis} | ${jp} | ${en} | ${basis} |`;
}

function renderBankTable(metrics) {
  const { jp, en } = metrics;
  const lookup = (target) => new Map(target.bankRows.map((row) => [row.bank, row]));
  const jpBanks = lookup(jp);
  const enBanks = lookup(en);
  const banks = [...new Set([...jpBanks.keys(), ...enBanks.keys()])]
    .filter((bank) => (jpBanks.get(bank)?.routines ?? 0) > 0 || (enBanks.get(bank)?.routines ?? 0) > 0)
    .sort((a, b) => a - b);

  const cell = (row, field) => {
    if (!row) return '-';
    if (field === 'routines') return String(row.routines);
    if (field === 'body') return commas(row.bodyBytes);
    return `${percent(row.bodyBytes, BANK_SIZE)}% ${bar(row.bodyBytes, BANK_SIZE)}`;
  };

  const lines = [
    'Per-bank routine-body coverage (denominator: one 32 KiB bank; a dash means no row in that target; banks 18 and 25 carry no routines):',
    '',
    '| Bank | JP routines | JP body bytes | JP coverage | EN routines | EN body bytes | EN coverage |',
    '|---|---|---|---|---|---|---|'
  ];
  for (const bank of banks) {
    const label = `0x${bank.toString(16).toUpperCase().padStart(2, '0')}`;
    const jpRow = jpBanks.get(bank);
    const enRow = enBanks.get(bank);
    lines.push(`| ${label} | ${cell(jpRow, 'routines')} | ${cell(jpRow, 'body')} | ${cell(jpRow, 'coverage')} | ${cell(enRow, 'routines')} | ${cell(enRow, 'body')} | ${cell(enRow, 'coverage')} |`);
  }
  return lines.join('\n');
}

export function renderProgressTable(metrics) {
  const { jp, en } = metrics;
  const main = [
    '| Axis | JP | EN | Measured against |',
    '|---|---|---|---|',
    row(
      'ROM bytes inside a named region',
      `${percent(jp.namedBytes, jp.size)}% (${commas(jp.namedBytes)} / ${commas(jp.size)})`,
      `${percent(en.namedBytes, en.size)}% (${commas(en.namedBytes)} / ${commas(en.size)})`,
      'every ROM byte; the rest is unmapped bank debt'
    ),
    row(
      'Bytes fully mapped, not partial',
      `${percent(jp.mappedBytes, jp.size)}% (${commas(jp.mappedBytes)})`,
      `${percent(en.mappedBytes, en.size)}% (${commas(en.mappedBytes)})`,
      'every ROM byte; code spans are named but partial'
    ),
    row(
      'Code banks inventoried',
      `${percent(jp.banks, jp.totalBanks)}% (${jp.banks} / ${jp.totalBanks})`,
      `${percent(en.banks, en.totalBanks)}% (${en.banks} / ${en.totalBanks})`,
      'LoROM banks of 32 KiB'
    ),
    row(
      'Routine-body coverage, banks with routines',
      `${percent(jp.routineBytes, jp.routineBanks * BANK_SIZE)}% (${commas(jp.routineBytes)} / ${commas(jp.routineBanks * BANK_SIZE)})`,
      `${percent(en.routineBytes, en.routineBanks * BANK_SIZE)}% (${commas(en.routineBytes)} / ${commas(en.routineBanks * BANK_SIZE)})`,
      'union of routine bodies over banks that have routines'
    ),
    row(
      'Call sites resolved',
      `${percent(jp.callSites - jp.unresolved, jp.callSites)}% (${commas(jp.callSites - jp.unresolved)} / ${commas(jp.callSites)})`,
      `${percent(en.callSites - en.unresolved, en.callSites)}% (${commas(en.callSites - en.unresolved)} / ${commas(en.callSites)})`,
      'sites inside inventoried banks only'
    ),
    row(
      'RAM map entries confirmed',
      `${percent(jp.ramConfirmed, jp.ramEntries)}% (${jp.ramConfirmed} / ${jp.ramEntries})`,
      `${percent(en.ramConfirmed, en.ramEntries)}% (${en.ramConfirmed} / ${en.ramEntries})`,
      'entries in that ROM\'s RAM map'
    ),
    row(
      'Registered data tables',
      `${jp.tableEntries}`,
      `${en.tableEntries}`,
      'the table registry; the true table count is unknown'
    ),
    row(
      'Text families round-tripping',
      `${jp.familiesRoundTrip} / ${jp.families}`,
      `${en.familiesRoundTrip} / ${en.families}`,
      'families with matching round-trip hashes'
    )
  ].join('\n');
  return `${main}\n\n${renderBankTable(metrics)}`;
}

export function replaceProgressBlock(text, table) {
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`README.md needs ${START} and ${END} around the progress table.`);
  }
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const body = table.split('\n').join(eol);
  return `${text.slice(0, start + START.length)}${eol}${body}${eol}${text.slice(end)}`;
}

export function runProgress(flags = {}, readmePath = README) {
  const json = boolFlag(flags, 'json');
  const write = boolFlag(flags, 'write');
  const check = boolFlag(flags, 'check');
  const silent = boolFlag(flags, 'silent');
  const announceOk = (text) => { if (!silent) ok(text); };
  const announceFail = (text) => { if (!silent) fail(text); };
  if (write && check) {
    announceFail('Use either --write or --check, not both.');
    return { ok: false, errors: ['--write and --check are mutually exclusive'] };
  }

  let metrics;
  try {
    metrics = collectProgress();
  } catch (error) {
    announceFail(error.message);
    return { ok: false, errors: [error.message] };
  }
  const table = renderProgressTable(metrics);

  if (json) {
    if (!silent) printJson({ table, metrics });
    return { ok: true, table, metrics };
  }

  if (write || check) {
    const text = readText(readmePath);
    const next = replaceProgressBlock(text, table);
    if (check) {
      if (text === next) {
        announceOk('README progress table is current.');
        return { ok: true, current: true, table, metrics };
      }
      announceFail('README progress table is stale. Run npm run progress.');
      return { ok: false, current: false, table, metrics };
    }
    writeText(readmePath, next);
    announceOk('README progress table updated.');
    return { ok: true, written: true, table, metrics };
  }

  if (!silent) {
    heading('Progress');
    console.log(table);
  }
  return { ok: true, table, metrics };
}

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

function commas(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function percent(part, total) {
  if (!total) return '0';
  const value = (part / total) * 100;
  const digits = value < 5 ? 2 : 1;
  return value.toFixed(digits).replace(/\.?0+$/, '');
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

  const banks = (code.banks ?? []).length;
  const totalBanks = Math.ceil(size / BANK_SIZE);
  const callSites = code.summary?.callSites ?? 0;
  const unresolved = code.summary?.unresolved ?? 0;
  const ramEntries = (ram.entries ?? []).length;
  const ramConfirmed = (ram.entries ?? []).filter((entry) => entry.evidenceStatus === 'confirmed').length;
  const tableEntries = (tables.entries ?? []).length;
  const families = (text.families ?? []).length;
  const familiesRoundTrip = roundTripFamilies(text).length;

  const namedBytes = (region.byStatus.mapped ?? 0) + (region.byStatus.partial ?? 0);
  return {
    size,
    namedBytes,
    mappedBytes: region.mappedBytes,
    banks,
    totalBanks,
    callSites,
    unresolved,
    ramEntries,
    ramConfirmed,
    tableEntries,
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

export function renderProgressTable(metrics) {
  const { jp, en } = metrics;
  return [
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

export function runProgress(flags = {}) {
  const json = boolFlag(flags, 'json');
  const write = boolFlag(flags, 'write');
  const check = boolFlag(flags, 'check');
  if (write && check) {
    fail('Use either --write or --check, not both.');
    return { ok: false, errors: ['--write and --check are mutually exclusive'] };
  }

  let metrics;
  try {
    metrics = collectProgress();
  } catch (error) {
    fail(error.message);
    return { ok: false, errors: [error.message] };
  }
  const table = renderProgressTable(metrics);

  if (json) {
    printJson({ table, metrics });
    return { ok: true, table, metrics };
  }

  if (write || check) {
    const text = readText(README);
    const next = replaceProgressBlock(text, table);
    if (check) {
      if (text === next) {
        ok('README progress table is current.');
        return { ok: true, current: true, table, metrics };
      }
      fail('README progress table is stale. Run npm run progress.');
      return { ok: false, current: false, table, metrics };
    }
    writeText(README, next);
    ok('README progress table updated.');
    return { ok: true, written: true, table, metrics };
  }

  heading('Progress');
  console.log(table);
  return { ok: true, table, metrics };
}

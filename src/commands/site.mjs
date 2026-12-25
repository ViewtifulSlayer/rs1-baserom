import { join } from 'node:path';
import { PATHS, boolFlag, readText, writeText } from '../lib/io.mjs';
import { bar, collectProgress, commas, percent } from './progress.mjs';
import { fail, heading, ok, printJson } from '../lib/report.mjs';

const SITE = join(PATHS.root, 'docs', 'index.html');
const START = '<!-- site-metrics:start -->';
const END = '<!-- site-metrics:end -->';
const BANK_SIZE = 0x8000;

function bankLabel(bank) {
  return `0x${bank.toString(16).toUpperCase().padStart(2, '0')}`;
}

function metricCard(title, jpValue, enValue, note) {
  return [
    '    <article class="metric">',
    `      <h3>${title}</h3>`,
    '      <dl class="metric-values">',
    `        <div><dt>JP</dt><dd>${jpValue}</dd></div>`,
    `        <div><dt>EN</dt><dd>${enValue}</dd></div>`,
    '      </dl>',
    `      <p class="metric-note">${note}</p>`,
    '    </article>'
  ].join('\n');
}

function bankLine(tag, row) {
  if (!row || row.routines < 1) {
    return `        <div class="bank-line bank-empty"><span class="bank-tag">${tag}</span><span class="bank-pct">—</span></div>`;
  }
  return `        <div class="bank-line"><span class="bank-tag">${tag}</span><span class="bar" aria-hidden="true">${bar(row.bodyBytes, BANK_SIZE)}</span><span class="bank-pct">${percent(row.bodyBytes, BANK_SIZE)}%</span></div>`;
}

export function renderSiteMetrics(metrics) {
  const { jp, en } = metrics;
  const characterSlots = jp.characterSlots ?? en.characterSlots;
  const characterNote = characterSlots === null || characterSlots === undefined
    ? 'Character'
    : `Character (${commas(characterSlots)} slots)`;
  const cards = [
    metricCard(
      'Indexed routines',
      commas(jp.routines),
      commas(en.routines),
      `${commas(jp.routinesConfirmed)} JP / ${commas(en.routinesConfirmed)} EN confirmed; EN banks are transferred where byte-identical, with the 775 byte-identical partial-bank bodies, reviewed differing bodies, continuation entries and 98 independently decoded entries layered on top.`
    ),
    metricCard(
      'Call sites resolved',
      `${percent(jp.callSites - jp.unresolved, jp.callSites)}%`,
      `${percent(en.callSites - en.unresolved, en.callSites)}%`,
      `${commas(jp.callSites)} JP / ${commas(en.callSites)} EN sites; unresolved: ${commas(jp.unresolved)} JP / ${commas(en.unresolved)} EN.`
    ),
    metricCard(
      'RAM map confirmed',
      `${jp.ramConfirmed} / ${jp.ramEntries}`,
      `${en.ramConfirmed} / ${en.ramEntries}`,
      `${jp.ramDebt} JP / ${en.ramDebt} EN mapping-debt rows remain.`
    ),
    metricCard(
      'Registered tables',
      String(jp.tableEntries),
      String(en.tableEntries),
      `${characterNote}, monster names, item/technique/location, town blocks, country/town symbols; JP adds technique names, template names, area names, the command-pool boundary table and the bank-$1E display-object tables.`
    ),
    metricCard(
      'Text families round-tripping',
      `${jp.familiesRoundTrip} / ${jp.families}`,
      `${en.familiesRoundTrip} / ${en.families}`,
      'Monster, item and town; JP adds technique, template and area names. Each proof compares source and encoded hashes.'
    ),
    metricCard(
      'ROM bytes named',
      `${percent(jp.namedBytes, jp.size)}%`,
      `${percent(en.namedBytes, en.size)}%`,
      `Fully mapped: ${percent(jp.mappedBytes, jp.size)}% JP / ${percent(en.mappedBytes, en.size)}% EN. The rest is bank debt, not a completion estimate.`
    )
  ].join('\n');

  const jpBanks = new Map(jp.bankRows.map((row) => [row.bank, row]));
  const enBanks = new Map(en.bankRows.map((row) => [row.bank, row]));
  const banks = [...new Set([...jpBanks.keys(), ...enBanks.keys()])]
    .filter((bank) => (jpBanks.get(bank)?.routines ?? 0) > 0 || (enBanks.get(bank)?.routines ?? 0) > 0)
    .sort((a, b) => a - b);

  const rows = banks.map((bank) => [
    '    <div class="bank-row">',
    `      <span class="bank-name">${bankLabel(bank)}</span>`,
    '      <div class="bank-lines">',
    bankLine('JP', jpBanks.get(bank)),
    bankLine('EN', enBanks.get(bank)),
    '      </div>',
    '    </div>'
  ].join('\n')).join('\n');

  return `  <div class="metric-grid">\n${cards}\n  </div>\n  <div class="bank-chart" role="group" aria-label="Per-bank routine-body coverage">\n${rows}\n  </div>`;
}

export function replaceSiteBlock(text, block) {
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`The site page needs ${START} and ${END} around the metrics block.`);
  }
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const body = block.split('\n').join(eol);
  return `${text.slice(0, start + START.length)}${eol}${body}${eol}${text.slice(end)}`;
}

export function runSite(flags = {}, sitePath = SITE) {
  const json = boolFlag(flags, 'json');
  const write = boolFlag(flags, 'write');
  const check = boolFlag(flags, 'check');
  const silent = boolFlag(flags, 'silent');
  const label = sitePath === SITE ? 'docs/index.html' : sitePath;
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
  const block = renderSiteMetrics(metrics);

  if (json) {
    if (!silent) printJson({ metrics, block });
    return { ok: true, block, metrics };
  }

  if (write || check) {
    const text = readText(sitePath);
    const next = replaceSiteBlock(text, block);
    if (check) {
      if (text === next) {
        announceOk(`${label} metrics are current.`);
        return { ok: true, current: true, block, metrics };
      }
      announceFail(`${label} metrics are stale. Run npm run site.`);
      return { ok: false, current: false, block, metrics };
    }
    writeText(sitePath, next);
    announceOk(`${label} metrics updated.`);
    return { ok: true, written: true, block, metrics };
  }

  if (!silent) {
    heading('Site metrics');
    console.log(block);
  }
  return { ok: true, block, metrics };
}

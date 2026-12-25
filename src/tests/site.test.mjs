import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { collectProgress, commas, percent } from '../commands/progress.mjs';
import { renderSiteMetrics, replaceSiteBlock, runSite } from '../commands/site.mjs';
import { PATHS } from '../lib/io.mjs';

const CLI = join(PATHS.src, 'cli.mjs');
const START = '<!-- site-metrics:start -->';
const END = '<!-- site-metrics:end -->';
const EOL = '\r\n';
const WORD_NUMBERS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10
};

function wordCount(html, pattern, label) {
  const match = html.match(pattern);
  assert.ok(match, `${label} is missing from docs/index.html`);
  const value = WORD_NUMBERS[match[1].toLowerCase()];
  assert.equal(typeof value, 'number', `${label} count must be a small number word, got "${match[1]}"`);
  return value;
}

function runCli(args) {
  return spawnSync(process.execPath, [CLI, 'site', ...args], {
    cwd: PATHS.root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' }
  });
}

function currentBody() {
  const block = renderSiteMetrics(collectProgress()).split('\n').join(EOL);
  return ['<!doctype html>', '<html>', '<body>', START, block, END, '</body>', '</html>', ''].join(EOL);
}

const STALE = ['<!doctype html>', '<html>', '<body>', START, '<p>stale</p>', END, '</body>', '</html>', ''].join(EOL);

function withTempPage(body, run) {
  const dir = mkdtempSync(join(tmpdir(), 'rs1-site-'));
  try {
    const file = join(dir, 'index.html');
    writeFileSync(file, body);
    return run(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('site metrics render the cards, both targets and the bank chart', () => {
  const metrics = collectProgress();
  const html = renderSiteMetrics(metrics);

  for (const title of [
    'Indexed routines',
    'Call sites resolved',
    'RAM map confirmed',
    'Registered tables',
    'Text families round-tripping',
    'ROM bytes named'
  ]) {
    assert.match(html, new RegExp(`<h3>${title}</h3>`));
  }
  assert.match(html, /class="metric-grid"/);
  assert.equal((html.match(/class="metric"/g) ?? []).length, 6);
  assert.match(html, new RegExp(`Character \\(${metrics.jp.characterSlots} slots\\)`));
  assert.match(html, new RegExp(`<dt>JP</dt><dd>${commas(metrics.jp.routines)}</dd>`));
  assert.match(html, new RegExp(`<dt>EN</dt><dd>${commas(metrics.en.routines)}</dd>`));
  for (const bank of ['0x00', '0x01', '0x02', '0x03', '0x04', '0x09', '0x20']) {
    assert.match(html, new RegExp(`<span class="bank-name">${bank}<\\/span>`));
  }
  const bank2 = metrics.jp.bankRows.find((row) => row.bank === 2);
  assert.ok(html.includes(`${percent(bank2.bodyBytes, 0x8000)}%`));
  assert.match(html, /class="bar" aria-hidden="true"/);
  assert.equal((html.match(/bank-empty/g) ?? []).length, 1);
  const sparse = JSON.parse(JSON.stringify(metrics));
  sparse.en.bankRows = sparse.en.bankRows.filter((row) => row.bank !== 1);
  assert.match(renderSiteMetrics(sparse), /bank-empty/);
});

test('landing-page family and proof counts match collectProgress()', () => {
  const metrics = collectProgress();
  const html = readFileSync(join(PATHS.root, 'docs', 'index.html'), 'utf8');
  const jpFamilies = wordCount(html, /<h3>([A-Za-z]+) JP, [A-Za-z]+ EN, byte for byte<\/h3>/, 'Text card JP families');
  const enFamilies = wordCount(html, /<h3>[A-Za-z]+ JP, ([A-Za-z]+) EN, byte for byte<\/h3>/, 'Text card EN families');
  assert.equal(jpFamilies, metrics.jp.families);
  assert.equal(enFamilies, metrics.en.families);
  assert.equal(metrics.jp.families, metrics.jp.familiesRoundTrip);
  assert.equal(metrics.en.families, metrics.en.familiesRoundTrip);

  const proofs = wordCount(html, /All ([A-Za-z]+) proofs match\./, 'Text card proofs');
  assert.equal(proofs, metrics.jp.familiesRoundTrip + metrics.en.familiesRoundTrip);
});

test('replaceSiteBlock preserves the surrounding page and its CRLF newlines', () => {
  const page = currentBody();
  const next = replaceSiteBlock(page, '<p>new</p>');
  assert.match(next, /<!doctype html>/);
  assert.match(next, /<p>new<\/p>/);
  assert.match(next, /<\/html>/);
  assert.doesNotMatch(next, /(?<!\r)\n/);
});

test('replaceSiteBlock rejects a page without markers', () => {
  assert.throws(
    () => replaceSiteBlock('<html></html>', '<p>x</p>'),
    /site-metrics:start/
  );
});

test('runSite --check reports a stale block and leaves the file untouched', () => {
  withTempPage(STALE, (file) => {
    const result = runSite({ check: true, silent: true }, file);
    assert.equal(result.ok, false);
    assert.equal(result.current, false);
    assert.equal(readFileSync(file, 'utf8'), STALE);
  });
});

test('runSite --write repairs the block and --check then passes', () => {
  const expected = currentBody();
  withTempPage(STALE, (file) => {
    const write = runSite({ write: true, silent: true }, file);
    assert.equal(write.ok, true);
    assert.equal(write.written, true);
    assert.equal(readFileSync(file, 'utf8'), expected);

    const check = runSite({ check: true, silent: true }, file);
    assert.equal(check.ok, true);
    assert.equal(check.current, true);
  });
});

test('site --check exits 1 on a stale page and names the fix', () => {
  withTempPage(STALE, (file) => {
    const result = runCli(['--check', `--out=${file}`]);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /FAIL\s+.*metrics are stale\./);
    assert.match(result.stdout, /npm run site/);
    assert.equal(readFileSync(file, 'utf8'), STALE);
  });
});

test('site --write repairs a stale page and exits 0', () => {
  const expected = currentBody();
  withTempPage(STALE, (file) => {
    const result = runCli(['--write', `--out=${file}`]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /OK\s+.*metrics updated\./);
    assert.equal(readFileSync(file, 'utf8'), expected);
  });
});

test('site rejects an --out flag with no path', () => {
  for (const flag of ['--out', '--out=']) {
    const result = runCli(['--check', flag]);
    assert.equal(result.status, 1, flag);
    assert.match(result.stdout, /FAIL\s+--out needs a path: --out=<path>\./, flag);
    assert.doesNotMatch(result.stdout, /Unhandled error/, flag);
  }
});

test('site --check --write exits 1 and leaves the page untouched', () => {
  withTempPage(STALE, (file) => {
    const result = runCli(['--check', '--write', `--out=${file}`]);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /FAIL\s+Use either --write or --check, not both\./);
    assert.equal(readFileSync(file, 'utf8'), STALE);
  });
});

import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { PATHS } from '../lib/io.mjs';
import {
  bar, bodyCoverage, collectProgress, commas, percent, replaceProgressBlock, renderProgressTable, runProgress
} from '../commands/progress.mjs';

const START = '<!-- progress:start -->';
const END = '<!-- progress:end -->';
const TABLE = '| Axis | JP |\n|---|---|\n| Routine bodies | 36 |';

function makeTarget(overrides = {}) {
  return {
    size: 0,
    namedBytes: 0,
    mappedBytes: 0,
    banks: 0,
    totalBanks: 1,
    bankRows: [],
    routineBanks: 0,
    routineBytes: 0,
    callSites: 0,
    unresolved: 0,
    ramEntries: 0,
    ramConfirmed: 0,
    tableEntries: 0,
    families: 0,
    familiesRoundTrip: 0,
    ...overrides
  };
}

const NUMBER_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20
};

const TENS_WORDS = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90
};

function numberWord(value, label) {
  const text = value.toLowerCase();
  if (typeof NUMBER_WORDS[text] === 'number') return NUMBER_WORDS[text];
  const parts = text.split('-');
  if (parts.length === 2 && typeof TENS_WORDS[parts[0]] === 'number' && typeof NUMBER_WORDS[parts[1]] === 'number' && NUMBER_WORDS[parts[1]] < 10) {
    return TENS_WORDS[parts[0]] + NUMBER_WORDS[parts[1]];
  }
  assert.fail(`${label} count must be a small number word, got "${value}"`);
}

function runbookSection(runbook, startHeading, endHeading, label) {
  const start = runbook.indexOf(startHeading);
  const end = runbook.indexOf(endHeading, start);
  assert.ok(start !== -1 && end > start, `RUNBOOK ${label} section is missing`);
  return runbook.slice(start, end);
}

test('bodyCoverage counts overlapping routine bodies once', () => {
  const entries = [
    { bank: 0, body: ['0x8000', '0x8010'] },
    { bank: 0, body: ['0x8008', '0x8020'] },
    { bank: 0, body: ['0x9000', '0x9004'] },
    { bank: 1, body: ['0x8000', '0x8004'] }
  ];
  assert.equal(bodyCoverage(entries, 0), 0x24);
});

test('bodyCoverage counts a nested entry once', () => {
  const entries = [
    { bank: 9, body: ['0xC000', '0xC100'] },
    { bank: 9, body: ['0xC040', '0xC050'] }
  ];
  assert.equal(bodyCoverage(entries, 9), 0x100);
});

test('bodyCoverage clips ranges to the 32 KiB bank', () => {
  const entries = [
    { bank: 0, body: ['0x7FF0', '0x8004'] },
    { bank: 0, body: ['0xFFFC', '0x10004'] }
  ];
  assert.equal(bodyCoverage(entries, 0), 8);
});

test('bodyCoverage ignores malformed bodies and other banks', () => {
  const entries = [
    { bank: 0, body: null },
    { bank: 0, body: ['0x8000'] },
    { bank: 1, body: ['0x8000', '0x8010'] }
  ];
  assert.equal(bodyCoverage(entries, 0), 0);
});

test('percent keeps one decimal at five percent and above', () => {
  assert.equal(percent(135175, 1048576), '12.9');
  assert.equal(percent(8, 32), '25');
  assert.equal(percent(1522, 1522), '100');
  assert.equal(percent(11, 60), '18.3');
});

test('percent keeps two decimals below five percent', () => {
  assert.equal(percent(12304, 1048576), '1.17');
  assert.equal(percent(143, 32768), '0.44');
  assert.equal(percent(3, 32768), '0.01');
});

test('percent switches precision at the five percent boundary', () => {
  assert.equal(percent(1, 20), '5');
  assert.equal(percent(499, 10000), '4.99');
});

test('percent keeps a zero denominator at zero', () => {
  assert.equal(percent(0, 0), '0');
});

test('commas groups thousands', () => {
  assert.equal(commas(1048576), '1,048,576');
  assert.equal(commas(8725), '8,725');
  assert.equal(commas(0), '0');
});

test('bar fills ten cells and floors positive coverage to one sliver', () => {
  assert.equal(bar(0, 100), '░'.repeat(10));
  assert.equal(bar(100, 100), '█'.repeat(10));
  assert.equal(bar(50, 100), `${'█'.repeat(5)}${'░'.repeat(5)}`);
  assert.equal(bar(1, 10000), `▏${'░'.repeat(9)}`);
  assert.equal(bar(266, 1000), `██▋${'░'.repeat(7)}`);
});

test('bar renders the requested number of cells', () => {
  for (const [part, total] of [[0, 1], [1, 3], [999, 1000], [1, 1000000]]) {
    assert.equal([...bar(part, total)].length, 10);
    assert.equal([...bar(part, total, 24)].length, 24);
  }
});

test('bar treats a zero denominator as empty', () => {
  assert.equal(bar(5, 0), '░'.repeat(10));
});

test('progress table emits per-bank rows and dashes missing targets', () => {
  const table = renderProgressTable({
    jp: makeTarget({
      bankRows: [
        { bank: 0, routines: 182, bodyBytes: 8725 },
        { bank: 1, routines: 213, bodyBytes: 28024 },
        { bank: 18, routines: 0, bodyBytes: 0 }
      ],
      routineBanks: 2,
      routineBytes: 36749
    }),
    en: makeTarget({
      bankRows: [
        { bank: 0, routines: 4, bodyBytes: 143 },
        { bank: 2, routines: 201, bodyBytes: 12851 }
      ],
      routineBanks: 2,
      routineBytes: 12994
    })
  });
  assert.ok(table.includes('Per-bank routine-body coverage'));
  assert.ok(table.includes('banks 18 and 25 carry no routines'));
  assert.ok(table.includes('| 0x00 | 182 | 8,725 | 26.6% ██▋░░░░░░░ | 4 | 143 | 0.44% ▏░░░░░░░░░ |'));
  assert.ok(table.includes('| 0x01 | 213 | 28,024 | 85.5% ████████▌░ | - | - | - |'));
  assert.ok(table.includes('| 0x02 | - | - | - | 201 | 12,851 | 39.2% ███▉░░░░░░ |'));
  assert.ok(!table.includes('| 0x12 |'));
  assert.ok(!table.includes('| 0x19 |'));

  const [main, banks] = table.split('Per-bank routine-body coverage');
  for (const line of main.split('\n').filter((line) => line.startsWith('|'))) {
    assert.equal(line.split('|').length, 6);
  }
  for (const line of banks.split('\n').filter((line) => line.startsWith('|'))) {
    assert.equal(line.split('|').length, 9);
  }
  const bankRows = banks.split('\n').filter((line) => line.startsWith('|')).slice(2);
  for (const line of bankRows) {
    const cells = line.split('|').map((cell) => cell.trim());
    for (const index of [4, 7]) {
      if (cells[index] === '-') continue;
      const [, glyphs] = cells[index].split(' ');
      assert.equal([...glyphs].length, 10, line);
    }
  }
});

test('runProgress --check rejects a stale temporary README and --write repairs it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rs1-progress-'));
  try {
    const file = join(dir, 'README.md');
    // The real README is CRLF; the check must not report it stale on line endings alone.
    const eol = '\r\n';
    const table = renderProgressTable(collectProgress()).split('\n').join(eol);
    const current = ['# Title', '', START, table, END, '', 'After', ''].join(eol);
    const stale = ['# Title', '', START, '| Axis | JP |', '|---|---|', '| stale | 0 |', END, '', 'After', ''].join(eol);

    writeFileSync(file, stale);
    const staleResult = runProgress({ check: true, silent: true }, file);
    assert.equal(staleResult.ok, false);
    assert.equal(staleResult.current, false);

    writeFileSync(file, current);
    const currentResult = runProgress({ check: true, silent: true }, file);
    assert.equal(currentResult.ok, true);
    assert.equal(currentResult.current, true);

    writeFileSync(file, stale);
    const writeResult = runProgress({ write: true, silent: true }, file);
    assert.equal(writeResult.ok, true);
    assert.equal(writeResult.written, true);
    assert.equal(readFileSync(file, 'utf8'), current);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('replaceProgressBlock keeps the surrounding README text', () => {
  const before = `# Title\n\n${START}\nold table\n${END}\n\nAfter\n`;
  const out = replaceProgressBlock(before, TABLE);
  assert.equal(out, `# Title\n\n${START}\n${TABLE}\n${END}\n\nAfter\n`);
});

test('replaceProgressBlock preserves CRLF line endings', () => {
  const before = `# Title\r\n\r\n${START}\r\nold table\r\n${END}\r\n\r\nAfter\r\n`;
  const out = replaceProgressBlock(before, TABLE);
  assert.equal(out, `# Title\r\n\r\n${START}\r\n${TABLE.split('\n').join('\r\n')}\r\n${END}\r\n\r\nAfter\r\n`);
  assert.ok(!out.replace(/\r\n/g, '').includes('\n'));
});

test('replaceProgressBlock refuses a README without markers', () => {
  assert.throws(() => replaceProgressBlock('# Title\n', TABLE), /needs/);
});

test('replaceProgressBlock refuses reversed markers', () => {
  assert.throws(() => replaceProgressBlock(`${END}\n${START}\n`, TABLE), /needs/);
});

test('RUNBOOK 4.6 summary counts match collectProgress()', () => {
  const runbook = readFileSync(join(PATHS.root, 'RUNBOOK.md'), 'utf8');
  const section = runbookSection(runbook, '### 4.6 Data map: ROM, RAM and tables', '\n## 5.', '4.6');
  const metrics = collectProgress();
  const count = (pattern, label) => {
    const match = section.match(pattern);
    assert.ok(match, `RUNBOOK 4.6 ${label} summary is missing`);
    return numberWord(match[1], `RUNBOOK 4.6 ${label}`);
  };

  assert.match(section, /Current totals are generated in the README progress table/);
  const tables = section.match(/([A-Za-z-]+) JP and ([A-Za-z-]+) EN tables are registered/);
  assert.ok(tables, 'RUNBOOK 4.6 tables-per-target summary is missing');
  assert.equal(numberWord(tables[1], 'RUNBOOK 4.6 JP tables'), metrics.jp.tableEntries);
  assert.equal(numberWord(tables[2], 'RUNBOOK 4.6 EN tables'), metrics.en.tableEntries);

  const families = section.match(/([A-Za-z-]+) JP and ([A-Za-z-]+) EN text families round-trip byte-identically/);
  assert.ok(families, 'RUNBOOK 4.6 text-family summary is missing');
  assert.equal(numberWord(families[1], 'RUNBOOK 4.6 JP families'), metrics.jp.families);
  assert.equal(numberWord(families[2], 'RUNBOOK 4.6 EN families'), metrics.en.families);
  assert.equal(numberWord(families[1], 'RUNBOOK 4.6 JP families'), metrics.jp.familiesRoundTrip);
  assert.equal(numberWord(families[2], 'RUNBOOK 4.6 EN families'), metrics.en.familiesRoundTrip);
});

test('RUNBOOK 12 and 13 family counts match collectProgress()', () => {
  const runbook = readFileSync(join(PATHS.root, 'RUNBOOK.md'), 'utf8');
  const metrics = collectProgress();
  const totalFamilies = metrics.jp.families + metrics.en.families;
  const totalRoundTrip = metrics.jp.familiesRoundTrip + metrics.en.familiesRoundTrip;
  const targets = [metrics.jp, metrics.en];

  const decisions = runbookSection(runbook, '## 12. Open decisions', '\n## 13. First work sessions', '12');
  const decision = decisions.match(/([A-Za-z]+) families\s+round-trip \(([A-Za-z]+) JP, ([A-Za-z]+) EN\)/);
  assert.ok(decision, 'RUNBOOK 12 family summary is missing');
  const decisionTotal = numberWord(decision[1], 'RUNBOOK 12 total family');
  assert.equal(decisionTotal, totalFamilies);
  assert.equal(decisionTotal, totalRoundTrip);
  assert.deepEqual(
    [numberWord(decision[2], 'RUNBOOK 12 JP family'), numberWord(decision[3], 'RUNBOOK 12 EN family')],
    [metrics.jp.families, metrics.en.families]
  );
  for (const target of targets) assert.equal(target.families, target.familiesRoundTrip);

  const sessions = runbookSection(runbook, '## 13. First work sessions', '\n## 14. Definition of done', '13');
  const session = sessions.match(/([A-Za-z]+) families\s+across both targets \(([A-Za-z]+) JP, ([A-Za-z]+) EN\)/);
  assert.ok(session, 'RUNBOOK 13 family summary is missing');
  const sessionTotal = numberWord(session[1], 'RUNBOOK 13 total family');
  assert.equal(sessionTotal, totalFamilies);
  assert.equal(sessionTotal, totalRoundTrip);
  assert.deepEqual(
    [numberWord(session[2], 'RUNBOOK 13 JP family'), numberWord(session[3], 'RUNBOOK 13 EN family')],
    [metrics.jp.families, metrics.en.families]
  );
  for (const target of targets) assert.equal(target.families, target.familiesRoundTrip);
});

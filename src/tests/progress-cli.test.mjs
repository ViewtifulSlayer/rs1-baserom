import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { collectProgress, renderProgressTable } from '../commands/progress.mjs';
import { PATHS } from '../lib/io.mjs';

const CLI = join(PATHS.src, 'cli.mjs');
const START = '<!-- progress:start -->';
const END = '<!-- progress:end -->';
const EOL = '\r\n';

function runCli(args) {
  return spawnSync(process.execPath, [CLI, 'progress', ...args], {
    cwd: PATHS.root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' }
  });
}

function withTempReadme(body, run) {
  const dir = mkdtempSync(join(tmpdir(), 'rs1-progress-cli-'));
  try {
    const file = join(dir, 'README.md');
    writeFileSync(file, body);
    return run(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function currentBody() {
  const table = renderProgressTable(collectProgress()).split('\n').join(EOL);
  return ['# Title', '', START, table, END, '', 'After', ''].join(EOL);
}

const STALE = ['# Title', '', START, '| Axis | JP |', '|---|---|', '| stale | 0 |', END, '', 'After', ''].join(EOL);

test('progress --check exits 1 on a stale README and names the fix', () => {
  withTempReadme(STALE, (file) => {
    const result = runCli(['--check', `--readme=${file}`]);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /FAIL\s+README progress table is stale\./);
    assert.match(result.stdout, /npm run progress/);
    assert.equal(readFileSync(file, 'utf8'), STALE);
  });
});

test('progress --check exits 0 on a current README', () => {
  withTempReadme(currentBody(), (file) => {
    const result = runCli(['--check', `--readme=${file}`]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /OK\s+README progress table is current\./);
  });
});

test('progress --write repairs a stale README and exits 0', () => {
  const expected = currentBody();
  withTempReadme(STALE, (file) => {
    const result = runCli(['--write', `--readme=${file}`]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /OK\s+README progress table updated\./);
    assert.equal(readFileSync(file, 'utf8'), expected);
  });
});

test('progress rejects a --readme flag with no path', () => {
  for (const flag of ['--readme', '--readme=']) {
    const result = runCli(['--check', flag]);
    assert.equal(result.status, 1, flag);
    assert.match(result.stdout, /FAIL\s+--readme needs a path: --readme=<path>\./, flag);
    assert.doesNotMatch(result.stdout, /Unhandled error/, flag);
  }
});

test('progress --check --write exits 1 and leaves the README untouched', () => {
  withTempReadme(STALE, (file) => {
    const result = runCli(['--check', '--write', `--readme=${file}`]);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /FAIL\s+Use either --write or --check, not both\./);
    assert.equal(readFileSync(file, 'utf8'), STALE);
  });
});

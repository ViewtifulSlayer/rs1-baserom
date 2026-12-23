#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

// Inputs read by collectProgress() plus the generated files it checks.
const TARGETS = ['jp', 'en'];
const WATCHED = [
  'README.md',
  'docs/index.html',
  ...TARGETS.flatMap((target) => [
    `data/${target}/config.json`,
    `data/${target}/regions.json`,
    `data/${target}/code/index.json`,
    `data/${target}/ram-map.json`,
    `data/${target}/tables/index.json`,
    `data/${target}/text.json`
  ])
];
const WATCHED_SET = new Set(WATCHED);

function run(command, args, options = {}) {
  return spawnSync(command, args, {
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' },
    ...options
  });
}

function fail(message) {
  process.stderr.write(`progress-guard: ${message}\n`);
  process.exit(1);
}

function splitNul(text) {
  return (text ?? '').split('\0').filter(Boolean);
}

const top = run('git', ['rev-parse', '--show-toplevel']);
if (top.status !== 0) fail('not inside a git working tree.');
const root = top.stdout.trim();

const staged = run('git', ['diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR'], { cwd: root });
if (staged.status !== 0) fail(staged.stderr.trim() || 'git diff --cached failed.');
const touched = splitNul(staged.stdout).filter((path) => WATCHED_SET.has(path));
if (touched.length === 0) process.exit(0);

// The checks below read the working tree, so any partially staged progress file
// could make the working tree pass while the commit itself is inconsistent.
const unstaged = run('git', ['diff', '--name-only', '-z', '--', ...WATCHED], { cwd: root });
if (unstaged.status !== 0) fail(unstaged.stderr.trim() || 'git diff failed.');
const dirty = splitNul(unstaged.stdout);
if (dirty.length > 0) {
  fail([
    'progress inputs/outputs have unstaged changes:',
    ...dirty.map((path) => `  ${path}`),
    'Stage all progress files together, or restore them, before committing.'
  ].join('\n'));
}

for (const [label, command] of [
  ['README progress table', 'progress'],
  ['site metrics', 'site']
]) {
  const result = run(process.execPath, ['src/cli.mjs', command, '--check'], { cwd: root });
  if (result.status !== 0) {
    const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
    fail([
      `${label} check failed; README/docs progress tables must match the code index before committing.`,
      output,
      'Run `npm run progress && npm run site`, then stage README.md, docs/index.html, and the code index together.'
    ].filter(Boolean).join('\n'));
  }
}

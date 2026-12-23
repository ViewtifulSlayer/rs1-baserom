import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join, relative, resolve, sep } from 'node:path';
import test from 'node:test';
import { GAIA_ROOT } from '../engines/gaia.mjs';
import { PATHS, targetDir } from '../lib/io.mjs';

const SCAN_ROOTS = [
  'src',
  'tools',
  'docs',
  'modules',
  '.github',
  'package.json',
  'README.md',
  'RUNBOOK.md',
  'NOTICE.md'
];
const SKIP_DIRS = new Set(['bin', 'build', 'dist', 'node_modules', 'obj']);
const SKIP_EXTENSIONS = new Set([
  '.bin', '.dll', '.exe', '.gif', '.ico', '.jpeg', '.jpg', '.mss', '.pdb',
  '.pdf', '.png', '.srm', '.sfc', '.so', '.ttf', '.woff', '.woff2', '.zip'
]);
const SELF = 'src/tests/layout.test.mjs';
const SEPARATOR = String.raw`[\/\\]`;
const DATA_PATH = new RegExp(
  String.raw`(?<![A-Za-z0-9_.-])data${SEPARATOR}[A-Za-z0-9_.%$<>{}*?+-]+(?:${SEPARATOR}[A-Za-z0-9_.%$<>{}*?+-]+)*`,
  'g'
);
const LEGACY_ANCHOR = new RegExp(
  String.raw`(?<![A-Za-z0-9_.\/\\-])(?:db-(?:common|jp|en)|(?:references|gaia)${SEPARATOR}[A-Za-z0-9_][A-Za-z0-9_.-]*)`,
  'g'
);
const LEGACY_GENERATED_ANCHOR = new RegExp(
  String.raw`(?<![A-Za-z0-9_.\/\\-])(?:\.${SEPARATOR})?(?:extracted|rebuilt|build|artifacts)${SEPARATOR}`,
  'g'
);
const PLACEHOLDER = /[<>{}*?$]/;
const LOCAL_ONLY = /^data\/references\/local(?:\/|$)/;

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) files.push(...walk(full));
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

function scannedFiles() {
  const files = [];
  for (const entry of SCAN_ROOTS) {
    const full = join(PATHS.root, entry);
    if (!existsSync(full)) continue;
    const candidates = extname(entry) ? [full] : walk(full);
    for (const file of candidates) {
      if (SKIP_EXTENSIONS.has(extname(file).toLowerCase())) continue;
      const rel = relative(PATHS.root, file).split(sep).join('/');
      if (rel === SELF) continue;
      files.push({ rel, full: file });
    }
  }
  return files.sort((a, b) => a.rel.localeCompare(b.rel));
}

function scannableLine(line) {
  return line
    .replace(/!?\[[^\]]*\]\(/g, '[](')
    .replace(/\bhttps?:\/\/[^\s"'`<>)\]]+/g, ' ');
}

function pathCandidates(line) {
  const candidates = [];
  const withoutSpacedCode = scannableLine(line).replace(/`([^`]*)`/g, (whole, inner) => {
    const trimmed = inner.trim();
    if ((trimmed.startsWith('data/') || trimmed.startsWith('data\\')) && /\s/.test(trimmed)) {
      candidates.push(trimmed);
      return ' ';
    }
    return whole;
  });
  for (const match of withoutSpacedCode.matchAll(DATA_PATH)) candidates.push(match[0]);
  return candidates;
}

function normalizePath(raw) {
  const trimmed = raw.replace(/[.,;:]+$/, '');
  if (PLACEHOLDER.test(trimmed)) return null;
  let path = trimmed.replaceAll('\\', '/');
  try {
    path = decodeURIComponent(path);
  } catch {
    // Keep the literal text so the failure message points at the original token.
  }
  return path.replace(/\/+$/, '') || path;
}

test('PATHS data anchors resolve under data/', () => {
  const expected = {
    data: 'data',
    dbCommon: 'data/common',
    dbJp: 'data/jp',
    dbEn: 'data/en',
    gaia: 'data/gaia',
    references: 'data/references',
    modules: 'modules',
    src: 'src'
  };

  for (const [key, expectedPath] of Object.entries(expected)) {
    const actual = relative(PATHS.root, PATHS[key]).split(sep).join('/');
    assert.equal(actual, expectedPath, `PATHS.${key} should resolve to ${expectedPath}`);
    assert.ok(existsSync(PATHS[key]), `Missing layout root: ${expectedPath}`);
  }

  assert.equal(targetDir('jp'), PATHS.dbJp);
  assert.equal(targetDir('en'), PATHS.dbEn);
  assert.equal(relative(PATHS.root, GAIA_ROOT).split(sep).join('/'), 'data/gaia');
  assert.ok(existsSync(GAIA_ROOT), 'Missing Gaia data root: data/gaia');
});

test('PATHS generated anchors resolve under work/', () => {
  const expected = {
    work: 'work',
    extracted: 'work/extracted',
    rebuilt: 'work/rebuilt',
    build: 'work/build',
    artifacts: 'work/artifacts'
  };

  for (const [key, expectedPath] of Object.entries(expected)) {
    const actual = relative(PATHS.root, PATHS[key]).split(sep).join('/');
    assert.equal(actual, expectedPath, `PATHS.${key} should resolve to ${expectedPath}`);
  }

  for (const legacyRoot of ['extracted', 'rebuilt', 'build', 'artifacts']) {
    assert.equal(
      existsSync(join(PATHS.root, legacyRoot)),
      false,
      `Legacy generated root should not exist: ${legacyRoot}/`
    );
  }
});

test('source, tests and docs do not use legacy root data anchors', () => {
  const hits = [];

  for (const file of scannedFiles()) {
    const lines = readFileSync(file.full, 'utf8').split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const match of scannableLine(line).matchAll(LEGACY_ANCHOR)) {
        hits.push(`${file.rel}:${index + 1}: ${match[0]}`);
      }
    });
  }

  assert.equal(
    hits.length,
    0,
    ['Legacy root data anchors found:', ...hits].join('\n')
  );
});

test('source, tests and docs do not use legacy generated-root anchors', () => {
  const hits = [];

  for (const file of scannedFiles()) {
    const lines = readFileSync(file.full, 'utf8').split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const match of scannableLine(line).matchAll(LEGACY_GENERATED_ANCHOR)) {
        hits.push(`${file.rel}:${index + 1}: ${match[0]}`);
      }
    });
  }

  assert.equal(
    hits.length,
    0,
    ['Legacy generated-root anchors found:', ...hits].join('\n')
  );
});

test('literal data paths in source, tests and docs exist', () => {
  const missing = [];
  let checked = 0;

  for (const file of scannedFiles()) {
    const lines = readFileSync(file.full, 'utf8').split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const raw of pathCandidates(line)) {
        const path = normalizePath(raw);
        if (!path || LOCAL_ONLY.test(path)) continue;
        checked += 1;
        if (!existsSync(resolve(PATHS.root, path))) {
          missing.push(`${file.rel}:${index + 1}: ${raw} -> ${path}`);
        }
      }
    });
  }

  assert.ok(checked > 0, 'expected source, tests and docs to reference data/ paths');
  assert.equal(
    missing.length,
    0,
    ['Broken data path references found:', ...missing].join('\n')
  );
});

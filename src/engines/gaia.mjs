import { existsSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { inspect } from 'node:util';
import { PATHS, ensureDir, readJson, sha256 } from '../lib/io.mjs';

export const GAIA_ROOT = join(PATHS.root, 'gaia');
export const GAIA_EXTRACT_STATE_FILE = '.extract-state.json';
export const GAIA_TARGETS = ['jp'];

const DB_JSON_FILES = [
  'config',
  'blocks',
  'copdef',
  'files',
  'groups',
  'labels',
  'mnemonics',
  'overrides',
  'rewrites',
  'stringTypes',
  'structs',
  'transforms',
  'fileTypes',
  'types'
];

let corePromise = null;

export function gaiaSupportsTarget(target) {
  return GAIA_TARGETS.includes(target);
}

export function gaiaExtractDir(target) {
  if (!gaiaSupportsTarget(target)) {
    throw new Error(`Gaia engine supports the JP target only (requested ${target}).`);
  }
  return join(PATHS.extracted, 'gaia', target);
}

export function gaiaRebuildPath(target) {
  if (!gaiaSupportsTarget(target)) {
    throw new Error(`Gaia engine supports the JP target only (requested ${target}).`);
  }
  return join(PATHS.rebuilt, 'gaia', target, `${target}-vanilla.sfc`);
}

export async function loadGaiaCore() {
  if (!corePromise) {
    corePromise = import('@gaialabs/core').catch((error) => {
      corePromise = null;
      const wrapped = new Error(`The Gaia engine could not load @gaialabs/core. Run "npm install" first. (${error.message})`);
      wrapped.code = 'GAIA_CORE_MISSING';
      wrapped.cause = error;
      throw wrapped;
    });
  }
  return corePromise;
}

function mergeJsonDirectory(dir) {
  const merged = {};
  if (!existsSync(dir)) return merged;

  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
    Object.assign(merged, readJson(join(dir, entry.name)));
  }
  return merged;
}

export function loadGaiaDb(core, root = GAIA_ROOT) {
  if (!core?.snes || !core?.DbRootUtils) {
    throw new Error('The loaded @gaialabs/core module does not expose the expected snes and DbRootUtils APIs.');
  }

  const jpDir = join(root, 'jp');
  const data = {};
  for (const name of DB_JSON_FILES) {
    const file = join(jpDir, `${name}.json`);
    if (!existsSync(file)) {
      throw new Error(`Missing Gaia project file: ${relative(PATHS.root, file)}`);
    }
    data[name] = readJson(file);
  }

  const notesDir = join(root, 'notes');
  return {
    mnemonics: { ...core.snes.vectors, ...data.mnemonics },
    overrides: data.overrides,
    rewrites: data.rewrites,
    blocks: data.blocks,
    copdef: data.copdef,
    files: data.files,
    groups: data.groups,
    labels: data.labels,
    strings: data.stringTypes,
    structs: data.structs,
    transforms: data.transforms,
    config: data.config,
    fileTypes: data.fileTypes,
    addrModes: core.snes.addressingModes,
    headers: core.snes.headers,
    names: mergeJsonDirectory(join(jpDir, 'names')),
    types: data.types,
    comments: mergeJsonDirectory(join(notesDir, 'comments')),
    blockNotes: mergeJsonDirectory(join(notesDir, 'blockNotes')),
    partNotes: mergeJsonDirectory(join(notesDir, 'partNotes'))
  };
}

async function withCapturedConsole(run) {
  const logs = [];
  const originals = {
    log: console.log,
    warn: console.warn,
    error: console.error,
    info: console.info
  };
  const capture = (...args) => {
    logs.push(args.map((arg) => (typeof arg === 'string' ? arg : inspect(arg, { depth: 4, breakLength: Infinity }))).join(' '));
  };

  console.log = capture;
  console.warn = capture;
  console.error = capture;
  console.info = capture;
  try {
    const value = await run();
    return { value, logs };
  } catch (error) {
    if (error && typeof error === 'object' && !error.coreLogs) error.coreLogs = logs;
    throw error;
  } finally {
    console.log = originals.log;
    console.warn = originals.warn;
    console.error = originals.error;
    console.info = originals.info;
  }
}

function eachFile(dir, visit) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) eachFile(full, visit);
    else if (entry.isFile()) visit(full);
  }
}

export function countGaiaExtractionFiles(dir) {
  let count = 0;
  eachFile(dir, (full) => {
    if (relative(dir, full) !== GAIA_EXTRACT_STATE_FILE) count += 1;
  });
  return count;
}

function statePath(dir) {
  return join(dir, GAIA_EXTRACT_STATE_FILE);
}

export function readExtractState(dir) {
  const file = statePath(dir);
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    const wrapped = new Error(`${file} cannot be read (${error.message}); extract the tree again.`);
    wrapped.code = 'EXTRACT_STATE_INVALID';
    throw wrapped;
  }
}

function writeExtractState(dir, state) {
  ensureDir(dir);
  writeFileSync(statePath(dir), `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}

function sweepStaleFiles(dir, startMs) {
  const stale = [];
  let kept = 0;

  eachFile(dir, (full) => {
    if (relative(dir, full) === GAIA_EXTRACT_STATE_FILE) return;
    if (statSync(full).mtimeMs < startMs) stale.push(full);
    else kept += 1;
  });

  if (kept === 0) {
    throw new Error(`refusing to sweep ${dir}: the extraction wrote no file in this run (${stale.length} older files left untouched)`);
  }
  for (const file of stale) rmSync(file, { force: true, maxRetries: 10, retryDelay: 200 });

  return {
    removed: stale.map((file) => relative(dir, file).split('\\').join('/')),
    kept
  };
}

export async function extractGaia(core, options) {
  const {
    romPath,
    outDir,
    target = 'jp',
    root = GAIA_ROOT,
    mode = 'plain',
    source = null
  } = options;

  if (!gaiaSupportsTarget(target)) {
    throw new Error(`Gaia engine supports the JP target only (requested ${target}).`);
  }

  const started = Date.now();
  const startedAt = new Date(started).toISOString();
  const baseState = {
    schemaVersion: 1,
    engine: 'gaia',
    target,
    status: 'running',
    mode,
    startedAt,
    source
  };
  writeExtractState(outDir, baseState);

  try {
    const dbRoot = core.DbRootUtils.fromGameModule(loadGaiaDb(core, root));
    if (mode === 'tagged') dbRoot.config.emitLineTracking = true;
    if (mode !== 'tagged' && mode !== 'plain') {
      throw new Error(`Unknown Gaia extraction mode "${mode}".`);
    }

    const captured = await withCapturedConsole(async () => {
      ensureDir(outDir);
      await core.DbRootUtils.extractAllContent(dbRoot, romPath, outDir);
    });
    const sweep = sweepStaleFiles(outDir, started);
    const finishedAt = new Date().toISOString();
    const state = {
      ...baseState,
      status: 'complete',
      files: sweep.kept,
      finishedAt
    };
    writeExtractState(outDir, state);

    return {
      outDir: resolve(outDir),
      target,
      mode,
      files: sweep.kept,
      swept: sweep.removed.length,
      source,
      startedAt,
      finishedAt,
      state,
      logs: captured.logs
    };
  } catch (error) {
    if (error && typeof error === 'object' && !error.coreLogs) error.coreLogs = [];
    throw error;
  }
}

export async function rebuildGaia(core, options) {
  const {
    inDir,
    outPath,
    target = 'jp',
    root = GAIA_ROOT,
    expectedSha256 = null,
    allowModified = false
  } = options;

  if (!gaiaSupportsTarget(target)) {
    throw new Error(`Gaia engine supports the JP target only (requested ${target}).`);
  }

  const state = readExtractState(inDir);
  if (state && state.status !== 'complete') {
    const error = new Error(`${basename(resolve(inDir))}/${GAIA_EXTRACT_STATE_FILE} says "${state.status}"; extract the tree again.`);
    error.code = 'EXTRACT_INCOMPLETE';
    throw error;
  }

  ensureDir(dirname(outPath));
  const tmpPath = join(dirname(outPath), `.${basename(outPath)}.${process.pid}.${Date.now()}.tmp`);

  try {
    const dbRoot = core.DbRootUtils.fromGameModule(loadGaiaDb(core, root));
    const captured = await withCapturedConsole(async () => {
      return core.DbRootUtils.rebuildAllContent(dbRoot, [inDir], tmpPath);
    });
    const bytes = Buffer.from(captured.value.romData);
    const digest = sha256(bytes);
    const expected = expectedSha256 ? String(expectedSha256).toLowerCase() : null;
    const modified = expected ? digest !== expected : null;
    if (expected && modified && !allowModified) {
      const error = new Error(`Gaia rebuild hash mismatch: ${digest} != ${expected}. Refusing to replace the output (use --allow-modified to write an edited ROM).`);
      error.code = 'REBUILD_DRIFT';
      throw error;
    }

    renameSync(tmpPath, outPath);
    return {
      outPath: resolve(outPath),
      size: bytes.length,
      sha256: digest,
      sourceSha256: expected,
      byteIdentical: expected ? !modified : null,
      modified,
      fileCount: Array.isArray(captured.value.files) ? captured.value.files.length : null,
      logs: captured.logs
    };
  } finally {
    if (existsSync(tmpPath)) rmSync(tmpPath, { force: true });
  }
}

export function verifyGaiaExtraction(options) {
  const {
    inDir,
    outPath = null,
    expectedSha256 = null
  } = options;

  const warnings = [];
  const errors = [];
  const present = existsSync(inDir);
  const state = present ? readExtractState(inDir) : null;
  const files = present ? countGaiaExtractionFiles(inDir) : 0;
  let extractionOk = present && files > 0;

  if (!present) {
    errors.push(`No Gaia extraction at ${inDir}.`);
  } else {
    if (!state) warnings.push(`No ${GAIA_EXTRACT_STATE_FILE} at ${inDir}; completeness is not checked.`);
    if (state) {
      if (state.status !== 'complete') {
        extractionOk = false;
        errors.push(`${GAIA_EXTRACT_STATE_FILE} says "${state.status}" instead of "complete".`);
      }
      if (Number.isInteger(state.files) && state.files !== files) {
        extractionOk = false;
        errors.push(`Extraction file count changed: ${files} files on disk, ${state.files} in ${GAIA_EXTRACT_STATE_FILE}.`);
      }
    }
    if (files === 0) {
      extractionOk = false;
      errors.push(`No extracted files at ${inDir}.`);
    }
  }

  let rebuilt = null;
  if (outPath && existsSync(outPath)) {
    const data = readFileSync(outPath);
    const digest = sha256(data);
    const expected = expectedSha256 ? String(expectedSha256).toLowerCase() : null;
    rebuilt = {
      path: resolve(outPath),
      size: data.length,
      sha256: digest,
      matchesSource: expected ? digest === expected : null
    };
  }

  return {
    target: 'jp',
    ok: extractionOk && (!rebuilt || rebuilt.matchesSource !== false),
    extraction: {
      ok: extractionOk,
      files,
      marker: Boolean(state),
      state,
      errors,
      warnings
    },
    rebuilt
  };
}

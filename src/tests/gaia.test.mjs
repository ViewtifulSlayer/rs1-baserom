import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { PATHS } from '../lib/io.mjs';
import {
  GAIA_EXTRACT_STATE_FILE,
  gaiaExtractDir,
  gaiaRebuildPath,
  loadGaiaCore,
  loadGaiaDb
} from '../engines/gaia.mjs';
import { runGaiaExtract, runGaiaRebuild, runGaiaVerify } from '../commands/gaia.mjs';

const CLI = join(PATHS.src, 'cli.mjs');
const work = mkdtempSync(join(tmpdir(), 'rs1-gaia-'));
const jpRomPath = join(PATHS.root, 'roms', 'romancing-saga-jp.sfc');
const PINNED_JP_SHA256 = 'c4f6339bc8ca41874cfb2922018da5ff695e9208e00c94e3abfdd7907fa04c8b';

after(() => rmSync(work, { recursive: true, force: true }));

let core = null;
let coreIssue = null;
try {
  core = await loadGaiaCore();
} catch (error) {
  coreIssue = error.message;
}

function gaiaSkip() {
  if (!core) return coreIssue ?? '@gaialabs/core is unavailable';
  if (!existsSync(jpRomPath)) return 'local JP ROM not present';
  return false;
}

function runGaiaCli(args) {
  return spawnSync(process.execPath, [CLI, ...args, '--json'], {
    cwd: PATHS.root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' },
    maxBuffer: 16 * 1024 * 1024
  });
}

test('Gaia defaults use separate engine-scoped output paths', () => {
  assert.equal(gaiaExtractDir('jp'), join(PATHS.extracted, 'gaia', 'jp'));
  assert.equal(gaiaRebuildPath('jp'), join(PATHS.rebuilt, 'gaia', 'jp', 'jp-vanilla.sfc'));
  assert.notEqual(gaiaExtractDir('jp'), join(PATHS.extracted, 'jp'));
  assert.throws(() => gaiaExtractDir('en'), /JP target only/);
  assert.throws(() => gaiaRebuildPath('all'), /JP target only/);
});

test('Gaia engine blocks EN and rejects non-Gaia commands', async () => {
  const result = await runGaiaExtract(['en'], { json: true, silent: true });
  assert.equal(result.blocked, true);
  assert.equal(result.results[0].status, 'blocked');
  assert.match(result.results[0].error, /JP target only/);

  const unsupported = spawnSync(process.execPath, [CLI, 'preflight', '--engine=gaia', '--target=jp'], {
    cwd: PATHS.root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' }
  });
  assert.equal(unsupported.status, 1);
  assert.match(unsupported.stdout, /--engine=gaia is supported only by extract, rebuild and verify/);

  const invalid = spawnSync(process.execPath, [CLI, 'extract', '--engine=bogus', '--target=jp'], {
    cwd: PATHS.root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' }
  });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stdout, /Invalid --engine="bogus"/);
});

test('Gaia rebuild refuses an incomplete extraction marker', async () => {
  const inDir = join(work, 'incomplete');
  mkdirSync(inDir, { recursive: true });
  writeFileSync(join(inDir, 'dummy.asm'), '; placeholder\n');
  writeFileSync(join(inDir, GAIA_EXTRACT_STATE_FILE), JSON.stringify({ status: 'running', mode: 'plain' }));

  const result = await runGaiaRebuild(['jp'], {
    in: inDir,
    out: join(work, 'should-not-exist.sfc'),
    json: true,
    silent: true
  });
  assert.equal(result.ok, false);
  assert.equal(result.results[0].code, 'EXTRACT_INCOMPLETE');
  assert.equal(existsSync(join(work, 'should-not-exist.sfc')), false);
});

test('Gaia project data loads names, blocks and notes', { skip: core ? false : coreIssue }, () => {
  const db = loadGaiaDb(core);
  assert.equal(db.config.memoryMode, 'Lo');
  assert.ok(Object.keys(db.blocks).length > 0);
  assert.ok(Object.keys(db.names).length > 0);
  assert.ok(Object.keys(db.partNotes).length > 0);
  assert.equal(db.fileTypes.Bitmap.extension, 'bin');
});

test('Gaia extract/rebuild/verify round-trips the JP ROM and reassembles edited blocks', { skip: gaiaSkip() }, () => {
  const extracted = join(work, 'extracted');
  const rebuilt = join(work, 'rebuilt', 'jp-vanilla.sfc');

  const extraction = runGaiaCli([
    'extract',
    '--engine=gaia',
    '--target=jp',
    `--rom=${jpRomPath}`,
    `--out=${extracted}`,
    '--linetracking'
  ]);
  assert.equal(extraction.status, 0, extraction.stderr || extraction.stdout);
  const extractedPayload = JSON.parse(extraction.stdout);
  assert.equal(extractedPayload.ok, true);
  assert.equal(extractedPayload.results[0].engine, 'gaia');
  assert.equal(extractedPayload.results[0].mode, 'tagged');
  assert.ok(extractedPayload.results[0].files > 1000);
  const state = JSON.parse(readFileSync(join(extracted, GAIA_EXTRACT_STATE_FILE), 'utf8'));
  assert.equal(state.status, 'complete');
  assert.equal(state.files, extractedPayload.results[0].files);
  assert.equal(state.source.sha256, PINNED_JP_SHA256);
  assert.equal(state.source.crc32, '9684526D');

  const rebuild = runGaiaCli([
    'rebuild',
    '--engine=gaia',
    '--target=jp',
    `--in=${extracted}`,
    `--out=${rebuilt}`
  ]);
  assert.equal(rebuild.status, 0, rebuild.stderr || rebuild.stdout);
  const rebuiltPayload = JSON.parse(rebuild.stdout);
  const rebuiltResult = rebuiltPayload.results[0];
  assert.equal(rebuiltPayload.ok, true);
  assert.equal(rebuiltResult.byteIdentical, true);
  assert.equal(rebuiltResult.sha256, PINNED_JP_SHA256);
  assert.equal(rebuiltResult.sourceSha256, PINNED_JP_SHA256);
  assert.equal(rebuiltResult.size, 1048576);
  assert.ok(rebuiltResult.fileCount > 1000);
  assert.equal(readFileSync(rebuilt).length, 1048576);

  const verify = runGaiaCli([
    'verify',
    '--engine=gaia',
    '--target=jp',
    `--in=${extracted}`,
    `--out=${rebuilt}`
  ]);
  assert.equal(verify.status, 0, verify.stderr || verify.stdout);
  const verifyPayload = JSON.parse(verify.stdout);
  assert.equal(verifyPayload.ok, true);
  assert.equal(verifyPayload.results[0].extraction.ok, true);
  assert.equal(verifyPayload.results[0].rebuilt.matchesSource, true);

  const inProcess = runGaiaVerify(['jp'], { in: extracted, out: rebuilt, json: true, silent: true });
  assert.equal(inProcess.ok, true);

  const editedBlock = join(extracted, 'melvir', 'melvir_11', 'melvir_11_map.asm');
  const originalBlock = readFileSync(editedBlock, 'utf8');
  const editedBlockText = originalBlock.replace('#00   ;00', '#01   ;00');
  assert.notEqual(editedBlockText, originalBlock);
  writeFileSync(editedBlock, editedBlockText);

  const modified = join(work, 'rebuilt-modified.sfc');
  const refused = runGaiaCli([
    'rebuild',
    '--engine=gaia',
    '--target=jp',
    `--in=${extracted}`,
    `--out=${modified}`
  ]);
  assert.equal(refused.status, 1);
  const refusedPayload = JSON.parse(refused.stdout);
  assert.equal(refusedPayload.results[0].code, 'REBUILD_DRIFT');
  assert.equal(existsSync(modified), false);

  const allowed = runGaiaCli([
    'rebuild',
    '--engine=gaia',
    '--target=jp',
    `--in=${extracted}`,
    `--out=${modified}`,
    '--allow-modified'
  ]);
  assert.equal(allowed.status, 0, allowed.stderr || allowed.stdout);
  const allowedPayload = JSON.parse(allowed.stdout);
  const modifiedResult = allowedPayload.results[0];
  assert.equal(allowedPayload.ok, true);
  assert.equal(modifiedResult.status, 'ok');
  assert.equal(modifiedResult.byteIdentical, false);
  assert.equal(modifiedResult.modified, true);
  assert.notEqual(modifiedResult.sha256, PINNED_JP_SHA256);
  assert.equal(modifiedResult.size, 1048576);

  const originalRom = readFileSync(jpRomPath);
  const modifiedRom = readFileSync(modified);
  const diffOffsets = [];
  for (let i = 0; i < originalRom.length; i += 1) {
    if (originalRom[i] !== modifiedRom[i]) diffOffsets.push(i);
  }
  assert.deepEqual(diffOffsets, [0x7FDC, 0x7FDE, 0xC7D60]);
  assert.equal(modifiedRom[0xC7D60], 0x01);

  writeFileSync(editedBlock, originalBlock);

  const codeBlock = join(extracted, 'system', 'field', 'field_leader_sprite.asm');
  const originalCodeBlock = readFileSync(codeBlock, 'utf8');
  assert.equal(originalCodeBlock.split('BNE loc_00D2F8').length - 1, 1);
  const editedCodeBlock = originalCodeBlock.replace('BNE loc_00D2F8', 'BNE loc_00D2F9');
  writeFileSync(codeBlock, editedCodeBlock);

  const modifiedCode = join(work, 'rebuilt-code-modified.sfc');
  const codeRebuild = runGaiaCli([
    'rebuild',
    '--engine=gaia',
    '--target=jp',
    `--in=${extracted}`,
    `--out=${modifiedCode}`,
    '--allow-modified'
  ]);
  assert.equal(codeRebuild.status, 0, codeRebuild.stderr || codeRebuild.stdout);
  const codeRebuildPayload = JSON.parse(codeRebuild.stdout);
  const codeRebuildResult = codeRebuildPayload.results[0];
  assert.equal(codeRebuildPayload.ok, true);
  assert.equal(codeRebuildResult.modified, true);
  assert.equal(codeRebuildResult.size, 1048576);

  const codeModifiedRom = readFileSync(modifiedCode);
  const codeDiffOffsets = [];
  for (let i = 0; i < originalRom.length; i += 1) {
    if (originalRom[i] !== codeModifiedRom[i]) codeDiffOffsets.push(i);
  }
  assert.deepEqual(codeDiffOffsets, [0x7FDC, 0x7FDE, 0xD2F2]);
  // BNE at 0xD2F1 must reassemble from displacement 5 to 6 and target loc_00D2F9 at 0xD2F9.
  assert.deepEqual([...codeModifiedRom.subarray(0xD2F1, 0xD2F3)], [0xD0, 0x06]);
  assert.equal(0xD2F3 + codeModifiedRom[0xD2F2], 0xD2F9);
});

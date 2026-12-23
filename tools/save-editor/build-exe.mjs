#!/usr/bin/env node
// Build the portable Windows exe for the RS1 save editor with Node SEA.
// Requires esbuild and postject (devDependencies) and a Windows Node runtime.

import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const require = createRequire(import.meta.url);
const { inject } = require('postject');

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(MODULE_DIR, '../..');
const BUILD_DIR = path.join(REPO_ROOT, 'work', 'build');
const EXE_PATH = path.join(BUILD_DIR, 'rs1-save-editor.exe');
const BUNDLE_PATH = path.join(BUILD_DIR, 'rs1-save-editor-sea.cjs');
const BLOB_PATH = path.join(BUILD_DIR, 'rs1-save-editor-sea.blob');
const CONFIG_PATH = path.join(BUILD_DIR, 'rs1-save-editor-sea-config.json');

const NODE_SEA_SENTINEL = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';
const NODE_SEA_RESOURCE = 'NODE_SEA_BLOB';

const EMBEDDED_FILES = [
  'tools/save-editor/public/index.html',
  'tools/save-editor/public/app.js',
  'tools/save-editor/public/style.css',
  'tools/save-editor/area-names.csv',
  'data/jp/item-technique-names.json',
  'data/jp/charset/rs1-kana-kanji.json',
  'data/common/characters/seed.json'
];

function embeddedAssetsPlugin(assets) {
  return {
    name: 'rs1-embedded-assets',
    setup(build) {
      build.onResolve({ filter: /^\.\/embedded-assets\.mjs$/ }, (args) => {
        if (path.basename(args.importer) === 'resources.mjs') {
          return { path: 'embedded-assets', namespace: 'rs1-embedded-assets' };
        }
        return null;
      });
      build.onLoad({ filter: /.*/, namespace: 'rs1-embedded-assets' }, () => ({
        contents: `export const EMBEDDED_ASSETS = ${JSON.stringify(assets)};\n`,
        loader: 'js'
      }));
    }
  };
}

async function main() {
  if (process.platform !== 'win32') {
    throw new Error('build-exe.mjs packages the running node.exe as a Windows executable; run it on Windows.');
  }

  await mkdir(BUILD_DIR, { recursive: true });

  const assets = {};
  for (const relativePath of EMBEDDED_FILES) {
    const bytes = await readFile(path.join(REPO_ROOT, relativePath));
    assets[relativePath.replace(/\\/g, '/')] = bytes.toString('base64');
  }

  await esbuild.build({
    entryPoints: [path.join(MODULE_DIR, 'sea-entry.mjs')],
    outfile: BUNDLE_PATH,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    logLevel: 'warning',
    // import.meta.url is only referenced behind the IS_EMBEDDED guards in server.mjs,
    // cli.mjs, and resources.mjs; those branches are never taken inside the SEA binary.
    logOverride: { 'empty-import-meta': 'silent' },
    plugins: [embeddedAssetsPlugin(assets)]
  });

  await writeFile(CONFIG_PATH, `${JSON.stringify({
    main: BUNDLE_PATH,
    output: BLOB_PATH,
    disableExperimentalSEAWarning: true,
    useSnapshot: false,
    useCodeCache: false
  }, null, 2)}\n`);

  const generate = spawnSync(process.execPath, ['--experimental-sea-config', CONFIG_PATH], {
    cwd: REPO_ROOT,
    stdio: 'inherit'
  });
  if (generate.error) throw generate.error;
  if (generate.status !== 0) {
    throw new Error(`node --experimental-sea-config failed with exit code ${generate.status}`);
  }

  await copyFile(process.execPath, EXE_PATH);
  await inject(EXE_PATH, NODE_SEA_RESOURCE, await readFile(BLOB_PATH), {
    sentinelFuse: NODE_SEA_SENTINEL,
    overwrite: true
  });

  await rm(BUNDLE_PATH, { force: true });
  await rm(BLOB_PATH, { force: true });
  await rm(CONFIG_PATH, { force: true });

  const info = await stat(EXE_PATH);
  const megabytes = (info.size / (1024 * 1024)).toFixed(1);
  console.log(`Built ${path.relative(REPO_ROOT, EXE_PATH)} (${megabytes} MB)`);
  console.log('Portable exe contains the UI, name tables, glyph table, character roster, and area-name CSV.');
}

main().catch((error) => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});

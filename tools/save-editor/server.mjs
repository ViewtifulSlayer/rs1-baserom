#!/usr/bin/env node
import http from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from './catalog.mjs';
import {
  HttpError, copySlotFile, openSaveFile, saveSlotFile, openDroppedSaveFile, saveDroppedSlotFile
} from './save-io.mjs';
import { IS_EMBEDDED, DEV_REPO_ROOT, assetBytes } from './resources.mjs';
import { openSaveFileDialog, chooseSaveDestination } from './file-dialogs.mjs';

const PUBLIC_DIR = path.join(DEV_REPO_ROOT, 'tools', 'save-editor', 'public');
const DEFAULT_REPO_ROOT = IS_EMBEDDED ? process.cwd() : DEV_REPO_ROOT;
const MAX_BODY_BYTES = 2 * 1024 * 1024;

const STATIC_FILES = new Map([
  ['/', { file: 'index.html', asset: 'tools/save-editor/public/index.html', type: 'text/html; charset=utf-8' }],
  ['/index.html', { file: 'index.html', asset: 'tools/save-editor/public/index.html', type: 'text/html; charset=utf-8' }],
  ['/app.js', { file: 'app.js', asset: 'tools/save-editor/public/app.js', type: 'text/javascript; charset=utf-8' }],
  ['/style.css', { file: 'style.css', asset: 'tools/save-editor/public/style.css', type: 'text/css; charset=utf-8' }]
]);

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'Request body is too large.');
    chunks.push(chunk);
  }
  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new HttpError(400, 'Request body must be a JSON object.');
  }
  return parsed;
}

async function collectSaves(dir, root, output) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await collectSaves(full, root, output);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.srm')) {
      const info = await stat(full);
      output.push({ path: path.relative(root, full).split(path.sep).join('/'), size: info.size });
    }
  }
}

export function createEditorServer(options = {}) {
  const repoRoot = options.repoRoot ?? DEFAULT_REPO_ROOT;
  const defaultTables = IS_EMBEDDED
    ? { nameTablePath: undefined, glyphTablePath: undefined, characterSeedPath: undefined }
    : {
        nameTablePath: path.join(repoRoot, 'db-jp', 'item-technique-names.json'),
        glyphTablePath: path.join(repoRoot, 'db-jp', 'charset', 'rs1-kana-kanji.json'),
        characterSeedPath: path.join(repoRoot, 'db-common', 'characters', 'seed.json')
      };
  const catalogOptions = {
    nameTablePath: options.nameTablePath ?? defaultTables.nameTablePath,
    glyphTablePath: options.glyphTablePath ?? defaultTables.glyphTablePath,
    characterSeedPath: options.characterSeedPath ?? defaultTables.characterSeedPath
  };
  const artifactsDir = IS_EMBEDDED ? null : path.join(repoRoot, 'artifacts');
  const publicDir = options.publicDir ?? PUBLIC_DIR;
  const openFileDialog = options.openFileDialog ?? openSaveFileDialog;
  const saveFileDialog = options.saveFileDialog ?? chooseSaveDestination;
  let cachedConfig = null;
  const loadConfig = async () => {
    if (!cachedConfig) cachedConfig = await loadCatalog(catalogOptions);
    return cachedConfig;
  };

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');

      if (req.method === 'GET' && url.pathname === '/api/config') {
        const config = await loadConfig();
        const quickSaves = [];
        if (artifactsDir) await collectSaves(artifactsDir, repoRoot, quickSaves);
        quickSaves.sort((a, b) => a.path.localeCompare(b.path));
        sendJson(res, 200, { ok: true, ...config, quickSaves });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/pick-file') {
        await readJsonBody(req);
        const selected = await openFileDialog();
        if (!selected) {
          sendJson(res, 200, { ok: true, cancelled: true });
          return;
        }
        sendJson(res, 200, { ok: true, cancelled: false, path: selected });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/open') {
        const body = await readJsonBody(req);
        const result = await openSaveFile(body.path, repoRoot);
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/open-dropped') {
        const body = await readJsonBody(req);
        const result = openDroppedSaveFile({ fileName: body.fileName, dataBase64: body.dataBase64 });
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/save-dropped') {
        const body = await readJsonBody(req);
        const result = await saveDroppedSlotFile({
          fileName: body.fileName,
          dataBase64: body.dataBase64,
          hash: body.hash,
          slotNumber: body.slotNumber,
          model: body.model,
          baseDir: repoRoot,
          saveFileDialog
        });
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/save') {
        const body = await readJsonBody(req);
        const result = await saveSlotFile({
          path: body.path,
          baseDir: repoRoot,
          hash: body.hash,
          slotNumber: body.slotNumber,
          model: body.model
        });
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/copy-slot') {
        const body = await readJsonBody(req);
        const result = await copySlotFile({
          path: body.path,
          baseDir: repoRoot,
          hash: body.hash,
          sourceSlot: body.sourceSlot,
          targetSlot: body.targetSlot,
          overwrite: body.overwrite === true
        });
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'GET' && STATIC_FILES.has(url.pathname)) {
        const spec = STATIC_FILES.get(url.pathname);
        const bytes = IS_EMBEDDED ? await assetBytes(spec.asset) : await readFile(path.join(publicDir, spec.file));
        res.writeHead(200, {
          'Content-Type': spec.type,
          'Content-Length': bytes.length,
          'Cache-Control': 'no-store'
        });
        res.end(bytes);
        return;
      }

      if (req.method === 'GET' && url.pathname === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Not found.' });
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (!res.headersSent) {
        sendJson(res, status, { ok: false, error: error.message || 'Server error.' });
      } else {
        res.end();
      }
    }
  });
}

export async function startEditorServer(options = {}) {
  const { port = 0, host = '127.0.0.1', ...serverOptions } = options;
  const server = createEditorServer(serverOptions);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve());
  });
  const address = server.address();
  return { server, url: `http://${host}:${address.port}/`, port: address.port };
}

const HELP = `RS1 Save Editor

Usage:
  node tools/save-editor/server.mjs [options]

Options:
  --port=<n>   Port to listen on (default: 0 = choose a free local port)
  --no-open    Do not open the default browser
  --help       Show this help

The editor binds to 127.0.0.1 only. Open a .srm save in the page, edit the
active slot, and save; the original file is copied to <file>.srm.bak first.
`;

function parseCliArgs(argv) {
  const options = { port: 0, noOpen: false, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--no-open') {
      options.noOpen = true;
    } else if (arg.startsWith('--port=')) {
      options.port = Number(arg.slice('--port='.length));
    } else if (arg === '--port') {
      index += 1;
      options.port = Number(argv[index]);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (!Number.isInteger(options.port) || options.port < 0 || options.port > 65535) {
    throw new Error('--port must be an integer from 0 to 65535.');
  }
  return options;
}

function openBrowser(url) {
  try {
    let command;
    let args;
    if (process.platform === 'win32') {
      command = 'cmd';
      args = ['/c', 'start', '', url];
    } else if (process.platform === 'darwin') {
      command = 'open';
      args = [url];
    } else {
      command = 'xdg-open';
      args = [url];
    }
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.on('error', () => {});
    child.unref();
  } catch {
    // Browser launch is best-effort; the URL is always printed.
  }
}

export async function runServer(argv = process.argv.slice(2)) {
  try {
    const options = parseCliArgs(argv);
    if (options.help) {
      console.log(HELP.trim());
      return;
    }
    const { url } = await startEditorServer({ port: options.port });
    console.log(`RS1 Save Editor running at ${url}`);
    console.log('Open a .srm file in the page. Press Ctrl+C to stop.');
    if (!options.noOpen) openBrowser(url);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exitCode = 1;
  }
}

const isMain = !IS_EMBEDDED && process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) runServer();

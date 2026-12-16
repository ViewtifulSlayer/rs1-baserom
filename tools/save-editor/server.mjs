#!/usr/bin/env node
import http from 'node:http';
import { readFile, readdir, stat, writeFile, rename, unlink } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  parseSaveFile, replaceSlot, checksumInfo, SLOT_COUNT, SLOT_SIZE, MIN_FILE_SIZE
} from './save-format.mjs';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(MODULE_DIR, 'public');
const DEFAULT_REPO_ROOT = path.resolve(MODULE_DIR, '../..');
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const ELEMENT_NAMES = ['Fire', 'Water', 'Earth', 'Wind', 'Light', 'Dark', 'Evil', 'Spirit', 'Sorcery', 'Mirage'];

const STATIC_FILES = new Map([
  ['/', { file: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/index.html', { file: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/app.js', { file: 'app.js', type: 'text/javascript; charset=utf-8' }],
  ['/style.css', { file: 'style.css', type: 'text/css; charset=utf-8' }]
]);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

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

function resolveInputPath(input, repoRoot) {
  if (typeof input !== 'string' || !input.trim()) throw new HttpError(400, 'A .srm file path is required.');
  const cleaned = input.trim();
  const resolved = path.isAbsolute(cleaned) ? path.normalize(cleaned) : path.resolve(repoRoot, cleaned);
  if (!resolved.toLowerCase().endsWith('.srm')) throw new HttpError(400, 'Only .srm save files are supported.');
  return resolved;
}

async function readSaveFile(resolved) {
  let info;
  try {
    info = await stat(resolved);
  } catch (error) {
    if (error.code === 'ENOENT') throw new HttpError(404, `File not found: ${resolved}`);
    throw new HttpError(400, `Cannot access file: ${error.message}`);
  }
  if (!info.isFile()) throw new HttpError(400, 'The selected path is not a regular file.');
  const buffer = await readFile(resolved);
  if (buffer.length < MIN_FILE_SIZE) {
    throw new HttpError(400, `Save file must be at least ${MIN_FILE_SIZE} bytes (0x1E00).`);
  }
  return buffer;
}

function createConfigLoader(nameTablePath, glyphTablePath) {
  let cached = null;
  return async function loadConfig() {
    if (cached) return cached;
    const raw = await readFile(nameTablePath, 'utf8');
    const doc = JSON.parse(raw);
    if (!Array.isArray(doc.slots)) throw new Error('Name table is missing its slots array.');
    const names = doc.slots.map((slot) => ({
      id: slot.slot,
      en: slot.en ?? null,
      jp: slot.text ?? null
    }));
    const elements = ELEMENT_NAMES.map((name, element) => ({
      id: element,
      name,
      column: Math.floor(element / 2),
      parity: element % 2,
      spells: Array.from({ length: 8 }, (_, index) => {
        const id = 256 + element * 8 + index;
        return { id, name: names[id]?.en ?? `Unused slot ${id}` };
      })
    }));
    let glyphs = null;
    try {
      const glyphDoc = JSON.parse(await readFile(glyphTablePath, 'utf8'));
      const toTable = (source) => {
        const table = Array(256).fill(null);
        for (const [key, value] of Object.entries(source ?? {})) {
          const code = Number(key);
          if (Number.isInteger(code) && code >= 0 && code <= 255 && typeof value === 'string') {
            table[code] = value;
          }
        }
        return table;
      };
      glyphs = {
        kana: toTable(glyphDoc.kana),
        digits: toTable(glyphDoc.digits),
        kanji: toTable(glyphDoc.kanji),
        prefix: glyphDoc.prefix ?? '0x3F, followed by one kanji index'
      };
    } catch {
      glyphs = null;
    }
    cached = { itemCount: 255, spellStart: 256, spellCount: 80, names, elements, glyphs };
    return cached;
  };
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

async function openPayload(resolved, buffer) {
  const parsed = parseSaveFile(buffer);
  return {
    ok: true,
    path: resolved,
    hash: sha256(buffer),
    size: buffer.length,
    slots: parsed.slots
  };
}

async function createBackup(filePath, originalBytes) {
  for (let index = 0; ; index += 1) {
    const candidate = `${filePath}${index === 0 ? '.bak' : `.bak.${index}`}`;
    try {
      await writeFile(candidate, originalBytes, { flag: 'wx' });
      return candidate;
    } catch (error) {
      if (error.code !== 'EEXIST') throw new HttpError(500, `Could not create backup: ${error.message}`);
    }
  }
}

async function atomicWrite(filePath, bytes) {
  const tempPath = path.join(path.dirname(filePath), `.${path.basename(filePath)}.${process.pid}.${Date.now()}.tmp`);
  try {
    await writeFile(tempPath, bytes, { flag: 'wx' });
    await rename(tempPath, filePath);
  } catch (error) {
    try { await unlink(tempPath); } catch { /* temp file may not exist */ }
    throw new HttpError(500, `Could not write save file: ${error.message}`);
  }
}

async function saveRequest(body, repoRoot) {
  const resolved = resolveInputPath(body.path, repoRoot);
  const expectedHash = typeof body.hash === 'string' ? body.hash.toLowerCase() : '';
  if (!/^[0-9a-f]{64}$/.test(expectedHash)) throw new HttpError(400, 'A valid file hash is required.');
  const slotNumber = body.slotNumber;
  if (!Number.isInteger(slotNumber) || slotNumber < 1 || slotNumber > SLOT_COUNT) {
    throw new HttpError(400, `Slot number must be between 1 and ${SLOT_COUNT}.`);
  }
  const currentBuffer = await readSaveFile(resolved);
  if (sha256(currentBuffer) !== expectedHash) {
    throw new HttpError(409, 'The file changed on disk since it was opened. Re-open it before saving.');
  }
  const start = (slotNumber - 1) * SLOT_SIZE;
  const originalSlot = currentBuffer.subarray(start, start + SLOT_SIZE);
  if (originalSlot[0x9FE] !== 0xCD || originalSlot[0x9FF] !== 0xCD) {
    throw new HttpError(400, `Slot ${slotNumber} is empty or invalid and cannot be edited.`);
  }
  const checksumBefore = checksumInfo(originalSlot);
  let nextBuffer;
  try {
    nextBuffer = Buffer.from(replaceSlot(currentBuffer, slotNumber, body.model));
  } catch (error) {
    throw new HttpError(400, error.message);
  }
  const checksumAfter = checksumInfo(nextBuffer.subarray(start, start + SLOT_SIZE));
  const backupPath = await createBackup(resolved, currentBuffer);
  await atomicWrite(resolved, nextBuffer);
  return {
    ok: true,
    path: resolved,
    slotNumber,
    hash: sha256(nextBuffer),
    size: nextBuffer.length,
    checksumBefore,
    checksumAfter,
    backupPath,
    slots: parseSaveFile(nextBuffer).slots
  };
}

export function createEditorServer(options = {}) {
  const repoRoot = options.repoRoot ?? DEFAULT_REPO_ROOT;
  const nameTablePath = options.nameTablePath ?? path.join(repoRoot, 'db-jp', 'item-technique-names.json');
  const glyphTablePath = options.glyphTablePath ?? path.join(repoRoot, 'db-jp', 'charset', 'rs1-kana-kanji.json');
  const artifactsDir = path.join(repoRoot, 'artifacts');
  const publicDir = options.publicDir ?? PUBLIC_DIR;
  const loadConfig = createConfigLoader(nameTablePath, glyphTablePath);

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');

      if (req.method === 'GET' && url.pathname === '/api/config') {
        const config = await loadConfig();
        const quickSaves = [];
        await collectSaves(artifactsDir, repoRoot, quickSaves);
        quickSaves.sort((a, b) => a.path.localeCompare(b.path));
        sendJson(res, 200, { ok: true, ...config, quickSaves });
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/open') {
        const body = await readJsonBody(req);
        const resolved = resolveInputPath(body.path, repoRoot);
        const buffer = await readSaveFile(resolved);
        try {
          sendJson(res, 200, await openPayload(resolved, buffer));
        } catch (error) {
          throw new HttpError(400, error.message);
        }
        return;
      }

      if (req.method === 'POST' && url.pathname === '/api/save') {
        const body = await readJsonBody(req);
        const result = await saveRequest(body, repoRoot);
        sendJson(res, 200, result);
        return;
      }

      if (req.method === 'GET' && STATIC_FILES.has(url.pathname)) {
        const spec = STATIC_FILES.get(url.pathname);
        const bytes = await readFile(path.join(publicDir, spec.file));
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

async function main() {
  try {
    const options = parseCliArgs(process.argv.slice(2));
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

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';

export { readFileSync, writeFileSync };
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export const PATHS = {
  root: ROOT,
  data: join(ROOT, 'data'),
  dbCommon: join(ROOT, 'data', 'common'),
  dbJp: join(ROOT, 'data', 'jp'),
  dbEn: join(ROOT, 'data', 'en'),
  gaia: join(ROOT, 'data', 'gaia'),
  modules: join(ROOT, 'modules'),
  references: join(ROOT, 'data', 'references'),
  roms: join(ROOT, 'roms'),
  work: join(ROOT, 'work'),
  extracted: join(ROOT, 'work', 'extracted'),
  rebuilt: join(ROOT, 'work', 'rebuilt'),
  build: join(ROOT, 'work', 'build'),
  artifacts: join(ROOT, 'work', 'artifacts'),
  src: join(ROOT, 'src')
};

export function targetDir(target) {
  if (target === 'jp') return PATHS.dbJp;
  if (target === 'en') return PATHS.dbEn;
  throw new Error(`Unknown target "${target}". Expected jp or en.`);
}

export function exists(path) {
  return existsSync(path);
}

export function ensureDir(path) {
  mkdirSync(path, { recursive: true });
}

export function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function readText(path) {
  return readFileSync(path, 'utf8');
}

export function writeJson(path, value) {
  ensureDir(dirname(path));
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

export function writeText(path, value) {
  ensureDir(dirname(path));
  writeFileSync(path, value, 'utf8');
}

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

let crcTable = null;

function getCrcTable() {
  if (crcTable) return crcTable;
  crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    crcTable[n] = c >>> 0;
  }
  return crcTable;
}

export function crc32(data) {
  const table = getCrcTable();
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i += 1) {
    crc = table[(crc ^ data[i]) & 0xFF] ^ (crc >>> 8);
  }
  return ((crc ^ 0xFFFFFFFF) >>> 0);
}

export function crc32Hex(data) {
  return crc32(data).toString(16).toUpperCase().padStart(8, '0');
}

export function parseNumber(value, label = 'value') {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Expected a number or hex string for ${label}.`);
  }
  const trimmed = value.trim();
  const parsed = /^0x/i.test(trimmed) ? Number.parseInt(trimmed.slice(2), 16) : Number.parseInt(trimmed, 10);
  if (!Number.isFinite(parsed)) throw new Error(`Cannot parse ${label} from "${value}".`);
  return parsed;
}

export function hex(value, width = 6) {
  return `0x${Number(value).toString(16).toUpperCase().padStart(width, '0')}`;
}

export function rel(path) {
  return relative(ROOT, path).replaceAll('\\', '/');
}

export function listFiles(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

export function fileSize(path) {
  return statSync(path).size;
}

export function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (const arg of argv) {
    if (arg.startsWith('--')) {
      const body = arg.slice(2);
      const eq = body.indexOf('=');
      if (eq === -1) flags[body] = true;
      else flags[body.slice(0, eq)] = body.slice(eq + 1);
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

export function boolFlag(flags, name, defaultValue = false) {
  if (!(name in flags)) return defaultValue;
  const value = flags[name];
  if (value === true) return true;
  if (value === false) return false;
  return !['false', '0', 'no', 'off'].includes(String(value).toLowerCase());
}

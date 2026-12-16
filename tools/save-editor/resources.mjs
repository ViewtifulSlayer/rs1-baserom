// Runtime resource access for the RS1 save editor. Development runs read the
// repository directly; the SEA build swaps ./embedded-assets.mjs for a generated
// in-memory map so the portable exe carries its UI and catalogs without extra files.

import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EMBEDDED_ASSETS } from './embedded-assets.mjs';

export const IS_EMBEDDED = EMBEDDED_ASSETS !== null && EMBEDDED_ASSETS !== undefined;

function developmentRepoRoot() {
  if (IS_EMBEDDED) return process.cwd();
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
}

export const DEV_REPO_ROOT = developmentRepoRoot();

function normalizeAssetKey(key) {
  return String(key).replace(/\\/g, '/');
}

function embeddedAssetBytes(key) {
  const normalized = normalizeAssetKey(key);
  const encoded = EMBEDDED_ASSETS ? EMBEDDED_ASSETS[normalized] : undefined;
  if (typeof encoded !== 'string') {
    throw new Error(`Embedded save-editor asset is missing: ${normalized}`);
  }
  return Buffer.from(encoded, 'base64');
}

function diskAssetPath(key) {
  return path.isAbsolute(key) ? key : path.join(DEV_REPO_ROOT, key);
}

export function assetBytesSync(key) {
  if (IS_EMBEDDED) return embeddedAssetBytes(key);
  return readFileSync(diskAssetPath(key));
}

export function assetTextSync(key) {
  return assetBytesSync(key).toString('utf8');
}

export async function assetBytes(key) {
  if (IS_EMBEDDED) return embeddedAssetBytes(key);
  return readFile(diskAssetPath(key));
}

export async function assetText(key) {
  return (await assetBytes(key)).toString('utf8');
}

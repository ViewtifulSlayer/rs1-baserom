import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { ROOT, sha256 } from './io.mjs';

export const TIGER_RAW_DIR = resolve(ROOT, '../rs-guide-english/docs/romancing-tigers-nest/raw');
export const TIGER_TEXT_DIR = resolve(ROOT, '../../../tests/rs1_baserom_scratch/tigers_text/raw');

function decodeHtml(buffer) {
  const head = buffer.subarray(0, 2048).toString('latin1').toLowerCase();
  const charset = head.match(/charset=["']?([a-z0-9_-]+)/)?.[1] ?? 'utf-8';
  const normalised = charset === 'shift_jis' ? 'shift_jis' : charset === 'euc-jp' ? 'euc-jp' : 'utf-8';
  try {
    return new TextDecoder(normalised).decode(buffer);
  } catch {
    return buffer.toString('utf8');
  }
}

const ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
};

function decodeEntities(text) {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
    }
    if (entity.startsWith('#')) return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
    return ENTITIES[entity.toLowerCase()] ?? match;
  });
}

function stripTags(html) {
  return decodeEntities(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function classify(titleEn) {
  const title = titleEn.toLowerCase();
  if (title === 'index') return 'index';
  if (title.startsWith('maps')) return 'maps';
  if (title.startsWith('theory')) return 'theory';
  if (title.startsWith('events') || title.startsWith('progression')) return 'progression';
  if (title.includes('treasure chest') || title.includes('placement')) return 'progression';
  if (
    title.includes('monster') ||
    title.includes('weapon') ||
    title.includes('armor') ||
    title.includes('magic') ||
    title.includes('attribute') ||
    title.includes('status') ||
    title.includes('damage') ||
    title.includes('calculation') ||
    title.includes('rate') ||
    title.includes('recovery') ||
    title.includes('behavior') ||
    title.includes('item') ||
    title.includes('character') ||
    title.includes('protagonist') ||
    title.includes('combat') ||
    title.includes('enemy') ||
    title.includes('attack')
  ) {
    return 'data';
  }
  return 'reference';
}

function pageMeta(file) {
  const match = basename(file).match(/^(\d+)\s*(?:-\s*(.+?))?\.html$/i);
  if (!match) return null;
  return {
    page: match[1],
    pageNumber: Number(match[1]),
    titleEn: (match[2] ?? 'Index').replace(/\s+/g, ' ').trim()
  };
}

export function buildTigerIndex() {
  const files = readdirSync(TIGER_RAW_DIR)
    .filter((file) => file.toLowerCase().endsWith('.html'))
    .sort((a, b) => {
      const na = Number(a.match(/^(\d+)/)?.[1] ?? 0);
      const nb = Number(b.match(/^(\d+)/)?.[1] ?? 0);
      return na - nb || a.localeCompare(b);
    });

  const pages = [];
  for (const file of files) {
    const meta = pageMeta(file);
    if (!meta) continue;
    const path = join(TIGER_RAW_DIR, file);
    const buffer = readFileSync(path);
    const html = decodeHtml(buffer);
    const tableCount = (html.match(/<table\b/gi) ?? []).length;
    const rowCount = (html.match(/<tr\b/gi) ?? []).length;
    const text = stripTags(html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' '));
    const numericTokens = (text.match(/\d+(?:\.\d+)?/g) ?? []).length;
    const category = classify(meta.titleEn);
    const dataBearing = ['data', 'progression', 'maps'].includes(category);
    const textCache = join(TIGER_TEXT_DIR, `${meta.page} - ${meta.titleEn}.txt`);
    let textCached = false;
    try {
      textCached = readFileSync(textCache).length > 0;
    } catch {
      textCached = false;
    }
    const numericDensity = text.length === 0 ? 0 : numericTokens / text.length;

    pages.push({
      id: `tiger-${meta.page.padStart(3, '0')}`,
      page: meta.page,
      pageNumber: meta.pageNumber,
      slug: meta.titleEn.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      titleEn: meta.titleEn,
      category,
      sourceUrl: `https://alice4.ie-t.net/${meta.page}.htm`,
      bytes: buffer.length,
      sha256: sha256(buffer),
      textLength: text.length,
      numericTokens,
      numericDensity: Number(numericDensity.toFixed(4)),
      tables: tableCount,
      rows: rowCount,
      dataBearing,
      deepExtract: dataBearing && (tableCount > 0 || numericDensity > 0.02),
      textCached,
      localCapture: true
    });
  }

  const categories = {};
  for (const page of pages) categories[page.category] = (categories[page.category] ?? 0) + 1;

  return {
    schemaVersion: 2,
    source: {
      label: "Tiger's Nest (虎の巣), Romancing SaGa 1 SFC research",
      urlBase: 'https://alice4.ie-t.net',
      note: 'Locally captured pages. The site is not re-fetched by this project. Local captures are not distributed with this repository. This manifest records factual page metadata only; it does not reproduce article text, tables, formulas, images or section headings.'
    },
    rights: {
      holder: 'Romancing虎の巣',
      url: 'https://alice4.ie-t.net/',
      copyright: 'Copyright (C) 1999-2026 Romancing虎の巣 All Rights Reserved.',
      noticeJp: 'このサイトに掲載した情報･画像等の無断転載、盗用･剽窃、動画化を禁止します。必要な場合は本サイト名及びアドレスを明記した上で適切な範疇で引用してください。違反に対しては厳しく対応します。',
      noticeEn: 'Unauthorized reproduction, plagiarism, or video adaptation of the information, images, etc. posted on this site is prohibited. If necessary, cite within an appropriate scope with the site name and address clearly stated. Violations will be dealt with strictly.',
      manifestPolicy: 'This file contains page identity, provenance, hashes and derived metrics only. It contains no article text, tables, formulas, images, section headings or navigation labels from the source site.',
      dataPolicy: 'Game data is captured independently from the ROM. Source pages are used to locate and cross-check fields, not as the source of published tables.'
    },
    capture: {
      mode: 'rom-derived',
      candidatePages: pages.filter((page) => page.deepExtract).length,
      policy: "Treat every deep-extract page as a lead. Extract values from the ROM, record the ROM hash and script, and do not republish the source site's tables, formulas or prose."
    },
    generatedAt: new Date().toISOString(),
    pageCount: pages.length,
    expectedPageCount: 98,
    complete: pages.length === 98,
    categories,
    dataPageCount: pages.filter((page) => page.category === 'data').length,
    deepExtractCount: pages.filter((page) => page.deepExtract).length,
    textCachedCount: pages.filter((page) => page.textCached).length,
    pages
  };
}

export function checkTigerIndex(index) {
  const errors = [];
  const warnings = [];
  if (index?.schemaVersion !== 2) errors.push('Tiger manifest schemaVersion must be 2.');
  if (index?.pageCount !== 98) errors.push(`Expected 98 pages, indexed ${index?.pageCount ?? 0}.`);
  if (!Array.isArray(index?.pages)) return { ok: false, errors: [...errors, 'Tiger manifest pages must be an array.'], warnings };
  if (index.pageCount !== index.pages.length) {
    errors.push(`pageCount ${index.pageCount} does not match ${index.pages.length} page records.`);
  }
  if (!index.rights || typeof index.rights !== 'object') {
    errors.push('Tiger manifest is missing the rights notice.');
  } else {
    for (const field of ['holder', 'url', 'copyright', 'noticeJp', 'noticeEn', 'manifestPolicy', 'dataPolicy']) {
      if (!index.rights[field]) errors.push(`Tiger manifest rights.${field} is missing.`);
    }
  }
  if (!index.capture?.policy) errors.push('Tiger manifest is missing the data-capture policy.');
  const ids = new Set();
  const forbidden = ['titleJp', 'siteTitle', 'headings', 'htmlPath'];
  for (const page of index.pages) {
    if (ids.has(page.page)) errors.push(`Duplicate page id ${page.page}.`);
    ids.add(page.page);
    if (page.id !== `tiger-${String(page.page).padStart(3, '0')}`) {
      errors.push(`Page ${page.page} has an invalid manifest id "${page.id}".`);
    }
    for (const field of forbidden) {
      if (Object.prototype.hasOwnProperty.call(page, field)) {
        errors.push(`Page ${page.page} still contains forbidden field "${field}".`);
      }
    }
    if (!page.titleEn) errors.push(`Page ${page.page} has no English title.`);
    if (!page.sourceUrl) errors.push(`Page ${page.page} has no source URL.`);
    if (!page.sha256) errors.push(`Page ${page.page} has no hash.`);
    if (!Number.isInteger(page.bytes) || page.bytes <= 0) errors.push(`Page ${page.page} has an invalid byte count.`);
    if (!page.category) errors.push(`Page ${page.page} has no category.`);
    if (typeof page.dataBearing !== 'boolean') errors.push(`Page ${page.page} has no dataBearing flag.`);
    if (typeof page.deepExtract !== 'boolean') errors.push(`Page ${page.page} has no deepExtract flag.`);
    if (page.localCapture !== true) errors.push(`Page ${page.page} is not marked as a local capture.`);
  }
  if (index.dataPageCount !== index.pages.filter((page) => page.category === 'data').length) {
    errors.push('dataPageCount does not match the page categories.');
  }
  if (index.deepExtractCount !== index.pages.filter((page) => page.deepExtract).length) {
    errors.push('deepExtractCount does not match the page flags.');
  }
  if (index.capture?.candidatePages !== index.deepExtractCount) {
    errors.push('capture.candidatePages does not match deepExtractCount.');
  }
  if (!Number.isInteger(index.textCachedCount)) {
    errors.push('textCachedCount must be an integer.');
  } else if (index.textCachedCount === 0) {
    warnings.push('No Tiger text caches found; deep extraction will re-parse HTML when needed.');
  }
  return { ok: errors.length === 0, errors, warnings };
}

export function tigerIndexDigest(index) {
  return createHash('sha256').update(JSON.stringify(index.pages)).digest('hex');
}

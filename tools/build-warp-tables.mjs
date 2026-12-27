#!/usr/bin/env node
/**
 * Build data/references/rs1-warp-tables.md from the RS1 field-map ROM tables.
 *
 * Read-only inputs:
 *   - map_entrances: 1,024 four-byte entries at $19:E800 (file 0xCE800) for
 *     field-map words $0500-$08FF. Word 0 is (facing << 12) | record_index;
 *     word 1 is the start X/Y pair (low byte X, high byte Y).
 *   - map-record pointer table: 276 words at $18:8000 (file 0xC0000). Each
 *     record's byte +7 is the area-name id copied to $7E:11A3.
 *   - tools/save-editor/area-names.csv: area-name id -> English label.
 *   - data/gaia/jp/groups.json: GaiaLabs scene keys grouped by area; its `map ids`
 *     lists map normal warp words to scene variants (and the two sentinels).
 *   - data/references/rs1-warp-tables.labels.json: manual Sub Map labels and
 *     optional Area Map overrides, keyed by four-digit word.
 *
 * Usage:
 *   node tools/build-warp-tables.mjs --write   regenerate the Markdown table
 *   node tools/build-warp-tables.mjs --check   verify it matches the generator
 *   node tools/build-warp-tables.mjs           print the entry summary
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, parseArgs, writeText } from '../src/lib/io.mjs';
import { loadTarget } from '../src/lib/rom.mjs';

export const WARP_TABLES_PATH = join(ROOT, 'data', 'references', 'rs1-warp-tables.md');
export const WARP_LABELS_PATH = join(ROOT, 'data', 'references', 'rs1-warp-tables.labels.json');
export const AREA_NAMES_PATH = join(ROOT, 'tools', 'save-editor', 'area-names.csv');
export const GAIA_GROUPS_PATH = join(ROOT, 'data', 'gaia', 'jp', 'groups.json');

export const WARP_WORD_FIRST = 0x0500;
export const WARP_WORD_LAST = 0x08ff;
export const WARP_WORD_COUNT = 0x400;
export const MAP_ENTRANCES_FILE_OFFSET = 0xce800;
export const MAP_RECORD_POINTERS_FILE_OFFSET = 0xc0000;
export const MAP_RECORD_COUNT = 276;
export const MAP_RECORD_AREA_OFFSET = 7;

export const SPECIAL_SENTINELS = new Map([
  [0x08fe, '*Previous map (+1 Y)*'],
  [0x08ff, '*Previous map*']
]);

function readU16(data, offset, label) {
  if (offset < 0 || offset + 1 >= data.length) {
    throw new Error(`${label} at ROM offset 0x${offset.toString(16)} is outside the ${data.length}-byte image.`);
  }
  return data[offset] | (data[offset + 1] << 8);
}

function parseCsvLine(line) {
  const fields = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"') {
        if (line[index + 1] === '"') {
          current += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      fields.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  fields.push(current);
  return fields;
}

export function parseAreaNames(text) {
  const lines = text.split(/\r?\n/).filter((line) => line.length > 0);
  if (lines.length === 0) throw new Error('Area-name CSV is empty.');
  const header = parseCsvLine(lines[0]);
  const idColumn = header.indexOf('id');
  const enColumn = header.indexOf('en');
  if (idColumn === -1 || enColumn === -1) {
    throw new Error('Area-name CSV needs id and en columns.');
  }
  const names = new Map();
  for (const line of lines.slice(1)) {
    const fields = parseCsvLine(line);
    const id = Number(fields[idColumn]);
    if (!Number.isInteger(id) || id < 0 || id > 0xff) {
      throw new Error(`Area-name CSV has invalid id "${fields[idColumn] ?? ''}".`);
    }
    if (names.has(id)) {
      throw new Error(`Area-name CSV has duplicate id 0x${id.toString(16).toUpperCase().padStart(2, '0')}.`);
    }
    names.set(id, (fields[enColumn] ?? '').trim());
  }
  return names;
}

export function loadAreaNames(path = AREA_NAMES_PATH) {
  return parseAreaNames(readFileSync(path, 'utf8'));
}

// Parse the GaiaLabs groups file into a word -> scene map. Only groups with an
// `area-name id $XX` description are map-scene groups; world_map, title and
// system are not battle/field map entries. The map-id lists live inside the
// free-text scene description, so validate them strictly here.
export function parseGaiaGroups(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Gaia groups JSON must be an object.');
  }
  const words = new Map();
  const scenes = new Map();
  for (const [areaSlug, group] of Object.entries(raw)) {
    if (!group || typeof group !== 'object' || Array.isArray(group)) {
      throw new Error(`Gaia group ${areaSlug} must be an object.`);
    }
    const groupDescription = typeof group.description === 'string' ? group.description : '';
    const areaMatch = groupDescription.match(/area-name id \$([0-9A-Fa-f]{2})\b/);
    if (!areaMatch) continue;
    const areaId = Number.parseInt(areaMatch[1], 16);
    if (!group.scenes || typeof group.scenes !== 'object' || Array.isArray(group.scenes)) {
      throw new Error(`Gaia area group ${areaSlug} has no scenes object.`);
    }
    for (const [sceneKey, scene] of Object.entries(group.scenes)) {
      const description = typeof scene?.description === 'string' ? scene.description : '';
      const mapIdsAt = description.toLowerCase().indexOf('map ids ');
      if (mapIdsAt === -1) continue;
      const mapIdsPart = description.slice(mapIdsAt + 'map ids '.length);
      const mapIds = [...mapIdsPart.matchAll(/\$([0-9A-Fa-f]{4})/g)].map((match) =>
        Number.parseInt(match[1], 16)
      );
      if (mapIds.length === 0) {
        throw new Error(`Gaia scene ${areaSlug}/${sceneKey} has no map ids.`);
      }
      if (scenes.has(sceneKey)) {
        throw new Error(`Gaia scene ${sceneKey} is duplicated.`);
      }
      const sceneMeta = {
        areaId,
        areaSlug,
        sceneKey,
        sceneId: Number.isInteger(scene?.id) ? scene.id : null
      };
      scenes.set(sceneKey, sceneMeta);
      for (const word of mapIds) {
        if (word < WARP_WORD_FIRST || word > WARP_WORD_LAST) {
          throw new Error(`Gaia scene ${sceneKey} lists word $${word.toString(16).toUpperCase()} outside $0500-$08FF.`);
        }
        const previous = words.get(word);
        if (previous) {
          throw new Error(
            `Gaia word $${word.toString(16).toUpperCase().padStart(4, '0')} is listed in both ` +
              `${previous.areaSlug}/${previous.sceneKey} and ${areaSlug}/${sceneKey}.`
          );
        }
        words.set(word, sceneMeta);
      }
    }
  }
  return { words, scenes };
}

export function loadGaiaGroups(path = GAIA_GROUPS_PATH) {
  if (!existsSync(path)) {
    throw new Error(`Gaia groups file not found: ${path}`);
  }
  return parseGaiaGroups(JSON.parse(readFileSync(path, 'utf8')));
}

function resolveGaiaGroups(groups) {
  if (groups && groups.words instanceof Map) return groups;
  if (groups && typeof groups === 'object') return parseGaiaGroups(groups);
  return { words: new Map(), scenes: new Map() };
}

export function normalizeWarpLabels(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Warp label sidecar must be a JSON object.');
  }
  const source = raw.labels;
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    throw new Error('Warp label sidecar needs a labels object.');
  }
  const labels = new Map();
  for (const [key, value] of Object.entries(source)) {
    const wordHex = String(key).trim().toUpperCase();
    if (!/^[0-9A-F]{4}$/.test(wordHex)) {
      throw new Error(`Warp label key "${key}" must be a four-digit hex word.`);
    }
    const word = Number.parseInt(wordHex, 16);
    if (word < WARP_WORD_FIRST || word > WARP_WORD_LAST) {
      throw new Error(`Warp label word $${wordHex} is outside $0500-$08FF.`);
    }
    if (labels.has(word)) throw new Error(`Warp label word $${wordHex} is duplicated.`);
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error(`Warp label $${wordHex} must be an object.`);
    }
    const entry = {};
    for (const field of ['subMap', 'areaMap']) {
      if (value[field] === undefined) continue;
      if (typeof value[field] !== 'string') {
        throw new Error(`Warp label $${wordHex}.${field} must be a string.`);
      }
      const label = value[field].trim();
      if (label.length === 0) throw new Error(`Warp label $${wordHex}.${field} must not be empty.`);
      entry[field] = label;
    }
    if (Object.keys(entry).length === 0) {
      throw new Error(`Warp label $${wordHex} needs subMap or areaMap.`);
    }
    labels.set(word, entry);
  }
  return labels;
}

export function loadWarpLabels(path = WARP_LABELS_PATH) {
  if (!existsSync(path)) {
    throw new Error(`Warp label sidecar not found: ${path}`);
  }
  return normalizeWarpLabels(JSON.parse(readFileSync(path, 'utf8')));
}

function resolveLabels(labels) {
  if (labels instanceof Map) return labels;
  if (labels && typeof labels === 'object' && labels.labels) return normalizeWarpLabels(labels);
  return new Map();
}

export function recordAreaIds(data) {
  const areas = new Map();
  for (let record = 0; record < MAP_RECORD_COUNT; record += 1) {
    const pointer = readU16(
      data,
      MAP_RECORD_POINTERS_FILE_OFFSET + record * 2,
      `Map record pointer ${record}`
    ) & 0x7fff;
    const recordOffset = MAP_RECORD_POINTERS_FILE_OFFSET + pointer;
    if (recordOffset + MAP_RECORD_AREA_OFFSET >= data.length) {
      throw new Error(`Map record ${record} points outside the ROM at 0x${recordOffset.toString(16)}.`);
    }
    areas.set(record, data[recordOffset + MAP_RECORD_AREA_OFFSET]);
  }
  return areas;
}

export function buildWarpTables({
  data,
  areaNames = loadAreaNames(),
  labels = new Map(),
  gaiaGroups = loadGaiaGroups()
}) {
  const labelMap = resolveLabels(labels);
  const areaIds = recordAreaIds(data);
  const gaia = resolveGaiaGroups(gaiaGroups);
  const entries = [];
  const counts = {
    total: 0,
    normal: 0,
    unused: 0,
    special: 0,
    stale: 0,
    subMapLabels: 0,
    areaMapOverrides: 0,
    gaiaMapped: 0,
    gaiaScenes: gaia.scenes.size,
    gaiaAreas: new Set([...gaia.scenes.values()].map((scene) => scene.areaId)).size,
    gaiaAreaMismatches: 0
  };

  for (let index = 0; index < WARP_WORD_COUNT; index += 1) {
    const word = WARP_WORD_FIRST + index;
    const wordHex = word.toString(16).toUpperCase().padStart(4, '0');
    const entryOffset = MAP_ENTRANCES_FILE_OFFSET + index * 4;
    const w0 = readU16(data, entryOffset, `Map entrance $${wordHex} word 0`);
    const w1 = readU16(data, entryOffset + 2, `Map entrance $${wordHex} word 1`);
    const record = w0 & 0x0fff;
    const facing = w0 >> 12;
    const x = w1 & 0xff;
    const y = w1 >> 8;
    const manual = labelMap.get(word);
    const entry = {
      index,
      word,
      wordHex,
      lowHex: (word & 0xff).toString(16).toUpperCase().padStart(2, '0'),
      highHex: (word >> 8).toString(16).toUpperCase().padStart(2, '0'),
      w0,
      w1,
      w0Hex: w0.toString(16).toUpperCase().padStart(4, '0'),
      w1Hex: w1.toString(16).toUpperCase().padStart(4, '0'),
      record,
      facing,
      x,
      y,
      kind: 'normal',
      areaId: null,
      areaCode: '',
      areaMap: '',
      gaiaScene: '',
      gaiaSceneId: null,
      gaiaAreaId: null,
      gaiaAreaCode: '',
      gaiaAreaMap: '',
      gaiaAreaMismatch: false,
      subMap: manual?.subMap ?? '',
      warpDestination: ''
    };
    const gaiaInfo = gaia.words.get(word);
    if (gaiaInfo) {
      entry.gaiaScene = gaiaInfo.sceneKey;
      entry.gaiaSceneId = gaiaInfo.sceneId;
      entry.gaiaAreaId = gaiaInfo.areaId;
      entry.gaiaAreaCode = `$${gaiaInfo.areaId.toString(16).toUpperCase().padStart(2, '0')}`;
      entry.gaiaAreaMap = areaNames.get(gaiaInfo.areaId) ?? '';
      counts.gaiaMapped += 1;
    }

    if (w0 === 0 && w1 === 0) {
      entry.kind = 'unused';
      entry.areaMap = '*Unused*';
      counts.unused += 1;
    } else if (SPECIAL_SENTINELS.has(word)) {
      entry.kind = 'special';
      entry.areaMap = manual?.areaMap ?? SPECIAL_SENTINELS.get(word);
      counts.special += 1;
    } else if (record >= MAP_RECORD_COUNT) {
      entry.kind = 'stale';
      entry.areaMap = manual?.areaMap ?? `*Stale record $${record.toString(16).toUpperCase()}*`;
      counts.stale += 1;
    } else {
      const areaId = areaIds.get(record);
      entry.areaId = areaId;
      entry.areaCode = `$${areaId.toString(16).toUpperCase().padStart(2, '0')}`;
      entry.areaMap = manual?.areaMap ?? areaNames.get(areaId) ?? `*Unknown area ${entry.areaCode}*`;
      entry.warpDestination = `X: ${x} / Y: ${y}`;
      counts.normal += 1;
    }
    if (gaiaInfo && entry.kind === 'normal' && gaiaInfo.areaId !== entry.areaId) {
      entry.gaiaAreaMismatch = true;
      counts.gaiaAreaMismatches += 1;
    }

    if (manual?.subMap) counts.subMapLabels += 1;
    if (manual?.areaMap) counts.areaMapOverrides += 1;
    entries.push(entry);
    counts.total += 1;
  }

  return { entries, counts };
}

function formatTable(rows) {
  const headers = ['00', '01', 'Word', 'Area Map', 'Area ID', 'Scene', 'Sub Map', 'Warp Destination'];
  const values = rows.map((entry) => [
    entry.lowHex,
    entry.highHex,
    entry.wordHex,
    entry.areaMap,
    entry.kind === 'normal' ? entry.areaCode : '',
    entry.kind === 'normal' ? entry.gaiaScene : '',
    entry.subMap,
    entry.warpDestination
  ]);
  const widths = headers.map((header, column) =>
    Math.max(header.length, ...values.map((row) => row[column].length))
  );
  const renderRow = (cells) => `| ${cells.map((cell, column) => cell.padEnd(widths[column])).join(' | ')} |`;
  const separator = `|${widths.map((width) => '-'.repeat(width + 2)).join('|')}|`;
  const lines = [renderRow(headers), separator];
  for (const row of values) lines.push(renderRow(row));
  return lines.join('\n');
}

export function renderWarpTables({ entries, counts }) {
  const lines = [
    '# Map Warp Tables',
    '',
    'Generated by `node tools/build-warp-tables.mjs --write` from the ROM field-map tables:',
    '`map_entrances` at `$19:E800` (file `0xCE800`, 1,024 four-byte entries for words',
    '`$0500-$08FF`) and the 276-word map-record pointer table at `$18:8000` (file `0xC0000`).',
    '`Area Map` is the map record byte at `+7` (copied to `$7E:11A3`), resolved through',
    '`tools/save-editor/area-names.csv`; `Area ID` is that raw area-name byte; `Scene` is',
    'the GaiaLabs scene variant from `data/gaia/jp/groups.json` for normal rows;',
    '`Sub Map` holds manual labels from `data/references/rs1-warp-tables.labels.json`;',
    '`Warp Destination` is the entry start X/Y pair (low byte X, high byte Y).',
    '',
    `Counts: ${counts.normal} record entries, ${counts.unused} unused, ${counts.stale} stale, ` +
      `${counts.special} sentinels, ${counts.subMapLabels} manual Sub Map labels, ` +
      `${counts.areaMapOverrides} manual Area Map overrides, ${counts.gaiaMapped} Gaia-scene words ` +
      `(${counts.gaiaScenes} scenes, ${counts.gaiaAreas} areas, ${counts.gaiaAreaMismatches} shared-byte area mismatches).`,
    '',
    'Legend: `*Unused*` = zero entry (`00 00 00 00`); `*Previous map*` = `$08FF` sentinel;',
    '`*Previous map (+1 Y)*` = `$08FE` sentinel; `*Stale record $114*` = record index beyond',
    'the 276-entry table. `$0800` and `$08FC` resolve to record `$112` (Melvir, X=0, Y=0).',
    '`Scene` is blank for unused, stale and sentinel rows; `$08FE`/`$08FF` are listed under',
    '`melvir_11`/`melvir_01` in Gaia groups but remain previous-map sentinels.',
    'Shared-byte alias rows keep the literal record `+7` Area Map/Area ID the game loads; live-checked',
    '2026-12-27: `$0680/$0687/$068D` load Kant Isle (`$0A`, scene `assassins_guild_01`) and',
    '`$0736/$0739/$0743/$0744` load Mazewood (`$01`, scene `valhalland_01`).',
    '',
    '## $7E15F0:xx + $7E15F1:xx'
  ];

  for (let high = WARP_WORD_FIRST >> 8; high <= (WARP_WORD_LAST >> 8); high += 1) {
    const first = high << 8;
    const last = first | 0xff;
    lines.push(
      '',
      `### $7E15F1 = $${high.toString(16).toUpperCase().padStart(2, '0')} ` +
        `(words $${first.toString(16).toUpperCase().padStart(4, '0')}-$${last.toString(16).toUpperCase().padStart(4, '0')})`
    );
    const highBase = (high << 8) - WARP_WORD_FIRST;
    for (let block = 0; block < 256; block += 16) {
      lines.push('', formatTable(entries.slice(highBase + block, highBase + block + 16)));
    }
  }

  return `${lines.join('\n')}\n`;
}

export function loadWarpTableInputs({ romPath } = {}) {
  const loaded = loadTarget('jp', romPath ? { rom: romPath } : {});
  const areaNames = loadAreaNames();
  const labels = loadWarpLabels();
  const gaiaGroups = loadGaiaGroups();
  const built = buildWarpTables({ data: loaded.data, areaNames, labels, gaiaGroups });
  return { ...built, markdown: renderWarpTables(built), romPath: loaded.path };
}

function main() {
  const args = process.argv.slice(2);
  const { flags } = parseArgs(args);
  const write = args.includes('--write');
  const check = args.includes('--check');
  const romFlag = typeof flags.rom === 'string' ? flags.rom : undefined;
  const built = loadWarpTableInputs({ romPath: romFlag });

  if (write) {
    writeText(WARP_TABLES_PATH, built.markdown);
    console.log(
      `Wrote data/references/rs1-warp-tables.md (${built.counts.total} entries, ` +
        `${built.counts.normal} record, ${built.counts.unused} unused, ${built.counts.stale} stale, ` +
        `${built.counts.special} sentinels).`
    );
  }
  if (check) {
    if (!existsSync(WARP_TABLES_PATH)) {
      throw new Error('Missing data/references/rs1-warp-tables.md; run node tools/build-warp-tables.mjs --write');
    }
    const current = readFileSync(WARP_TABLES_PATH, 'utf8').replace(/\r\n/g, '\n');
    if (current !== built.markdown) {
      throw new Error('data/references/rs1-warp-tables.md is out of date; run node tools/build-warp-tables.mjs --write');
    }
    console.log('rs1-warp-tables.md matches generator output.');
  }
  if (!write && !check) {
    console.log(
      JSON.stringify(
        {
          rom: built.romPath,
          counts: built.counts,
          firstRow: built.entries[0],
          lastRow: built.entries[built.entries.length - 1]
        },
        null,
        2
      )
    );
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

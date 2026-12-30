#!/usr/bin/env node
/**
 * Build data/references/rs1-monster-families.json and .md from the extracted
 * RS1 monster, formation and map data plus the EN monster-name table.
 *
 * Read-only inputs:
 *   - gaia-games extracted JP assembly:
 *     system/display_objects/monster_data.asm
 *     system/display_objects/formation_tables.asm
 *     system/field/field_map_tables.asm (tilesets: object set x 24 tile blocks)
 *     * / *_map.asm (all map records, including each map's _object_set byte)
 *   - work/artifacts/dump/en-monster-names.txt (192-slot EN name table dump)
 *
 * Usage:
 *   node tools/build-monster-families.mjs --write
 *   node tools/build-monster-families.mjs --check
 *   node tools/build-monster-families.mjs --check-reference
 *   node tools/build-monster-families.mjs [--gaia=<dir>] [--names=<file>]
 *
 * The source extract is a local cross-project working tree, not part of this
 * repository. --check verifies the generated files against it when present;
 * --check-reference verifies the tracked JSON invariants and Markdown render
 * without needing the external extract and is the check used by CI.
 */
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listFiles, parseArgs, ROOT, writeText } from '../src/lib/io.mjs';

export const MONSTER_FAMILIES_JSON_PATH = join(ROOT, 'data', 'references', 'rs1-monster-families.json');
export const MONSTER_FAMILIES_MD_PATH = join(ROOT, 'data', 'references', 'rs1-monster-families.md');
export const DEFAULT_GAIA_DIR = resolve(ROOT, '..', 'gaia-games', 'local', 'rs1', 'extracted', 'jp');
export const DEFAULT_NAMES_PATH = join(ROOT, 'work', 'artifacts', 'dump', 'en-monster-names.txt');
export const OBJECT_SET_COUNT = 32;
export const TILESET_BLOCKS_PER_SET = 24;

export const MONSTER_RECORD_COUNT = 240;
export const MONSTER_NAME_SLOT_COUNT = 192;
export const FORMATION_GROUP_COUNT = 16;
export const FORMATION_GROUP_WORD_COUNT = 23;
export const REACHABLE_GROUP_WORD_COUNT = 22;
export const FORMATION_FIXED_COUNT = 128;
export const CELL_TABLE_COUNT = 64;
export const CHANCE_TABLE_COUNT = 64;
export const CELLS_PER_TABLE = 16;
export const CHANCES_PER_TABLE = 8;

const FAMILY_LABELS = {
  0x0: 'no family bit (generic monsters)',
  0x1: 'dragons (Chimera, B1-B9 dragons and event bosses)',
  0x2: 'undead and demonic (zombies, skeletons, fiends, bosses)',
  0x4: 'winged (insects, fairies, bats, birds, gryphons and similar)',
  0x5: 'dragon + winged (Tweeter, Squawker, Growler, Screamer)',
  0x6: 'undead + winged (Gargoyle)'
};

// Labels for the 33 visible contact-symbol sprite classes. Standard classes are
// named by the tile_block_XX file index from the map tileset descriptor; Alt
// classes are named by the four consecutive tile block indices (hex) that
// NpcDraw*Alt reads for the 32x32 sprite.
export const SPRITE_CLASS_LABELS = {
  'std:09': 'Frozen Body',
  'std:29': 'Town guard',
  'std:2A': 'Water temple acolyte',
  'std:2C': 'Dark-haired townsman',
  'std:2D': 'Brown-haired woman',
  'std:2F': 'Curly-haired townsman',
  'std:32': 'Imperial soldier',
  'std:35': 'Sailor',
  'std:36': 'Blonde woman',
  'std:37': 'Woman in red',
  'std:3B': 'Saruin priest',
  'std:43': 'Pirate',
  'std:46': 'Amorphous slime',
  'std:47': 'Skeleton',
  'std:48': 'Winged',
  'std:49': 'Zombie',
  'std:4A': 'Ogre',
  'std:4B': 'Beast',
  'std:4C': 'Demon',
  'std:4D': 'Fish',
  'std:4E': 'Insect',
  'std:4F': 'Lizard',
  'std:50': 'Aquatic',
  'std:51': 'Plant',
  'std:52': 'Fairy',
  'std:53': 'Cat',
  'std:55': 'Imperial ship',
  'std:56': 'Pirate ship',
  'std:5C': 'Brute',
  'alt:64-65-66-67': 'Dragon',
  'alt:68-69-6A-6B': 'Giant',
  'alt:6C-6D-6E-6F': 'Dinosaur',
  'alt:70-71-72-73': 'Horned giant'
};

function parseTilesets(text) {
  const rows = [];
  for (const line of block(text, 'tilesets').split(/\r?\n/)) {
    const match = line.match(/tileset\s*<(.*?)>/);
    if (!match) continue;
    const words = [...match[1].matchAll(/#\$([0-9A-Fa-f]{4})/g)].map((entry) => Number.parseInt(entry[1], 16));
    if (words.length !== TILESET_BLOCKS_PER_SET) {
      throw new Error(`Tileset ${rows.length} has ${words.length} blocks, expected ${TILESET_BLOCKS_PER_SET}.`);
    }
    rows.push(words);
  }
  if (rows.length !== OBJECT_SET_COUNT) {
    throw new Error(`Expected ${OBJECT_SET_COUNT} tilesets, found ${rows.length}.`);
  }
  return rows;
}

function parseMapObjectSet(mapText, mapName) {
  const lines = mapText.split(/\r?\n/);
  let recordLine = -1;
  for (let index = 0; index < lines.length; index += 1) {
    if (/^\s*map-record\s*</.test(lines[index])) {
      recordLine = index;
      break;
    }
  }
  if (recordLine < 0) return null;
  let firstObject = recordLine;
  while (firstObject < lines.length && !/^\s*map-object(?:-copy)?\s*</.test(lines[firstObject])) firstObject += 1;
  if (firstObject >= lines.length) return null;
  const before = lines.slice(recordLine, firstObject).join('\n');
  const bracket = before.lastIndexOf('[');
  if (bracket < 0) throw new Error(`Missing object-list bracket in ${mapName}.`);
  const prefix = before.slice(0, bracket).trimEnd().replace(/,\s*$/, '');
  const match = prefix.match(/#([0-9A-Fa-f]{2})\s*$/);
  if (!match) throw new Error(`Could not parse _object_set before object list in ${mapName}.`);
  const objectSet = Number.parseInt(match[1], 16);
  if (objectSet >= OBJECT_SET_COUNT) throw new Error(`Object set ${match[1]} out of range in ${mapName}.`);
  return objectSet;
}

function hex2(value) {
  return value.toString(16).toUpperCase().padStart(2, '0');
}

function hex4(value) {
  return value.toString(16).toUpperCase().padStart(4, '0');
}

function hexRange(values) {
  const sorted = [...new Set(values)].sort((a, b) => a - b);
  if (sorted.length === 0) return '-';
  const parts = [];
  let start = sorted[0];
  let end = sorted[0];
  for (let index = 1; index < sorted.length; index += 1) {
    if (sorted[index] === end + 1) {
      end = sorted[index];
    } else {
      parts.push(start === end ? `$${hex2(start)}` : `$${hex2(start)}-$${hex2(end)}`);
      start = sorted[index];
      end = sorted[index];
    }
  }
  parts.push(start === end ? `$${hex2(start)}` : `$${hex2(start)}-$${hex2(end)}`);
  return parts.join(', ');
}

function hexSpan(values) {
  const sorted = [...new Set(values)].sort((a, b) => a - b);
  if (sorted.length === 0) return '-';
  const start = sorted[0];
  const end = sorted[sorted.length - 1];
  return start === end ? `$${hex2(start)}` : `$${hex2(start)}-$${hex2(end)}`;
}

function block(text, label) {
  const match = text.match(new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\[([\\s\\S]*?)^\\]`, 'm'));
  if (!match) throw new Error(`Missing source block ${label}.`);
  return match[1];
}

function parseHexBytesBlock(body) {
  const values = [];
  for (const line of body.split(/\r?\n/)) {
    const match = line.match(/^\s*#([0-9A-Fa-f]{2})\b/);
    if (match) values.push(Number.parseInt(match[1], 16));
  }
  return values;
}

function parseHexWordsBlock(body) {
  const values = [];
  for (const line of body.split(/\r?\n/)) {
    const match = line.match(/^\s*#\$([0-9A-Fa-f]{4})\b/);
    if (match) values.push(Number.parseInt(match[1], 16));
  }
  return values;
}

function parseFormationGroups(text) {
  const groups = [];
  for (const line of block(text, 'formation_groups').split(/\r?\n/)) {
    const match = line.match(/display-object-lookup-block\s*<(.*?)>/);
    if (!match) continue;
    const words = [...match[1].matchAll(/#\$([0-9A-Fa-f]{4})/g)].map((entry) => Number.parseInt(entry[1], 16));
    if (words.length !== FORMATION_GROUP_WORD_COUNT) {
      throw new Error(`Formation group ${groups.length} has ${words.length} words, expected ${FORMATION_GROUP_WORD_COUNT}.`);
    }
    groups.push(words);
  }
  if (groups.length !== FORMATION_GROUP_COUNT) {
    throw new Error(`Expected ${FORMATION_GROUP_COUNT} formation groups, found ${groups.length}.`);
  }
  return groups;
}

function parseMonsterData(text) {
  const cellTables = parseHexBytesBlock(block(text, 'formation_cell_tables'));
  const chanceTables = parseHexBytesBlock(block(text, 'formation_chance_tables'));
  if (cellTables.length !== CELL_TABLE_COUNT * CELLS_PER_TABLE) {
    throw new Error(`Expected ${CELL_TABLE_COUNT * CELLS_PER_TABLE} formation cell bytes, found ${cellTables.length}.`);
  }
  if (chanceTables.length !== CHANCE_TABLE_COUNT * CHANCES_PER_TABLE) {
    throw new Error(`Expected ${CHANCE_TABLE_COUNT * CHANCES_PER_TABLE} formation chance bytes, found ${chanceTables.length}.`);
  }

  const records = new Map();
  for (const [label, base] of [['monster_records', 0x00], ['monster_records_e0', 0xe0]]) {
    for (const line of block(text, label).split(/\r?\n/)) {
      const match = line.match(/^\s*monster-record\s*<\s*#\$([0-9A-F]{4}),\s*#([0-9A-F]{2}),\s*#([0-9A-F]{2}),/);
      if (!match) continue;
      const comment = line.match(/;\s*([0-9A-Fa-f]{2})\s*$/);
      const id = base + (comment ? Number.parseInt(comment[1], 16) : 0);
      if (records.has(id)) throw new Error(`Duplicate monster record 0x${hex2(id)}.`);
      records.set(id, {
        id,
        hp: Number.parseInt(match[1], 16),
        byte2: Number.parseInt(match[2], 16),
        family: Number.parseInt(match[3], 16)
      });
    }
  }
  if (records.size !== MONSTER_RECORD_COUNT) {
    throw new Error(`Expected ${MONSTER_RECORD_COUNT} monster records, found ${records.size}.`);
  }
  for (const id of [...Array(0xd0).keys(), ...Array.from({ length: 0x20 }, (_, index) => 0xe0 + index)]) {
    if (!records.has(id)) throw new Error(`Missing monster record 0x${hex2(id)}.`);
  }
  for (const cell of cellTables) {
    if (!records.has(cell)) throw new Error(`Formation cell table references missing monster 0x${hex2(cell)}.`);
  }
  return { cellTables, chanceTables, records };
}

function parseMonsterNames(text) {
  const names = new Map();
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^\s*(\d+)\s+0x[0-9A-F]+\s+\d+\s+(.*?)\s*$/);
    if (match) names.set(Number.parseInt(match[1], 10), match[2]);
  }
  if (names.size !== MONSTER_NAME_SLOT_COUNT) {
    throw new Error(`Expected ${MONSTER_NAME_SLOT_COUNT} EN monster names, found ${names.size}.`);
  }
  return names;
}

export function buildMonsterFamilies({ gaiaDir = DEFAULT_GAIA_DIR, namesPath = DEFAULT_NAMES_PATH } = {}) {
  const monsterDataPath = join(gaiaDir, 'system', 'display_objects', 'monster_data.asm');
  const formationTablesPath = join(gaiaDir, 'system', 'display_objects', 'formation_tables.asm');
  const mapTablesPath = join(gaiaDir, 'system', 'field', 'field_map_tables.asm');
  for (const [label, path] of [
    ['monster_data.asm', monsterDataPath],
    ['formation_tables.asm', formationTablesPath],
    ['field_map_tables.asm', mapTablesPath],
    ['EN monster-name dump', namesPath]
  ]) {
    if (!existsSync(path)) {
      throw new Error(`Missing ${label}: ${path}`);
    }
  }

  const monsterText = readFileSync(monsterDataPath, 'utf8');
  const formationText = readFileSync(formationTablesPath, 'utf8');
  const mapTablesText = readFileSync(mapTablesPath, 'utf8');
  const nameText = readFileSync(namesPath, 'utf8');
  const tilesets = parseTilesets(mapTablesText);
  const { cellTables, chanceTables, records } = parseMonsterData(monsterText);
  const groups = parseFormationGroups(formationText);
  const fixed = parseHexWordsBlock(block(formationText, 'formation_fixed'));
  if (fixed.length !== FORMATION_FIXED_COUNT) {
    throw new Error(`Expected ${FORMATION_FIXED_COUNT} fixed formations, found ${fixed.length}.`);
  }
  const names = parseMonsterNames(nameText);

  const monsterName = (id) => (names.has(id) ? names.get(id) : `#${hex2(id)}`);

  const chanceNibble = (word, cellIndex) => {
    const chanceTable = word >> 8;
    const table = chanceTables.slice(chanceTable * CHANCES_PER_TABLE, (chanceTable + 1) * CHANCES_PER_TABLE);
    const row = Math.floor(cellIndex / 4);
    const column = cellIndex % 4;
    const value = table[row * 2 + Math.floor(column / 2)];
    // FormationChanceRead: 1-based columns 1 and 3 (0-based columns 0 and 2)
    // use the high nibble; columns 2 and 4 use the low nibble.
    return column % 2 === 0 ? value >> 4 : value & 0x0f;
  };

  const formationInfo = (word) => {
    const low = word & 0xff;
    const high = word >> 8;
    if (low >= CELL_TABLE_COUNT || high >= CHANCE_TABLE_COUNT) {
      throw new Error(`Formation word 0x${hex4(word)} is outside the 64 x 64 table range.`);
    }
    const cells = cellTables.slice(low * CELLS_PER_TABLE, (low + 1) * CELLS_PER_TABLE);
    const monsters = [];
    let mask = 0;
    for (let cellIndex = 0; cellIndex < CELLS_PER_TABLE; cellIndex += 1) {
      const cell = cells[cellIndex];
      const chance = chanceNibble(word, cellIndex);
      if (chance <= 0) continue;
      const record = records.get(cell);
      if (!record) throw new Error(`Formation word 0x${hex4(word)} references missing monster 0x${hex2(cell)}.`);
      monsters.push({
        id: cell,
        idHex: hex2(cell),
        name: monsterName(cell),
        family: record.family,
        chance
      });
      mask |= record.family;
    }
    return { word, mask, monsters };
  };

  const allWords = [...new Set([...groups.flat(), ...fixed])].sort((a, b) => a - b);
  const infoByWord = new Map(allWords.map((word) => [word, formationInfo(word)]));
  const allGroupLows = Array.from({ length: FORMATION_GROUP_COUNT }, (_, index) => index);
  const allFixedLows = Array.from({ length: FORMATION_FIXED_COUNT }, (_, index) => 0x80 + index);

  const symbolDetail = (low) => {
    let detail;
    let words;
    if (low < 0x80) {
      const groupIndex = low & 0x0f;
      const groupWords = groups[groupIndex];
      const reachableWords = groupWords.slice(0, REACHABLE_GROUP_WORD_COUNT);
      const entries = groupWords.map((word, index) => {
        const info = infoByWord.get(word);
        return {
          index,
          word,
          wordHex: hex4(word),
          mask: info.mask,
          monsterIds: [...new Set(info.monsters.map((monster) => monster.idHex))].sort(),
          reachable: index < REACHABLE_GROUP_WORD_COUNT
        };
      });
      words = [...new Set(reachableWords)].sort((a, b) => a - b);
      detail = {
        low,
        lowHex: hex2(low),
        event: `0E${hex2(low)}`,
        kind: 'group',
        group: groupIndex,
        fixedIndex: null,
        groupEntries: entries
      };
    } else {
      const fixedIndex = low & 0x7f;
      const word = fixed[fixedIndex];
      words = [word];
      detail = {
        low,
        lowHex: hex2(low),
        event: `0E${hex2(low)}`,
        kind: 'fixed',
        group: null,
        fixedIndex,
        groupEntries: null
      };
    }
    const infos = words.map((word) => infoByWord.get(word));
    const masks = [...new Set(infos.map((info) => info.mask))].sort((a, b) => a - b);
    const union = masks.reduce((combined, mask) => combined | mask, 0);
    const monsterIds = [...new Set(infos.flatMap((info) => info.monsters.map((monster) => monster.id)))]
      .sort((a, b) => a - b);
    detail = {
      ...detail,
      formationWords: words,
      formationWordsHex: words.map(hex4),
      familyMasks: masks,
      unionMask: union,
      monsterIds,
      monsterIdsHex: monsterIds.map(hex2),
      monsters: monsterIds.map((monsterId) => ({
        id: monsterId,
        idHex: hex2(monsterId),
        name: monsterName(monsterId),
        family: records.get(monsterId).family
      }))
    };
    return detail;
  };

  const symbolDetails = new Map();
  for (const low of [...allGroupLows, ...allFixedLows]) {
    symbolDetails.set(low, symbolDetail(low));
  }

  const mapFiles = listFiles(gaiaDir)
    .filter((file) => file.endsWith('_map.asm'))
    .sort();
  if (mapFiles.length === 0) throw new Error(`No *_map.asm files found under ${gaiaDir}.`);
  const objectPattern = new RegExp(
    `map-object\\s*<\\s*${Array.from({ length: 9 }, () => '#([0-9A-Fa-f]{2})').join(',\\s*')}`
  );
  const copyPattern = /^\s*map-object-copy\s*</;
  const objects = [];
  const spriteClassInfo = new Map();
  for (const path of mapFiles) {
    const mapText = readFileSync(path, 'utf8');
    const mapName = basename(dirname(path));
    const objectSet = parseMapObjectSet(mapText, mapName);
    let slot = 0;
    mapText.split(/\r?\n/).forEach((line, lineIndex) => {
      if (copyPattern.test(line)) {
        slot += 1;
        return;
      }
      const match = line.match(objectPattern);
      if (!match) return;
      const objectSlot = slot;
      slot += 1;
      const values = match.slice(1).map((value) => Number.parseInt(value, 16));
      const event = values[6] | (values[7] << 8);
      if ((event >> 8) !== 0x0e) return;
      const low = event & 0xff;
      const detail = symbolDetails.get(low);
      if (!detail) throw new Error(`Unknown contact symbol 0E${hex2(low)} in ${relative(ROOT, path)}:${lineIndex + 1}.`);
      if (objectSet === null) throw new Error(`Contact object has no map _object_set in ${relative(ROOT, path)}:${lineIndex + 1}.`);
      const block = values[5] & 0x1f;
      if (block >= 0x18) {
        throw new Error(`Contact sprite uses single_tile_blocks (block 0x${hex2(block)}) in ${relative(ROOT, path)}:${lineIndex + 1}.`);
      }
      const descriptor = tilesets[objectSet][block];
      const fileIdx = descriptor & 0x7f;
      const isAlt = (values[4] & 0x80) !== 0;
      let spriteClass;
      let tileBlocks;
      if (isAlt) {
        tileBlocks = [0, 1, 2, 3].map((offset) => {
          const nextDescriptor = tilesets[objectSet][block + offset];
          if (nextDescriptor === undefined) {
            throw new Error(`Alt sprite block 0x${hex2(block + offset)} is outside tileset ${hex2(objectSet)} in ${mapName}.`);
          }
          const nextFileIdx = nextDescriptor & 0x7f;
          if (nextFileIdx !== fileIdx + offset) {
            throw new Error(`Alt sprite blocks are not consecutive in ${mapName}:0x${hex2(block)}.`);
          }
          return nextFileIdx;
        });
        spriteClass = `alt:${tileBlocks.map(hex2).join('-')}`;
      } else {
        tileBlocks = [fileIdx];
        spriteClass = `std:${hex2(fileIdx)}`;
      }
      if (!Object.prototype.hasOwnProperty.call(SPRITE_CLASS_LABELS, spriteClass)) {
        throw new Error(`Missing sprite class label for ${spriteClass} in ${mapName}.`);
      }
      if (!spriteClassInfo.has(spriteClass)) {
        spriteClassInfo.set(spriteClass, {
          key: spriteClass,
          kind: isAlt ? 'alt' : 'standard',
          label: SPRITE_CLASS_LABELS[spriteClass],
          fileIdx,
          tileBlocks,
          objects: 0,
          maps: new Set()
        });
      }
      const classInfo = spriteClassInfo.get(spriteClass);
      classInfo.objects += 1;
      classInfo.maps.add(mapName);
      objects.push({
        map: mapName,
        file: basename(path),
        line: lineIndex + 1,
        object: hex2(objectSlot),
        event: `0E${hex2(low)}`,
        low,
        lowHex: hex2(low),
        kind: detail.kind,
        group: detail.group,
        fixedIndex: detail.fixedIndex,
        flag: hex2(values[0]),
        range: hex2(values[1]),
        x: hex2(values[2]),
        y: hex2(values[3]),
        facingMove: hex2(values[4]),
        gfx: hex2(values[5]),
        objectSet: hex2(objectSet),
        spriteClass,
        spriteClassIndex: null,
        familyMasks: detail.familyMasks,
        unionMask: detail.unionMask,
        monsterIdsHex: detail.monsterIdsHex
      });
    });
  }
  if (objects.length === 0) throw new Error('No $0Exx contact map objects found.');

  const spriteClasses = [...spriteClassInfo.values()]
    .sort((left, right) => {
      if (left.kind !== right.kind) return left.kind === 'standard' ? -1 : 1;
      return left.fileIdx - right.fileIdx;
    })
    .map((info, index) => ({
      index,
      key: info.key,
      kind: info.kind,
      label: info.label,
      tileBlocks: info.tileBlocks.map(hex2),
      objects: info.objects,
      maps: [...info.maps].sort()
    }));
  const classIndexByKey = new Map(spriteClasses.map((entry) => [entry.key, entry.index]));
  for (const object of objects) {
    object.spriteClassIndex = classIndexByKey.get(object.spriteClass);
  }

  const counts = new Map();
  const mapsByLow = new Map();
  for (const object of objects) {
    counts.set(object.low, (counts.get(object.low) ?? 0) + 1);
    if (!mapsByLow.has(object.low)) mapsByLow.set(object.low, new Set());
    mapsByLow.get(object.low).add(object.map);
  }
  for (const [low, detail] of symbolDetails) {
    detail.occurrences = counts.get(low) ?? 0;
    detail.maps = [...(mapsByLow.get(low) ?? [])].sort();
  }

  const familyGroups = new Map();
  for (const record of records.values()) {
    if (!familyGroups.has(record.family)) familyGroups.set(record.family, []);
    familyGroups.get(record.family).push(record.id);
  }
  const families = [...familyGroups.keys()].sort((a, b) => a - b).map((mask) => {
    if (!(mask in FAMILY_LABELS)) throw new Error(`Unexpected monster family mask 0x${mask.toString(16)}.`);
    const ids = familyGroups.get(mask).sort((a, b) => a - b);
    return {
      mask,
      maskHex: `0x${mask.toString(16).toUpperCase()}`,
      label: FAMILY_LABELS[mask],
      count: ids.length,
      monsterIds: ids,
      monsterIdsHex: ids.map(hex2),
      monsters: ids.map((id) => ({ id, idHex: hex2(id), name: monsterName(id) }))
    };
  });

  const usedSymbols = [...symbolDetails.values()]
    .filter((detail) => detail.occurrences > 0)
    .sort((a, b) => a.low - b.low);

  const payload = {
    schemaVersion: 1,
    title: 'RS1 contact battle symbols to monster families',
    source: {
      generator: 'tools/build-monster-families.mjs',
      monsterData: 'gaia-games/local/rs1/extracted/jp/system/display_objects/monster_data.asm',
      formationTables: 'gaia-games/local/rs1/extracted/jp/system/display_objects/formation_tables.asm',
      fieldMapTables: 'gaia-games/local/rs1/extracted/jp/system/field/field_map_tables.asm',
      mapRecords: 'gaia-games/local/rs1/extracted/jp/*/*/*_map.asm',
      enNames: 'work/artifacts/dump/en-monster-names.txt',
      enNameSlots: MONSTER_NAME_SLOT_COUNT
    },
    familyByte: {
      address: 'monster_records + monster_id*16 + 3',
      battleUnitCopy: '$0B',
      bits: 3,
      maskValuesSeen: [...familyGroups.keys()].sort((a, b) => a - b),
      notes: [
        'event_effect_holy_grail/slayer test battle unit +$0B against byte 2 of the action record; the mask is OR-ed per alive unit.',
        'Family 0 is the absence of any family bit, not a distinct bit.',
        'No monster has mask 3 or 7; 7 appears only as the union of monsters in a formation.'
      ]
    },
    formationModel: {
      selection: 'event low < 0x80: formation_groups[low & 0x0F][bucket + variant], bucket 0-15 from eventRank $1125 thresholds and variant 0-6 (group word index 22 is unreachable); low >= 0x80: formation_fixed[low & 0x7F]',
      word: 'low byte = 16-cell formation cell table, high byte = 8-byte chance table',
      chanceNibble: 'columns 1 and 3 (1-based) use the high nibble, columns 2 and 4 use the low nibble; cell opens when RandomBelow(15) < nibble',
      cellByteZero: 'cell byte 0 is monster ID 00 (Zombie), not an empty cell; a cell opens only when its chance nibble is > 0',
      zeroWord: 'formation word $0000 opens cell table 0 cell 0 (monster 00 Zombie): chance table 0 gives cell 0 chance 15 and all other cells zero chance; it is not an empty formation',
      maskRule: 'OR the family bytes of every opened cell (chance nibble > 0); rotation by $15FC does not change the set of cell/chance pairs',
      groupWordCount: FORMATION_GROUP_WORD_COUNT,
      reachableGroupWordCount: REACHABLE_GROUP_WORD_COUNT
    },
    families,
    spriteClasses,
    symbols: usedSymbols,
    objects
  };

  const markdown = renderMonsterFamilies(payload);
  return {
    payload,
    markdown,
    summary: {
      objects: objects.length,
      symbols: usedSymbols.length,
      families: families.length,
      spriteClasses: spriteClasses.length
    }
  };
}

function formatHexList(values) {
  return values.map((value) => `\`0x${value.toString(16).toUpperCase()}\``).join(', ') || '-';
}

export function renderMonsterFamilies(payload) {
  const lines = [];
  const objects = payload.objects;
  const symbols = payload.symbols;
  const allMonsters = payload.families.flatMap((family) => family.monsters);
  const placeholderIds = allMonsters.filter((monster) => monster.name.startsWith('#')).map((monster) => monster.id);

  lines.push('# RS1 Monster Families and Contact Battle Symbols');
  lines.push('');
  lines.push(`This reference maps the ${objects.length} \`$0Exx\` contact map objects to the 3-bit monster`);
  lines.push('family mask used by the battle engine and to the visible contact-symbol sprite');
  lines.push('class resolved from the map tile set. It is the data basis for the family masks');
  lines.push('and for the sprite-class-keyed FRIENDLY talk quotes. Generated by');
  lines.push('`tools/build-monster-families.mjs`; exact per-object and');
  lines.push('per-symbol data lives in [rs1-monster-families.json](rs1-monster-families.json).');
  lines.push('');
  lines.push('## Family byte');
  lines.push('');
  lines.push('- Source: `monster_records + monster_id * 16 + 3` in');
  lines.push('  `gaia-games/local/rs1/extracted/jp/system/display_objects/monster_data.asm`.');
  lines.push('- `MonsterStatsCopy` copies record +3 to battle unit +`$0B`.');
  lines.push('- `event_effect_holy_grail` / slayer test unit +`$0B` against byte 2 of the action');
  lines.push('  record (the two masks share at least one bit), confirming it as the 3-bit');
  lines.push('  monster family mask.');
  lines.push('- Family `0` means no family bit is set. No monster has mask `3` or `7`;');
  lines.push('  mask `7` appears only as the OR of different monsters in one formation.');
  lines.push('');
  lines.push('| Mask | Monsters | Meaning / examples |');
  lines.push('|---:|---:|---|');
  for (const family of payload.families) {
    const examples = family.monsters.slice(0, 8).map((monster) => monster.name).join(', ');
    const suffix = family.count > 8 ? ', ...' : '';
    lines.push(`| \`0x${family.mask.toString(16).toUpperCase()}\` | ${family.count} | ${family.label} -- ${examples}${suffix} |`);
  }
  lines.push('');
  if (placeholderIds.length > 0) {
    lines.push(`Monster names come from the ${payload.source.enNameSlots}-slot EN monster-name table`);
    lines.push(`(IDs \`$00-$BF\`). ${placeholderIds.length} records (${hexRange(placeholderIds)}) have no EN name slot and use`);
    lines.push('`#XX` placeholder IDs.');
    lines.push('');
  }
  lines.push('Full family 0 and mixed-family monster lists are in the JSON.');
  lines.push('');
  lines.push(`## Contact symbol sprite classes (${payload.spriteClasses.length})`);
  lines.push('');
  lines.push('The visible map symbol is resolved from the map record `_object_set` byte and');
  lines.push('the object graphics block (`gfx & 0x1F`) through the 32 x 24 `tilesets` table');
  lines.push('in `field_map_tables.asm`; the descriptor low 7 bits name the `tile_block_XX`');
  lines.push('file. Facing/move `$143E` bit 7 selects the Alt 32x32 sprite, which reads four');
  lines.push('consecutive tile blocks. At runtime the class key is');
  lines.push('`tilesetOffset + block * 2 + alt` (32 object sets x 24 blocks x 2, 1,536 entries);');
  lines.push('standard and Alt classes share no tile block. Index is the canonical class');
  lines.push('order used by the FRIENDLY quote streams (`0x88 + index`, fallback `0xA9`).');
  lines.push('');
  lines.push('| Index | Key | Label | Tile blocks | Objects | Maps |');
  lines.push('|---:|---|---|---|---:|---|');
  for (const spriteClass of payload.spriteClasses) {
    const shownMaps = spriteClass.maps.slice(0, 4).join(', ');
    const mapText = spriteClass.maps.length > 4 ? `${shownMaps}, ... (${spriteClass.maps.length} total)` : shownMaps;
    lines.push(`| ${spriteClass.index} | \`${spriteClass.key}\` | ${spriteClass.label} | ${spriteClass.tileBlocks.map((value) => `\`${value}\``).join(', ')} | ${spriteClass.objects} | ${mapText} |`);
  }
  lines.push('');
  lines.push('## Formation selection and mask rule');
  lines.push('');
  lines.push('- `DisplayEngineInitRoll` passes `A` low = `$0Exx` low byte and `X` = event rank');
  lines.push('  (`$7E:1125-$1126`) to `FormationStart` / `FormationSelect`.');
  lines.push('- Low byte `< $80`: group = `low & 0x0F`; bucket 0-15 comes from');
  lines.push('  `formation_value_thresholds` on the event rank, plus a weighted random');
  lines.push('  variant 0-6. The word is `formation_groups[group][bucket + variant]`');
  lines.push(`  (${payload.formationModel.groupWordCount} source words per group; index 22 is unreachable).`);
  lines.push('- Low byte `>= $80`: fixed entry `formation_fixed[low & 0x7F]`.');
  lines.push('- Formation word: low byte selects a 64 x 16 cell table; high byte selects a');
  lines.push('  64 x 8 chance table (two cells per byte). For 1-based columns 1 and 3 the');
  lines.push('  high nibble is the chance, for columns 2 and 4 the low nibble; a cell opens');
  lines.push('  when `RandomBelow(15)` is below that nibble. Cell byte `0` is monster ID `$00`');
  lines.push('  (Zombie), not an empty cell.');
  lines.push('- Formation mask = OR of the family bytes of every opened cell (chance nibble');
  lines.push('  greater than 0). Rotation by `$15FC` changes positions, not the set of');
  lines.push('  cell/chance pairs.');
  lines.push('- Cell table `0x38` (cells `E0-E3`) is never referenced by any formation word.');
  lines.push('- Formation word `$0000` opens cell table 0 cell 0 (monster `$00` Zombie):');
  lines.push('  chance table 0 gives cell 0 chance 15 and all other cells zero chance. It is');
  lines.push('  not an empty formation.');
  lines.push('');
  lines.push('## Contact symbol coverage');
  lines.push('');
  const groupObjects = objects.filter((object) => object.kind === 'group');
  const fixedObjects = objects.filter((object) => object.kind === 'fixed');
  const groupLows = groupObjects.map((object) => object.low);
  const fixedLows = fixedObjects.map((object) => object.low);
  const distinctLows = [...new Set(objects.map((object) => object.low))];
  lines.push(`- ${groupObjects.length} group symbols (${hexSpan(groupLows)}), ${fixedObjects.length} fixed symbols (${hexSpan(fixedLows)}); ${distinctLows.length} distinct`);
  lines.push('  low-byte events.');
  lines.push(`- Every fixed symbol resolves to one formation word: ${fixedObjects.length}/${fixedObjects.length} are deterministic and every one names monsters.`);
  const groupSymbols = symbols.filter((symbol) => symbol.kind === 'group');
  const stableGroups = groupSymbols.filter((symbol) => symbol.familyMasks.length === 1);
  lines.push(`- Group symbols depend on event rank and variant; only ${stableGroups.map((symbol) => symbol.lowHex).join(', ')} ${stableGroups.length === 1 ? 'stays' : 'stay'} within one mask (${stableGroups.map((symbol) => `\`0x${symbol.familyMasks[0].toString(16).toUpperCase()}\``).join(', ')}).`);
  lines.push('');
  lines.push('Union mask across the 507 objects:');
  lines.push('');
  const unionCounts = new Map();
  for (const object of objects) {
    unionCounts.set(object.unionMask, (unionCounts.get(object.unionMask) ?? 0) + 1);
  }
  lines.push('| Union mask | Objects |');
  lines.push('|---:|---:|');
  for (const mask of [...unionCounts.keys()].sort((a, b) => a - b)) {
    lines.push(`| \`0x${mask.toString(16).toUpperCase()}\` | ${unionCounts.get(mask)} |`);
  }
  lines.push('');
  const singleMask = objects.filter((object) => object.familyMasks.length === 1 && object.monsterIdsHex.length > 0).length;
  const multiMask = objects.filter((object) => object.familyMasks.length > 1).length;
  lines.push(`Single-mask objects: ${singleMask}; multi-mask objects: ${multiMask}.`);
  lines.push('');

  lines.push(`## Symbols (${symbols.length} distinct low bytes in map objects)`);
  lines.push('');
  lines.push('| Event | Kind | Source | Objects | Possible masks | Union | Fixed word | Monsters (all possible) |');
  lines.push('|---|---|---|---:|---|---:|---|---|');
  for (const symbol of symbols) {
    const source = symbol.kind === 'fixed'
      ? `fixed \`0x${hex2(symbol.fixedIndex)}\``
      : `group \`0x${symbol.group.toString(16).toUpperCase()}\``;
    const word = symbol.kind === 'fixed' ? symbol.formationWordsHex[0] : '-';
    const masks = formatHexList(symbol.familyMasks);
    let monsterText = symbol.monsters.map((monster) => monster.name).join(', ') || '-';
    if (monsterText.length > 180) monsterText = `${monsterText.slice(0, 177)}...`;
    lines.push(`| \`${symbol.event}\` | ${symbol.kind} | ${source} | ${symbol.occurrences} | ${masks} | \`0x${symbol.unionMask.toString(16).toUpperCase()}\` | ${word} | ${monsterText} |`);
  }
  lines.push('');
  lines.push('## Group formation entries (rank + variant index)');
  lines.push('');
  lines.push(`The source stores ${payload.formationModel.groupWordCount} words per group. \`FormationRollVariant\` returns 0-6 (the`);
  lines.push('eighth threshold byte is never selected), so index 22 (`bucket 15 + variant 7`)');
  lines.push('is unreachable; it is retained for completeness and marked `reachable: false` in');
  lines.push('the JSON. Each entry is `index=word/mask`; index is `bucket(0-15) + variant(0-6)`.');
  lines.push('');
  lines.push('```text');
  for (const symbol of groupSymbols) {
    const text = symbol.groupEntries
      .map((entry) => `${String(entry.index).padStart(2, '0')}=${entry.wordHex}/${entry.mask.toString(16).toUpperCase()}`)
      .join(' ');
    lines.push(`0x${symbol.group.toString(16).toUpperCase()}: ${text}`);
  }
  lines.push('```');
  lines.push('');
  const usedFixedSymbols = symbols.filter((symbol) => symbol.kind === 'fixed');
  lines.push(`## Fixed symbols used in map objects (${usedFixedSymbols.length} distinct low bytes)`);
  lines.push('');
  lines.push('| Event | Fixed index | Word | Mask | Monsters |');
  lines.push('|---|---:|---|---:|---|');
  for (const symbol of usedFixedSymbols) {
    const mask = symbol.familyMasks.length > 0 ? `\`0x${symbol.familyMasks[0].toString(16).toUpperCase()}\`` : '-';
    const monsters = symbol.monsters.map((monster) => monster.name).join(', ') || '-';
    lines.push(`| \`${symbol.event}\` | \`0x${hex2(symbol.fixedIndex)}\` | \`${symbol.formationWordsHex[0]}\` | ${mask} | ${monsters} |`);
  }
  lines.push('');
  lines.push(`## Contact map objects (${objects.length})`);
  lines.push('');
  lines.push('Columns: map, object slot, event, low byte, kind, sprite class, family masks for');
  lines.push('the symbol, union mask, and possible monster IDs. Object slot is the map-object');
  lines.push('entry index from the map record comment (map-object-copy entries are not repeated here).');
  lines.push('');
  lines.push('| Map | Obj | Event | Low | Kind | Sprite | Masks | Union | Monster IDs |');
  lines.push('|---|---:|---|---:|---|---|---|---:|---|');
  const sortedObjects = [...objects].sort((left, right) => {
    if (left.map !== right.map) return left.map < right.map ? -1 : 1;
    const leftObject = left.object ?? '';
    const rightObject = right.object ?? '';
    if (leftObject !== rightObject) return leftObject < rightObject ? -1 : 1;
    return left.line - right.line;
  });
  for (const object of sortedObjects) {
    const masks = formatHexList(object.familyMasks);
    let ids = object.monsterIdsHex.map((value) => `\`${value}\``).join(', ');
    if (ids.length === 0) ids = '-';
    if (ids.length > 120) ids = `${ids.slice(0, 117)}...`;
    lines.push(`| ${object.map} | ${object.object || '-'} | \`${object.event}\` | \`0x${object.lowHex}\` | ${object.kind} | \`${object.spriteClass}\` | ${masks} | \`0x${object.unionMask.toString(16).toUpperCase()}\` | ${ids} |`);
  }
  lines.push('');
  return `${lines.join('\n')}`;
}

export function validateMonsterFamiliesReference(payload) {
  if (!payload || payload.schemaVersion !== 1 || !Array.isArray(payload.families) || !Array.isArray(payload.spriteClasses) || !Array.isArray(payload.symbols) || !Array.isArray(payload.objects)) {
    throw new Error('Invalid monster-family reference payload.');
  }
  if (payload.spriteClasses.length === 0) throw new Error('Monster-family reference has no sprite classes.');
  const spriteClassKeys = new Set();
  for (let index = 0; index < payload.spriteClasses.length; index += 1) {
    const spriteClass = payload.spriteClasses[index];
    if (spriteClass.index !== index) throw new Error(`Sprite class index ${spriteClass.index} is out of order.`);
    if (typeof spriteClass.key !== 'string' || spriteClassKeys.has(spriteClass.key)) {
      throw new Error(`Invalid or duplicate sprite class key ${spriteClass.key}.`);
    }
    if (spriteClass.kind !== 'standard' && spriteClass.kind !== 'alt') {
      throw new Error(`Sprite class ${spriteClass.key} has an invalid kind.`);
    }
    if (typeof spriteClass.label !== 'string' || spriteClass.label.length === 0) {
      throw new Error(`Sprite class ${spriteClass.key} has no label.`);
    }
    if (!Array.isArray(spriteClass.tileBlocks) || spriteClass.tileBlocks.length !== (spriteClass.kind === 'alt' ? 4 : 1)) {
      throw new Error(`Sprite class ${spriteClass.key} has an invalid tileBlocks list.`);
    }
    if (!Number.isInteger(spriteClass.objects) || spriteClass.objects <= 0) {
      throw new Error(`Sprite class ${spriteClass.key} has an invalid object count.`);
    }
    if (!Array.isArray(spriteClass.maps) || spriteClass.maps.length === 0) {
      throw new Error(`Sprite class ${spriteClass.key} has no maps.`);
    }
    spriteClassKeys.add(spriteClass.key);
  }
  const monsterIds = new Set();
  for (const family of payload.families) {
    if (!Number.isInteger(family.mask) || family.mask < 0 || family.mask > 7) {
      throw new Error(`Invalid monster family mask ${family.mask}.`);
    }
    if (family.monsters.length !== family.count) {
      throw new Error(`Family mask ${family.mask} count mismatch.`);
    }
    for (const monster of family.monsters) {
      if (monsterIds.has(monster.id)) throw new Error(`Duplicate monster ID ${monster.idHex}.`);
      monsterIds.add(monster.id);
    }
  }
  if (monsterIds.size !== MONSTER_RECORD_COUNT) {
    throw new Error(`Expected ${MONSTER_RECORD_COUNT} monster records, found ${monsterIds.size}.`);
  }
  const symbolByLow = new Map();
  for (const symbol of payload.symbols) {
    if (symbolByLow.has(symbol.low)) throw new Error(`Duplicate symbol low ${symbol.lowHex}.`);
    if (!symbol.occurrences || symbol.occurrences <= 0) {
      throw new Error(`Symbol ${symbol.event} has no map objects and should not be in symbols.`);
    }
    const union = symbol.familyMasks.reduce((combined, mask) => combined | mask, 0);
    if (union !== symbol.unionMask) throw new Error(`Symbol ${symbol.event} union mask mismatch.`);
    if (symbol.familyMasks.some((mask) => !Number.isInteger(mask) || mask < 0 || mask > 7)) {
      throw new Error(`Symbol ${symbol.event} references a mask outside the 3-bit range.`);
    }
    if (symbol.kind === 'group') {
      if (!Array.isArray(symbol.groupEntries) || symbol.groupEntries.length !== FORMATION_GROUP_WORD_COUNT) {
        throw new Error(`Symbol ${symbol.event} needs ${FORMATION_GROUP_WORD_COUNT} group entries.`);
      }
      for (const entry of symbol.groupEntries) {
        if (entry.reachable !== (entry.index < REACHABLE_GROUP_WORD_COUNT)) {
          throw new Error(`Symbol ${symbol.event} has a bad reachable flag at index ${entry.index}.`);
        }
      }
    } else if (symbol.kind !== 'fixed' || symbol.groupEntries !== null) {
      throw new Error(`Symbol ${symbol.event} has invalid kind metadata.`);
    }
    symbolByLow.set(symbol.low, symbol);
  }
  const mountedKeys = new Set();
  const spriteClassCounts = new Map();
  for (const object of payload.objects) {
    const key = `${object.file}:${object.line}`;
    if (mountedKeys.has(key)) throw new Error(`Duplicate contact object ${key}.`);
    mountedKeys.add(key);
    if (typeof object.objectSet !== 'string' || !/^[0-9A-F]{2}$/.test(object.objectSet)) {
      throw new Error(`Object ${key} has an invalid objectSet.`);
    }
    if (!Number.isInteger(object.spriteClassIndex) || object.spriteClassIndex < 0 || object.spriteClassIndex >= payload.spriteClasses.length) {
      throw new Error(`Object ${key} has an invalid spriteClassIndex.`);
    }
    if (payload.spriteClasses[object.spriteClassIndex].key !== object.spriteClass) {
      throw new Error(`Object ${key} spriteClass does not match its index.`);
    }
    spriteClassCounts.set(object.spriteClass, (spriteClassCounts.get(object.spriteClass) ?? 0) + 1);
    const symbol = symbolByLow.get(object.low);
    if (!symbol || object.event !== symbol.event) throw new Error(`Object ${key} has no matching symbol.`);
    if (object.kind !== symbol.kind || object.unionMask !== symbol.unionMask) {
      throw new Error(`Object ${key} metadata does not match its symbol.`);
    }
    if (object.familyMasks.join(',') !== symbol.familyMasks.join(',')) {
      throw new Error(`Object ${key} family masks do not match its symbol.`);
    }
  }
  const occurrences = new Map();
  for (const object of payload.objects) occurrences.set(object.low, (occurrences.get(object.low) ?? 0) + 1);
  for (const symbol of payload.symbols) {
    if ((occurrences.get(symbol.low) ?? 0) !== symbol.occurrences) {
      throw new Error(`Symbol ${symbol.event} occurrence count is stale.`);
    }
  }
  for (const spriteClass of payload.spriteClasses) {
    const count = spriteClassCounts.get(spriteClass.key) ?? 0;
    if (count !== spriteClass.objects) {
      throw new Error(`Sprite class ${spriteClass.key} object count is stale.`);
    }
    const maps = [...new Set(payload.objects.filter((object) => object.spriteClass === spriteClass.key).map((object) => object.map))].sort();
    if (maps.join(',') !== spriteClass.maps.join(',')) {
      throw new Error(`Sprite class ${spriteClass.key} map list is stale.`);
    }
  }
  return {
    objects: payload.objects.length,
    symbols: payload.symbols.length,
    families: payload.families.length,
    spriteClasses: payload.spriteClasses.length
  };
}

export function checkMonsterFamiliesReference({
  jsonPath = MONSTER_FAMILIES_JSON_PATH,
  mdPath = MONSTER_FAMILIES_MD_PATH
} = {}) {
  if (!existsSync(jsonPath)) throw new Error(`Missing ${jsonPath}; run node tools/build-monster-families.mjs --write`);
  if (!existsSync(mdPath)) throw new Error(`Missing ${mdPath}; run node tools/build-monster-families.mjs --write`);
  const payload = JSON.parse(readFileSync(jsonPath, 'utf8'));
  const summary = validateMonsterFamiliesReference(payload);
  const expected = renderMonsterFamilies(payload);
  const current = readFileSync(mdPath, 'utf8').replace(/\r\n/g, '\n');
  if (current !== expected) {
    throw new Error('data/references/rs1-monster-families.md is out of date with rs1-monster-families.json; run node tools/build-monster-families.mjs --write');
  }
  return summary;
}

function main() {
  const args = process.argv.slice(2);
  const { flags } = parseArgs(args);
  const write = args.includes('--write');
  const check = args.includes('--check');
  const checkReference = args.includes('--check-reference');

  if (checkReference) {
    const summary = checkMonsterFamiliesReference();
    console.log(`rs1-monster-families.md matches rs1-monster-families.json (${summary.objects} objects, ${summary.symbols} symbols, ${summary.spriteClasses} sprite classes).`);
    return;
  }

  const gaiaDir = typeof flags.gaia === 'string' ? resolve(flags.gaia) : DEFAULT_GAIA_DIR;
  const namesPath = typeof flags.names === 'string' ? resolve(flags.names) : DEFAULT_NAMES_PATH;
  const built = buildMonsterFamilies({ gaiaDir, namesPath });
  const jsonText = `${JSON.stringify(built.payload, null, 2)}\n`;

  if (write) {
    writeText(MONSTER_FAMILIES_JSON_PATH, jsonText);
    writeText(MONSTER_FAMILIES_MD_PATH, built.markdown);
    console.log(`Wrote data/references/rs1-monster-families.json and .md (${built.summary.objects} objects, ${built.summary.symbols} symbols, ${built.summary.spriteClasses} sprite classes).`);
  }
  if (check) {
    if (!existsSync(MONSTER_FAMILIES_JSON_PATH) || !existsSync(MONSTER_FAMILIES_MD_PATH)) {
      throw new Error('Missing data/references/rs1-monster-families.json or .md; run node tools/build-monster-families.mjs --write');
    }
    const currentJson = readFileSync(MONSTER_FAMILIES_JSON_PATH, 'utf8').replace(/\r\n/g, '\n');
    const currentMd = readFileSync(MONSTER_FAMILIES_MD_PATH, 'utf8').replace(/\r\n/g, '\n');
    if (currentJson !== jsonText || currentMd !== built.markdown) {
      throw new Error('data/references/rs1-monster-families.json or .md is out of date; run node tools/build-monster-families.mjs --write');
    }
    console.log('rs1-monster-families.md and rs1-monster-families.json match generator output.');
  }
  if (!write && !check) {
    console.log(JSON.stringify({ summary: built.summary, gaiaDir, namesPath }, null, 2));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

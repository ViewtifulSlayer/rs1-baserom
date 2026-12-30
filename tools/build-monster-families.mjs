#!/usr/bin/env node
/**
 * Build data/references/rs1-monster-families.json and .md from the extracted
 * RS1 monster, formation and map data plus the EN monster-name table.
 *
 * Read-only inputs:
 *   - gaia-games extracted JP assembly:
 *     system/display_objects/monster_data.asm
 *     system/display_objects/formation_tables.asm
 *     * / *_map.asm (all map records)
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
  if (cellTables[0] !== 0) {
    throw new Error('Formation cell table 0 cell 0 must be empty.');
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
  for (const [label, path] of [
    ['monster_data.asm', monsterDataPath],
    ['formation_tables.asm', formationTablesPath],
    ['EN monster-name dump', namesPath]
  ]) {
    if (!existsSync(path)) {
      throw new Error(`Missing ${label}: ${path}`);
    }
  }

  const monsterText = readFileSync(monsterDataPath, 'utf8');
  const formationText = readFileSync(formationTablesPath, 'utf8');
  const nameText = readFileSync(namesPath, 'utf8');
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
      if (cell === 0) continue;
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
    return { word, mask, monsters, empty: monsters.length === 0 };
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
          empty: info.empty,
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
    const nonEmpty = infos.filter((info) => !info.empty);
    const masks = [...new Set(nonEmpty.map((info) => info.mask))].sort((a, b) => a - b);
    const union = masks.reduce((combined, mask) => combined | mask, 0);
    const monsterIds = [...new Set(infos.flatMap((info) => info.monsters.map((monster) => monster.id)))]
      .sort((a, b) => a - b);
    const emptyFormation = monsterIds.length === 0;
    detail = {
      ...detail,
      formationWords: words,
      formationWordsHex: words.map(hex4),
      familyMasks: masks,
      unionMask: union,
      emptyFormation,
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
  for (const path of mapFiles) {
    const mapText = readFileSync(path, 'utf8');
    const mapName = basename(dirname(path));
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
        familyMasks: detail.familyMasks,
        unionMask: detail.unionMask,
        monsterIdsHex: detail.monsterIdsHex
      });
    });
  }
  if (objects.length === 0) throw new Error('No $0Exx contact map objects found.');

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
      emptyCell: 'cell byte 0 is empty; cell table 0x38 (E0-E3) is never referenced by any formation word',
      zeroWord: 'formation word $0000 opens no monsters: cell table 0 cell 0 is empty and all other chance nibbles are zero',
      maskRule: 'OR the family bytes of every non-empty cell whose chance nibble is > 0; rotation by $15FC does not change the set of cell/chance pairs',
      groupWordCount: FORMATION_GROUP_WORD_COUNT,
      reachableGroupWordCount: REACHABLE_GROUP_WORD_COUNT
    },
    families,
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
      emptyFormations: usedSymbols.filter((symbol) => symbol.emptyFormation).length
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
  const emptyObjects = objects.filter((object) => object.monsterIdsHex.length === 0);

  lines.push('# RS1 Monster Families and Contact Battle Symbols');
  lines.push('');
  lines.push(`This reference maps the ${objects.length} \`$0Exx\` contact map objects to the 3-bit monster`);
  lines.push('family mask used by the battle engine. It is the data basis for per-family');
  lines.push('passive talk quotes. Generated by');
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
  lines.push('  when `RandomBelow(15)` is below that nibble. Cell byte `0` is empty.');
  lines.push('- Formation mask = OR of the family bytes of every non-empty cell whose chance');
  lines.push('  nibble is greater than 0. Rotation by `$15FC` changes positions, not the set');
  lines.push('  of cell/chance pairs.');
  lines.push('- Cell table `0x38` (cells `E0-E3`) is never referenced by any formation word.');
  lines.push('- Formation word `$0000` opens no monsters: cell table 0 has an empty cell 0 and');
  lines.push('  chance table 0 gives every other cell a zero chance. It is not a generic');
  lines.push('  family `0` formation.');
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
  lines.push(`- Every fixed symbol resolves to one formation word: ${fixedObjects.length}/${fixedObjects.length} are deterministic; ${fixedObjects.length - emptyObjects.filter((object) => object.kind === 'fixed').length} name monsters and ${emptyObjects.filter((object) => object.kind === 'fixed').length} is an empty formation.`);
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
  lines.push(`Single-mask objects: ${singleMask}; multi-mask objects: ${multiMask}; empty formations: ${emptyObjects.length}.`);
  lines.push('');

  const groupEmptyEntries = [];
  for (const symbol of groupSymbols) {
    for (const entry of symbol.groupEntries) {
      if (entry.empty) groupEmptyEntries.push({ symbol, entry });
    }
  }
  const emptySymbols = symbols.filter((symbol) => symbol.emptyFormation);
  if (emptyObjects.length > 0 || groupEmptyEntries.length > 0 || emptySymbols.length > 0) {
    lines.push('## Empty formations');
    lines.push('');
    lines.push('Formation word `$0000` opens no monsters and is not a generic family `0` formation.');
    lines.push('');
    for (const { symbol, entry } of groupEmptyEntries) {
      lines.push(`- Group \`0x${symbol.group.toString(16).toUpperCase()}\` index \`${hex2(entry.index)}\` (\`${symbol.event}\`) uses \`$${entry.wordHex}\`; the other group words still cover the symbol's listed family masks.`);
    }
    for (const symbol of emptySymbols.filter((entry) => entry.kind === 'fixed')) {
      const matches = emptyObjects.filter((object) => object.low === symbol.low);
      const where = matches.map((object) => `\`${object.event}\` in \`${object.map}\``).join(', ') || 'no contact object';
      lines.push(`- Fixed entry \`0x${hex2(symbol.fixedIndex)}\` uses \`$0000\` and is reached by ${where}; the JSON symbol has \`emptyFormation: true\` and no family masks.`);
    }
    lines.push('');
  }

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
  lines.push('Columns: map, object slot, event, low byte, kind, family masks for the symbol,');
  lines.push('union mask, and possible monster IDs. Object slot is the map-object entry index');
  lines.push('from the map record comment (map-object-copy entries are not repeated here).');
  lines.push('');
  lines.push('| Map | Obj | Event | Low | Kind | Masks | Union | Monster IDs |');
  lines.push('|---|---:|---|---:|---|---|---:|---|');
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
    lines.push(`| ${object.map} | ${object.object || '-'} | \`${object.event}\` | \`0x${object.lowHex}\` | ${object.kind} | ${masks} | \`0x${object.unionMask.toString(16).toUpperCase()}\` | ${ids} |`);
  }
  lines.push('');
  return `${lines.join('\n')}`;
}

export function validateMonsterFamiliesReference(payload) {
  if (!payload || payload.schemaVersion !== 1 || !Array.isArray(payload.families) || !Array.isArray(payload.symbols) || !Array.isArray(payload.objects)) {
    throw new Error('Invalid monster-family reference payload.');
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
  for (const object of payload.objects) {
    const key = `${object.file}:${object.line}`;
    if (mountedKeys.has(key)) throw new Error(`Duplicate contact object ${key}.`);
    mountedKeys.add(key);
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
  return { objects: payload.objects.length, symbols: payload.symbols.length, families: payload.families.length };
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
    console.log(`rs1-monster-families.md matches rs1-monster-families.json (${summary.objects} objects, ${summary.symbols} symbols).`);
    return;
  }

  const gaiaDir = typeof flags.gaia === 'string' ? resolve(flags.gaia) : DEFAULT_GAIA_DIR;
  const namesPath = typeof flags.names === 'string' ? resolve(flags.names) : DEFAULT_NAMES_PATH;
  const built = buildMonsterFamilies({ gaiaDir, namesPath });
  const jsonText = `${JSON.stringify(built.payload, null, 2)}\n`;

  if (write) {
    writeText(MONSTER_FAMILIES_JSON_PATH, jsonText);
    writeText(MONSTER_FAMILIES_MD_PATH, built.markdown);
    console.log(`Wrote data/references/rs1-monster-families.json and .md (${built.summary.objects} objects, ${built.summary.symbols} symbols, ${built.summary.emptyFormations} empty formations).`);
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

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  buildMonsterFamilies,
  checkMonsterFamiliesReference,
  DEFAULT_GAIA_DIR,
  DEFAULT_NAMES_PATH,
  MONSTER_FAMILIES_JSON_PATH,
  MONSTER_FAMILIES_MD_PATH,
  renderMonsterFamilies,
  validateMonsterFamiliesReference
} from '../../tools/build-monster-families.mjs';
import { PATHS } from '../lib/io.mjs';

const TOOL = join(PATHS.root, 'tools', 'build-monster-families.mjs');
const hasSource = existsSync(join(DEFAULT_GAIA_DIR, 'system', 'display_objects', 'monster_data.asm'))
  && existsSync(join(DEFAULT_GAIA_DIR, 'system', 'display_objects', 'formation_tables.asm'))
  && existsSync(join(DEFAULT_GAIA_DIR, 'system', 'field', 'field_map_tables.asm'))
  && existsSync(DEFAULT_NAMES_PATH);

function hex2(value) {
  return value.toString(16).toUpperCase().padStart(2, '0');
}

function hex4(value) {
  return value.toString(16).toUpperCase().padStart(4, '0');
}

function writeSyntheticSource() {
  const root = mkdtempSync(join(tmpdir(), 'rs1-monster-families-'));
  const gaiaDir = join(root, 'gaia');
  const monsterDir = join(gaiaDir, 'system', 'display_objects');
  const fieldDir = join(gaiaDir, 'system', 'field');
  const mapDir = join(gaiaDir, 'test_map', 'test_01');
  mkdirSync(monsterDir, { recursive: true });
  mkdirSync(fieldDir, { recursive: true });
  mkdirSync(mapDir, { recursive: true });

  const cellTables = [];
  for (let table = 0; table < 64; table += 1) {
    for (let cell = 0; cell < 16; cell += 1) {
      let value = 0;
      if (table === 0 && cell === 1) value = 0x01;
      if (table === 2 && cell === 1) value = 0x02;
      cellTables.push(`  #${hex2(value)}`);
    }
  }
  const chanceTables = [];
  for (let table = 0; table < 64; table += 1) {
    for (let row = 0; row < 8; row += 1) {
      let value = 0;
      if (table === 0 && row === 0) value = 0xf0;
      if ((table === 1 || table === 2) && row === 0) value = 0x0f;
      chanceTables.push(`  #${hex2(value)}`);
    }
  }

  const families = [0x0, 0x1, 0x2, 0x4, 0x5, 0x6];
  const monsterRecordLines = (count) => Array.from({ length: count }, (_, commentIndex) => {
    const id = commentIndex;
    const family = id === 0 || id === 1 ? 0x02 : id === 2 ? 0x04 : families[id % families.length];
    return `  monster-record < #$${hex4(0x0064 + commentIndex)}, #00, #${hex2(family)}, #00, &test, #00, #00 > ;${hex2(commentIndex)}`;
  });
  const monsterSource = [
    'formation_cell_tables [',
    ...cellTables,
    ']',
    'formation_chance_tables [',
    ...chanceTables,
    ']',
    'monster_records [',
    ...monsterRecordLines(0xd0),
    ']',
    'monster_records_e0 [',
    ...monsterRecordLines(0x20),
    ']'
  ].join('\n');

  const groupLines = [];
  for (let group = 0; group < 16; group += 1) {
    const words = Array.from({ length: 23 }, () => 0x0000);
    if (group === 0) words[1] = 0x0100;
    if (group === 1) words.fill(0x0202);
    groupLines.push(`  display-object-lookup-block < ${words.map((word) => `#$${hex4(word)}`).join(', ')} >`);
  }
  const fixedLines = Array.from({ length: 128 }, (_, index) => {
    if (index === 0) return `  #$${hex4(0x0100)}`;
    return `  #$${hex4(0x0000)}`;
  });
  const formationSource = [
    'formation_groups [',
    ...groupLines,
    ']',
    'formation_fixed [',
    ...fixedLines,
    ']'
  ].join('\n');

  const nameLines = Array.from({ length: 192 }, (_, slot) => `${slot} 0x${hex4(slot * 8)} 1 Test Monster ${slot}`);
  const tilesetLines = [];
  for (let set = 0; set < 32; set += 1) {
    const words = Array.from({ length: 24 }, () => 0);
    if (set === 2) words[0] = 0x004a; // tile_block_4A -> std:4A (Ogre)
    tilesetLines.push(`  tileset < ${words.map((word) => `#$${hex4(word)}`).join(', ')} >`);
  }
  const mapTablesSource = ['tilesets [', ...tilesetLines, ']'].join('\n');
  const mapLines = [
    '  map-record < #00, #00, #04, #00, #0A, #1C, #07, #08, [], #02, [',
    `    map-object < #00, #00, #00, #00, #00, #00, #00, #0E, #00 > ; group 0`,
    `    map-object-copy < #00, #00, #00, #00, #00, #00, #00, #00, #00 > ; copy`,
    `    map-object < #00, #00, #00, #00, #00, #00, #01, #0E, #00 > ; group 1`,
    `    map-object < #00, #00, #00, #00, #00, #00, #80, #0E, #00 > ; fixed 80`,
    `    map-object < #00, #00, #00, #00, #00, #00, #D3, #0E, #00 > ; fixed d3`,
    '  ] >'
  ].join('\n');

  writeFileSync(join(monsterDir, 'monster_data.asm'), monsterSource);
  writeFileSync(join(monsterDir, 'formation_tables.asm'), formationSource);
  writeFileSync(join(fieldDir, 'field_map_tables.asm'), mapTablesSource);
  writeFileSync(join(root, 'en-monster-names.txt'), nameLines.join('\n'));
  writeFileSync(join(mapDir, 'test_01_map.asm'), mapLines);
  return { root, gaiaDir, namesPath: join(root, 'en-monster-names.txt') };
}

test('tracked monster-family reference JSON is valid and Markdown matches the renderer', () => {
  const payload = JSON.parse(readFileSync(MONSTER_FAMILIES_JSON_PATH, 'utf8'));
  assert.deepEqual(validateMonsterFamiliesReference(payload), { objects: 507, symbols: 80, families: 6, spriteClasses: 33 });
  assert.deepEqual(
    payload.spriteClasses.map((spriteClass) => spriteClass.key),
    [
      'std:09', 'std:29', 'std:2A', 'std:2C', 'std:2D', 'std:2F', 'std:32',
      'std:35', 'std:36', 'std:37', 'std:3B', 'std:43', 'std:46', 'std:47',
      'std:48', 'std:49', 'std:4A', 'std:4B', 'std:4C', 'std:4D', 'std:4E',
      'std:4F', 'std:50', 'std:51', 'std:52', 'std:53', 'std:55', 'std:56',
      'std:5C', 'alt:64-65-66-67', 'alt:68-69-6A-6B', 'alt:6C-6D-6E-6F',
      'alt:70-71-72-73'
    ]
  );
  assert.equal(payload.spriteClasses.reduce((total, spriteClass) => total + spriteClass.objects, 0), 507);
  assert.ok(payload.objects.every((object) => payload.spriteClasses[object.spriteClassIndex].key === object.spriteClass));
  const markdown = readFileSync(MONSTER_FAMILIES_MD_PATH, 'utf8').replace(/\r\n/g, '\n');
  assert.equal(markdown, renderMonsterFamilies(payload));

  const check = spawnSync(process.execPath, [TOOL, '--check-reference'], {
    cwd: PATHS.root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' }
  });
  assert.equal(check.status, 0, `${check.stdout}\n${check.stderr}`);
  assert.match(check.stdout, /rs1-monster-families\.md matches rs1-monster-families\.json/);
});

test('monster-family reference treats cell byte 00 as Zombie and marks unreachable group slots', () => {
  const payload = JSON.parse(readFileSync(MONSTER_FAMILIES_JSON_PATH, 'utf8'));
  assert.equal(payload.families.reduce((total, family) => total + family.count, 0), 240);
  assert.equal(payload.symbols.length, 80);
  assert.ok(payload.symbols.every((symbol) => symbol.occurrences > 0));
  assert.equal(payload.objects.filter((object) => object.kind === 'group').length, 409);
  assert.equal(payload.objects.filter((object) => object.kind === 'fixed').length, 98);
  assert.ok(payload.symbols.every((symbol) => symbol.monsterIds.length > 0));
  assert.equal(payload.objects.filter((object) => object.monsterIdsHex.length === 0).length, 0);

  const zeroWordSymbol = payload.symbols.find((symbol) => symbol.event === '0ED3');
  assert.deepEqual(zeroWordSymbol.familyMasks, [2]);
  assert.equal(zeroWordSymbol.unionMask, 2);
  assert.deepEqual(zeroWordSymbol.monsterIds, [0]);
  assert.deepEqual(zeroWordSymbol.monsterIdsHex, ['00']);
  assert.deepEqual(zeroWordSymbol.monsters, [{ id: 0, idHex: '00', name: 'Zombie', family: 2 }]);
  const zeroWordObjects = payload.objects.filter((object) => object.event === '0ED3');
  assert.equal(zeroWordObjects.length, 1);
  assert.equal(zeroWordObjects[0].map, 'galessa_steppes_01');
  assert.deepEqual(zeroWordObjects[0].familyMasks, [2]);

  const group0 = payload.symbols.find((symbol) => symbol.event === '0E00');
  assert.deepEqual(group0.groupEntries[0], {
    index: 0,
    word: 0,
    wordHex: '0000',
    mask: 2,
    monsterIds: ['00'],
    reachable: true
  });
  assert.deepEqual(group0.groupEntries[1].monsterIds, ['00', '0C']);
  assert.ok(group0.monsterIds.includes(0));
  assert.ok(payload.symbols.find((symbol) => symbol.event === '0E08').monsterIds.includes(0));
  for (const symbol of payload.symbols.filter((entry) => entry.kind === 'group')) {
    assert.equal(symbol.groupEntries.length, 23);
    assert.ok(symbol.groupEntries.slice(0, 22).every((entry) => entry.reachable));
    assert.equal(symbol.groupEntries[22].reachable, false);
  }
  assert.equal(payload.families.flatMap((family) => family.monsters).filter((monster) => monster.name.startsWith('#')).length, 48);
  const markdown = readFileSync(MONSTER_FAMILIES_MD_PATH, 'utf8');
  assert.match(markdown, /Cell byte `0` is monster ID `\$00`/);
  assert.doesNotMatch(markdown, /## Empty formations/);
});

test('monster-family generator matches tracked references and --check passes', {
  skip: hasSource ? false : 'local extracted source or EN monster-name dump not present'
}, () => {
  const built = buildMonsterFamilies();
  assert.deepEqual(built.payload, JSON.parse(readFileSync(MONSTER_FAMILIES_JSON_PATH, 'utf8')));
  assert.equal(built.markdown, readFileSync(MONSTER_FAMILIES_MD_PATH, 'utf8').replace(/\r\n/g, '\n'));
  assert.deepEqual(built.summary, { objects: 507, symbols: 80, families: 6, spriteClasses: 33 });

  const check = spawnSync(process.execPath, [TOOL, '--check'], {
    cwd: PATHS.root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' }
  });
  assert.equal(check.status, 0, `${check.stdout}\n${check.stderr}`);
  assert.match(check.stdout, /rs1-monster-families\.md and rs1-monster-families\.json match generator output/);
});

test('monster-family generator and reference check work on a synthetic source tree', () => {
  const fixture = writeSyntheticSource();
  try {
    const built = buildMonsterFamilies({ gaiaDir: fixture.gaiaDir, namesPath: fixture.namesPath });
    assert.equal(built.payload.objects.length, 4);
    assert.equal(built.payload.symbols.length, 4);
    assert.deepEqual(built.summary, { objects: 4, symbols: 4, families: 6, spriteClasses: 1 });
    assert.equal(built.payload.objects[0].objectSet, '02');
    assert.equal(built.payload.objects[0].spriteClass, 'std:4A');
    assert.equal(built.payload.objects[0].spriteClassIndex, 0);
    assert.deepEqual(built.payload.spriteClasses, [
      {
        index: 0,
        key: 'std:4A',
        kind: 'standard',
        label: 'Ogre',
        tileBlocks: ['4A'],
        objects: 4,
        maps: ['test_01']
      }
    ]);

    const group0 = built.payload.symbols.find((symbol) => symbol.event === '0E00');
    assert.deepEqual(group0.groupEntries[0].monsterIds, ['00']);
    assert.equal(group0.groupEntries[0].mask, 0x2);
    assert.equal(group0.groupEntries[1].wordHex, '0100');
    assert.deepEqual(group0.familyMasks, [0x2]);
    const fixedZeroWord = built.payload.symbols.find((symbol) => symbol.event === '0ED3');
    assert.deepEqual(fixedZeroWord.familyMasks, [0x2]);
    assert.deepEqual(fixedZeroWord.monsterIds, [0]);
    assert.equal(built.payload.objects.find((object) => object.event === '0E01').object, '02');
    assert.equal(built.payload.symbols.find((symbol) => symbol.event === '0E80').monsters[0].name, 'Test Monster 1');
    assert.doesNotMatch(built.markdown, /## Empty formations/);
    validateMonsterFamiliesReference(built.payload);

    const jsonPath = join(fixture.root, 'reference.json');
    const mdPath = join(fixture.root, 'reference.md');
    writeFileSync(jsonPath, `${JSON.stringify(built.payload, null, 2)}\n`);
    writeFileSync(mdPath, built.markdown);
    assert.deepEqual(checkMonsterFamiliesReference({ jsonPath, mdPath }), { objects: 4, symbols: 4, families: 6, spriteClasses: 1 });
    writeFileSync(mdPath, `${built.markdown}\nstale\n`);
    assert.throws(() => checkMonsterFamiliesReference({ jsonPath, mdPath }), /out of date/);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

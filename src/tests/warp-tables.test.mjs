import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  buildWarpTables,
  loadAreaNames,
  loadGaiaGroups,
  loadWarpLabels,
  normalizeWarpLabels,
  parseGaiaGroups,
  renderWarpTables,
  WARP_LABELS_PATH,
  WARP_TABLES_PATH
} from '../../tools/build-warp-tables.mjs';
import { PATHS } from '../lib/io.mjs';
import { loadTarget } from '../lib/rom.mjs';

const TOOL = join(PATHS.root, 'tools', 'build-warp-tables.mjs');
const jpRomPath = join(PATHS.roms, 'romancing-saga-jp.sfc');
const hasRom = existsSync(jpRomPath);
const jp = hasRom ? loadTarget('jp', { rom: jpRomPath }) : null;
const areaNames = loadAreaNames();
const labels = loadWarpLabels();
const gaiaGroups = loadGaiaGroups();
const built = jp ? buildWarpTables({ data: jp.data, areaNames, labels, gaiaGroups }) : null;
const markdown = built ? renderWarpTables(built) : null;
const byWord = built ? new Map(built.entries.map((entry) => [entry.word, entry])) : null;

function tableRows(text) {
  const rows = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (!/^\| [0-9A-F]{2} \| [0-9A-F]{2} \| [0-9A-F]{4} \|/.test(line)) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    rows.set(Number.parseInt(cells[2], 16), {
      low: cells[0],
      high: cells[1],
      word: cells[2],
      areaMap: cells[3],
      areaId: cells[4],
      scene: cells[5],
      subMap: cells[6],
      warpDestination: cells[7]
    });
  }
  return rows;
}

test('warp-table generator output matches the tracked Markdown and --check passes', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  const onDisk = readFileSync(WARP_TABLES_PATH, 'utf8').replace(/\r\n/g, '\n');
  assert.equal(onDisk, markdown);

  const check = spawnSync(process.execPath, [TOOL, '--check'], {
    cwd: PATHS.root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' }
  });
  assert.equal(check.status, 0, `${check.stdout}\n${check.stderr}`);
  assert.match(check.stdout, /rs1-warp-tables\.md matches generator output/);
});

test('warp tables cover all 1,024 words and classify the ROM entries', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  assert.equal(built.entries.length, 1024);
  assert.equal(built.entries[0].word, 0x0500);
  assert.equal(built.entries[1023].word, 0x08ff);
  assert.deepEqual(
    built.entries.map((entry) => entry.word),
    Array.from({ length: 1024 }, (_, index) => 0x0500 + index)
  );
  assert.deepEqual(built.counts, {
    total: 1024,
    normal: 810,
    unused: 200,
    special: 2,
    stale: 12,
    subMapLabels: 54,
    areaMapOverrides: 0,
    gaiaMapped: 812,
    gaiaScenes: 227,
    gaiaAreas: 70,
    gaiaAreaMismatches: 7
  });

  const first = byWord.get(0x0500);
  assert.equal(first.kind, 'normal');
  assert.equal(first.w0Hex, '101B');
  assert.equal(first.w1Hex, '4F2D');
  assert.equal(first.record, 0x1b);
  assert.equal(first.facing, 1);
  assert.equal(first.x, 45);
  assert.equal(first.y, 79);
  assert.equal(first.areaId, 0x00);
  assert.equal(first.areaMap, 'Melvir');
  assert.equal(first.gaiaScene, 'melvir_01');
  assert.equal(first.gaiaSceneId, 27);
  assert.equal(first.gaiaAreaId, 0x00);
  assert.equal(first.gaiaAreaCode, '$00');
  assert.equal(first.gaiaAreaMap, 'Melvir');
  assert.equal(first.gaiaAreaMismatch, false);
  assert.equal(first.subMap, 'South Entrance');
  assert.equal(first.warpDestination, 'X: 45 / Y: 79');

  const sewer = byWord.get(0x0520);
  assert.equal(sewer.areaId, 0x3b);
  assert.equal(sewer.areaMap, 'Melvir Sewer');
  assert.equal(sewer.subMap, 'Pirate Hideout');
  assert.equal(sewer.warpDestination, 'X: 50 / Y: 57');

  const voidRoom = byWord.get(0x0530);
  assert.equal(voidRoom.kind, 'normal');
  assert.equal(voidRoom.areaId, 0x03);
  assert.equal(voidRoom.areaMap, 'Loban');
  assert.equal(voidRoom.subMap, '*unused*');
  assert.equal(voidRoom.warpDestination, 'X: 49 / Y: 58');

  const sentinelMap = byWord.get(0x08fe);
  assert.equal(sentinelMap.kind, 'special');
  assert.equal(sentinelMap.areaMap, '*Previous map (+1 Y)*');
  assert.equal(sentinelMap.warpDestination, '');
  assert.equal(byWord.get(0x08ff).kind, 'special');

  const stale = byWord.get(0x0854);
  assert.equal(stale.kind, 'stale');
  assert.equal(stale.record, 0x114);
  assert.equal(stale.areaMap, '*Stale record $114*');
  assert.equal(stale.gaiaScene, '');
  assert.equal(stale.gaiaAreaId, null);
  assert.equal(byWord.get(0x085f).areaMap, '*Stale record $11F*');

  const unused = byWord.get(0x05f4);
  assert.equal(unused.kind, 'unused');
  assert.equal(unused.areaMap, '*Unused*');
  assert.equal(unused.gaiaScene, '');
  assert.equal(unused.warpDestination, '');

  for (const word of [0x0800, 0x08fc]) {
    const entry = byWord.get(word);
    assert.equal(entry.kind, 'normal');
    assert.equal(entry.record, 0x112);
    assert.equal(entry.areaMap, 'Melvir');
    assert.equal(entry.warpDestination, 'X: 0 / Y: 0');
  }
});

test('manual Sub Map labels recovered from git HEAD and the working copy are preserved', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  const expectedSubMaps = {
    0x0500: 'South Entrance',
    0x0501: 'Weapon Shop 1',
    0x0502: 'Weapon Shop 2',
    0x0511: "Patrick's House",
    0x0520: 'Pirate Hideout',
    0x052f: 'Locked House Door',
    0x0530: '*unused*',
    0x0531: "Monica's Room w/ Protags",
    0x0532: 'Outside Locked Room',
    0x0533: 'Secret Corridor',
    0x0538: '*unused*',
    0x0539: 'Secret Corridor Stairs'
  };
  for (const [word, label] of Object.entries(expectedSubMaps)) {
    assert.equal(labels.get(Number(word)).subMap, label);
    assert.equal(byWord.get(Number(word)).subMap, label);
  }
  assert.deepEqual(labels.get(0x0530), { subMap: '*unused*' });
  assert.equal(labels.size, 54);
  for (const [word, entry] of labels) {
    assert.ok(
      entry.subMap.length <= 24,
      `Sub Map label $${word.toString(16).toUpperCase().padStart(4, '0')} exceeds the 24-character preview limit`
    );
    assert.equal(entry.areaMap, undefined, 'the 0530 Area Map override should be removed');
  }

  const rows = tableRows(markdown);
  assert.equal(rows.get(0x0500).subMap, 'South Entrance');
  assert.equal(rows.get(0x0501).subMap, 'Weapon Shop 1');
  assert.equal(rows.get(0x0530).areaMap, 'Loban');
  assert.equal(rows.get(0x0530).subMap, '*unused*');
  assert.equal(rows.get(0x0531).subMap, "Monica's Room w/ Protags");

  const sidecar = JSON.parse(readFileSync(WARP_LABELS_PATH, 'utf8'));
  assert.equal(sidecar.schemaVersion, 1);
  assert.equal(sidecar.labels['0500'].subMap, 'South Entrance');
  assert.equal(sidecar.labels['0502'].subMap, 'Weapon Shop 2');
  assert.deepEqual(sidecar.labels['0530'], { subMap: '*unused*' });
  assert.equal(sidecar.labels['0530'].areaMap, undefined);
});

test('sidecar labels survive regeneration and new manual labels are kept', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  const extended = new Map(labels);
  extended.set(0x0600, { subMap: 'New Manual Label' });
  const rebuilt = buildWarpTables({ data: jp.data, areaNames, labels: extended, gaiaGroups });
  const rows = tableRows(renderWarpTables(rebuilt));
  assert.equal(rows.get(0x0500).subMap, 'South Entrance');
  assert.equal(rows.get(0x0600).subMap, 'New Manual Label');
  assert.equal(rebuilt.counts.subMapLabels, 55);
});

test('Gaia groups add scene variants and area ids without overriding literal record areas', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  assert.equal(gaiaGroups.scenes.size, 227);
  assert.equal(gaiaGroups.words.size, 812);

  const row = byWord.get(0x0500);
  assert.equal(row.gaiaScene, 'melvir_01');
  assert.equal(row.gaiaAreaId, 0x00);

  const aliasWords = [0x0680, 0x0687, 0x068d, 0x0736, 0x0739, 0x0743, 0x0744];
  for (const word of aliasWords) {
    const entry = byWord.get(word);
    assert.equal(entry.kind, 'normal');
    assert.equal(entry.gaiaAreaMismatch, true);
  }
  for (const word of [0x0680, 0x0687, 0x068d]) {
    const entry = byWord.get(word);
    assert.equal(entry.areaId, 0x0a);
    assert.equal(entry.areaMap, 'Kant Isle');
    assert.equal(entry.gaiaAreaId, 0x1c);
    assert.equal(entry.gaiaAreaCode, '$1C');
    assert.equal(entry.gaiaAreaMap, "Assassins' Guild");
    assert.equal(entry.gaiaScene, 'assassins_guild_01');
  }
  for (const word of [0x0736, 0x0739, 0x0743, 0x0744]) {
    const entry = byWord.get(word);
    assert.equal(entry.areaId, 0x01);
    assert.equal(entry.areaMap, 'Mazewood');
    assert.equal(entry.gaiaAreaId, 0x24);
    assert.equal(entry.gaiaAreaCode, '$24');
    assert.equal(entry.gaiaAreaMap, 'Valhalland');
    assert.equal(entry.gaiaScene, 'valhalland_01');
  }

  const sentinelMap = byWord.get(0x08fe);
  assert.equal(sentinelMap.kind, 'special');
  assert.equal(sentinelMap.gaiaAreaId, 0x00);
  assert.equal(sentinelMap.gaiaScene, 'melvir_11');
  const sentinel = byWord.get(0x08ff);
  assert.equal(sentinel.kind, 'special');
  assert.equal(sentinel.gaiaScene, 'melvir_01');

  const rows = tableRows(markdown);
  assert.equal(rows.get(0x0500).areaId, '$00');
  assert.equal(rows.get(0x0500).scene, 'melvir_01');
  assert.equal(rows.get(0x0680).areaMap, 'Kant Isle');
  assert.equal(rows.get(0x0680).areaId, '$0A');
  assert.equal(rows.get(0x0680).scene, 'assassins_guild_01');
  assert.equal(rows.get(0x0854).scene, '');
  assert.equal(rows.get(0x08fe).scene, '');
});

test('Gaia group parsing rejects duplicate words', () => {
  assert.throws(
    () =>
      parseGaiaGroups({
        a: {
          description: 'area-name id $01',
          scenes: { s1: { id: 1, description: 'map ids $0500, $0501' } }
        },
        b: {
          description: 'area-name id $02',
          scenes: { s2: { id: 2, description: 'map ids $0501' } }
        }
      }),
    /listed in both/
  );
});

test('warp-table Markdown has all banks and 64 low-nibble blocks', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  assert.match(markdown, /^[\x00-\x7F]*$/);
  assert.equal((markdown.match(/^### \$7E15F1 = \$0[5-8] \(words \$0[5-8]00-\$0[5-8]FF\)$/gm) ?? []).length, 4);
  assert.equal(
    (markdown.match(/^\| 00\s+\| 01\s+\| Word\s+\| Area Map\s+\| Area ID\s+\| Scene\s+\| Sub Map\s+\| Warp Destination\s+\|$/gm) ?? []).length,
    64
  );
  assert.equal(tableRows(markdown).size, 1024);
  assert.equal((markdown.match(/^\| [0-9A-F]{2} \| [0-9A-F]{2} \| 0[5-8][0-9A-F]{2} \|/gm) ?? []).length, 1024);
});

test('invalid sidecar entries are rejected', () => {
  assert.throws(() => normalizeWarpLabels({ labels: { '04FF': { subMap: 'x' } } }), /outside \$0500-\$08FF/);
  assert.throws(() => normalizeWarpLabels({ labels: { '0500': { subMap: '' } } }), /must not be empty/);
  assert.throws(() => normalizeWarpLabels({ labels: { '0500': { subMap: 3 } } }), /must be a string/);
});

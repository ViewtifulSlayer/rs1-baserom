import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  buildFieldCommandTables,
  CITY_OVERLAY_BRANCHES,
  FIELD_COMMAND_TABLES_PATH,
  renderFieldCommandTables
} from '../../tools/build-field-command-tables.mjs';
import { loadAudioTrackMetadata } from '../../tools/audio-track-metadata.mjs';
import { PATHS } from '../lib/io.mjs';
import { loadTarget } from '../lib/rom.mjs';

const TOOL = join(PATHS.root, 'tools', 'build-field-command-tables.mjs');
const jpRomPath = join(PATHS.roms, 'romancing-saga-jp.sfc');
const hasRom = existsSync(jpRomPath);
const jp = hasRom ? loadTarget('jp', { rom: jpRomPath }) : null;
const built = jp ? buildFieldCommandTables(jp.data) : null;
const markdown = built ? renderFieldCommandTables(built) : null;

test('field-command table generator output matches the tracked Markdown and --check passes', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  const onDisk = readFileSync(FIELD_COMMAND_TABLES_PATH, 'utf8').replace(/\r\n/g, '\n');
  assert.equal(onDisk, markdown);

  const check = spawnSync(process.execPath, [TOOL, '--check'], {
    cwd: PATHS.root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' }
  });
  assert.equal(check.status, 0, `${check.stdout}\n${check.stderr}`);
  assert.match(check.stdout, /rs1-field-command-tables\.md matches generator output/);
});

test('field-command table covers the 16 dispatch classes and their indexed tables', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  assert.deepEqual(built.counts, {
    classes: 16,
    rewardEntries: 256,
    itemRewards: 256,
    goldRewards: 231,
    jewelRewards: 25,
    audioSequences: 45,
    audioZeroEntries: 19,
    audioOutOfBounds: 64,
    audioRaw: 128,
    shopEntries: 64,
    shopStockItems: 228,
    shopUnusedEntries: 7,
    magicSchools: 10,
    magicShopEntries: 32,
    magicStockRows: 80,
    magicFillerEntries: 12,
    cityOverlayEntries: 32,
    eventBattleRecords: 128,
    eventBattleEmpty: 46
  });
  assert.deepEqual(
    built.kinds.map((entry) => entry.handler),
    [0xc0c4, 0xc0c4, 0xc0c4, 0xc0c4, 0xbef7, 0xbad6, 0xbad6, 0xbad6, 0xbad6, 0xc0ff, 0xc0ff, 0xc0aa, 0xc0ff, 0xbecc, 0xc11a, 0xbefc]
  );

  assert.deepEqual(built.rewards[0], {
    index: 0,
    raw: 0x05,
    itemId: 5,
    gold: 100,
    jewels: null,
    flagByte: 0x10fd,
    flagBit: 0
  });
  const jewel = built.rewards.find((entry) => entry.index === 0x0d);
  assert.equal(jewel.raw, 0xe1);
  assert.equal(jewel.gold, null);
  assert.equal(jewel.jewels, 97);

  assert.equal(built.shops.length, 0x40);
  assert.deepEqual(built.shops[0], {
    index: 0,
    low: 0,
    command: 0x0c00,
    empty: false,
    items: [
      { slot: 0, itemId: 4, name: 'Iron Sword', price: 180 },
      { slot: 1, itemId: 8, name: 'Axe', price: 490 },
      { slot: 2, itemId: 20, name: 'Bow', price: 260 },
      { slot: 3, itemId: 129, name: 'Bronze Armor', price: 440 }
    ]
  });
  assert.deepEqual(
    built.shops.filter((entry) => entry.empty).map((entry) => entry.low),
    [0x18, 0x3a, 0x3b, 0x3c, 0x3d, 0x3e, 0x3f]
  );
  assert.deepEqual(
    built.shops[0x39].items.map((item) => [item.itemId, item.name, item.price]),
    [
      [88, 'Raincloud Armlet', 10000],
      [167, 'Squall Shoes', 10000],
      [150, "Fire God's Halo", 10000],
      [15, 'Ice Sword', 30000]
    ]
  );
  assert.deepEqual(
    built.shops[0x1a].items.map((item) => [item.itemId, item.name, item.price]),
    [
      [2, 'Vernie Rapier', 1600],
      [14, 'Vernie Sword', 9690],
      [30, 'Vernie Shield', 1330],
      [136, 'Vernie Armor', 4000]
    ]
  );

  assert.equal(built.magicShops.length, 0x20);
  const fireBasic = built.magicShops.find((entry) => entry.low === 0x40);
  assert.equal(fireBasic.mode, 'basic');
  assert.equal(fireBasic.schoolName, 'Fire');
  assert.deepEqual(fireBasic.entries[0], {
    slot: 0,
    index: 0,
    nameSlot: 256,
    name: 'Hellfire',
    price: 150,
    level: 1,
    stock: true
  });
  const mirageAdvanced = built.magicShops.find((entry) => entry.low === 0x59);
  assert.equal(mirageAdvanced.mode, 'advanced');
  assert.equal(mirageAdvanced.schoolName, 'Mirage');
  assert.equal(mirageAdvanced.entries[7].name, 'Phantom Dragon');
  assert.equal(mirageAdvanced.entries[7].price, 9900);
  assert.equal(mirageAdvanced.entries[7].level, 10);
  const filler = built.magicShops.find((entry) => entry.low === 0x4a);
  assert.equal(filler.filler, true);
  assert.equal(filler.schoolName, null);
  assert.equal(filler.entries[0].name, 'Hypno-Blade');
  assert.equal(filler.entries[0].price, null);
  assert.equal(filler.entries[0].level, null);
  assert.equal(filler.entries[0].stock, false);
  assert.equal(built.magicShops.filter((entry) => entry.filler).length, 12);

  assert.equal(built.audio.length, 0x80);
  assert.deepEqual(built.audio[0], { index: 0, pointer: 0x04d2c0, kind: 'sequence' });
  assert.equal(built.audio[0x2c].kind, 'sequence');
  assert.ok(built.audio[0x2c].pointer > 0);
  assert.equal(built.audio[0x2d].kind, 'none');
  assert.equal(built.audio[0x40].kind, 'out-of-bounds');
  const audioMetadata = loadAudioTrackMetadata();
  assert.deepEqual(
    Object.keys(audioMetadata.tracks).map((key) => Number.parseInt(key, 16)).sort((a, b) => a - b),
    built.audio.filter((entry) => entry.kind === 'sequence').map((entry) => entry.index),
    'audio track sidecar should cover every sequence entry in the ROM pointer table'
  );

  const city60 = built.city[0];
  assert.equal(city60.index, 0);
  assert.equal(city60.param, 0x60);
  assert.equal(city60.sound, 0x16);
  assert.equal(city60.word, 0x0690);
  assert.equal(city60.tablePath, false);
  assert.equal(city60.soundPointer, 0x052ffe);
  assert.deepEqual(city60.destination, {
    kind: 'normal',
    areaId: 0x32,
    areaCode: '$32',
    areaMap: 'Water D. Temple',
    subMap: '',
    gaiaScene: 'water_d_temple_01',
    warpDestination: 'X: 7 / Y: 14'
  });
  assert.equal(built.city[0x18].param, 0x78);
  assert.equal(built.city[0x18].word, 0x06ab);
  assert.equal(built.city[0x18].tablePath, true);
  assert.equal(built.city[0x18].destination.areaMap, 'Old Castle');
  assert.equal(built.city[0x1f].destination.areaMap, 'Crystal City');
  assert.ok(built.city.slice(0, 24).every((entry) => entry.tablePath === false));
  assert.ok(built.city.slice(24).every((entry) => entry.tablePath === true));

  assert.deepEqual(built.battles[0], {
    index: 0,
    command: 0x0e80,
    low: 0x80,
    pre: 0x0123,
    middle: 0x034e,
    post: 0x016e
  });
  const lastBattle = built.battles.at(-1);
  assert.equal(lastBattle.low, 0xff);
  assert.deepEqual([lastBattle.pre, lastBattle.middle, lastBattle.post], [0x00ff, 0x00ff, 0x00ff]);
});

test('city-overlay reference maps event script 12\'s eight special branches and table gate', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  assert.equal(CITY_OVERLAY_BRANCHES.length, 8);
  assert.deepEqual(
    CITY_OVERLAY_BRANCHES.map((entry) => [entry.order, entry.special, entry.check, entry.handler]),
    [
      [1, 'F8', 'low == $F8', 'BE9B'],
      [2, 'FD', 'low == $FD', 'BF2C'],
      [3, '2C', 'low == $2C', 'C031'],
      [4, 'F0', 'low == $F0', 'C46D'],
      [5, 'F4', 'low == $F4', 'C4C0'],
      [6, '40', 'low < $40', 'BA8D'],
      [7, '60', 'low < $60', 'C1C3'],
      [8, '80', 'low >= $80', 'BD77']
    ]
  );
  for (const entry of CITY_OVERLAY_BRANCHES) {
    assert.match(markdown, new RegExp(`\\| ${entry.order}\\s+\\| \\$${entry.special}\\s+\\| ${entry.check.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+\\| \\$1D:${entry.handler} \\|`));
  }
  assert.match(markdown, /Rows `\$60-\$77` are present in the table but are skipped by this dispatcher/);
  assert.match(markdown, /fall through to `\$15F0 = \$0FF1`/);
  assert.match(markdown, /rows `\$78-\$7F` play the row sound id/);
});

test('field-command Markdown lists the 0C00-0C3F shop stock with ROM prices', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  assert.match(markdown, /## \$0C00-\$0C3F shop stock/);
  assert.match(markdown, /64 shop entries \(228 stocked items, 7 unused\)/);
  assert.match(markdown, /\| 00\s+\| 0C00\s+\| 1\s+\| 4\s+\| Iron Sword\s+\| 180\s+\|/);
  assert.match(markdown, /\| 1A\s+\| 0C1A\s+\| 4\s+\| 136\s+\| Vernie Armor\s+\| 4000\s+\|/);
  assert.match(markdown, /\| 18\s+\| 0C18\s+\| -\s+\| -\s+\| unused\s+\| -\s+\|/);
  assert.match(markdown, /\| 3F\s+\| 0C3F\s+\| -\s+\| -\s+\| unused\s+\| -\s+\|/);
});

test('field-command Markdown lists the 0C40-0C5F magic-shop basic and advanced school stocks', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  assert.match(markdown, /## \$0C40-\$0C5F magic shops/);
  assert.match(markdown, /10 magic schools \(80 stock rows across 32 entries, 12 filler\)/);
  assert.match(markdown, /\| 0\s+\| Fire\s+\| 0C40\s+\| 0C50\s+\| Incinerate \(9200\)\s+\|/);
  assert.match(markdown, /\| 9\s+\| Mirage\s+\| 0C49\s+\| 0C59\s+\| Phantom Dragon \(9900\)\s+\|/);
  assert.match(markdown, /\| Fire\s+\| 1\s+\| 0\s+\| 256\s+\| Hellfire\s+\| 150\s+\| 1\s+\| basic \+ advanced\s+\|/);
  assert.match(markdown, /\| Mirage\s+\| 8\s+\| 79\s+\| 335\s+\| Phantom Dragon\s+\| 9900\s+\| 10\s+\| advanced only\s+\|/);
  assert.match(markdown, /\| A\s+\| 0C4A\s+\| 0C5A\s+\| 336-343\s+\| Hypno-Blade, Blade Dance/);
  assert.match(markdown, /\| F\s+\| 0C4F\s+\| 0C5F\s+\| 376-383\s+\| Tomahawk, Full Moon Slash/);
});

test('field-command Markdown decodes the 0C60-0C7F city-overlay entries and table gate', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  assert.match(markdown, /The eight live rows `\$78-\$7F` dispatch to Old Castle,/);
  assert.match(markdown, /\| 60\s+\| 0C60\s+\| \$16\s+\| \$0690\s+\| \$052FFE\s+\| fallback \$0FF1 \| Water D\. Temple\s+\| \$32\s+\| water_d_temple_01\s+\|\s+\| X: 7 \/ Y: 14\s+\|/);
  assert.match(markdown, /\| 68\s+\| 0C68\s+\| \$0C\s+\| \$0522\s+\| \$05095A\s+\| fallback \$0FF1 \| Melvir\s+\| \$00\s+\| melvir_01\s+\| North Sewer Passage \| X: 69 \/ Y: 39\s+\|/);
  assert.match(markdown, /\| 73\s+\| 0C73\s+\| \$00\s+\| \$0500\s+\| \$04D2C0\s+\| fallback \$0FF1 \| Melvir\s+\| \$00\s+\| melvir_01\s+\| South Entrance\s+\| X: 45 \/ Y: 79\s+\|/);
  assert.match(markdown, /\| 78\s+\| 0C78\s+\| \$00\s+\| \$06AB\s+\| \$04D2C0\s+\| dispatch\s+\| Old Castle\s+\| \$27\s+\| old_castle_01\s+\|\s+\| X: 57 \/ Y: 66\s+\|/);
  assert.match(markdown, /\| 7F\s+\| 0C7F\s+\| \$11\s+\| \$0600\s+\| \$051592\s+\| dispatch\s+\| Crystal City\s+\| \$2B\s+\| crystal_city_01\s+\|\s+\| X: 63 \/ Y: 95\s+\|/);
});

test('field-command Markdown documents the picker, battle split and screen-effect selectors', {
  skip: hasRom ? false : 'local JP ROM not present'
}, () => {
  assert.match(markdown, /## \$0D00-\$0DFF world-map picker/);
  assert.match(markdown, /kind `\$0D` at entry `\+3` switches/);
  assert.match(markdown, /## \$0E00-\$0EFF battles/);
  assert.match(markdown, /0E00-0E7F` are ordinary battle ids/);
  assert.match(markdown, /\| FF\s+\| 0FFF\s+\| Field_FlashWhite when \$180D = \$FF; otherwise no-op\s+\|/);
  assert.match(markdown, /`0EFF` \(record `\$7F`, all three words/);
  assert.match(markdown, /231 gold, 25 jewel/);
});

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  EXTRACTED_ROOT,
  MAP_ARGS_TILES_PATH,
  loadMapArgsTilesInputs
} from '../../tools/build-map-args-tiles.mjs';
import { PATHS } from '../lib/io.mjs';

const TOOL = join(PATHS.root, 'tools', 'build-map-args-tiles.mjs');
const jpRomPath = join(PATHS.roms, 'romancing-saga-jp.sfc');
const hasInputs = existsSync(jpRomPath) && existsSync(EXTRACTED_ROOT);
const skip = hasInputs ? false : 'local JP ROM or extracted Gaia map inputs not present';
const built = hasInputs ? loadMapArgsTilesInputs({ romPath: jpRomPath }) : null;

const B1F6_COORDS = [
  [7, 11],
  [36, 11],
  [65, 11],
  [94, 11],
  [7, 35],
  [65, 35],
  [97, 39],
  [60, 31]
];

test('map args generator output matches the tracked Markdown and --check passes', { skip }, () => {
  const onDisk = readFileSync(MAP_ARGS_TILES_PATH, 'utf8').replace(/\r\n/g, '\n');
  assert.equal(onDisk, built.markdown);

  const check = spawnSync(process.execPath, [TOOL, '--check'], {
    cwd: PATHS.root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' }
  });
  assert.equal(check.status, 0, `${check.stdout}\n${check.stderr}`);
  assert.match(check.stdout, /rs1-map-args-tiles\.md matches generator output/);
});

test('map args decoder covers every record and keeps recorded slots distinct from _args leftovers', { skip }, () => {
  assert.deepEqual(built.counts, {
    records: 227,
    recordsWithSlots: 218,
    recordsWithoutSlots: 9,
    argsLists: 224,
    argsPairs: 1182,
    unusedArgsPairs: 83,
    slots: 1104,
    argsBackedSlots: 1099,
    spillSlots: 5,
    effectiveTriggers: 1557,
    duplicateRecordings: 13,
    zeroTileSlots: 1,
    conditionalCommands: 29,
    conditionalSensitiveRecords: 2,
    oddArgsRecords: 5,
    noArgsRecords: 3,
    sharedStreamGroups: 22,
    sharedStreamGroupsWithSlots: 22,
    totalCommands: 22667
  });

  assert.equal(built.plotOnlyWarningRecordSlots, 0);
  assert.ok(built.plotOnlyWarnings > 0);

  for (const record of built.records) {
    record.slots.forEach((slot, index) => {
      assert.equal(slot.index, index);
      assert.equal(slot.argsByteOffset, index * 2);
      assert.equal(slot.wordStatus, index < record.argsPairs ? 'args' : 'spill');
      assert.ok(slot.positions.length === 0 || slot.positions.every(([x, y]) => x < 128 && y < 128));
    });
  }

  const spillRecords = built.records.flatMap((record) =>
    record.spillSlots.map((slot) => [record.scene, slot.word])
  );
  assert.deepEqual(spillRecords, [
    ['aurefont_07', 0x4fb1],
    ['eugenstadt_02', 0xa1a3],
    ['mirsaburg_02', 0x9bdd],
    ['northpoint_01', 0xb322],
    ['under_desert_06', 0xb7e0]
  ]);

  const crystalCity = built.records.find((record) => record.scene === 'crystal_city_01');
  assert.equal(crystalCity.symbol, 'map_record_8228');
  assert.equal(crystalCity.argsPairs, 13);
  assert.equal(crystalCity.streams.length, 1);
  assert.equal(crystalCity.streams[0].commands.length, 121);
  assert.equal(crystalCity.streams[0].slots.length, 0);
  assert.equal(crystalCity.slots.length, 0);
  assert.ok(
    built.markdown.includes('These records never advance `$EA`, so their `_args` pairs (when present) are not step-trigger words.')
  );
  assert.ok(
    built.markdown.includes(
      '- `_args` words are consumed only by recording slots (`MapBuildRun` advances `$EA` after a record-mode command). The 9 zero-slot records never read their lists through MapBuild; any `_args` pairs they carry are not step-trigger words.'
    )
  );
  assert.ok(built.markdown.includes('Live-checked in debug-en on 2026-12-31'));
});

test('shared B1F6/B34F interiors map every slot to its exact tile coordinate and record word', { skip }, () => {
  assert.equal(built.counts.sharedStreamGroupsWithSlots, 22);
  const shared = built.sharedGroups.find(
    (group) => group.streamA === 'map_stream_16_B1F6' && group.streamB === 'map_stream_16_B34F'
  );
  assert.ok(shared);
  assert.equal(shared.hasSlots, true);
  assert.deepEqual([...shared.records].sort(), [
    'aurefont_02',
    'bruelle_02',
    'bruelle_03',
    'loban_02',
    'melvir_02',
    'melvir_03'
  ]);

  for (const scene of shared.records) {
    const record = built.records.find((entry) => entry.scene === scene);
    assert.deepEqual(record.slots.map((slot) => slot.positions), B1F6_COORDS.map(([x, y]) => [[x, y]]), scene);
    assert.deepEqual(record.effectiveTriggers.map((tile) => [tile.x, tile.y]), B1F6_COORDS, scene);
  }

  const melvir02 = built.records.find((record) => record.scene === 'melvir_02');
  assert.equal(melvir02.symbol, 'map_record_9201');
  assert.deepEqual(
    melvir02.slots.map((slot) => slot.word),
    [0x0772, 0x0773, 0x0771, 0x083c, 0x0819, 0x0532, 0x0514, 0x0533]
  );
  assert.deepEqual(melvir02.slots.map((slot) => slot.positions), [
    [[7, 11]],
    [[36, 11]],
    [[65, 11]],
    [[94, 11]],
    [[7, 35]],
    [[65, 35]],
    [[97, 39]],
    [[60, 31]]
  ]);

  const loban02 = built.records.find((record) => record.scene === 'loban_02');
  assert.equal(loban02.symbol, 'map_record_99C2');
  assert.equal(loban02.slots[5].word, 0x0532);
  assert.deepEqual(loban02.slots[5].positions, [[65, 35]]);

  assert.match(built.markdown, /^### melvir_02 \(`map_record_9201`\)$/m);
  assert.match(
    built.markdown,
    /^\| 5 \| A \| `\$00EE` \| `\$19` \| \+`\$000A` \| `\$0532` \| \(65,35\) \| Loban \/ Outside Locked Room \(X: 44 \/ Y: 38\) \|$/m
  );
  assert.match(
    built.markdown,
    /^\| 6 \| A \| `\$00F1` \| `\$19` \| \+`\$000C` \| `\$0514` \| \(97,39\) \| Melvir \/ Guardhouse Door \(X: 65 \/ Y: 50\) \|$/m
  );
});

test('shared BAA7/BB8B Palace interiors use runtime line order and live-checked trigger words', { skip }, () => {
  const shared = built.sharedGroups.find(
    (group) => group.streamA === 'map_stream_16_BAA7' && group.streamB === 'map_stream_16_BB8B'
  );
  assert.ok(shared);
  assert.equal(shared.hasSlots, true);
  assert.deepEqual([...shared.records].sort(), ['melvir_07', 'melvir_08', 'melvir_09']);

  const palaceSlots = [
    [[43, 107]],
    [[43, 73]],
    [[58, 121]],
    [[62, 106], [61, 106], [60, 106]],
    [[43, 52]],
    [[43, 31]]
  ];
  const palaceWords = [0x051a, 0x051c, 0x051d, 0x0519, 0x051b, 0x084f];
  for (const scene of shared.records) {
    const record = built.records.find((entry) => entry.scene === scene);
    assert.deepEqual(record.slots.map((slot) => slot.positions), palaceSlots, scene);
    assert.deepEqual(record.slots.map((slot) => slot.word), palaceWords, scene);
  }
  assert.equal(built.records.find((entry) => entry.scene === 'melvir_07').symbol, 'map_record_96DC');
  assert.equal(built.records.find((entry) => entry.scene === 'melvir_08').symbol, 'map_record_9785');
  assert.equal(built.records.find((entry) => entry.scene === 'melvir_09').symbol, 'map_record_98B0');

  assert.match(built.markdown, /^\| 3 \| `\$2D` \| \(62,106\), \(61,106\), \(60,106\) \|$/m);
  assert.match(
    built.markdown,
    /^\| 3 \| A \| `\$0084` \| `\$2D` \| \+`\$0006` \| `\$0519` \| \(62,106\), \(61,106\), \(60,106\) \| Melvir \/ Emperor's Palace Gate \(X: 47 \/ Y: 48\) \|$/m
  );
  assert.ok(built.markdown.includes('Also live-checked in debug-en on 2026-12-31'));
  assert.ok(built.markdown.includes('including the right-to-left `$0519` line'));

  // Every horizontal/vertical line slot lists the higher coordinate first.
  for (const record of built.records) {
    for (const slot of record.slots) {
      if (slot.high !== 2 || slot.positions.length < 2) continue;
      const sameX = slot.positions.every(([x]) => x === slot.positions[0][0]);
      const sameY = slot.positions.every(([, y]) => y === slot.positions[0][1]);
      for (let i = 1; i < slot.positions.length; i += 1) {
        if (sameX) assert.equal(slot.positions[i - 1][1], slot.positions[i][1] + 1, `${record.scene} slot ${slot.index}`);
        if (sameY) assert.equal(slot.positions[i - 1][0], slot.positions[i][0] + 1, `${record.scene} slot ${slot.index}`);
      }
    }
  }
});

test('rectangle-outline slots follow MapOpRect runtime order and are live-checked', { skip }, () => {
  const expected = [
    {
      scene: 'giants_village_01',
      symbol: 'map_record_F775',
      slot: 0,
      word: 0x06b7,
      positions: [[10, 18], [10, 19], [9, 18], [9, 19], [9, 19], [10, 19], [9, 18], [10, 18]]
    },
    {
      scene: 'jewel_beast_02',
      symbol: 'map_record_BB7F',
      slot: 0,
      word: 0x0747,
      positions: [[36, 10], [36, 11], [35, 10], [35, 11], [34, 10], [34, 11], [34, 11], [36, 11], [34, 10], [36, 10]]
    },
    {
      scene: 'tarmitta_01',
      symbol: 'map_record_ABCA',
      slot: 1,
      word: 0x067b,
      positions: [[93, 55], [93, 56], [92, 55], [92, 56], [91, 55], [91, 56], [91, 56], [93, 56], [91, 55], [93, 55]]
    }
  ];
  for (const item of expected) {
    const record = built.records.find((entry) => entry.scene === item.scene);
    assert.equal(record.symbol, item.symbol);
    assert.equal(record.slots[item.slot].word, item.word);
    assert.deepEqual(record.slots[item.slot].positions, item.positions, item.scene);
  }
  assert.match(
    built.markdown,
    /^\| 0 \| B \| `\$0065` \| `\$3D` \| \+`\$0000` \| `\$06B7` \| \(10,18\), \(10,19\), \(9,18\), \(9,19\), \(9,19\), \(10,19\), \(9,18\), \(10,18\) \| Old Castle \/ old_castle_05 \(X: 116 \/ Y: 114\) \|$/m
  );
  assert.ok(built.markdown.includes('the three rectangle-outline records'));
  assert.ok(built.markdown.includes('rect-outline-triggers-live.json'));
});

test('frozen_lake_01 conditional slot splits pass and skip branches and is live-checked', { skip }, () => {
  const record = built.records.find((entry) => entry.scene === 'frozen_lake_01');
  assert.equal(record.symbol, 'map_record_BF50');
  assert.deepEqual(record.slots.map((slot) => slot.word), [0x07bd, 0x0c72]);
  assert.deepEqual(record.slots.map((slot) => slot.positions), [[[57, 21]], [[53, 53]]]);
  assert.deepEqual(record.slots.map((slot) => slot.conditionalSensitive), [false, true]);
  assert.equal(record.conditionalSensitive.length, 1);
  assert.equal(record.conditionalSensitive[0].index, 1);
  assert.match(
    built.markdown,
    /^\| 1 \| A \| `\$00A8` \| `\$11` \| \+`\$0002` \| `\$0C72` \| \(53,53\) \| not a field-map word \[conditional: skipped when unlock test fails\] \|$/m
  );
  assert.ok(built.markdown.includes('the conditional-sensitive `frozen_lake_01` slot 1 was probed in both branches'));
  assert.ok(built.markdown.includes('frozen-lake-conditional-live.json'));
});

test('Estamir Sewer / South Estamir slots match live-checked warp wiring', { skip }, () => {
  const sewer01 = built.records.find((entry) => entry.scene === 'estamir_sewer_01');
  assert.equal(sewer01.symbol, 'map_record_AA1F');
  assert.equal(sewer01.slots[0].word, 0x0672);
  assert.deepEqual(sewer01.slots[0].positions, [[40, 34], [39, 34]]);
  assert.equal(sewer01.slots[7].word, 0x066b);
  assert.deepEqual(sewer01.slots[7].positions, [[76, 86]]);

  const sewer03 = built.records.find((entry) => entry.scene === 'estamir_sewer_03');
  assert.equal(sewer03.symbol, 'map_record_AB16');
  assert.deepEqual(sewer03.slots.map((slot) => slot.word), [0x08ff, 0x08ff, 0x08ff, 0x08ff, 0x08ff]);
  assert.equal(sewer03.effectiveTriggers.length, 15);
  assert.deepEqual(sewer03.slots[1].positions, [[70, 99], [69, 99], [68, 99]]);

  const south03 = built.records.find((entry) => entry.scene === 'south_estamir_03');
  assert.equal(south03.symbol, 'map_record_A957');
  assert.deepEqual(south03.slots.map((slot) => slot.word), [0x08ff, 0x08ff, 0x066a, 0x066c]);
  assert.deepEqual(south03.slots[2].positions, [[82, 14]]);
  assert.deepEqual(south03.slots[3].positions, [[81, 25]]);

  const south01 = built.records.find((entry) => entry.scene === 'south_estamir_01');
  assert.equal(south01.symbol, 'map_record_A77B');
  assert.equal(south01.slots[4].word, 0x0669);
  assert.deepEqual(south01.slots[4].positions, [[49, 38]]);

  assert.ok(built.markdown.includes('Also live-checked in debug-en on 2027-01-01'));
  assert.ok(built.markdown.includes('estamir-0672-south-live.json'));
  assert.ok(built.markdown.includes('29/29 checks'));
});


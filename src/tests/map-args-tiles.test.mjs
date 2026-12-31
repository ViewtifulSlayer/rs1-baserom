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

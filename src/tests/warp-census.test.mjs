import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  EXTRACTED_ROOT,
  OPCODES_PATH,
  POOL_INDEX_PATH,
  WARP_CENSUS_PATH,
  loadWarpCensusInputs
} from '../../tools/build-warp-census.mjs';
import { PATHS } from '../lib/io.mjs';

const TOOL = join(PATHS.root, 'tools', 'build-warp-census.mjs');
const jpRomPath = join(PATHS.roms, 'romancing-saga-jp.sfc');
const hasInputs =
  existsSync(jpRomPath) &&
  existsSync(EXTRACTED_ROOT) &&
  existsSync(POOL_INDEX_PATH) &&
  existsSync(OPCODES_PATH);
const skip = hasInputs ? false : 'local JP ROM or extracted Gaia map inputs not present';
const built = hasInputs ? loadWarpCensusInputs({ romPath: jpRomPath }) : null;

test('warp census matches the tracked report and --check passes', { skip }, () => {
  const onDisk = readFileSync(WARP_CENSUS_PATH, 'utf8').replace(/\r\n/g, '\n');
  assert.equal(onDisk, built.markdown);

  const check = spawnSync(process.execPath, [TOOL, '--check'], {
    cwd: PATHS.root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' }
  });
  assert.equal(check.status, 0, `${check.stdout}\n${check.stderr}`);
  assert.match(check.stdout, /rs1-warp-census\.md matches generator output/);
});

test('warp census classifies all 1,024 words across the extended lanes', { skip }, () => {
  assert.equal(built.rows.length, 1024);
  assert.deepEqual(built.counts.kinds, {
    normal: 810,
    unused: 200,
    stale: 12,
    sentinel: 2
  });
  assert.deepEqual(built.counts.classes, {
    referenced: 606,
    'scene-only': 206,
    dead: 212
  });
  assert.equal(built.counts.runtimeSites, 1225);
  assert.equal(built.counts.runtimeUnionWords, 606);
  assert.equal(built.counts.unreferencedWords, 418);
  assert.deepEqual(built.laneCounts, {
    pool: { sites: 256, words: 155 },
    args: { sites: 966, words: 471 },
    object: { sites: 2, words: 2 },
    event: { sites: 1, words: 1 },
    town: { sites: 32, words: 32 }
  });
  assert.equal(built.mapMeta.files, 227);
  assert.equal(built.mapMeta.argsLists, 224);
  assert.equal(built.mapMeta.oddArgsLists.length, 5);
  assert.equal(built.mapMeta.objects, 1376);
  assert.equal(built.mapMeta.copies, 2828);
  assert.equal(built.townRecords, 65);

  for (const row of built.rows) {
    assert.ok(['referenced', 'scene-only', 'dead'].includes(row.class));
    assert.equal(row.class, row.runtimeCount > 0 ? 'referenced' : row.scene ? 'scene-only' : 'dead');
  }
});

test('town-block dispatch collisions stay separate from object-script and event references', { skip }, () => {
  const copperEast = built.byWord.get(0x069a);
  const copperWest = built.byWord.get(0x069b);
  assert.equal(copperEast.class, 'scene-only');
  assert.equal(copperWest.class, 'scene-only');
  assert.equal(copperEast.runtimeCount, 0);
  assert.equal(copperWest.runtimeCount, 0);
  assert.equal(copperEast.townCount, 1);
  assert.equal(copperWest.townCount, 1);
  assert.deepEqual(
    { map: copperEast.townCollisions[0].map, block: copperEast.townCollisions[0].block, kind: copperEast.townCollisions[0].kind, param: copperEast.townCollisions[0].param },
    { map: 9, block: 3, kind: 0x06, param: 0x9a }
  );
  assert.deepEqual(
    { map: copperWest.townCollisions[0].map, block: copperWest.townCollisions[0].block, kind: copperWest.townCollisions[0].kind, param: copperWest.townCollisions[0].param },
    { map: 11, block: 0, kind: 0x06, param: 0x9b }
  );

  const valhallandShip = built.byWord.get(0x056c);
  assert.equal(valhallandShip.class, 'referenced');
  assert.equal(valhallandShip.objectCount, 1);
  assert.equal(valhallandShip.objectSites[0].file, 'valhalland/valhalland_01/valhalland_01_map.asm');
  assert.equal(valhallandShip.objectSites[0].objectIndex, 23);
  assert.equal(valhallandShip.objectSites[0].x, 49);
  assert.equal(valhallandShip.objectSites[0].y, 28);

  const melvirButcher = built.byWord.get(0x05e9);
  assert.equal(melvirButcher.class, 'referenced');
  assert.equal(melvirButcher.objectCount, 1);
  assert.equal(melvirButcher.objectSites[0].file, 'melvir/melvir_01/melvir_01_map.asm');
  assert.equal(melvirButcher.objectSites[0].objectIndex, 0);
  assert.equal(melvirButcher.objectSites[0].x, 65);
  assert.equal(melvirButcher.objectSites[0].y, 27);

  const sentinel = built.byWord.get(0x08ff);
  assert.equal(sentinel.kind, 'sentinel');
  assert.equal(sentinel.class, 'referenced');
  assert.equal(sentinel.eventCount, 1);
  assert.equal(sentinel.eventSites[0].scriptAddress, '$1D:D51F');
  assert.equal(sentinel.townCount, 0);
  assert.equal(built.byWord.get(0x08fe).kind, 'sentinel');
  assert.ok(built.byWord.get(0x08fe).argsCount > 0);
  assert.ok(built.byWord.get(0x0500).townCount > 0);
  assert.equal(built.byWord.get(0x0500).class, 'referenced');
  assert.match(built.markdown, /`\$069A` and `\$069B` \(Copper Pass\) are kind-`\$06` town records/);
});

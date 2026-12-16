import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSaveFile, SLOT_SIZE } from '../save-format.mjs';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TEST_DIR, '..', '..', '..');
const CLI_PATH = path.join(REPO_ROOT, 'tools', 'save-editor', 'cli.mjs');
const HAWK_SRM = path.join(REPO_ROOT, 'artifacts', 'en-saves', 'hawk-complete.srm');
const JP_SRM = path.join(REPO_ROOT, 'artifacts', 'rs1-jp-save-20261208.srm');

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [CLI_PATH, ...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    input: options.input
  });
}

async function withTempSave(fixture, run) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rs1-save-editor-cli-'));
  const savePath = path.join(dir, 'test.srm');
  await copyFile(fixture, savePath);
  try {
    return await run({ dir, savePath });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('CLI help and usage errors exit cleanly', () => {
  const help = runCli(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /inspect <save\.srm>/);
  assert.match(help.stdout, /patch <save\.srm>/);
  assert.match(help.stdout, /copy <save\.srm>/);

  const unknown = runCli(['frobnicate', HAWK_SRM]);
  assert.notEqual(unknown.status, 0);
  assert.match(unknown.stderr, /Unknown command/);

  const noFile = runCli(['inspect']);
  assert.notEqual(noFile.status, 0);
  assert.match(noFile.stderr, /exactly one \.srm file path/i);
});

test('inspect prints readable and JSON summaries for real EN and JP saves', () => {
  const all = runCli(['inspect', HAWK_SRM, '--json']);
  assert.equal(all.status, 0, all.stderr);
  const allJson = JSON.parse(all.stdout);
  assert.equal(allJson.ok, true);
  assert.equal(allJson.size, 8192);
  assert.equal(allJson.hash.length, 64);
  assert.deepEqual(allJson.slots.map((slot) => slot.active), [true, true, true]);
  assert.equal(allJson.slots[0].model.world.gold, 5294);

  const one = runCli(['inspect', HAWK_SRM, '--slot', '2', '--json']);
  assert.equal(one.status, 0, one.stderr);
  const oneJson = JSON.parse(one.stdout);
  assert.equal(oneJson.slotNumber, 2);
  assert.equal(oneJson.slot.index, 2);
  assert.equal(oneJson.slot.model.world.gold, 5587);
  assert.equal(oneJson.slots, undefined);

  const human = runCli(['inspect', HAWK_SRM]);
  assert.equal(human.status, 0, human.stderr);
  assert.match(human.stdout, /Slot 1: active \| checksum OK/);
  assert.match(human.stdout, /Gold 5294 \| Jewels 1 \| Map 26/);
  assert.match(human.stdout, /Character 1:/);
  assert.match(human.stdout, /Magic: /);
  assert.match(human.stdout, /Inventory \(7 non-empty\):/);
  assert.match(human.stdout, /Slot 3: active/);

  const jp = runCli(['inspect', JP_SRM, '--json']);
  assert.equal(jp.status, 0, jp.stderr);
  const jpJson = JSON.parse(jp.stdout);
  assert.deepEqual(jpJson.slots.map((slot) => slot.active), [true, false, false]);
  assert.equal(jpJson.slots[1].model, null);
  assert.equal(jpJson.slots[0].model.inventory[0].id, 64);
});

test('patch applies --set edits in place with backup, checksum recalculation, and slot isolation', async () => {
  await withTempSave(HAWK_SRM, async ({ dir, savePath }) => {
    const originalBytes = await readFile(savePath);
    const originalParsed = parseSaveFile(originalBytes);

    const patched = runCli([
      'patch', savePath, '--slot', '1',
      '--set', 'world.gold=1234',
      '--set', 'party[0].hp=777',
      '--set', 'party[0].magic[0].mask=0x1F',
      '--set', 'inventory[0].id=64',
      '--json'
    ]);
    assert.equal(patched.status, 0, patched.stderr);
    const result = JSON.parse(patched.stdout);
    assert.equal(result.ok, true);
    assert.equal(result.changed, true);
    assert.equal(result.dryRun, false);
    assert.equal(result.slotNumber, 1);
    assert.equal(result.backupPath, `${savePath}.bak`);
    assert.equal(result.checksumBefore.ok, true);
    assert.equal(result.checksumAfter.ok, true);
    assert.deepEqual(result.changes.map((change) => change.path), [
      'party[0].hp',
      'party[0].magic[0].mask',
      'inventory[0].id',
      'world.gold'
    ]);
    assert.equal(result.changes.find((change) => change.path === 'world.gold').before, 5294);
    assert.equal(result.changes.find((change) => change.path === 'world.gold').after, 1234);

    const savedBytes = await readFile(savePath);
    const savedParsed = parseSaveFile(savedBytes);
    assert.equal(savedParsed.slots[0].model.world.gold, 1234);
    assert.equal(savedParsed.slots[0].model.party[0].hp, 777);
    assert.equal(savedParsed.slots[0].model.party[0].magic[0].mask, 0x1F);
    assert.equal(savedParsed.slots[0].model.inventory[0].id, 64);
    assert.equal(savedParsed.slots[0].checksum.ok, true);
    for (const slotIndex of [1, 2]) {
      const start = slotIndex * SLOT_SIZE;
      assert.deepEqual(
        savedBytes.subarray(start, start + SLOT_SIZE),
        originalBytes.subarray(start, start + SLOT_SIZE),
        `slot ${slotIndex + 1} must stay unchanged`
      );
    }
    assert.deepEqual(await readFile(`${savePath}.bak`), originalBytes);

    const stale = runCli([
      'patch', savePath, '--slot', '1',
      '--expect-sha256', result.hashBefore,
      '--set', 'world.gold=1'
    ]);
    assert.notEqual(stale.status, 0);
    assert.match(stale.stderr, /changed on disk|does not match/i);
    assert.deepEqual(await readFile(savePath), savedBytes);

    const second = runCli([
      'patch', savePath, '--slot', '1',
      '--expect-sha256', result.hashAfter,
      '--set', 'world.gold=4321',
      '--json'
    ]);
    assert.equal(second.status, 0, second.stderr);
    const secondResult = JSON.parse(second.stdout);
    assert.equal(secondResult.backupPath, `${savePath}.bak.1`);
    assert.equal(secondResult.checksumAfter.ok, true);
    assert.deepEqual(await readFile(`${savePath}.bak`), originalBytes);
    assert.deepEqual(await readFile(`${savePath}.bak.1`), savedBytes);
    assert.equal(parseSaveFile(await readFile(savePath)).slots[0].model.world.gold, 4321);
    assert.deepEqual(
      (await readdir(dir)).filter((name) => name.startsWith('test.srm')).sort(),
      ['test.srm', 'test.srm.bak', 'test.srm.bak.1']
    );

    const human = runCli(['patch', savePath, '--slot', '1', '--set', 'party.0.hp=888']);
    assert.equal(human.status, 0, human.stderr);
    assert.match(human.stdout, /Patched slot 1/);
    assert.match(human.stdout, /party\[0\]\.hp: 777 -> 888/);
    assert.match(human.stdout, /Backup: /);
    assert.match(human.stdout, /Checksum: stored 0x[0-9A-F]{4} -> 0x[0-9A-F]{4} \(verified\)/);
    assert.equal(parseSaveFile(await readFile(savePath)).slots[0].model.party[0].hp, 888);
  });
});

test('patch --dry-run, no-change, and invalid edits never write or create backups', async () => {
  await withTempSave(HAWK_SRM, async ({ dir, savePath }) => {
    const originalBytes = await readFile(savePath);

    const dry = runCli(['patch', savePath, '--slot', '1', '--set', 'world.gold=9999', '--dry-run', '--json']);
    assert.equal(dry.status, 0, dry.stderr);
    const dryJson = JSON.parse(dry.stdout);
    assert.equal(dryJson.changed, true);
    assert.equal(dryJson.dryRun, true);
    assert.equal(dryJson.backupPath, null);
    assert.notEqual(dryJson.hashAfter, dryJson.hashBefore);
    assert.equal(dryJson.checksumAfter.ok, true);
    assert.deepEqual(await readFile(savePath), originalBytes);
    await assert.rejects(stat(`${savePath}.bak`), { code: 'ENOENT' });

    const same = runCli(['patch', savePath, '--slot', '1', '--set', 'world.gold=5294', '--json']);
    assert.equal(same.status, 0, same.stderr);
    const sameJson = JSON.parse(same.stdout);
    assert.equal(sameJson.changed, false);
    assert.equal(sameJson.hashAfter, sameJson.hashBefore);
    assert.equal(sameJson.backupPath, null);
    assert.deepEqual(await readFile(savePath), originalBytes);
    await assert.rejects(stat(`${savePath}.bak`), { code: 'ENOENT' });

    const invalidPath = runCli(['patch', savePath, '--slot', '1', '--set', 'world.nope=1']);
    assert.notEqual(invalidPath.status, 0);
    assert.match(invalidPath.stderr, /Unknown field path/);

    const invalidValue = runCli(['patch', savePath, '--slot', '1', '--set', 'world.gold=70000']);
    assert.notEqual(invalidValue.status, 0);
    assert.match(invalidValue.stderr, /Gold must be an integer between 0 and 65535/);

    const invalidFormat = runCli(['patch', savePath, '--slot', '1', '--set', 'world.gold=abc']);
    assert.notEqual(invalidFormat.status, 0);
    assert.match(invalidFormat.stderr, /decimal or 0x-prefixed integer/);

    const badAssignment = runCli(['patch', savePath, '--slot', '1', '--set', 'world.gold']);
    assert.notEqual(badAssignment.status, 0);
    assert.match(badAssignment.stderr, /expects <path>=<value>/);

    const badHash = runCli(['patch', savePath, '--slot', '1', '--expect-sha256', 'nope', '--set', 'world.gold=1']);
    assert.notEqual(badHash.status, 0);
    assert.match(badHash.stderr, /64-character hex/);

    assert.deepEqual(await readFile(savePath), originalBytes);
    assert.deepEqual(
      (await readdir(dir)).filter((name) => name.startsWith('test.srm')),
      ['test.srm']
    );
  });
});

test('patch refuses inactive slots and accepts inspect JSON through --model stdin', async () => {
  await withTempSave(JP_SRM, async ({ savePath }) => {
    const originalBytes = await readFile(savePath);
    const emptySlot = runCli(['patch', savePath, '--slot', '3', '--set', 'world.gold=1']);
    assert.notEqual(emptySlot.status, 0);
    assert.match(emptySlot.stderr, /empty or invalid/i);
    assert.deepEqual(await readFile(savePath), originalBytes);

    const inspected = runCli(['inspect', savePath, '--slot', '1', '--json']);
    assert.equal(inspected.status, 0, inspected.stderr);
    const doc = JSON.parse(inspected.stdout);
    doc.slot.model.world.gold = 4321;
    doc.slot.model.party[0].magic[0].mask = 0x07;

    const patched = runCli(['patch', savePath, '--slot', '1', '--model', '-', '--json'], {
      input: JSON.stringify(doc)
    });
    assert.equal(patched.status, 0, patched.stderr);
    const result = JSON.parse(patched.stdout);
    assert.equal(result.changed, true);
    assert.deepEqual(result.changes.map((change) => change.path), ['party[0].magic[0].mask', 'world.gold']);
    assert.equal(result.checksumAfter.ok, true);
    const parsed = parseSaveFile(await readFile(savePath));
    assert.equal(parsed.slots[0].model.world.gold, 4321);
    assert.equal(parsed.slots[0].model.party[0].magic[0].mask, 0x07);
    assert.equal(parsed.slots[0].checksum.ok, true);
  });

  const multiSlotModel = runCli(['inspect', HAWK_SRM, '--json']);
  const badModel = runCli(['patch', HAWK_SRM, '--slot', '1', '--model', '-'], {
    input: multiSlotModel.stdout
  });
  assert.notEqual(badModel.status, 0);
  assert.match(badModel.stderr, /contains multiple slots/);
});

test('region-unlock and area-condition paths patch and inspect with names and broken-bit warnings', async () => {
  await withTempSave(HAWK_SRM, async ({ savePath }) => {
    const originalBytes = await readFile(savePath);
    const dry = runCli([
      'patch', savePath, '--slot', '1',
      '--set', 'world.regionUnlocked=0x0010',
      '--set', 'world.areaConditions[0]=0x0A',
      '--set', 'world.areaConditions[1]=0x77',
      '--dry-run', '--json'
    ]);
    assert.equal(dry.status, 0, dry.stderr);
    const dryJson = JSON.parse(dry.stdout);
    assert.equal(dryJson.dryRun, true);
    assert.equal(dryJson.checksumAfter.ok, true);
    assert.deepEqual(
      dryJson.changes.map((change) => change.path),
      ['world.regionUnlocked', 'world.areaConditions[0]', 'world.areaConditions[1]']
    );
    assert.deepEqual(await readFile(savePath), originalBytes);

    const patched = runCli([
      'patch', savePath, '--slot', '1',
      '--set', 'world.regionUnlocked=0x0010',
      '--set', 'world.areaConditions[0]=0x0A',
      '--set', 'world.areaConditions[1]=0x77',
      '--json'
    ]);
    assert.equal(patched.status, 0, patched.stderr);
    const result = JSON.parse(patched.stdout);
    assert.equal(result.checksumAfter.ok, true);
    assert.equal(result.backupPath, `${savePath}.bak`);
    const parsed = parseSaveFile(await readFile(savePath));
    assert.equal(parsed.slots[0].model.world.regionUnlocked, 0x0010);
    assert.equal(parsed.slots[0].model.world.areaConditions[0], 0x0A);
    assert.equal(parsed.slots[0].model.world.areaConditions[1], 0x77);
    assert.deepEqual(parsed.slots[0].model.world.areaConditions.slice(2), [0x2A, 0x7F, 0x17, 0xFF, 0x1B, 0x1F, 0x07, 0xE0]);
    assert.equal(parsed.slots[0].checksum.ok, true);

    const human = runCli(['inspect', savePath, '--slot', '1']);
    assert.equal(human.status, 0, human.stderr);
    assert.match(human.stdout, /Region unlocks: 0x0010 \[Ligau Isle \(real\)\]/);
    assert.match(human.stdout, /Area 0x109F \(slot\+0x089F\) Frontier Locations: 0x0A \[Weston, New Road\]/);
    assert.match(human.stdout, /Area 0x10A0 \(slot\+0x08A0\) Kjaraht Locations: 0x77 \[Tarmitta, Assassins' Guild, Lake Malar, To Frontier, Estamir \(South\), Doradol\]/);
    assert.match(human.stdout, /WARNING: Doradol is enabled: Broken location/);

    const tooLarge = runCli(['patch', savePath, '--slot', '1', '--set', 'world.areaConditions[9]=256']);
    assert.notEqual(tooLarge.status, 0);
    assert.match(tooLarge.stderr, /Area condition byte 10 must be an integer between 0 and 255/);
  });
});

test('copy duplicates a complete slot with backups, checksum validation, and overwrite protection', async () => {
  await withTempSave(JP_SRM, async ({ dir, savePath }) => {
    const originalBytes = await readFile(savePath);
    const originalParsed = parseSaveFile(originalBytes);

    const dry = runCli(['copy', savePath, '--from', '1', '--to', '2', '--dry-run', '--json']);
    assert.equal(dry.status, 0, dry.stderr);
    const dryJson = JSON.parse(dry.stdout);
    assert.equal(dryJson.dryRun, true);
    assert.equal(dryJson.overwritten, false);
    assert.equal(dryJson.checksumAfter.ok, true);
    assert.equal(dryJson.backupPath, null);
    assert.deepEqual(await readFile(savePath), originalBytes);
    await assert.rejects(stat(`${savePath}.bak`), { code: 'ENOENT' });

    const copied = runCli(['copy', savePath, '--from', '1', '--to', '2', '--json']);
    assert.equal(copied.status, 0, copied.stderr);
    const result = JSON.parse(copied.stdout);
    assert.equal(result.ok, true);
    assert.equal(result.changed, true);
    assert.equal(result.dryRun, false);
    assert.equal(result.sourceSlot, 1);
    assert.equal(result.targetSlot, 2);
    assert.equal(result.overwritten, false);
    assert.equal(result.sourceChecksum.ok, true);
    assert.equal(result.checksumAfter.ok, true);
    assert.equal(result.backupPath, `${savePath}.bak`);

    const savedBytes = await readFile(savePath);
    const savedParsed = parseSaveFile(savedBytes);
    assert.equal(savedParsed.slots[1].active, true);
    assert.equal(savedParsed.slots[1].checksum.ok, true);
    assert.deepEqual(savedParsed.slots[1].model, originalParsed.slots[0].model);
    assert.deepEqual(savedBytes.subarray(0, SLOT_SIZE), originalBytes.subarray(0, SLOT_SIZE));
    assert.deepEqual(savedBytes.subarray(SLOT_SIZE, SLOT_SIZE * 2), originalBytes.subarray(0, SLOT_SIZE));
    assert.deepEqual(savedBytes.subarray(SLOT_SIZE * 2, SLOT_SIZE * 3), originalBytes.subarray(SLOT_SIZE * 2, SLOT_SIZE * 3));
    assert.deepEqual(await readFile(`${savePath}.bak`), originalBytes);

    const refused = runCli(['copy', savePath, '--from', '1', '--to', '2']);
    assert.notEqual(refused.status, 0);
    assert.match(refused.stderr, /active; pass --overwrite/i);
    assert.deepEqual(await readFile(savePath), savedBytes);

    const overwritten = runCli([
      'copy', savePath, '--from', '1', '--to', '2', '--overwrite',
      '--expect-sha256', result.hashAfter, '--json'
    ]);
    assert.equal(overwritten.status, 0, overwritten.stderr);
    const overwriteResult = JSON.parse(overwritten.stdout);
    assert.equal(overwriteResult.overwritten, true);
    assert.equal(overwriteResult.backupPath, `${savePath}.bak.1`);
    assert.equal(overwriteResult.checksumAfter.ok, true);
    assert.deepEqual(await readFile(`${savePath}.bak`), originalBytes);
    assert.deepEqual(await readFile(`${savePath}.bak.1`), savedBytes);

    const stale = runCli([
      'copy', savePath, '--from', '1', '--to', '3', '--expect-sha256', result.hashBefore, '--json'
    ]);
    assert.notEqual(stale.status, 0);
    assert.match(stale.stderr, /does not match|changed on disk/i);

    const same = runCli(['copy', savePath, '--from', '1', '--to', '1']);
    assert.notEqual(same.status, 0);
    assert.match(same.stderr, /different slots/i);

    const emptySource = runCli(['copy', savePath, '--from', '3', '--to', '2', '--overwrite']);
    assert.notEqual(emptySource.status, 0);
    assert.match(emptySource.stderr, /empty or invalid/i);

    const human = runCli(['copy', savePath, '--from', '1', '--to', '3']);
    assert.equal(human.status, 0, human.stderr);
    assert.match(human.stdout, /Copied slot 1 to slot 3/);
    assert.match(human.stdout, /Backup: /);
    assert.match(human.stdout, /Target checksum: stored 0x[0-9A-F]{4} -> 0x[0-9A-F]{4} \(verified\)/);
    assert.equal(parseSaveFile(await readFile(savePath)).slots[2].checksum.ok, true);
    assert.deepEqual(
      (await readdir(dir)).filter((name) => name.startsWith('test.srm')).sort(),
      ['test.srm', 'test.srm.bak', 'test.srm.bak.1', 'test.srm.bak.2']
    );
  });
});

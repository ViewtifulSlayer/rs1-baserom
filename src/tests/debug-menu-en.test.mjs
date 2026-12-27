import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
  buildDebugMenu,
  buildStreams,
  ITEM_PAGE_COUNT,
  LAYOUT,
  SCRATCH,
  SCRATCH_BASE,
  serializeModule,
  SLOTS_PER_PAGE,
  STREAM_IDS,
  TOTAL_SLOTS,
  verifyRom
} from '../../tools/build-debug-menu-en.mjs';
import { PATHS } from '../lib/io.mjs';
import { loadModules, loadPresets, loadTiers, resolvePreset, validateModules } from '../lib/modules.mjs';
import { applyPatches } from '../lib/pipeline.mjs';

const MODULE_PATH = join(PATHS.modules, 'debug-en', 'module.json');
const EN_ROM_PATH = join(PATHS.roms, 'romancing-saga-en.sfc');
const TOOL = join(PATHS.root, 'tools', 'build-debug-menu-en.mjs');
const CLI = join(PATHS.src, 'cli.mjs');
const built = buildDebugMenu();

function le3(value) {
  return Buffer.from([value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff]);
}

function parseRange(text) {
  const match = String(text).match(/^0x([0-9a-f]+)\s*-\s*0x([0-9a-f]+)$/i);
  assert.ok(match, `Invalid range "${text}"`);
  const start = Number.parseInt(match[1], 16);
  const end = Number.parseInt(match[2], 16);
  assert.ok(end >= start, `Range end precedes start: "${text}"`);
  return { start, end };
}

function glyphRuns(bytes) {
  const runs = [];
  let current = '';
  for (const code of bytes) {
    let char = null;
    if (code >= 0x80 && code <= 0x89) char = String(code - 0x80);
    else if (code >= 0x8a && code <= 0xa3) char = String.fromCharCode(65 + code - 0x8a);
    else if (code >= 0xa4 && code <= 0xbd) char = String.fromCharCode(97 + code - 0xa4);
    else if (code === 0xd1) char = ' ';
    else if (code === 0xfa) char = '/';
    if (char === null) {
      if (current) runs.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  if (current) runs.push(current);
  return runs;
}

function choiceTargets(stream) {
  const marker = stream.lastIndexOf(0x19);
  assert.ok(marker >= 0, 'stream is missing its OnChoice marker');
  const tail = stream.subarray(marker + 1);
  assert.equal(tail.length % 2, 0, 'OnChoice table should be whole pairs');
  const targets = [];
  for (let i = 0; i < tail.length; i += 2) {
    assert.equal(tail[i], 0x00, `OnChoice pair ${i / 2} should start with 0x00`);
    targets.push(tail[i + 1]);
  }
  return targets;
}

function itemSysCalls(stream) {
  const calls = [];
  for (let i = 0; i + 4 < stream.length; i += 1) {
    if (stream[i] === 0x40 && stream[i + 1] === 0x09 && stream[i + 2] === 0x03) {
      calls.push([stream[i + 3], stream[i + 4]]);
      i += 4;
    }
  }
  return calls;
}

function editorPageArgs(stream) {
  const pages = [];
  for (let i = 0; i + 2 < stream.length; i += 1) {
    if (stream[i] === 0x40 && stream[i + 1] === 0x0a) {
      pages.push(stream[i + 2]);
      i += 2;
    }
  }
  return pages;
}

function changedOutsideRanges(before, after, changes) {
  assert.equal(before.length, after.length);
  const mask = new Uint8Array(before.length);
  for (const change of changes) mask.fill(1, change.start, change.end);
  const outside = [];
  for (let i = 0; i < before.length; i += 1) {
    if (before[i] !== after[i] && mask[i] === 0) outside.push(i);
  }
  return outside;
}

test('debug-en generator output is deterministic and matches module JSON on disk', () => {
  const first = buildDebugMenu();
  const second = buildDebugMenu();
  assert.equal(serializeModule(first.module), serializeModule(second.module));
  assert.ok(first.tableBytes.equals(second.tableBytes));
  assert.ok(first.blob.equals(second.blob));
  assert.ok(first.stub.equals(second.stub));
  assert.ok(first.handler.equals(second.handler));
  assert.deepEqual([...buildStreams()], [...first.streams]);
  assert.equal(serializeModule(first.module), readFileSync(MODULE_PATH, 'utf8'));

  const check = spawnSync(process.execPath, [TOOL, '--check'], {
    cwd: PATHS.root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' }
  });
  assert.equal(check.status, 0, `${check.stdout}\n${check.stderr}`);
  assert.match(check.stdout, /matches generator output/);
});

test('debug-en module contract is EN-only and scratch avoids the map-layer buffer', () => {
  const module = built.module;
  assert.equal(module.id, 'debug-en');
  assert.deepEqual(module.targets, ['en']);
  assert.deepEqual(module.requires, []);
  assert.ok(module.provides.includes('debug.en-menu'));

  assert.equal(SCRATCH_BASE, 0x7fe800);
  assert.equal(SCRATCH.curMember, 0x7fe81e);
  const scratchValues = Object.values(SCRATCH);
  assert.equal(new Set(scratchValues).size, scratchValues.length, 'scratch slots must not overlap');
  for (const [name, address] of Object.entries(SCRATCH)) {
    assert.ok(
      address >= SCRATCH_BASE && address < SCRATCH_BASE + 0x20,
      `${name} should stay in the $7F:E800 scratch block`
    );
  }

  assert.deepEqual(module.owns.ram, ['0x7FE800-0x7FE81F']);
  const ramRanges = module.owns.ram.map(parseRange);
  const oldScratch = { start: 0x7e2000, end: 0x7e201d };
  for (const range of ramRanges) {
    assert.ok(
      !(range.start <= oldScratch.end && oldScratch.start <= range.end),
      'debug-en must not own the $7E:2000 map-layer buffer'
    );
  }

  const romRanges = module.owns.rom.map(parseRange);
  const claimed = [];
  const offsets = new Map();
  for (const patch of module.patches) {
    const offset = Number.parseInt(patch.offset.slice(2), 16);
    const length = patch.op === 'fill' ? patch.length : patch.bytes.length / 2;
    assert.ok(length > 0, `${patch.id} has no bytes`);
    assert.ok(offset + length <= 0x180000, `${patch.id} exceeds the EN ROM size`);
    assert.ok(
      romRanges.some((range) => range.start <= offset && offset + length - 1 <= range.end),
      `${patch.id} is outside the module's owned ROM ranges`
    );
    for (const existing of claimed) {
      assert.ok(
        !(offset < existing.end && existing.start < offset + length),
        `${patch.id} overlaps ${existing.id}`
      );
    }
    claimed.push({ id: patch.id, start: offset, end: offset + length });
    offsets.set(patch.id, offset);
  }

  assert.equal(module.patches.length, 10);
  assert.equal(offsets.get('debug-en.pad-hook'), LAYOUT.padHookFile);
  assert.equal(offsets.get('debug-en.stream-table'), LAYOUT.tableFile);
  assert.equal(offsets.get('debug-en.trigger-stub'), LAYOUT.stubFile);
  assert.equal(offsets.get('debug-en.sys-handler'), LAYOUT.handlerFile);
  assert.equal(offsets.get('debug-en.sys-hook'), LAYOUT.sysNopFile);
  assert.equal(offsets.get('debug-en.streams'), LAYOUT.streamFile);
  LAYOUT.boundaryReaderFiles.forEach((file, index) => {
    assert.equal(offsets.get(`debug-en.boundary-reader-${index + 1}`), file);
  });
});

test('debug-en is absent from release presets and resolves for EN only', () => {
  const modules = loadModules();
  const tiers = loadTiers();
  const presets = loadPresets();
  const validation = validateModules(modules, tiers, presets);
  assert.deepEqual(validation.errors, []);

  const debugModule = validation.byId.get('debug-en');
  assert.ok(debugModule, 'debug-en module should be discovered');
  assert.deepEqual(debugModule.targets, ['en']);

  const releaseNames = Object.keys(presets.presets).filter((name) => name !== 'debug-en');
  assert.ok(releaseNames.length >= 7, 'expected the release presets to remain present');
  for (const name of releaseNames) {
    assert.ok(!(presets.presets[name].modules ?? []).includes('debug-en'), `${name} must not select debug-en`);
    const resolved = resolvePreset(name, modules, presets);
    assert.ok(!resolved.modules.some((module) => module.id === 'debug-en'), `${name} resolved debug-en`);
  }

  const debugPreset = presets.presets['debug-en'];
  assert.ok(debugPreset, 'debug-en preset should exist');
  assert.deepEqual(debugPreset.targets, ['en']);
  assert.deepEqual(debugPreset.modules, ['debug-en']);

  const resolved = resolvePreset('debug-en', modules, presets, { target: 'en' });
  assert.deepEqual(resolved.modules.map((module) => module.id), ['debug-en']);
  assert.deepEqual(resolved.targets, ['en']);
  assert.equal(resolved.patchCount, debugModule.patches.length);

  assert.throws(
    () => resolvePreset('debug-en', modules, presets, { target: 'jp' }),
    (error) => error.code === 'PRESET_TARGET_UNSUPPORTED' && /targets en only/.test(error.message)
  );
});

test('debug-en stream table maps the 15 streams into the bank tail', () => {
  const ids = [...built.streams.keys()];
  const expectedIds = Array.from({ length: ITEM_PAGE_COUNT + 4 }, (_, index) => STREAM_IDS.top + index);
  assert.deepEqual(ids, expectedIds);
  assert.equal(ids.at(-1), STREAM_IDS.itemBase + ITEM_PAGE_COUNT - 1);
  assert.equal(built.table.length, ids.at(-1) + 2);
  assert.equal(built.tableBytes.length, built.table.length * 2);
  assert.equal(built.table[STREAM_IDS.top], LAYOUT.streamOffset);

  let offset = LAYOUT.streamOffset;
  for (const id of ids) {
    assert.equal(built.table[id], offset, `stream 0x${id.toString(16)} table offset`);
    const stream = built.streams.get(id);
    const start = offset - LAYOUT.streamOffset;
    assert.deepEqual(built.blob.subarray(start, start + stream.length), stream);
    offset += stream.length;
  }
  assert.equal(built.table[ids.at(-1) + 1], offset);
  assert.equal(built.blob.length, offset - LAYOUT.streamOffset);
  for (let index = 0; index < built.table.length; index += 1) {
    assert.equal(built.tableBytes.readUInt16LE(index * 2), built.table[index]);
  }

  assert.deepEqual(
    built.module.generator.streamIds,
    expectedIds.map((id) => `0x${id.toString(16)}`)
  );
  const expectedPages = Array.from({ length: ITEM_PAGE_COUNT }, (_, index) => {
    const page = index + 1;
    const slotStart = (page - 1) * SLOTS_PER_PAGE + 1;
    return {
      page,
      streamId: STREAM_IDS.itemBase + (page - 1),
      slotStart,
      slotCount: Math.max(0, Math.min(SLOTS_PER_PAGE, TOTAL_SLOTS - slotStart + 1))
    };
  });
  assert.deepEqual(built.module.generator.itemPages, expectedPages);
  assert.deepEqual(built.itemPages, expectedPages);
  assert.equal(expectedPages.reduce((sum, entry) => sum + entry.slotCount, 0), TOTAL_SLOTS);
  assert.equal(expectedPages.at(-1).slotStart, 61);
  assert.equal(expectedPages.at(-1).slotCount, 2);
});

test('top page selects roster slot 1 for its pose and sub-pages hide sprites', () => {
  const top = built.streams.get(STREAM_IDS.top);
  const selectMember = Buffer.from([0x42, 0x00]);
  const drawPose = Buffer.from([0x40, 0x25, 0x01]);
  const areaName = Buffer.from([0x40, 0x66]);
  const hideSprites = Buffer.from([0x40, 0x6b]);

  const selectAt = top.indexOf(selectMember);
  const poseAt = top.indexOf(drawPose);
  const areaAt = top.indexOf(areaName);
  assert.ok(selectAt >= 0, 'top stream should select roster slot 1');
  assert.ok(poseAt > selectAt, 'top stream should draw the pose after selecting slot 1');
  assert.ok(areaAt > poseAt, 'top stream should print the area name after the diegetic header');
  assert.equal(top.indexOf(hideSprites), -1);

  const topLabels = glyphRuns(top);
  assert.ok(topLabels.includes('Debug Menu'));
  for (const label of ['Map Warp', 'Edit Party', 'Edit Items', 'Edit Magic', 'Edit Money']) {
    assert.ok(topLabels.includes(label), `top stream is missing row "${label}"`);
  }
  assert.ok(!topLabels.includes('999/999'), 'top stream should use the area-name command, not the old static subtitle');

  const subStreams = [
    ...Array.from({ length: ITEM_PAGE_COUNT }, (_, index) => STREAM_IDS.itemBase + index),
    STREAM_IDS.warp,
    STREAM_IDS.placeholder
  ];
  for (const id of subStreams) {
    const stream = built.streams.get(id);
    assert.ok(stream.indexOf(hideSprites) >= 0, `sub-page 0x${id.toString(16)} should hide sprites`);
    assert.equal(stream.indexOf(drawPose), -1, `sub-page 0x${id.toString(16)} should not draw the pose`);
    assert.equal(stream.indexOf(selectMember), -1, `sub-page 0x${id.toString(16)} should not select a member`);
  }

  const warp = built.streams.get(STREAM_IDS.warp);
  assert.ok(warp.indexOf(Buffer.from([0x40, 0x08])) >= 0, 'warp stream should invoke the nibble editor');
  assert.ok(glyphRuns(warp).includes('HEX EDIT'));
  assert.ok(glyphRuns(built.streams.get(STREAM_IDS.placeholder)).includes('Not wired yet'));
});

test('debug-en choice tables route the top page, warp page and all item pages', () => {
  const top = built.streams.get(STREAM_IDS.top);
  assert.deepEqual(choiceTargets(top), [
    STREAM_IDS.exit,
    STREAM_IDS.warp,
    STREAM_IDS.placeholder,
    STREAM_IDS.itemBase,
    STREAM_IDS.placeholder,
    STREAM_IDS.placeholder
  ]);

  const warp = built.streams.get(STREAM_IDS.warp);
  assert.deepEqual(choiceTargets(warp), [STREAM_IDS.top, STREAM_IDS.exit]);

  const expectedCounts = new Map(built.itemPages.map((entry) => [entry.page, entry.slotCount]));
  for (let page = 1; page <= ITEM_PAGE_COUNT; page += 1) {
    const id = STREAM_IDS.itemBase + (page - 1);
    const count = expectedCounts.get(page);
    const previous = page === 1 ? ITEM_PAGE_COUNT : page - 1;
    const next = page === ITEM_PAGE_COUNT ? 1 : page + 1;
    assert.deepEqual(choiceTargets(built.streams.get(id)), [
      STREAM_IDS.top,
      ...Array(count).fill(id),
      STREAM_IDS.itemBase + (previous - 1),
      STREAM_IDS.itemBase + (next - 1),
      STREAM_IDS.top
    ]);

    const labels = glyphRuns(built.streams.get(id));
    assert.ok(labels.includes(`Item ${page}/${ITEM_PAGE_COUNT}`));
    assert.ok(labels.includes('ID QTY'));
    for (const label of ['Prev page', 'Next page', 'Back']) {
      assert.ok(labels.includes(label), `item page ${page} is missing row "${label}"`);
    }
  }
});

test('all 62 inventory slots have matching item-page rows and editor page arguments', () => {
  const seenSlots = [];
  for (const entry of built.itemPages) {
    const stream = built.streams.get(entry.streamId);
    const expectedCalls = [];
    for (let offset = 0; offset < entry.slotCount; offset += 1) {
      const slot = entry.slotStart + offset;
      seenSlots.push(slot);
      const address = 0x101d + 2 * (slot - 1);
      for (const current of [address, address + 1]) {
        expectedCalls.push([(current >> 8) & 0xff, current & 0xff]);
      }
    }
    assert.deepEqual(itemSysCalls(stream), expectedCalls, `item page ${entry.page} address rows`);
    assert.deepEqual(editorPageArgs(stream), [entry.page], `item page ${entry.page} editor argument`);
  }
  assert.deepEqual(seenSlots, Array.from({ length: TOTAL_SLOTS }, (_, index) => index + 1));
});

test('stub saves and restores $12F2 and handler uses the new scratch and layer-fill fix', () => {
  const { stub, handler, module } = built;
  const code = Buffer.concat([stub, handler]);
  for (let address = 0x7e2000; address <= 0x7e201d; address += 1) {
    assert.equal(
      code.indexOf(le3(address)),
      -1,
      `generated code still addresses old scratch $${address.toString(16).toUpperCase()}`
    );
  }
  assert.ok(code.indexOf(le3(SCRATCH.curMember)) >= 0, 'generated code should reference the new curMember slot');

  const loadMember = Buffer.from([0xaf, 0xf2, 0x12, 0x7e]);
  const storeMember = Buffer.from([0x8f, ...le3(SCRATCH.curMember)]);
  const restoreMember = Buffer.from([0x8f, 0xf2, 0x12, 0x7e]);
  const saveAt = stub.indexOf(loadMember);
  assert.ok(saveAt >= 0, 'stub should load $7E:12F2');
  const storeAt = stub.indexOf(storeMember, saveAt);
  assert.ok(storeAt > saveAt, 'stub should save $7E:12F2 after loading it');
  const restoreAt = stub.indexOf(Buffer.from([0xaf, ...le3(SCRATCH.curMember)]));
  assert.ok(restoreAt > storeAt, 'stub should reload the saved member after the stream returns');
  assert.ok(stub.indexOf(restoreMember, restoreAt) > restoreAt, 'stub should restore $7E:12F2');

  assert.ok(stub.includes(Buffer.from([0x22, 0x0c, 0x98, 0x00])), 'stub should call RunTextStream_Far');
  assert.ok(stub.includes(Buffer.from([0x22, 0x05, 0x80, 0x01])), 'stub should call FieldCommandDispatch');
  assert.ok(stub.includes(Buffer.from([0x5c, 0x80, 0x81, 0x01])), 'stub should return via FieldNoOp');
  assert.ok(stub.includes(Buffer.from([0x5c, 0xc9, 0x86, 0x01])), 'stub should resume the normal pad path');
  assert.ok(
    stub.includes(Buffer.from([0xaf, 0x04, 0x18, 0x7e, 0x09, 0x80, 0x8f, 0x04, 0x18, 0x7e])),
    'stub should re-enable field input after a warp'
  );

  const layerFillFix = Buffer.from([
    0xaf, 0x98, 0x12, 0x7e,
    0xc2, 0x20,
    0x29, 0xff, 0x00,
    0xeb,
    0x09, 0xff, 0x00
  ]);
  assert.ok(handler.includes(layerFillFix), 'handler layerFill should mask and XBA the attribute before ORA');
  assert.ok(handler.includes(Buffer.from([0x5c, 0xd2, 0xa0, 0x00])), 'handler should fall through to the text dispatcher');
  assert.ok(handler.includes(Buffer.from([0xbf, 0x1d, 0x10, 0x7e])), 'handler should scan inventory at $7E:101D');

  const patches = new Map(module.patches.map((patch) => [patch.id, patch]));
  assert.equal(patches.get('debug-en.pad-hook').bytes, '5C009027EA');
  assert.equal(patches.get('debug-en.sys-hook').bytes, '5C009227');
  assert.equal(patches.get('debug-en.stream-table').bytes, built.tableBytes.toString('hex').toUpperCase());
  assert.equal(patches.get('debug-en.trigger-stub').bytes, stub.toString('hex').toUpperCase());
  assert.equal(patches.get('debug-en.sys-handler').bytes, handler.toString('hex').toUpperCase());
  assert.equal(patches.get('debug-en.streams').bytes, built.blob.toString('hex').toUpperCase());
  for (let index = 0; index < LAYOUT.boundaryReaderFiles.length; index += 1) {
    assert.equal(patches.get(`debug-en.boundary-reader-${index + 1}`).bytes, '27');
  }
});

test('debug-en patches apply to an EN-sized ROM and refuse JP', () => {
  const plan = resolvePreset('debug-en', loadModules(), loadPresets(), { target: 'en' });
  const base = Buffer.alloc(0x180000, 0x5a);
  const snapshot = Buffer.from(base);
  const patched = applyPatches(base, plan, 'en');

  assert.equal(patched.buffer.length, base.length);
  assert.ok(base.equals(snapshot), 'applyPatches must not mutate the input buffer');
  assert.equal(patched.changes.length, built.module.patches.length);
  assert.deepEqual(changedOutsideRanges(base, patched.buffer, patched.changes), []);

  assert.equal(patched.buffer.subarray(0x86c4, 0x86c9).toString('hex').toUpperCase(), '5C009027EA');
  assert.equal(patched.buffer.subarray(0x2223, 0x2227).toString('hex').toUpperCase(), '5C009227');
  for (const file of LAYOUT.boundaryReaderFiles) {
    assert.equal(patched.buffer[file], 0x27, `boundary reader at 0x${file.toString(16)}`);
  }
  assert.ok(
    patched.buffer.subarray(LAYOUT.tableFile, LAYOUT.tableFile + built.tableBytes.length).equals(built.tableBytes)
  );
  assert.ok(patched.buffer.subarray(LAYOUT.stubFile, LAYOUT.stubFile + built.stub.length).equals(built.stub));
  assert.ok(patched.buffer.subarray(LAYOUT.handlerFile, LAYOUT.handlerFile + built.handler.length).equals(built.handler));
  assert.ok(patched.buffer.subarray(LAYOUT.streamFile, LAYOUT.streamFile + built.blob.length).equals(built.blob));

  assert.throws(
    () => applyPatches(base, plan, 'jp'),
    (error) => error.code === 'MODULE_TARGET_UNSUPPORTED' && /targets en only/.test(error.message)
  );
});

test('debug-en generator assumptions hold on the local EN ROM', {
  skip: existsSync(EN_ROM_PATH) ? false : 'local EN ROM not present'
}, () => {
  const rom = readFileSync(EN_ROM_PATH);
  assert.equal(rom.length, 0x180000);
  assert.doesNotThrow(() => verifyRom(built));

  const plan = resolvePreset('debug-en', loadModules(), loadPresets(), { target: 'en' });
  const patched = applyPatches(rom, plan, 'en');
  assert.equal(patched.buffer.length, rom.length);
  assert.equal(patched.changes.length, built.module.patches.length);
  assert.deepEqual(changedOutsideRanges(rom, patched.buffer, patched.changes), []);
  assert.equal(patched.buffer.subarray(0x86c4, 0x86c9).toString('hex').toUpperCase(), '5C009027EA');
  assert.equal(patched.buffer.subarray(0x2223, 0x2227).toString('hex').toUpperCase(), '5C009227');
  for (const file of LAYOUT.boundaryReaderFiles) {
    assert.equal(patched.buffer[file], 0x27, `boundary reader at 0x${file.toString(16)}`);
  }
  let changed = 0;
  for (let i = 0; i < rom.length; i += 1) if (rom[i] !== patched.buffer[i]) changed += 1;
  assert.ok(changed > 0, 'debug-en should change bytes in the EN ROM');
});

test('CLI refuses debug-en for JP before writing output', () => {
  const result = spawnSync(
    process.execPath,
    [CLI, 'build', '--preset=debug-en', '--target=jp', '--json'],
    { cwd: PATHS.root, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } }
  );
  assert.equal(result.status, 1, `${result.stdout}\n${result.stderr}`);
  const payload = JSON.parse(result.stdout);
  assert.equal(payload.ok, false);
  assert.equal(payload.preset, 'debug-en');
  assert.deepEqual(payload.targets, ['en']);
  assert.match(payload.error, /targets en only/);
});

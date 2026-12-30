import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  AUDIO_TRACKS_LAYOUT,
  buildAudioTrackData,
  buildDebugMenu,
  buildStreams,
  buildTalkQuoteData,
  FIELD_PREVIEW_LAYOUT,
  FIELD_SCREEN_EFFECTS,
  GAIA_PREVIEW_LAYOUT,
  ITEM_PAGE_COUNT,
  LAYOUT,
  previewGlyphText,
  SCRATCH,
  SCRATCH_BASE,
  serializeModule,
  SLOTS_PER_PAGE,
  STREAM_IDS,
  TALK_QUOTES_LAYOUT,
  TALK_QUOTE_LABELS,
  TALK_QUOTE_TEXTS,
  TOTAL_SLOTS,
  verifyRom,
  WORLD_DATA_LAYOUT
} from '../../tools/build-debug-menu-en.mjs';
import { MAGIC_SCHOOL_NAMES } from '../../tools/build-field-command-tables.mjs';
import {
  loadAudioTrackMetadata,
  validateAudioTrackMetadata
} from '../../tools/audio-track-metadata.mjs';
import { buildDebugEnLayout, DEBUG_EN_LAYOUT_PATH } from '../../tools/build-debug-en-layout.mjs';
import { DEBUG_EN_MENU_LAYOUT } from '../../tools/debug-en-menu-layout.mjs';
import { runBuild } from '../commands/build.mjs';
import { PATHS, sha256 } from '../lib/io.mjs';
import { applyIpsPatch, createIpsPatch, createIpsPatchFromPatches } from '../lib/ips.mjs';
import { loadModules, loadPresets, loadTiers, resolvePreset, validateModules } from '../lib/modules.mjs';
import { applyPatches } from '../lib/pipeline.mjs';

const MODULE_PATH = join(PATHS.modules, 'debug-en', 'module.json');
const EN_ROM_PATH = join(PATHS.roms, 'romancing-saga-en.sfc');
const TOOL = join(PATHS.root, 'tools', 'build-debug-menu-en.mjs');
const LAYOUT_TOOL = join(PATHS.root, 'tools', 'build-debug-en-layout.mjs');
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

function glyphChar(code) {
  if (code >= 0x80 && code <= 0x89) return String(code - 0x80);
  if (code >= 0x8a && code <= 0xa3) return String.fromCharCode(65 + code - 0x8a);
  if (code >= 0xa4 && code <= 0xbd) return String.fromCharCode(97 + code - 0xa4);
  if (code === 0xd1) return ' ';
  if (code === 0xfa) return '/';
  return null;
}

function glyphRuns(bytes) {
  const runs = [];
  let current = '';
  for (const code of bytes) {
    const char = glyphChar(code);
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

function decodePreviewString(data, offset) {
  let text = '';
  for (let i = offset; i < data.length; i += 1) {
    const code = data[i];
    if (code === 0xff) return text;
    const char = glyphChar(code);
    assert.ok(char !== null, `unexpected preview glyph $${code.toString(16)}`);
    text += char;
  }
  assert.fail(`preview string at $${offset.toString(16)} has no $FF terminator`);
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

function itemSysCalls(stream, mode = 0x03) {
  const calls = [];
  for (let i = 0; i + 4 < stream.length; i += 1) {
    if (stream[i] === 0x40 && stream[i + 1] === 0x09 && stream[i + 2] === mode) {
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
  assert.ok(first.moneyEditor.equals(second.moneyEditor));
  assert.ok(first.magicEditor.equals(second.magicEditor));
  assert.ok(first.magicEditorStrings.data.equals(second.magicEditorStrings.data));
  assert.ok(first.magicPreview.equals(second.magicPreview));
  assert.ok(first.partyEditor.equals(second.partyEditor));
  assert.ok(first.toggles.equals(second.toggles));
  assert.ok(first.walkHook.equals(second.walkHook));
  assert.ok(first.symbolHook.equals(second.symbolHook));
  assert.ok(first.eventHook.equals(second.eventHook));
  assert.ok(first.gaiaPreview.data.equals(second.gaiaPreview.data));
  assert.ok(first.fieldPreview.equals(second.fieldPreview));
  assert.ok(first.worldUnlocks.equals(second.worldUnlocks));
  assert.ok(first.worldData.data.equals(second.worldData.data));
  assert.ok(first.audioTracks.data.equals(second.audioTracks.data));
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

test('debug-en layout map matches module output and --check passes', () => {
  const module = JSON.parse(readFileSync(MODULE_PATH, 'utf8'));
  const first = buildDebugEnLayout(module);
  const second = buildDebugEnLayout(module);
  assert.equal(first.markdown, second.markdown);
  assert.equal(readFileSync(DEBUG_EN_LAYOUT_PATH, 'utf8').replace(/\r\n/g, '\n'), first.markdown);

  const check = spawnSync(process.execPath, [LAYOUT_TOOL, '--check'], {
    cwd: PATHS.root,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' }
  });
  assert.equal(check.status, 0, `${check.stdout}\n${check.stderr}`);
  assert.match(check.stdout, /rs1-debug-en-layout\.md matches the debug-en module layout/);
});

test('debug-en layout generator tracks moved block sizes and rejects unmapped patches', () => {
  const module = JSON.parse(readFileSync(MODULE_PATH, 'utf8'));
  const original = buildDebugEnLayout(module);

  const resized = JSON.parse(JSON.stringify(module));
  const togglesPatch = resized.patches.find((patch) => patch.id === 'debug-en.toggles');
  togglesPatch.bytes += '01020304';
  const changed = buildDebugEnLayout(resized);
  assert.notEqual(changed.markdown, original.markdown);
  assert.ok(changed.markdown.includes('| 0x22C4-0x2B13 | $28:A2C4-$28:AB13 | 0x1422C4-0x142B13 | 2,128 | debug-en | **Toggles block**'));
  assert.ok(changed.markdown.includes('| `$28:AB14-$28:ABFF` | 0x142B14-0x142BFF | 236 | Between the Toggles block and the World Unlocks code |'));
  assert.equal(changed.summary.total.debug, original.summary.total.debug + 4);
  assert.equal(changed.summary.total.free, original.summary.total.free - 4);

  const unknown = JSON.parse(JSON.stringify(module));
  unknown.patches.push({ id: 'debug-en.unmapped', op: 'write', offset: '0x13d000', bytes: 'EA' });
  assert.throws(
    () => buildDebugEnLayout(unknown),
    /Unrecognized bank \$27 patch debug-en\.unmapped/
  );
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
      address >= SCRATCH_BASE && address < SCRATCH_BASE + 0x7c,
      `${name} should stay in the $7F:E800 scratch block`
    );
  }
  assert.equal(SCRATCH.toggleRow, 0x7fe853);
  assert.equal(SCRATCH.worldPickerInvalid, 0x7fe864);
  assert.equal(SCRATCH.battleD0, 0x7fe865);
  assert.equal(SCRATCH.battleTier, 0x7fe86d);
  assert.equal(SCRATCH.battleResetTarget, 0x7fe86e);
  assert.equal(SCRATCH.battleResetCurCanon, 0x7fe87a);
  assert.equal(SCRATCH.talkStyle, 0x7fe87b);

  assert.deepEqual(module.owns.ram, ['0x7FE800-0x7FE87B']);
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

  assert.equal(module.patches.length, 26);
  assert.equal(offsets.get('debug-en.pad-hook'), LAYOUT.padHookFile);
  assert.equal(offsets.get('debug-en.walk-hook'), LAYOUT.walkHookFile);
  assert.equal(offsets.get('debug-en.symbol-hook'), LAYOUT.symbolHookFile);
  assert.equal(offsets.get('debug-en.event-hook'), LAYOUT.eventHookFile);
  assert.equal(offsets.get('debug-en.stream-table'), LAYOUT.tableFile);
  assert.equal(offsets.get('debug-en.money-editor'), LAYOUT.moneyEditorFile);
  assert.equal(offsets.get('debug-en.magic-editor'), LAYOUT.magicEditorFile);
  assert.equal(offsets.get('debug-en.magic-editor-strings'), LAYOUT.magicEditorStringsFile);
  assert.equal(offsets.get('debug-en.magic-preview'), LAYOUT.magicPreviewFile);
  assert.equal(offsets.get('debug-en.party-editor'), LAYOUT.partyEditorFile);
  assert.equal(offsets.get('debug-en.trigger-stub'), LAYOUT.stubFile);
  assert.equal(offsets.get('debug-en.sys-handler'), LAYOUT.handlerFile);
  assert.equal(offsets.get('debug-en.gaia-preview'), LAYOUT.gaiaFile);
  assert.equal(offsets.get('debug-en.field-preview'), LAYOUT.fieldPreviewFile);
  assert.equal(offsets.get('debug-en.sys-hook'), LAYOUT.sysNopFile);
  assert.equal(offsets.get('debug-en.streams'), LAYOUT.streamFile);
  assert.equal(offsets.get('debug-en.toggles'), LAYOUT.toggleFile);
  assert.equal(offsets.get('debug-en.world-unlocks'), LAYOUT.worldFile);
  assert.equal(offsets.get('debug-en.world-data'), LAYOUT.worldDataFile);
  assert.equal(offsets.get('debug-en.battle-rank'), LAYOUT.battleRankFile);
  assert.equal(offsets.get('debug-en.audio-tracks'), LAYOUT.audioTracksFile);
  assert.equal(offsets.get('debug-en.talk-quotes'), LAYOUT.talkQuoteFile);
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

test('debug-en stream table maps the 63 streams into the bank tail and talk-quote block', () => {
  const ids = [...built.streams.keys()];
  const expectedIds = Array.from(
    { length: ITEM_PAGE_COUNT + 18 + TALK_QUOTE_TEXTS.length },
    (_, index) => STREAM_IDS.top + index
  );
  assert.deepEqual(ids, expectedIds);
  assert.equal(ids.at(-1), STREAM_IDS.talkQuoteBase + TALK_QUOTE_TEXTS.length - 1);
  assert.equal(STREAM_IDS.money, 0x83);
  assert.equal(STREAM_IDS.party, 0x85);
  assert.equal(STREAM_IDS.magic, 0x86);
  assert.equal(STREAM_IDS.toggles, 0x87);
  assert.equal(STREAM_IDS.talkQuoteBase, 0x88);
  assert.equal(ids.at(-1), 0xa9);
  assert.equal(built.table.length, ids.at(-1) + 2);
  assert.equal(built.tableBytes.length, built.table.length * 2);
  assert.equal(built.table[STREAM_IDS.top], LAYOUT.streamOffset);

  const blobIds = ids.filter((id) => id < STREAM_IDS.talkQuoteBase);
  const quoteIds = ids.filter((id) => id >= STREAM_IDS.talkQuoteBase);
  assert.equal(blobIds.at(-1), STREAM_IDS.toggles);
  assert.equal(quoteIds.length, TALK_QUOTE_TEXTS.length);

  let offset = LAYOUT.streamOffset;
  for (const id of blobIds) {
    assert.equal(built.table[id], offset, `stream 0x${id.toString(16)} table offset`);
    const stream = built.streams.get(id);
    const start = offset - LAYOUT.streamOffset;
    assert.deepEqual(built.blob.subarray(start, start + stream.length), stream);
    offset += stream.length;
  }
  assert.equal(built.blob.length, offset - LAYOUT.streamOffset);
  assert.equal(built.table[STREAM_IDS.talkQuoteBase], TALK_QUOTES_LAYOUT.streamOffset);
  for (const id of quoteIds) {
    const stream = built.streams.get(id);
    const index = id - STREAM_IDS.talkQuoteBase;
    assert.equal(built.table[id], built.talkQuotes.streamOffsets[index], `stream 0x${id.toString(16)} table offset`);
    const start = built.talkQuotes.streamOffsets[index] - TALK_QUOTES_LAYOUT.streamOffset;
    assert.deepEqual(built.talkQuotes.streamData.subarray(start, start + stream.length), stream);
    assert.ok(!built.blob.includes(stream), `talk quote stream 0x${id.toString(16)} should not be in the main blob`);
  }
  assert.equal(built.table[ids.at(-1) + 1], built.talkQuotes.streamEndOffset);
  assert.equal(built.talkQuotes.streamEndOffset, LAYOUT.talkQuoteFile - 0x140000 + built.talkQuotes.data.length);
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
  for (const label of ['Map Warp', 'Edit Party', 'Edit Items', 'Edit Magic', 'Edit Money', 'Field Cmds', 'Toggles', 'Battle Rank']) {
    assert.ok(topLabels.includes(label), `top stream is missing row "${label}"`);
  }
  assert.ok(!topLabels.includes('999/999'), 'top stream should use the area-name command, not the old static subtitle');

  const subStreams = [
    ...Array.from({ length: ITEM_PAGE_COUNT }, (_, index) => STREAM_IDS.itemBase + index),
    STREAM_IDS.warp,
    STREAM_IDS.battleRank,
    STREAM_IDS.fieldMenu,
    STREAM_IDS.fieldItem,
    STREAM_IDS.fieldGold,
    STREAM_IDS.fieldAudio,
    STREAM_IDS.fieldBattles,
    STREAM_IDS.fieldFx,
    STREAM_IDS.fieldWorld,
    STREAM_IDS.fieldCity,
    STREAM_IDS.fieldFlags,
    STREAM_IDS.money,
    STREAM_IDS.fieldMagic,
    STREAM_IDS.party,
    STREAM_IDS.magic,
    STREAM_IDS.toggles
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
  const battleRankStream = built.streams.get(STREAM_IDS.battleRank);
  assert.ok(battleRankStream.includes(Buffer.from([0x40, 0x09, 0x09])), 'Battle Rank stream should invoke SYS 0x09 mode 0x09');
  assert.ok(glyphRuns(battleRankStream).includes('BATTLE RANK'));
});

test('Edit Money edits the live gold and jewel counters through SYS 0x53', () => {
  const { handler, moneyEditor } = built;
  const source = readFileSync(TOOL, 'utf8');
  assert.ok(handler.includes(Buffer.from([0xc9, 0x53])), 'handler should dispatch SYS 0x53');
  assert.ok(
    handler.includes(Buffer.from([0x5c, ...le3(LAYOUT.moneyEditorCpu)])),
    'SYS 0x53 should jump to the $27:8200 money editor'
  );
  assert.ok(
    LAYOUT.moneyEditorFile + moneyEditor.length <= LAYOUT.magicPreviewFile,
    'money editor code should stay before the magic preview block'
  );
  assert.equal(moneyEditor[0], 0x4c, 'money editor block should jump to the SYS 0x53 entry at $27:8200');
  for (const address of [0x7e1006, 0x7e1007, 0x7e1008]) {
    assert.ok(
      moneyEditor.includes(Buffer.from([0xaf, ...le3(address)])),
      `money editor should read $${address.toString(16).toUpperCase()}`
    );
    assert.ok(
      moneyEditor.includes(Buffer.from([0x8f, ...le3(address)])),
      `money editor should write $${address.toString(16).toUpperCase()}`
    );
  }
  assert.ok(
    moneyEditor.includes(Buffer.from([0xa9, 0x24, 0x8f, 0x96, 0x12, 0x7e])),
    'money editor active digit should use the red palette attribute $24'
  );
  assert.match(source, /a\.ldaImm\(3\); \/\/ start on the gold 1s digit/);
  assert.match(source, /a\.label\('moneyAppendDigit'\);/);
  const moneyLayout = DEBUG_EN_MENU_LAYOUT.screens.money;
  assert.deepEqual(moneyLayout.labels.gold, { row: 8, col: 3, text: 'GOLD ' });
  assert.deepEqual(moneyLayout.labels.jewels, { row: 10, col: 3, text: 'JEWELS ' });
  assert.deepEqual(moneyLayout.labels.controlsSaveBack, { row: 16, col: 3, text: 'A SAVE  B BACK' });
  assert.deepEqual(moneyLayout.layout.goldDigits, { row: 8, cols: [8, 9, 10, 11] });
  assert.deepEqual(moneyLayout.layout.jewelDigits, { row: 10, cols: [10, 11, 12] });
  assert.match(source, /a\.label\('s53_j4_fix'\);/);
  assert.match(source, /a\.label\('s53_up_5'\);/);
  assert.match(source, /a\.label\('s53_confirm'\);/);
  assert.match(source, /a\.label\('s53_cancel'\);/);
  assert.match(source, /a\.jml\(helperCpu\('exitHandlerClearTriggers'\)\);/);
  for (const key of ['moneyD0', 'moneyD1', 'moneyD2', 'moneyD3', 'moneyD4', 'moneyD5', 'moneyD6', 'moneyDigit']) {
    assert.ok(key in SCRATCH, `${key} should be in scratch`);
  }
});

test('Edit Party opens from the top page and edits the live party records through SYS 09 mode 06', () => {
  const { handler, magicPreview, partyEditor, streams } = built;
  const source = readFileSync(TOOL, 'utf8');
  const stream = streams.get(STREAM_IDS.party);
  assert.ok(stream.includes(Buffer.from([0x40, 0x09, 0x06])), 'party stream should invoke SYS 09 mode 06');
  assert.ok(stream.includes(Buffer.from([0x20, 30, 0x19])), 'party overlay should use the 30-column box');
  assert.deepEqual(choiceTargets(stream), [STREAM_IDS.top, STREAM_IDS.top]);
  assert.ok(glyphRuns(stream).includes('EDIT PARTY'));
  assert.ok(handler.includes(Buffer.from([0xc9, 0x06])), 'SYS 09 should compare mode 06');
  assert.ok(handler.includes(Buffer.from([0x5c, ...le3(LAYOUT.partyEditorCpu)])), 'SYS 09 mode 06 should jump to $27:970F');
  assert.equal(partyEditor[0], 0x4c, 'party editor block should jump to its entry');
  assert.ok(
    LAYOUT.magicPreviewFile + magicPreview.length <= LAYOUT.partyEditorFile,
    'party editor should follow the magic preview block'
  );
  assert.ok(
    LAYOUT.partyEditorFile + partyEditor.length <= LAYOUT.gaiaFile,
    'party editor should stay before Gaia preview data'
  );
  for (const offset of [0x0a, 0x0e, 0x0f, 0x10, 0x11, 0x16, 0x1d]) {
    assert.ok(
      partyEditor.includes(Buffer.from([0xbf, offset, 0x00, 0x7e])),
      `party editor should read record +$${offset.toString(16).toUpperCase()}`
    );
  }
  for (const offset of [0x0a, 0x0e, 0x0f, 0x10, 0x11, 0x16, 0x1d, 0x1e, 0x25]) {
    assert.ok(
      partyEditor.includes(Buffer.from([0x9f, offset, 0x00, 0x7e])),
      `party editor should write record +$${offset.toString(16).toUpperCase()}`
    );
  }
  assert.ok(
    partyEditor.includes(Buffer.from([0xa9, 0x24, 0x8f, 0x96, 0x12, 0x7e])),
    'active field should use the red palette attribute $24'
  );
  assert.ok(partyEditor.includes(Buffer.from([0xc9, 59])), 'character ID should wrap at 59');
  assert.ok(partyEditor.includes(Buffer.from([0xc9, 0xe7, 0x03])), 'HP should wrap at 999');
  assert.ok(partyEditor.includes(Buffer.from([0xc9, 0x63])), 'stats should wrap at 99');
  assert.match(source, /export function buildPartyEditor\(handlerProgram\)/);
  assert.match(source, /a\.label\('partySetAttr'\);/);
  assert.match(source, /a\.label\('drawPartyEdit'\);/);
  assert.match(source, /a\.label\('savePartyWork'\);/);
  assert.match(source, /a\.staLongX\(record \+ OFF_STATS_LIVE \+ index\);/);
  assert.match(source, /emitByteInc\(0, SCRATCH\.partyId, 59\);/);
  assert.match(source, /emitWordInc\(1, SCRATCH\.partyHpLo, 999\);/);
  const module = JSON.parse(readFileSync(MODULE_PATH, 'utf8'));
  assert.ok(
    !module.mappingDebt.some((item) => /Edit Party and Edit Magic/.test(item)),
    'mapping debt should no longer list Edit Party as unwired'
  );
  assert.ok(module.mappingDebt.some((item) => /^Edit Party \(SYS 0x09 mode 0x06/.test(item)));
});

test('Edit Magic opens from the top page and edits party school levels and spell masks through SYS 09 mode 07', () => {
  const { handler, magicEditor, magicEditorStrings, moneyEditor, magicPreview, stub, streams } = built;
  const source = readFileSync(TOOL, 'utf8');
  const stream = streams.get(STREAM_IDS.magic);
  assert.ok(stream.includes(Buffer.from([0x40, 0x09, 0x07])), 'magic stream should invoke SYS 09 mode 07');
  assert.ok(stream.includes(Buffer.from([0x20, 30, 0x19])), 'magic overlay should use the 30-column box');
  assert.deepEqual(choiceTargets(stream), [STREAM_IDS.top, STREAM_IDS.top]);
  assert.ok(glyphRuns(stream).includes('EDIT MAGIC'));
  assert.ok(handler.includes(Buffer.from([0xc9, 0x07])), 'SYS 09 should compare mode 07');
  assert.ok(handler.includes(Buffer.from([0x5c, ...le3(LAYOUT.magicEditorCpu)])), 'SYS 09 mode 07 should jump to $27:895C');
  assert.equal(magicEditor[0], 0x4c, 'magic editor block should jump to its entry');
  assert.ok(
    LAYOUT.moneyEditorFile + moneyEditor.length <= LAYOUT.magicEditorFile,
    'Edit Magic editor should follow the money editor'
  );
  assert.ok(
    LAYOUT.magicEditorFile + magicEditor.length <= LAYOUT.stubFile,
    'Edit Magic editor should fit in the gap before the trigger stub'
  );
  assert.ok(
    LAYOUT.stubFile + stub.length <= LAYOUT.magicEditorStringsFile,
    'Edit Magic strings should fit in the post-stub gap'
  );
  assert.ok(
    LAYOUT.magicEditorStringsFile + magicEditorStrings.data.length <= LAYOUT.magicPreviewFile,
    'Edit Magic strings should fit before the magic-shop preview'
  );
  for (const offset of [0x0a, 0x26, 0x30, 0x3a]) {
    assert.ok(
      magicEditor.includes(Buffer.from([0xbf, offset, 0x00, 0x7e])),
      `Edit Magic editor should read record +$${offset.toString(16).toUpperCase()}`
    );
  }
  for (const offset of [0x26, 0x30, 0x3a]) {
    assert.ok(
      magicEditor.includes(Buffer.from([0x9f, offset, 0x00, 0x7e])),
      `Edit Magic editor should write record +$${offset.toString(16).toUpperCase()}`
    );
  }
  assert.ok(
    magicEditor.includes(Buffer.from([0xa9, 0x24, 0x8f, 0x96, 0x12, 0x7e])),
    'Edit Magic active field should use the red palette attribute $24'
  );
  assert.ok(magicEditor.includes(Buffer.from([0xc9, 0xff])), 'Edit Magic levels should wrap at 255');
  assert.match(source, /export function buildMagicEditor\(handlerProgram\)/);
  assert.match(source, /export function buildMagicEditorStrings\(\)/);
  assert.match(source, /a\.label\('magicRosterLoop'\);/);
  assert.match(source, /a\.label\('magicSchoolLoop'\);/);
  assert.match(source, /a\.label\('magicDetailLoop'\);/);
  assert.match(source, /a\.label\('magicSaveSchool'\);/);
  assert.match(source, /a\.label\('magicCancelSchool'\);/);
  const module = JSON.parse(readFileSync(MODULE_PATH, 'utf8'));
  assert.ok(
    !module.mappingDebt.some((item) => /Edit Magic row routes to the placeholder/.test(item)),
    'mapping debt should no longer list Edit Magic as unwired'
  );
  assert.ok(module.mappingDebt.some((item) => /^Edit Magic \(SYS 0x09 mode 0x07/.test(item)));
  assert.equal(SCRATCH.editMagicSlot, 0x7fe840);
  assert.equal(SCRATCH.editMagicMask, 0x7fe845);
  assert.notEqual(SCRATCH.editMagicSlot, SCRATCH.magicSlot, 'Edit Magic must not reuse the magic-shop cursor');
});

test('Walk Thru Walls and Symbol Aggro toggles hook the bank-$01 routines from the bank-$28 tail', () => {
  const { handler, streams, toggles, togglesBlock, walkHook, symbolHook, eventHook, module } = built;
  const source = readFileSync(TOOL, 'utf8');
  const stream = streams.get(STREAM_IDS.toggles);
  assert.ok(stream.includes(Buffer.from([0x40, 0x09, 0x08])), 'toggles stream should invoke SYS 0x09 mode 0x08');
  assert.ok(stream.includes(Buffer.from([0x20, 30, 0x19])), 'toggles overlay should use the 30-column box');
  assert.deepEqual(choiceTargets(stream), [STREAM_IDS.top, STREAM_IDS.top]);
  assert.ok(glyphRuns(stream).includes('TOGGLES'));
  assert.ok(
    handler.includes(Buffer.from([0xc9, 0x08, 0xd0, 0x04, 0x5c, ...le3(LAYOUT.toggleCpu)])),
    'SYS 0x09 mode 0x08 should jump to the $28:A2C4 Toggles block'
  );
  assert.ok(!handler.includes(Buffer.from([0xc9, 0x54])), 'SYS 0x54 is TextSys_RemoveItem and must not be intercepted');

  assert.equal(LAYOUT.toggleCpu, 0x28a2c4);
  assert.ok(LAYOUT.streamFile + built.blob.length <= LAYOUT.toggleFile, 'Toggles block should follow the stream payloads');
  assert.ok(LAYOUT.toggleFile + toggles.length <= LAYOUT.bank28EndFile, 'Toggles block should fit bank $28');
  assert.equal(toggles[0], 0x4c, 'Toggles block should open with a JMP to its screen entry');
  const toggleEntry = (LAYOUT.toggleCpu & 0xff0000) | toggles.readUInt16LE(1);
  assert.ok(toggleEntry > LAYOUT.toggleCpu && toggleEntry < LAYOUT.toggleCpu + togglesBlock.walkHookOffset);
  const meta = module.generator.toggles;
  assert.equal(meta.file, `0x${LAYOUT.toggleFile.toString(16)}`);
  assert.equal(meta.bytes, toggles.length);
  const walkHookCpu = Number(meta.walkHookCpu);
  const symbolHookCpu = Number(meta.symbolHookCpu);
  const eventHookCpu = Number(meta.eventHookCpu);
  assert.equal(walkHookCpu, LAYOUT.toggleCpu + togglesBlock.walkHookOffset);
  assert.equal(symbolHookCpu, LAYOUT.toggleCpu + togglesBlock.symbolHookOffset);
  assert.equal(eventHookCpu, LAYOUT.toggleCpu + togglesBlock.eventHookOffset);
  assert.equal(
    walkHook.toString('hex').toUpperCase(),
    `5C${le3(walkHookCpu).toString('hex').toUpperCase()}EAEAEAEA`,
    'walk hook should be JML to the walk stub plus four NOPs'
  );
  assert.equal(
    symbolHook.toString('hex').toUpperCase(),
    `5C${le3(symbolHookCpu).toString('hex').toUpperCase()}`,
    'symbol hook should be JML to the symbol stub'
  );
  assert.equal(
    eventHook.toString('hex').toUpperCase(),
    `5C${le3(eventHookCpu).toString('hex').toUpperCase()}`,
    'event hook should be JML to the event stub'
  );
  const walkStub = toggles.subarray(togglesBlock.walkHookOffset, togglesBlock.symbolHookOffset);
  const symbolStub = toggles.subarray(togglesBlock.symbolHookOffset, togglesBlock.eventHookOffset);
  const eventStub = toggles.subarray(togglesBlock.eventHookOffset);
  const screen = toggles.subarray(0, togglesBlock.walkHookOffset);

  assert.ok(screen.includes(Buffer.from([0xaf, ...le3(SCRATCH.toggleInit)])), 'screen should check the init marker');
  assert.ok(screen.includes(Buffer.from([0xc9, 0xa5])), 'screen should initialize state when the marker is not $A5');
  assert.ok(
    screen.includes(Buffer.from([0xa9, 0x00, 0x8f, ...le3(SCRATCH.walkWalls), 0x8f, ...le3(SCRATCH.symbolAggro)])),
    'screen should default both toggles to off/normal on first open'
  );
  assert.ok(screen.includes(Buffer.from([0xa9, 0xa5, 0x8f, ...le3(SCRATCH.toggleInit)])), 'screen should write the $A5 init marker');
  assert.ok(screen.includes(Buffer.from([0xa9, 0x24, 0x8f, 0x96, 0x12, 0x7e])), 'selected toggle row should use the red attribute $24');
  assert.ok(screen.includes(Buffer.from([0xc9, 0x04])), 'forward cycle should wrap after four Symbol Aggro modes');
  assert.ok(screen.includes(Buffer.from([0xa9, 0x03])), 'backward cycle should wrap to FRIENDLY (mode 3)');
  assert.ok(screen.includes(Buffer.from([0xc9, 0x03])), 'draw path should test FRIENDLY (mode 3)');
  assert.ok(screen.includes(Buffer.from([0xa9, 0x00, 0x8f, 0x14, 0x16, 0x7e])), 'B exit should clear $1614');
  assert.ok(screen.includes(Buffer.from([0xa9, 0xff, 0x8f, 0x15, 0x16, 0x7e])), 'B exit should set $1615=$FF');

  assert.ok(walkStub.includes(Buffer.from([0xaf, ...le3(SCRATCH.toggleInit)])), 'walk stub should require the init marker');
  assert.ok(walkStub.includes(Buffer.from([0xc9, 0xa5])), 'walk stub should compare the marker to $A5');
  assert.ok(walkStub.includes(Buffer.from([0xaf, ...le3(SCRATCH.walkWalls)])), 'walk stub should read the walk flag');
  assert.ok(walkStub.includes(Buffer.from([0xa5, 0xaa, 0xc9, 0x80, 0x00])), 'walk-on should bounds-check destination X ($AA) against $80');
  assert.ok(walkStub.includes(Buffer.from([0xa5, 0xac, 0xc9, 0x80, 0x00])), 'walk-on should bounds-check destination Y ($AC) against $80');
  assert.ok(walkStub.includes(Buffer.from([0x5c, 0x4e, 0x8e, 0x01])), 'out-of-bounds walk destinations should return blocked at $01:8E4E');
  assert.ok(walkStub.includes(Buffer.from([0x5c, 0xe8, 0x8d, 0x01])), 'walk-on should jump to $01:8DE8 and keep touch/step side effects');
  assert.ok(walkStub.includes(Buffer.from([0xad, 0xa0, 0x11])), 'walk-off replay should reload $11A0');
  assert.ok(walkStub.includes(Buffer.from([0x89, 0x80, 0x00])), 'walk-off replay should test BIT #$0080');
  assert.ok(walkStub.includes(Buffer.from([0x5c, 0x79, 0x8d, 0x01])), 'walk-off lower-layer branch should resume at $01:8D79');
  assert.ok(walkStub.includes(Buffer.from([0x5c, 0xb3, 0x8d, 0x01])), 'walk-off upper-layer branch should resume at $01:8DB3');

  assert.ok(symbolStub.includes(Buffer.from([0xaf, ...le3(SCRATCH.toggleInit)])), 'symbol stub should require the init marker');
  assert.ok(symbolStub.includes(Buffer.from([0xaf, ...le3(SCRATCH.symbolAggro)])), 'symbol stub should read the aggro mode');
  assert.ok(symbolStub.includes(Buffer.from([0xbf, 0x7d, 0x14, 0x7e])), 'symbol stub should read event high bytes at $7E:147D + 2*slot');
  assert.ok(symbolStub.includes(Buffer.from([0xbf, 0x7c, 0x14, 0x7e])), 'passive mode should also read event low bytes at $7E:147C + 2*slot');
  assert.ok(symbolStub.includes(Buffer.from([0xc9, 0x0e])), 'symbol stub should target event high byte $0E combat symbols');
  assert.ok(symbolStub.includes(Buffer.from([0xc9, 0x03])), 'passive mode should accept the $03 event high byte of dragon-quest talk symbols');
  assert.ok(symbolStub.includes(Buffer.from([0xc9, 0x5b])), 'passive mode should accept the $5B event low byte of dragon-quest talk symbols');
  assert.ok(symbolStub.includes(Buffer.from([0xc9, 0x03])), 'symbol stub should accept FRIENDLY mode 3');
  assert.ok(symbolStub.includes(Buffer.from([0x5c, 0x9b, 0xc7, 0x01])), 'normal mode should resume at $01:C79B');
  assert.ok(symbolStub.includes(Buffer.from([0x5c, 0xcc, 0xc7, 0x01])), 'passive and friendly modes should redirect to $01:C7CC');
  assert.ok(symbolStub.includes(Buffer.from([0x5c, 0x1d, 0xc8, 0x01])), 'hunt mode should redirect to $01:C81D');
  assert.ok(symbolStub.includes(Buffer.from([0xa5, 0xca, 0xc9, 0xf0])), 'normal replay should include LDA $CA; CMP #$F0');

  assert.ok(eventStub.includes(Buffer.from([0xaf, ...le3(SCRATCH.toggleInit)])), 'event stub should require the init marker');
  assert.ok(eventStub.includes(Buffer.from([0xaf, ...le3(SCRATCH.symbolAggro)])), 'event stub should read the aggro mode');
  assert.ok(eventStub.includes(Buffer.from([0xc9, 0x03])), 'event stub should require FRIENDLY mode 3');
  assert.ok(eventStub.includes(Buffer.from([0xaf, 0xf1, 0x18, 0x7e])), 'event stub should read the pending command high byte at $7E:18F1');
  assert.ok(eventStub.includes(Buffer.from([0xc9, 0x0e])), 'event stub should match the $0E contact battle event high byte');
  assert.ok(eventStub.includes(Buffer.from([0x8f, 0xf6, 0x18, 0x7e])), 'event stub should clear $7E:18F6-$18F7');
  assert.ok(eventStub.includes(Buffer.from([0x8f, 0x0a, 0x18, 0x7e])), 'event stub should clear $7E:180A-$180B');
  assert.ok(eventStub.includes(Buffer.from([0xc2, 0x20, 0xa9, 0x00, 0x00])), 'event stub should clear words in 16-bit mode');
  assert.ok(eventStub.includes(Buffer.from([0xaf, 0xf6, 0x18, 0x7e])), 'event stub should read fieldCommandRun $7E:18F6');
  assert.ok(eventStub.includes(Buffer.from([0x29, 0x40, 0xc9, 0x40])), 'event stub should test $F6 bit 6 (player bump/A vs symbol walk-in)');
  assert.ok(eventStub.includes(Buffer.from([0xaf, 0xf9, 0x15, 0x7e])), 'event stub should read eventNpc slot $7E:15F9');
  assert.ok(eventStub.includes(Buffer.from([0xaf, 0x0c, 0x10, 0x7e])), 'event stub should read partyY $7E:100C');
  assert.ok(eventStub.includes(Buffer.from([0xaf, 0x0b, 0x10, 0x7e])), 'event stub should read partyX $7E:100B');
  assert.ok(eventStub.includes(Buffer.from([0xbf, 0x28, 0x11, 0x7e])), 'event stub should read indexed npcY $7E:1128');
  assert.ok(eventStub.includes(Buffer.from([0xbf, 0x27, 0x11, 0x7e])), 'event stub should read indexed npcX $7E:1127');
  assert.ok(eventStub.includes(Buffer.from([0xc3, 0x02, 0x90])), 'event stub should compare npcY with 2,S (partyY) and branch below');
  assert.ok(eventStub.includes(Buffer.from([0xc3, 0x01, 0x90])), 'event stub should compare npcX with 1,S (partyX) on the same row');
  assert.ok(!eventStub.includes(Buffer.from([0xc3, 0x00, 0x90])), 'event stub must not compare npcX against the unused byte below the stack pushes');
  assert.ok(eventStub.includes(Buffer.from([0x5c, 0xa3, 0xc2, 0x01])), 'event suppression should return through bank $01 FieldNoOp2 RTS at $01:C2A3');
  assert.ok(eventStub.includes(Buffer.from([0xa5, 0xf0, 0x5c, 0xb1, 0xc1, 0x01])), 'event replay should reload LDA $F0 and resume at $01:C1B1');

  assert.match(source, /export function buildToggles\(handlerProgram\)/);
  const toggleLayout = DEBUG_EN_MENU_LAYOUT.screens.toggles;
  assert.deepEqual(toggleLayout.labels.walkRow, { row: 8, col: 3, text: 'WALK THRU WALLS ' });
  assert.deepEqual(toggleLayout.labels.aggroRow, { row: 10, col: 3, text: 'SYMBOL AGGRO ' });
  assert.equal(toggleLayout.strings.passive, 'PASSIVE');
  assert.equal(toggleLayout.strings.hunt, 'HUNT');
  assert.equal(toggleLayout.strings.friendly, 'FRIENDLY');
  assert.match(source, /a\.label\('walkHook'\);/);
  assert.match(source, /a\.label\('symbolHook'\);/);
  assert.match(source, /a\.label\('sh_friendly'\);/);
  assert.match(source, /a\.label\('eventHook'\);/);
  assert.match(source, /a\.jml\(0x01c1b1\);/);
  assert.match(source, /a\.jml\(0x01c2a3\);/);
  assert.match(source, /toggle\.strings\.friendly/);
  assert.match(source, /a\.jml\(0x018de8\);/);
  assert.match(source, /a\.jml\(0x018e4e\);/);
  assert.match(source, /a\.jml\(0x01c7cc\);/);
  assert.match(source, /a\.jml\(0x01c81d\);/);
  assert.match(source, /a\.jml\(helperCpu\('exitHandlerClearTriggers'\)\);/);

  const toggleRange = `0x${LAYOUT.toggleFile.toString(16).toUpperCase()}-0x${(LAYOUT.toggleFile + toggles.length - 1).toString(16).toUpperCase()}`;
  assert.ok(module.owns.rom.includes(toggleRange), 'module should own the Toggles block');
  assert.ok(module.owns.rom.includes('0x8D71-0x8D78'), 'module should own the 8-byte PartyStepCheck hook');
  assert.ok(module.owns.rom.includes('0xC797-0xC79A'), 'module should own the 4-byte NpcPath_Random hook');
  assert.ok(module.owns.rom.includes('0xC1AD-0xC1B0'), 'module should own the 4-byte FieldEventStart hook');
});

test('FRIENDLY talk quotes map the 33 contact-symbol sprite classes in bank $28', () => {
  const reference = JSON.parse(readFileSync(join(PATHS.root, 'data', 'references', 'rs1-monster-families.json'), 'utf8'));
  const { talkQuotes, module } = built;
  assert.equal(TALK_QUOTES_LAYOUT.tableOffset, 0x663a);
  assert.equal(TALK_QUOTES_LAYOUT.objectSetCount, 32);
  assert.equal(TALK_QUOTES_LAYOUT.blocksPerSet, 24);
  assert.equal(TALK_QUOTES_LAYOUT.entriesPerSet, 48);
  assert.equal(TALK_QUOTES_LAYOUT.tableBytes, 1536);
  assert.equal(TALK_QUOTES_LAYOUT.streamOffset, 0x6c3a);
  assert.equal(TALK_QUOTES_LAYOUT.streamBase, 0x88);
  assert.equal(TALK_QUOTES_LAYOUT.maxLineLength, 21);
  assert.equal(TALK_QUOTE_TEXTS.length, 34);
  assert.equal(TALK_QUOTE_LABELS.length, 34);
  assert.equal(TALK_QUOTE_LABELS.at(-1), 'Unknown symbol');
  assert.ok(talkQuotes.data.equals(buildTalkQuoteData(reference).data), 'talk quote block should be deterministic');
  assert.equal(talkQuotes.tableBytes, 1536);
  assert.equal(talkQuotes.streamCount, 34);
  assert.equal(talkQuotes.classCount, reference.spriteClasses.length);
  assert.equal(talkQuotes.fallbackStreamId, TALK_QUOTES_LAYOUT.streamBase + reference.spriteClasses.length);
  assert.equal(talkQuotes.fallbackStreamId, 0xa9);
  assert.equal(LAYOUT.talkQuoteFile, 0x14663a);
  assert.equal(LAYOUT.talkQuoteCpu, 0x28e63a);
  assert.equal(LAYOUT.talkQuoteStreamFile, 0x146c3a);
  assert.equal(LAYOUT.talkQuoteStreamCpu, 0x28ec3a);
  assert.equal(talkQuotes.streamEndOffset, LAYOUT.talkQuoteFile - 0x140000 + talkQuotes.data.length);

  const expectedEntries = new Map();
  for (const object of reference.objects) {
    const objectSet = Number.parseInt(object.objectSet, 16);
    const block = Number.parseInt(object.gfx, 16) & 0x1f;
    const alt = (Number.parseInt(object.facingMove, 16) >> 7) & 1;
    const index = objectSet * TALK_QUOTES_LAYOUT.entriesPerSet + block * 2 + alt;
    const streamId = TALK_QUOTES_LAYOUT.streamBase + object.spriteClassIndex;
    if (expectedEntries.has(index)) {
      assert.equal(expectedEntries.get(index), streamId, `sprite lookup entry ${index} should not conflict`);
    }
    expectedEntries.set(index, streamId);
  }
  assert.equal(expectedEntries.size, talkQuotes.usedEntries);
  for (let index = 0; index < TALK_QUOTES_LAYOUT.tableBytes; index += 1) {
    assert.equal(
      talkQuotes.table[index],
      expectedEntries.get(index) ?? talkQuotes.fallbackStreamId,
      `sprite lookup entry ${index}`
    );
  }
  assert.equal(talkQuotes.table[talkQuotes.table.length - 1], talkQuotes.fallbackStreamId);

  for (let streamIndex = 0; streamIndex < TALK_QUOTE_TEXTS.length; streamIndex += 1) {
    const start = talkQuotes.streamOffsets[streamIndex] - TALK_QUOTES_LAYOUT.streamOffset;
    const end = streamIndex === TALK_QUOTE_TEXTS.length - 1
      ? talkQuotes.streamData.length
      : talkQuotes.streamOffsets[streamIndex + 1] - TALK_QUOTES_LAYOUT.streamOffset;
    const stream = talkQuotes.streamData.subarray(start, end);
    assert.ok(stream.length > 2);
    assert.equal(stream.at(-1), 0x1a, `quote ${streamIndex} should end in TextCmd_End`);
    const parts = [];
    let current = [];
    for (const byte of stream.subarray(0, -1)) {
      if (byte === 0x2e) {
        parts.push(current);
        current = [];
      } else {
        current.push(byte);
      }
    }
    parts.push(current);
    assert.equal(parts.length, 2, `quote ${streamIndex} should have two lines`);
    const decoded = parts.map((part) => part.map((byte) => {
      const char = glyphChar(byte);
      assert.ok(char !== null, `quote ${streamIndex} has unexpected glyph byte $${byte.toString(16)}`);
      return char;
    }).join(''));
    assert.deepEqual(decoded, TALK_QUOTE_TEXTS[streamIndex]);
    assert.ok(decoded.every((line) => line.length > 0 && line.length <= TALK_QUOTES_LAYOUT.maxLineLength));
  }
  assert.equal(built.table[STREAM_IDS.talkQuoteBase], TALK_QUOTES_LAYOUT.streamOffset);
  assert.equal(built.table[TALK_QUOTES_LAYOUT.streamBase + TALK_QUOTE_TEXTS.length], talkQuotes.streamEndOffset);

  const patch = module.patches.find((entry) => entry.id === 'debug-en.talk-quotes');
  assert.ok(patch, 'module should carry the talk-quote patch');
  assert.equal(patch.offset, `0x${LAYOUT.talkQuoteFile.toString(16)}`);
  assert.equal(patch.bytes, talkQuotes.data.toString('hex').toUpperCase());
  const quoteRange = `0x${LAYOUT.talkQuoteFile.toString(16).toUpperCase()}-0x${(LAYOUT.talkQuoteFile + talkQuotes.data.length - 1).toString(16).toUpperCase()}`;
  assert.ok(module.owns.rom.includes(quoteRange), 'module should own the FRIENDLY talk-quote block');
  assert.deepEqual(module.generator.talkQuotes, {
    file: `0x${LAYOUT.talkQuoteFile.toString(16)}`,
    streamFile: `0x${LAYOUT.talkQuoteStreamFile.toString(16)}`,
    bytes: talkQuotes.data.length,
    tableBytes: 1536,
    streamCount: 34,
    classCount: 33,
    fallbackStreamId: 169,
    usedEntries: talkQuotes.usedEntries
  });
  const layoutMarkdown = readFileSync(DEBUG_EN_LAYOUT_PATH, 'utf8');
  assert.match(layoutMarkdown, /\*\*FRIENDLY talk quotes\*\* \(`debug-en\.talk-quotes`\)/);
  assert.match(layoutMarkdown, /### FRIENDLY talk quotes/);
  assert.match(layoutMarkdown, /1,536-byte sprite-class lookup table/);
  assert.match(layoutMarkdown, /34 two-line quote streams 0x88-0xA9/);
});

test('FRIENDLY contact hook speaks the sprite-class quote through RunTextStream', () => {
  const { toggles, togglesBlock, streams, handler } = built;
  const source = readFileSync(TOOL, 'utf8');
  const eventStub = toggles.subarray(togglesBlock.eventHookOffset);
  assert.ok(eventStub.includes(Buffer.from([0xaf, 0xf9, 0x15, 0x7e])), 'event stub should read eventNpc slot $7E:15F9');
  assert.ok(eventStub.includes(Buffer.from([0xbf, 0x5d, 0x14, 0x7e])), 'event stub should read NPC graphics $7E:145D + slot');
  assert.ok(eventStub.includes(Buffer.from([0x29, 0x1f, 0x00])), 'event stub should mask the graphics block bits');
  assert.ok(eventStub.includes(Buffer.from([0xc9, 0x18, 0x00])), 'event stub should detect single_tile_blocks graphics (block >= $18)');
  assert.ok(eventStub.includes(Buffer.from([0xbf, 0x3e, 0x14, 0x7e])), 'event stub should read facing/move $7E:143E + slot');
  assert.ok(eventStub.includes(Buffer.from([0x29, 0x80, 0x00])), 'event stub should test the Alt sprite bit ($143E bit 7)');
  assert.ok(eventStub.includes(Buffer.from([0x6f, 0x2c, 0x18, 0x7e])), 'event stub should add the current map tilesetOffset at $7E:182C (D=$1800 + $2C)');
  assert.ok(eventStub.includes(Buffer.from([0xbf, 0x3a, 0xe6, 0x28])), 'event stub should look up the stream id in the $28:E63A sprite table');
  assert.ok(eventStub.includes(Buffer.from([0x29, 0xff, 0x00])), 'event stub should mask the stream-id byte');
  assert.ok(eventStub.includes(Buffer.from([0xa9, 0xa9, 0x00])), 'event stub should load fallback stream $A9');
  assert.ok(eventStub.includes(Buffer.from([0x09, 0x00, 0x04])), 'event stub should build the RunTextStream X value 0x04xx');
  assert.ok(eventStub.includes(Buffer.from([0xc2, 0x10])), 'event stub should use 16-bit X for the 1,536-entry table index');
  assert.ok(eventStub.includes(Buffer.from([0x08])), 'event stub should save P before switching M/X');
  assert.ok(eventStub.includes(Buffer.from([0x22, 0x0c, 0x98, 0x00])), 'event stub should call RunTextStream_Far at $00:980C');
  assert.ok(eventStub.includes(Buffer.from([0x8b, 0x0b])), 'quote helper should preserve DB and DP');
  assert.ok(eventStub.includes(Buffer.from([0x2b, 0xab, 0x60])), 'quote helper should restore DP/DB before returning');
  assert.ok(eventStub.includes(Buffer.from([0x5c, 0xa3, 0xc2, 0x01])), 'quote return should use FieldNoOp2 RTS at $01:C2A3');
  assert.match(source, /a\.label\('eh_sayQuote'\);[\s\S]*?a\.emit\(0x0c, 0x80, 0x18\);[\s\S]*?a\.jsl\(0x00980c\);/);
  assert.doesNotMatch(source, /a\.label\('eh_sayQuote'\);[\s\S]*?a\.staLong\(0x15fa\);[\s\S]*?a\.jsl\(0x00980c\) ;/, 'quote helper should not force the window style');
  assert.doesNotMatch(source, /a\.label\('eh_sayQuote'\);[\s\S]*?a\.ldaImm\(0x00\);[\s\S]*?a\.staLong\(0x15fa\);[\s\S]*?a\.jsl\(0x00980c\)/);
  assert.match(source, /a\.label\('eh_sayQuote'\);[\s\S]*?a\.emit\(0x1c, 0x80, 0x18\);[\s\S]*?a\.emit\(0x2b\);[\s\S]*?a\.emit\(0xab\);[\s\S]*?a\.emit\(0x60\);/);
  assert.match(source, /a\.emit\(0xb0, 0x03\);[\s\S]*?a\.jmp\('eh_silent'\);/);
  assert.match(source, /a\.label\('eh_silent'\);[\s\S]*?a\.emit\(0x28\);[\s\S]*?a\.jml\(0x01c2a3\);/);
  assert.match(source, /a\.ldaLong\(0x7e100c\);[\s\S]*?a\.ldaLong\(0x7e100b\);[\s\S]*?a\.ldaLongX\(0x7e1128\);[\s\S]*?a\.emit\(0xc3, 0x02\);[\s\S]*?a\.ldaLongX\(0x7e1127\);[\s\S]*?a\.emit\(0xc3, 0x01\);/);
  assert.match(source, /a\.ldaLongX\(0x7e145d\);[\s\S]*?a\.ldaLongX\(0x7e143e\);[\s\S]*?a\.adcLong\(0x182c\);[\s\S]*?a\.ldaLongX\(LAYOUT\.talkQuoteCpu\);/);
  assert.match(source, /a\.label\('eh_styleDone'\);[\s\S]*?a\.staLong\(0x15fa\);[\s\S]*?a\.emit\(0x68, 0x68\);/);
  assert.match(source, /a\.jsr\('eh_sayQuote'\);[\s\S]*?a\.ldaLong\(SCRATCH\.talkStyle\);[\s\S]*?a\.staLong\(0x15fa\);/);
  for (let streamIndex = 0; streamIndex < TALK_QUOTE_TEXTS.length; streamIndex += 1) {
    const stream = streams.get(STREAM_IDS.talkQuoteBase + streamIndex);
    assert.ok(stream, `missing FRIENDLY talk quote stream 0x${(STREAM_IDS.talkQuoteBase + streamIndex).toString(16)}`);
    assert.equal(stream.at(-1), 0x1a);
    assert.ok(!handler.includes(Buffer.from([0x40, 0x09, 0x0a + streamIndex])), 'talk quotes should not use an extra handler mode');
  }
  assert.match(source, /a\.cmpImm\(0x0e\);[\s\S]*?farBne\('eh_replay'\);/);
});

test('Battle Rank (SYS 0x09 mode 0x09) edits rank 0-9998 with stage/tier readouts, a safe world check and a Y world reset', () => {
  const { handler, streams, battleRank, module } = built;
  const source = readFileSync(TOOL, 'utf8');
  const stream = streams.get(STREAM_IDS.battleRank);
  assert.equal(STREAM_IDS.battleRank, 0x6e);
  assert.ok(stream.includes(Buffer.from([0x40, 0x09, 0x09])), 'Battle Rank stream should invoke SYS 0x09 mode 0x09');
  assert.ok(stream.includes(Buffer.from([0x20, 30, 0x19])), 'Battle Rank overlay should use the 30-column box');
  assert.deepEqual(choiceTargets(stream), [STREAM_IDS.top, STREAM_IDS.top]);
  assert.ok(glyphRuns(stream).includes('BATTLE RANK'));
  assert.ok(
    handler.includes(Buffer.from([0xc9, 0x09, 0xd0, 0x04, 0x5c, ...le3(LAYOUT.battleRankCpu)])),
    'SYS 0x09 mode 0x09 should jump to the $28:D300 Battle Rank block'
  );
  assert.equal(LAYOUT.battleRankCpu, 0x28d300);
  assert.equal(LAYOUT.battleRankFile, 0x145300);
  assert.ok(LAYOUT.worldDataFile + built.worldData.data.length <= LAYOUT.battleRankFile, 'Battle Rank should follow World Unlocks data');
  assert.ok(LAYOUT.battleRankFile + battleRank.length <= LAYOUT.bank28EndFile, 'Battle Rank should fit bank $28');
  assert.equal(battleRank[0], 0x4c, 'Battle Rank block should open with a JMP to its screen entry');
  const entry = (LAYOUT.battleRankCpu & 0xff0000) | battleRank.readUInt16LE(1);
  assert.ok(entry > LAYOUT.battleRankCpu && entry < LAYOUT.battleRankCpu + battleRank.length);
  assert.ok(battleRank.includes(Buffer.from([0xaf, 0x25, 0x11, 0x7e])), 'screen should read the live rank word at $7E:1125');
  assert.ok(battleRank.includes(Buffer.from([0xc9, 0x0f, 0x27, 0x90])), 'rank input should clamp at 9999 to keep 9998');
  assert.ok(battleRank.includes(Buffer.from([0xaf, 0xf5, 0x10, 0x7e])), 'screen should read the live stage at $7E:10F5');
  assert.ok(battleRank.includes(Buffer.from([0x8f, 0xf5, 0x10, 0x7e])), 'Y reset should write the target stage to $7E:10F5');
  assert.ok(battleRank.includes(Buffer.from([0xa9, 0x16, 0x22, 0x21, 0x80, 0x00])), 'world check should run event script $16 through $00:8021');
  assert.ok(battleRank.includes(Buffer.from([0xc9, 0x28, 0x00])), 'tier readout should compare the first formation threshold (40)');
  assert.ok(battleRank.includes(Buffer.from([0xbf, 0x60, 0xbc, 0x09])), 'Y reset should read the stage threshold table at $09:BC60');
  assert.ok(battleRank.includes(Buffer.from([0xbf, 0x61, 0xbc, 0x09])), 'Y reset should read the high threshold byte at $09:BC61');
  assert.ok(battleRank.includes(Buffer.from([0xbf, 0xa0, 0xf0, 0x1c])), 'Y reset should read the rank stage records at $1C:F0A0');
  assert.ok(battleRank.includes(Buffer.from([0xbf, 0xbd, 0x10, 0x7e])), 'Y reset should read the live nibble bytes at $7E:10BD');
  assert.ok(battleRank.includes(Buffer.from([0x9f, 0xbd, 0x10, 0x7e])), 'Y reset should write the live nibble bytes at $7E:10BD');
  assert.ok(battleRank.includes(Buffer.from([0x8f, 0x25, 0x11, 0x7e])), 'A should write rank low to $7E:1125');
  assert.ok(battleRank.includes(Buffer.from([0x8f, 0x26, 0x11, 0x7e])), 'A should write rank high to $7E:1126');
  assert.ok(battleRank.includes(Buffer.from([0xa9, 0x00, 0x8f, 0x14, 0x16, 0x7e, 0x8f, 0x15, 0x16, 0x7e])), 'A should confirm through $1614/$1615');
  assert.ok(battleRank.includes(Buffer.from([0xa9, 0xff, 0x8f, 0x15, 0x16, 0x7e])), 'B should cancel through $1615=$FF');
  assert.match(source, /export function buildBattleRank\(handlerProgram\)/);
  assert.match(source, /cmpImm16\(9999\)/);
  const rankLayout = DEBUG_EN_MENU_LAYOUT.screens.battleRank;
  assert.deepEqual(rankLayout.labels.stagePrefix, { row: 10, col: 3, text: 'STAGE ' });
  assert.deepEqual(rankLayout.labels.formationPrefix, { row: 12, col: 3, text: 'FORMATION TIER ' });
  assert.equal(rankLayout.strings.checkPrefix, 'WORLD CHECK ');
  assert.equal(rankLayout.strings.resetPrefix, 'WORLD RESET ');
  assert.match(source, /bitImm\(0x40\); \/\/ Y save \+ world reset/);
  assert.match(source, /a\.label\('brWorldReset'\);/);
  assert.match(source, /a\.label\('brComputeTargetStage'\);/);
  assert.match(source, /a\.label\('brCanonNibble'\);/);
  assert.deepEqual(rankLayout.labels.controlsSaveCheck, { row: 20, col: 3, text: 'A SAVE  X WORLD CHECK' });
  assert.deepEqual(rankLayout.labels.controlsResetBack, { row: 22, col: 3, text: 'Y WORLD RESET  B BACK' });
  assert.deepEqual(rankLayout.labels.controlsResetNote, { row: 24, col: 3, text: 'RESET REBUILDS NIBBLES' });
  assert.ok(module.owns.ram.includes('0x7FE800-0x7FE87B'));
  const range = `0x${LAYOUT.battleRankFile.toString(16).toUpperCase()}-0x${(LAYOUT.battleRankFile + battleRank.length - 1).toString(16).toUpperCase()}`;
  assert.ok(module.owns.rom.includes(range), 'module should own the Battle Rank block');
  assert.ok(module.mappingDebt.some((item) => /^Battle Rank \(SYS 0x09 mode 0x09/.test(item)));
  assert.equal(module.generator.battleRank.file, `0x${LAYOUT.battleRankFile.toString(16)}`);
  assert.equal(module.generator.battleRank.bytes, battleRank.length);
});

test('World Unlocks data carries named regions, town records, area bits, warnings and presets', () => {
  const data = built.worldData.data;
  const D = WORLD_DATA_LAYOUT;
  const stringAt = (offset) => decodePreviewString(data, offset);
  assert.equal(built.worldData.recordCount, 65);
  assert.deepEqual([...data.subarray(D.regionRecordCounts, D.regionRecordCounts + 16)], [
    5, 6, 7, 4, 4, 0, 0, 0, 8, 7, 0, 8, 0, 3, 5, 8
  ]);
  const regionName = (index) => stringAt(data.readUInt16LE(D.regionNamePtrs + index * 2));
  assert.deepEqual(
    Array.from({ length: 16 }, (_, index) => regionName(index)),
    [
      'EAST BAFAL', 'WEST BAFAL', 'CORAL SEA', 'WALON ISLE',
      'LIGAU ISLE', 'LIGAU ALIAS 5', 'LIGAU ALIAS 6', 'LIGAU ALIAS 7',
      'FRONTIER', 'KJARAHT', 'LIGAU FAKE', 'KNIGHTS DOMINION',
      'VALHALLAND', 'NORTHPOINT', 'NORTH ROSALIA', 'SOUTH ROSALIA'
    ]
  );
  const regionWarning = (index) => {
    const offset = data.readUInt16LE(D.regionWarningPtrs + index * 2);
    return offset ? stringAt(offset) : null;
  };
  assert.equal(regionWarning(5), 'ALIAS NO TOWN ENTRIES');
  assert.equal(regionWarning(10), 'FAKE LIGAU NO TOWNS');
  assert.equal(regionWarning(12), 'VALHALLAND NO TOWNS');
  assert.equal(regionWarning(0), null);
  const record = (region, entry) => {
    const base = D.records + (region * 8 + entry) * 4;
    return { flag: data[base], mask: data[base + 1], name: stringAt(data.readUInt16LE(base + 2)) };
  };
  assert.deepEqual(record(0, 0), { flag: 15, mask: 1, name: 'MELVIR' });
  assert.deepEqual(record(3, 3), { flag: 21, mask: 8, name: 'CORAL SEA' });
  assert.deepEqual(record(14, 0), { flag: 11, mask: 1, name: 'TO NORTHPOINT' });
  const areaName = (byteIndex, bit) =>
    stringAt(data.readUInt16LE(D.areaBitNamePtrs + (byteIndex * 8 + bit) * 2));
  assert.equal(areaName(0, 0), 'VILLAGE NORTH');
  assert.equal(areaName(1, 6), 'DORADOL');
  assert.equal(areaName(7, 5), 'IRON ROCK');
  assert.equal(areaName(8, 4), 'KANT ISLE');
  assert.equal(areaName(9, 0), 'EMPTY');
  const areaWarning = (byteIndex, bit) => {
    const offset = data.readUInt16LE(D.areaBitWarningPtrs + (byteIndex * 8 + bit) * 2);
    return offset ? stringAt(offset) : null;
  };
  assert.equal(areaWarning(0, 0), null);
  assert.equal(areaWarning(1, 6), 'DORADOL BLACK SCREEN');
  assert.equal(areaWarning(7, 5), 'IRON ROCK BUG OR ENDING');
  assert.equal(areaWarning(8, 4), 'KANT ISLE SCREEN OFF');
  assert.deepEqual(
    Array.from({ length: 3 }, (_, index) => data.readUInt16LE(D.regionPresetValues + index * 2)),
    [0xfb1f, 0xff1f, 0x0000]
  );
  assert.deepEqual(
    Array.from({ length: 3 }, (_, index) => [...data.subarray(D.areaPresetValues + index * 10, D.areaPresetValues + index * 10 + 10)]),
    [
      [0xff, 0x37, 0xef, 0x7f, 0x1f, 0xff, 0x1f, 0x1f, 0x6f, 0xf0],
      Array(10).fill(0xff),
      Array(10).fill(0)
    ]
  );
  assert.deepEqual(
    Array.from({ length: 6 }, (_, index) => stringAt(data.readUInt16LE(D.presetNamePtrs + index * 2))),
    ['SAFE MAPS', 'ALL MAPS', 'NO MAPS', 'SAFE AREAS', 'ALL AREAS', 'NO AREAS']
  );
  assert.deepEqual([...data.subarray(D.bitMasks, D.bitMasks + 8)], [1, 2, 4, 8, 16, 32, 64, 128]);
  assert.equal(stringAt(built.worldData.staticOffsets.fieldCommands), 'FIELD COMMANDS');
  assert.ok(LAYOUT.worldDataFile + data.length <= LAYOUT.bank28EndFile, 'World Unlocks data must fit bank $28');
});

test('World Map setup page and World Unlocks editor enforce unlock, entry and preset safeguards', () => {
  const { handler, stub, worldUnlocks, module } = built;
  const source = readFileSync(TOOL, 'utf8');
  assert.ok(handler.includes(Buffer.from([0xc9, 0x0e])), 'handler should dispatch SYS 0x0E');
  assert.ok(
    handler.includes(Buffer.from([0x5c, ...le3(LAYOUT.worldCpu)])),
    'SYS 0x0E should jump to the bank-$28 World Map block'
  );
  assert.equal(worldUnlocks[0], 0x4c, 'World Unlocks block should open with a JMP to its setup entry');
  const entry = (LAYOUT.worldCpu & 0xff0000) | worldUnlocks.readUInt16LE(1);
  assert.ok(entry > LAYOUT.worldCpu && entry < LAYOUT.worldCpu + worldUnlocks.length);
  assert.ok(LAYOUT.toggleFile + built.toggles.length <= LAYOUT.worldFile, 'World Unlocks code should follow Toggles');
  assert.ok(LAYOUT.worldFile + worldUnlocks.length <= LAYOUT.worldDataFile, 'World Unlocks code should fit before its data');
  assert.ok(worldUnlocks.includes(Buffer.from([0xaf, 0x9d, 0x10, 0x7e, 0x0f, 0x9e, 0x10, 0x7e])), 'setup should OR $7E:109D-$109E region bits');
  assert.ok(worldUnlocks.includes(Buffer.from([0xaf, ...le3(SCRATCH.worldEff), 0xc9, 0xff])), 'setup should reject when no effective region exists');
  assert.ok(worldUnlocks.includes(Buffer.from([0xaf, ...le3(SCRATCH.worldRecCount), 0xd0])), 'setup should reject zero-record regions');
  assert.ok(worldUnlocks.includes(Buffer.from([0xaf, ...le3(SCRATCH.worldVisCount), 0xd0])), 'setup should reject regions with no visible entries');
  assert.ok(worldUnlocks.includes(Buffer.from([0xaf, ...le3(SCRATCH.worldEntryState), 0xc9, 0x01])), 'setup should require a visible start entry');

  assert.ok(stub.includes(Buffer.from([0xaf, 0x34, 0x12, 0x7e])), 'stub should read the visible entry count at $7E:1234');
  assert.ok(stub.includes(Buffer.from([0xbf, 0x52, 0x2b, 0x7f])), 'stub should read entry command lows from $7F:2B52 + index*8');
  assert.ok(stub.includes(Buffer.from([0xa9, 0x01, 0x8f, ...le3(SCRATCH.worldPickerInvalid)])), 'stub should mark unmatched picker results invalid');
  assert.ok(stub.includes(Buffer.from([0xaf, ...le3(SCRATCH.chosenHi), 0xc9, 0x0d])), 'stub should accept returned 0Dxx region-switch words');
  assert.match(source, /export function buildWorldMapData\(\)/);
  assert.match(source, /export function buildWorldUnlocks\(handlerProgram, worldData\)/);
  for (const label of ['worldMapStart', 'drawWorldOverlay', 'wu_loop', 'wu_presetLoop', 'drawUnlocks', 'wEvaluateSetup', 'wRecordVisible', 'wRegionBitUnlocked']) {
    assert.ok(source.includes(`a.label('${label}');`), `World Map builder is missing label ${label}`);
  }
  const worldRange = `0x${LAYOUT.worldFile.toString(16).toUpperCase()}-0x${(LAYOUT.worldFile + worldUnlocks.length - 1).toString(16).toUpperCase()}`;
  const dataRange = `0x${LAYOUT.worldDataFile.toString(16).toUpperCase()}-0x${(LAYOUT.worldDataFile + built.worldData.data.length - 1).toString(16).toUpperCase()}`;
  assert.ok(module.owns.rom.includes(worldRange), 'module should own the World Unlocks code block');
  assert.ok(module.owns.rom.includes(dataRange), 'module should own the World Unlocks data block');
});

test('map warp preview data carries interned area/scene rows, area IDs and manual Sub Map labels', () => {
  const data = built.gaiaPreview.data;
  const area = (index) =>
    decodePreviewString(data, built.gaiaPreview.areaOffsetTable.readUInt16LE(index * 2));
  const scene = (index) =>
    decodePreviewString(data, built.gaiaPreview.sceneOffsetTable.readUInt16LE(index * 2));
  const entry = (word) => {
    const base = (word - 0x0500) * 2;
    const areaByte = data[base];
    return {
      area: area(areaByte & GAIA_PREVIEW_LAYOUT.areaIndexMask),
      scene: scene(data[base + 1]),
      nonNormal: (areaByte & GAIA_PREVIEW_LAYOUT.nonNormalFlag) !== 0
    };
  };
  assert.deepEqual(entry(0x0500), { area: '00 Melvir', scene: 'melvir 01', nonNormal: false });
  assert.deepEqual(entry(0x0680), { area: '0A Kant Isle', scene: 'assassins guild 01', nonNormal: false });
  assert.deepEqual(entry(0x0736), { area: '01 Mazewood', scene: 'valhalland 01', nonNormal: false });
  assert.deepEqual(entry(0x0530), { area: '03 Loban', scene: 'loban 03', nonNormal: false });
  assert.deepEqual(entry(0x05f4), { area: 'N/A UNUSED', scene: 'NONE', nonNormal: true });
  assert.deepEqual(entry(0x0854), { area: 'N/A STALE RECORD', scene: 'NONE', nonNormal: true });
  assert.deepEqual(entry(0x08ff), { area: 'N/A PREVIOUS MAP', scene: 'NONE', nonNormal: true });
  assert.equal(decodePreviewString(data, GAIA_PREVIEW_LAYOUT.outOfRangeOffset), 'OUT OF RANGE');
  assert.equal(decodePreviewString(data, GAIA_PREVIEW_LAYOUT.noneOffset), 'NONE');
  assert.equal(decodePreviewString(data, GAIA_PREVIEW_LAYOUT.unlabeledOffset), 'UNLABELED');
  assert.ok(built.gaiaPreview.areaStrings <= GAIA_PREVIEW_LAYOUT.areaIndexLimit);
  assert.ok(built.gaiaPreview.sceneStrings <= GAIA_PREVIEW_LAYOUT.sceneIndexLimit);

  const labelTable = built.gaiaPreview.labelTable;
  const labels = [];
  for (let index = 0; index < GAIA_PREVIEW_LAYOUT.labelLimit; index += 1) {
    const base = index * GAIA_PREVIEW_LAYOUT.labelEntryBytes;
    const word = labelTable.readUInt16LE(base);
    if (word === GAIA_PREVIEW_LAYOUT.labelSentinel) break;
    labels.push({ word, text: decodePreviewString(data, labelTable.readUInt16LE(base + 2)) });
  }
  assert.equal(labels.length, 54);
  assert.equal(
    labelTable.readUInt16LE(labels.length * GAIA_PREVIEW_LAYOUT.labelEntryBytes),
    GAIA_PREVIEW_LAYOUT.labelSentinel
  );
  for (let index = 1; index < labels.length; index += 1) {
    assert.ok(labels[index - 1].word < labels[index].word, 'sparse Sub Map labels should be sorted by word');
  }
  const label = (word) => labels.find((item) => item.word === word)?.text;
  assert.equal(label(0x0500), 'South Entrance');
  assert.equal(label(0x050a), 'Temple Light');
  assert.equal(label(0x0511), 'Patricks House');
  assert.equal(label(0x0513), 'Melvir Pub Door');
  assert.equal(label(0x0521), 'Patricks House Secret');
  assert.equal(label(0x0530), 'VOID');
  assert.equal(label(0x0531), 'Monicas Room w/ Protags');
  assert.equal(label(0x0533), 'Secret Corridor');
  assert.equal(label(0x0534), undefined, 'unlabelled rows fall back to UNLABELED');
  assert.equal(label(0x0538), 'VOID');
  for (const item of built.gaiaPreview.labelEntries) {
    assert.ok(item.raw.length <= GAIA_PREVIEW_LAYOUT.maxSubMapLength);
    assert.ok(item.display.length > 0 && item.display.length <= GAIA_PREVIEW_LAYOUT.maxSubMapLength);
  }
});

test('field command preview data carries screen effects, event-battle records and city-overlay rows', () => {
  const data = built.fieldPreview;
  assert.ok(
    data.length > FIELD_PREVIEW_LAYOUT.cityRecordsOffset +
      FIELD_PREVIEW_LAYOUT.cityRecordCount * FIELD_PREVIEW_LAYOUT.cityRecordBytes,
    'field preview data should include the magic-shop block after the city-overlay rows'
  );
  FIELD_SCREEN_EFFECTS.forEach((effect, index) => {
    assert.equal(data[FIELD_PREVIEW_LAYOUT.fxValuesOffset + index], effect.low);
    const offset = data[FIELD_PREVIEW_LAYOUT.fxNameOffsetsOffset + index];
    assert.equal(decodePreviewString(data, offset), effect.name, `screen-effect name ${index}`);
  });
  const record = (low) => {
    const base = FIELD_PREVIEW_LAYOUT.battleRecordsOffset + (low - 0x80) * FIELD_PREVIEW_LAYOUT.battleRecordBytes;
    return [data.readUInt16LE(base), data.readUInt16LE(base + 2), data.readUInt16LE(base + 4)];
  };
  assert.deepEqual(record(0x80), [0x0123, 0x034e, 0x016e]);
  assert.deepEqual(record(0xff), [0x00ff, 0x00ff, 0x00ff]);
  const city = (low) => {
    const base =
      FIELD_PREVIEW_LAYOUT.cityRecordsOffset +
      (low - 0x60) * FIELD_PREVIEW_LAYOUT.cityRecordBytes;
    return { sound: data[base], word: data.readUInt16LE(base + 1) };
  };
  assert.deepEqual(city(0x60), { sound: 0x16, word: 0x0690 });
  assert.deepEqual(city(0x78), { sound: 0x00, word: 0x06ab });
  assert.deepEqual(city(0x7f), { sound: 0x11, word: 0x0600 });
});

test('field command preview data carries the 80 magic-shop stock rows and school names', () => {
  const data = built.fieldPreview;
  const base = LAYOUT.fieldPreviewCpu & 0xffff;
  const stringAt = (pointer) => decodePreviewString(data, pointer - base);
  const row = (index) => ({
    name: stringAt(data.readUInt16LE(FIELD_PREVIEW_LAYOUT.magicNameOffsetsOffset + index * 2)),
    price: data.readUInt16LE(FIELD_PREVIEW_LAYOUT.magicPricesOffset + index * 2),
    level: data[FIELD_PREVIEW_LAYOUT.magicLevelsOffset + index]
  });
  const school = (index) =>
    stringAt(data.readUInt16LE(FIELD_PREVIEW_LAYOUT.magicSchoolOffsetsOffset + index * 2));
  assert.deepEqual(row(0), { name: 'Hellfire', price: 150, level: 1 });
  assert.deepEqual(row(7), { name: 'Incinerate', price: 9200, level: 10 });
  assert.deepEqual(row(79), { name: 'Phantom Dragon', price: 9900, level: 10 });
  assert.deepEqual(
    MAGIC_SCHOOL_NAMES.map((_, index) => school(index)),
    MAGIC_SCHOOL_NAMES
  );
  assert.ok(
    data.length <= 0xc00,
    'the field preview block should stay inside bank $27 through $27:FFFF'
  );
});

test('field cmds Magic Shops stream opens the SYS 0x5A preview in a 30-column box', () => {
  const stream = built.streams.get(STREAM_IDS.fieldMagic);
  assert.ok(stream.includes(Buffer.from([0x40, 0x5a])), 'magic-shop stream should invoke SYS 0x5A');
  assert.ok(
    stream.includes(Buffer.from([0x20, 30, 0x19])),
    'magic-shop preview needs the 30-column box for the 28-glyph stock rows'
  );
  assert.deepEqual(choiceTargets(stream), [STREAM_IDS.fieldMenu, STREAM_IDS.exit]);
  for (const label of ['Field Cmds', 'MAGIC SHOPS']) {
    assert.ok(glyphRuns(stream).includes(label), `magic-shop stream is missing "${label}"`);
  }
});

test('SYS 0x5A magic-shop preview lives in the $27:9400 block and fits before Gaia preview data', () => {
  const { handler, magicPreview } = built;
  const source = readFileSync(TOOL, 'utf8');
  assert.ok(handler.includes(Buffer.from([0xc9, 0x5a])), 'handler should dispatch SYS 0x5A');
  assert.ok(
    handler.includes(Buffer.from([0x5c, ...le3(LAYOUT.magicPreviewCpu)])),
    'SYS 0x5A should jump to the $27:9400 magic-shop preview block'
  );
  assert.ok(
    LAYOUT.stubFile + built.stub.length <= LAYOUT.magicPreviewFile,
    'magic-shop preview block should start after the trigger stub'
  );
  assert.ok(
    LAYOUT.magicPreviewFile + magicPreview.length <= LAYOUT.gaiaFile,
    'magic-shop preview block should stay before the Gaia preview data'
  );
  assert.equal(magicPreview[0], 0x4c, 'magic-shop block should jump to its SYS 0x5A entry');
  assert.match(source, /a\.label\('sys5a'\);/);
  assert.match(source, /a\.ldaImm\(0x40\);\s*a\.staLong\(SCRATCH\.workLo\);/);
  assert.match(source, /a\.ldaImm\(0x0c\);\s*a\.staLong\(SCRATCH\.workHi\);/);
  assert.match(source, /a\.eorImm\(0x10\);/);
  assert.match(source, /a\.cmpImm\(7\);/);
  assert.deepEqual(DEBUG_EN_MENU_LAYOUT.screens.magicShops.labels.footer, {
    row: 22,
    col: 3,
    text: 'U/D SCHOOL L/R MODE A/B'
  });
  assert.doesNotMatch(source, /NO STOCK FILLER ROW/);
  assert.ok(!source.includes("emitChars('FILLER')"), 'magic-shop preview should not draw filler pages');
  assert.match(
    source,
    /a\.label\('m10_up'\);[\s\S]*?a\.cmpImm\(10\);\s*a\.bcc\('m10_upStore'\);[\s\S]*?a\.ldaImm\(0\);/,
    'Up should wrap the school nibble from 9 to 0'
  );
  assert.match(
    source,
    /a\.label\('m10_down'\);[\s\S]*?a\.sbcImm\(1\);\s*a\.bcs\('m10_downStore'\);[\s\S]*?a\.ldaImm\(9\);/,
    'Down should wrap the school nibble from 0 to 9'
  );
  for (const key of ['magicBase', 'magicSlot', 'magicIndex']) {
    assert.ok(key in SCRATCH, `${key} should be in scratch`);
  }
});

test('field commands reload the field then dispatch the confirmed word', () => {
  const { stub, handler } = built;
  const dispatch = Buffer.from([0x22, 0x05, 0x80, 0x01]);
  const positions = [];
  for (let at = stub.indexOf(dispatch); at >= 0; at = stub.indexOf(dispatch, at + 1)) positions.push(at);
  assert.equal(positions.length, 5, 'stub should dispatch map warp, field reload, confirmed command, picker reload and picker result');
  const confirmedLoad = Buffer.from([0xaf, ...le3(SCRATCH.fieldCmdConfirmed)]);
  const confirmedAt = stub.indexOf(confirmedLoad);
  assert.ok(confirmedAt > positions[1] && confirmedAt < positions[2], 'confirmed field-command flag gates the third dispatch');
  const confirmedStore = Buffer.from([0x8f, ...le3(SCRATCH.fieldCmdConfirmed)]);
  assert.ok(handler.includes(confirmedStore), 'SYS 0C/0D/0E should set the field-command-confirmed flag');
  assert.ok(stub.includes(Buffer.from([0xaf, ...le3(SCRATCH.workHi), 0xc9, 0x0d])), 'stub should detect the 0D world-map picker command');
  assert.ok(stub.includes(Buffer.from([0xaf, 0xf0, 0x15, 0x7e, 0x8f, ...le3(SCRATCH.chosenLo)])), 'stub should capture the picker-selected low byte');
  assert.ok(stub.includes(Buffer.from([0xaf, 0xf1, 0x15, 0x7e, 0x8f, ...le3(SCRATCH.chosenHi)])), 'stub should capture the picker-selected high byte');
  assert.ok(stub.includes(Buffer.from([0xaf, ...le3(SCRATCH.chosenHi), 0xc9, 0x05])), 'stub should detect map-word high bytes');
  assert.ok(stub.includes(Buffer.from([0xaf, ...le3(SCRATCH.chosenLo), 0x8f, ...le3(SCRATCH.workLo)])), 'stub should route a map picker result through applyWarp');
  assert.ok(handler.includes(Buffer.from([0xc9, 0x0e])), 'handler should dispatch SYS 0E for the world-map page');
  assert.ok(handler.includes(Buffer.from([0xc9, 0x0f])), 'handler should dispatch SYS 0F for the city-overlay page');
});

test('map warp return-hub table maps non-hub scenes to same-area _01 scenes', () => {
  const hub = (word) => built.gaiaPreview.returnTable.readUInt16LE((word - 0x0500) * 2);
  assert.equal(hub(0x0601), 0x0600);
  assert.equal(hub(0x0602), 0x0600);
  assert.equal(hub(0x0501), 0x0500);
  assert.equal(hub(0x054e), 0x0500);
  assert.equal(hub(0x0686), 0x0681);
  assert.equal(hub(0x0778), 0x0777);
  for (const word of [0x0500, 0x0600, 0x0680, 0x08ff, 0x05f4]) {
    assert.equal(
      hub(word),
      0,
      `word $${word.toString(16).toUpperCase()} should not redirect its previous map`
    );
  }
  assert.ok(
    built.stub.includes(Buffer.from([0xbf, ...le3(LAYOUT.gaiaCpu + GAIA_PREVIEW_LAYOUT.returnTableOffset)])),
    'stub should read the return-hub table from the bank-$27 preview block'
  );
  assert.ok(
    built.stub.includes(Buffer.from([0xbf, 0x00, 0xe8, 0x19])),
    'stub should read hub starts from the $19:E800 map-entrance table'
  );
  for (const address of [0x7e111d, 0x7e111e, 0x7e111f, 0x7e1120, 0x7e11a1]) {
    assert.ok(
      built.stub.includes(Buffer.from([0x8f, ...le3(address)])),
      `stub should write previous-map field $${address.toString(16).toUpperCase()}`
    );
  }
});

test('map warp invalidates the field visual cache and renders SCENE in thin digits', () => {
  for (const address of [0x7e15e4, 0x7e15e5, 0x7e18d8, 0x7e18da]) {
    assert.ok(
      built.stub.includes(Buffer.from([0x8f, ...le3(address)])),
      `stub should invalidate the FieldCmd_Map cache key at $${address.toString(16).toUpperCase()}`
    );
  }
  assert.ok(
    built.handler.includes(Buffer.from([0xc9, 0x8a])),
    'preview printer should bound the digit-to-thin-glyph mapping'
  );
  assert.ok(
    built.handler.includes(Buffer.from([0x18, 0x69, 0x3e])),
    'preview printer should map SCENE digits $80-$89 to the thin $BE-$C7 glyphs'
  );
});

test('map warp selector and rich preview emit the three-digit, red-digit and lookup code', () => {
  const { handler } = built;
  const pattern = (...bytes) => Buffer.from(bytes);
  assert.ok(
    handler.includes(pattern(0xbf, ...le3(LAYOUT.gaiaCpu + GAIA_PREVIEW_LAYOUT.areaOffsetTableOffset))),
    'preview printer should resolve area strings through the interned offset table'
  );
  assert.ok(
    handler.includes(pattern(0xbf, ...le3(LAYOUT.gaiaCpu + GAIA_PREVIEW_LAYOUT.sceneOffsetTableOffset))),
    'preview printer should resolve scene strings through the interned offset table'
  );
  assert.ok(handler.includes(pattern(0xbf, 0x02, 0xe8, 0x19)), 'preview coordinates should read $19:E802 + index*4');
  assert.ok(
    handler.includes(pattern(0xa2, GAIA_PREVIEW_LAYOUT.labelTableOffset & 0xff, GAIA_PREVIEW_LAYOUT.labelTableOffset >> 8)),
    'Sub Map preview should scan the sparse label table at $1300'
  );
  assert.ok(handler.includes(pattern(0xc9, 0xff, 0xff)), 'Sub Map scan should stop at the $FFFF label terminator');
  assert.ok(
    handler.includes(pattern(0xaf, ...le3(SCRATCH.nib), 0x0a, 0x18, 0x69, 0x04, 0x8f, 0x07, 0x16, 0x7e)),
    'active digit should redraw at row 8, col 4 + 2*nibble'
  );
  assert.ok(
    handler.includes(pattern(0xaf, 0x96, 0x12, 0x7e, 0x8f, ...le3(SCRATCH.textAttr))),
    'active digit should save the inherited text attribute in $7F:E824'
  );
  assert.ok(
    handler.includes(pattern(0xa9, 0x24, 0x8f, 0x96, 0x12, 0x7e)),
    'active digit should use the red palette attribute $24'
  );
  assert.ok(
    handler.includes(pattern(0xaf, ...le3(SCRATCH.textAttr), 0x8f, 0x96, 0x12, 0x7e)),
    'active digit should restore the inherited text attribute after drawing'
  );
  assert.ok(handler.includes(pattern(0xc9, 0x00, 0x05, 0xb0)), 'out-of-range words should clamp to at least $0500');
  assert.ok(handler.includes(pattern(0xc9, 0x00, 0x09, 0x90)), 'out-of-range words should clamp to at most $08FF');
  const source = readFileSync(TOOL, 'utf8');
  assert.match(source, /ldaImm\(3\); \/\/ start on the 1s digit/);
  assert.match(source, /a\.cmpImm\(8\)/);
  assert.deepEqual(DEBUG_EN_MENU_LAYOUT.screens.mapWarp.labels.controlsDigit, { row: 18, col: 3, text: 'LEFT/RIGHT DIGIT' });
  assert.deepEqual(DEBUG_EN_MENU_LAYOUT.screens.mapWarp.labels.controlsValue, { row: 20, col: 3, text: 'UP/DOWN VALUE' });
  assert.equal(source.includes("'SELECT '"), false, 'the old Select 1-4 prompt should be removed');
});

test('debug-en choice tables route the top page, warp page and all item pages', () => {
  const top = built.streams.get(STREAM_IDS.top);
  assert.deepEqual(choiceTargets(top), [
    STREAM_IDS.exit,
    STREAM_IDS.warp,
    STREAM_IDS.party,
    STREAM_IDS.itemBase,
    STREAM_IDS.magic,
    STREAM_IDS.money,
    STREAM_IDS.fieldMenu,
    STREAM_IDS.toggles,
    STREAM_IDS.battleRank
  ]);

  const warp = built.streams.get(STREAM_IDS.warp);
  assert.deepEqual(choiceTargets(warp), [STREAM_IDS.top, STREAM_IDS.exit]);

  const money = built.streams.get(STREAM_IDS.money);
  assert.ok(money.includes(Buffer.from([0x40, 0x53])), 'Edit Money stream should invoke SYS 0x53');
  assert.deepEqual(choiceTargets(money), [STREAM_IDS.top, STREAM_IDS.top]);
  assert.ok(glyphRuns(money).includes('EDIT MONEY'));

  const fieldMenu = built.streams.get(STREAM_IDS.fieldMenu);
  assert.deepEqual(choiceTargets(fieldMenu), [
    STREAM_IDS.top,
    STREAM_IDS.fieldItem,
    STREAM_IDS.fieldGold,
    STREAM_IDS.fieldFlags,
    STREAM_IDS.fieldAudio,
    STREAM_IDS.fieldCity,
    STREAM_IDS.fieldMagic,
    STREAM_IDS.fieldWorld,
    STREAM_IDS.fieldBattles,
    STREAM_IDS.fieldFx
  ]);
  const fieldMenuLabels = glyphRuns(fieldMenu);
  const fixedMark = Buffer.from([0x40, 0x09, 0x04]);
  assert.ok(fieldMenu.includes(fixedMark), 'field menu values should use fixed-width SYS 09 mode 04');
  assert.ok(top.includes(fixedMark), 'top page values should use fixed-width SYS 09 mode 04');
  const flagsStream = built.streams.get(STREAM_IDS.fieldFlags);
  assert.ok(flagsStream.includes(Buffer.from([0x40, 0x20])), 'reward-flags stream should invoke SYS 0x20');
  assert.deepEqual(choiceTargets(flagsStream), [STREAM_IDS.fieldMenu, STREAM_IDS.fieldMenu]);
  assert.ok(glyphRuns(flagsStream).includes('REWARD FLAGS'));
  const cityStream = built.streams.get(STREAM_IDS.fieldCity);
  assert.ok(cityStream.includes(Buffer.from([0x40, 0x0f])), 'city-overlay stream should invoke SYS 0F');
  assert.deepEqual(choiceTargets(cityStream), [STREAM_IDS.fieldMenu, STREAM_IDS.exit]);
  assert.ok(glyphRuns(cityStream).includes('CITY OVERLAY'));
  const worldStream = built.streams.get(STREAM_IDS.fieldWorld);
  assert.ok(worldStream.includes(Buffer.from([0x40, 0x0e])), 'world-map stream should invoke SYS 0E');
  assert.deepEqual(choiceTargets(worldStream), [STREAM_IDS.fieldMenu, STREAM_IDS.exit]);
  for (const label of ['Field Cmds', 'Item Rwd', 'Gold Rwd', 'Reward Flags', 'Audio', 'City Ovl', 'Magic Shops', 'World Map', 'Battles', 'Screen FX']) {
    assert.ok(fieldMenuLabels.includes(label), `field menu is missing row "${label}"`);
  }
  for (const [id, page] of [
    [STREAM_IDS.fieldItem, 0],
    [STREAM_IDS.fieldGold, 1],
    [STREAM_IDS.fieldAudio, 2],
    [STREAM_IDS.fieldBattles, 3]
  ]) {
    const stream = built.streams.get(id);
    assert.ok(stream.includes(Buffer.from([0x40, 0x0c, page])), `field page 0x${id.toString(16)} should pass class page ${page}`);
    assert.deepEqual(choiceTargets(stream), [STREAM_IDS.fieldMenu, STREAM_IDS.exit]);
  }
  const magicStream = built.streams.get(STREAM_IDS.fieldMagic);
  assert.ok(magicStream.includes(Buffer.from([0x40, 0x5a])), 'magic-shop stream should invoke SYS 0x5A');
  const togglesStream = built.streams.get(STREAM_IDS.toggles);
  assert.ok(togglesStream.includes(Buffer.from([0x40, 0x09, 0x08])), 'toggles stream should invoke SYS 0x09 mode 0x08');
  assert.ok(togglesStream.includes(Buffer.from([0x20, 30, 0x19])), 'toggles overlay should use the 30-column box');
  assert.deepEqual(choiceTargets(togglesStream), [STREAM_IDS.top, STREAM_IDS.top]);
  assert.ok(glyphRuns(togglesStream).includes('TOGGLES'));
  assert.deepEqual(choiceTargets(magicStream), [STREAM_IDS.fieldMenu, STREAM_IDS.exit]);
  assert.ok(glyphRuns(magicStream).includes('MAGIC SHOPS'));
  const fxStream = built.streams.get(STREAM_IDS.fieldFx);
  assert.ok(fxStream.includes(Buffer.from([0x40, 0x0d])), 'screen FX stream should invoke SYS 0D');
  assert.deepEqual(choiceTargets(fxStream), [STREAM_IDS.fieldMenu, STREAM_IDS.exit]);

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
    assert.ok(labels.includes('SLOT ID QTY NAME'));
    assert.ok(
      built.streams.get(id).includes(Buffer.from([0x20, 29, 0x19])),
      `item page ${page} should use the 29-column box`
    );
    for (const label of ['Prev page', 'Next page', 'Back']) {
      assert.ok(labels.includes(label), `item page ${page} is missing row "${label}"`);
    }
  }
});

test('all 62 inventory slots have matching item-page rows, name calls and editor page arguments', () => {
  const seenSlots = [];
  for (const entry of built.itemPages) {
    const stream = built.streams.get(entry.streamId);
    const expectedCalls = [];
    const expectedNameCalls = [];
    for (let offset = 0; offset < entry.slotCount; offset += 1) {
      const slot = entry.slotStart + offset;
      seenSlots.push(slot);
      const address = 0x101d + 2 * (slot - 1);
      for (const current of [address, address + 1]) {
        expectedCalls.push([(current >> 8) & 0xff, current & 0xff]);
      }
      expectedNameCalls.push([(address >> 8) & 0xff, address & 0xff]);
    }
    assert.deepEqual(itemSysCalls(stream), expectedCalls, `item page ${entry.page} address rows`);
    assert.deepEqual(itemSysCalls(stream, 0x05), expectedNameCalls, `item page ${entry.page} name rows`);
    const fixedSpace = Buffer.from([0x40, 0x09, 0x04, 0xd1, 0xff]);
    let fixedSpaces = 0;
    for (let i = stream.indexOf(fixedSpace); i !== -1; i = stream.indexOf(fixedSpace, i + 1)) fixedSpaces += 1;
    assert.equal(fixedSpaces, entry.slotCount * 2, `item page ${entry.page} fixed-width separators`);
    assert.deepEqual(editorPageArgs(stream), [entry.page], `item page ${entry.page} editor argument`);
  }
  assert.deepEqual(seenSlots, Array.from({ length: TOTAL_SLOTS }, (_, index) => index + 1));
});

test('edit items displays ROM item names and falls back to EMPTY', () => {
  const { handler } = built;
  const source = readFileSync(TOOL, 'utf8');
  assert.ok(
    handler.includes(Buffer.from([0xbf, 0x00, 0x80, 0x21])),
    'item-name reader should load the EN name table at $21:8000,X'
  );
  assert.ok(
    handler.includes(Buffer.from([0xc0, 0x10, 0x00])),
    'item-name reader should cap each record at 16 glyph bytes'
  );
  assert.match(source, /a\.label\('printItemName'\)/);
  assert.match(source, /a\.ldaLongX\(0x218000\); \/\/ LDA \$21:8000,X/);
  assert.match(source, /a\.ldyImm\(0x0010\);/);
  assert.match(source, /a\.emit\(0x88\); \/\/ DEY/);
  assert.match(source, /a\.emit\(0xc0, 0x10, 0x00\); \/\/ CPY #\$0010/);
  assert.match(source, /a\.label\('printItemName'\);\s*a\.emit\(0x5a\); \/\/ PHY/);
  assert.match(source, /a\.emit\(0x7a\); \/\/ PLY\s*a\.emit\(0x60\); \/\/ RTS/);
  assert.equal(DEBUG_EN_MENU_LAYOUT.screens.itemOverlay.strings.emptyName, 'EMPTY');
  assert.match(source, /a\.label\('s09_itemName'\);/);
  assert.deepEqual(DEBUG_EN_MENU_LAYOUT.screens.itemOverlay.labels.namePrefix, {
    row: 12,
    col: 3,
    text: 'NAME '
  });
  assert.match(source, /a\.ldaLong\(SCRATCH\.itemId\);\s*a\.jsr\('printItemName'\);/);
});

test('field cmds Item Rwd preview prints the ROM item name through the shared lookup', () => {
  const { handler } = built;
  const source = readFileSync(TOOL, 'utf8');
  assert.match(source, /a\.label\('dfo_item'\);/);
  assert.match(
    source,
    /a\.ldaLongX\(0x1dfac0\); \/\/ reward byte table -> item id\s*a\.staLong\(SCRATCH\.tmp5\); \/\/ printByte3 clobbers tmp2\/tmp3; keep the id for the NAME row\s*a\.jsr\('printByte3'\);\s*emitLabel\(fc\.labels\.itemName\);\s*a\.ldaLong\(SCRATCH\.tmp5\);\s*a\.jsr\('printItemName'\);\s*emitLabel\(fc\.labels\.itemFlag\);/,
    'Item Rwd should print the reward byte ROM item name above the flag row'
  );
  const fcLayout = DEBUG_EN_MENU_LAYOUT.screens.fieldCommandPage;
  assert.deepEqual(fcLayout.labels.itemName, { row: 14, col: 3, text: 'NAME ' });
  assert.deepEqual(fcLayout.labels.itemFlag, { row: 16, col: 3, text: 'FLAG ' });
  assert.match(
    source,
    /a\.label\('dfo_gold'\);[\s\S]*?emitLabel\(fc\.labels\.goldFlag\);/,
    'Gold Rwd should keep its FLAG row at row 14'
  );
  assert.deepEqual(fcLayout.labels.goldFlag, { row: 14, col: 3, text: 'FLAG ' });
  assert.ok(
    handler.includes(Buffer.from([0xbf, 0xc0, 0xfa, 0x1d, 0x8f, ...le3(SCRATCH.tmp5)])),
    'Item Rwd should save the reward byte to scratch before printByte3'
  );
});

test('field cmds Gold Rwd labels jewel rewards as JEWELS and gold rewards as GOLD', () => {
  const source = readFileSync(TOOL, 'utf8');
  const fcLayout = DEBUG_EN_MENU_LAYOUT.screens.fieldCommandPage;
  assert.deepEqual(fcLayout.labels.gold, { row: 12, col: 3, text: 'GOLD ' });
  assert.deepEqual(fcLayout.labels.jewels, { row: 12, col: 3, text: 'JEWELS ' });
  assert.doesNotMatch(
    source,
    /a\.label\('dfo_gold'\);\s*emitLabel\(fc\.labels\.(?:gold|jewels)\);/,
    'Gold Rwd should choose its value label after reading the reward byte'
  );
  assert.match(
    source,
    /a\.label\('dfo_gold'\);[\s\S]*?a\.ldaLongX\(0x1dfac0\);[\s\S]*?a\.bitImm\(0x80\);\s*farBne\('dfo_gold_jewels'\);\s*emitLabel\(fc\.labels\.gold\);/,
    'Gold Rwd should print GOLD when reward-byte bit 7 is clear'
  );
  assert.match(
    source,
    /a\.label\('dfo_gold_jewels'\);\s*emitLabel\(fc\.labels\.jewels\);\s*a\.ldaLong\(SCRATCH\.tmp0\);\s*a\.andImm\(0x7f\);\s*a\.jsr\('printByte3'\);/,
    'Gold Rwd should print JEWELS when reward-byte bit 7 is set'
  );
});

test('field cmds reward pages clear the $10FD-$111C flag on X', () => {
  const { handler } = built;
  const source = readFileSync(TOOL, 'utf8');
  assert.match(source, /a\.label\('rewardFlagClear'\);/);
  assert.match(
    source,
    /a\.label\('s0c_reset'\);\s*a\.ldaLong\(SCRATCH\.field\);\s*a\.cmpImm\(2\);\s*farBcs\('s0c_loop'\);\s*a\.jsr\('rewardFlagClear'\);\s*a\.jmp\('s0c_loop'\);/,
    'X should clear the reward flag only on the Item Rwd and Gold Rwd pages'
  );
  assert.match(
    source,
    /a\.ldaLong\(SCRATCH\.edge0\);\s*a\.bitImm\(0x40\);\s*a\.bne\('s0c_reset'\);/,
    'SYS 0C should route the X button edge to s0c_reset'
  );
  assert.match(
    source,
    /farBcs\('dfo_controls_plain'\);\s*for \(const cell of fc\.labels\.controlsRewardRows\) emitLabel\(cell\);/,
    'reward overlays should draw the reward control rows'
  );
  assert.match(
    source,
    /a\.label\('dfo_controls_plain'\);\s*for \(const cell of fc\.labels\.controlsPlainRows\) emitLabel\(cell\);/,
    'non-reward overlays should draw the plain control rows'
  );
  const fcControls = DEBUG_EN_MENU_LAYOUT.screens.fieldCommandPage.labels;
  assert.deepEqual(fcControls.controlsRewardRows, [
    { row: 18, col: 3, text: 'L/R DIGIT  U/D VALUE' },
    { row: 20, col: 3, text: 'X RESET FLAG  Y FLAGS' }
  ]);
  assert.deepEqual(fcControls.controlsPlainRows, [
    { row: 18, col: 3, text: 'L/R DIGIT' },
    { row: 20, col: 3, text: 'U/D VALUE' }
  ]);
  assert.ok(
    handler.includes(Buffer.from([0xbf, 0xfd, 0x10, 0x7e])),
    'reward flag helpers should index $7E:10FD with the long,X read'
  );
  assert.ok(
    handler.includes(Buffer.from([0x9f, 0xfd, 0x10, 0x7e])),
    'rewardFlagClear should write the cleared bit back to $7E:10FD'
  );
});

test('field cmds Item Rwd and Gold Rwd jump to the matching reward-flag bit on Y', () => {
  const source = readFileSync(TOOL, 'utf8');
  assert.match(
    source,
    /a\.ldaLong\(SCRATCH\.edge1\);\s*a\.bitImm\(0x40\);\s*a\.bne\('s0c_flags'\);/,
    'SYS 0C should route the Y button edge to s0c_flags'
  );
  assert.match(
    source,
    /a\.label\('s0c_flags'\);\s*a\.ldaLong\(SCRATCH\.field\);\s*a\.cmpImm\(2\);\s*farBcs\('s0c_loop'\);/,
    'the Y shortcut should run only on Item Rwd and Gold Rwd'
  );
  assert.match(
    source,
    /a\.label\('loadRewardFlagPos'\);[\s\S]*?a\.ldaLong\(SCRATCH\.workLo\);\s*a\.andImm16\(0x00ff\);[\s\S]*?a\.staLong\(SCRATCH\.flagRow\);[\s\S]*?a\.staLong\(SCRATCH\.flagPage\);[\s\S]*?a\.staLong\(SCRATCH\.flagBit\);/,
    'loadRewardFlagPos should derive the row, page and bit from workLo'
  );
  assert.match(
    source,
    /a\.label\('s0c_flags'\);[\s\S]*?a\.staLong\(SCRATCH\.origLo\);[\s\S]*?a\.jsr\('loadRewardFlagPos'\);[\s\S]*?a\.jsr\('flagOverviewLoop'\);[\s\S]*?a\.ldaLong\(SCRATCH\.origLo\);[\s\S]*?a\.staLong\(SCRATCH\.workLo\);[\s\S]*?a\.jmp\('s0c_loop'\);/,
    'the shortcut should open the shared overview and restore the reward word on return'
  );
  assert.match(source, /a\.label\('flagOverviewLoop'\);\s*a\.label\('s20_loop'\);/);
  assert.match(source, /a\.label\('s20_cancel'\);\s*a\.emit\(0x60\);\s*\/\/ RTS to SYS20 cleanup or SYS0C reward-page shortcut/);
});

test('field cmds reward-flag overview lists the $10FD-$111C bits and toggles on A', () => {
  const { handler } = built;
  const source = readFileSync(TOOL, 'utf8');
  assert.match(source, /a\.cmpImm\(0x20\);\s*farBeq\('sys20'\);/);
  assert.match(
    source,
    /a\.label\('rewardFlagToggle'\);[\s\S]*?a\.eorLong\(SCRATCH\.tmp0\);[\s\S]*?a\.staLongX\(0x7e10fd\);/,
    'rewardFlagToggle should EOR the selected byte back into $7E:10FD'
  );
  assert.match(
    source,
    /a\.label\('loadSelectedFlag'\);[\s\S]*?for \(let i = 0; i < 5; i \+= 1\) a\.emit\(0x0a\); \/\/ ASL x5 -> \*32/,
    'loadSelectedFlag should compute flagPage*32 + flagRow*8 + flagBit'
  );
  const rewardLayout = DEBUG_EN_MENU_LAYOUT.screens.rewardFlags;
  assert.match(
    source,
    /a\.label\('drawFlagOverlay'\);[\s\S]*?emitPackedLabel\(reward\.labels\.title\);[\s\S]*?emitPackedLabel\(reward\.labels\.subtitle\);[\s\S]*?a\.ldaImm16\(0x10fd\);/,
    'reward-flag overlay should draw its titles and $10FD byte addresses'
  );
  assert.deepEqual(rewardLayout.labels.title, { row: 4, col: 3, key: 'Title' });
  assert.deepEqual(rewardLayout.labels.subtitle, { row: 6, col: 3, key: 'Flags' });
  assert.deepEqual(rewardLayout.labels.page, { row: 8, col: 3, key: 'Page' });
  assert.match(source, /emitPacked\('BitOrder'\);/);
  assert.match(
    source,
    /emitPackedLabel\(reward\.labels\.item\);[\s\S]*?a\.ldaLongX\(0x1dfac0\);[\s\S]*?a\.staLong\(SCRATCH\.tmp5\);[\s\S]*?a\.staLong\(SCRATCH\.tmp0\);[\s\S]*?a\.staLong\(SCRATCH\.tmp1\);[\s\S]*?a\.jsr\('printByte3'\);[\s\S]*?farBne\('dflag_reward_jewel'\);[\s\S]*?emitPackedLabel\(reward\.labels\.gold\);[\s\S]*?a\.ldaLong\(SCRATCH\.tmp0\);[\s\S]*?a\.jsr\('printDec16'\);[\s\S]*?a\.label\('dflag_reward_jewel'\);[\s\S]*?emitPackedLabel\(reward\.labels\.jewels\);[\s\S]*?a\.jsr\('printByte3'\);/,
    'reward-flag overview should show the reward byte item id and reward-byte gold/jewel value'
  );
  assert.doesNotMatch(
    source,
    /emitPackedLabel\(reward\.labels\.item\);[\s\S]*?a\.ldaLong\(SCRATCH\.workLo\);[\s\S]*?a\.staLong\(SCRATCH\.tmp0\);[\s\S]*?a\.ldaLongX\(0x1dfac0\);[\s\S]*?a\.jsr\('printByte3'\);/,
    'reward-flag overview should not compute gold from the selected low byte'
  );
  assert.deepEqual(rewardLayout.labels.item, { row: 20, col: 3, key: 'Item' });
  assert.deepEqual(rewardLayout.labels.gold, { row: 20, col: 13, key: 'Gold' });
  assert.deepEqual(rewardLayout.labels.jewels, { row: 20, col: 13, key: 'Jewels' });
  assert.deepEqual(rewardLayout.labels.navRow, { row: 22, col: 3, key: 'NavRow' });
  assert.deepEqual(rewardLayout.labels.navButtons, { row: 24, col: 3, key: 'NavButtons' });
  assert.equal(rewardLayout.strings.Item, 'ITEM ');
  assert.equal(rewardLayout.strings.Gold, 'GOLD ');
  assert.equal(rewardLayout.strings.Jewels, 'JEWELS ');
  assert.ok(
    handler.includes(Buffer.from([0xbf, 0xc0, 0xfa, 0x1d])),
    'reward-flag overview should read the reward byte table at $1D:FAC0'
  );
  assert.match(source, /a\.label\('dflag_rowLoop'\);/);
  assert.match(source, /a\.label\('dflag_bitLoop'\);/);
  assert.match(source, /a\.ldaImm\(0x24\);\s*a\.staLong\(0x1296\);/);
  assert.match(source, /a\.ldaLong\(SCRATCH\.edge0\);\s*a\.bitImm\(0x20\);\s*farBne\('s20_prevPage'\);/);
  assert.match(source, /a\.ldaLong\(SCRATCH\.edge0\);\s*a\.bitImm\(0x10\);\s*farBne\('s20_nextPage'\);/);
  assert.match(source, /a\.label\('s20_toggle'\);\s*a\.jsr\('loadSelectedFlag'\);\s*a\.jsr\('rewardFlagToggle'\);/);
  assert.equal(rewardLayout.strings.NavRow, 'U/D ROW LEFT/RIGHT BIT');
  assert.equal(rewardLayout.strings.NavButtons, 'L/R PAGE A TOGGLE B BACK');
  assert.match(
    source,
    /a\.label\('printPackedString'\);\s*a\.ldaLongX\(LAYOUT\.handlerCpu & 0xff0000\);/,
    'packed glyph strings should be read from bank $27'
  );
  assert.ok(handler.includes(Buffer.from([0x4f, ...le3(SCRATCH.tmp0)])), 'rewardFlagToggle should EOR scratch tmp0');
  assert.ok(handler.includes(Buffer.from([0xbf, 0x00, 0x00, 0x27])), 'packed-string reader should address bank $27');
  assert.ok(handler.includes(Buffer.from([0xbf, 0xfd, 0x10, 0x7e])), 'reward-flag overview should read $7E:10FD');
  assert.ok(handler.includes(Buffer.from([0x9f, 0xfd, 0x10, 0x7e])), 'reward-flag toggle should write $7E:10FD');
});

test('stub saves and restores $12F2 and handler uses the new scratch and layer-fill fix', () => {
  const { stub, handler, module } = built;
  const code = Buffer.concat([stub, handler]);
  const longAddressOpcodes = new Set([
    0x0f, 0x22, 0x2f, 0x4f, 0x5c, 0x6f, 0x8f, 0x9f, 0xaf, 0xbf, 0xcf, 0xef
  ]);
  for (let index = 0; index < code.length - 3; index += 1) {
    if (!longAddressOpcodes.has(code[index])) continue;
    const operand = code.readUIntLE(index + 1, 3);
    assert.ok(
      operand < 0x7e2000 || operand > 0x7e201d,
      `generated code still addresses old scratch $${operand.toString(16).toUpperCase()} at offset 0x${index.toString(16)}`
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
  assert.ok(handler.includes(Buffer.from([0xbf, 0x00, 0xa0, 0x27])), 'handler should read the bank-$27 Gaia preview table at $27:A000');
  assert.ok(
    handler.includes(Buffer.from([0xbf, ...le3(LAYOUT.fieldPreviewCpu)])),
    `handler should read the bank-$27 field preview block at $${LAYOUT.fieldPreviewCpu.toString(16).toUpperCase()}`
  );
  assert.ok(
    handler.includes(Buffer.from([0xbf, ...le3(LAYOUT.fieldPreviewCpu + FIELD_PREVIEW_LAYOUT.cityRecordsOffset)])),
    'handler should read city-overlay rows from the seeded field preview block'
  );
  assert.ok(handler.includes(Buffer.from([0xbf, 0x00, 0xac, 0x09])), 'handler should read event-battle records at $09:AC00');
  assert.ok(handler.includes(Buffer.from([0xbf, 0xc0, 0xfa, 0x1d])), 'handler should read reward bytes at $1D:FAC0');
  assert.ok(handler.includes(Buffer.from([0xbf, 0xfd, 0x10, 0x7e])), 'handler should read reward flags at $7E:10FD');
  assert.ok(built.streams.get(STREAM_IDS.warp).includes(Buffer.from([0x20, 0x1c, 0x19])), 'warp page should use the 28-column box that syncs with the preview rows');

  const patches = new Map(module.patches.map((patch) => [patch.id, patch]));
  assert.equal(patches.get('debug-en.pad-hook').bytes, '5C009027EA');
  assert.equal(patches.get('debug-en.sys-hook').bytes, '5C00CA27');
  assert.equal(patches.get('debug-en.walk-hook').bytes, built.walkHook.toString('hex').toUpperCase());
  assert.equal(patches.get('debug-en.symbol-hook').bytes, built.symbolHook.toString('hex').toUpperCase());
  assert.equal(patches.get('debug-en.event-hook').bytes, built.eventHook.toString('hex').toUpperCase());
  assert.equal(patches.get('debug-en.toggles').bytes, built.toggles.toString('hex').toUpperCase());
  assert.equal(patches.get('debug-en.stream-table').bytes, built.tableBytes.toString('hex').toUpperCase());
  assert.equal(patches.get('debug-en.money-editor').bytes, built.moneyEditor.toString('hex').toUpperCase());
  assert.equal(patches.get('debug-en.magic-editor').bytes, built.magicEditor.toString('hex').toUpperCase());
  assert.equal(patches.get('debug-en.magic-editor-strings').bytes, built.magicEditorStrings.data.toString('hex').toUpperCase());
  assert.equal(patches.get('debug-en.magic-preview').bytes, built.magicPreview.toString('hex').toUpperCase());
  assert.equal(patches.get('debug-en.party-editor').bytes, built.partyEditor.toString('hex').toUpperCase());
  assert.equal(patches.get('debug-en.trigger-stub').bytes, stub.toString('hex').toUpperCase());
  assert.equal(patches.get('debug-en.sys-handler').bytes, handler.toString('hex').toUpperCase());
  assert.equal(patches.get('debug-en.field-preview').bytes, built.fieldPreview.toString('hex').toUpperCase());
  assert.equal(patches.get('debug-en.streams').bytes, built.blob.toString('hex').toUpperCase());
  for (let index = 0; index < LAYOUT.boundaryReaderFiles.length; index += 1) {
    assert.equal(patches.get(`debug-en.boundary-reader-${index + 1}`).bytes, '27');
  }
});

test('map warp leaves $7E:1009-$100A for FieldCmd_Map to record the previous map', () => {
  const { stub, handler } = built;
  const code = Buffer.concat([stub, handler]);
  for (const address of [0x7e1009, 0x7e100a]) {
    assert.equal(
      code.indexOf(Buffer.from([0x8f, ...le3(address)])),
      -1,
      `generated code must not pre-write $${address.toString(16).toUpperCase()} before FieldCmd_Map`
    );
  }
  assert.ok(
    stub.includes(Buffer.from([0xaf, ...le3(SCRATCH.warpConfirmed)])),
    'stub should branch on the warp-confirmed flag'
  );
  assert.ok(
    handler.includes(Buffer.from([0x8f, ...le3(SCRATCH.warpConfirmed)])),
    'SYS 08 should set the warp-confirmed flag without changing $7E:1009-$100A'
  );
  assert.ok(
    stub.includes(Buffer.from([0xaf, ...le3(SCRATCH.workLo), 0x8f, 0xf0, 0x15, 0x7e])),
    'stub should copy the confirmed low word byte into $15F0'
  );
  assert.ok(
    stub.includes(Buffer.from([0xaf, ...le3(SCRATCH.workHi), 0x8f, 0xf1, 0x15, 0x7e])),
    'stub should copy the confirmed high word byte into $15F1'
  );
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
  assert.equal(patched.buffer.subarray(0x2223, 0x2227).toString('hex').toUpperCase(), '5C00CA27');
  for (const file of LAYOUT.boundaryReaderFiles) {
    assert.equal(patched.buffer[file], 0x27, `boundary reader at 0x${file.toString(16)}`);
  }
  assert.ok(
    patched.buffer.subarray(LAYOUT.tableFile, LAYOUT.tableFile + built.tableBytes.length).equals(built.tableBytes)
  );
  assert.ok(
    patched.buffer.subarray(LAYOUT.moneyEditorFile, LAYOUT.moneyEditorFile + built.moneyEditor.length)
      .equals(built.moneyEditor)
  );
  assert.ok(
    patched.buffer.subarray(LAYOUT.magicEditorFile, LAYOUT.magicEditorFile + built.magicEditor.length)
      .equals(built.magicEditor)
  );
  assert.ok(
    patched.buffer.subarray(LAYOUT.magicEditorStringsFile, LAYOUT.magicEditorStringsFile + built.magicEditorStrings.data.length)
      .equals(built.magicEditorStrings.data)
  );
  assert.ok(
    patched.buffer.subarray(LAYOUT.magicPreviewFile, LAYOUT.magicPreviewFile + built.magicPreview.length)
      .equals(built.magicPreview)
  );
  assert.ok(
    patched.buffer.subarray(LAYOUT.partyEditorFile, LAYOUT.partyEditorFile + built.partyEditor.length)
      .equals(built.partyEditor)
  );
  assert.ok(patched.buffer.subarray(LAYOUT.stubFile, LAYOUT.stubFile + built.stub.length).equals(built.stub));
  assert.ok(
    patched.buffer.subarray(LAYOUT.handlerFile, LAYOUT.handlerFile + built.handler.length).equals(built.handler)
  );
  assert.ok(
    patched.buffer.subarray(LAYOUT.fieldPreviewFile, LAYOUT.fieldPreviewFile + built.fieldPreview.length).equals(built.fieldPreview)
  );
  assert.ok(patched.buffer.subarray(LAYOUT.streamFile, LAYOUT.streamFile + built.blob.length).equals(built.blob));
  assert.ok(patched.buffer.subarray(LAYOUT.walkHookFile, LAYOUT.walkHookFile + built.walkHook.length).equals(built.walkHook));
  assert.ok(patched.buffer.subarray(LAYOUT.symbolHookFile, LAYOUT.symbolHookFile + built.symbolHook.length).equals(built.symbolHook));
  assert.ok(patched.buffer.subarray(LAYOUT.eventHookFile, LAYOUT.eventHookFile + built.eventHook.length).equals(built.eventHook));
  assert.ok(patched.buffer.subarray(LAYOUT.toggleFile, LAYOUT.toggleFile + built.toggles.length).equals(built.toggles));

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
  assert.equal(patched.buffer.subarray(0x2223, 0x2227).toString('hex').toUpperCase(), '5C00CA27');
  assert.ok(patched.buffer.subarray(LAYOUT.walkHookFile, LAYOUT.walkHookFile + built.walkHook.length).equals(built.walkHook));
  assert.ok(patched.buffer.subarray(LAYOUT.symbolHookFile, LAYOUT.symbolHookFile + built.symbolHook.length).equals(built.symbolHook));
  assert.ok(patched.buffer.subarray(LAYOUT.eventHookFile, LAYOUT.eventHookFile + built.eventHook.length).equals(built.eventHook));
  assert.ok(patched.buffer.subarray(LAYOUT.toggleFile, LAYOUT.toggleFile + built.toggles.length).equals(built.toggles));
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

test('IPS emitter writes standard records and round-trips changed regions', () => {
  const base = Buffer.from([0x00, 0x11, 0x22, 0x33, 0x44, 0x55]);
  const changed = Buffer.from([0x00, 0x99, 0x22, 0xaa, 0xbb, 0x55]);
  const ips = createIpsPatch(base, changed);
  assert.equal(ips.toString('hex').toUpperCase(), '50415443480000010001990000030002AABB454F46');
  assert.deepEqual(applyIpsPatch(base, ips), changed);

  const empty = createIpsPatch(base, Buffer.from(base));
  assert.equal(empty.toString('hex').toUpperCase(), '5041544348454F46');
  assert.deepEqual(applyIpsPatch(base, empty), base);

  assert.throws(() => createIpsPatch(base, Buffer.alloc(base.length + 1)), /equal-length/);
});

test('IPS emitter splits changed runs longer than the 16-bit record limit', () => {
  const base = Buffer.alloc(0x10020, 0x00);
  const changed = Buffer.from(base);
  changed.fill(0xaa, 0x10, 0x10 + 0x10000 + 5);
  const ips = createIpsPatch(base, changed);
  assert.equal(ips.length, 5 + 5 + 0xffff + 5 + 6 + 3);
  assert.deepEqual(applyIpsPatch(base, ips), changed);
});

test('debug-en module patches emit an IPS that reproduces the patched EN ROM', {
  skip: existsSync(EN_ROM_PATH) ? false : 'local EN ROM not present'
}, () => {
  const rom = readFileSync(EN_ROM_PATH);
  const plan = resolvePreset('debug-en', loadModules(), loadPresets(), { target: 'en' });
  const patched = applyPatches(rom, plan, 'en');
  const ips = createIpsPatch(rom, patched.buffer);
  assert.equal(ips.subarray(0, 5).toString('ascii'), 'PATCH');
  assert.equal(ips.subarray(-3).toString('ascii'), 'EOF');
  assert.ok(ips.length < rom.length, 'IPS should contain only changed regions');
  assert.deepEqual(applyIpsPatch(rom, ips), patched.buffer);
  assert.deepEqual(applyIpsPatch(rom, createIpsPatchFromPatches(built.module.patches)), patched.buffer);
});

test('build --ips writes an IPS patch next to the built ROM', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rs1-debug-en-ips-'));
  const originalPaths = { build: PATHS.build, artifacts: PATHS.artifacts, extracted: PATHS.extracted };
  try {
    const rom = Buffer.alloc(0x180000, 0x00);
    Buffer.from('ROMANCING SAGA'.padEnd(21, ' '), 'ascii').copy(rom, 0x7fc0);
    rom[0x7fd5] = 0x20;
    rom[0x7fd6] = 0x02;
    rom[0x7fd7] = 0x0c;
    rom[0x7fd8] = 0x03;
    rom[0x7fd9] = 0x01;
    rom.writeUInt16LE(0x8000, 0x7ffc);
    const romPath = join(dir, 'en.sfc');
    const outPath = join(dir, 'en-debug-en.sfc');
    writeFileSync(romPath, rom);

    PATHS.build = join(dir, 'work', 'build');
    PATHS.artifacts = join(dir, 'work', 'artifacts');
    PATHS.extracted = join(dir, 'work', 'extracted');

    const originalLog = console.log;
    let result;
    try {
      console.log = () => {};
      result = runBuild(['en'], { preset: 'debug-en', rom: romPath, out: outPath, ips: true, json: true });
    } finally {
      console.log = originalLog;
    }

    assert.equal(result.ok, true);
    const entry = result.results[0];
    assert.equal(entry.target, 'en');
    assert.equal(entry.patch.format, 'ips');
    assert.equal(entry.patch.path, join(dir, 'en-debug-en.ips'));
    assert.ok(entry.patch.size > 8);
    assert.equal(entry.patch.sha256, sha256(readFileSync(entry.patch.path)));
    assert.ok(entry.changedBytes > 0);
    assert.deepEqual(applyIpsPatch(rom, readFileSync(entry.patch.path)), readFileSync(outPath));
  } finally {
    PATHS.build = originalPaths.build;
    PATHS.artifacts = originalPaths.artifacts;
    PATHS.extracted = originalPaths.extracted;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('IPS emitter builds a patch from module patch records', () => {
  const ips = createIpsPatchFromPatches([
    { id: 'literal', op: 'write', offset: '0x000001', bytes: '99' },
    { id: 'fill', op: 'fill', offset: '0x000004', length: 3, value: 'aa' }
  ]);
  assert.equal(ips.subarray(0, 5).toString('ascii'), 'PATCH');
  assert.equal(ips.subarray(-3).toString('ascii'), 'EOF');
  assert.equal(ips.length, 22);
  assert.equal(ips.readUIntBE(11, 3), 4);
  assert.equal(ips.readUInt16BE(14), 0);
  assert.equal(ips.readUInt16BE(16), 3);
  assert.equal(ips[18], 0xaa);
  assert.deepEqual(applyIpsPatch(Buffer.alloc(8, 0), ips), Buffer.from([0x00, 0x99, 0x00, 0x00, 0xaa, 0xaa, 0xaa, 0x00]));
  assert.throws(
    () => createIpsPatchFromPatches([{ id: 'bad', op: 'write', offset: '0x000001', bytes: '9' }]),
    /whole hex bytes/
  );
});

test('debug-en generator emits a ROM-free IPS patch', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rs1-debug-en-generator-ips-'));
  try {
    const patchPath = join(dir, 'nested', 'en-debug-en.ips');
    const result = spawnSync(process.execPath, [TOOL, `--ips-out=${patchPath}`], {
      cwd: PATHS.root,
      encoding: 'utf8',
      env: { ...process.env, NO_COLOR: '1' }
    });
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    assert.match(result.stdout, /en-debug-en\.ips/);
    const rom = Buffer.alloc(0x180000, 0x00);
    const plan = resolvePreset('debug-en', loadModules(), loadPresets(), { target: 'en' });
    const patched = applyPatches(rom, plan, 'en');
    assert.deepEqual(applyIpsPatch(rom, readFileSync(patchPath)), patched.buffer);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('release workflow builds and uploads the debug-en IPS patch', () => {
  const workflow = readFileSync(join(PATHS.root, '.github', 'workflows', 'release.yml'), 'utf8');
  assert.match(workflow, /build-debug-menu-en\.mjs --ips-out=dist\/en-debug-en\.ips/);
  assert.match(workflow, /for file in dist\/\*\.exe dist\/\*\.ips/);
  assert.match(workflow, /gh release upload[^\n]*dist\/\*\.ips/);
  assert.match(workflow, /gh release create[^\n]*dist\/\*\.ips/);
});

test('audio track metadata sidecar covers $0B00-$0B2C and embeds album/title lines', () => {
  const metadata = loadAudioTrackMetadata();
  assert.deepEqual(validateAudioTrackMetadata(metadata), { tracks: 45, albumTracks: 38, unnumbered: 4 });
  assert.equal(Object.keys(metadata.tracks).length, 45);
  assert.equal(metadata.albumOrder.length, 45);
  assert.deepEqual([...metadata.albumOrder].sort(), Object.keys(metadata.tracks).sort());
  assert.equal(metadata.tracks['0D'].albumTrack, null);
  assert.deepEqual(metadata.tracks['0D'].titleLines, ['[Inn]']);
  assert.deepEqual(metadata.tracks['0A'].titleLines, ["Bard's Tale -", 'Once Upon a Time']);
  assert.deepEqual(metadata.tracks['21'].titleLines, ['Opening - Overture (1/2)']);
  assert.equal(AUDIO_TRACKS_LAYOUT.stringsOffset, AUDIO_TRACKS_LAYOUT.trackCount * AUDIO_TRACKS_LAYOUT.entryBytes);

  const generated = buildAudioTrackData(metadata);
  assert.ok(generated.data.equals(built.audioTracks.data));
  assert.equal(built.audioTracks.trackCount, 45);
  assert.equal(built.audioTracks.bytes, built.audioTracks.data.length);
  assert.ok(generated.data.length > AUDIO_TRACKS_LAYOUT.stringsOffset);

  const data = built.audioTracks.data;
  const lowBase = LAYOUT.audioTracksCpu & 0xffff;
  let titleLines = 0;
  for (let low = 0; low < AUDIO_TRACKS_LAYOUT.trackCount; low += 1) {
    const key = low.toString(16).toUpperCase().padStart(2, '0');
    const track = metadata.tracks[key];
    const base = low * AUDIO_TRACKS_LAYOUT.entryBytes;
    assert.equal(data[base + AUDIO_TRACKS_LAYOUT.albumOffset], track.albumTrack ?? AUDIO_TRACKS_LAYOUT.noneAlbum);
    const line1 = data.readUInt16LE(base + AUDIO_TRACKS_LAYOUT.line1PointerOffset);
    const line2 = data.readUInt16LE(base + AUDIO_TRACKS_LAYOUT.line2PointerOffset);
    const pointers = [line1, line2];
    track.titleLines.forEach((raw, index) => {
      const pointer = pointers[index];
      const offset = pointer - lowBase;
      assert.ok(
        offset >= AUDIO_TRACKS_LAYOUT.stringsOffset && offset < data.length,
        `audio track $${key} line ${index + 1} pointer 0x${pointer.toString(16)} is outside the title pool`
      );
      const text = decodePreviewString(data, offset);
      assert.equal(text, previewGlyphText(raw));
      assert.ok(text.length <= AUDIO_TRACKS_LAYOUT.maxTitleLength);
      titleLines += 1;
    });
    for (let index = track.titleLines.length; index < AUDIO_TRACKS_LAYOUT.maxTitleLines; index += 1) {
      assert.equal(pointers[index], 0, `audio track $${key} should have no line ${index + 1}`);
    }
  }
  assert.equal(built.audioTracks.titleLines, titleLines);
  assert.ok(built.audioTracks.stringCount < titleLines, 'duplicate [SFX] titles should be interned');
  assert.equal(data.readUInt16LE(0x24 * 5 + 1), data.readUInt16LE(0x2b * 5 + 1));
  assert.equal(data.readUInt16LE(0x24 * 5 + 1), data.readUInt16LE(0x2c * 5 + 1));
  assert.notEqual(data.readUInt16LE(0x01 * 5 + 3), 0, 'two-line tracks should carry a line 2 pointer');
  assert.equal(data.readUInt16LE(0x00 * 5 + 3), 0, 'single-line tracks should leave line 2 null');

  assert.deepEqual(built.module.generator.audioTracks, {
    file: `0x${LAYOUT.audioTracksFile.toString(16)}`,
    bytes: data.length,
    tracks: 45,
    titleLines,
    stringCount: built.audioTracks.stringCount
  });
  const layoutMarkdown = readFileSync(DEBUG_EN_LAYOUT_PATH, 'utf8');
  assert.match(layoutMarkdown, /\*\*Audio track metadata\*\* \(`debug-en\.audio-tracks`\)/);
  assert.match(layoutMarkdown, /### Audio track metadata/);
  assert.match(layoutMarkdown, /45 x 5-byte entries for \$0B00-\$0B2C/);

  const broken = JSON.parse(JSON.stringify(metadata));
  broken.tracks['00'].albumTrack = 39;
  assert.throws(() => validateAudioTrackMetadata(broken), /albumTrack must be null or 1-38/);
});

test('field cmds Audio (0B) shows ALBUM and two-line title from bank-$28 metadata', () => {
  const { handler } = built;
  const source = readFileSync(TOOL, 'utf8');
  const fcLayout = DEBUG_EN_MENU_LAYOUT.screens.fieldCommandPage;
  assert.deepEqual(fcLayout.labels.audioAlbum, { row: 14, col: 3, text: 'ALBUM ' });
  assert.deepEqual(fcLayout.labels.controlsAudioRows, [
    { row: 20, col: 3, text: 'L/R DIGIT  U/D VALUE' }
  ]);
  assert.equal(fcLayout.strings.audioNoTrack, 'NONE');
  assert.deepEqual(fcLayout.layout, {
    valueRow: 10,
    valueCol: 4,
    audioTitle1Row: 16,
    audioTitle1Col: 3,
    audioTitle2Row: 18,
    audioTitle2Col: 3
  });
  assert.match(
    source,
    /a\.label\('dfo_audio_seq'\);\s*emitChars\(fc\.strings\.audioSequence\);\s*a\.jsr\('printAudioTrackInfo'\);\s*a\.jmp\('dfo_audio_controls'\);/,
    'SEQUENCE audio entries should print the track readout'
  );
  assert.match(
    source,
    /a\.label\('dfo_audio_controls'\);\s*for \(const cell of fc\.labels\.controlsAudioRows\) emitLabel\(cell\);\s*a\.jmp\('dfo_controls_end'\);/,
    'Audio should draw its audio control row before the shared apply row'
  );
  assert.match(source, /a\.label\('audioTrackEntryX'\);[\s\S]*?a\.emit\(0x0a, 0x0a\);[\s\S]*?a\.adcLong\(SCRATCH\.tmp4\);[\s\S]*?a\.emit\(0xaa\);/);
  assert.match(source, /a\.label\('printAudioTrackString'\);\s*a\.label\('parts_loop'\);\s*a\.ldaLongX\(LAYOUT\.audioTracksCpu & 0xff0000\);/);
  assert.match(source, /a\.label\('printAudioTrackEntryLine'\);[\s\S]*?a\.emit\(0xe0, 0x00, 0x00\);[\s\S]*?farBeq\('patl_done'\);[\s\S]*?a\.jsr\('printAudioTrackString'\);/);
  assert.match(
    source,
    /a\.label\('printAudioTrackInfo'\);[\s\S]*?emitLabel\(fc\.labels\.audioAlbum\);[\s\S]*?a\.cmpImm\(AUDIO_TRACKS_LAYOUT\.noneAlbum\);[\s\S]*?emitChars\(fc\.strings\.audioNoTrack\);[\s\S]*?emitSetCursor\(fc\.layout\.audioTitle1Row, fc\.layout\.audioTitle1Col\);[\s\S]*?emitSetCursor\(fc\.layout\.audioTitle2Row, fc\.layout\.audioTitle2Col\);/,
    'printAudioTrackInfo should draw ALBUM/NONE and both title rows'
  );
  assert.ok(
    handler.includes(Buffer.from([0xbf, 0x00, 0xe2, 0x28])),
    'audio metadata should be read with LDA $28:E200,X'
  );
  assert.ok(
    handler.includes(Buffer.from([0xbf, 0x00, 0x00, 0x28])),
    'audio title strings should be read from bank $28'
  );
});

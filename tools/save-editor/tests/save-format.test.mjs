import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SLOT_COUNT,
  SLOT_SIZE,
  MIN_FILE_SIZE,
  RECORD_SIZE,
  INVENTORY_OFFSET,
  INVENTORY_SLOTS,
  CHECKSUM_OFFSET,
  MARKER_OFFSET,
  ARMOR_OFFSETS,
  WEAPON_OFFSET,
  MAGIC_OFFSET,
  FORMATION_OFFSET,
  checksumSlot,
  checksumInfo,
  slotMarkerOk,
  parseSlot,
  parseSaveFile,
  encodeSlot,
  replaceSlot
} from '../save-format.mjs';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TEST_DIR, '..', '..', '..');
const ARTIFACTS_DIR = path.join(REPO_ROOT, 'artifacts');
const HAWK_SRM = path.join(ARTIFACTS_DIR, 'en-saves', 'hawk-complete.srm');
const JP_SRM = path.join(ARTIFACTS_DIR, 'rs1-jp-save-20261208.srm');

function collectSrmFiles(directory) {
  const files = [];
  for (const name of readdirSync(directory)) {
    const full = path.join(directory, name);
    const info = statSync(full);
    if (info.isDirectory()) files.push(...collectSrmFiles(full));
    else if (name.toLowerCase().endsWith('.srm')) files.push(full);
  }
  return files;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function readU16(bytes, offset) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function loadHawkSlot() {
  const bytes = readFileSync(HAWK_SRM);
  const slotBytes = Uint8Array.from(bytes.subarray(0, SLOT_SIZE));
  const parsed = parseSlot(slotBytes, 1);
  assert.equal(parsed.active, true);
  return { bytes, slotBytes, parsed, model: clone(parsed.model) };
}

test('real JP and EN save artifacts parse and round-trip byte-for-byte', () => {
  const files = collectSrmFiles(ARTIFACTS_DIR);
  assert.ok(files.length >= 2, 'expected JP and EN .srm fixtures under artifacts/');
  let checkedSlots = 0;

  for (const file of files) {
    const bytes = readFileSync(file);
    const parsed = parseSaveFile(bytes);
    assert.equal(parsed.slots.length, SLOT_COUNT);
    for (const slot of parsed.slots) {
      if (!slot.active) {
        assert.equal(slot.model, null);
        continue;
      }
      checkedSlots += 1;
      assert.equal(slot.markerOk, true);
      assert.equal(slot.checksum.ok, true, `${file} slot ${slot.index} checksum`);
      const start = (slot.index - 1) * SLOT_SIZE;
      const original = Uint8Array.from(bytes.subarray(start, start + SLOT_SIZE));
      const encoded = encodeSlot(original, slot.model);
      assert.deepEqual(Buffer.from(encoded), Buffer.from(original));
    }
  }
  assert.ok(checkedSlots >= 5, 'expected several active slots across fixtures');
});

test('parsed values match known JP and EN fixture data', () => {
  const hawk = parseSaveFile(readFileSync(HAWK_SRM));
  const hawkSlot = hawk.slots[0];
  assert.equal(hawkSlot.active, true);
  assert.equal(hawkSlot.model.world.gold, 5294);
  assert.equal(hawkSlot.model.world.eventRank, 3356);
  assert.equal(hawkSlot.model.world.jewels, 1);
  assert.equal(hawkSlot.model.world.mapId, 26);
  assert.deepEqual(hawkSlot.model.world.formation, [0, 1, 3, 6, 7, 5]);
  assert.equal(hawkSlot.model.inventory[0].id, 255);
  assert.ok(hawkSlot.model.inventory.some((item) => item.id === 21));
  assert.equal(hawkSlot.model.party[0].hp, 999);
  assert.equal(hawkSlot.model.party[0].maxHp, 999);

  const jp = parseSaveFile(readFileSync(JP_SRM));
  assert.equal(jp.slots[0].active, true);
  assert.equal(jp.slots[0].model.world.gold, 10);
  assert.equal(jp.slots[0].model.inventory[0].id, 64);
  assert.equal(jp.slots[0].model.inventory[0].qty, 3);
  assert.equal(jp.slots[1].active, false);
  assert.equal(jp.slots[2].active, false);
});

test('checksum is the 16-bit little-endian word sum of bytes 0x000..0x9FB', () => {
  const { slotBytes, parsed } = loadHawkSlot();
  const expected = readU16(slotBytes, CHECKSUM_OFFSET);
  assert.equal(checksumSlot(slotBytes), expected);
  assert.equal(parsed.checksum.ok, true);
  assert.equal(parsed.checksum.stored, expected);
  assert.equal(parsed.checksum.computed, expected);
  assert.equal(slotMarkerOk(slotBytes), true);
  assert.equal(slotBytes[MARKER_OFFSET], 0xCD);
  assert.equal(slotBytes[MARKER_OFFSET + 1], 0xCD);
});

test('encodeSlot writes edited fields at their packed offsets and fixes checksum', () => {
  const { slotBytes: original, model } = loadHawkSlot();

  const member = model.party[0];
  member.name = [65, 66, 67, 68, 69, 0, 0, 0];
  member.hp = 1234;
  member.maxHp = 4321;
  member.stats = [11, 22, 33, 44, 55, 66, 77, 88];
  member.armor = [1, 2, 3, 4, 5, 6, 7];
  member.weapons[0] = { id: 4, uses: 9 };
  member.weapons[7] = { id: 42, uses: 200 };
  member.maxWp = 111;
  member.wp = 78;
  member.magic[0] = { stored: 1, current: 42, max: 7, mask: 0xFF };
  member.magic[4] = { stored: 0, current: 12, max: 34, mask: 56 };

  const inventoryIndex = 61;
  model.inventory[inventoryIndex] = { id: 64, qty: 99 };

  const world = model.world;
  world.formation = [8, 7, 6, 5, 4, 3];
  world.gold = 54321;
  world.jewels = 12;
  world.mapId = 77;
  world.coordX = 120;
  world.coordY = 45;
  world.regionUnlocked = 0xABCD;
  world.frontier = 0x21;
  world.ligau = 0x43;
  world.eventRank = 0x1234;
  world.facing = 2;
  world.speed = 9;

  const encoded = encodeSlot(original, model);
  assert.equal(encoded.length, SLOT_SIZE);
  assert.equal(encoded[MARKER_OFFSET], 0xCD);
  assert.equal(encoded[MARKER_OFFSET + 1], 0xCD);
  assert.equal(checksumInfo(encoded).ok, true);
  assert.equal(readU16(encoded, CHECKSUM_OFFSET), checksumSlot(encoded));

  const base = 0;
  assert.deepEqual(Array.from(encoded.subarray(base, base + 8)), member.name);
  assert.equal(readU16(encoded, base + 0x0C), 1234);
  assert.equal(readU16(encoded, base + 0x0E), 4321);
  for (let index = 0; index < 8; index += 1) {
    assert.equal(encoded[base + 0x14 + index], member.stats[index]);
  }
  for (let index = 0; index < ARMOR_OFFSETS.length; index += 1) {
    assert.equal(encoded[base + ARMOR_OFFSETS[index]], member.armor[index]);
    assert.equal(encoded[base + ARMOR_OFFSETS[index] + 1], original[base + ARMOR_OFFSETS[index] + 1]);
  }
  assert.equal(encoded[base + WEAPON_OFFSET], 4);
  assert.equal(encoded[base + WEAPON_OFFSET + 1], 9);
  assert.equal(encoded[base + WEAPON_OFFSET + 14], 42);
  assert.equal(encoded[base + WEAPON_OFFSET + 15], 200);
  assert.equal(encoded[base + 0x4A], 111);
  assert.equal(encoded[base + 0x4B], 78);

  for (let column = 0; column < 5; column += 1) {
    const magic = member.magic[column];
    assert.equal(encoded[base + MAGIC_OFFSET + column], magic.stored ? (0x80 | magic.current) : magic.current);
    assert.equal(encoded[base + MAGIC_OFFSET + 5 + column], magic.max);
    assert.equal(encoded[base + MAGIC_OFFSET + 10 + column], magic.mask);
  }

  assert.equal(encoded[INVENTORY_OFFSET + inventoryIndex * 2], 64);
  assert.equal(encoded[INVENTORY_OFFSET + inventoryIndex * 2 + 1], 99);

  assert.deepEqual(Array.from(encoded.subarray(FORMATION_OFFSET, FORMATION_OFFSET + 6)), world.formation);
  assert.equal(readU16(encoded, 0x806), 54321);
  assert.equal(encoded[0x808], 12);
  assert.equal(encoded[0x809], 77);
  assert.equal(encoded[0x80A], original[0x80A]);
  assert.equal(encoded[0x80B], 120);
  assert.equal(encoded[0x80C], 45);
  assert.equal(readU16(encoded, 0x89D), 0xABCD);
  assert.equal(encoded[0x89F], 0x21);
  assert.equal(encoded[0x8A8], 0x43);
  assert.equal(readU16(encoded, 0x925), 0x1234);
  assert.equal(encoded[0x9A0], (original[0x9A0] & 0xC0) | (2 << 4) | 9);

  for (const offset of [0x08, 0x09, 0x0A, 0x0B, 0x10, 0x11, 0x12, 0x13, 0x2B, 0x39, 0x80A]) {
    assert.equal(encoded[offset], original[offset], `unmodelled byte 0x${offset.toString(16)} should be preserved`);
  }
});

test('checksum mismatches are reported and corrected on encode', () => {
  const { slotBytes, parsed, model } = loadHawkSlot();
  const damaged = Uint8Array.from(slotBytes);
  damaged[0x0C] ^= 0x01;
  const info = checksumInfo(damaged);
  assert.equal(info.ok, false);
  assert.notEqual(info.stored, info.computed);

  const reparsed = parseSlot(damaged, 1);
  assert.equal(reparsed.active, true);
  assert.equal(reparsed.checksum.ok, false);

  const repaired = encodeSlot(damaged, model);
  assert.equal(checksumInfo(repaired).ok, true);
  assert.deepEqual(Buffer.from(repaired), Buffer.from(encodeSlot(slotBytes, parsed.model)));
});

test('inactive slots and invalid inputs are rejected', () => {
  const empty = new Uint8Array(SLOT_SIZE);
  const parsedEmpty = parseSlot(empty, 2);
  assert.equal(parsedEmpty.active, false);
  assert.equal(parsedEmpty.markerOk, false);
  assert.equal(parsedEmpty.model, null);

  assert.throws(() => parseSaveFile(new Uint8Array(MIN_FILE_SIZE - 1)), /at least/);
  assert.throws(() => encodeSlot(empty, {}), /CD CD|marker/i);
  assert.throws(() => encodeSlot(new Uint8Array(10), {}), /exactly/);

  const { slotBytes, model } = loadHawkSlot();
  const badCases = [
    (m) => { m.party[0].hp = 65536; },
    (m) => { m.party[0].name = [1, 2]; },
    (m) => { m.party[0].stats = [0, 0, 0, 0, 0, 0, 0, 256]; },
    (m) => { m.party[0].armor = [0, 0, 0]; },
    (m) => { m.party[0].weapons[0].uses = -1; },
    (m) => { m.party[0].magic[0].stored = 2; },
    (m) => { m.party[0].magic[0].current = 128; },
    (m) => { m.inventory.pop(); },
    (m) => { m.inventory[0].qty = 256; },
    (m) => { m.world.formation[0] = 16; },
    (m) => { m.world.gold = 65536; },
    (m) => { m.world.facing = 4; },
    (m) => { m.world.speed = 16; }
  ];
  for (const mutate of badCases) {
    const candidate = clone(model);
    mutate(candidate);
    assert.throws(() => encodeSlot(slotBytes, candidate), /must be/);
  }
  assert.throws(() => encodeSlot(slotBytes, null), /must be an object/);
  assert.throws(() => encodeSlot(slotBytes, { ...model, party: [] }), /array of length 6/);
});

test('replaceSlot only changes the target slot and validates slot numbers', () => {
  const bytes = readFileSync(HAWK_SRM);
  const parsed = parseSaveFile(bytes);
  const model = clone(parsed.slots[1].model);
  model.world.gold = 4321;

  const updated = replaceSlot(bytes, 2, model);
  assert.equal(updated.length, bytes.length);
  for (let slotIndex = 1; slotIndex <= SLOT_COUNT; slotIndex += 1) {
    const start = (slotIndex - 1) * SLOT_SIZE;
    const before = bytes.subarray(start, start + SLOT_SIZE);
    const after = updated.subarray(start, start + SLOT_SIZE);
    if (slotIndex === 2) {
      assert.notDeepEqual(Buffer.from(before), Buffer.from(after));
      assert.equal(checksumInfo(after).ok, true);
      assert.equal(parseSlot(after, 2).model.world.gold, 4321);
    } else {
      assert.deepEqual(Buffer.from(after), Buffer.from(before));
    }
  }
  assert.throws(() => replaceSlot(bytes, 0, model), /between 1 and 3/);
  assert.throws(() => replaceSlot(bytes, 4, model), /between 1 and 3/);
  assert.throws(() => replaceSlot(new Uint8Array(10), 1, model), /at least/);
});

test('packed record size and inventory constants cover the full slot', () => {
  assert.equal(RECORD_SIZE, 0x4C);
  assert.equal(INVENTORY_SLOTS, 62);
  assert.equal(INVENTORY_OFFSET + INVENTORY_SLOTS * 2 - 1, 0x898);
});

test('real EN save masks decode to the expected spells under the verified ascending bit order', () => {
  const names = JSON.parse(readFileSync(path.join(REPO_ROOT, 'db-jp', 'item-technique-names.json'), 'utf8')).slots;
  const spellsForMask = (element, mask) => Array.from({ length: 8 }, (_, bit) => (
    mask & (1 << bit) ? names[256 + element * 8 + bit].en : null
  )).filter(Boolean);

  const hawk = parseSaveFile(readFileSync(HAWK_SRM));
  const party = hawk.slots[0].model.party;

  assert.equal(party[0].magic[0].stored, 1);
  assert.deepEqual(spellsForMask(1, party[0].magic[0].mask), ['Healing Water', 'Strength Water', 'Rain Call']);
  assert.equal(party[5].magic[0].stored, 0);
  assert.deepEqual(spellsForMask(0, party[5].magic[0].mask), [
    'Hellfire', 'Fire Weapon', 'Self-Immolation', 'Fireball',
    'Elemental', 'Fire Wall', 'Phoenix', 'Incinerate'
  ]);
  assert.deepEqual(spellsForMask(6, 0x01), ['Poison Gas']);
  assert.deepEqual(spellsForMask(6, 0x80), ['Death Hand']);
});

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
  TEMPLATE_OFFSET,
  TEMPLATE_BODY_SIZE,
  TEMPLATE_COUNT,
  TEMPLATE_PADDING_OFFSET,
  FORMATION_OFFSET,
  AREA_CONDITION_OFFSET,
  AREA_CONDITION_COUNT,
  checksumSlot,
  checksumInfo,
  slotMarkerOk,
  parseSlot,
  parseSaveFile,
  encodeSlot,
  replaceSlot,
  copySlotBytes,
  copyPartyMember,
  copyTemplateToPartyMember,
  movePartyMember,
  AREA_NAME_OFFSET
} from '../save-format.mjs';
import {
  REGION_UNLOCK_BITS,
  REGION_UNLOCK_PRESETS,
  AREA_CONDITION_BYTES,
  AREA_CONDITION_PRESETS,
  regionNamesFor,
  areaBitNamesFor,
  areaWarningsFor
} from '../catalog.mjs';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TEST_DIR, '..', '..', '..');
const ARTIFACTS_DIR = path.join(REPO_ROOT, 'work', 'artifacts');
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
  assert.ok(files.length >= 2, 'expected JP and EN .srm fixtures under work/artifacts/');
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
  assert.equal(hawkSlot.model.world.mapWord, 0x061A);
  assert.equal(hawkSlot.rawHex.length, SLOT_SIZE * 2);
  assert.equal(hawkSlot.rawHex, Buffer.from(readFileSync(HAWK_SRM).subarray(0, SLOT_SIZE)).toString('hex').toUpperCase());
  assert.deepEqual(hawkSlot.model.world.formation, [0, 1, 3, 6, 7, 5]);
  assert.equal(hawkSlot.model.world.partyCount, 6);
  assert.deepEqual(hawkSlot.model.party.map((member) => member.characterId), [3, 11, 7, 5, 4, 6]);
  assert.equal(hawkSlot.model.world.currentVehicle, 0);
  assert.equal(hawkSlot.model.world.vehicleCompanion, 0);
  assert.equal(hawkSlot.model.world.messageSpeed, 0);
  assert.equal(hawkSlot.model.world.areaNameId, 0x2E);
  assert.equal(hawkSlot.model.world.previousMapWord, 0x0600);
  assert.equal(hawkSlot.model.world.previousCoordX, 63);
  assert.equal(hawkSlot.model.world.previousCoordY, 97);
  assert.deepEqual(hawkSlot.model.world.vehicleRecords[2], { mapWord: 0x06E5, coordX: 50, coordY: 89 });
  assert.deepEqual(hawkSlot.model.world.vehicleRecords[3], { mapWord: 0x0800, coordX: 127, coordY: 127 });
  assert.equal(hawkSlot.model.party[0].sexHand, 0);
  assert.equal(hawkSlot.model.party[0].statusWord, 0);
  assert.equal(hawkSlot.model.inventory[0].id, 255);
  assert.ok(hawkSlot.model.inventory.some((item) => item.id === 21));
  assert.equal(hawkSlot.model.party[0].hp, 999);
  assert.equal(hawkSlot.model.party[0].maxHp, 999);
  assert.equal(hawkSlot.model.templates.length, TEMPLATE_COUNT);
  assert.deepEqual(hawkSlot.model.templates.map((template) => template.characterId), Array.from({ length: TEMPLATE_COUNT }, (_, index) => index));
  assert.equal(hawkSlot.model.templates[0].hp, 50);
  assert.equal(hawkSlot.model.templates[0].maxHp, 682);
  assert.deepEqual(hawkSlot.model.templates[0].stats, [32, 42, 46, 36, 47, 46, 47, 41]);
  assert.equal(hawkSlot.model.templates[0].magic[2].max, 99);
  assert.equal(hawkSlot.model.templates[22].characterId, 22);

  const jp = parseSaveFile(readFileSync(JP_SRM));
  assert.equal(jp.slots[0].active, true);
  assert.equal(jp.slots[0].model.world.gold, 10);
  assert.equal(jp.slots[0].model.world.partyCount, 1);
  assert.equal(jp.slots[0].model.party[0].characterId, 4);
  assert.equal(jp.slots[0].model.world.currentVehicle, 1);
  assert.equal(jp.slots[0].model.world.vehicleCompanion, 1);
  assert.equal(jp.slots[0].model.world.messageSpeed, 8);
  assert.equal(jp.slots[0].model.world.areaNameId, 0x2B);
  assert.equal(jp.slots[0].model.party[0].sexHand, 0x80);
  assert.equal(jp.slots[0].model.templates[0].hp, 50);
  assert.equal(jp.slots[0].model.templates[0].maxHp, 56);
  assert.deepEqual(jp.slots[0].model.templates[0].stats, [4, 5, 4, 4, 5, 5, 5, 4]);
  assert.equal(jp.slots[0].model.templates[0].magic[2].max, 6);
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
  member.characterId = 5;
  member.sexHand = 0x80;
  member.statusWord = 0x1234;
  member.hp = 1234;
  member.maxHp = 4321;
  member.reservedWord = 0x5678;
  member.stateGate = 0x9ABC;
  member.stats = [11, 22, 33, 44, 55, 66, 77, 88];
  member.armor = [1, 2, 3, 4, 5, 6, 7];
  member.armorLead = 0x22;
  member.armorAux = [9, 8, 7, 6, 5, 4, 3];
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
  world.partyCount = 4;
  world.gold = 54321;
  world.jewels = 12;
  world.mapWord = 0x0762;
  world.coordX = 120;
  world.coordY = 45;
  world.vehicleRecords = [
    { mapWord: 0x0612, coordX: 10, coordY: 20 },
    { mapWord: 0, coordX: 0, coordY: 0 },
    { mapWord: 0x0762, coordX: 30, coordY: 40 },
    { mapWord: 0x08FE, coordX: 0x38, coordY: 0x40 }
  ];
  world.vehicleCompanion = 2;
  world.currentVehicle = 3;
  world.regionUnlocked = 0xABCD;
  world.areaConditions = [0xFF, 0x37, 0xEF, 0x7F, 0x1F, 0xFF, 0x1F, 0x1F, 0x6F, 0xF0];
  world.previousMapWord = 0x0762;
  world.previousCoordX = 11;
  world.previousCoordY = 22;
  world.messageSpeed = 9;
  world.areaNameId = 0x29;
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
  assert.equal(encoded[base + 0x08], 5);
  assert.equal(encoded[base + 0x09], 0x80);
  assert.equal(readU16(encoded, base + 0x0A), 0x1234);
  assert.equal(readU16(encoded, base + 0x0C), 1234);
  assert.equal(readU16(encoded, base + 0x0E), 4321);
  assert.equal(readU16(encoded, base + 0x10), 0x5678);
  assert.equal(readU16(encoded, base + 0x12), 0x9ABC);
  assert.equal(encoded[base + 0x2B], 0x22);
  for (let index = 0; index < 7; index += 1) {
    assert.equal(encoded[base + 0x2D + index * 2], member.armorAux[index]);
  }
  for (let index = 0; index < 8; index += 1) {
    assert.equal(encoded[base + 0x14 + index], member.stats[index]);
  }
  for (let index = 0; index < ARMOR_OFFSETS.length; index += 1) {
    assert.equal(encoded[base + ARMOR_OFFSETS[index]], member.armor[index]);
    assert.equal(encoded[base + ARMOR_OFFSETS[index] + 1], member.armorAux[index]);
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
  assert.equal(encoded[0x99D], 4);
  assert.equal(readU16(encoded, 0x806), 54321);
  assert.equal(encoded[0x808], 12);
  assert.equal(encoded[0x809], 0x62);
  assert.equal(encoded[0x80A], 0x07);
  assert.equal(readU16(encoded, 0x809), 0x0762);
  assert.equal(encoded[0x80B], 120);
  assert.equal(encoded[0x80C], 45);
  for (let index = 0; index < 4; index += 1) {
    const record = world.vehicleRecords[index];
    const recordBase = 0x80D + index * 4;
    assert.equal(readU16(encoded, recordBase), record.mapWord);
    assert.equal(encoded[recordBase + 2], record.coordX);
    assert.equal(encoded[recordBase + 3], record.coordY);
  }
  assert.equal(encoded[0x8FB], 2);
  assert.equal(encoded[0x8FC], 3);
  assert.equal(readU16(encoded, 0x89D), 0xABCD);
  for (let index = 0; index < AREA_CONDITION_COUNT; index += 1) {
    assert.equal(encoded[AREA_CONDITION_OFFSET + index], world.areaConditions[index]);
  }
  assert.equal(readU16(encoded, 0x91D), 0x0762);
  assert.equal(encoded[0x91F], 11);
  assert.equal(encoded[0x920], 22);
  assert.equal(encoded[0x922], (original[0x922] & 0xF0) | 9);
  assert.equal(encoded[AREA_NAME_OFFSET], 0x29);
  assert.equal(readU16(encoded, 0x925), 0x1234);
  assert.equal(encoded[0x9A0], (original[0x9A0] & 0xC0) | (2 << 4) | 9);

  for (const offset of [0x899, 0x921, 0x923, 0x924, 0x9A1]) {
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
    (m) => { m.party[0].characterId = 60; },
    (m) => { m.party[0].sexHand = 256; },
    (m) => { m.party[0].statusWord = 65536; },
    (m) => { m.party[0].reservedWord = -1; },
    (m) => { m.party[0].stateGate = 65536; },
    (m) => { m.party[0].armorLead = 256; },
    (m) => { m.party[0].armorAux.pop(); },
    (m) => { m.party[0].armorAux[0] = 256; },
    (m) => { m.party[0].hp = 65536; },
    (m) => { m.party[0].name = [1, 2]; },
    (m) => { m.party[0].stats = [0, 0, 0, 0, 0, 0, 0, 256]; },
    (m) => { m.party[0].armor = [0, 0, 0]; },
    (m) => { m.party[0].weapons[0].uses = -1; },
    (m) => { m.party[0].magic[0].stored = 2; },
    (m) => { m.party[0].magic[0].current = 128; },
    (m) => { m.templates.pop(); },
    (m) => { m.templates[0].characterId = 60; },
    (m) => { m.templates[0].sexHand = 256; },
    (m) => { m.templates[0].hp = 65536; },
    (m) => { m.templates[0].armorAux.pop(); },
    (m) => { m.templates[0].magic[0].mask = 256; },
    (m) => { m.inventory.pop(); },
    (m) => { m.inventory[0].qty = 256; },
    (m) => { m.world.formation[0] = 16; },
    (m) => { m.world.partyCount = 7; },
    (m) => { m.world.mapWord = 0; },
    (m) => { m.world.mapWord = 0x04FF; },
    (m) => { m.world.mapWord = 0x0900; },
    (m) => { m.world.mapWord = 0x10000; },
    (m) => { m.world.gold = 65536; },
    (m) => { m.world.facing = 4; },
    (m) => { m.world.speed = 16; },
    (m) => { m.world.vehicleRecords.pop(); },
    (m) => { m.world.vehicleRecords[0].mapWord = 0x04FF; },
    (m) => { m.world.vehicleRecords[0].coordX = 256; },
    (m) => { m.world.vehicleCompanion = 256; },
    (m) => { m.world.currentVehicle = 5; },
    (m) => { m.world.previousMapWord = 0x0900; },
    (m) => { m.world.previousCoordX = 256; },
    (m) => { m.world.previousCoordY = 256; },
    (m) => { m.world.messageSpeed = 16; },
    (m) => { m.world.areaNameId = 256; },
    (m) => { m.world.areaNameId = -1; },
    (m) => { m.world.areaConditions.pop(); },
    (m) => { m.world.areaConditions[9] = 256; }
  ];
  for (const mutate of badCases) {
    const candidate = clone(model);
    mutate(candidate);
    assert.throws(() => encodeSlot(slotBytes, candidate), /must be/);
  }
  assert.throws(() => encodeSlot(slotBytes, null), /must be an object/);
  assert.throws(() => encodeSlot(slotBytes, { ...model, party: [] }), /array of length 6/);
  assert.throws(() => encodeSlot(slotBytes, { ...model, templates: [] }), /array of length 23/);
});

test('template bodies at slot+0x1C8 are modeled, encoded at their body offsets, and reparse', () => {
  assert.equal(TEMPLATE_OFFSET, 0x1C8);
  assert.equal(TEMPLATE_BODY_SIZE, 0x44);
  assert.equal(TEMPLATE_COUNT, 23);
  assert.equal(TEMPLATE_PADDING_OFFSET, 0x7E4);
  const { slotBytes: original, model } = loadHawkSlot();
  const templateIndex = 3;
  const base = TEMPLATE_OFFSET + templateIndex * TEMPLATE_BODY_SIZE;
  const template = model.templates[templateIndex];
  template.characterId = 9;
  template.sexHand = 0x80;
  template.statusWord = 0x1234;
  template.hp = 321;
  template.maxHp = 654;
  template.reservedWord = 0x1111;
  template.stateGate = 0x2222;
  template.stats = [1, 2, 3, 4, 5, 6, 7, 8];
  template.magic[0] = { stored: 1, current: 42, max: 15, mask: 0xFF };
  template.magic[4] = { stored: 0, current: 12, max: 34, mask: 0x56 };
  template.armorLead = 0x22;
  template.armor = [10, 20, 30, 40, 50, 60, 70];
  template.armorAux = [1, 2, 3, 4, 5, 6, 7];
  template.weapons[0] = { id: 12, uses: 34 };
  template.weapons[7] = { id: 56, uses: 78 };
  template.maxWp = 77;
  template.wp = 66;

  const encoded = encodeSlot(original, model);
  assert.equal(encoded[base + 0x00], 9);
  assert.equal(encoded[base + 0x01], 0x80);
  assert.equal(readU16(encoded, base + 0x02), 0x1234);
  assert.equal(readU16(encoded, base + 0x04), 321);
  assert.equal(readU16(encoded, base + 0x06), 654);
  assert.equal(readU16(encoded, base + 0x08), 0x1111);
  assert.equal(readU16(encoded, base + 0x0A), 0x2222);
  for (let index = 0; index < 8; index += 1) assert.equal(encoded[base + 0x0C + index], template.stats[index]);
  assert.equal(encoded[base + 0x14], 0x80 | 42);
  assert.equal(encoded[base + 0x19], 15);
  assert.equal(encoded[base + 0x1E], 0xFF);
  assert.equal(encoded[base + 0x14 + 4], 12);
  assert.equal(encoded[base + 0x19 + 4], 34);
  assert.equal(encoded[base + 0x1E + 4], 0x56);
  assert.equal(encoded[base + 0x23], 0x22);
  for (let index = 0; index < 7; index += 1) {
    assert.equal(encoded[base + 0x24 + index * 2], template.armor[index]);
    assert.equal(encoded[base + 0x25 + index * 2], template.armorAux[index]);
  }
  assert.equal(encoded[base + 0x32], 12);
  assert.equal(encoded[base + 0x33], 34);
  assert.equal(encoded[base + 0x32 + 14], 56);
  assert.equal(encoded[base + 0x33 + 14], 78);
  assert.equal(encoded[base + 0x42], 77);
  assert.equal(encoded[base + 0x43], 66);
  const reparsed = parseSlot(encoded, 1);
  assert.deepEqual(reparsed.model.templates[templateIndex], template);
  assert.deepEqual(reparsed.model.templates.filter((_, index) => index !== templateIndex), model.templates.filter((_, index) => index !== templateIndex));
});

test('copyTemplateToPartyMember copies a template body into a party record and keeps the name span', () => {
  const { slotBytes: original, model } = loadHawkSlot();
  const targetName = [...model.party[1].name];
  const targetFormation = [...model.world.formation];
  const sourceTemplate = JSON.parse(JSON.stringify(model.templates[10]));
  assert.equal(sourceTemplate.characterId, 10);

  copyTemplateToPartyMember(model, 10, 1);
  assert.deepEqual(model.party[1].name, targetName, 'target name codes stay unchanged');
  assert.deepEqual(model.world.formation, targetFormation, 'formation cells stay unchanged');
  const { name, ...copiedBody } = model.party[1];
  assert.deepEqual(copiedBody, sourceTemplate, 'all modeled template body fields copy');
  assert.deepEqual(model.templates[10], sourceTemplate, 'source template stays unchanged');

  model.party[1].stats[0] = 1;
  assert.equal(model.templates[10].stats[0], sourceTemplate.stats[0], 'copied fields do not alias the source');
  model.party[1].stats[0] = sourceTemplate.stats[0];

  const encoded = encodeSlot(original, model);
  const reparsed = parseSlot(encoded, 1);
  assert.equal(reparsed.checksum.ok, true);
  assert.deepEqual(reparsed.model.party[1], model.party[1]);
  assert.deepEqual(reparsed.model.templates[10], sourceTemplate);

  assert.throws(() => copyTemplateToPartyMember(clone(model), 23, 1), /between 0 and 22/);
  assert.throws(() => copyTemplateToPartyMember(clone(model), -1, 1), /between 0 and 22/);
  assert.throws(() => copyTemplateToPartyMember(clone(model), 10, 6), /between 0 and 5/);
  assert.throws(() => copyTemplateToPartyMember(clone(model), 10, -1), /between 0 and 5/);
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

test('copySlotBytes copies complete slots, repairs checksums, and rejects invalid sources', () => {
  const bytes = readFileSync(JP_SRM);
  const original = parseSaveFile(bytes);
  assert.equal(original.slots[0].active, true);
  assert.equal(original.slots[1].active, false);

  const copied = copySlotBytes(bytes, 1, 2);
  assert.deepEqual(
    Buffer.from(copied.subarray(SLOT_SIZE, SLOT_SIZE * 2)),
    Buffer.from(bytes.subarray(0, SLOT_SIZE))
  );
  assert.deepEqual(Buffer.from(copied.subarray(0, SLOT_SIZE)), Buffer.from(bytes.subarray(0, SLOT_SIZE)));
  assert.deepEqual(
    Buffer.from(copied.subarray(SLOT_SIZE * 2, SLOT_SIZE * 3)),
    Buffer.from(bytes.subarray(SLOT_SIZE * 2, SLOT_SIZE * 3))
  );
  const reparsed = parseSaveFile(copied);
  assert.equal(reparsed.slots[1].active, true);
  assert.equal(reparsed.slots[1].checksum.ok, true);
  assert.deepEqual(reparsed.slots[1].model, original.slots[0].model);

  const damaged = Uint8Array.from(bytes);
  damaged[CHECKSUM_OFFSET] ^= 0xFF;
  assert.equal(checksumInfo(damaged.subarray(0, SLOT_SIZE)).ok, false);
  const repaired = copySlotBytes(damaged, 1, 2);
  const repairedTarget = repaired.subarray(SLOT_SIZE, SLOT_SIZE * 2);
  assert.equal(checksumInfo(repairedTarget).ok, true);
  assert.equal(checksumInfo(damaged.subarray(0, SLOT_SIZE)).ok, false);

  assert.throws(() => copySlotBytes(bytes, 1, 1), /must be different/);
  assert.throws(() => copySlotBytes(bytes, 2, 1), /empty or invalid/);
  assert.throws(() => copySlotBytes(bytes, 0, 2), /between 1 and 3/);
  assert.throws(() => copySlotBytes(bytes, 1, 4), /between 1 and 3/);
  assert.throws(() => copySlotBytes(new Uint8Array(10), 1, 2), /at least/);
});

test('copyPartyMember copies the complete 0x4C packed record and keeps the formation cell in sync', () => {
  const { slotBytes: original, model } = loadHawkSlot();
  copyPartyMember(model, 0, 1, { copyFormation: true });
  assert.deepEqual(model.party[1], model.party[0]);
  assert.equal(model.world.formation[1], model.world.formation[0]);

  const encoded = encodeSlot(original, model);
  assert.deepEqual(
    Array.from(encoded.subarray(0x4C, 0x98)),
    Array.from(encoded.subarray(0x00, 0x4C)),
    'target packed record should equal the source record byte-for-byte'
  );

  const withoutFormation = clone(model);
  const originalFormation = [...withoutFormation.world.formation];
  copyPartyMember(withoutFormation, 0, 2, { copyFormation: false });
  assert.deepEqual(withoutFormation.party[2], withoutFormation.party[0]);
  assert.equal(withoutFormation.world.formation[2], originalFormation[2]);

  assert.throws(() => copyPartyMember(clone(model), 0, 0), /must be different/);
  assert.throws(() => copyPartyMember(clone(model), 0, 6), /between 0 and 5/);
  assert.throws(() => copyPartyMember(clone(model), -1, 2), /between 0 and 5/);
});

test('movePartyMember reorders packed records together with their formation cells', () => {
  const { slotBytes: original, model } = loadHawkSlot();
  const originalIds = model.party.map((member) => member.characterId);
  const originalFormation = [...model.world.formation];
  assert.deepEqual(originalIds, [3, 11, 7, 5, 4, 6]);
  assert.deepEqual(originalFormation, [0, 1, 3, 6, 7, 5]);

  movePartyMember(model, 1, 4);
  assert.deepEqual(model.party.map((member) => member.characterId), [3, 7, 5, 4, 11, 6]);
  assert.deepEqual(model.world.formation, [0, 3, 6, 7, 1, 5]);

  const encoded = encodeSlot(original, model);
  const reparsed = parseSlot(encoded, 1);
  assert.equal(reparsed.checksum.ok, true);
  assert.deepEqual(reparsed.model.party, model.party);
  assert.deepEqual(reparsed.model.world.formation, model.world.formation);

  movePartyMember(model, 4, 1);
  assert.deepEqual(model.party.map((member) => member.characterId), originalIds);
  assert.deepEqual(model.party.map((member) => member.name), loadHawkSlot().model.party.map((member) => member.name));
  assert.deepEqual(model.world.formation, originalFormation);

  assert.throws(() => movePartyMember(clone(model), 0, 0), /must be different/);
  assert.throws(() => movePartyMember(clone(model), 0, 6), /between 0 and 5/);
  assert.throws(() => movePartyMember(clone(model), -1, 2), /between 0 and 5/);
});

test('map and location bit metadata matches RUNBOOK 5.23 masks, presets, and broken-bit warnings', () => {
  assert.equal(REGION_UNLOCK_BITS.length, 16);
  REGION_UNLOCK_BITS.forEach((entry, index) => {
    assert.equal(entry.bit, index);
    assert.equal(entry.mask, 1 << index);
  });
  const safeRegions = REGION_UNLOCK_PRESETS.find((preset) => preset.id === 'safe');
  const allRegions = REGION_UNLOCK_PRESETS.find((preset) => preset.id === 'all');
  assert.equal(safeRegions.value, 0xFB1F);
  assert.equal(allRegions.value, 0xFF1F);
  const safeRegionNames = regionNamesFor(safeRegions.value);
  assert.ok(safeRegionNames.includes('East Bafal'));
  assert.ok(safeRegionNames.includes('Ligau Isle (real)'));
  assert.ok(safeRegionNames.includes('South Rosalia'));
  assert.ok(!safeRegionNames.includes('Ligau Isle (fake)'));
  assert.equal(safeRegionNames.length, 12);
  assert.ok(regionNamesFor(allRegions.value).includes('Ligau Isle (fake)'));

  assert.equal(AREA_CONDITION_BYTES.length, 10);
  AREA_CONDITION_BYTES.forEach((definition, index) => {
    assert.equal(definition.index, index);
    assert.equal(definition.offset, AREA_CONDITION_OFFSET + index);
    assert.equal(definition.wram, 0x109F + index);
    assert.equal(definition.bits.length, 8);
    definition.bits.forEach((entry, bit) => {
      assert.equal(entry.bit, bit);
      assert.equal(entry.mask, 1 << bit);
    });
  });
  assert.deepEqual(areaBitNamesFor(0, 0x0A), ['Weston', 'New Road']);
  const brokenNames = AREA_CONDITION_BYTES
    .flatMap((definition) => definition.bits)
    .filter((entry) => entry.broken)
    .map((entry) => entry.name);
  assert.deepEqual(brokenNames, ['Doradol', 'Iron Rock', 'Kant Isle']);

  const safeAreas = AREA_CONDITION_PRESETS.find((preset) => preset.id === 'safe');
  assert.deepEqual(safeAreas.values, [0xFF, 0x37, 0xEF, 0x7F, 0x1F, 0xFF, 0x1F, 0x1F, 0x6F, 0xF0]);
  assert.deepEqual(areaWarningsFor(safeAreas.values), []);
  assert.equal(areaWarningsFor(new Array(10).fill(0xFF)).length, 3);
});

test('real EN save masks decode to the expected spells under the verified ascending bit order', () => {
  const names = JSON.parse(readFileSync(path.join(REPO_ROOT, 'data/jp', 'item-technique-names.json'), 'utf8')).slots;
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

// Pure save-file parsing/encoding for Romancing SaGa (SFC) .srm files.
// No Node-only imports: this module is safe to load from tests and browser tooling.

export const SLOT_COUNT = 3;
export const SLOT_SIZE = 0xA00;
export const MIN_FILE_SIZE = SLOT_COUNT * SLOT_SIZE; // 0x1E00
export const RECORD_SIZE = 0x4C;
export const PARTY_RECORD_COUNT = 6;
export const INVENTORY_OFFSET = 0x81D;
export const INVENTORY_SLOTS = 62;
export const GLOBAL_OFFSET = 0x800;
export const CHECKSUM_OFFSET = 0x9FC;
export const MARKER_OFFSET = 0x9FE;
export const CHECKSUM_END = 0x9FC;

export const STAT_LABELS = [
  'Strength', 'Vitality', 'Dexterity', 'Agility',
  'Intelligence', 'Willpower', 'Compassion', 'Charisma'
];

export const ARMOR_LABELS = ['Head', 'Body', 'Arms', 'Feet', 'Neck', 'Finger', 'Shield'];
export const ARMOR_OFFSETS = [0x2C, 0x2E, 0x30, 0x32, 0x34, 0x36, 0x38];
export const WEAPON_OFFSET = 0x3A;
export const WEAPON_COUNT = 8;
export const MAGIC_OFFSET = 0x1C;
export const MAGIC_COLUMN_STRIDE = 5;
export const MAGIC_COLUMN_COUNT = 5;
export const FORMATION_OFFSET = 0x800;
export const FORMATION_COUNT = 6;
export const AREA_CONDITION_OFFSET = 0x89F;
export const AREA_CONDITION_COUNT = 10;

export const MAGIC_COLUMNS = [
  { even: 'Fire', odd: 'Water' },
  { even: 'Earth', odd: 'Wind' },
  { even: 'Light', odd: 'Dark' },
  { even: 'Evil', odd: 'Spirit' },
  { even: 'Sorcery', odd: 'Mirage' }
];

function fail(message) { throw new Error(message); }

function requireObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object.`);
  return value;
}

function requireArray(value, length, label) {
  if (!Array.isArray(value) || value.length !== length) fail(`${label} must be an array of length ${length}.`);
  return value;
}

function requireInt(value, min, max, label) {
  if (!Number.isInteger(value) || value < min || value > max) {
    fail(`${label} must be an integer between ${min} and ${max}.`);
  }
  return value;
}

function readU16(slot, offset) {
  return (slot[offset] | (slot[offset + 1] << 8)) & 0xFFFF;
}

function writeU16(slot, offset, value) {
  slot[offset] = value & 0xFF;
  slot[offset + 1] = (value >>> 8) & 0xFF;
}

export function checksumSlot(slot) {
  if (!slot || slot.length !== SLOT_SIZE) fail(`Slot must be exactly ${SLOT_SIZE} bytes (0x${SLOT_SIZE.toString(16).toUpperCase()}).`);
  let sum = 0;
  for (let offset = 0; offset < CHECKSUM_END; offset += 2) {
    sum = (sum + (slot[offset] | (slot[offset + 1] << 8))) & 0xFFFF;
  }
  return sum;
}

export function slotMarkerOk(slot) {
  return slot.length >= SLOT_SIZE && slot[MARKER_OFFSET] === 0xCD && slot[MARKER_OFFSET + 1] === 0xCD;
}

export function checksumInfo(slot) {
  const stored = readU16(slot, CHECKSUM_OFFSET);
  const computed = checksumSlot(slot);
  return { stored, computed, ok: stored === computed };
}

function parsePartyMember(slot, recordIndex) {
  const base = recordIndex * RECORD_SIZE;
  const name = Array.from(slot.subarray(base, base + 8));
  const hp = readU16(slot, base + 0x0C);
  const maxHp = readU16(slot, base + 0x0E);
  const stats = Array.from(slot.subarray(base + 0x14, base + 0x1C));
  const armor = ARMOR_OFFSETS.map((offset) => slot[base + offset]);
  const weapons = [];
  for (let index = 0; index < WEAPON_COUNT; index += 1) {
    const weaponBase = base + WEAPON_OFFSET + index * 2;
    weapons.push({ id: slot[weaponBase], uses: slot[weaponBase + 1] });
  }
  const magic = MAGIC_COLUMNS.map((_, column) => {
    const first = slot[base + MAGIC_OFFSET + column];
    const stored = (first & 0x80) ? 1 : 0;
    return {
      stored,
      current: first & 0x7F,
      max: slot[base + MAGIC_OFFSET + MAGIC_COLUMN_STRIDE + column],
      mask: slot[base + MAGIC_OFFSET + MAGIC_COLUMN_STRIDE * 2 + column]
    };
  });
  return {
    name, hp, maxHp, wp: slot[base + 0x4B], maxWp: slot[base + 0x4A],
    stats, armor, weapons, magic
  };
}

function parseInventory(slot) {
  const inventory = [];
  for (let index = 0; index < INVENTORY_SLOTS; index += 1) {
    const offset = INVENTORY_OFFSET + index * 2;
    inventory.push({ id: slot[offset], qty: slot[offset + 1] });
  }
  return inventory;
}

function parseWorld(slot) {
  return {
    formation: Array.from(slot.subarray(FORMATION_OFFSET, FORMATION_OFFSET + FORMATION_COUNT)),
    gold: readU16(slot, 0x806),
    jewels: slot[0x808],
    mapId: slot[0x809],
    coordX: slot[0x80B],
    coordY: slot[0x80C],
    regionUnlocked: readU16(slot, 0x89D),
    areaConditions: Array.from(slot.subarray(AREA_CONDITION_OFFSET, AREA_CONDITION_OFFSET + AREA_CONDITION_COUNT)),
    eventRank: readU16(slot, 0x925),
    facing: (slot[0x9A0] >> 4) & 0x03,
    speed: slot[0x9A0] & 0x0F
  };
}

export function parseSlot(slot, index = 1) {
  if (!slot || slot.length !== SLOT_SIZE) fail(`Slot ${index} must be exactly ${SLOT_SIZE} bytes.`);
  const markerOk = slotMarkerOk(slot);
  const checksum = checksumInfo(slot);
  const result = { index, active: markerOk, markerOk, checksum, model: null };
  if (!markerOk) return result;
  result.model = {
    party: Array.from({ length: PARTY_RECORD_COUNT }, (_, recordIndex) => parsePartyMember(slot, recordIndex)),
    inventory: parseInventory(slot),
    world: parseWorld(slot)
  };
  return result;
}

export function parseSaveFile(bytes) {
  if (!bytes || typeof bytes.length !== 'number') fail('Save data must be a byte array.');
  if (bytes.length < MIN_FILE_SIZE) {
    fail(`Save file must be at least ${MIN_FILE_SIZE} bytes (0x1E00); got ${bytes.length}.`);
  }
  const slots = [];
  for (let index = 0; index < SLOT_COUNT; index += 1) {
    const start = index * SLOT_SIZE;
    slots.push(parseSlot(bytes.subarray(start, start + SLOT_SIZE), index + 1));
  }
  return { size: bytes.length, slots };
}

function validatePartyMember(member, recordIndex) {
  const label = `Party member ${recordIndex + 1}`;
  requireObject(member, label);
  requireArray(member.name, 8, `${label} name`);
  member.name.forEach((value, index) => requireInt(value, 0, 255, `${label} name code ${index + 1}`));
  requireInt(member.hp, 0, 0xFFFF, `${label} HP`);
  requireInt(member.maxHp, 0, 0xFFFF, `${label} max HP`);
  requireInt(member.wp, 0, 255, `${label} WP`);
  requireInt(member.maxWp, 0, 255, `${label} max WP`);
  requireArray(member.stats, 8, `${label} stats`);
  member.stats.forEach((value, index) => requireInt(value, 0, 255, `${label} ${STAT_LABELS[index]}`));
  requireArray(member.armor, ARMOR_LABELS.length, `${label} armor`);
  member.armor.forEach((value, index) => requireInt(value, 0, 255, `${label} ${ARMOR_LABELS[index]} item ID`));
  requireArray(member.weapons, WEAPON_COUNT, `${label} weapons`);
  member.weapons.forEach((weapon, index) => {
    requireObject(weapon, `${label} weapon ${index + 1}`);
    requireInt(weapon.id, 0, 255, `${label} weapon ${index + 1} ID`);
    requireInt(weapon.uses, 0, 255, `${label} weapon ${index + 1} uses`);
  });
  requireArray(member.magic, MAGIC_COLUMN_COUNT, `${label} magic`);
  member.magic.forEach((column, index) => {
    requireObject(column, `${label} magic column ${index + 1}`);
    requireInt(column.stored, 0, 1, `${label} magic column ${index + 1} element selector`);
    requireInt(column.current, 0, 127, `${label} magic column ${index + 1} current level`);
    requireInt(column.max, 0, 255, `${label} magic column ${index + 1} max level`);
    requireInt(column.mask, 0, 255, `${label} magic column ${index + 1} spell mask`);
  });
}

function validateModel(model) {
  requireObject(model, 'Slot model');
  requireArray(model.party, PARTY_RECORD_COUNT, 'Party');
  model.party.forEach((member, index) => validatePartyMember(member, index));
  requireArray(model.inventory, INVENTORY_SLOTS, 'Inventory');
  model.inventory.forEach((item, index) => {
    requireObject(item, `Inventory slot ${index + 1}`);
    requireInt(item.id, 0, 255, `Inventory slot ${index + 1} item ID`);
    requireInt(item.qty, 0, 255, `Inventory slot ${index + 1} quantity`);
  });
  const world = requireObject(model.world, 'World block');
  requireArray(world.formation, FORMATION_COUNT, 'Formation');
  world.formation.forEach((value, index) => requireInt(value, 0, 15, `Formation member ${index + 1} cell`));
  requireInt(world.gold, 0, 0xFFFF, 'Gold');
  requireInt(world.jewels, 0, 255, 'Jewels');
  requireInt(world.mapId, 0, 255, 'Map ID');
  requireInt(world.coordX, 0, 255, 'Coordinate X');
  requireInt(world.coordY, 0, 255, 'Coordinate Y');
  requireInt(world.regionUnlocked, 0, 0xFFFF, 'Unlocked-region word');
  requireArray(world.areaConditions, AREA_CONDITION_COUNT, 'Area conditions');
  world.areaConditions.forEach((value, index) => {
    requireInt(value, 0, 255, `Area condition byte ${index + 1}`);
  });
  requireInt(world.eventRank, 0, 0xFFFF, 'Event rank');
  requireInt(world.facing, 0, 3, 'Facing');
  requireInt(world.speed, 0, 15, 'Speed');
}

export function encodeSlot(originalSlot, model) {
  if (!originalSlot || originalSlot.length !== SLOT_SIZE) fail(`Slot must be exactly ${SLOT_SIZE} bytes.`);
  if (!slotMarkerOk(originalSlot)) fail('Cannot edit an empty or invalid slot (missing CD CD marker).');
  validateModel(model);
  const slot = new Uint8Array(originalSlot);

  model.party.forEach((member, recordIndex) => {
    const base = recordIndex * RECORD_SIZE;
    member.name.forEach((value, index) => { slot[base + index] = value; });
    writeU16(slot, base + 0x0C, member.hp);
    writeU16(slot, base + 0x0E, member.maxHp);
    member.stats.forEach((value, index) => { slot[base + 0x14 + index] = value; });
    member.armor.forEach((value, index) => { slot[base + ARMOR_OFFSETS[index]] = value; });
    member.weapons.forEach((weapon, index) => {
      const weaponBase = base + WEAPON_OFFSET + index * 2;
      slot[weaponBase] = weapon.id;
      slot[weaponBase + 1] = weapon.uses;
    });
    member.magic.forEach((column, index) => {
      const current = column.current & 0x7F;
      slot[base + MAGIC_OFFSET + index] = column.stored ? (0x80 | current) : current;
      slot[base + MAGIC_OFFSET + MAGIC_COLUMN_STRIDE + index] = column.max;
      slot[base + MAGIC_OFFSET + MAGIC_COLUMN_STRIDE * 2 + index] = column.mask;
    });
    slot[base + 0x4A] = member.maxWp;
    slot[base + 0x4B] = member.wp;
  });

  model.inventory.forEach((item, index) => {
    const offset = INVENTORY_OFFSET + index * 2;
    slot[offset] = item.id;
    slot[offset + 1] = item.qty;
  });

  const world = model.world;
  world.formation.forEach((value, index) => { slot[FORMATION_OFFSET + index] = value; });
  writeU16(slot, 0x806, world.gold);
  slot[0x808] = world.jewels;
  slot[0x809] = world.mapId;
  slot[0x80B] = world.coordX;
  slot[0x80C] = world.coordY;
  writeU16(slot, 0x89D, world.regionUnlocked);
  world.areaConditions.forEach((value, index) => {
    slot[AREA_CONDITION_OFFSET + index] = value;
  });
  writeU16(slot, 0x925, world.eventRank);
  slot[0x9A0] = (slot[0x9A0] & 0xC0) | ((world.facing & 0x03) << 4) | (world.speed & 0x0F);

  writeU16(slot, CHECKSUM_OFFSET, checksumSlot(slot));
  slot[MARKER_OFFSET] = 0xCD;
  slot[MARKER_OFFSET + 1] = 0xCD;
  return slot;
}

export function replaceSlot(bytes, slotNumber, model) {
  if (!bytes || typeof bytes.length !== 'number' || bytes.length < MIN_FILE_SIZE) {
    fail(`Save file must be at least ${MIN_FILE_SIZE} bytes (0x1E00).`);
  }
  requireInt(slotNumber, 1, SLOT_COUNT, 'Slot number');
  const output = new Uint8Array(bytes);
  const start = (slotNumber - 1) * SLOT_SIZE;
  const originalSlot = output.subarray(start, start + SLOT_SIZE);
  const encoded = encodeSlot(originalSlot, model);
  output.set(encoded, start);
  return output;
}

export function copySlotBytes(bytes, sourceSlot, targetSlot) {
  if (!bytes || typeof bytes.length !== 'number' || bytes.length < MIN_FILE_SIZE) {
    fail(`Save file must be at least ${MIN_FILE_SIZE} bytes (0x1E00).`);
  }
  requireInt(sourceSlot, 1, SLOT_COUNT, 'Source slot');
  requireInt(targetSlot, 1, SLOT_COUNT, 'Target slot');
  if (sourceSlot === targetSlot) fail('Source and target slots must be different.');
  const output = new Uint8Array(bytes);
  const sourceStart = (sourceSlot - 1) * SLOT_SIZE;
  const targetStart = (targetSlot - 1) * SLOT_SIZE;
  const sourceBytes = output.subarray(sourceStart, sourceStart + SLOT_SIZE);
  if (!slotMarkerOk(sourceBytes)) {
    fail(`Source slot ${sourceSlot} is empty or invalid (missing CD CD marker).`);
  }
  const copied = new Uint8Array(sourceBytes);
  writeU16(copied, CHECKSUM_OFFSET, checksumSlot(copied));
  copied[MARKER_OFFSET] = 0xCD;
  copied[MARKER_OFFSET + 1] = 0xCD;
  output.set(copied, targetStart);
  return output;
}

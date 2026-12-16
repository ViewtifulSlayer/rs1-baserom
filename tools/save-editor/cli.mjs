#!/usr/bin/env node
// Batch, script-friendly CLI for the RS1 save editor.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadCatalog, decodeName, ELEMENT_NAMES, CURRENT_VEHICLE_NAMES,
  AREA_CONDITION_BYTES, areaBitNamesFor, regionNamesFor, areaWarningsFor,
  fieldMapFor, fieldMapName, fieldMapSummary
} from './catalog.mjs';
import {
  HttpError, copySlotFile, openSaveFile, readSaveFile, resolveInputPath, saveSlotFile, sha256
} from './save-io.mjs';
import {
  parseSaveFile, replaceSlot, copySlotBytes, checksumInfo, SLOT_COUNT, SLOT_SIZE
} from './save-format.mjs';
import { areaNameEntry, areaNameSummary } from './area-names.mjs';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(MODULE_DIR, '../..');
const NAME_TABLE_PATH = path.join(REPO_ROOT, 'db-jp', 'item-technique-names.json');
const GLYPH_TABLE_PATH = path.join(REPO_ROOT, 'db-jp', 'charset', 'rs1-kana-kanji.json');

class CliError extends Error {}

const HELP = `RS1 Save Editor CLI

Usage:
  node tools/save-editor/cli.mjs inspect <save.srm> [--slot <1-3>] [--json]
  node tools/save-editor/cli.mjs patch <save.srm> --slot <1-3>
        (--set <path>=<value> ... | --model <json-file|-> ...) [options]
  node tools/save-editor/cli.mjs copy <save.srm> --from <1-3> --to <1-3> [options]

Commands:
  inspect   Validate slots and print a human summary or machine-readable JSON.
            --slot <n>   Show only slot n.
            --json       Print JSON (path, size, hash, slots; with --slot: slotNumber, slot).
                         Active slots carry a labels object with decoded area-name,
                         field-map, previous and vehicle field-map labels.
  patch     Patch one active slot in place, recalculate its checksum, and keep a
            <save.srm>.bak backup (then .bak.1, .bak.2, ...).
            --set <path>=<value>  Set a numeric leaf field (repeatable). Examples:
                                    --set world.gold=9999
                                    --set world.regionUnlocked=0xFB1F
                                    --set world.areaConditions[0]=0xFF
                                    --set world.mapWord=0x0612
                                    --set world.areaNameId=0x29
                                    --set party[0].hp=500
                                    --set party[0].magic[0].mask=0x07
                                    --set party[0].weapons[2].id=4
                                    --set inventory[0].id=64
            --model <file|->      Replace the slot model from JSON ('-' reads stdin).
                                  Inspect --slot N --json output is accepted directly.
            --expect-sha256 <h>   Require the current file to have this SHA-256.
            --dry-run             Validate and report changes without writing or backing up.
            --json                Print a machine-readable result.
  copy      Copy the complete source slot into the target slot, preserving unmodeled
            bytes and recalculating the destination checksum. A backup is written first.
            --from <n>            Source slot (must be active).
            --to <n>              Target slot; active targets require --overwrite.
            --overwrite           Allow replacing an active target slot.
            --expect-sha256 <h>   Require the current file to have this SHA-256.
            --dry-run             Validate and report the copy without writing or backing up.
            --json                Print a machine-readable result.

Global options:
  --help, -h   Show this help

Paths resolve relative to the current working directory. Only .srm files are supported;
bytes not represented in the editor model are preserved on write.
`;

function parseArguments(argv) {
  if (argv.length === 0) return { command: 'help' };
  if (argv[0] === '--help' || argv[0] === '-h') return { command: 'help' };
  const command = argv[0];
  if (command !== 'inspect' && command !== 'patch' && command !== 'copy') {
    throw new CliError(`Unknown command: ${command}. Use inspect, patch, or copy.`);
  }
  const options = {
    command,
    positionals: [],
    json: false,
    dryRun: false,
    slot: null,
    sets: [],
    model: null,
    expectSha256: null,
    fromSlot: null,
    toSlot: null,
    overwrite: false
  };

  const readValue = (index, flag) => {
    const arg = argv[index];
    if (arg.startsWith(`${flag}=`)) return { value: arg.slice(flag.length + 1), next: index + 1 };
    if (index + 1 >= argv.length) throw new CliError(`Option ${flag} requires a value.`);
    return { value: argv[index + 1], next: index + 2 };
  };

  for (let index = 1; index < argv.length;) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') return { command: 'help' };
    if (arg === '--json') {
      options.json = true;
      index += 1;
      continue;
    }
    if (arg === '--dry-run') {
      options.dryRun = true;
      index += 1;
      continue;
    }
    if (arg === '--overwrite') {
      options.overwrite = true;
      index += 1;
      continue;
    }
    if (arg === '--from' || arg.startsWith('--from=')) {
      const read = readValue(index, '--from');
      const slot = Number(read.value);
      if (!Number.isInteger(slot) || slot < 1 || slot > SLOT_COUNT) {
        throw new CliError(`--from must be an integer from 1 to ${SLOT_COUNT}.`);
      }
      options.fromSlot = slot;
      index = read.next;
      continue;
    }
    if (arg === '--to' || arg.startsWith('--to=')) {
      const read = readValue(index, '--to');
      const slot = Number(read.value);
      if (!Number.isInteger(slot) || slot < 1 || slot > SLOT_COUNT) {
        throw new CliError(`--to must be an integer from 1 to ${SLOT_COUNT}.`);
      }
      options.toSlot = slot;
      index = read.next;
      continue;
    }
    if (arg === '--slot' || arg.startsWith('--slot=')) {
      const read = readValue(index, '--slot');
      const slot = Number(read.value);
      if (!Number.isInteger(slot) || slot < 1 || slot > SLOT_COUNT) {
        throw new CliError(`--slot must be an integer from 1 to ${SLOT_COUNT}.`);
      }
      options.slot = slot;
      index = read.next;
      continue;
    }
    if (arg === '--set' || arg.startsWith('--set=')) {
      const read = readValue(index, '--set');
      options.sets.push(read.value);
      index = read.next;
      continue;
    }
    if (arg === '--model' || arg.startsWith('--model=')) {
      const read = readValue(index, '--model');
      options.model = read.value;
      index = read.next;
      continue;
    }
    if (arg === '--expect-sha256' || arg.startsWith('--expect-sha256=')) {
      const read = readValue(index, '--expect-sha256');
      options.expectSha256 = read.value;
      index = read.next;
      continue;
    }
    if (arg.startsWith('-')) throw new CliError(`Unknown option: ${arg}`);
    options.positionals.push(arg);
    index += 1;
  }

  if (options.positionals.length !== 1) {
    throw new CliError(`Expected exactly one .srm file path for ${command}; got ${options.positionals.length}.`);
  }
  if (options.expectSha256 !== null && command !== 'inspect' && !/^[0-9a-f]{64}$/i.test(options.expectSha256)) {
    throw new CliError('--expect-sha256 must be a 64-character hex SHA-256 digest.');
  }
  if (command === 'inspect') {
    if (
      options.sets.length > 0 || options.model !== null || options.dryRun ||
      options.expectSha256 !== null || options.fromSlot !== null || options.toSlot !== null || options.overwrite
    ) {
      throw new CliError('--set, --model, --dry-run, --expect-sha256, --from, --to, and --overwrite are only valid with patch or copy.');
    }
  } else if (command === 'patch') {
    if (options.slot === null) throw new CliError('patch requires --slot <1-3>.');
    if (options.sets.length === 0 && options.model === null) {
      throw new CliError('patch requires at least one --set <path>=<value> or --model <file|->.');
    }
    if (options.fromSlot !== null || options.toSlot !== null || options.overwrite) {
      throw new CliError('--from, --to, and --overwrite are only valid with copy.');
    }
  } else {
    if (options.fromSlot === null || options.toSlot === null) {
      throw new CliError('copy requires --from <1-3> and --to <1-3>.');
    }
    if (options.fromSlot === options.toSlot) {
      throw new CliError('copy --from and --to must be different slots.');
    }
    if (options.slot !== null || options.sets.length > 0 || options.model !== null) {
      throw new CliError('--slot, --set, and --model are only valid with patch or inspect.');
    }
  }
  return options;
}

let catalogPromise = null;
async function loadCatalogSafe() {
  if (!catalogPromise) {
    catalogPromise = loadCatalog({ nameTablePath: NAME_TABLE_PATH, glyphTablePath: GLYPH_TABLE_PATH }).catch(() => null);
  }
  return catalogPromise;
}

function hex2(value) {
  return value.toString(16).toUpperCase().padStart(2, '0');
}

function hex4(value) {
  return value.toString(16).toUpperCase().padStart(4, '0');
}

function itemName(id, catalog) {
  if (id === 255) return 'Empty';
  const entry = catalog && catalog.names ? catalog.names[id] : null;
  if (entry) return entry.en || entry.jp || `Item ${id}`;
  return `Item ${id}`;
}

function characterName(codes, catalog) {
  if (!catalog || !catalog.glyphs) return '(name unavailable)';
  return decodeName(codes, catalog.glyphs) || '(blank)';
}

function characterTableName(id, catalog) {
  const entry = catalog && Array.isArray(catalog.characters) ? catalog.characters[id] : null;
  if (entry && entry.name) return `${entry.name} (ID 0x${hex2(id)})`;
  return `ID 0x${hex2(id)}`;
}

function formatSlot(slot, catalog) {
  if (!slot.active || !slot.model) {
    return `Slot ${slot.index}: empty (missing CD CD marker at +0x9FE)`;
  }
  const checksum = slot.checksum;
  const world = slot.model.world;
  const lines = [];
  lines.push(
    `Slot ${slot.index}: active | checksum ${checksum.ok ? 'OK' : 'MISMATCH'} ` +
    `(stored 0x${hex4(checksum.stored)}, computed 0x${hex4(checksum.computed)})`
  );
  lines.push(
    `  Gold ${world.gold} | Jewels ${world.jewels} | Field map ${fieldMapSummary(world.mapWord)} | ` +
    `Coords ${world.coordX},${world.coordY} | Event ${world.eventRank} | Active ${world.partyCount}/6`
  );
  lines.push(`  Save-screen area label (slot+0x9A3, display only): ${areaNameSummary(world.areaNameId)}`);
  const vehicleName = CURRENT_VEHICLE_NAMES[world.currentVehicle] ?? `unknown (${world.currentVehicle})`;
  lines.push(
    `  Vehicle: ${vehicleName} (0x${hex2(world.currentVehicle)}) | Companion 0x${hex2(world.vehicleCompanion)} | ` +
    `Message speed ${world.messageSpeed}`
  );
  lines.push(
    `  Previous field map: ${fieldMapSummary(world.previousMapWord)} at ` +
    `(${world.previousCoordX},${world.previousCoordY})`
  );
  const vehicleRecords = world.vehicleRecords
    .map((record, index) => {
      const name = fieldMapName(record.mapWord);
      return `[${index}] 0x${hex4(record.mapWord)}${name ? ` [${name}]` : ''}@(${record.coordX},${record.coordY})`;
    })
    .join('; ');
  lines.push(`  Vehicle records: ${vehicleRecords}`);
  const regionNames = regionNamesFor(world.regionUnlocked);
  lines.push(
    `  Region unlocks: 0x${hex4(world.regionUnlocked)} ` +
    (regionNames.length ? `[${regionNames.join(', ')}]` : '(none)')
  );
  for (const definition of AREA_CONDITION_BYTES) {
    const value = world.areaConditions[definition.index];
    const names = areaBitNamesFor(definition.index, value);
    lines.push(
      `  Area 0x${hex4(definition.wram)} (slot+0x${hex4(definition.offset)}) ${definition.name}: ` +
      `0x${hex2(value)} ` + (names.length ? `[${names.join(', ')}]` : '(none)')
    );
  }
  for (const entry of areaWarningsFor(world.areaConditions)) {
    lines.push(`  WARNING: ${entry.name} is enabled: ${entry.warning}`);
  }
  slot.model.party.forEach((member, index) => {
    const magic = member.magic.map((column, columnIndex) => {
      const element = ELEMENT_NAMES[columnIndex * 2 + column.stored];
      return `${element} ${column.current}/${column.max} mask 0x${hex2(column.mask)}`;
    });
    lines.push(
      `  Character ${index + 1}: ${characterName(member.name, catalog)} | ` +
      `${characterTableName(member.characterId, catalog)} | ` +
      `HP ${member.hp}/${member.maxHp} | WP ${member.wp}/${member.maxWp}`
    );
    lines.push(`    Magic: ${magic.join('; ')}`);
  });
  const items = [];
  slot.model.inventory.forEach((item, index) => {
    if (item.id !== 255) items.push(`[${index + 1}] ${itemName(item.id, catalog)} x${item.qty}`);
  });
  lines.push(`  Inventory (${items.length} non-empty): ${items.length ? items.join('; ') : '(empty)'}`);
  return lines.join('\n');
}

function fieldMapLabel(word) {
  if (word === 0) {
    return {
      word,
      status: 'unset',
      verified: false,
      name: null,
      qualifier: null,
      note: null,
      summary: fieldMapSummary(word)
    };
  }
  const entry = fieldMapFor(word);
  if (entry) {
    return {
      word,
      status: 'verified',
      verified: true,
      name: entry.name,
      qualifier: entry.qualifier ?? null,
      note: entry.note ?? null,
      summary: fieldMapSummary(word)
    };
  }
  return {
    word,
    status: 'unverified',
    verified: false,
    name: null,
    qualifier: null,
    note: null,
    summary: fieldMapSummary(word)
  };
}

function areaNameLabel(id) {
  const entry = areaNameEntry(id);
  const summary = areaNameSummary(id);
  if (entry) {
    return {
      id,
      status: 'area',
      verified: true,
      label: entry.label,
      en: entry.en,
      jp: entry.jp,
      summary
    };
  }
  const status = id >= 0x45 && id <= 0x4C ? 'blank' : 'non-area';
  return {
    id,
    status,
    verified: false,
    label: null,
    en: null,
    jp: null,
    summary
  };
}

function slotLabels(slot) {
  if (!slot.active || !slot.model) return null;
  const world = slot.model.world;
  return {
    areaName: areaNameLabel(world.areaNameId),
    fieldMap: fieldMapLabel(world.mapWord),
    previousFieldMap: fieldMapLabel(world.previousMapWord),
    vehicleFieldMaps: world.vehicleRecords.map((record) => fieldMapLabel(record.mapWord))
  };
}

function withSlotLabels(slot) {
  return { ...slot, labels: slotLabels(slot) };
}

async function runInspect(options) {
  if (options.slot !== null) {
    const payload = await openSaveFile(options.positionals[0], process.cwd());
    const slot = payload.slots[options.slot - 1];
    if (options.json) {
      const result = {
        ok: true,
        path: payload.path,
        size: payload.size,
        hash: payload.hash,
        slotNumber: options.slot,
        slot: withSlotLabels(slot)
      };
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return;
    }
    const catalog = await loadCatalogSafe();
    console.log(`Save: ${payload.path}`);
    console.log(`Size: ${payload.size} bytes | sha256 ${payload.hash}`);
    console.log(formatSlot(slot, catalog));
    return;
  }

  const payload = await openSaveFile(options.positionals[0], process.cwd());
  if (options.json) {
    const result = { ...payload, slots: payload.slots.map(withSlotLabels) };
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    return;
  }
  const catalog = await loadCatalogSafe();
  console.log(`Save: ${payload.path}`);
  console.log(`Size: ${payload.size} bytes | sha256 ${payload.hash}`);
  for (const slot of payload.slots) console.log(formatSlot(slot, catalog));
}

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function parseIntegerValue(raw, pathText) {
  const text = String(raw).trim();
  let value;
  if (/^-?0x[0-9a-f]+$/i.test(text)) {
    const negative = text.startsWith('-');
    const digits = negative ? text.slice(3) : text.slice(2);
    value = Number.parseInt(digits, 16);
    if (negative) value = -value;
  } else if (/^-?\d+$/.test(text)) {
    value = Number(text);
  } else {
    throw new CliError(`Value for ${pathText} must be a decimal or 0x-prefixed integer; got "${raw}".`);
  }
  if (!Number.isSafeInteger(value)) throw new CliError(`Value for ${pathText} is not a safe integer.`);
  return value;
}

function pathSegments(pathText) {
  const cleaned = String(pathText).trim();
  if (!cleaned || !/^[A-Za-z0-9_.[\]]+$/.test(cleaned)) {
    throw new CliError(`Invalid field path: ${pathText}`);
  }
  const normalized = cleaned.replace(/\[(\d+)\]/g, '.$1');
  if (normalized.includes('[') || normalized.includes(']')) {
    throw new CliError(`Invalid field path: ${pathText}`);
  }
  const segments = normalized.split('.');
  if (segments.some((segment) => segment === '')) throw new CliError(`Invalid field path: ${pathText}`);
  return segments;
}

function setFieldByPath(root, pathText, rawValue) {
  const segments = pathSegments(pathText);
  const value = parseIntegerValue(rawValue, pathText);
  let container = root;
  for (let index = 0; index < segments.length - 1; index += 1) {
    const segment = segments[index];
    if (Array.isArray(container)) {
      if (!/^\d+$/.test(segment)) throw new CliError(`Invalid array index "${segment}" in field path: ${pathText}`);
      const arrayIndex = Number(segment);
      if (arrayIndex >= container.length) throw new CliError(`Index ${arrayIndex} out of range in field path: ${pathText}`);
      container = container[arrayIndex];
    } else if (container && typeof container === 'object') {
      if (!Object.prototype.hasOwnProperty.call(container, segment)) {
        throw new CliError(`Unknown field path: ${pathText} (missing "${segment}")`);
      }
      container = container[segment];
    } else {
      throw new CliError(`Cannot traverse field path: ${pathText}`);
    }
  }
  const key = segments[segments.length - 1];
  if (Array.isArray(container)) {
    if (!/^\d+$/.test(key)) throw new CliError(`Invalid array index "${key}" in field path: ${pathText}`);
    const arrayIndex = Number(key);
    if (arrayIndex >= container.length) throw new CliError(`Index ${arrayIndex} out of range in field path: ${pathText}`);
    if (typeof container[arrayIndex] !== 'number') {
      throw new CliError(`Only numeric leaf fields can be set; ${pathText} is not numeric.`);
    }
    container[arrayIndex] = value;
    return;
  }
  if (!container || typeof container !== 'object') throw new CliError(`Cannot set field path: ${pathText}`);
  if (!Object.prototype.hasOwnProperty.call(container, key)) {
    throw new CliError(`Unknown field path: ${pathText}`);
  }
  if (typeof container[key] !== 'number') {
    throw new CliError(`Only numeric leaf fields can be set; ${pathText} is not numeric.`);
  }
  container[key] = value;
}

function diffModels(before, after, prefix, out) {
  if (Array.isArray(before) && Array.isArray(after)) {
    if (before.length !== after.length) {
      out.push({ path: prefix || '(root)', before: before.length, after: after.length });
      return;
    }
    for (let index = 0; index < before.length; index += 1) {
      diffModels(before[index], after[index], `${prefix}[${index}]`, out);
    }
    return;
  }
  if (
    before && after && typeof before === 'object' && typeof after === 'object' &&
    !Array.isArray(before) && !Array.isArray(after)
  ) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const key of keys) {
      diffModels(before[key], after[key], prefix ? `${prefix}.${key}` : key, out);
    }
    return;
  }
  if (before !== after) out.push({ path: prefix, before, after });
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

function unwrapModel(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new CliError('Model JSON must be an object.');
  }
  if (doc.slot && doc.slot.model && typeof doc.slot.model === 'object') return doc.slot.model;
  if (doc.model && typeof doc.model === 'object') return doc.model;
  if (Array.isArray(doc.slots)) {
    throw new CliError('Model JSON contains multiple slots; use inspect --slot <n> --json or pass a single slot model.');
  }
  return doc;
}

async function loadModelInput(source) {
  let raw;
  try {
    if (source === '-') {
      raw = await readStdin();
    } else {
      const resolved = path.isAbsolute(source) ? source : path.resolve(process.cwd(), source);
      raw = await readFile(resolved, 'utf8');
    }
  } catch (error) {
    throw new CliError(`Could not read model JSON: ${error.message}`);
  }
  let doc;
  try {
    doc = JSON.parse(raw);
  } catch {
    throw new CliError('Model input must be valid JSON.');
  }
  const model = unwrapModel(doc);
  if (!model.party || !model.inventory || !model.world) {
    throw new CliError('Model JSON must contain party, inventory, and world.');
  }
  return deepClone(model);
}

function formatPatchResult(result) {
  if (!result.changed) {
    return `No changes for slot ${result.slotNumber} in ${result.path}; file not written.`;
  }
  const lines = [];
  if (result.dryRun) {
    lines.push(`Dry run: slot ${result.slotNumber} in ${result.path} would change (no file written):`);
  } else {
    lines.push(`Patched slot ${result.slotNumber} in ${result.path}:`);
  }
  for (const change of result.changes) {
    lines.push(`  ${change.path}: ${change.before} -> ${change.after}`);
  }
  if (result.backupPath) lines.push(`Backup: ${result.backupPath}`);
  if (result.checksumBefore && result.checksumAfter) {
    lines.push(
      `Checksum: stored 0x${hex4(result.checksumBefore.stored)} -> 0x${hex4(result.checksumAfter.stored)} ` +
      `(${result.checksumAfter.ok ? 'verified' : 'MISMATCH'})`
    );
  }
  lines.push(`SHA-256: ${result.hashBefore} -> ${result.hashAfter}`);
  return lines.join('\n');
}

function emitResult(result, asJson) {
  if (asJson) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else console.log(formatPatchResult(result));
}

function formatCopyResult(result) {
  const lines = [];
  const verb = result.dryRun ? 'would copy' : 'copied';
  if (result.dryRun) {
    lines.push(`Dry run: slot ${result.sourceSlot} ${verb} to slot ${result.targetSlot} in ${result.path} (no file written):`);
  } else {
    lines.push(`Copied slot ${result.sourceSlot} to slot ${result.targetSlot} in ${result.path}:`);
  }
  if (result.overwritten) lines.push(`  Target slot ${result.targetSlot} was active and overwritten.`);
  if (result.sourceChecksum && !result.sourceChecksum.ok) {
    lines.push(`  Source checksum was invalid (stored 0x${hex4(result.sourceChecksum.stored)}, computed 0x${hex4(result.sourceChecksum.computed)}); repaired in target.`);
  }
  if (result.backupPath) lines.push(`Backup: ${result.backupPath}`);
  if (result.checksumBefore && result.checksumAfter) {
    lines.push(
      `Target checksum: stored 0x${hex4(result.checksumBefore.stored)} -> 0x${hex4(result.checksumAfter.stored)} ` +
      `(${result.checksumAfter.ok ? 'verified' : 'MISMATCH'})`
    );
  }
  lines.push(`SHA-256: ${result.hashBefore} -> ${result.hashAfter}`);
  return lines.join('\n');
}

function emitCopyResult(result, asJson) {
  if (asJson) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else console.log(formatCopyResult(result));
}

async function runCopy(options) {
  const resolved = resolveInputPath(options.positionals[0], process.cwd());
  const buffer = await readSaveFile(resolved);
  const hashBefore = sha256(buffer);
  if (options.expectSha256 !== null && hashBefore !== options.expectSha256.toLowerCase()) {
    throw new HttpError(409, 'The file hash does not match --expect-sha256; nothing was written.');
  }
  let parsed;
  try {
    parsed = parseSaveFile(buffer);
  } catch (error) {
    throw new CliError(error.message);
  }
  const source = parsed.slots[options.fromSlot - 1];
  if (!source.active) {
    throw new CliError(`Source slot ${options.fromSlot} is empty or invalid and cannot be copied.`);
  }
  const target = parsed.slots[options.toSlot - 1];
  if (target.active && !options.overwrite) {
    throw new CliError(`Target slot ${options.toSlot} is active; pass --overwrite to replace it.`);
  }
  const start = (options.toSlot - 1) * SLOT_SIZE;
  let nextBuffer;
  try {
    nextBuffer = Buffer.from(copySlotBytes(buffer, options.fromSlot, options.toSlot));
  } catch (error) {
    throw new CliError(error.message);
  }
  const checksumAfter = checksumInfo(nextBuffer.subarray(start, start + SLOT_SIZE));
  let result;
  if (options.dryRun) {
    result = {
      ok: true,
      changed: true,
      dryRun: true,
      path: resolved,
      sourceSlot: options.fromSlot,
      targetSlot: options.toSlot,
      overwritten: target.active,
      hashBefore,
      hashAfter: sha256(nextBuffer),
      sourceChecksum: source.checksum,
      checksumBefore: target.checksum,
      checksumAfter,
      backupPath: null
    };
  } else {
    const saved = await copySlotFile({
      path: resolved,
      baseDir: process.cwd(),
      hash: hashBefore,
      sourceSlot: options.fromSlot,
      targetSlot: options.toSlot,
      overwrite: options.overwrite
    });
    result = {
      ok: true,
      changed: true,
      dryRun: false,
      path: saved.path,
      sourceSlot: saved.sourceSlot,
      targetSlot: saved.targetSlot,
      overwritten: saved.overwritten,
      hashBefore: saved.hashBefore,
      hashAfter: saved.hash,
      sourceChecksum: saved.sourceChecksum,
      checksumBefore: saved.checksumBefore,
      checksumAfter: saved.checksumAfter,
      backupPath: saved.backupPath
    };
  }
  emitCopyResult(result, options.json);
}

async function runPatch(options) {
  const resolved = resolveInputPath(options.positionals[0], process.cwd());
  const buffer = await readSaveFile(resolved);
  const hashBefore = sha256(buffer);
  if (options.expectSha256 !== null && hashBefore !== options.expectSha256.toLowerCase()) {
    throw new HttpError(409, 'The file hash does not match --expect-sha256; nothing was written.');
  }

  let parsed;
  try {
    parsed = parseSaveFile(buffer);
  } catch (error) {
    throw new CliError(error.message);
  }
  const slot = parsed.slots[options.slot - 1];
  if (!slot.active || !slot.model) {
    throw new CliError(`Slot ${options.slot} is empty or invalid and cannot be edited.`);
  }

  const beforeModel = deepClone(slot.model);
  let model = deepClone(slot.model);
  if (options.model !== null) model = await loadModelInput(options.model);
  for (const assignment of options.sets) {
    const equals = assignment.indexOf('=');
    if (equals <= 0) throw new CliError(`--set expects <path>=<value>; got: ${assignment}`);
    const fieldPath = assignment.slice(0, equals).trim();
    const rawValue = assignment.slice(equals + 1).trim();
    setFieldByPath(model, fieldPath, rawValue);
  }

  const changes = [];
  diffModels(beforeModel, model, '', changes);
  const start = (options.slot - 1) * SLOT_SIZE;
  const checksumBefore = checksumInfo(buffer.subarray(start, start + SLOT_SIZE));
  let result;
  if (changes.length === 0) {
    result = {
      ok: true,
      changed: false,
      dryRun: Boolean(options.dryRun),
      path: resolved,
      slotNumber: options.slot,
      hashBefore,
      hashAfter: hashBefore,
      checksumBefore,
      checksumAfter: checksumBefore,
      backupPath: null,
      changes: []
    };
  } else if (options.dryRun) {
    let nextBuffer;
    try {
      nextBuffer = Buffer.from(replaceSlot(buffer, options.slot, model));
    } catch (error) {
      throw new CliError(error.message);
    }
    const checksumAfter = checksumInfo(nextBuffer.subarray(start, start + SLOT_SIZE));
    result = {
      ok: true,
      changed: true,
      dryRun: true,
      path: resolved,
      slotNumber: options.slot,
      hashBefore,
      hashAfter: sha256(nextBuffer),
      checksumBefore,
      checksumAfter,
      backupPath: null,
      changes
    };
  } else {
    const saved = await saveSlotFile({
      path: resolved,
      baseDir: process.cwd(),
      hash: hashBefore,
      slotNumber: options.slot,
      model
    });
    result = {
      ok: true,
      changed: true,
      dryRun: false,
      path: saved.path,
      slotNumber: options.slot,
      hashBefore,
      hashAfter: saved.hash,
      checksumBefore: saved.checksumBefore,
      checksumAfter: saved.checksumAfter,
      backupPath: saved.backupPath,
      changes
    };
  }
  emitResult(result, options.json);
}

async function main() {
  try {
    const options = parseArguments(process.argv.slice(2));
    if (options.command === 'help') {
      console.log(HELP.trim());
      return;
    }
    if (options.command === 'inspect') {
      await runInspect(options);
      return;
    }
    if (options.command === 'copy') {
      await runCopy(options);
      return;
    }
    await runPatch(options);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();

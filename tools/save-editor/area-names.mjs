import { AREA_NAME_OFFSET } from './save-format.mjs';
import { assetTextSync } from './resources.mjs';

// Save-screen area-name id persisted at slot+0x9A3 ($7E:11A3). The table
// itself lives in ROM: JP $1C:ED40 (8 bytes per entry) and EN $21:B400
// (16 bytes per entry, ddst-latin). Only IDs 0x00-0x44 and 0x4D-0x4F are
// place names; 0x45-0x4C are blank and 0x50+ hold shared class/gender and
// spell-description strings.
export { AREA_NAME_OFFSET };
export const AREA_NAME_COUNT = 256;

const AREA_NAMES_ASSET = 'tools/save-editor/area-names.csv';

function parseCsvLine(line) {
  const fields = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"') {
        if (line[index + 1] === '"') {
          current += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      fields.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  fields.push(current);
  return fields;
}

function loadAreaNames() {
  const lines = assetTextSync(AREA_NAMES_ASSET).split(/\r?\n/).filter((line) => line.length > 0);
  const header = parseCsvLine(lines[0]);
  const entries = [];
  for (const line of lines.slice(1)) {
    const fields = parseCsvLine(line);
    const record = Object.fromEntries(header.map((column, index) => [column, fields[index] ?? '']));
    const id = Number(record.id);
    if (!Number.isInteger(id) || id < 0 || id >= AREA_NAME_COUNT) {
      throw new Error(`Area-name table has invalid id ${record.id}`);
    }
    entries.push({
      id,
      label: record.label,
      en: record.en,
      jp: record.jp
    });
  }
  entries.sort((left, right) => left.id - right.id);
  for (let index = 1; index < entries.length; index += 1) {
    if (entries[index].id === entries[index - 1].id) {
      throw new Error(`Area-name table has duplicate id 0x${entries[index].id.toString(16).toUpperCase().padStart(2, '0')}`);
    }
  }
  return entries;
}

export const AREA_NAMES = loadAreaNames();
export const AREA_NAME_BY_ID = new Map(AREA_NAMES.map((entry) => [entry.id, entry]));

export function areaNameEntry(id) {
  return AREA_NAME_BY_ID.get(id) ?? null;
}

export function isAreaNameId(id) {
  return AREA_NAME_BY_ID.has(id);
}

export function areaNameEnglish(id) {
  return areaNameEntry(id)?.en ?? '';
}

export function areaNameJapanese(id) {
  return areaNameEntry(id)?.jp ?? '';
}

export function areaNameSummary(id) {
  if (id === null || id === undefined) return 'Unset (0x00)';
  const hex = `0x${(id & 0xFF).toString(16).toUpperCase().padStart(2, '0')}`;
  const entry = areaNameEntry(id);
  if (!entry) {
    if (id >= 0x45 && id <= 0x4C) return `Blank area-name id ${hex}`;
    return `Non-area name id ${hex}`;
  }
  return `${entry.en} / ${entry.jp} (${hex})`;
}

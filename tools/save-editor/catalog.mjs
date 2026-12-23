// Shared catalog metadata for the RS1 save editor (name table, spell bits, item categories).

import path from 'node:path';
import { AREA_NAMES } from './area-names.mjs';
import { assetText } from './resources.mjs';

const DEFAULT_NAME_TABLE_PATH = 'data/jp/item-technique-names.json';
const DEFAULT_GLYPH_TABLE_PATH = 'data/jp/charset/rs1-kana-kanji.json';

export const ELEMENT_NAMES = [
  'Fire', 'Water', 'Earth', 'Wind', 'Light',
  'Dark', 'Evil', 'Spirit', 'Sorcery', 'Mirage'
];

export const CURRENT_VEHICLE_NAMES = ['Walk', 'Horse', 'Wagon', 'Ship', 'Lady Luck'];

// Verified 16-bit field-map words ($1009/$100A, indexed by (word - $0500) * 4
// at $19:E800) plus sentinel words observed in the audited fixtures. Only names
// stated by RUNBOOK 5.26 are listed; all other valid words stay raw hex.
export const FIELD_MAP_WORD_MIN = 0x0500;
export const FIELD_MAP_WORD_MAX = 0x08FF;
export const FIELD_MAPS = [
  {
    word: 0x0612,
    name: 'Crystal City',
    qualifier: 'field state',
    note: 'Crystal City field states hold 0x0612 with $1681 = 0F (RUNBOOK 5.26).'
  },
  {
    word: 0x0762,
    name: 'Frontier',
    qualifier: 'EN map-screen state',
    note: 'EN Frontier map-screen state holds 0x0762 with $1681 = 08 (RUNBOOK 5.26).'
  },
  {
    word: 0x080C,
    name: 'Frontier',
    qualifier: 'JP map-screen state',
    note: 'JP Frontier map-screen state holds 0x080C with $1681 = 08 (RUNBOOK 5.26).'
  },
  {
    word: 0x07A3,
    name: 'Valhalland',
    qualifier: 'EN capture',
    note: 'EN Valhalland capture holds 0x07A3 with $1681 = 0C (RUNBOOK 5.26).'
  },
  {
    word: 0x081D,
    name: 'Valhalland',
    qualifier: 'JP capture',
    note: 'JP Valhalland capture holds 0x081D with $1681 = 0C (RUNBOOK 5.26).'
  },
  {
    word: 0x0800,
    name: 'Unused vehicle sentinel',
    qualifier: 'observed at 127,127',
    note: 'Hawke slot 3 stores 0x0800 at (127,127) as an unused vehicle-record sentinel.'
  },
  {
    word: 0x08FE,
    name: 'Vehicle init sentinel',
    qualifier: 'initializer value',
    note: 'The initializer at $01:82B6 writes 0x08FE and (0x38+i, 0x40) to all four vehicle records.'
  }
];

export function fieldMapFor(word) {
  return FIELD_MAPS.find((entry) => entry.word === word) ?? null;
}

export function fieldMapName(word) {
  const entry = fieldMapFor(word);
  if (!entry) return null;
  return entry.qualifier ? `${entry.name} (${entry.qualifier})` : entry.name;
}

export function fieldMapSummary(word) {
  const hex4 = (value) => value.toString(16).toUpperCase().padStart(4, '0');
  if (word === 0) return 'unset (0x0000)';
  const name = fieldMapName(word);
  return name
    ? `0x${hex4(word)} [${name}]`
    : `0x${hex4(word)} [unverified]`;
}

// The packed record stores one element per column; the active element's mask byte
// uses bit i for the i-th spell in ascending name-table order (verified against the
// EN save single-bit Magic pages, work/artifacts/spellbits-*-20261213.png).
export const SPELL_SLOT_BASE = 256;
export const SPELLS_PER_ELEMENT = 8;

// Coarse categories for the item pickers, derived from the documented name-table
// id ranges in RUNBOOK 5.x (weapon slots, consumables, armor, key items/locations).
export const ITEM_CATEGORIES = [
  { id: 'weapons', label: 'Weapons & Shields (0-41)' },
  { id: 'armor', label: 'Armor & Accessories (128-176)' },
  { id: 'items', label: 'Items & Consumables (64-89)' },
  { id: 'keyItems', label: 'Gems & Key Items (224-239)' },
  { id: 'techniques', label: 'Techniques & Enemy Skills (42-63, 90-127)' },
  { id: 'locations', label: 'Locations, Labels & Other (177-223, 240-254)' },
  { id: 'empty', label: 'Empty (255)' }
];

export function itemCategoryFor(id) {
  if (!Number.isInteger(id) || id < 0 || id > 255) return null;
  if (id <= 41) return 'weapons';
  if (id <= 63) return 'techniques';
  if (id <= 89) return 'items';
  if (id <= 127) return 'techniques';
  if (id <= 176) return 'armor';
  if (id <= 223) return 'locations';
  if (id <= 239) return 'keyItems';
  if (id <= 254) return 'locations';
  return 'empty';
}

// Region unlock bits at slot+0x89D (16-bit LE, $7E:109D-$109E). One bit per
// world-map number; names and notes follow RUNBOOK 5.23.
export const REGION_UNLOCK_BITS = [
  { bit: 0, mask: 0x0001, name: 'East Bafal' },
  { bit: 1, mask: 0x0002, name: 'West Bafal' },
  { bit: 2, mask: 0x0004, name: 'Coral Sea' },
  { bit: 3, mask: 0x0008, name: 'Walon Isle' },
  { bit: 4, mask: 0x0010, name: 'Ligau Isle (real)' },
  { bit: 5, mask: 0x0020, name: 'Ligau Isle (alias, map 5)', note: 'Shared-record alias; not set by the documented safe or all-maps PAR codes.' },
  { bit: 6, mask: 0x0040, name: 'Ligau Isle (alias, map 6)', note: 'Shared-record alias; not set by the documented safe or all-maps PAR codes.' },
  { bit: 7, mask: 0x0080, name: 'Ligau Isle (alias, map 7)', note: 'Shared-record alias; not set by the documented safe or all-maps PAR codes.' },
  { bit: 8, mask: 0x0100, name: 'Frontier' },
  { bit: 9, mask: 0x0200, name: 'Kjaraht' },
  { bit: 10, mask: 0x0400, name: 'Ligau Isle (fake)', note: 'Excluded by the safe-maps preset.' },
  { bit: 11, mask: 0x0800, name: 'Knights Dominion' },
  { bit: 12, mask: 0x1000, name: 'Valhalland' },
  { bit: 13, mask: 0x2000, name: 'Northpoint' },
  { bit: 14, mask: 0x4000, name: 'North Rosalia' },
  { bit: 15, mask: 0x8000, name: 'South Rosalia' }
];

export const REGION_UNLOCK_PRESETS = [
  {
    id: 'safe',
    name: 'Safe maps',
    description: '$109D=$1F, $109E=$FB: all real world maps, excluding fake Ligau (bit 10) and alias bits 5-7.',
    value: 0xFB1F
  },
  {
    id: 'all',
    name: 'All maps',
    description: '$109D=$1F, $109E=$FF: includes fake Ligau (bit 10); alias bits 5-7 remain clear.',
    value: 0xFF1F
  },
  { id: 'none', name: 'None', description: 'Clear all 16 region-unlock bits ($0000).', value: 0 }
];

// Ten area-condition bytes at slot+0x89F..0x8A8 ($7E:109F-$10A8). Each byte
// carries four bits for an even country id (high nibble) and four for the next
// odd id (low nibble); names, masks and broken flags follow RUNBOOK 5.23.
function areaBit(bit, name, extra = {}) {
  return { bit, mask: 1 << bit, name, ...extra };
}

function unusedAreaBit(bit) {
  return areaBit(bit, '(unused)', { empty: true });
}

function emptyAreaBit(bit) {
  return areaBit(bit, '(empty)', { empty: true });
}

export const AREA_CONDITION_BYTES = [
  {
    index: 0, offset: 0x89F, wram: 0x109F, name: 'Frontier Locations', ids: '4/5',
    bits: [
      areaBit(0, 'Village (North)'), areaBit(1, 'Weston'), areaBit(2, 'Vampire'), areaBit(3, 'New Road'),
      areaBit(4, 'Jewel Beast'), areaBit(5, 'Cave'), areaBit(6, 'Dungeon'), areaBit(7, 'Village (East)')
    ]
  },
  {
    index: 1, offset: 0x8A0, wram: 0x10A0, name: 'Kjaraht Locations', ids: '6/7',
    bits: [
      areaBit(0, 'Tarmitta'), areaBit(1, "Assassins' Guild"), areaBit(2, 'Lake Malar'), emptyAreaBit(3),
      areaBit(4, 'To Frontier'), areaBit(5, 'Estamir (South)'),
      areaBit(6, 'Doradol', {
        broken: true,
        warning: 'Broken location: dispatches to a script with no destination (black screen/softlock).'
      }),
      areaBit(7, 'Copper Pass')
    ]
  },
  {
    index: 2, offset: 0x8A1, wram: 0x10A1, name: 'Knights Dominion Locations', ids: '8/9',
    bits: [
      areaBit(0, 'Constance'), areaBit(1, 'Eugenstadt'), areaBit(2, 'Theodore'), areaBit(3, 'To Valhalland'),
      areaBit(4, 'Copper Pass'), areaBit(5, 'Mirsaburg'), areaBit(6, 'Monsters'), areaBit(7, 'Weiserheim')
    ]
  },
  {
    index: 3, offset: 0x8A2, wram: 0x10A2, name: 'North Rosalia Locations', ids: '10/11',
    bits: [
      areaBit(0, 'To Northpoint'), areaBit(1, 'Kaklim Desert (South)'),
      areaBit(2, 'Old Castle'), areaBit(3, 'Uro'),
      areaBit(4, 'Northpoint'), areaBit(5, 'Kaklim Desert (North)'), areaBit(6, 'To Rosalia'),
      unusedAreaBit(7)
    ]
  },
  {
    index: 4, offset: 0x8A3, wram: 0x10A3, name: 'South Rosalia Locations', ids: '12/13',
    bits: [
      areaBit(0, 'Steppes of Galessa (South)'), areaBit(1, 'Mt. Scurve'),
      areaBit(2, 'Crystal City'), areaBit(3, 'Crystal Lake'),
      areaBit(4, 'Steppes of Galessa (North)'),
      unusedAreaBit(5), unusedAreaBit(6), unusedAreaBit(7)
    ]
  },
  {
    index: 5, offset: 0x8A4, wram: 0x10A4, name: 'East Bafal / South Rosalia Locations', ids: '14/15',
    bits: [
      areaBit(0, 'Melvir'), areaBit(1, 'To Loban'), areaBit(2, 'Mazewood'), areaBit(3, 'Aurefont'),
      areaBit(4, 'Altours'), areaBit(5, 'Isthmus'), areaBit(6, 'Yeoville'), areaBit(7, 'Estamir (North)')
    ]
  },
  {
    index: 6, offset: 0x8A5, wram: 0x10A5, name: 'West Bafal Locations', ids: '16/17',
    bits: [
      areaBit(0, 'To Isthmus'), areaBit(1, 'To Melvir'), areaBit(2, 'Loban'),
      areaBit(3, 'Bayre Plateau (West)'), areaBit(4, 'Bayre Plateau (East)'),
      unusedAreaBit(5), unusedAreaBit(6), unusedAreaBit(7)
    ]
  },
  {
    index: 7, offset: 0x8A6, wram: 0x10A6, name: 'Coral Sea / West Bafal Locations', ids: '18/19',
    bits: [
      areaBit(0, 'Walon Isle'), areaBit(1, 'Pirate Coast'), areaBit(2, 'Coral Sea'), areaBit(3, 'Mask Isle'),
      areaBit(4, 'Bruelle'),
      areaBit(5, 'Iron Rock', {
        broken: true,
        warning: 'Hidden/unsafe location: entering alone can bug and triggers Barbara\'s ending.'
      }),
      unusedAreaBit(6), unusedAreaBit(7)
    ]
  },
  {
    index: 8, offset: 0x8A7, wram: 0x10A7, name: 'Walon Isle / Coral Sea Locations', ids: '20/21',
    bits: [
      areaBit(0, 'Godongo'), areaBit(1, 'Jungle'), areaBit(2, 'Oapu'), areaBit(3, 'To Coral Sea'),
      areaBit(4, 'Kant Isle', {
        broken: true,
        warning: 'Broken location: dispatches to a screen-off script, not a map load (softlock).'
      }),
      areaBit(5, 'To Melvir'), areaBit(6, 'To Ligau Isle'), unusedAreaBit(7)
    ]
  },
  {
    index: 9, offset: 0x8A8, wram: 0x10A8, name: 'Ligau Isle Locations', ids: '22/23',
    bits: [
      emptyAreaBit(0), emptyAreaBit(1), emptyAreaBit(2), emptyAreaBit(3),
      areaBit(4, 'To Coral Sea'), areaBit(5, 'Jelton'), areaBit(6, 'Mt. Tomae'), areaBit(7, 'Plains')
    ]
  }
];

export const AREA_CONDITION_PRESETS = [
  {
    id: 'safe',
    name: 'Safe areas',
    description: 'Corrected safe-area values: $109F=$FF, $10A0=$37, $10A1=$EF, $10A2=$7F, $10A3=$1F, $10A4=$FF, $10A5=$1F, $10A6=$1F, $10A7=$6F, $10A8=$F0. Excludes broken Doradol, Iron Rock and Kant Isle, the empty bits, and Copper Pass.',
    values: [0xFF, 0x37, 0xEF, 0x7F, 0x1F, 0xFF, 0x1F, 0x1F, 0x6F, 0xF0]
  },
  {
    id: 'all',
    name: 'All areas',
    description: 'Set all ten bytes to 0xFF, including the three broken location bits and the unused/empty bits.',
    values: [0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF]
  },
  {
    id: 'none',
    name: 'None',
    description: 'Clear all ten area-condition bytes ($00).',
    values: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  }
];

export function regionNamesFor(value) {
  return REGION_UNLOCK_BITS
    .filter((entry) => (value & entry.mask) !== 0)
    .map((entry) => entry.name);
}

export function areaBitNamesFor(byteIndex, value) {
  const definition = AREA_CONDITION_BYTES[byteIndex];
  if (!definition) return [];
  return definition.bits
    .filter((entry) => (value & entry.mask) !== 0)
    .map((entry) => entry.name);
}

export function areaWarningsFor(values) {
  const warnings = [];
  AREA_CONDITION_BYTES.forEach((definition) => {
    const value = values[definition.index] ?? 0;
    for (const entry of definition.bits) {
      if (entry.broken && (value & entry.mask) !== 0) {
        warnings.push({ byteIndex: definition.index, bit: entry.bit, name: entry.name, warning: entry.warning });
      }
    }
  });
  return warnings;
}

export function decodeName(codes, glyphs) {
  if (!glyphs || !Array.isArray(codes)) return '';
  const parts = [];
  let index = 0;
  const hex2 = (value) => value.toString(16).toUpperCase().padStart(2, '0');
  while (index < codes.length) {
    const code = codes[index];
    if (code === 0x00 || code === 0xFF) break;
    if (code === 0x3F) {
      if (index + 1 < codes.length) {
        const kanjiIndex = codes[index + 1];
        parts.push((glyphs.kanji && glyphs.kanji[kanjiIndex]) || `[3F ${hex2(kanjiIndex)}]`);
        index += 2;
      } else {
        parts.push('[3F]');
        index += 1;
      }
    } else {
      const glyph = (glyphs.kana && glyphs.kana[code]) || (glyphs.digits && glyphs.digits[code]);
      parts.push(glyph || `[${hex2(code)}]`);
      index += 1;
    }
  }
  return parts.join('');
}

async function loadCharacters(characterSeedPath) {
  if (!characterSeedPath) return [];
  try {
    const doc = JSON.parse(await assetText(characterSeedPath));
    const records = new Map();
    for (const record of doc.records ?? []) {
      const id = typeof record.id === 'number' ? record.id : Number(record.id);
      if (!Number.isInteger(id) || id < 0 || id > 59) continue;
      records.set(id, {
        id,
        hex: `0x${id.toString(16).toUpperCase().padStart(2, '0')}`,
        name: record.nameEn ?? null,
        jp: record.nameJp ?? null,
        aliases: Array.isArray(record.aliases) ? record.aliases : [],
        role: record.role ?? null,
        evidenceStatus: record.evidenceStatus ?? null,
        empty: !record.nameEn
      });
    }
    const count = 60;
    return Array.from({ length: count }, (_, id) => records.get(id) ?? {
      id,
      hex: `0x${id.toString(16).toUpperCase().padStart(2, '0')}`,
      name: null,
      jp: null,
      aliases: [],
      role: 'blank',
      evidenceStatus: 'confirmed',
      empty: true
    });
  } catch {
    return [];
  }
}

async function loadGlyphs(glyphTablePath) {
  try {
    const glyphDoc = JSON.parse(await assetText(glyphTablePath));
    const toTable = (source) => {
      const table = Array(256).fill(null);
      for (const [key, value] of Object.entries(source ?? {})) {
        const code = Number(key);
        if (Number.isInteger(code) && code >= 0 && code <= 255 && typeof value === 'string') {
          table[code] = value;
        }
      }
      return table;
    };
    return {
      kana: toTable(glyphDoc.kana),
      digits: toTable(glyphDoc.digits),
      kanji: toTable(glyphDoc.kanji),
      prefix: glyphDoc.prefix ?? '0x3F, followed by one kanji index'
    };
  } catch {
    return null;
  }
}

export async function loadCatalog({
  nameTablePath = DEFAULT_NAME_TABLE_PATH,
  glyphTablePath = DEFAULT_GLYPH_TABLE_PATH,
  characterSeedPath
} = {}) {
  const raw = await assetText(nameTablePath);
  const doc = JSON.parse(raw);
  if (!Array.isArray(doc.slots)) throw new Error('Name table is missing its slots array.');

  const names = doc.slots.map((slot) => {
    const id = slot.slot;
    return {
      id,
      en: slot.en ?? null,
      jp: slot.text ?? null,
      category: itemCategoryFor(id)
    };
  });

  const elements = ELEMENT_NAMES.map((name, element) => ({
    id: element,
    name,
    column: Math.floor(element / 2),
    parity: element % 2,
    spells: Array.from({ length: SPELLS_PER_ELEMENT }, (_, bit) => {
      const id = SPELL_SLOT_BASE + element * SPELLS_PER_ELEMENT + bit;
      const entry = names[id] ?? null;
      return {
        id,
        bit,
        bitMask: 1 << bit,
        name: entry?.en ?? entry?.jp ?? `Unused slot ${id}`,
        jp: entry?.jp ?? null
      };
    })
  }));

  const glyphs = glyphTablePath ? await loadGlyphs(glyphTablePath) : null;
  const resolvedCharacterSeed = characterSeedPath ??
    path.join(path.dirname(nameTablePath), '..', 'common', 'characters', 'seed.json');
  const characters = await loadCharacters(resolvedCharacterSeed);
  return {
    itemCount: 255,
    spellStart: SPELL_SLOT_BASE,
    spellCount: ELEMENT_NAMES.length * SPELLS_PER_ELEMENT,
    names,
    elements,
    itemCategories: ITEM_CATEGORIES,
    characters,
    vehicleNames: CURRENT_VEHICLE_NAMES,
    fieldMaps: FIELD_MAPS,
    fieldMapWordMin: FIELD_MAP_WORD_MIN,
    fieldMapWordMax: FIELD_MAP_WORD_MAX,
    areaNames: AREA_NAMES,
    regionBits: REGION_UNLOCK_BITS,
    regionPresets: REGION_UNLOCK_PRESETS,
    areaConditionBytes: AREA_CONDITION_BYTES,
    areaConditionPresets: AREA_CONDITION_PRESETS,
    glyphs
  };
}

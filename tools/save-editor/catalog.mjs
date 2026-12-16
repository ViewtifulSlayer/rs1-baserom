// Shared catalog metadata for the RS1 save editor (name table, spell bits, item categories).

import { readFile } from 'node:fs/promises';

export const ELEMENT_NAMES = [
  'Fire', 'Water', 'Earth', 'Wind', 'Light',
  'Dark', 'Evil', 'Spirit', 'Sorcery', 'Mirage'
];

// The packed record stores one element per column; the active element's mask byte
// uses bit i for the i-th spell in ascending name-table order (verified against the
// EN save single-bit Magic pages, artifacts/spellbits-*-20261213.png).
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

async function loadGlyphs(glyphTablePath) {
  try {
    const glyphDoc = JSON.parse(await readFile(glyphTablePath, 'utf8'));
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

export async function loadCatalog({ nameTablePath, glyphTablePath }) {
  const raw = await readFile(nameTablePath, 'utf8');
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
  return {
    itemCount: 255,
    spellStart: SPELL_SLOT_BASE,
    spellCount: ELEMENT_NAMES.length * SPELLS_PER_ELEMENT,
    names,
    elements,
    itemCategories: ITEM_CATEGORIES,
    glyphs
  };
}

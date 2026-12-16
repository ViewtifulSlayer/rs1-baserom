import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Window } from 'happy-dom';
import { loadCatalog } from '../catalog.mjs';
import { openSaveFile } from '../save-io.mjs';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TEST_DIR, '..', '..', '..');
const EDITOR_DIR = path.resolve(TEST_DIR, '..');
const HAWK_SRM = path.join(REPO_ROOT, 'artifacts', 'en-saves', 'hawk-complete.srm');
const NAME_TABLE = path.join(REPO_ROOT, 'db-jp', 'item-technique-names.json');
const GLYPH_TABLE = path.join(REPO_ROOT, 'db-jp', 'charset', 'rs1-kana-kanji.json');

let importCounter = 0;

async function waitFor(predicate, message, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`Timed out waiting for ${message}`);
}

async function mountApp() {
  const catalog = await loadCatalog({ nameTablePath: NAME_TABLE, glyphTablePath: GLYPH_TABLE });
  const openData = await openSaveFile(HAWK_SRM, REPO_ROOT);
  const config = { ok: true, ...catalog, quickSaves: [] };
  const html = readFileSync(path.join(EDITOR_DIR, 'public', 'index.html'), 'utf8');
  const window = new Window({ url: 'http://127.0.0.1/' });
  window.document.write(html);
  const document = window.document;

  globalThis.window = window;
  globalThis.document = document;
  globalThis.fetch = async (url, options = {}) => {
    if (url === '/api/config') {
      return { ok: true, status: 200, json: async () => config };
    }
    if (url === '/api/open') {
      const body = JSON.parse(options.body || '{}');
      if (body.path !== HAWK_SRM) {
        return { ok: false, status: 400, json: async () => ({ ok: false, error: 'Unexpected test path.' }) };
      }
      return { ok: true, status: 200, json: async () => openData };
    }
    return { ok: false, status: 500, json: async () => ({ ok: false, error: `Unexpected URL ${url}` }) };
  };

  importCounter += 1;
  await import(`${pathToFileURL(path.join(EDITOR_DIR, 'public', 'app.js')).href}?ui-test=${importCounter}`);
  await waitFor(() => document.getElementById('open-btn').disabled === false, 'app config to load');

  document.getElementById('path-input').value = HAWK_SRM;
  document.getElementById('open-btn').click();
  await waitFor(() => document.getElementById('editor-section').hidden === false, 'save to open');

  return {
    window,
    document,
    catalog,
    cleanup() {
      const bannerClose = document.getElementById('banner-close');
      if (bannerClose) bannerClose.click();
      window.close();
    }
  };
}

function setInput(window, input, value) {
  input.value = String(value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
}

function selectOption(window, select, value) {
  select.value = String(value);
  select.dispatchEvent(new window.Event('change', { bubbles: true }));
}

test('item pickers search, filter by category, pin the current item, and drive dirty/revert state', async () => {
  const { window, document, catalog, cleanup } = await mountApp();
  try {
    const partyPickers = document.querySelectorAll('#editor-body .item-picker');
    assert.equal(partyPickers.length, 15, 'Party tab has 7 armor and 8 weapon pickers');

    const getPicker = () => {
      const picker = document.querySelectorAll('#editor-body .item-picker')[0];
      return {
        search: picker.querySelector('input[type="search"]'),
        category: picker.querySelector('select.item-picker-category'),
        select: picker.querySelector('select.item-picker-select'),
        count: picker.querySelector('.item-picker-count')
      };
    };
    let { search, category, select, count } = getPicker();
    const initialValue = select.value;
    const initialId = Number(initialValue);

    const byId = new Map(catalog.names.filter((entry) => entry.id <= 255).map((entry) => [entry.id, entry]));
    const searchable = (entry) => `${entry.id} ${entry.en || ''} ${entry.jp || ''}`.toLowerCase();

    setInput(window, search, 'balm');
    const balmIds = [...byId.values()].filter((entry) => searchable(entry).includes('balm')).map((entry) => entry.id);
    assert.ok(balmIds.length >= 1, 'Balm exists in the name table');
    const balmOptions = [...select.options].map((option) => Number(option.value));
    assert.equal(select.value, initialValue, 'current item stays selected when it is pinned');
    assert.ok(balmOptions.includes(64), 'Balm (64) is listed');
    const expectedBalmOptions = balmIds.includes(initialId) ? balmIds.length : balmIds.length + 1;
    assert.equal(balmOptions.length, expectedBalmOptions);
    assert.match(count.textContent, new RegExp(`^${balmIds.length} match`));

    selectOption(window, select, 64);
    assert.equal(select.value, '64');
    assert.match(document.getElementById('dirty-indicator').textContent, /Slot 1: unsaved changes/);

    document.getElementById('revert-btn').click();
    await waitFor(() => getPicker().select.value === initialValue, 'picker revert');
    assert.equal(document.getElementById('dirty-indicator').textContent, 'No changes');

    ({ search, category, select, count } = getPicker());
    setInput(window, search, '');
    selectOption(window, category, 'armor');
    const armorIds = [...byId.values()].filter((entry) => entry.category === 'armor').map((entry) => entry.id);
    assert.equal(armorIds.length, 49);
    assert.match(count.textContent, /^49 matches/);
    const armorOptions = [...select.options].map((option) => Number(option.value));
    assert.deepEqual(armorOptions.slice(0, armorIds.length).sort((a, b) => a - b), armorIds.sort((a, b) => a - b));

    document.querySelector('button.tab[data-tab="inventory"]').click();
    await waitFor(() => document.querySelectorAll('.inventory-table .item-picker').length === 62, 'inventory pickers');
    const inventoryPickers = document.querySelectorAll('.inventory-table .item-picker');
    assert.equal(inventoryPickers.length, 62);
    const inventorySelect = inventoryPickers[0].querySelector('select.item-picker-select');
    const inventorySearch = inventoryPickers[0].querySelector('input[type="search"]');
    setInput(window, inventorySearch, 'sword');
    const swordIds = [...byId.values()].filter((entry) => searchable(entry).includes('sword')).map((entry) => entry.id);
    assert.ok(swordIds.length > 0, 'sword items exist');
    assert.ok([...inventorySelect.options].some((option) => swordIds.includes(Number(option.value))));
    assert.match(inventoryPickers[0].querySelector('.item-picker-count').textContent, new RegExp(`^${swordIds.length} match`));
  } finally {
    cleanup();
  }
});

test('magic spell checkboxes match the verified mask order and stay synchronized with the numeric mask', async () => {
  const { window, document, catalog, cleanup } = await mountApp();
  try {
    document.querySelector('button.tab[data-tab="magic"]').click();
    await waitFor(() => document.querySelectorAll('.magic-table tbody tr').length === 5, 'magic rows');

    const getFirstRow = () => document.querySelectorAll('.magic-table tbody tr')[0];
    let row = getFirstRow();
    let checkboxes = [...row.querySelectorAll('input[type="checkbox"]')];
    let maskInput = row.querySelector('input[aria-label="Column 1 spell mask"]');
    assert.equal(checkboxes.length, 8);
    assert.equal(maskInput.value, '7');
    assert.deepEqual(checkboxes.map((box) => box.checked), [true, true, true, false, false, false, false, false]);
    assert.match(row.textContent, /Water spells/);
    const waterSpells = catalog.elements[1].spells;
    assert.equal(waterSpells[0].name, 'Healing Water');
    assert.equal(waterSpells[7].name, 'Maelstrom');
    for (let bit = 0; bit < 8; bit += 1) {
      assert.match(checkboxes[bit].closest('label').textContent, new RegExp(waterSpells[bit].name));
    }

    checkboxes[3].click();
    assert.equal(maskInput.value, '15');
    assert.equal(checkboxes[3].checked, true);
    assert.match(document.getElementById('dirty-indicator').textContent, /Slot 1: unsaved changes/);

    const noneButton = [...row.querySelectorAll('button.mini-btn')].find((button) => button.textContent === 'None');
    noneButton.click();
    assert.equal(maskInput.value, '0');
    assert.ok([...row.querySelectorAll('input[type="checkbox"]')].every((box) => !box.checked));

    const allButton = [...row.querySelectorAll('button.mini-btn')].find((button) => button.textContent === 'All');
    allButton.click();
    assert.equal(maskInput.value, '255');
    assert.ok([...row.querySelectorAll('input[type="checkbox"]')].every((box) => box.checked));

    setInput(window, maskInput, 7);
    assert.deepEqual(
      [...row.querySelectorAll('input[type="checkbox"]')].map((box) => box.checked),
      [true, true, true, false, false, false, false, false]
    );

    document.getElementById('revert-btn').click();
    await waitFor(() => {
      const current = getFirstRow();
      const input = current.querySelector('input[aria-label="Column 1 spell mask"]');
      return input && input.value === '7';
    }, 'magic revert');
    row = getFirstRow();
    checkboxes = [...row.querySelectorAll('input[type="checkbox"]')];
    assert.deepEqual(checkboxes.map((box) => box.checked), [true, true, true, false, false, false, false, false]);
    assert.equal(document.getElementById('dirty-indicator').textContent, 'No changes');
  } finally {
    cleanup();
  }
});

test('world tab shows named region and area unlock bits, presets, synchronized raw values, and broken-bit warnings', async () => {
  const { window, document, cleanup } = await mountApp();
  try {
    document.querySelector('button.tab[data-tab="world"]').click();
    await waitFor(() => document.querySelectorAll('.area-byte-card').length === 10, 'world unlock controls');

    const regionInput = () => document.querySelector('input[aria-label="Region unlock word"]');
    const regionBox = (bit) => document.querySelector(`input[aria-label^="Region bit ${bit} "]`);
    const regionSummary = () => document.querySelector('.region-bits + .bit-summary') || document.querySelector('.bit-summary');
    const regionPreset = (name) => document.querySelector(`button[aria-label="Apply ${name} preset to region unlocks"]`);
    const areaCard = (index) => document.querySelectorAll('.area-byte-card')[index];
    const areaInput = (wram) => document.querySelector(`input[aria-label="Area condition byte 0x${wram}"]`);
    const areaBox = (wram, bit) => [...document.querySelectorAll('.area-check input')]
      .find((box) => box.getAttribute('aria-label').startsWith(`0x${wram} bit ${bit} (`));
    const areaPreset = (name) => document.querySelector(`button[aria-label="Apply ${name} preset to area conditions"]`);

    assert.equal(document.querySelectorAll('.region-bits input[type="checkbox"]').length, 16);
    assert.equal(document.querySelectorAll('.area-bits input[type="checkbox"]').length, 80);
    assert.equal(regionInput().value, String(0xFB1F));
    assert.equal(regionBox(0).checked, true);
    assert.equal(regionBox(10).checked, false);
    assert.equal(regionBox(15).checked, true);
    assert.match(regionSummary().textContent, /East Bafal/);
    assert.match(regionSummary().textContent, /South Rosalia/);
    assert.doesNotMatch(regionSummary().textContent, /fake/);

    regionPreset('None').click();
    assert.equal(regionInput().value, '0');
    assert.equal(regionBox(0).checked, false);
    assert.equal(regionSummary().textContent, 'Unlocked: none');
    assert.match(document.getElementById('dirty-indicator').textContent, /Slot 1: unsaved changes/);

    regionPreset('All maps').click();
    assert.equal(regionInput().value, String(0xFF1F));
    assert.equal(regionBox(10).checked, true);
    assert.equal(regionBox(5).checked, false);
    assert.match(regionSummary().textContent, /Ligau Isle \(fake\)/);

    regionPreset('Safe maps').click();
    assert.equal(regionInput().value, String(0xFB1F));
    assert.equal(regionBox(10).checked, false);

    regionBox(4).click();
    assert.equal(regionInput().value, String(0xFB0F));
    assert.equal(regionBox(4).checked, false);
    assert.equal(document.getElementById('revert-btn').disabled, false);

    document.getElementById('revert-btn').click();
    await waitFor(() => regionInput().value === String(0xFB1F), 'region revert');
    assert.equal(regionBox(4).checked, true);
    assert.equal(document.getElementById('dirty-indicator').textContent, 'No changes');

    assert.equal(areaInput('109F').value, '159');
    assert.equal(areaInput('10A0').value, '55');
    assert.equal(areaBox('10A0', 6).checked, false);
    assert.match(areaCard(1).textContent, /Doradol/);
    assert.ok(areaCard(1).querySelector('.area-check.broken'));
    assert.equal(areaCard(1).querySelector('.area-warnings').hidden, true);

    setInput(window, areaInput('10A0'), 0x77);
    assert.equal(areaBox('10A0', 6).checked, true);
    assert.equal(areaBox('10A0', 0).checked, true);
    assert.equal(areaCard(1).querySelector('.area-warnings').hidden, false);
    assert.match(areaCard(1).querySelector('.area-warnings').textContent, /Doradol: Broken location/);
    assert.match(document.getElementById('dirty-indicator').textContent, /Slot 1: unsaved changes/);

    document.getElementById('revert-btn').click();
    await waitFor(() => areaInput('10A0').value === '55', 'area revert');
    assert.equal(areaBox('10A0', 6).checked, false);
    assert.equal(areaCard(1).querySelector('.area-warnings').hidden, true);

    areaPreset('All areas').click();
    for (const wram of ['109F', '10A0', '10A1', '10A2', '10A3', '10A4', '10A5', '10A6', '10A7', '10A8']) {
      assert.equal(areaInput(wram).value, '255');
    }
    assert.equal([...document.querySelectorAll('.area-warnings')].filter((node) => !node.hidden).length, 3);
    assert.match(areaCard(7).querySelector('.area-warnings').textContent, /Iron Rock/);
    assert.match(areaCard(8).querySelector('.area-warnings').textContent, /Kant Isle/);

    areaPreset('None').click();
    assert.equal(areaInput('109F').value, '0');
    assert.equal([...document.querySelectorAll('.area-warnings')].filter((node) => !node.hidden).length, 0);

    areaPreset('Safe areas').click();
    assert.deepEqual(
      ['109F', '10A0', '10A1', '10A2', '10A3', '10A4', '10A5', '10A6', '10A7', '10A8']
        .map((wram) => Number(areaInput(wram).value)),
      [0xFF, 0x37, 0xEF, 0x7F, 0x1F, 0xFF, 0x1F, 0x1F, 0x6F, 0xF0]
    );
    assert.equal([...document.querySelectorAll('.area-warnings')].filter((node) => !node.hidden).length, 0);

    areaBox('10A0', 6).click();
    assert.equal(areaInput('10A0').value, '119');
    assert.equal(areaCard(1).querySelector('.area-warnings').hidden, false);
    assert.match(document.getElementById('dirty-indicator').textContent, /Slot 1: unsaved changes/);

    document.getElementById('revert-btn').click();
    await waitFor(() => areaInput('10A0').value === '55', 'final area revert');
    assert.equal(areaBox('10A0', 6).checked, false);
    assert.equal(document.getElementById('dirty-indicator').textContent, 'No changes');
  } finally {
    cleanup();
  }
});

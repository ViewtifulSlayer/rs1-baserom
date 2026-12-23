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
const HAWK_SRM = path.join(REPO_ROOT, 'work', 'artifacts', 'en-saves', 'hawk-complete.srm');
const NAME_TABLE = path.join(REPO_ROOT, 'data/jp', 'item-technique-names.json');
const GLYPH_TABLE = path.join(REPO_ROOT, 'data/jp', 'charset', 'rs1-kana-kanji.json');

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
  const config = { ok: true, ...catalog, quickSaves: [], defaultSaveDir: 'C:\\Users\\Test\\Documents' };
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
    if (url === '/api/open-dropped') {
      const body = JSON.parse(options.body || '{}');
      return { ok: true, status: 200, json: async () => ({ ...openData, imported: true, path: undefined, fileName: body.fileName }) };
    }
    if (url === '/api/save' || url === '/api/save-dropped') {
      const body = JSON.parse(options.body || '{}');
      const savedPath = url === '/api/save-dropped' ? body.destination : openData.path;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ...openData,
          imported: false,
          path: savedPath,
          checksumAfter: { ok: true, computed: 0, stored: 0 },
          backupPath: `${savedPath}.bak`
        })
      };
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
    openData,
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

test('party tab edits character IDs and active count and marks placeholder records', async () => {
  const { window, document, cleanup } = await mountApp();
  try {
    const countSelect = () => document.querySelector('select[aria-label="Active party member count"]');
    const idSelect = () => document.querySelector('select[aria-label="Character ID"]');
    const memberButtons = () => [...document.querySelectorAll('.member-selector .member-btn')];

    assert.equal(countSelect().value, '6');
    assert.equal(idSelect().value, '3');
    assert.equal(memberButtons().length, 6);
    assert.match(memberButtons()[0].textContent, /Hawke/);
    assert.equal(memberButtons()[0].classList.contains('empty'), false);
    assert.equal(idSelect().options.length, 60);
    assert.match(idSelect().options[0].textContent, /Albert/);

    selectOption(window, idSelect(), 0);
    assert.equal(idSelect().value, '0');
    assert.match(memberButtons()[0].textContent, /Albert/);
    assert.match(document.getElementById('dirty-indicator').textContent, /Slot 1: unsaved changes/);

    document.getElementById('revert-btn').click();
    await waitFor(() => idSelect().value === '3', 'character ID revert');
    assert.match(memberButtons()[0].textContent, /Hawke/);
    assert.equal(document.getElementById('dirty-indicator').textContent, 'No changes');

    selectOption(window, countSelect(), 2);
    await waitFor(() => memberButtons()[2].classList.contains('empty'), 'placeholder member markers');
    assert.equal(document.querySelectorAll('.member-selector .member-btn.empty').length, 4);
    assert.match(memberButtons()[2].textContent, /\(empty\)/);
    assert.match(document.getElementById('dirty-indicator').textContent, /Slot 1: unsaved changes/);

    selectOption(window, countSelect(), 6);
    assert.equal(document.querySelectorAll('.member-selector .member-btn.empty').length, 0);
  } finally {
    cleanup();
  }
});

test('party member copy clones the full record, syncs the formation cell, and drives dirty/revert state', async () => {
  const { window, document, cleanup } = await mountApp();
  try {
    const memberButtons = () => [...document.querySelectorAll('.member-selector .member-btn')];
    const cellOf = (index) => Number(memberButtons()[index].querySelector('.member-cell').textContent.replace(/^cell\s+/, ''));
    const sourceSelect = () => document.querySelector('select[aria-label="Copy member source"]');
    const targetSelect = () => document.querySelector('select[aria-label="Copy member target"]');
    const formationBox = () => document.querySelector('input[aria-label="Copy formation cell"]');
    const copyButton = () => document.getElementById('copy-member-btn');
    const hpInput = () => document.querySelector('input[aria-label="HP"]');

    assert.equal(memberButtons().length, 6);
    assert.match(memberButtons()[0].textContent, /Hawke/);
    assert.match(memberButtons()[2].textContent, /Sif/);
    const sourceCell = cellOf(0);
    const targetCell = cellOf(2);
    assert.notEqual(sourceCell, targetCell);

    // Change Hawke's HP first so the copy proves deeper record fields travel too.
    setInput(window, hpInput(), 4321);
    assert.equal(hpInput().value, '4321');

    formationBox().checked = false;
    selectOption(window, sourceSelect(), 0);
    selectOption(window, targetSelect(), 2);
    copyButton().click();
    await waitFor(() => document.querySelector('select[aria-label="Character ID"]').value === '3', 'first member copy to render target');
    assert.match(document.getElementById('banner-text').textContent, /Copied full record #1 to #3 without changing the formation cell/);
    assert.match(memberButtons()[2].textContent, /Hawke/);
    assert.equal(cellOf(2), targetCell, 'formation cell stays untouched when the checkbox is off');
    assert.equal(hpInput().value, '4321');
    assert.match(document.getElementById('dirty-indicator').textContent, /Slot 1: unsaved changes/);

    document.getElementById('revert-btn').click();
    await waitFor(() => document.getElementById('copy-member-btn') && memberButtons()[2].textContent.includes('Sif'), 'member copy revert');
    assert.equal(document.getElementById('dirty-indicator').textContent, 'No changes');
    assert.equal(cellOf(2), targetCell);

    selectOption(window, sourceSelect(), 0);
    selectOption(window, targetSelect(), 2);
    formationBox().checked = true;
    copyButton().click();
    await waitFor(() => document.querySelector('select[aria-label="Character ID"]').value === '3', 'second member copy to render target');
    assert.match(document.getElementById('banner-text').textContent, /Copied full record #1 to #3 with its formation cell/);
    assert.equal(cellOf(2), sourceCell, 'formation cell copies when the checkbox is on');
    assert.equal(document.getElementById('dirty-indicator').textContent !== 'No changes', true);
  } finally {
    cleanup();
  }
});

test('party order reorder moves records with formation cells and respects the active party count', async () => {
  const { window, document, cleanup } = await mountApp();
  try {
    const rows = () => [...document.querySelectorAll('.party-order-row')];
    const rowName = (index) => rows()[index].querySelector('.party-order-name').textContent;
    const rowCell = (index) => rows()[index].querySelector('.party-order-cell').textContent;
    const names = () => rows().map((_, index) => rowName(index));
    const cells = () => rows().map((_, index) => rowCell(index));
    const idSelect = () => document.querySelector('select[aria-label="Character ID"]');
    const countSelect = () => document.querySelector('select[aria-label="Active party member count"]');
    const moveButton = (memberNumber, direction) =>
      rows()[memberNumber - 1].querySelector(`button[aria-label="Move member ${memberNumber} ${direction}"]`);

    assert.equal(rows().length, 6);
    assert.deepEqual(names(), ['Hawke', 'Guella-Ha', 'Sif', 'Claudia', 'Aisha', 'Barbara']);
    assert.deepEqual(cells(), ['cell 0', 'cell 1', 'cell 3', 'cell 6', 'cell 7', 'cell 5']);
    assert.equal(moveButton(1, 'up').disabled, true);
    assert.equal(moveButton(6, 'down').disabled, true);
    assert.equal(moveButton(2, 'down').disabled, false);

    moveButton(2, 'down').click();
    await waitFor(() => rowName(2) === 'Guella-Ha', 'Guella-Ha move down');
    assert.deepEqual(names(), ['Hawke', 'Sif', 'Guella-Ha', 'Claudia', 'Aisha', 'Barbara']);
    assert.deepEqual(cells(), ['cell 0', 'cell 3', 'cell 1', 'cell 6', 'cell 7', 'cell 5']);
    assert.match(document.getElementById('banner-text').textContent, /Moved #2 Guella-Ha to position #3 with formation cell 1/);
    assert.equal(idSelect().value, '11');
    assert.equal(document.querySelectorAll('.member-selector .member-btn')[2].classList.contains('active'), true);
    assert.match(document.getElementById('dirty-indicator').textContent, /Slot 1: unsaved changes/);
    assert.equal(moveButton(3, 'down').disabled, false);
    assert.equal(moveButton(2, 'up').disabled, false);

    document.getElementById('revert-btn').click();
    await waitFor(() => rowName(1) === 'Guella-Ha', 'party order revert');
    assert.deepEqual(names(), ['Hawke', 'Guella-Ha', 'Sif', 'Claudia', 'Aisha', 'Barbara']);
    assert.deepEqual(cells(), ['cell 0', 'cell 1', 'cell 3', 'cell 6', 'cell 7', 'cell 5']);
    assert.equal(document.getElementById('dirty-indicator').textContent, 'No changes');

    selectOption(window, countSelect(), 3);
    await waitFor(() => rows().length === 3, 'reorder rows to follow active count');
    assert.deepEqual(names(), ['Hawke', 'Guella-Ha', 'Sif']);
    assert.equal(moveButton(3, 'down').disabled, true);
    assert.equal(moveButton(1, 'up').disabled, true);
    assert.equal(moveButton(1, 'down').disabled, false);

    moveButton(3, 'up').click();
    await waitFor(() => rowName(1) === 'Sif', 'Sif move up');
    assert.deepEqual(names(), ['Hawke', 'Sif', 'Guella-Ha']);
    assert.deepEqual(cells(), ['cell 0', 'cell 3', 'cell 1']);
    assert.equal(idSelect().value, '7');
    assert.match(document.getElementById('dirty-indicator').textContent, /Slot 1: unsaved changes/);

    selectOption(window, countSelect(), 6);
    await waitFor(() => rows().length === 6, 'reorder rows restored to full count');
    assert.deepEqual(names(), ['Hawke', 'Sif', 'Guella-Ha', 'Claudia', 'Aisha', 'Barbara']);
    assert.deepEqual(cells(), ['cell 0', 'cell 3', 'cell 1', 'cell 6', 'cell 7', 'cell 5']);
  } finally {
    cleanup();
  }
});

test('world tab edits verified vehicle, previous-map, and message-speed fields and reverts them', async () => {
  const { window, document, cleanup } = await mountApp();
  try {
    document.querySelector('button.tab[data-tab="world"]').click();
    await waitFor(() => document.querySelectorAll('.area-byte-card').length === 10, 'world fields to render');

    const fields = () => ({
      vehicle: document.querySelector('select[aria-label="Current vehicle"]'),
      companion: document.querySelector('input[aria-label="Vehicle companion"]'),
      record1Map: document.querySelector('input[aria-label="Vehicle record 1 field-map word raw hex"]'),
      record1X: document.querySelector('input[aria-label="Vehicle record 1 coordinate X"]'),
      record1Y: document.querySelector('input[aria-label="Vehicle record 1 coordinate Y"]'),
      record3Map: document.querySelector('input[aria-label="Vehicle record 3 field-map word raw hex"]'),
      prevMap: document.querySelector('input[aria-label="Previous field-map word raw hex"]'),
      prevX: document.querySelector('input[aria-label="Previous X"]'),
      prevY: document.querySelector('input[aria-label="Previous Y"]'),
      messageSpeed: document.querySelector('input[aria-label="Message speed"]')
    });

    let f = fields();
    assert.equal(f.vehicle.value, '0');
    assert.deepEqual([...f.vehicle.options].map((option) => option.value), ['0', '1', '2', '3', '4']);
    assert.equal(f.vehicle.options[3].textContent, 'Ship (03)');
    assert.equal(f.companion.value, '0');
    assert.equal(f.record1Map.value, '0x0000');
    assert.equal(f.record3Map.value, '0x06E5');
    assert.equal(f.prevMap.value, '0x0600');
    assert.equal(f.prevX.value, '63');
    assert.equal(f.prevY.value, '97');
    assert.equal(f.messageSpeed.value, '0');

    selectOption(window, f.vehicle, 3);
    setInput(window, f.companion, 3);
    setInput(window, f.record1Map, '0x0612');
    setInput(window, f.record1X, 12);
    setInput(window, f.record1Y, 34);
    setInput(window, f.prevMap, '0x0762');
    setInput(window, f.prevX, 56);
    setInput(window, f.prevY, 78);
    setInput(window, f.messageSpeed, 9);
    assert.equal(f.vehicle.value, '3');
    assert.equal(f.record1Map.value, '0x0612');
    assert.equal(f.messageSpeed.value, '9');
    assert.match(document.getElementById('dirty-indicator').textContent, /Slot 1: unsaved changes/);

    document.getElementById('revert-btn').click();
    await waitFor(() => document.querySelector('input[aria-label="Message speed"]') && document.querySelector('input[aria-label="Message speed"]').value === '0', 'world fields revert');
    f = fields();
    assert.equal(f.vehicle.value, '0');
    assert.equal(f.companion.value, '0');
    assert.equal(f.record1Map.value, '0x0000');
    assert.equal(f.record1X.value, '0');
    assert.equal(f.record1Y.value, '0');
    assert.equal(f.prevMap.value, '0x0600');
    assert.equal(f.prevX.value, '63');
    assert.equal(f.prevY.value, '97');
    assert.equal(f.messageSpeed.value, '0');
    assert.equal(document.getElementById('dirty-indicator').textContent, 'No changes');
  } finally {
    cleanup();
  }
});

test('slot cards and editor summary show decoded area names and the area-name selector edits and validates the id', async () => {
  const { window, document, cleanup } = await mountApp();
  try {
    const slotCards = [...document.querySelectorAll('#slot-list .slot-card')];
    assert.equal(slotCards.length, 3);
    assert.match(slotCards[0].textContent, /Save-screen label: Isthmus \/ イスマス \(0x2E\)/);
    assert.match(slotCards[1].textContent, /Save-screen label: Last Dungeon \/ ラストダンジョン \(0x4E\)/);
    assert.match(slotCards[2].textContent, /Save-screen label: Last Dungeon \/ ラストダンジョン \(0x4E\)/);
    const summaryArea = () => document.getElementById('slot-summary-area');
    assert.ok(summaryArea(), 'editor summary bar has a save-screen label span');
    assert.match(summaryArea().textContent, /^Save-screen label: Isthmus \/ イスマス \(0x2E\)$/);

    document.querySelector('button.tab[data-tab="world"]').click();
    await waitFor(() => document.querySelectorAll('.area-byte-card').length === 10, 'world fields to render');

    const select = () => document.querySelector('select[aria-label="Save-screen area label (display only) named id"]');
    const raw = () => document.querySelector('input[aria-label="Save-screen area label (display only) raw id (0-255)"]');
    const status = () => select().closest('.area-name-picker').querySelector('.area-name-status');
    const saveButton = () => document.getElementById('save-btn');

    assert.equal(select().options.length, 73, '72 named area entries plus the unlisted/raw option');
    const optionTexts = [...select().options].map((option) => option.textContent);
    assert.ok(optionTexts.includes('Melvir / メルビル - 0x00'));
    assert.ok(optionTexts.includes('Crystal City / クリスタルシティ - 0x2B'));
    assert.ok(optionTexts.includes('Last Dungeon / ラストダンジョン - 0x4E'));
    assert.equal(select().value, '46');
    assert.equal(raw().value, '46');
    assert.match(status().textContent, /Display-only save-screen label: Isthmus \/ イスマス \(0x2E\)/);
    assert.match(status().textContent, /Does not change location/);
    assert.equal(saveButton().disabled, true);

    selectOption(window, select(), 0x2B);
    assert.equal(select().value, String(0x2B));
    assert.equal(raw().value, '43');
    assert.match(status().textContent, /Display-only save-screen label: Crystal City \/ クリスタルシティ \(0x2B\)/);
    assert.match(summaryArea().textContent, /^Save-screen label: Crystal City \/ クリスタルシティ \(0x2B\)$/);
    assert.match(document.getElementById('dirty-indicator').textContent, /Slot 1: unsaved changes/);
    assert.equal(saveButton().disabled, false);

    setInput(window, raw(), 69);
    assert.equal(select().value, 'custom');
    assert.equal(raw().classList.contains('invalid'), false);
    assert.match(status().textContent, /Blank save-screen label id 0x45/);
    assert.match(summaryArea().textContent, /^Save-screen label: blank save-screen label id 0x45$/);

    setInput(window, raw(), 80);
    assert.equal(raw().classList.contains('invalid'), false);
    assert.match(status().textContent, /Non-area string id 0x50/);
    assert.match(summaryArea().textContent, /^Save-screen label: non-area string id 0x50$/);

    setInput(window, raw(), 256);
    assert.equal(raw().classList.contains('invalid'), true);
    assert.match(status().textContent, /Enter a save-screen label id between 0 and 255/);
    assert.match(summaryArea().textContent, /^Save-screen label: non-area string id 0x50$/);
    assert.equal(saveButton().disabled, true);

    document.getElementById('revert-btn').click();
    await waitFor(() =>
      document.querySelector('input[aria-label="Save-screen area label (display only) raw id (0-255)"]').value === '46',
      'area-name picker revert'
    );
    assert.equal(select().value, '46');
    assert.equal(raw().classList.contains('invalid'), false);
    assert.match(status().textContent, /Display-only save-screen label: Isthmus \/ イスマス \(0x2E\)/);
    assert.match(summaryArea().textContent, /^Save-screen label: Isthmus \/ イスマス \(0x2E\)$/);
    assert.equal(document.getElementById('dirty-indicator').textContent, 'No changes');
    assert.equal(saveButton().disabled, true);
  } finally {
    cleanup();
  }
});

test('field-map pickers offer verified names, validate raw hex, and sync current, previous, and vehicle words', async () => {
  const { window, document, cleanup } = await mountApp();
  try {
    document.querySelector('button.tab[data-tab="world"]').click();
    await waitFor(() => document.querySelectorAll('.area-byte-card').length === 10, 'world fields to render');

    const currentSelect = () => document.querySelector('select[aria-label="Field-map word (location) named field map"]');
    const currentRaw = () => document.querySelector('input[aria-label="Field-map word (location) raw hex"]');
    const currentStatus = () => currentSelect().closest('.field-map-picker').querySelector('.field-map-status');
    const previousSelect = () => document.querySelector('select[aria-label="Previous field-map word named field map"]');
    const previousRaw = () => document.querySelector('input[aria-label="Previous field-map word raw hex"]');
    const previousStatus = () => previousSelect().closest('.field-map-picker').querySelector('.field-map-status');
    const vehicleSelect = (number) => document.querySelector(`select[aria-label="Vehicle record ${number} field-map word named field map"]`);
    const vehicleRaw = (number) => document.querySelector(`input[aria-label="Vehicle record ${number} field-map word raw hex"]`);
    const saveButton = () => document.getElementById('save-btn');

    assert.equal(currentRaw().value, '0x061A');
    assert.equal(currentSelect().value, 'custom');
    assert.match(currentStatus().textContent, /Unverified field-map word 0x061A/);
    const optionTexts = [...currentSelect().options].map((option) => option.textContent);
    assert.ok(optionTexts.includes('Crystal City (field state) - 0x0612'));
    assert.ok(optionTexts.includes('Frontier (EN map-screen state) - 0x0762'));
    assert.ok(optionTexts.includes('Frontier (JP map-screen state) - 0x080C'));
    assert.ok(optionTexts.includes('Valhalland (EN capture) - 0x07A3'));
    assert.ok(optionTexts.includes('Valhalland (JP capture) - 0x081D'));
    assert.equal(optionTexts.some((text) => text.startsWith('Unset')), false, 'current map word cannot be unset');
    assert.equal(previousSelect().options[0].textContent, 'Unset - 0x0000');
    assert.equal(previousRaw().value, '0x0600');
    assert.equal(previousSelect().value, 'custom');
    assert.equal(vehicleRaw(1).value, '0x0000');
    assert.equal(vehicleSelect(1).value, '0');
    assert.equal(vehicleRaw(2).value, '0x0000');
    assert.equal(vehicleRaw(3).value, '0x06E5');
    assert.equal(vehicleSelect(3).value, 'custom');
    assert.equal(vehicleRaw(4).value, '0x0800');
    assert.equal(vehicleSelect(4).value, String(0x0800));
    assert.equal(saveButton().disabled, true);

    selectOption(window, currentSelect(), 0x0612);
    assert.equal(currentRaw().value, '0x0612');
    assert.equal(currentSelect().value, String(0x0612));
    assert.match(currentStatus().textContent, /Verified: Crystal City \(field state\) - 0x0612/);
    assert.match(document.getElementById('dirty-indicator').textContent, /Slot 1: unsaved changes/);
    assert.equal(saveButton().disabled, false);

    setInput(window, currentRaw(), '0x04FF');
    assert.equal(currentRaw().classList.contains('invalid'), true);
    assert.match(currentStatus().textContent, /Enter a 16-bit hex word in 0x0500-0x08FF/);
    assert.equal(saveButton().disabled, true);
    assert.equal(document.getElementById('revert-btn').disabled, false);

    setInput(window, currentRaw(), '0x069D');
    assert.equal(currentRaw().classList.contains('invalid'), false);
    assert.equal(currentSelect().value, 'custom');
    assert.match(currentStatus().textContent, /Unverified field-map word 0x069D/);
    assert.equal(saveButton().disabled, false);

    setInput(window, currentRaw(), '0707');
    assert.equal(currentRaw().classList.contains('invalid'), false);
    assert.equal(currentSelect().value, 'custom');
    assert.match(currentStatus().textContent, /Unverified field-map word 0x0707/);

    selectOption(window, previousSelect(), 0);
    assert.equal(previousRaw().value, '0x0000');
    assert.match(previousStatus().textContent, /Unset \(0x0000\)/);
    setInput(window, previousRaw(), '0x0762');
    assert.equal(previousSelect().value, String(0x0762));
    assert.match(previousStatus().textContent, /Verified: Frontier \(EN map-screen state\) - 0x0762/);

    selectOption(window, vehicleSelect(1), 0x081D);
    assert.equal(vehicleRaw(1).value, '0x081D');
    assert.match(
      vehicleSelect(1).options[vehicleSelect(1).selectedIndex].textContent,
      /Valhalland \(JP capture\) - 0x081D/
    );

    setInput(window, previousRaw(), 'garbage');
    assert.equal(previousRaw().classList.contains('invalid'), true);

    document.getElementById('revert-btn').click();
    await waitFor(() =>
      document.querySelector('input[aria-label="Field-map word (location) raw hex"]').value === '0x061A',
      'field map picker revert'
    );
    assert.equal(currentSelect().value, 'custom');
    assert.equal(previousRaw().value, '0x0600');
    assert.equal(previousSelect().value, 'custom');
    assert.equal(vehicleRaw(1).value, '0x0000');
    assert.equal(vehicleSelect(1).value, '0');
    assert.equal(vehicleSelect(4).value, String(0x0800));
    assert.equal(document.getElementById('dirty-indicator').textContent, 'No changes');
    assert.equal(saveButton().disabled, true);
  } finally {
    cleanup();
  }
});

test('raw bytes tab shows a complete read-only annotated hex dump with a dirty notice', async () => {
  const { window, document, openData, cleanup } = await mountApp();
  try {
    document.querySelector('button.tab[data-tab="raw"]').click();
    await waitFor(() => document.querySelectorAll('.raw-bytes-table tbody tr').length > 0, 'raw inspector table');
    const table = document.querySelector('.raw-bytes-table');
    assert.ok(table);
    assert.equal(
      document.querySelectorAll('#editor-body input, #editor-body select, #editor-body textarea, #editor-body button').length,
      0,
      'raw bytes tab must be read-only'
    );
    const rows = [...table.querySelectorAll('tbody tr')];
    assert.ok(rows.length > 150);
    const hex = rows.map((row) => row.querySelector('.raw-hex').textContent.replace(/\s+/g, '')).join('');
    assert.equal(hex, openData.slots[0].rawHex);
    let cursor = 0;
    for (const row of rows) {
      assert.equal(Number(row.dataset.offset), cursor);
      cursor += Number(row.dataset.length);
    }
    assert.equal(cursor, 0xA00);
    const rowAt = (offset) => rows.find((row) => Number(row.dataset.offset) === offset);

    assert.match(rowAt(0).textContent, /Character 1 name codes/);
    assert.match(rowAt(8).textContent, /Character 1 character ID/);
    assert.match(rowAt(8).textContent, /Hawke/);
    assert.match(rowAt(0x1C8).textContent, /Template 1 character ID/);
    assert.match(rowAt(0x1C8).textContent, /0x00 Albert/);
    assert.equal(Number(rowAt(0x1C8).dataset.length), 1);
    assert.match(rowAt(0x1CE).textContent, /Template 1 max HP/);
    assert.match(rowAt(0x1CE).textContent, /682/);
    assert.match(rowAt(0x1D4).textContent, /Template 1 stats/);
    assert.match(rowAt(0x1D4).textContent, /Strength 32/);
    assert.match(rowAt(0x20A).textContent, /Template 1 max WP/);
    assert.match(rowAt(0x20A).textContent, /71/);
    assert.match(rowAt(0x7E3).textContent, /Template 23 WP/);
    assert.match(rowAt(0x7E4).textContent, /Unused zero padding \(0x07E4\.\.0x07FF\)/);
    assert.equal(Number(rowAt(0x7E4).dataset.length), 16);
    assert.equal(rowAt(0x7E4).querySelector('.raw-hex').textContent.replace(/\s+/g, ''), '0'.repeat(32));
    assert.match(rowAt(0x800).textContent, /Formation cells \(six members\)/);
    assert.match(rowAt(0x800).textContent, /0, 1, 3, 6, 7, 5/);
    assert.match(rowAt(0x809).textContent, /Field-map word \(current location\)/);
    assert.match(rowAt(0x809).textContent, /0x061A \[unverified\]/);
    assert.match(rowAt(0x81D).textContent, /Inventory slots 1-8/);
    assert.match(rowAt(0x9A3).textContent, /Save-screen area label id \(display only\)/);
    assert.match(rowAt(0x9A3).textContent, /0x2E \[Isthmus \/ イスマス\]/);
    assert.equal(Number(rowAt(0x9A3).dataset.length), 1);
    assert.match(rowAt(0x9FC).textContent, /Checksum/);
    assert.match(rowAt(0x9FC).textContent, /\(OK\)/);
    assert.match(rowAt(0x9FE).textContent, /Slot marker/);
    assert.match(rowAt(0x9FE).textContent, /CD CD \(valid CD CD marker\)/);
    assert.equal(document.querySelector('.raw-dirty-note'), null);

    document.querySelector('button.tab[data-tab="world"]').click();
    await waitFor(() => document.querySelector('input[aria-label="Gold"]'), 'world tab to edit before raw dirty check');
    setInput(window, document.querySelector('input[aria-label="Gold"]'), 6000);
    document.querySelector('button.tab[data-tab="raw"]').click();
    await waitFor(() => document.querySelector('.raw-dirty-note'), 'raw dirty notice');
    assert.match(document.querySelector('.raw-dirty-note').textContent, /Unsaved edits exist/);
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

test('template roster tab shows all 23 saved template bodies with decoded fields and per-card edit controls', async () => {
  const { document, cleanup } = await mountApp();
  try {
    const tab = document.querySelector('button.tab[data-tab="templates"]');
    assert.ok(tab, 'Template Roster tab button exists');
    assert.equal(tab.textContent, 'Template Roster');
    tab.click();
    await waitFor(() => document.querySelectorAll('.template-card').length === 23, 'template roster cards');
    assert.equal(tab.classList.contains('active'), true);
    assert.equal(tab.getAttribute('aria-selected'), 'true');
    assert.equal(
      document.querySelectorAll('#editor-body input, #editor-body textarea').length,
      0,
      'closed roster cards must not expose text or number inputs'
    );
    const sourceSelect = document.querySelector('select[aria-label="Copy template source"]');
    const targetSelect = document.querySelector('select[aria-label="Copy template target"]');
    assert.ok(sourceSelect, 'template copy source select exists');
    assert.ok(targetSelect, 'template copy target select exists');
    assert.equal(sourceSelect.value, '0');
    assert.equal(sourceSelect.options.length, 23);
    assert.match(sourceSelect.options[10].textContent, /Template 11 - Myriam \(ID 0x0A\)/);
    assert.equal(targetSelect.value, '0');
    assert.equal(targetSelect.options.length, 6);
    assert.match(targetSelect.options[1].textContent, /#2 Guella-Ha \[ID 0x0B, cell 1\]/);
    const editButtons = [...document.querySelectorAll('.template-edit-btn')];
    assert.equal(editButtons.length, 23);
    editButtons.forEach((button, index) => {
      assert.equal(button.textContent, 'Edit');
      assert.equal(button.getAttribute('aria-label'), `Edit template ${index + 1}`);
    });
    assert.equal(
      document.querySelectorAll('#editor-body input, #editor-body select, #editor-body textarea, #editor-body button').length,
      26,
      'closed roster has two copy selects, the copy button, and 23 Edit buttons'
    );
    const summary = document.querySelector('.template-summary');
    assert.match(summary.textContent, /23 templates/);
    assert.match(summary.textContent, /slot\+0x01C8\.\.0x07E3/);
    assert.match(summary.textContent, /0x44 bytes each/);
    assert.match(summary.textContent, /Editable/);
    assert.doesNotMatch(summary.textContent, /Read-only/);

    const cards = [...document.querySelectorAll('.template-card')];
    cards.forEach((card, index) => {
      assert.equal(Number(card.dataset.templateIndex), index);
      assert.equal(Number(card.dataset.offset), 0x1C8 + index * 0x44);
      assert.equal(card.querySelector('.template-card-head h4').textContent, `Template ${index + 1}`);
      assert.equal(card.querySelector('.template-offset').textContent, `slot+0x${(0x1C8 + index * 0x44).toString(16).toUpperCase().padStart(4, '0')}`);
      assert.equal(card.querySelectorAll('.template-stat').length, 8);
      assert.equal(card.querySelectorAll('.template-magic-row').length, 5);
    });

    const card0 = cards[0];
    assert.match(card0.textContent, /Albert/);
    assert.match(card0.textContent, /ID 0x00 \(protagonist\)/);
    assert.match(card0.textContent, /HP 50 \/ 682/);
    assert.match(card0.textContent, /WP 0 \/ 71/);
    assert.match(card0.textContent, /sex\/hand 0x40/);
    assert.match(card0.textContent, /status 0x0000/);
    assert.match(card0.textContent, /reserved 0x0441/);
    assert.match(card0.textContent, /state gate 0x0500/);
    assert.match(card0.textContent, /armor lead 0x67/);
    assert.match(card0.textContent, /Strength\s*32/);
    assert.match(card0.textContent, /Charisma\s*41/);
    const magic0 = card0.querySelectorAll('.template-magic-row');
    assert.equal(magic0[1].querySelector('.template-magic-element').textContent, 'Wind');
    assert.equal(magic0[2].querySelector('.template-magic-element').textContent, 'Light');
    assert.match(magic0[2].textContent, /5 \/ 99/);
    assert.match(magic0[2].textContent, /mask 0x00/);
    assert.match(card0.textContent, /Armor: Body 129/);
    assert.match(card0.textContent, /aux 0x01/);
    assert.match(card0.textContent, /Weapons: \[1\] 4/);
    assert.match(card0.textContent, /uses 15/);

    const magic10 = cards[10].querySelectorAll('.template-magic-row');
    assert.match(cards[10].textContent, /Myriam/);
    assert.equal(magic10[0].querySelector('.template-magic-element').textContent, 'Fire');
    assert.match(magic10[0].textContent, /8 \/ 99/);
    assert.match(magic10[0].textContent, /mask 0x01/);
    assert.match(magic10[0].textContent, /Hellfire/);

    assert.match(cards[22].textContent, /\(blank table slot\)/);
    assert.match(cards[22].textContent, /ID 0x16/);
    assert.match(cards[22].textContent, /HP 0 \/ 0/);
    assert.match(cards[22].textContent, /Armor: none equipped/);
    assert.equal(document.getElementById('dirty-indicator').textContent, 'No changes');
  } finally {
    cleanup();
  }
});

test('template roster edits individual out-of-party template bodies with validation, dirty state, and revert', async () => {
  const { window, document, catalog, cleanup } = await mountApp();
  try {
    const tab = document.querySelector('button.tab[data-tab="templates"]');
    tab.click();
    await waitFor(() => document.querySelectorAll('.template-card').length === 23, 'template roster cards');

    const card = (index) => document.querySelector(`.template-card[data-template-index="${index}"]`);
    const editButton = (index) => card(index).querySelector('.template-edit-btn');
    const input = (index, suffix) => document.querySelector(`input[aria-label="Template ${index + 1} ${suffix}"]`);
    const select = (index, suffix) => document.querySelector(`select[aria-label="Template ${index + 1} ${suffix}"]`);

    editButton(0).click();
    await waitFor(() => card(0).querySelector('.template-editor'), 'template 1 editor');
    assert.equal(card(0).classList.contains('is-editing'), true);
    assert.equal(editButton(0).textContent, 'Done');
    assert.equal(editButton(0).getAttribute('aria-label'), 'Finish editing template 1');
    assert.equal(document.querySelectorAll('.template-editor').length, 1, 'only one template editor opens at a time');
    assert.equal(card(1).querySelector('.template-editor'), null);
    assert.match(document.querySelector('.template-summary').textContent, /Editing template 1/);
    assert.equal(document.getElementById('dirty-indicator').textContent, 'No changes');

    // Initial values from Hawke slot 1, template 1 (character id 0 / Albert).
    assert.equal(select(0, 'character ID').value, '0');
    assert.equal(input(0, 'sex/hand byte').value, '64');
    assert.equal(input(0, 'status word').value, '0');
    assert.equal(input(0, 'HP').value, '50');
    assert.equal(input(0, 'max HP').value, '682');
    assert.equal(input(0, 'WP').value, '0');
    assert.equal(input(0, 'max WP').value, '71');
    assert.equal(input(0, 'reserved word').value, '1089');
    assert.equal(input(0, 'state gate word').value, '1280');
    assert.equal(input(0, 'armor lead byte').value, '103');
    assert.equal(input(0, 'Strength').value, '32');
    assert.equal(input(0, 'Charisma').value, '41');
    assert.equal(select(0, 'column 1 active element').value, '1');
    assert.equal(select(0, 'column 3 active element').value, '0');
    assert.equal(input(0, 'column 3 current level').value, '5');
    assert.equal(input(0, 'column 3 max level').value, '99');
    assert.equal(input(0, 'column 3 spell mask').value, '0');
    assert.equal(select(0, 'Body armor item').value, '129');
    assert.equal(input(0, 'Body armor auxiliary byte').value, '1');
    assert.equal(select(0, 'Weapon 1 item').value, '4');
    assert.equal(input(0, 'Weapon 1 uses or level').value, '15');
    assert.equal(card(0).querySelectorAll('.template-editor .item-picker').length, 15, '7 armor and 8 weapon pickers');

    setInput(window, input(0, 'HP'), 777);
    setInput(window, input(0, 'max HP'), 888);
    setInput(window, input(0, 'WP'), 33);
    setInput(window, input(0, 'max WP'), 72);
    setInput(window, input(0, 'sex/hand byte'), 65);
    setInput(window, input(0, 'status word'), 0x1234);
    setInput(window, input(0, 'reserved word'), 0x0011);
    setInput(window, input(0, 'state gate word'), 0x0012);
    setInput(window, input(0, 'armor lead byte'), 0x63);
    setInput(window, input(0, 'Strength'), 50);
    assert.match(document.getElementById('dirty-indicator').textContent, /Slot 1: unsaved changes/);
    assert.equal(document.getElementById('save-btn').disabled, false);

    const magicRow = (column) => card(0).querySelectorAll('.template-edit-table')[0].querySelectorAll('tbody tr')[column];
    const spellBoxes = (column) => [...magicRow(column).querySelectorAll('.spell-check input[type="checkbox"]')];
    const lightElement = catalog.elements[4];
    const darkElement = catalog.elements[5];
    assert.equal(document.querySelectorAll('.template-editor .spell-check input[type="checkbox"]').length, 40, 'five columns of eight verified spell checkboxes');
    assert.equal(spellBoxes(2).length, 8);
    assert.equal(spellBoxes(2).every((box) => box.checked === false), true, 'mask 0 starts with no spells checked');
    assert.match(magicRow(2).querySelector('.spell-list-title').textContent, /Light spells/);

    setInput(window, input(0, 'column 3 spell mask'), 3);
    assert.deepEqual(spellBoxes(2).map((box) => box.checked), [true, true, false, false, false, false, false, false]);
    assert.equal(document.querySelector('input[aria-label="Template 1 Light bit 0: Starfire"]').checked, true);

    selectOption(window, select(0, 'column 3 active element'), 1);
    assert.equal(select(0, 'column 3 active element').value, '1');
    assert.equal(document.querySelector('input[aria-label="Template 1 Light bit 0: Starfire"]'), null);
    assert.match(magicRow(2).querySelector('.spell-list-title').textContent, /Dark spells/);
    assert.equal(input(0, 'column 3 spell mask').value, '3');
    assert.deepEqual(spellBoxes(2).map((box) => box.checked), [true, true, false, false, false, false, false, false]);
    assert.equal(document.querySelector('input[aria-label="Template 1 Dark bit 0: Shadow Tether"]').checked, true);
    assert.match(spellBoxes(2)[0].closest('label').textContent, new RegExp(darkElement.spells[0].name));
    assert.match(spellBoxes(2)[1].closest('label').textContent, new RegExp(darkElement.spells[1].name));
    assert.match(spellBoxes(2)[0].closest('label').textContent, /0x01/);

    // Checkbox clicks and All/None sync the numeric mask exactly like the Magic tab.
    spellBoxes(2)[2].click();
    assert.equal(input(0, 'column 3 spell mask').value, '7');
    assert.equal(spellBoxes(2)[2].checked, true);
    const noneButton = [...magicRow(2).querySelectorAll('button.mini-btn')].find((button) => button.textContent === 'None');
    noneButton.click();
    assert.equal(input(0, 'column 3 spell mask').value, '0');
    assert.ok(spellBoxes(2).every((box) => !box.checked));
    const allButton = [...magicRow(2).querySelectorAll('button.mini-btn')].find((button) => button.textContent === 'All');
    allButton.click();
    assert.equal(input(0, 'column 3 spell mask').value, '255');
    assert.ok(spellBoxes(2).every((box) => box.checked));
    setInput(window, input(0, 'column 3 spell mask'), 3);
    assert.deepEqual(spellBoxes(2).map((box) => box.checked), [true, true, false, false, false, false, false, false]);
    setInput(window, input(0, 'column 3 current level'), 8);
    setInput(window, input(0, 'column 3 max level'), 55);

    // Out-of-range values highlight the field and block Save until corrected.
    setInput(window, input(0, 'column 3 spell mask'), 300);
    assert.equal(input(0, 'column 3 spell mask').classList.contains('invalid'), true);
    assert.equal(document.getElementById('save-btn').disabled, true);
    assert.match(document.getElementById('dirty-indicator').textContent, /Fix highlighted fields/);
    assert.deepEqual(spellBoxes(2).map((box) => box.checked), [true, true, false, false, false, false, false, false], 'invalid mask does not alter the model or checkboxes');
    setInput(window, input(0, 'column 3 spell mask'), 3);
    assert.equal(input(0, 'column 3 spell mask').classList.contains('invalid'), false);
    assert.equal(document.getElementById('save-btn').disabled, false);

    selectOption(window, select(0, 'Body armor item'), 130);
    assert.equal(select(0, 'Body armor item').value, '130');
    setInput(window, input(0, 'Body armor auxiliary byte'), 9);
    selectOption(window, select(0, 'Weapon 1 item'), 5);
    assert.equal(select(0, 'Weapon 1 item').value, '5');
    setInput(window, input(0, 'Weapon 1 uses or level'), 20);

    // Changing the character ID re-renders the card while keeping the editor open.
    selectOption(window, select(0, 'character ID'), 1);
    await waitFor(() => select(0, 'character ID')?.value === '1', 'template character ID re-render');
    assert.ok(card(0).querySelector('.template-editor'));
    assert.equal(card(0).querySelector('.template-character-name').textContent, 'Jamil');
    assert.equal(input(0, 'HP').value, '777');
    assert.equal(select(0, 'column 3 active element').value, '1');
    assert.equal(document.querySelector('input[aria-label="Template 1 Dark bit 1: Darkness"]').checked, true);
    assert.equal(select(0, 'Body armor item').value, '130');

    editButton(0).click();
    await waitFor(() => !card(0).querySelector('.template-editor'), 'template 1 editor close');
    assert.equal(editButton(0).textContent, 'Edit');
    assert.equal(editButton(0).getAttribute('aria-label'), 'Edit template 1');
    assert.equal(document.querySelectorAll('.template-editor').length, 0);
    assert.equal(card(0).querySelector('.template-character-name').textContent, 'Jamil');
    assert.match(card(0).textContent, /ID 0x01 \(protagonist\)/);
    assert.match(card(0).textContent, /HP 777 \/ 888/);
    assert.match(card(0).textContent, /WP 33 \/ 72/);
    assert.match(card(0).textContent, /sex\/hand 0x41/);
    assert.match(card(0).textContent, /status 0x1234/);
    assert.match(card(0).textContent, /reserved 0x0011/);
    assert.match(card(0).textContent, /state gate 0x0012/);
    assert.match(card(0).textContent, /armor lead 0x63/);
    assert.match(card(0).textContent, /Strength\s*50/);
    const summaryMagic = card(0).querySelectorAll('.template-magic-row');
    assert.equal(summaryMagic[2].querySelector('.template-magic-element').textContent, 'Dark');
    assert.match(summaryMagic[2].textContent, /8 \/ 55/);
    assert.match(summaryMagic[2].textContent, /mask 0x03/);
    assert.match(summaryMagic[2].textContent, new RegExp(darkElement.spells[0].name));
    assert.match(card(0).textContent, /Body 130/);
    assert.match(card(0).textContent, /aux 0x09/);
    assert.match(card(0).textContent, /Weapons: \[1\] 5/);
    assert.match(card(0).textContent, /uses 20/);
    assert.match(document.getElementById('dirty-indicator').textContent, /Slot 1: unsaved changes/);
    assert.equal(document.getElementById('save-btn').disabled, false);

    // A different card can be edited independently.
    editButton(10).click();
    await waitFor(() => card(10).querySelector('.template-editor'), 'template 11 editor');
    assert.equal(card(10).querySelector('.template-character-name').textContent, 'Myriam');
    assert.equal(select(10, 'column 1 active element').value, '0');
    assert.equal(input(10, 'column 1 max level').value, '99');
    assert.equal(input(10, 'column 1 spell mask').value, '1');
    const myriamMagicRow = card(10).querySelectorAll('.template-edit-table')[0].querySelectorAll('tbody tr')[0];
    const myriamBoxes = [...myriamMagicRow.querySelectorAll('.spell-check input[type="checkbox"]')];
    assert.equal(myriamBoxes.length, 8);
    assert.equal(myriamBoxes[0].checked, true);
    assert.equal(myriamBoxes[1].checked, false);
    assert.match(myriamBoxes[0].closest('label').textContent, /Hellfire/);
    editButton(10).click();
    await waitFor(() => !card(10).querySelector('.template-editor'), 'template 11 editor close');

    document.getElementById('revert-btn').click();
    await waitFor(() => /HP 50 \/ 682/.test(card(0).textContent), 'template revert');
    assert.equal(card(0).querySelector('.template-character-name').textContent, 'Albert');
    assert.match(card(0).textContent, /WP 0 \/ 71/);
    assert.match(card(0).textContent, /Strength\s*32/);
    assert.match(card(0).textContent, /status 0x0000/);
    assert.match(card(0).textContent, /Body 129/);
    assert.match(card(0).querySelectorAll('.template-magic-row')[2].textContent, /mask 0x00/);
    assert.equal(document.querySelectorAll('.template-editor').length, 0);
    assert.equal(document.getElementById('dirty-indicator').textContent, 'No changes');
    assert.equal(document.getElementById('save-btn').disabled, true);
  } finally {
    cleanup();
  }
});

test('template roster copy action transfers a template body into a party record and preserves its name', async () => {
  const { window, document, openData, cleanup } = await mountApp();
  try {
    const targetIndex = 1;
    const originalTemplate = JSON.parse(JSON.stringify(openData.slots[0].model.templates[10]));
    const originalTargetName = [...openData.slots[0].model.party[targetIndex].name];
    const originalTarget = JSON.parse(JSON.stringify(openData.slots[0].model.party[targetIndex]));
    const originalFormation = [...openData.slots[0].model.world.formation];

    document.querySelector('button.tab[data-tab="templates"]').click();
    await waitFor(() => document.querySelectorAll('.template-card').length === 23, 'template roster cards');
    const sourceSelect = () => document.querySelector('select[aria-label="Copy template source"]');
    const targetSelect = () => document.querySelector('select[aria-label="Copy template target"]');
    assert.equal(sourceSelect().value, '0');
    assert.equal(targetSelect().value, '0');
    selectOption(window, sourceSelect(), 10);
    selectOption(window, targetSelect(), targetIndex);
    assert.equal(sourceSelect().value, '10');
    assert.equal(targetSelect().value, '1');

    const copyButton = document.getElementById('copy-template-btn');
    assert.equal(copyButton.textContent, 'Copy template body');
    copyButton.click();
    await waitFor(
      () => /Copied template 11 \(Myriam\) body into party member #2 Guella-Ha/.test(document.getElementById('banner-text').textContent),
      'template copy banner'
    );
    const banner = document.getElementById('banner-text').textContent;
    assert.match(banner, /name codes and formation cell 1 were kept/);
    assert.match(banner, /active member count is unchanged/);
    assert.match(document.getElementById('dirty-indicator').textContent, /Slot 1: unsaved changes/);
    assert.equal(document.getElementById('save-btn').disabled, false);

    document.querySelector('button.tab[data-tab="party"]').click();
    await waitFor(() => document.querySelector('select[aria-label="Character ID"]')?.value === String(originalTemplate.characterId), 'party tab after template copy');
    assert.equal(document.querySelector('select[aria-label="Character ID"]').value, '10');
    assert.equal(document.querySelector('input[aria-label="HP"]').value, String(originalTemplate.hp));
    assert.equal(document.querySelector('input[aria-label="Max HP"]').value, String(originalTemplate.maxHp));
    assert.equal(document.querySelector('input[aria-label="WP"]').value, String(originalTemplate.wp));
    assert.equal(document.querySelector('input[aria-label="Max WP"]').value, String(originalTemplate.maxWp));
    assert.equal(document.querySelector('input[aria-label="Strength"]').value, String(originalTemplate.stats[0]));
    assert.equal(document.querySelector('input[aria-label="Charisma"]').value, String(originalTemplate.stats[7]));
    assert.equal(document.querySelector('select[aria-label="Body armor item"]').value, String(originalTemplate.armor[1]));
    assert.equal(document.querySelector('select[aria-label="Weapon 1 item"]').value, String(originalTemplate.weapons[0].id));
    assert.equal(document.querySelector('input[aria-label="Weapon 1 uses or level"]').value, String(originalTemplate.weapons[0].uses));
    for (let index = 0; index < 8; index += 1) {
      assert.equal(
        document.querySelector(`input[aria-label="Name code ${index + 1}"]`).value,
        String(originalTargetName[index]),
        `target name code ${index + 1} must be preserved`
      );
    }
    const memberButtons = [...document.querySelectorAll('.member-selector .member-btn')];
    assert.match(memberButtons[targetIndex].querySelector('.member-cell').textContent, new RegExp(`cell ${originalFormation[targetIndex]}$`));

    document.getElementById('revert-btn').click();
    await waitFor(() => document.querySelector('select[aria-label="Character ID"]')?.value === String(originalTarget.characterId), 'template copy revert');
    assert.equal(document.querySelector('input[aria-label="HP"]').value, String(originalTarget.hp));
    assert.equal(document.querySelector('input[aria-label="Strength"]').value, String(originalTarget.stats[0]));
    assert.deepEqual(
      Array.from({ length: 8 }, (_, index) => Number(document.querySelector(`input[aria-label="Name code ${index + 1}"]`).value)),
      originalTargetName
    );
    assert.equal(document.getElementById('dirty-indicator').textContent, 'No changes');
    assert.equal(document.getElementById('save-btn').disabled, true);
  } finally {
    cleanup();
  }
});

test('theme toggle switches between light and dark mode and stores the choice', async () => {
  const { window, document, cleanup } = await mountApp();
  try {
    const toggle = document.getElementById('theme-toggle');
    assert.equal(document.documentElement.dataset.theme, undefined);
    assert.equal(toggle.textContent, 'Dark mode');
    assert.equal(toggle.getAttribute('aria-pressed'), 'false');

    toggle.click();
    assert.equal(document.documentElement.dataset.theme, 'dark');
    assert.equal(toggle.textContent, 'Light mode');
    assert.equal(toggle.getAttribute('aria-label'), 'Switch to light mode');
    assert.equal(toggle.getAttribute('aria-pressed'), 'true');
    assert.equal(window.localStorage.getItem('rs1-save-editor-theme'), 'dark');

    toggle.click();
    assert.equal(document.documentElement.dataset.theme, undefined);
    assert.equal(toggle.textContent, 'Dark mode');
    assert.equal(toggle.getAttribute('aria-pressed'), 'false');
    assert.equal(window.localStorage.getItem('rs1-save-editor-theme'), 'light');

    const css = readFileSync(path.join(EDITOR_DIR, 'public', 'style.css'), 'utf8');
    assert.match(css, /:root\[data-theme="dark"\]/);
    assert.match(css, /color-scheme: dark/);
  } finally {
    cleanup();
  }
});

test('Browse triggers the file input and loads the selected save into memory', async () => {
  const { window, document, cleanup } = await mountApp();
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, body: options.body ? JSON.parse(options.body) : null });
    return originalFetch(url, options);
  };
  try {
    const input = document.getElementById('file-input');
    assert.equal(input.type, 'file');
    assert.equal(input.accept, '.srm');
    assert.equal(input.hidden, true);
    let pickerClicks = 0;
    input.addEventListener('click', () => { pickerClicks += 1; });
    document.getElementById('browse-btn').click();
    assert.equal(pickerClicks, 1);

    const bytes = readFileSync(HAWK_SRM);
    const pickedFile = {
      name: 'hawk-picked.srm',
      async arrayBuffer() {
        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      }
    };
    Object.defineProperty(input, 'files', { configurable: true, value: [pickedFile] });
    input.dispatchEvent(new window.Event('change', { bubbles: true }));
    await waitFor(() => document.getElementById('file-meta').textContent.includes('hawk-picked.srm'), 'picked save to load');
    assert.match(document.getElementById('file-meta').textContent, /in memory; not yet saved/);
    assert.match(document.getElementById('banner-text').textContent, /Loaded hawk-picked\.srm into memory/);
    assert.equal(document.getElementById('path-input').value, 'hawk-picked.srm');
    const openCall = calls.find((call) => call.url === '/api/open-dropped');
    assert.ok(openCall, 'selected file is sent to the dropped-open endpoint');
    assert.equal(openCall.body.fileName, 'hawk-picked.srm');
    assert.equal(openCall.body.dataBase64, bytes.toString('base64'));
    assert.ok(!calls.some((call) => call.url === '/api/pick-file'));
  } finally {
    globalThis.fetch = originalFetch;
    cleanup();
  }
});

test('drag-and-drop loads a .srm into memory and Save asks for a destination path', async () => {
  const { window, document, openData, cleanup } = await mountApp();
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, body: options.body ? JSON.parse(options.body) : null });
    if (url === '/api/save-dropped') {
      const body = JSON.parse(options.body || '{}');
      const savedPath = body.destination;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ...openData,
          imported: false,
          slotNumber: 1,
          path: savedPath,
          checksumAfter: { ok: true, computed: 0, stored: 0 },
          backupPath: `${savedPath}.bak`
        })
      };
    }
    return originalFetch(url, options);
  };
  try {
    const bytes = readFileSync(HAWK_SRM);
    const droppedBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const droppedFile = {
      name: 'hawk-dropped.srm',
      async arrayBuffer() {
        return droppedBuffer;
      }
    };
    const makeDropEvent = (type, files) => {
      const event = new window.Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', {
        value: { types: ['Files'], files, dropEffect: '' }
      });
      return event;
    };
    const dropZone = document.getElementById('drop-zone');
    window.dispatchEvent(makeDropEvent('dragover', [droppedFile]));
    assert.equal(dropZone.classList.contains('drag-over'), true);

    const badDrop = makeDropEvent('drop', [{ name: 'notes.txt', async arrayBuffer() { return new ArrayBuffer(0); } }]);
    window.dispatchEvent(badDrop);
    await waitFor(() => /Only \.srm files/.test(document.getElementById('banner-text').textContent), 'non-srm drop rejection');
    assert.equal(dropZone.classList.contains('drag-over'), false);

    window.dispatchEvent(makeDropEvent('dragover', [droppedFile]));
    window.dispatchEvent(makeDropEvent('drop', [droppedFile]));
    await waitFor(() => document.getElementById('file-meta').textContent.includes('Unsaved hawk-dropped.srm'), 'dropped file to load');
    assert.equal(dropZone.classList.contains('drag-over'), false);
    assert.equal(document.getElementById('path-input').value, 'hawk-dropped.srm');
    assert.match(document.getElementById('file-meta').textContent, /in memory; not yet saved/);
    assert.match(document.getElementById('banner-text').textContent, /Loaded hawk-dropped\.srm into memory/);
    assert.equal(document.getElementById('reload-btn').disabled, true);
    assert.match(document.getElementById('copy-note').textContent, /Save this in-memory file to a path/);

    const openCall = calls.find((call) => call.url === '/api/open-dropped');
    assert.equal(openCall.body.fileName, 'hawk-dropped.srm');
    assert.equal(openCall.body.dataBase64, bytes.toString('base64'));

    document.querySelector('button.tab[data-tab="world"]').click();
    await waitFor(() => document.querySelector('input[aria-label="Gold"]'), 'world gold field');
    setInput(window, document.querySelector('input[aria-label="Gold"]'), 7777);
    assert.match(document.getElementById('dirty-indicator').textContent, /unsaved changes/);

    document.getElementById('save-btn').click();
    await waitFor(() => document.getElementById('save-dialog').hidden === false, 'destination dialog');
    assert.equal(document.getElementById('save-dialog-path').value, 'C:\\Users\\Test\\Documents\\hawk-dropped.srm');
    assert.equal(calls.some((call) => call.url === '/api/save-dropped'), false);

    document.getElementById('save-dialog-path').value = 'C:/saves/hawk-chosen';
    document.getElementById('save-dialog-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    assert.equal(document.getElementById('save-dialog').hidden, false, 'invalid destination keeps the dialog open');
    assert.match(document.getElementById('save-dialog-error').textContent, /must be a \.srm file path/);

    document.getElementById('save-dialog-cancel').click();
    assert.equal(document.getElementById('save-dialog').hidden, true);
    await waitFor(
      () => /Save cancelled\. The in-memory save has not been written to disk\./.test(document.getElementById('banner-text').textContent),
      'save cancellation banner'
    );
    assert.equal(calls.some((call) => call.url === '/api/save-dropped'), false);

    document.getElementById('save-btn').click();
    await waitFor(() => document.getElementById('save-dialog').hidden === false, 'destination dialog to reopen');
    document.getElementById('save-dialog-path').value = 'C:/saves/hawk-chosen.srm';
    document.getElementById('save-dialog-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await waitFor(
      () => document.getElementById('file-meta').textContent.includes('C:/saves/hawk-chosen.srm'),
      'dropped save to complete'
    );
    assert.equal(document.getElementById('save-dialog').hidden, true);
    const saveCall = calls.find((call) => call.url === '/api/save-dropped');
    assert.equal(saveCall.body.fileName, 'hawk-dropped.srm');
    assert.equal(saveCall.body.dataBase64, bytes.toString('base64'));
    assert.equal(saveCall.body.hash, openData.hash);
    assert.equal(saveCall.body.slotNumber, 1);
    assert.equal(saveCall.body.model.world.gold, 7777);
    assert.equal(saveCall.body.destination, 'C:/saves/hawk-chosen.srm');
    const savedBanner = document.getElementById('banner-text').textContent;
    assert.ok(savedBanner.includes('Saved slot 1 to C:/saves/hawk-chosen.srm. Backup: C:/saves/hawk-chosen.srm.bak'));
    assert.equal(document.getElementById('reload-btn').disabled, false);
    assert.equal(document.getElementById('dirty-indicator').textContent, 'No changes');
    assert.equal(window.localStorage.getItem('rs1-save-editor-save-dir'), 'C:/saves/');
  } finally {
    globalThis.fetch = originalFetch;
    cleanup();
  }
});

test('reuses the last save destination folder in the next in-memory save prompt', async () => {
  const { window, document, cleanup } = await mountApp();
  try {
    const makeFile = (name) => {
      const bytes = readFileSync(HAWK_SRM);
      return {
        name,
        async arrayBuffer() {
          return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        }
      };
    };
    const drop = (file) => {
      const event = new window.Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', {
        value: { types: ['Files'], files: [file], dropEffect: '' }
      });
      window.dispatchEvent(event);
    };
    const editGoldAndOpenSaveDialog = async (gold) => {
      document.querySelector('button.tab[data-tab="world"]').click();
      await waitFor(() => document.querySelector('input[aria-label="Gold"]'), 'world gold field');
      setInput(window, document.querySelector('input[aria-label="Gold"]'), gold);
      document.getElementById('save-btn').click();
      await waitFor(() => document.getElementById('save-dialog').hidden === false, 'destination dialog');
    };

    drop(makeFile('first.srm'));
    await waitFor(() => document.getElementById('file-meta').textContent.includes('Unsaved first.srm'), 'first dropped save');
    await editGoldAndOpenSaveDialog(1111);
    assert.equal(document.getElementById('save-dialog-path').value, 'C:\\Users\\Test\\Documents\\first.srm');
    document.getElementById('save-dialog-path').value = 'E:\\Saves\\RS1\\first.srm';
    document.getElementById('save-dialog-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await waitFor(
      () => document.getElementById('file-meta').textContent.includes('E:\\Saves\\RS1\\first.srm'),
      'first save to finish'
    );
    assert.equal(window.localStorage.getItem('rs1-save-editor-save-dir'), 'E:\\Saves\\RS1\\');

    drop(makeFile('second.srm'));
    await waitFor(() => document.getElementById('file-meta').textContent.includes('Unsaved second.srm'), 'second dropped save');
    await editGoldAndOpenSaveDialog(2222);
    assert.equal(document.getElementById('save-dialog-path').value, 'E:\\Saves\\RS1\\second.srm');
    document.getElementById('save-dialog-cancel').click();
    assert.equal(document.getElementById('save-dialog').hidden, true);
  } finally {
    cleanup();
  }
});

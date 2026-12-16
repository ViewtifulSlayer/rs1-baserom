const STAT_LABELS = [
  'Strength', 'Vitality', 'Dexterity', 'Agility',
  'Intelligence', 'Willpower', 'Compassion', 'Charisma'
];
const ARMOR_LABELS = ['Head', 'Body', 'Arms', 'Feet', 'Neck', 'Finger', 'Shield'];
const ARMOR_OFFSETS = [0x2C, 0x2E, 0x30, 0x32, 0x34, 0x36, 0x38];
const TABS = ['party', 'magic', 'inventory', 'world'];
const SLOT_SIZE = 0xA00;

const state = {
  config: null,
  itemEntries: [],
  itemCategoryOptionsHtml: '<option value="all">All categories</option>',
  hasQuickSaves: false,
  path: '',
  hash: '',
  size: 0,
  slots: [],
  snapshot: null,
  selectedSlot: 0,
  selectedMember: 0,
  selectedMagicMember: 0,
  tab: 'party',
  dirty: false,
  busy: false
};

const dom = {};
let bannerTimer = null;

function cacheDom() {
  dom.banner = document.getElementById('banner');
  dom.bannerText = document.getElementById('banner-text');
  dom.bannerClose = document.getElementById('banner-close');
  dom.pathInput = document.getElementById('path-input');
  dom.openBtn = document.getElementById('open-btn');
  dom.reloadBtn = document.getElementById('reload-btn');
  dom.quickSelect = document.getElementById('quick-select');
  dom.fileMeta = document.getElementById('file-meta');
  dom.slotsSection = document.getElementById('slots-section');
  dom.slotList = document.getElementById('slot-list');
  dom.copySource = document.getElementById('copy-source');
  dom.copyTarget = document.getElementById('copy-target');
  dom.copyBtn = document.getElementById('copy-btn');
  dom.copyNote = document.getElementById('copy-note');
  dom.noSlotsNote = document.getElementById('no-slots-note');
  dom.editorSection = document.getElementById('editor-section');
  dom.tabs = Array.from(document.querySelectorAll('.tab'));
  dom.dirtyIndicator = document.getElementById('dirty-indicator');
  dom.revertBtn = document.getElementById('revert-btn');
  dom.saveBtn = document.getElementById('save-btn');
  dom.editorBody = document.getElementById('editor-body');
}

function bindEvents() {
  dom.bannerClose.addEventListener('click', hideBanner);
  dom.openBtn.addEventListener('click', () => openPath(dom.pathInput.value));
  dom.pathInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      openPath(dom.pathInput.value);
    }
  });
  dom.reloadBtn.addEventListener('click', () => {
    if (state.path) openPath(state.path);
  });
  dom.quickSelect.addEventListener('change', () => {
    if (dom.quickSelect.value) openPath(dom.quickSelect.value);
  });
  dom.tabs.forEach((button) => {
    button.addEventListener('click', () => setTab(button.dataset.tab));
  });
  dom.revertBtn.addEventListener('click', revertChanges);
  dom.saveBtn.addEventListener('click', saveChanges);
  dom.copyBtn.addEventListener('click', copySelectedSlot);
  dom.copySource.addEventListener('change', updateCopyControls);
  dom.copyTarget.addEventListener('change', updateCopyControls);
  window.addEventListener('beforeunload', (event) => {
    if (state.dirty) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[character]));
}

function hex2(value) {
  return value.toString(16).toUpperCase().padStart(2, '0');
}

function hex4(value) {
  return value.toString(16).toUpperCase().padStart(4, '0');
}

function fmtInt(value) {
  return Number(value).toLocaleString('en-US');
}

function showBanner(message, kind = 'info', autoHideMs = 0) {
  clearTimeout(bannerTimer);
  dom.banner.className = `banner ${kind}`;
  dom.bannerText.textContent = message;
  dom.banner.hidden = false;
  if (autoHideMs > 0) {
    bannerTimer = setTimeout(() => {
      dom.banner.hidden = true;
    }, autoHideMs);
  }
}

function hideBanner() {
  clearTimeout(bannerTimer);
  dom.banner.hidden = true;
}

function getSelectedSlot() {
  return state.slots.find((slot) => slot.index === state.selectedSlot && slot.active) || null;
}

function hasInvalidInputs() {
  return Boolean(dom.editorBody.querySelector('.invalid'));
}

function updateSaveControls() {
  const slot = getSelectedSlot();
  const editable = Boolean(slot && slot.model) && !state.busy;
  const invalid = hasInvalidInputs();

  dom.openBtn.disabled = state.busy || !state.config;
  dom.reloadBtn.disabled = state.busy || !state.path;
  dom.pathInput.disabled = state.busy;
  dom.quickSelect.disabled = state.busy || !state.hasQuickSaves;
  dom.saveBtn.disabled = !editable || !state.dirty || invalid;
  dom.revertBtn.disabled = !editable || !state.dirty;

  updateCopyControls();
  dom.dirtyIndicator.classList.remove('is-dirty', 'is-invalid');
  if (!editable) {
    dom.dirtyIndicator.textContent = state.slots.length ? 'No active slot selected' : 'No changes';
  } else if (invalid) {
    dom.dirtyIndicator.textContent = 'Fix highlighted fields';
    dom.dirtyIndicator.classList.add('is-invalid');
  } else if (state.dirty) {
    dom.dirtyIndicator.textContent = `Slot ${slot.index}: unsaved changes`;
    dom.dirtyIndicator.classList.add('is-dirty');
  } else {
    dom.dirtyIndicator.textContent = 'No changes';
  }
}

function markDirty() {
  state.dirty = true;
  updateSaveControls();
}

function populateCopyControls() {
  const previousSource = dom.copySource.value;
  const previousTarget = dom.copyTarget.value;
  const activeSlots = state.slots.filter((slot) => slot.active);
  dom.copySource.innerHTML = '';
  dom.copyTarget.innerHTML = '';
  if (!activeSlots.length) {
    const empty = document.createElement('option');
    empty.value = '';
    empty.textContent = 'No active slot';
    dom.copySource.append(empty);
    dom.copyTarget.append(empty.cloneNode(true));
    updateCopyControls();
    return;
  }
  for (const slot of activeSlots) {
    const option = document.createElement('option');
    option.value = String(slot.index);
    option.textContent = `Slot ${slot.index}`;
    dom.copySource.append(option);
  }
  const sourceValue = activeSlots.some((slot) => String(slot.index) === previousSource)
    ? previousSource
    : String(state.selectedSlot || activeSlots[0].index);
  dom.copySource.value = sourceValue;

  for (const slot of state.slots) {
    const option = document.createElement('option');
    option.value = String(slot.index);
    option.textContent = `Slot ${slot.index} (${slot.active ? 'active' : 'empty'})`;
    dom.copyTarget.append(option);
  }
  let targetValue = state.slots.some((slot) => String(slot.index) === previousTarget)
    ? previousTarget
    : String(state.slots.find((slot) => String(slot.index) !== sourceValue)?.index ?? sourceValue);
  if (targetValue === sourceValue) {
    targetValue = String(state.slots.find((slot) => String(slot.index) !== sourceValue)?.index ?? sourceValue);
  }
  dom.copyTarget.value = targetValue;
  updateCopyControls();
}

function updateCopyControls() {
  if (!dom.copySource || !dom.copyTarget || !dom.copyBtn || !dom.copyNote) return;
  const activeSlots = state.slots.filter((slot) => slot.active);
  const sourceValue = dom.copySource.value;
  const targetValue = dom.copyTarget.value;
  dom.copyBtn.disabled = state.busy || !state.path || !activeSlots.length || !sourceValue || !targetValue || sourceValue === targetValue;
  if (!state.path) {
    dom.copyNote.textContent = 'Open a save to copy slots.';
  } else if (!activeSlots.length) {
    dom.copyNote.textContent = 'No active slot can be copied.';
  } else if (state.dirty) {
    dom.copyNote.textContent = 'Save or revert unsaved changes before copying a slot.';
  } else if (sourceValue === targetValue) {
    dom.copyNote.textContent = 'Choose different source and target slots.';
  } else {
    const target = state.slots.find((slot) => slot.index === Number(targetValue));
    dom.copyNote.textContent = target && target.active
      ? `Target slot ${targetValue} is active; you will be asked to confirm overwriting it.`
      : 'Copies a slot in full, recalculates its checksum, and writes a backup first.';
  }
}

function setBusy(busy) {
  state.busy = busy;
  updateSaveControls();
}

function updateFileMeta() {
  if (!state.path) {
    dom.fileMeta.textContent = 'No file open.';
    return;
  }
  const hashText = state.hash ? `${state.hash.slice(0, 12)}...` : 'none';
  dom.fileMeta.textContent = `${state.path} | ${state.size} bytes (0x${state.size.toString(16).toUpperCase()}) | sha256 ${hashText}`;
}

async function postJson(url, payload) {
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch (error) {
    throw new Error(`Network error: ${error.message}`);
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    // Fall through to the HTTP status error below.
  }
  if (!response.ok || !data || data.ok === false) {
    throw new Error((data && data.error) || `Request failed (HTTP ${response.status}).`);
  }
  return data;
}

function populateQuickSaves(saves) {
  dom.quickSelect.innerHTML = '';
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = saves.length ? 'Choose a discovered .srm file...' : 'No .srm files found under artifacts/';
  dom.quickSelect.append(placeholder);
  for (const save of saves) {
    const option = document.createElement('option');
    option.value = save.path;
    option.textContent = `${save.path} (${save.size} bytes)`;
    dom.quickSelect.append(option);
  }
  state.hasQuickSaves = saves.length > 0;
}

function buildItemCatalog() {
  const names = (state.config && state.config.names) || [];
  const entries = [];
  for (let id = 0; id <= 255; id += 1) {
    const entry = id < names.length ? names[id] : null;
    const empty = id === 255;
    const name = empty
      ? 'Empty (0xFF)'
      : (entry && (entry.en || entry.jp) ? (entry.en || entry.jp) : '(unnamed)');
    entries.push({
      id,
      label: `${id} - ${name}`,
      jp: empty ? 'Inventory empty marker' : (entry && entry.jp ? entry.jp : ''),
      category: empty ? 'empty' : ((entry && entry.category) || 'locations'),
      search: `${id} ${entry && entry.en ? entry.en : ''} ${entry && entry.jp ? entry.jp : ''}`.toLowerCase()
    });
  }
  state.itemEntries = entries;
}

function buildCategoryOptionsHtml() {
  const categories = (state.config && state.config.itemCategories) || [];
  const parts = ['<option value="all">All categories</option>'];
  for (const category of categories) {
    parts.push(`<option value="${escapeHtml(category.id)}">${escapeHtml(category.label)}</option>`);
  }
  return parts.join('');
}

function decodeName(codes) {
  const glyphs = state.config && state.config.glyphs;
  if (!glyphs) return '';
  const parts = [];
  let index = 0;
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

function updateTabs() {
  dom.tabs.forEach((button) => {
    const active = button.dataset.tab === state.tab;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
  });
}

function clampMember(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(5, Math.trunc(number)));
}

function applyOpened(data, options = {}) {
  state.path = data.path;
  state.hash = data.hash;
  state.size = data.size;
  state.slots = data.slots;
  state.snapshot = JSON.parse(JSON.stringify(data.slots));
  state.dirty = false;
  dom.pathInput.value = data.path;
  dom.slotsSection.hidden = false;

  const requestedSlot = options.slotNumber
    ? data.slots.find((slot) => slot.index === options.slotNumber && slot.active)
    : null;
  const activeSlot = requestedSlot || data.slots.find((slot) => slot.active) || null;
  state.selectedSlot = activeSlot ? activeSlot.index : 0;
  state.selectedMember = activeSlot && options.member !== undefined ? clampMember(options.member) : 0;
  state.selectedMagicMember = activeSlot && options.magicMember !== undefined ? clampMember(options.magicMember) : 0;
  state.tab = activeSlot && TABS.includes(options.tab) ? options.tab : 'party';

  dom.quickSelect.value = '';
  updateFileMeta();
  renderSlots();
  renderEditor();
  updateSaveControls();
}

async function openPath(inputPath, options = {}) {
  if (state.busy) return;
  const requested = (inputPath || '').trim();
  if (!requested) {
    showBanner('Enter a .srm file path first.', 'error');
    return;
  }
  if (!options.force && state.dirty && !window.confirm('Discard unsaved changes and open this file?')) {
    return;
  }
  setBusy(true);
  try {
    const data = await postJson('/api/open', { path: requested });
    applyOpened(data);
    const activeCount = data.slots.filter((slot) => slot.active).length;
    showBanner(`Opened ${data.path} (${activeCount} active slot${activeCount === 1 ? '' : 's'}).`, 'success', 5000);
  } catch (error) {
    showBanner(error.message, 'error');
  } finally {
    setBusy(false);
  }
}

function storeSlotSnapshot(index) {
  if (!state.snapshot) return;
  const snapshotSlot = state.snapshot.find((slot) => slot.index === index);
  const liveIndex = state.slots.findIndex((slot) => slot.index === index);
  if (snapshotSlot && liveIndex >= 0) {
    state.slots[liveIndex] = JSON.parse(JSON.stringify(snapshotSlot));
  }
}

function selectSlot(index) {
  if (state.busy || index === state.selectedSlot) return;
  const target = state.slots.find((slot) => slot.index === index);
  if (!target || !target.active) return;
  if (state.dirty) {
    if (!window.confirm(`Discard unsaved changes in slot ${state.selectedSlot}?`)) return;
    storeSlotSnapshot(state.selectedSlot);
    state.dirty = false;
  }
  state.selectedSlot = index;
  state.selectedMember = 0;
  state.selectedMagicMember = 0;
  renderSlots();
  renderEditor();
  updateSaveControls();
}

function setTab(tab) {
  if (!TABS.includes(tab) || state.tab === tab) return;
  state.tab = tab;
  renderEditor();
  updateSaveControls();
}

function revertChanges() {
  if (state.busy || !state.dirty) return;
  storeSlotSnapshot(state.selectedSlot);
  state.dirty = false;
  renderSlots();
  renderEditor();
  updateSaveControls();
  showBanner('Reverted unsaved changes in the selected slot.', 'info', 4000);
}

async function saveChanges() {
  if (state.busy) return;
  const slot = getSelectedSlot();
  if (!slot || !slot.model) {
    showBanner('Select an active save slot first.', 'error');
    return;
  }
  if (hasInvalidInputs()) {
    showBanner('Some fields are invalid (highlighted in red). Fix them before saving.', 'error');
    return;
  }
  if (!state.dirty) return;
  const keep = {
    slotNumber: slot.index,
    tab: state.tab,
    member: state.selectedMember,
    magicMember: state.selectedMagicMember
  };
  setBusy(true);
  try {
    const result = await postJson('/api/save', {
      path: state.path,
      hash: state.hash,
      slotNumber: slot.index,
      model: slot.model
    });
    applyOpened(result, keep);
    const checksum = result.checksumAfter;
    const checksumText = checksum && checksum.ok
      ? `checksum 0x${hex4(checksum.computed)} verified`
      : 'checksum verification failed';
    showBanner(`Saved slot ${result.slotNumber} to ${result.path}. Backup: ${result.backupPath} (${checksumText}).`, 'success');
  } catch (error) {
    showBanner(error.message, 'error');
  } finally {
    setBusy(false);
  }
}

async function copySelectedSlot() {
  if (state.busy) return;
  if (!state.path) {
    showBanner('Open a save file first.', 'error');
    return;
  }
  if (state.dirty) {
    showBanner('Save or revert unsaved changes before copying a slot.', 'error');
    return;
  }
  const sourceSlot = Number(dom.copySource.value);
  const targetSlot = Number(dom.copyTarget.value);
  if (!Number.isInteger(sourceSlot) || !Number.isInteger(targetSlot) || sourceSlot === targetSlot) {
    showBanner('Choose different source and target slots.', 'error');
    return;
  }
  const target = state.slots.find((slot) => slot.index === targetSlot);
  if (!target) return;
  if (target.active && !window.confirm(`Overwrite active slot ${targetSlot} with a copy of slot ${sourceSlot}?`)) {
    return;
  }
  const keep = {
    slotNumber: targetSlot,
    tab: state.tab,
    member: state.selectedMember,
    magicMember: state.selectedMagicMember
  };
  setBusy(true);
  try {
    const result = await postJson('/api/copy-slot', {
      path: state.path,
      hash: state.hash,
      sourceSlot,
      targetSlot,
      overwrite: target.active
    });
    applyOpened(result, keep);
    const checksum = result.checksumAfter;
    const checksumText = checksum && checksum.ok
      ? `checksum 0x${hex4(checksum.computed)} verified`
      : 'checksum verification failed';
    const repairText = result.sourceChecksum && !result.sourceChecksum.ok
      ? ' Source checksum was invalid and was repaired in the copied slot.'
      : '';
    const overwriteText = result.overwritten ? ` (overwrote active slot ${targetSlot})` : '';
    showBanner(`Copied slot ${sourceSlot} to slot ${targetSlot}${overwriteText} in ${result.path}. Backup: ${result.backupPath} (${checksumText}).${repairText}`, 'success');
  } catch (error) {
    showBanner(error.message, 'error');
  } finally {
    setBusy(false);
  }
}

function renderSlots() {
  dom.slotList.innerHTML = '';
  for (const slot of state.slots) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'slot-card';
    if (slot.index === state.selectedSlot) button.classList.add('selected');
    if (!slot.active) button.classList.add('empty');
    button.disabled = !slot.active;
    button.append(el('span', 'slot-title', `Slot ${slot.index}`));

    if (slot.active) {
      const checksum = slot.checksum;
      button.append(el('span', `slot-status ${checksum.ok ? 'ok' : 'warn'}`, checksum.ok ? 'Checksum OK' : 'Checksum mismatch'));
      if (slot.model) {
        const world = slot.model.world;
        button.append(el('span', 'slot-detail', `Gold ${fmtInt(world.gold)} | Event ${world.eventRank} | Map ${world.mapId}`));
      }
      button.append(el('span', 'slot-detail', checksum.ok
        ? `Stored ${'0x' + hex4(checksum.stored)} = computed ${'0x' + hex4(checksum.computed)}`
        : `Stored ${'0x' + hex4(checksum.stored)}, computed ${'0x' + hex4(checksum.computed)} (fixed on save)`));
      button.addEventListener('click', () => selectSlot(slot.index));
    } else {
      button.append(el('span', 'slot-status empty', 'Empty'));
      button.append(el('span', 'slot-detail', 'Missing CD CD marker at +0x9FE'));
    }
    dom.slotList.append(button);
  }
  dom.noSlotsNote.hidden = state.slots.some((slot) => slot.active);
  populateCopyControls();
}

function renderEditor() {
  updateTabs();
  const slot = getSelectedSlot();
  if (!slot || !slot.model) {
    dom.editorSection.hidden = true;
    dom.editorBody.innerHTML = '';
    return;
  }
  dom.editorSection.hidden = false;
  dom.editorBody.innerHTML = '';
  dom.editorBody.append(buildSlotSummary(slot));

  const container = el('div', 'editor-content');
  container.style.display = 'flex';
  container.style.flexDirection = 'column';
  container.style.gap = '0.9rem';
  if (state.tab === 'party') renderParty(container, slot);
  else if (state.tab === 'magic') renderMagic(container, slot);
  else if (state.tab === 'inventory') renderInventory(container, slot);
  else renderWorld(container, slot);
  dom.editorBody.append(container);
}

function buildSlotSummary(slot) {
  const summary = el('div', 'slot-summary');
  const slotBase = (slot.index - 1) * SLOT_SIZE;
  const left = el('span', null, `Editing slot ${slot.index} | slot base 0x${hex4(slotBase)}`);
  const checksum = slot.checksum;
  const middle = el('span', null, `checksum stored 0x${hex4(checksum.stored)} / computed 0x${hex4(checksum.computed)}`);
  const pill = el('span', `pill ${checksum.ok ? 'ok' : 'warn'}`, checksum.ok ? 'Checksum OK' : 'Checksum mismatch - recalculated on save');
  summary.append(left, middle, pill);
  return summary;
}

function editorCard(title, description) {
  const card = el('section', 'editor-card');
  const head = el('div', 'card-head');
  head.append(el('h3', null, title));
  if (description) head.append(el('p', 'card-desc', description));
  card.append(head);
  return card;
}

function numberInput({ value, min, max, onChange, ariaLabel, title }) {
  const input = document.createElement('input');
  input.type = 'number';
  input.min = String(min);
  input.max = String(max);
  input.step = '1';
  input.value = String(value);
  input.inputMode = 'numeric';
  if (ariaLabel) input.setAttribute('aria-label', ariaLabel);
  if (title) input.title = title;
  input.addEventListener('input', () => {
    const number = Number(input.value);
    const valid = input.value.trim() !== '' && Number.isInteger(number) && number >= min && number <= max;
    input.classList.toggle('invalid', !valid);
    if (valid) {
      onChange(number);
      markDirty();
    }
    updateSaveControls();
  });
  return input;
}

function numberField({ label, value, min, max, onChange, hint }) {
  const wrap = el('label', 'field');
  wrap.append(el('span', null, label));
  wrap.append(numberInput({ value, min, max, onChange, ariaLabel: label }));
  if (hint) wrap.append(el('small', null, hint));
  return wrap;
}

function createSelect(optionsHtml, value, onChange, ariaLabel) {
  const select = document.createElement('select');
  select.innerHTML = optionsHtml;
  select.value = String(value);
  if (select.value !== String(value)) {
    const fallback = document.createElement('option');
    fallback.value = String(value);
    fallback.textContent = `${value} (custom)`;
    select.append(fallback);
    select.value = String(value);
  }
  if (ariaLabel) select.setAttribute('aria-label', ariaLabel);
  select.addEventListener('change', () => {
    onChange(Number(select.value));
    markDirty();
  });
  return select;
}

function createItemPicker({ value, onChange, ariaLabel }) {
  const wrap = el('div', 'item-picker');
  const controls = el('div', 'item-picker-controls');
  const search = document.createElement('input');
  search.type = 'search';
  search.placeholder = 'Search item or ID';
  search.autocomplete = 'off';
  search.spellcheck = false;
  search.title = 'Filter by English name, Japanese name, or item ID';
  search.setAttribute('aria-label', `${ariaLabel} search`);
  const category = document.createElement('select');
  category.className = 'item-picker-category';
  category.innerHTML = state.itemCategoryOptionsHtml;
  category.value = 'all';
  category.title = 'Filter by item category';
  category.setAttribute('aria-label', `${ariaLabel} category`);
  const count = el('span', 'item-picker-count');
  controls.append(search, category, count);
  const select = document.createElement('select');
  select.className = 'item-picker-select';
  select.setAttribute('aria-label', ariaLabel);
  wrap.append(controls, select);

  let currentValue = value;
  const applyFilter = () => {
    const tokens = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const selectedCategory = category.value;
    const matches = state.itemEntries.filter((entry) => {
      if (selectedCategory !== 'all' && entry.category !== selectedCategory) return false;
      return tokens.every((token) => entry.search.includes(token));
    });
    const options = [];
    const current = state.itemEntries.find((entry) => entry.id === currentValue);
    if (current && !matches.some((entry) => entry.id === currentValue)) {
      options.push(`<option value="${current.id}" title="${escapeHtml(current.jp)}">${escapeHtml(current.label)} (current)</option>`);
    }
    for (const entry of matches) {
      options.push(`<option value="${entry.id}" title="${escapeHtml(entry.jp)}">${escapeHtml(entry.label)}</option>`);
    }
    if (!options.length) {
      options.push(`<option value="${currentValue}">${currentValue} (current)</option>`);
    }
    select.innerHTML = options.join('');
    select.value = String(currentValue);
    count.textContent = matches.length
      ? `${matches.length} match${matches.length === 1 ? '' : 'es'}`
      : 'No matches';
  };
  search.addEventListener('input', applyFilter);
  category.addEventListener('change', applyFilter);
  select.addEventListener('change', () => {
    currentValue = Number(select.value);
    onChange(currentValue);
    markDirty();
  });
  applyFilter();
  if (select.value !== String(currentValue)) {
    const fallback = document.createElement('option');
    fallback.value = String(currentValue);
    fallback.textContent = `${currentValue} (custom)`;
    select.append(fallback);
    select.value = String(currentValue);
  }
  return wrap;
}

function itemField({ label, value, onChange, hint, ariaLabel }) {
  const wrap = el('div', 'field');
  wrap.append(el('span', null, label));
  wrap.append(createItemPicker({ value, onChange, ariaLabel: ariaLabel || label }));
  if (hint) wrap.append(el('small', null, hint));
  return wrap;
}

function buildMemberSelector(selectedIndex, onSelect, slot) {
  const wrap = el('div', 'member-selector');
  slot.model.party.forEach((member, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `member-btn${index === selectedIndex ? ' active' : ''}`;
    button.append(el('span', 'member-num', `#${index + 1}`));
    const decoded = decodeName(member.name);
    button.append(el('span', 'member-name', decoded || '(blank)'));
    button.title = `Character record ${index} at slot+0x${hex4(index * 0x4C)}`;
    button.addEventListener('click', () => {
      if (state.busy || index === selectedIndex) return;
      onSelect(index);
    });
    wrap.append(button);
  });
  return wrap;
}

function renderParty(container, slot) {
  container.append(buildMemberSelector(state.selectedMember, (index) => {
    state.selectedMember = index;
    renderEditor();
  }, slot));

  const member = slot.model.party[state.selectedMember];
  const recordOffset = state.selectedMember * 0x4C;
  const card = editorCard(
    `Character ${state.selectedMember + 1}`,
    `Packed record ${state.selectedMember} at slot+0x${hex4(recordOffset)} (0x4C bytes). Uses the field mapping recovered from rmsg_v122 and RUNBOOK 5.13.`
  );

  const nameBlock = el('div', 'form-block');
  nameBlock.append(el('h4', null, 'Name codes (record +0x00..0x07)'));
  const nameRow = el('div', 'name-editor');
  const preview = el('span', 'name-preview');
  const updatePreview = () => {
    preview.textContent = decodeName(member.name) || '(blank)';
  };
  member.name.forEach((code, index) => {
    const wrap = el('label', 'name-code');
    wrap.append(el('span', null, `Name ${index + 1}`));
    wrap.append(numberInput({
      value: code,
      min: 0,
      max: 255,
      ariaLabel: `Name code ${index + 1}`,
      title: `Name byte ${index} at record +0x${hex2(index)}`,
      onChange: (value) => {
        member.name[index] = value;
        updatePreview();
      }
    }));
    nameRow.append(wrap);
  });
  updatePreview();
  const previewRow = el('div', 'name-preview-row');
  previewRow.append(el('span', 'label', 'Decoded JP preview:'), preview);
  nameBlock.append(nameRow, previewRow);
  card.append(nameBlock);

  const vitalBlock = el('div', 'form-block');
  vitalBlock.append(el('h4', null, 'Vitals'));
  const vitals = el('div', 'field-grid');
  vitals.append(
    numberField({ label: 'HP', value: member.hp, min: 0, max: 65535, onChange: (value) => { member.hp = value; }, hint: 'record +0x0C, 16-bit LE' }),
    numberField({ label: 'Max HP', value: member.maxHp, min: 0, max: 65535, onChange: (value) => { member.maxHp = value; }, hint: 'record +0x0E, 16-bit LE' }),
    numberField({ label: 'WP', value: member.wp, min: 0, max: 255, onChange: (value) => { member.wp = value; }, hint: 'record +0x4B' }),
    numberField({ label: 'Max WP', value: member.maxWp, min: 0, max: 255, onChange: (value) => { member.maxWp = value; }, hint: 'record +0x4A' })
  );
  vitalBlock.append(vitals);
  card.append(vitalBlock);

  const statBlock = el('div', 'form-block');
  statBlock.append(el('h4', null, 'Stats (record +0x14..0x1B)'));
  const stats = el('div', 'field-grid');
  member.stats.forEach((value, index) => {
    stats.append(numberField({
      label: STAT_LABELS[index],
      value,
      min: 0,
      max: 255,
      onChange: (next) => { member.stats[index] = next; },
      hint: `record +0x${hex2(0x14 + index)}`
    }));
  });
  statBlock.append(stats);
  card.append(statBlock);

  const armorBlock = el('div', 'form-block');
  armorBlock.append(el('h4', null, 'Armor (even bytes of record +0x2C..0x38)'));
  const armor = el('div', 'field-grid picker-grid');
  ARMOR_LABELS.forEach((label, index) => {
    armor.append(itemField({
      label,
      value: member.armor[index],
      onChange: (next) => { member.armor[index] = next; },
      hint: `record +0x${hex2(ARMOR_OFFSETS[index])}`,
      ariaLabel: `${label} armor item`
    }));
  });
  armorBlock.append(armor);
  card.append(armorBlock);

  const weaponBlock = el('div', 'form-block');
  weaponBlock.append(el('h4', null, 'Weapons (record +0x3A..0x49, eight ID/uses pairs)'));
  const tableWrap = el('div', 'table-wrap');
  const table = el('table', 'weapons-table');
  const thead = document.createElement('thead');
  thead.innerHTML = '<tr><th>Slot</th><th>Weapon item</th><th>Uses / level (0-255)</th></tr>';
  const tbody = document.createElement('tbody');
  member.weapons.forEach((weapon, index) => {
    const row = document.createElement('tr');
    const labelCell = el('td');
    labelCell.append(el('div', null, `Weapon ${index + 1}`), el('div', 'slot-detail', `record +0x${hex2(0x3A + index * 2)}`));
    const itemCell = el('td');
    itemCell.append(createItemPicker({
      value: weapon.id,
      onChange: (value) => { weapon.id = value; },
      ariaLabel: `Weapon ${index + 1} item`
    }));
    const usesCell = el('td');
    usesCell.append(numberInput({
      value: weapon.uses,
      min: 0,
      max: 255,
      ariaLabel: `Weapon ${index + 1} uses or level`,
      onChange: (value) => { weapon.uses = value; }
    }));
    row.append(labelCell, itemCell, usesCell);
    tbody.append(row);
  });
  table.append(thead, tbody);
  tableWrap.append(table);
  weaponBlock.append(tableWrap);
  card.append(weaponBlock);

  container.append(card);
}

function renderMagic(container, slot) {
  container.append(buildMemberSelector(state.selectedMagicMember, (index) => {
    state.selectedMagicMember = index;
    renderEditor();
  }, slot));

  const member = slot.model.party[state.selectedMagicMember];
  const card = editorCard(
    `Magic - Character ${state.selectedMagicMember + 1}`,
    'Five packed columns at record +0x1C..+0x2A: current, max, and spell mask per column. Bit 7 of the current byte selects the second element in the pair. Each column stores one active element; the mask checkboxes use the verified order bit i = the i-th spell of the active element in name-table order.'
  );
  const tableWrap = el('div', 'table-wrap');
  const table = el('table', 'magic-table');
  const thead = document.createElement('thead');
  thead.innerHTML = '<tr><th>Column</th><th>Active element</th><th>Current (0-127)</th><th>Max (0-255)</th><th>Mask (0-255)</th><th>Spells (verified bit order)</th></tr>';
  const tbody = document.createElement('tbody');

  for (let column = 0; column < 5; column += 1) {
    const magic = member.magic[column];
    const firstElement = state.config.elements[column * 2];
    const secondElement = state.config.elements[column * 2 + 1];
    const row = el('tr');

    const columnCell = el('td');
    columnCell.append(el('div', null, `Column ${column + 1}`), el('div', 'slot-detail', `record +0x${hex2(0x1C + column)}`));

    const elementOptions = `<option value="0">${escapeHtml(firstElement.name)}</option><option value="1">${escapeHtml(secondElement.name)}</option>`;
    const elementCell = el('td');
    const spellCell = el('td');
    let maskInput = null;

    const updateCheckboxStates = () => {
      for (const checkbox of spellCell.querySelectorAll('input[type="checkbox"]')) {
        checkbox.checked = Boolean(magic.mask & (1 << Number(checkbox.dataset.bit)));
      }
    };
    const setMask = (nextMask) => {
      magic.mask = nextMask & 0xFF;
      if (maskInput) {
        maskInput.value = String(magic.mask);
        maskInput.classList.remove('invalid');
      }
      updateCheckboxStates();
      markDirty();
      updateSaveControls();
    };
    const buildSpellChecks = (elementInfo) => {
      spellCell.innerHTML = '';
      const head = el('div', 'spell-list-head');
      head.append(el('span', 'spell-list-title', `${elementInfo.name} spells`));
      const actions = el('span', 'spell-check-actions');
      const allButton = el('button', 'mini-btn', 'All');
      allButton.type = 'button';
      allButton.title = 'Check all eight spells (mask 0xFF)';
      allButton.addEventListener('click', () => setMask(0xFF));
      const noneButton = el('button', 'mini-btn', 'None');
      noneButton.type = 'button';
      noneButton.title = 'Clear all eight spells (mask 0x00)';
      noneButton.addEventListener('click', () => setMask(0));
      actions.append(allButton, noneButton);
      head.append(actions);
      const list = el('div', 'spell-checks');
      for (const spell of elementInfo.spells) {
        const label = el('label', 'spell-check');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.dataset.bit = String(spell.bit);
        checkbox.checked = Boolean(magic.mask & spell.bitMask);
        checkbox.setAttribute('aria-label', `${elementInfo.name} bit ${spell.bit}: ${spell.name}`);
        checkbox.addEventListener('change', () => {
          let nextMask = 0;
          for (const box of spellCell.querySelectorAll('input[type="checkbox"]')) {
            if (box.checked) nextMask |= 1 << Number(box.dataset.bit);
          }
          setMask(nextMask);
        });
        label.title = `Bit ${spell.bit} (0x${hex2(spell.bitMask)}) = slot ${spell.id}${spell.jp ? ' | ' + spell.jp : ''}`;
        label.append(
          checkbox,
          el('span', 'spell-bit', `0x${hex2(spell.bitMask)}`),
          el('span', 'spell-name', spell.name)
        );
        list.append(label);
      }
      spellCell.append(head, list);
    };
    const updateSpells = () => {
      buildSpellChecks(magic.stored === 0 ? firstElement : secondElement);
    };

    elementCell.append(createSelect(elementOptions, magic.stored, (value) => {
      magic.stored = value;
      updateSpells();
    }, `Column ${column + 1} active element`));

    const currentCell = el('td');
    currentCell.append(numberInput({
      value: magic.current,
      min: 0,
      max: 127,
      ariaLabel: `Column ${column + 1} current level`,
      onChange: (value) => { magic.current = value; }
    }));
    const maxCell = el('td');
    maxCell.append(numberInput({
      value: magic.max,
      min: 0,
      max: 255,
      ariaLabel: `Column ${column + 1} max level`,
      onChange: (value) => { magic.max = value; }
    }));
    const maskCell = el('td');
    maskInput = numberInput({
      value: magic.mask,
      min: 0,
      max: 255,
      ariaLabel: `Column ${column + 1} spell mask`,
      onChange: (value) => {
        magic.mask = value;
        updateCheckboxStates();
      }
    });
    maskInput.title = 'Raw mask byte; kept in sync with the spell checkboxes';
    maskCell.append(maskInput);
    updateSpells();

    row.append(columnCell, elementCell, currentCell, maxCell, maskCell, spellCell);
    tbody.append(row);
  }

  table.append(thead, tbody);
  tableWrap.append(table);
  card.append(tableWrap);
  card.append(el('p', 'hint-text', 'Mask 0xFF = all eight spells. The numeric mask and checkboxes stay in sync. The verified order is bit i (0x01 = bit 0) = the i-th spell in the active element\'s list; switching the active element reuses the same mask byte for its paired element.'));
  container.append(card);
}

function renderInventory(container, slot) {
  const card = editorCard(
    'Party inventory',
    '62 two-byte slots at slot+0x81D..0x898: item ID then quantity. Item ID 255 (0xFF) is the empty marker. Inventory slots are static; the game skips empty entries when drawing.'
  );
  const scroll = el('div', 'inventory-scroll');
  const table = el('table', 'inventory-table');
  const thead = document.createElement('thead');
  thead.innerHTML = '<tr><th>Slot</th><th>Slot offset</th><th>Item</th><th>Qty (0-255)</th></tr>';
  const tbody = document.createElement('tbody');

  slot.model.inventory.forEach((item, index) => {
    const row = document.createElement('tr');
    row.append(el('td', 'slot-number', String(index + 1)));
    row.append(el('td', 'offset', `0x${hex4(0x81D + index * 2)}`));
    const itemCell = el('td');
    itemCell.append(createItemPicker({
      value: item.id,
      onChange: (value) => { item.id = value; },
      ariaLabel: `Inventory slot ${index + 1} item`
    }));
    row.append(itemCell);
    const qtyCell = el('td');
    qtyCell.append(numberInput({
      value: item.qty,
      min: 0,
      max: 255,
      ariaLabel: `Inventory slot ${index + 1} quantity`,
      onChange: (value) => { item.qty = value; }
    }));
    row.append(qtyCell);
    tbody.append(row);
  });

  table.append(thead, tbody);
  scroll.append(table);
  card.append(scroll);
  container.append(card);
}

function configList(key) {
  return state.config && Array.isArray(state.config[key]) ? state.config[key] : [];
}

function buildRegionUnlockBlock(world) {
  const block = el('div', 'form-block bit-section');
  block.append(el('h4', null, 'Unlocked world maps (slot+0x89D, $7E:109D-$109E)'));
  const defs = configList('regionBits');
  const presets = configList('regionPresets');
  const toolbar = el('div', 'bit-toolbar');
  const rawWrap = el('label', 'bit-value-field');
  rawWrap.append(el('span', null, 'Word (0-65535)'));
  const boxes = [];
  const summary = el('div', 'bit-summary');
  let rawInput = null;

  const syncChecks = () => {
    for (const entry of boxes) {
      entry.box.checked = Boolean(world.regionUnlocked & entry.definition.mask);
    }
    const names = defs
      .filter((definition) => world.regionUnlocked & definition.mask)
      .map((definition) => definition.name);
    summary.textContent = names.length ? `Unlocked: ${names.join(', ')}` : 'Unlocked: none';
  };
  const apply = (value, { syncInput = true, dirty = true } = {}) => {
    world.regionUnlocked = value & 0xFFFF;
    if (syncInput && rawInput) {
      rawInput.value = String(world.regionUnlocked);
      rawInput.classList.remove('invalid');
    }
    syncChecks();
    if (dirty) {
      markDirty();
      updateSaveControls();
    }
  };

  rawInput = numberInput({
    value: world.regionUnlocked,
    min: 0,
    max: 65535,
    ariaLabel: 'Region unlock word',
    onChange: (value) => apply(value, { syncInput: false })
  });
  rawInput.title = 'Raw 16-bit region unlock word; kept in sync with the checkboxes';
  rawWrap.append(rawInput);
  toolbar.append(rawWrap);

  if (presets.length) {
    const presetRow = el('div', 'preset-row');
    for (const preset of presets) {
      const button = el('button', 'mini-btn', preset.name);
      button.type = 'button';
      button.title = preset.description || preset.name;
      button.setAttribute('aria-label', `Apply ${preset.name} preset to region unlocks`);
      button.addEventListener('click', () => apply(preset.value));
      presetRow.append(button);
    }
    toolbar.append(presetRow);
  }
  block.append(toolbar);

  const grid = el('div', 'spell-checks region-bits');
  for (const definition of defs) {
    const label = el('label', 'spell-check bit-check');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.dataset.bit = String(definition.bit);
    checkbox.dataset.mask = `0x${hex4(definition.mask)}`;
    checkbox.setAttribute('aria-label', `Region bit ${definition.bit} (0x${hex4(definition.mask)}): ${definition.name}`);
    checkbox.checked = Boolean(world.regionUnlocked & definition.mask);
    checkbox.addEventListener('change', () => {
      let next = 0;
      for (const entry of boxes) {
        if (entry.box.checked) next |= entry.definition.mask;
      }
      apply(next);
    });
    const title = `Bit ${definition.bit} (0x${hex4(definition.mask)}) = ${definition.name}` +
      (definition.note ? ` | ${definition.note}` : '');
    label.title = title;
    label.append(
      checkbox,
      el('span', 'spell-bit', `0x${hex4(definition.mask)}`),
      el('span', 'spell-name', definition.name)
    );
    grid.append(label);
    boxes.push({ box: checkbox, definition });
  }
  block.append(grid);
  block.append(summary);
  block.append(el('p', 'hint-text', 'One bit per world-map number; maps 5-7 are shared-record Ligau aliases, and bit 10 is the fake Ligau map excluded by the safe-maps preset. The raw word stays synchronized with the checkboxes.'));
  syncChecks();
  return block;
}

function buildAreaConditionBlock(world) {
  const block = el('div', 'form-block bit-section');
  block.append(el('h4', null, 'Location / area unlock bits (slot+0x89F..0x8A8, $7E:109F-$10A8)'));
  const defs = configList('areaConditionBytes');
  const presets = configList('areaConditionPresets');
  block.append(el('p', 'hint-text', 'Ten country-pair condition bytes. Each byte stores four bits for an even country id in the high nibble and four for the following odd id in the low nibble. Broken bits are marked and warn when enabled.'));
  const controls = [];

  const applyByte = (index, value, { syncInput = true, dirty = true } = {}) => {
    const control = controls[index];
    if (!control) return;
    const byteValue = value & 0xFF;
    world.areaConditions[index] = byteValue;
    if (syncInput && control.input) {
      control.input.value = String(byteValue);
      control.input.classList.remove('invalid');
    }
    for (const entry of control.boxes) {
      entry.box.checked = Boolean(byteValue & entry.definition.mask);
      if (entry.label) entry.label.classList.toggle('is-checked', entry.box.checked);
    }
    control.warningWrap.innerHTML = '';
    const activeWarnings = control.definition.bits.filter((entry) => entry.broken && (byteValue & entry.mask));
    for (const entry of activeWarnings) {
      control.warningWrap.append(el('p', 'area-warning-text', `${entry.name}: ${entry.warning}`));
    }
    control.warningWrap.hidden = activeWarnings.length === 0;
    if (dirty) {
      markDirty();
      updateSaveControls();
    }
  };

  if (presets.length) {
    const toolbar = el('div', 'bit-toolbar');
    const presetRow = el('div', 'preset-row');
    for (const preset of presets) {
      const button = el('button', 'mini-btn', preset.name);
      button.type = 'button';
      button.title = preset.description || preset.name;
      button.setAttribute('aria-label', `Apply ${preset.name} preset to area conditions`);
      button.addEventListener('click', () => {
        for (const definition of defs) {
          applyByte(definition.index, preset.values[definition.index], { syncInput: true, dirty: false });
        }
        markDirty();
        updateSaveControls();
      });
      presetRow.append(button);
    }
    toolbar.append(presetRow);
    block.append(toolbar);
  }

  for (const definition of defs) {
    const card = el('div', 'area-byte-card');
    const head = el('div', 'bit-list-head');
    const heading = el('div');
    heading.append(
      el('span', 'bit-list-title', `0x${hex4(definition.wram)} (slot+0x${hex4(definition.offset)}) - ${definition.name}`),
      el('span', 'bit-ids', `country ids ${definition.ids} | low nibble = odd id, high nibble = even id`)
    );
    const rawInput = numberInput({
      value: world.areaConditions[definition.index],
      min: 0,
      max: 255,
      ariaLabel: `Area condition byte 0x${hex4(definition.wram)}`,
      onChange: (value) => applyByte(definition.index, value, { syncInput: false })
    });
    rawInput.title = 'Raw area-condition byte; kept in sync with the checkboxes';
    const rawWrap = el('label', 'bit-value-field');
    rawWrap.append(el('span', null, 'Byte (0-255)'), rawInput);
    head.append(heading, rawWrap);
    card.append(head);

    const control = {
      definition,
      input: rawInput,
      boxes: [],
      warningWrap: el('div', 'area-warnings')
    };
    controls[definition.index] = control;

    const grid = el('div', 'spell-checks area-bits');
    for (const bitDefinition of definition.bits) {
      const classes = ['spell-check', 'bit-check', 'area-check'];
      if (bitDefinition.broken) classes.push('broken');
      if (bitDefinition.empty) classes.push('empty');
      const label = el('label', classes.join(' '));
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.dataset.area = String(definition.index);
      checkbox.dataset.bit = String(bitDefinition.bit);
      checkbox.dataset.mask = `0x${hex2(bitDefinition.mask)}`;
      checkbox.setAttribute('aria-label', `0x${hex4(definition.wram)} bit ${bitDefinition.bit} (0x${hex2(bitDefinition.mask)}): ${bitDefinition.name}`);
      checkbox.checked = Boolean(world.areaConditions[definition.index] & bitDefinition.mask);
      checkbox.addEventListener('change', () => {
        let next = 0;
        for (const entry of control.boxes) {
          if (entry.box.checked) next |= entry.definition.mask;
        }
        applyByte(definition.index, next);
      });
      label.title = `Bit ${bitDefinition.bit} (0x${hex2(bitDefinition.mask)}) = ${bitDefinition.name}` +
        (bitDefinition.broken ? ` | ${bitDefinition.warning}` : '') +
        (bitDefinition.empty ? ' | Unused/empty slot in the documented tables.' : '');
      label.append(
        checkbox,
        el('span', 'spell-bit', `0x${hex2(bitDefinition.mask)}`),
        el('span', 'spell-name', bitDefinition.name)
      );
      if (bitDefinition.broken) label.append(el('span', 'bit-flag broken-flag', 'broken'));
      else if (bitDefinition.empty) label.append(el('span', 'bit-flag empty-flag', 'empty'));
      label.classList.toggle('is-checked', checkbox.checked);
      grid.append(label);
      control.boxes.push({ box: checkbox, definition: bitDefinition, label });
    }
    card.append(grid, control.warningWrap);
    control.warningWrap.hidden = true;
    block.append(card);
    applyByte(definition.index, world.areaConditions[definition.index], { syncInput: true, dirty: false });
  }

  block.append(el('p', 'hint-text', 'Safe-areas preset uses the corrected values from RUNBOOK 5.23: Doradol ($10A0 bit 0x40), Iron Rock ($10A6 bit 0x20) and Kant Isle ($10A7 bit 0x10) are left clear because those bits dispatch to broken or hidden behavior.'));
  return block;
}

function renderWorld(container, slot) {
  const world = slot.model.world;
  const card = editorCard(
    'World, formation, and flags',
    'Global block at slot+0x800..0x9FB (copied verbatim from $7E:1000-$11FB). Only the fields below are changed; other bytes in the block are preserved. The checksum at +0x9FC and CD CD marker at +0x9FE are written automatically on save.'
  );

  const formationBlock = el('div', 'form-block');
  formationBlock.append(el('h4', null, 'Formation cells (slot+0x800..0x805)'));
  const formationGrid = el('div', 'field-grid compact');
  world.formation.forEach((value, index) => {
    formationGrid.append(numberField({
      label: `Member ${index + 1} cell`,
      value,
      min: 0,
      max: 15,
      onChange: (next) => { world.formation[index] = next; },
      hint: `slot+0x${hex2(0x800 + index)}`
    }));
  });
  formationBlock.append(formationGrid, el('p', 'hint-text', 'Four-bit cell values; observed values are 0-8 on the 3x3 formation grid.'));
  card.append(formationBlock);

  const positionBlock = el('div', 'form-block');
  positionBlock.append(el('h4', null, 'Money and position'));
  const positionGrid = el('div', 'field-grid');
  positionGrid.append(
    numberField({ label: 'Gold', value: world.gold, min: 0, max: 65535, onChange: (next) => { world.gold = next; }, hint: 'slot+0x806, 16-bit LE' }),
    numberField({ label: 'Jewels', value: world.jewels, min: 0, max: 255, onChange: (next) => { world.jewels = next; }, hint: 'slot+0x808' }),
    numberField({ label: 'Map ID', value: world.mapId, min: 0, max: 255, onChange: (next) => { world.mapId = next; }, hint: 'slot+0x809 (low byte of the $1009/$100A field-map word; kind at +0x80A preserved)' }),
    numberField({ label: 'Coordinate X', value: world.coordX, min: 0, max: 255, onChange: (next) => { world.coordX = next; }, hint: 'slot+0x80B (left/right)' }),
    numberField({ label: 'Coordinate Y', value: world.coordY, min: 0, max: 255, onChange: (next) => { world.coordY = next; }, hint: 'slot+0x80C (up/down)' })
  );
  positionBlock.append(positionGrid);
  card.append(positionBlock);

  card.append(buildRegionUnlockBlock(world));
  card.append(buildAreaConditionBlock(world));

  const flagBlock = el('div', 'form-block');
  flagBlock.append(el('h4', null, 'Event rank and movement'));
  const flagGrid = el('div', 'field-grid');
  flagGrid.append(
    numberField({ label: 'Event rank', value: world.eventRank, min: 0, max: 65535, onChange: (next) => { world.eventRank = next; }, hint: 'slot+0x925, 16-bit LE' }),
    numberField({ label: 'Facing', value: world.facing, min: 0, max: 3, onChange: (next) => { world.facing = next; }, hint: 'slot+0x9A0 bits 4-5' }),
    numberField({ label: 'Speed', value: world.speed, min: 0, max: 15, onChange: (next) => { world.speed = next; }, hint: 'slot+0x9A0 bits 0-3' })
  );
  flagBlock.append(flagGrid);
  card.append(flagBlock);

  container.append(card);
}

async function init() {
  cacheDom();
  bindEvents();
  try {
    const response = await fetch('/api/config', { cache: 'no-store' });
    let data = null;
    try {
      data = await response.json();
    } catch {
      // Handled by the status check below.
    }
    if (!response.ok || !data || data.ok !== true) {
      throw new Error((data && data.error) || `Could not load configuration (HTTP ${response.status}).`);
    }
    state.config = data;
    buildItemCatalog();
    state.itemCategoryOptionsHtml = buildCategoryOptionsHtml();
    populateQuickSaves(data.quickSaves || []);
  } catch (error) {
    showBanner(`Startup error: ${error.message}`, 'error');
  }
  updateFileMeta();
  updateSaveControls();
}

init();

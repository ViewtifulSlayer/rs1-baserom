const STAT_LABELS = [
  'Strength', 'Vitality', 'Dexterity', 'Agility',
  'Intelligence', 'Willpower', 'Compassion', 'Charisma'
];
const ARMOR_LABELS = ['Head', 'Body', 'Arms', 'Feet', 'Neck', 'Finger', 'Shield'];
const ARMOR_OFFSETS = [0x2C, 0x2E, 0x30, 0x32, 0x34, 0x36, 0x38];
const TABS = ['party', 'magic', 'inventory', 'world', 'templates', 'raw'];
const SLOT_SIZE = 0xA00;
const TEMPLATE_OFFSET = 0x1C8;
const TEMPLATE_BODY_SIZE = 0x44;
const TEMPLATE_COUNT = 23;
const THEME_STORAGE_KEY = 'rs1-save-editor-theme';
const SAVE_DIR_STORAGE_KEY = 'rs1-save-editor-save-dir';

const state = {
  config: null,
  itemEntries: [],
  itemCategoryOptionsHtml: '<option value="all">All categories</option>',
  hasQuickSaves: false,
  imported: false,
  importedName: '',
  importedBytesBase64: '',
  theme: 'light',
  path: '',
  hash: '',
  size: 0,
  slots: [],
  snapshot: null,
  selectedSlot: 0,
  selectedMember: 0,
  selectedMagicMember: 0,
  editingTemplate: null,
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
  dom.fileInput = document.getElementById('file-input');
  dom.browseBtn = document.getElementById('browse-btn');
  dom.openBtn = document.getElementById('open-btn');
  dom.reloadBtn = document.getElementById('reload-btn');
  dom.dropZone = document.getElementById('drop-zone');
  dom.themeToggle = document.getElementById('theme-toggle');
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
  dom.saveDialog = document.getElementById('save-dialog');
  dom.saveDialogForm = document.getElementById('save-dialog-form');
  dom.saveDialogPath = document.getElementById('save-dialog-path');
  dom.saveDialogError = document.getElementById('save-dialog-error');
  dom.saveDialogCancel = document.getElementById('save-dialog-cancel');
}

function bindEvents() {
  dom.bannerClose.addEventListener('click', hideBanner);
  dom.openBtn.addEventListener('click', () => openPath(dom.pathInput.value));
  dom.browseBtn.addEventListener('click', pickNativeFile);
  dom.fileInput.addEventListener('change', handleFileInputChange);
  dom.dropZone.addEventListener('click', pickNativeFile);
  dom.dropZone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      pickNativeFile();
    }
  });
  dom.themeToggle.addEventListener('click', toggleTheme);
  setupDropZone();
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
  dom.saveDialogForm.addEventListener('submit', (event) => {
    event.preventDefault();
    submitDroppedDestinationDialog();
  });
  dom.saveDialogCancel.addEventListener('click', () => closeDroppedDestinationDialog(null));
  dom.saveDialogPath.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeDroppedDestinationDialog(null);
    }
  });
  dom.saveDialog.addEventListener('click', (event) => {
    if (event.target === dom.saveDialog) closeDroppedDestinationDialog(null);
  });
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

function readStoredTheme() {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    return value === 'dark' || value === 'light' ? value : null;
  } catch {
    return null;
  }
}

function preferredTheme() {
  const stored = readStoredTheme();
  if (stored) return stored;
  try {
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // Fall back to the light palette when matchMedia is unavailable.
  }
  return 'light';
}

function applyTheme(theme) {
  const dark = theme === 'dark';
  state.theme = dark ? 'dark' : 'light';
  if (dark) document.documentElement.dataset.theme = 'dark';
  else delete document.documentElement.dataset.theme;
  if (dom.themeToggle) {
    const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
    dom.themeToggle.textContent = dark ? 'Light mode' : 'Dark mode';
    dom.themeToggle.setAttribute('aria-label', label);
    dom.themeToggle.setAttribute('aria-pressed', dark ? 'true' : 'false');
    dom.themeToggle.title = label;
  }
}

function toggleTheme() {
  const next = state.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Theme still applies for this page view when storage is unavailable.
  }
}

function initTheme() {
  applyTheme(preferredTheme());
}

function readStoredSaveDir() {
  try {
    const value = window.localStorage.getItem(SAVE_DIR_STORAGE_KEY);
    return typeof value === 'string' ? value.trim() : '';
  } catch {
    return '';
  }
}

function folderFromSavePath(filePath) {
  const cleaned = typeof filePath === 'string' ? filePath.trim() : '';
  const slash = Math.max(cleaned.lastIndexOf('/'), cleaned.lastIndexOf('\\'));
  if (slash < 0) return '';
  return cleaned.slice(0, slash + 1);
}

function rememberSaveDir(destination) {
  const dir = folderFromSavePath(destination);
  if (!dir) return;
  try {
    window.localStorage.setItem(SAVE_DIR_STORAGE_KEY, dir);
  } catch {
    // Remembering the folder is a convenience; save still works when storage is unavailable.
  }
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x2000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return window.btoa(binary);
}

function dragHasFiles(event) {
  const transfer = event.dataTransfer;
  if (!transfer) return false;
  if (transfer.files && transfer.files.length > 0) return true;
  const types = transfer.types;
  if (!types) return false;
  if (typeof types.includes === 'function') return types.includes('Files');
  if (typeof types.contains === 'function') return types.contains('Files');
  return Array.from(types).includes('Files');
}

function setupDropZone() {
  const zone = dom.dropZone;
  if (!zone) return;
  let dragDepth = 0;
  const clearDrag = () => {
    dragDepth = 0;
    zone.classList.remove('drag-over');
  };
  window.addEventListener('dragenter', (event) => {
    if (!dragHasFiles(event)) return;
    event.preventDefault();
    dragDepth += 1;
    if (!state.busy && state.config) zone.classList.add('drag-over');
  });
  window.addEventListener('dragover', (event) => {
    if (!dragHasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    if (!state.busy && state.config) zone.classList.add('drag-over');
  });
  window.addEventListener('dragleave', () => {
    if (dragDepth === 0) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) zone.classList.remove('drag-over');
  });
  window.addEventListener('dragend', clearDrag);
  window.addEventListener('drop', (event) => {
    if (!dragHasFiles(event)) return;
    event.preventDefault();
    clearDrag();
    if (state.busy) return;
    const files = event.dataTransfer && event.dataTransfer.files
      ? Array.from(event.dataTransfer.files)
      : [];
    if (files.length === 0) {
      showBanner('Drop a .srm save file.', 'error');
      return;
    }
    if (files.length > 1) {
      showBanner('Drop one .srm save file at a time.', 'error');
      return;
    }
    loadDroppedFile(files[0]);
  });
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
  dom.browseBtn.disabled = state.busy || !state.config;
  dom.dropZone.classList.toggle('is-disabled', state.busy || !state.config);
  dom.dropZone.setAttribute('aria-disabled', state.busy || !state.config ? 'true' : 'false');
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
  if (state.imported) {
    dom.copyNote.textContent = 'Save this in-memory file to a path before copying slots.';
  } else if (!state.path) {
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
  if (state.imported) {
    const hashText = state.hash ? `${state.hash.slice(0, 12)}...` : 'none';
    dom.fileMeta.textContent = `Unsaved ${state.importedName} (in memory; not yet saved) | ${state.size} bytes (0x${state.size.toString(16).toUpperCase()}) | sha256 ${hashText}`;
    return;
  }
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
  placeholder.textContent = saves.length ? 'Choose a discovered .srm file...' : 'No .srm files found under work/artifacts/';
  dom.quickSelect.append(placeholder);
  for (const save of saves) {
    const option = document.createElement('option');
    option.value = save.path;
    option.textContent = `${save.path} (${save.size} bytes)`;
    dom.quickSelect.append(option);
  }
  state.hasQuickSaves = saves.length > 0;
}

function characterList() {
  return state.config && Array.isArray(state.config.characters) ? state.config.characters : [];
}

function characterFor(id) {
  return characterList().find((entry) => entry.id === id) || null;
}

function characterOptionsHtml() {
  return characterList().map((entry) => {
    const name = entry.name || '(blank table slot)';
    const role = entry.role ? ` (${entry.role})` : '';
    return `<option value="${entry.id}">0x${hex2(entry.id)} - ${escapeHtml(name)}${escapeHtml(role)}</option>`;
  }).join('');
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
  state.imported = data.imported === true;
  state.path = state.imported ? '' : data.path;
  state.importedName = state.imported ? data.fileName : '';
  state.importedBytesBase64 = state.imported ? (options.importedBytesBase64 || '') : '';
  state.hash = data.hash;
  state.size = data.size;
  state.slots = data.slots;
  state.snapshot = JSON.parse(JSON.stringify(data.slots));
  state.dirty = false;
  dom.pathInput.value = state.imported ? data.fileName : data.path;
  dom.slotsSection.hidden = false;

  const requestedSlot = options.slotNumber
    ? data.slots.find((slot) => slot.index === options.slotNumber && slot.active)
    : null;
  const activeSlot = requestedSlot || data.slots.find((slot) => slot.active) || null;
  state.selectedSlot = activeSlot ? activeSlot.index : 0;
  state.selectedMember = activeSlot && options.member !== undefined ? clampMember(options.member) : 0;
  state.selectedMagicMember = activeSlot && options.magicMember !== undefined ? clampMember(options.magicMember) : 0;
  const templateOption = Number.isInteger(options.editingTemplate)
    && options.editingTemplate >= 0 && options.editingTemplate < TEMPLATE_COUNT
    ? options.editingTemplate : null;
  state.editingTemplate = activeSlot ? templateOption : null;
  state.tab = activeSlot && TABS.includes(options.tab) ? options.tab : 'party';

  dom.quickSelect.value = '';
  updateFileMeta();
  renderSlots();
  renderEditor();
  updateSaveControls();
}

async function loadPath(requested) {
  const data = await postJson('/api/open', { path: requested });
  applyOpened(data);
  const activeCount = data.slots.filter((slot) => slot.active).length;
  showBanner(`Opened ${data.path} (${activeCount} active slot${activeCount === 1 ? '' : 's'}).`, 'success', 5000);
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
    await loadPath(requested);
  } catch (error) {
    showBanner(error.message, 'error');
  } finally {
    setBusy(false);
  }
}

function pickNativeFile() {
  if (state.busy || !state.config) return;
  dom.fileInput.value = '';
  dom.fileInput.click();
}

function handleFileInputChange() {
  const files = dom.fileInput.files ? Array.from(dom.fileInput.files) : [];
  dom.fileInput.value = '';
  if (!files.length) return;
  loadDroppedFile(files[0]);
}

let saveDialogResolve = null;

function suggestDroppedDestination(fileName) {
  const configuredDir = state.config && typeof state.config.defaultSaveDir === 'string'
    ? state.config.defaultSaveDir.trim()
    : '';
  const dir = readStoredSaveDir() || configuredDir;
  if (!dir) return fileName;
  const separator = dir.includes('\\') ? '\\' : '/';
  return `${dir.replace(/[\\/]+$/, '')}${separator}${fileName}`;
}

function requestDroppedDestination(fileName) {
  return new Promise((resolve) => {
    saveDialogResolve = resolve;
    dom.saveDialogError.hidden = true;
    dom.saveDialogError.textContent = '';
    dom.saveDialogPath.value = suggestDroppedDestination(fileName);
    dom.saveDialog.hidden = false;
    dom.saveDialogPath.focus();
    if (typeof dom.saveDialogPath.select === 'function') dom.saveDialogPath.select();
  });
}

function closeDroppedDestinationDialog(destination) {
  if (!saveDialogResolve) return;
  const resolve = saveDialogResolve;
  saveDialogResolve = null;
  dom.saveDialog.hidden = true;
  resolve(destination);
}

function submitDroppedDestinationDialog() {
  const destination = dom.saveDialogPath.value.trim();
  let error = '';
  if (!destination) error = 'Enter a destination path ending in .srm.';
  else if (!destination.toLowerCase().endsWith('.srm')) error = 'The destination must be a .srm file path.';
  if (error) {
    dom.saveDialogError.textContent = error;
    dom.saveDialogError.hidden = false;
    dom.saveDialogPath.focus();
    return;
  }
  closeDroppedDestinationDialog(destination);
}

async function loadDroppedFile(file) {
  if (state.busy || !state.config || !file) return;
  const name = typeof file.name === 'string' ? file.name : '';
  if (!name.toLowerCase().endsWith('.srm')) {
    showBanner('Drop a .srm save file. Only .srm files are supported.', 'error');
    return;
  }
  if (state.dirty && !window.confirm('Discard unsaved changes and open this dropped file?')) {
    return;
  }
  setBusy(true);
  try {
    const buffer = await file.arrayBuffer();
    const dataBase64 = bytesToBase64(new Uint8Array(buffer));
    const data = await postJson('/api/open-dropped', { fileName: name, dataBase64 });
    applyOpened(data, { importedBytesBase64: dataBase64 });
    const activeCount = data.slots.filter((slot) => slot.active).length;
    showBanner(
      `Loaded ${data.fileName} into memory (${activeCount} active slot${activeCount === 1 ? '' : 's'}). ` +
      'Save changes will ask for a destination path.',
      'success',
      6500
    );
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
  state.editingTemplate = null;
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
    magicMember: state.selectedMagicMember,
    editingTemplate: state.editingTemplate
  };
  let destination = null;
  if (state.imported) {
    destination = await requestDroppedDestination(state.importedName);
    if (!destination) {
      showBanner('Save cancelled. The in-memory save has not been written to disk.', 'info', 5000);
      return;
    }
  }
  setBusy(true);
  try {
    let result;
    if (state.imported) {
      result = await postJson('/api/save-dropped', {
        fileName: state.importedName,
        dataBase64: state.importedBytesBase64,
        hash: state.hash,
        slotNumber: slot.index,
        model: slot.model,
        destination
      });
      rememberSaveDir(result.path || destination);
    } else {
      result = await postJson('/api/save', {
        path: state.path,
        hash: state.hash,
        slotNumber: slot.index,
        model: slot.model
      });
    }
    applyOpened(result, keep);
    const checksum = result.checksumAfter;
    const checksumText = checksum && checksum.ok
      ? `checksum 0x${hex4(checksum.computed)} verified`
      : 'checksum verification failed';
    const backupText = result.backupPath
      ? ` Backup: ${result.backupPath}`
      : ' No existing file at the destination, so no backup was needed.';
    showBanner(`Saved slot ${result.slotNumber} to ${result.path}.${backupText} (${checksumText}).`, 'success');
  } catch (error) {
    showBanner(error.message, 'error');
  } finally {
    setBusy(false);
  }
}

async function copySelectedSlot() {
  if (state.busy) return;
  if (state.imported) {
    showBanner('Save this in-memory file to a path before copying slots.', 'error');
    return;
  }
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
    magicMember: state.selectedMagicMember,
    editingTemplate: state.editingTemplate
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
        button.append(el('span', 'slot-detail', `Gold ${fmtInt(world.gold)} | Event ${world.eventRank} | Field map 0x${hex4(world.mapWord)}`));
        button.append(el('span', 'slot-detail', `Save-screen label: ${areaNameSummaryText(world.areaNameId)}`));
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
  else if (state.tab === 'templates') renderTemplates(container, slot);
  else if (state.tab === 'raw') renderRaw(container, slot);
  else renderWorld(container, slot);
  dom.editorBody.append(container);
}

function summaryAreaNameText(id) {
  return `Save-screen label: ${areaNameSummaryText(id)}`;
}

function updateSummaryAreaName(id) {
  const node = document.getElementById('slot-summary-area');
  if (node) node.textContent = summaryAreaNameText(id);
}

function buildSlotSummary(slot) {
  const summary = el('div', 'slot-summary');
  const slotBase = (slot.index - 1) * SLOT_SIZE;
  const left = el('span', null, `Editing slot ${slot.index} | slot base 0x${hex4(slotBase)}`);
  const area = el('span', null, summaryAreaNameText(slot.model.world.areaNameId));
  area.id = 'slot-summary-area';
  const checksum = slot.checksum;
  const middle = el('span', null, `checksum stored 0x${hex4(checksum.stored)} / computed 0x${hex4(checksum.computed)}`);
  const pill = el('span', `pill ${checksum.ok ? 'ok' : 'warn'}`, checksum.ok ? 'Checksum OK' : 'Checksum mismatch - recalculated on save');
  summary.append(left, area, middle, pill);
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

function numberField({ label, value, min, max, onChange, hint, ariaLabel }) {
  const wrap = el('label', 'field');
  wrap.append(el('span', null, label));
  wrap.append(numberInput({ value, min, max, onChange, ariaLabel: ariaLabel || label }));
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

function memberDisplayName(slot, index) {
  const member = slot.model.party[index];
  const inRoster = index < slot.model.world.partyCount;
  if (!inRoster) return '(empty)';
  const character = characterFor(member.characterId);
  return (character && character.name) || decodeName(member.name) || '(blank)';
}

function buildMemberSelector(selectedIndex, onSelect, slot) {
  const wrap = el('div', 'member-selector');
  const partyCount = slot.model.world.partyCount;
  slot.model.party.forEach((member, index) => {
    const inRoster = index < partyCount;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `member-btn${index === selectedIndex ? ' active' : ''}${inRoster ? '' : ' empty'}`;
    button.append(el('span', 'member-num', `#${index + 1}`));
    button.append(el('span', 'member-name', memberDisplayName(slot, index)));
    button.append(el('span', 'member-cell', `cell ${slot.model.world.formation[index]}`));
    const character = characterFor(member.characterId);
    button.title = `Character record ${index} at slot+0x${hex4(index * 0x4C)} | ` +
      `character ID 0x${hex2(member.characterId)} ${character && character.name ? character.name : '(blank)'} | ` +
      `formation cell ${slot.model.world.formation[index]}`;
    button.addEventListener('click', () => {
      if (state.busy || index === selectedIndex) return;
      onSelect(index);
    });
    wrap.append(button);
  });
  return wrap;
}

function copyMemberRecordInModel(model, sourceIndex, targetIndex, copyFormation) {
  model.party[targetIndex] = JSON.parse(JSON.stringify(model.party[sourceIndex]));
  if (copyFormation) model.world.formation[targetIndex] = model.world.formation[sourceIndex];
}

function movePartyMemberInModel(model, fromIndex, toIndex) {
  if (fromIndex === toIndex) return;
  const [member] = model.party.splice(fromIndex, 1);
  model.party.splice(toIndex, 0, member);
  const [cell] = model.world.formation.splice(fromIndex, 1);
  model.world.formation.splice(toIndex, 0, cell);
}

function buildPartyOrderBlock(slot) {
  const world = slot.model.world;
  const block = el('div', 'form-block party-order-block');
  block.append(el('h4', null, 'Party order (records and formation cells move together)'));
  const count = world.partyCount;
  if (count < 2) {
    block.append(el('p', 'hint-text', count === 0
      ? 'No active party members to reorder. Raise the active member count above to enable ordering.'
      : 'At least two active party members are needed to reorder the party.'));
    return block;
  }
  const list = el('div', 'party-order-list');
  for (let index = 0; index < count; index += 1) {
    const member = slot.model.party[index];
    const row = el('div', 'party-order-row');
    row.dataset.memberIndex = String(index);
    row.append(el('span', 'party-order-position', `#${index + 1}`));
    row.append(el('span', 'party-order-name', memberDisplayName(slot, index)));
    row.append(el('span', 'party-order-cell', `cell ${world.formation[index]}`));
    const character = characterFor(member.characterId);
    row.append(el('span', 'party-order-id', `ID 0x${hex2(member.characterId)}${character && character.name ? ` ${character.name}` : ''}`));

    const actions = el('span', 'party-order-actions');
    const makeMoveButton = (label, delta, disabled) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'mini-btn';
      button.textContent = label;
      button.setAttribute('aria-label', `Move member ${index + 1} ${label.toLowerCase()}`);
      button.disabled = disabled;
      button.addEventListener('click', () => {
        const targetIndex = index + delta;
        if (targetIndex < 0 || targetIndex >= world.partyCount) return;
        const name = memberDisplayName(slot, index);
        const cell = world.formation[index];
        movePartyMemberInModel(slot.model, index, targetIndex);
        state.selectedMember = targetIndex;
        markDirty();
        renderEditor();
        showBanner(
          `Moved #${index + 1} ${name} to position #${targetIndex + 1} with formation cell ${cell}. ` +
          'This is an unsaved edit; Revert restores the previous order.',
          'info',
          5000
        );
      });
      return button;
    };
    actions.append(
      makeMoveButton('Up', -1, index === 0),
      makeMoveButton('Down', 1, index >= count - 1)
    );
    row.append(actions);
    list.append(row);
  }
  block.append(
    list,
    el('p', 'hint-text', 'Up/Down reorders active party records 0 to the active count minus one. Each packed 0x4C-byte record moves together with its formation cell at slot+0x800..0x805; placeholder records beyond the active count keep their positions.')
  );
  return block;
}

function buildMemberCopyBlock(slot) {
  const block = el('div', 'form-block member-copy-block');
  block.append(el('h4', null, 'Copy full packed member record'));
  const grid = el('div', 'field-grid compact');
  const optionHtml = slot.model.party.map((_, index) =>
    `<option value="${index}">#${index + 1} ${escapeHtml(memberDisplayName(slot, index))} [cell ${slot.model.world.formation[index]}]</option>`).join('');

  const sourceWrap = el('label', 'field');
  sourceWrap.append(el('span', null, 'Copy from member'));
  const sourceSelect = document.createElement('select');
  sourceSelect.innerHTML = optionHtml;
  sourceSelect.value = String(state.selectedMember);
  sourceSelect.setAttribute('aria-label', 'Copy member source');
  sourceWrap.append(sourceSelect);

  const targetWrap = el('label', 'field');
  targetWrap.append(el('span', null, 'To member'));
  const targetSelect = document.createElement('select');
  targetSelect.innerHTML = optionHtml;
  targetSelect.value = String((state.selectedMember + 1) % slot.model.party.length);
  targetSelect.setAttribute('aria-label', 'Copy member target');
  targetWrap.append(targetSelect);

  grid.append(sourceWrap, targetWrap);
  const actionRow = el('div', 'copy-row');
  const formationLabel = el('label', 'checkbox-inline');
  const formationCheckbox = document.createElement('input');
  formationCheckbox.type = 'checkbox';
  formationCheckbox.checked = true;
  formationCheckbox.setAttribute('aria-label', 'Copy formation cell');
  formationLabel.append(formationCheckbox, el('span', null, 'Copy formation cell too'));

  const copyButton = document.createElement('button');
  copyButton.type = 'button';
  copyButton.className = 'mini-btn';
  copyButton.id = 'copy-member-btn';
  copyButton.textContent = 'Copy member';
  copyButton.addEventListener('click', () => {
    const sourceIndex = Number(sourceSelect.value);
    const targetIndex = Number(targetSelect.value);
    if (!Number.isInteger(sourceIndex) || !Number.isInteger(targetIndex) || sourceIndex === targetIndex) {
      showBanner('Choose different source and target members.', 'error');
      return;
    }
    const copyFormation = formationCheckbox.checked;
    copyMemberRecordInModel(slot.model, sourceIndex, targetIndex, copyFormation);
    state.selectedMember = targetIndex;
    markDirty();
    renderEditor();
    showBanner(
      `Copied full record #${sourceIndex + 1} to #${targetIndex + 1}` +
      `${copyFormation ? ' with its formation cell' : ' without changing the formation cell'}. ` +
      'This is an unsaved edit; Revert restores the previous record.',
      'info',
      6000
    );
  });
  actionRow.append(formationLabel, copyButton);
  block.append(grid, actionRow, el('p', 'hint-text',
    'Copies all 0x4C packed record bytes (name, identity, HP/WP, stats, equipment, magic, and preserved bytes) to the target member. The active member count is unchanged; use the roster count above if the target should become active.'));
  return block;
}

function renderParty(container, slot) {
  const world = slot.model.world;
  container.append(buildMemberSelector(state.selectedMember, (index) => {
    state.selectedMember = index;
    renderEditor();
  }, slot));

  const rosterBlock = el('div', 'form-block');
  rosterBlock.append(el('h4', null, 'Active party roster'));
  const rosterGrid = el('div', 'field-grid compact');
  const countOptions = Array.from({ length: 7 }, (_, count) =>
    `<option value="${count}">${count} member${count === 1 ? '' : 's'}</option>`).join('');
  const countWrap = el('label', 'field');
  countWrap.append(el('span', null, 'Active member count (0-6)'));
  const countSelect = createSelect(countOptions, world.partyCount, (value) => {
    world.partyCount = value;
    renderEditor();
  }, 'Active party member count');
  countWrap.append(countSelect, el('small', null, 'slot+0x99D ($7E:119D). Records at or beyond this count are placeholders.'));
  rosterGrid.append(countWrap);
  rosterBlock.append(rosterGrid, el('p', 'hint-text',
    `The six packed records are the active party order slots. Records 0-${Math.max(0, world.partyCount - 1)} are active; records at or beyond the count are placeholders.`));
  container.append(rosterBlock);
  container.append(buildPartyOrderBlock(slot));
  container.append(buildMemberCopyBlock(slot));

  const member = slot.model.party[state.selectedMember];
  const recordOffset = state.selectedMember * 0x4C;
  const memberCharacter = characterFor(member.characterId);
  const activeNote = state.selectedMember >= world.partyCount ? ' (placeholder beyond active count)' : '';
  const card = editorCard(
    `Character ${state.selectedMember + 1}${memberCharacter && memberCharacter.name ? ` - ${memberCharacter.name}` : ''}${activeNote}`,
    `Packed record ${state.selectedMember} at slot+0x${hex4(recordOffset)} (0x4C bytes). Uses the field mapping recovered from rmsg_v122 and RUNBOOK 5.13.`
  );

  const identityBlock = el('div', 'form-block');
  identityBlock.append(el('h4', null, 'Character identity (record +0x08)'));
  const identityGrid = el('div', 'field-grid compact');
  const identityWrap = el('label', 'field');
  identityWrap.append(el('span', null, 'Character ID (0-59)'));
  const identityInfo = el('small');
  const updateIdentityInfo = () => {
    const entry = characterFor(member.characterId);
    identityInfo.textContent = entry
      ? `${entry.hex} ${entry.name || '(blank table slot)'}${entry.role ? ` | ${entry.role}` : ''}`
      : 'Unknown character ID';
  };
  const identitySelect = createSelect(characterOptionsHtml(), member.characterId, (value) => {
    member.characterId = value;
    renderEditor();
  }, 'Character ID');
  identitySelect.title = 'Character table slot at packed record +0x08 (WRAM record +0x0A)'; 
  updateIdentityInfo();
  identityWrap.append(identitySelect, identityInfo);
  identityGrid.append(identityWrap);
  identityBlock.append(identityGrid);
  card.append(identityBlock);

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

function fieldMapEntryFor(word) {
  return configList('fieldMaps').find((entry) => entry.word === word) || null;
}

function fieldMapOptionText(entry) {
  return `${entry.name}${entry.qualifier ? ` (${entry.qualifier})` : ''} - 0x${hex4(entry.word)}`;
}

function fieldMapStatusText(word, allowUnset) {
  if (allowUnset && word === 0) return 'Unset (0x0000).';
  const entry = fieldMapEntryFor(word);
  if (entry) {
    return `Verified: ${entry.name}${entry.qualifier ? ` (${entry.qualifier})` : ''} - 0x${hex4(word)}.` +
      (entry.note ? ` ${entry.note}` : '');
  }
  return `Unverified field-map word 0x${hex4(word)}; saved as raw hex.`;
}

function createFieldMapPicker({ value, onChange, ariaLabel, allowUnset = true }) {
  const min = Number.isInteger(state.config && state.config.fieldMapWordMin)
    ? state.config.fieldMapWordMin : 0x0500;
  const max = Number.isInteger(state.config && state.config.fieldMapWordMax)
    ? state.config.fieldMapWordMax : 0x08FF;
  const wrap = el('div', 'field-map-picker');
  const select = document.createElement('select');
  select.className = 'field-map-select';
  select.setAttribute('aria-label', `${ariaLabel} named field map`);
  const entries = configList('fieldMaps').slice().sort((a, b) => a.word - b.word);
  const options = [];
  if (allowUnset) options.push('<option value="0">Unset - 0x0000</option>');
  for (const entry of entries) {
    if (entry.word === 0) continue;
    options.push(`<option value="${entry.word}" title="${escapeHtml(entry.note || '')}">${escapeHtml(fieldMapOptionText(entry))}</option>`);
  }
  options.push('<option value="custom">Unverified / raw hex</option>');
  select.innerHTML = options.join('');

  const rawInput = document.createElement('input');
  rawInput.type = 'text';
  rawInput.className = 'field-map-raw';
  rawInput.autocomplete = 'off';
  rawInput.spellcheck = false;
  rawInput.setAttribute('aria-label', `${ariaLabel} raw hex`);
  rawInput.placeholder = allowUnset ? '0x0000 or 0x0500-0x08FF' : '0x0500-0x08FF';
  rawInput.title = allowUnset
    ? '16-bit field-map word: 0x0000 (unset) or 0x0500-0x08FF'
    : '16-bit field-map word: 0x0500-0x08FF';
  const status = el('small', 'field-map-status');
  wrap.append(select, rawInput, status);

  const validWord = (word) => Number.isInteger(word) &&
    ((allowUnset && word === 0) || (word >= min && word <= max));
  const syncSelect = (word) => {
    if (allowUnset && word === 0) {
      select.value = '0';
    } else if (fieldMapEntryFor(word)) {
      select.value = String(word);
    } else {
      select.value = 'custom';
    }
  };
  const setStatus = (text, isError = false) => {
    status.textContent = text;
    status.classList.toggle('is-error', isError);
  };
  const applyWord = (word) => {
    rawInput.classList.remove('invalid');
    syncSelect(word);
    setStatus(fieldMapStatusText(word, allowUnset));
    onChange(word);
    markDirty();
    updateSaveControls();
  };
  const parseRaw = (text) => {
    const cleaned = text.trim();
    if (!/^(?:0x)?[0-9a-f]{1,4}$/i.test(cleaned)) return null;
    return Number.parseInt(cleaned.replace(/^0x/i, ''), 16);
  };

  rawInput.addEventListener('input', () => {
    const word = parseRaw(rawInput.value);
    const valid = word !== null && validWord(word);
    rawInput.classList.toggle('invalid', !valid);
    if (!valid) {
      setStatus(
        allowUnset
          ? `Enter a 16-bit hex word in 0x0500-0x08FF or 0x0000 (unset). Range is 0x${hex4(min)}-0x${hex4(max)}.`
          : `Enter a 16-bit hex word in 0x${hex4(min)}-0x${hex4(max)}.`,
        true
      );
      updateSaveControls();
      return;
    }
    syncSelect(word);
    setStatus(fieldMapStatusText(word, allowUnset));
    onChange(word);
    markDirty();
    updateSaveControls();
  });
  select.addEventListener('change', () => {
    if (select.value === 'custom') {
      rawInput.focus();
      return;
    }
    const word = Number(select.value);
    if (!validWord(word)) return;
    rawInput.value = `0x${hex4(word)}`;
    applyWord(word);
  });

  rawInput.value = `0x${hex4(value)}`;
  syncSelect(value);
  setStatus(fieldMapStatusText(value, allowUnset));
  return wrap;
}

function fieldMapField({ label, value, onChange, allowUnset = true, hint }) {
  const wrap = el('div', 'field');
  wrap.append(el('span', null, label));
  wrap.append(createFieldMapPicker({ value, onChange, ariaLabel: label, allowUnset }));
  if (hint) wrap.append(el('small', null, hint));
  return wrap;
}

function areaNameEntryFor(id) {
  return configList('areaNames').find((entry) => entry.id === id) || null;
}

function areaNameOptionText(entry) {
  return `${entry.en} / ${entry.jp} - 0x${hex2(entry.id)}`;
}

function areaNameStatusText(id) {
  const entry = areaNameEntryFor(id);
  const hex = `0x${hex2(id)}`;
  if (entry) return `Display-only save-screen label: ${entry.en} / ${entry.jp} (${hex}). Does not change location.`;
  if (id >= 0x45 && id <= 0x4C) return `Blank save-screen label id ${hex}; the save screen has no name for this id.`;
  return `Non-area string id ${hex}; shared class or description string (display only).`;
}

function areaNameSummaryText(id) {
  const entry = areaNameEntryFor(id);
  if (entry) return `${entry.en} / ${entry.jp} (0x${hex2(id)})`;
  if (id >= 0x45 && id <= 0x4C) return `blank save-screen label id 0x${hex2(id)}`;
  return `non-area string id 0x${hex2(id)}`;
}

function createAreaNamePicker({ value, onChange, ariaLabel }) {
  const wrap = el('div', 'area-name-picker');
  const select = document.createElement('select');
  select.className = 'area-name-select';
  select.setAttribute('aria-label', `${ariaLabel} named id`);
  const entries = configList('areaNames').slice().sort((a, b) => a.id - b.id);
  const options = entries.map((entry) =>
    `<option value="${entry.id}" title="slot+0x9A3 area-name id 0x${hex2(entry.id)}">${escapeHtml(areaNameOptionText(entry))}</option>`
  );
  options.push('<option value="custom">Unlisted / raw id</option>');
  select.innerHTML = options.join('');

  const rawInput = document.createElement('input');
  rawInput.type = 'number';
  rawInput.min = '0';
  rawInput.max = '255';
  rawInput.step = '1';
  rawInput.inputMode = 'numeric';
  rawInput.className = 'area-name-raw';
  rawInput.setAttribute('aria-label', `${ariaLabel} raw id (0-255)`);
  rawInput.title = 'Save-screen label id byte: 0-255 (0x00-0xFF); display only';
  const status = el('small', 'area-name-status');
  wrap.append(select, rawInput, status);

  const syncSelect = (id) => {
    select.value = areaNameEntryFor(id) ? String(id) : 'custom';
  };
  const setStatus = (text, isError = false) => {
    status.textContent = text;
    status.classList.toggle('is-error', isError);
  };
  const applyId = (id) => {
    rawInput.classList.remove('invalid');
    syncSelect(id);
    setStatus(areaNameStatusText(id));
    onChange(id);
    markDirty();
    updateSaveControls();
  };

  rawInput.addEventListener('input', () => {
    const text = rawInput.value.trim();
    const id = text === '' ? null : Number(text);
    const valid = id !== null && Number.isInteger(id) && id >= 0 && id <= 255;
    rawInput.classList.toggle('invalid', !valid);
    if (!valid) {
      setStatus('Enter a save-screen label id between 0 and 255 (0x00-0xFF).', true);
      updateSaveControls();
      return;
    }
    syncSelect(id);
    setStatus(areaNameStatusText(id));
    onChange(id);
    markDirty();
    updateSaveControls();
  });
  select.addEventListener('change', () => {
    if (select.value === 'custom') {
      rawInput.focus();
      return;
    }
    const id = Number(select.value);
    rawInput.value = String(id);
    applyId(id);
  });

  rawInput.value = String(value);
  syncSelect(value);
  setStatus(areaNameStatusText(value));
  return wrap;
}

function areaNameField({ label, value, onChange, hint }) {
  const wrap = el('div', 'field');
  wrap.append(el('span', null, label));
  wrap.append(createAreaNamePicker({ value, onChange, ariaLabel: label }));
  if (hint) wrap.append(el('small', null, hint));
  return wrap;
}

function buildVehicleBlock(world) {
  const block = el('div', 'form-block');
  block.append(el('h4', null, 'Vehicle and travel (slot+0x80D..0x81C, 0x8FB..0x8FC)'));
  const names = configList('vehicleNames');
  const grid = el('div', 'field-grid');

  const vehicleWrap = el('label', 'field');
  vehicleWrap.append(el('span', null, 'Current vehicle (slot+0x8FC)'));
  const vehicleOptions = (names.length ? names : ['Walk', 'Horse', 'Wagon', 'Ship', 'Lady Luck'])
    .map((name, id) => `<option value="${id}">${escapeHtml(name)} (${id.toString(16).toUpperCase().padStart(2, '0')})</option>`)
    .join('');
  const vehicleSelect = createSelect(vehicleOptions, world.currentVehicle, (value) => {
    world.currentVehicle = value;
  }, 'Current vehicle');
  vehicleSelect.title = 'slot+0x8FC ($7E:10FC): 00 walk, 01 horse, 02 wagon, 03 ship, 04 Lady Luck';
  vehicleWrap.append(vehicleSelect, el('small', null, 'slot+0x8FC ($7E:10FC)'));
  grid.append(vehicleWrap, numberField({
    label: 'Vehicle companion',
    value: world.vehicleCompanion,
    min: 0,
    max: 255,
    onChange: (value) => { world.vehicleCompanion = value; },
    hint: 'slot+0x8FB ($7E:10FB); observed equal to current vehicle in 66/69 audited blocks'
  }));
  block.append(grid);

  const tableWrap = el('div', 'table-wrap');
  const table = el('table', 'vehicle-table');
  const thead = document.createElement('thead');
  thead.innerHTML = '<tr><th>Stored vehicle record</th><th>Field-map word (0x0500-0x08FF or 0)</th><th>X</th><th>Y</th></tr>';
  const tbody = document.createElement('tbody');
  world.vehicleRecords.forEach((record, index) => {
    const row = el('tr');
    const labelCell = el('td');
    labelCell.append(el('div', null, `Vehicle ${index + 1}`), el('div', 'slot-detail', `slot+0x${hex4(0x80D + index * 4)}`));
    const wordCell = el('td');
    wordCell.append(createFieldMapPicker({
      value: record.mapWord,
      onChange: (value) => { record.mapWord = value; },
      ariaLabel: `Vehicle record ${index + 1} field-map word`,
      allowUnset: true
    }));
    const xCell = el('td');
    xCell.append(numberInput({
      value: record.coordX,
      min: 0,
      max: 255,
      ariaLabel: `Vehicle record ${index + 1} coordinate X`,
      onChange: (value) => { record.coordX = value; }
    }));
    const yCell = el('td');
    yCell.append(numberInput({
      value: record.coordY,
      min: 0,
      max: 255,
      ariaLabel: `Vehicle record ${index + 1} coordinate Y`,
      onChange: (value) => { record.coordY = value; }
    }));
    row.append(labelCell, wordCell, xCell, yCell);
    tbody.append(row);
  });
  table.append(thead, tbody);
  tableWrap.append(table);
  block.append(tableWrap, el('p', 'hint-text',
    'Four 4-byte vehicle records (16-bit field-map word, X, Y). Unused records are zero; the initializer writes 0x08FE sentinels. All four are preserved and editable.'));
  return block;
}

function buildPreviousMapBlock(world) {
  const block = el('div', 'form-block');
  block.append(el('h4', null, 'Previous field-map and coordinates (slot+0x91D..0x920)'));
  const grid = el('div', 'field-grid');
  grid.append(
    fieldMapField({
      label: 'Previous field-map word',
      value: world.previousMapWord,
      onChange: (next) => { world.previousMapWord = next; },
      allowUnset: true,
      hint: 'slot+0x91D..0x91E, 16-bit LE; restored during a map transition'
    }),
    numberField({ label: 'Previous X', value: world.previousCoordX, min: 0, max: 255, onChange: (next) => { world.previousCoordX = next; }, hint: 'slot+0x91F' }),
    numberField({ label: 'Previous Y', value: world.previousCoordY, min: 0, max: 255, onChange: (next) => { world.previousCoordY = next; }, hint: 'slot+0x920' })
  );
  block.append(grid, el('p', 'hint-text',
    'Saved from the current field-map word and coordinates at $01:BB0B..$01:BB16 and restored by $01:BB66..$01:BB8F on a map transition.'));
  return block;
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

function rawItemName(id) {
  if (id === 255) return 'Empty';
  const names = (state.config && state.config.names) || [];
  const entry = id < names.length ? names[id] : null;
  return entry && (entry.en || entry.jp) ? (entry.en || entry.jp) : `Item ${id}`;
}

function rawMapWordText(word) {
  if (word === 0) return '0x0000 (unset)';
  const entry = fieldMapEntryFor(word);
  if (!entry) return `0x${hex4(word)} [unverified]`;
  return `0x${hex4(word)} [${entry.name}${entry.qualifier ? ` (${entry.qualifier})` : ''}]`;
}

function rawRegionSummary(word) {
  const names = configList('regionBits')
    .filter((entry) => (word & entry.mask) !== 0)
    .map((entry) => entry.name);
  return `0x${hex4(word)}${names.length ? ` [${names.join(', ')}]` : ' (none)'}`;
}

function rawAreaNameText(id) {
  const entry = areaNameEntryFor(id);
  if (entry) return `0x${hex2(id)} [${entry.en} / ${entry.jp}]`;
  if (id >= 0x45 && id <= 0x4C) return `0x${hex2(id)} [blank area-name id]`;
  return `0x${hex2(id)} [non-area string id]`;
}

function rawVehicleName(id) {
  const names = configList('vehicleNames');
  return names[id] || `Unknown vehicle ${id}`;
}

function buildRawAnnotations(bytes, slot) {
  const annotations = [];
  const add = (offset, length, label, detail = '') => annotations.push({ offset, length, label, detail });
  const u16 = (offset) => bytes[offset] | (bytes[offset + 1] << 8);

  for (let record = 0; record < 6; record += 1) {
    const base = record * 0x4C;
    const prefix = `Character ${record + 1}`;
    const nameCodes = Array.from(bytes.subarray(base, base + 8));
    const decodedName = decodeName(nameCodes);
    add(base, 8, `${prefix} name codes`, decodedName ? `decoded: ${decodedName}` : '(blank name bytes)');
    const characterId = bytes[base + 0x08];
    const character = characterFor(characterId);
    add(base + 0x08, 1, `${prefix} character ID`, `0x${hex2(characterId)} ${character && character.name ? character.name : '(blank table slot)'}`);
    add(base + 0x09, 1, `${prefix} sex/hand byte`, `0x${hex2(bytes[base + 0x09])}`);
    add(base + 0x0A, 2, `${prefix} status word`, `0x${hex4(u16(base + 0x0A))}`);
    add(base + 0x0C, 2, `${prefix} HP`, String(u16(base + 0x0C)));
    add(base + 0x0E, 2, `${prefix} max HP`, String(u16(base + 0x0E)));
    add(base + 0x10, 2, `${prefix} reserved word`, `0x${hex4(u16(base + 0x10))}`);
    add(base + 0x12, 2, `${prefix} state gate word`, `0x${hex4(u16(base + 0x12))}`);
    const stats = Array.from(bytes.subarray(base + 0x14, base + 0x1C));
    add(base + 0x14, 8, `${prefix} stats`, stats.map((value, index) => `${STAT_LABELS[index]} ${value}`).join(', '));

    const magicColumns = [];
    for (let column = 0; column < 5; column += 1) {
      const first = bytes[base + 0x1C + column];
      const stored = (first & 0x80) ? 1 : 0;
      const element = state.config && state.config.elements
        ? state.config.elements[column * 2 + stored]
        : null;
      magicColumns.push(
        `${element ? element.name : `Element ${column * 2 + stored}`} ` +
        `${first & 0x7F}/${bytes[base + 0x21 + column]} mask 0x${hex2(bytes[base + 0x26 + column])}`
      );
    }
    add(base + 0x1C, 15, `${prefix} magic columns (current/max/mask)`, magicColumns.join('; '));
    add(base + 0x2B, 1, `${prefix} armor lead byte`, `0x${hex2(bytes[base + 0x2B])}`);
    const armor = ARMOR_LABELS.map((label, index) => {
      const id = bytes[base + 0x2C + index * 2];
      const aux = bytes[base + 0x2D + index * 2];
      return `${label} ${id} ${rawItemName(id)} (aux 0x${hex2(aux)})`;
    }).join('; ');
    add(base + 0x2C, 14, `${prefix} armor pairs (id, auxiliary)`, armor);
    const weapons = [];
    for (let weapon = 0; weapon < 8; weapon += 1) {
      const id = bytes[base + 0x3A + weapon * 2];
      const uses = bytes[base + 0x3A + weapon * 2 + 1];
      weapons.push(`[${weapon + 1}] ${id} ${rawItemName(id)} uses ${uses}`);
    }
    add(base + 0x3A, 16, `${prefix} weapon pairs (id, uses)`, weapons.join('; '));
    add(base + 0x4A, 1, `${prefix} max WP`, String(bytes[base + 0x4A]));
    add(base + 0x4B, 1, `${prefix} WP`, String(bytes[base + 0x4B]));
  }

  for (let template = 0; template < TEMPLATE_COUNT; template += 1) {
    const base = TEMPLATE_OFFSET + template * TEMPLATE_BODY_SIZE;
    const prefix = `Template ${template + 1}`;
    const characterId = bytes[base + 0x00];
    const character = characterFor(characterId);
    add(base + 0x00, 1, `${prefix} character ID`, `0x${hex2(characterId)} ${character && character.name ? character.name : '(blank table slot)'}`);
    add(base + 0x01, 1, `${prefix} sex/hand byte`, `0x${hex2(bytes[base + 0x01])}`);
    add(base + 0x02, 2, `${prefix} status word`, `0x${hex4(u16(base + 0x02))}`);
    add(base + 0x04, 2, `${prefix} HP`, String(u16(base + 0x04)));
    add(base + 0x06, 2, `${prefix} max HP`, String(u16(base + 0x06)));
    add(base + 0x08, 2, `${prefix} reserved word`, `0x${hex4(u16(base + 0x08))}`);
    add(base + 0x0A, 2, `${prefix} state gate word`, `0x${hex4(u16(base + 0x0A))}`);
    const stats = Array.from(bytes.subarray(base + 0x0C, base + 0x14));
    add(base + 0x0C, 8, `${prefix} stats`, stats.map((value, index) => `${STAT_LABELS[index]} ${value}`).join(', '));

    const magicColumns = [];
    for (let column = 0; column < 5; column += 1) {
      const first = bytes[base + 0x14 + column];
      const stored = (first & 0x80) ? 1 : 0;
      const element = state.config && state.config.elements
        ? state.config.elements[column * 2 + stored]
        : null;
      magicColumns.push(
        `${element ? element.name : `Element ${column * 2 + stored}`} ` +
        `${first & 0x7F}/${bytes[base + 0x19 + column]} mask 0x${hex2(bytes[base + 0x1E + column])}`
      );
    }
    add(base + 0x14, 15, `${prefix} magic columns (current/max/mask)`, magicColumns.join('; '));
    add(base + 0x23, 1, `${prefix} armor lead byte`, `0x${hex2(bytes[base + 0x23])}`);
    const armor = ARMOR_LABELS.map((label, index) => {
      const id = bytes[base + 0x24 + index * 2];
      const aux = bytes[base + 0x25 + index * 2];
      return `${label} ${id} ${rawItemName(id)} (aux 0x${hex2(aux)})`;
    }).join('; ');
    add(base + 0x24, 14, `${prefix} armor pairs (id, auxiliary)`, armor);
    const weapons = [];
    for (let weapon = 0; weapon < 8; weapon += 1) {
      const id = bytes[base + 0x32 + weapon * 2];
      const uses = bytes[base + 0x33 + weapon * 2];
      weapons.push(`[${weapon + 1}] ${id} ${rawItemName(id)} uses ${uses}`);
    }
    add(base + 0x32, 16, `${prefix} weapon pairs (id, uses)`, weapons.join('; '));
    add(base + 0x42, 1, `${prefix} max WP`, String(bytes[base + 0x42]));
    add(base + 0x43, 1, `${prefix} WP`, String(bytes[base + 0x43]));
  }

  add(
    TEMPLATE_OFFSET + TEMPLATE_COUNT * TEMPLATE_BODY_SIZE,
    0x800 - (TEMPLATE_OFFSET + TEMPLATE_COUNT * TEMPLATE_BODY_SIZE),
    'Unused zero padding (0x07E4..0x07FF)',
    'Span of 28 bytes between template 23 and the global block; always 00 in audited saves and preserved on save.'
  );

  add(0x800, 6, 'Formation cells (six members)', Array.from(bytes.subarray(0x800, 0x806)).join(', '));
  add(0x806, 2, 'Gold', String(u16(0x806)));
  add(0x808, 1, 'Jewels', String(bytes[0x808]));
  add(0x809, 2, 'Field-map word (current location)', rawMapWordText(u16(0x809)));
  add(0x80B, 1, 'Coordinate X (left/right)', String(bytes[0x80B]));
  add(0x80C, 1, 'Coordinate Y (up/down)', String(bytes[0x80C]));
  for (let vehicle = 0; vehicle < 4; vehicle += 1) {
    const base = 0x80D + vehicle * 4;
    add(
      base, 4, `Vehicle record ${vehicle + 1}`,
      `${rawMapWordText(u16(base))} at (${bytes[base + 2]}, ${bytes[base + 3]})`
    );
  }
  for (let startSlot = 0; startSlot < 62; startSlot += 8) {
    const count = Math.min(8, 62 - startSlot);
    const offset = 0x81D + startSlot * 2;
    const items = [];
    for (let slotIndex = 0; slotIndex < count; slotIndex += 1) {
      const id = bytes[offset + slotIndex * 2];
      const qty = bytes[offset + slotIndex * 2 + 1];
      if (id !== 255) {
        items.push(`slot ${startSlot + slotIndex + 1}: ${id} ${rawItemName(id)} x${qty}`);
      }
    }
    add(
      offset, count * 2,
      `Inventory slots ${startSlot + 1}-${startSlot + count}`,
      items.length ? items.join('; ') : '(all empty)'
    );
  }
  add(0x899, 4, 'Constant FF padding ($1099-$109C)', 'Always FF in all audited blocks; preserved.');
  add(0x89D, 2, 'Unlocked world maps', rawRegionSummary(u16(0x89D)));
  add(
    0x89F, 10, 'Location / area unlock bits (ten country bytes)',
    Array.from(bytes.subarray(0x89F, 0x8A9)).map((value) => hex2(value)).join(' ')
  );
  add(0x8A9, 0x8F9 - 0x8A9 + 1, 'Opaque story/progress bytes ($10A9-$10F9)', 'Varying state; semantics not mapped. Preserved.');
  add(0x8FA, 1, 'Saved scenario mirror', `0x${hex2(bytes[0x8FA])}`);
  add(0x8FB, 1, 'Vehicle companion byte', `0x${hex2(bytes[0x8FB])}`);
  add(0x8FC, 1, 'Current vehicle', `${rawVehicleName(bytes[0x8FC])} (0x${hex2(bytes[0x8FC])})`);
  add(0x8FD, 0x91C - 0x8FD + 1, 'Opaque varying flags ($10FD-$111C)', 'Preserved.');
  add(0x91D, 2, 'Previous field-map word', rawMapWordText(u16(0x91D)));
  add(0x91F, 1, 'Previous coordinate X', String(bytes[0x91F]));
  add(0x920, 1, 'Previous coordinate Y', String(bytes[0x920]));
  add(0x921, 1, 'Opaque byte ($1121)', `0x${hex2(bytes[0x921])}`);
  add(
    0x922, 1, 'Message speed',
    `0x${hex2(bytes[0x922])} (low nibble ${bytes[0x922] & 0x0F}; high nibble 0x${hex2(bytes[0x922] & 0xF0)} preserved)`
  );
  add(0x923, 2, 'Opaque bytes ($1123-$1124)', `${hex2(bytes[0x923])} ${hex2(bytes[0x924])}`);
  add(0x925, 2, 'Event rank', String(u16(0x925)));
  const vehicleCoords = [];
  for (let vehicle = 0; vehicle < 4; vehicle += 1) {
    vehicleCoords.push(`(${bytes[0x927 + vehicle * 2]},${bytes[0x928 + vehicle * 2]})`);
  }
  add(0x927, 8, 'Vehicle coordinate cache (4 x X,Y pairs)', vehicleCoords.join(' '));
  add(0x92F, 4, 'Constant zero padding ($112F-$1132)', 'Always 00 in all audited blocks; preserved.');
  add(0x933, 48, 'Map-symbol coordinates (24 x X,Y pairs)', 'Often FF/00 sentinels; preserved.');
  add(0x963, 0x983 - 0x963 + 1, 'Opaque bit/flag state ($1163-$1183)', 'Varying small values; semantics not mapped. Preserved.');
  add(0x984, 0x99C - 0x984 + 1, 'Constant zero padding ($1184-$119C)', 'Always 00 in all audited blocks; preserved.');
  add(0x99D, 1, 'Active party member count', `${bytes[0x99D]} of 6`);
  add(0x99E, 2, 'Opaque bytes ($119E-$119F)', `${hex2(bytes[0x99E])} ${hex2(bytes[0x99F])}`);
  const facingSpeed = bytes[0x9A0];
  add(
    0x9A0, 1, 'Facing and speed byte',
    `0x${hex2(facingSpeed)} (facing ${(facingSpeed >> 4) & 0x03}, speed ${facingSpeed & 0x0F}, upper bits 0x${hex2(facingSpeed & 0xC0)} preserved)`
  );
  add(0x9A1, 1, 'Previous facing/speed mirror', `0x${hex2(bytes[0x9A1])}`);
  add(0x9A2, 1, 'Opaque display byte ($11A2)', `0x${hex2(bytes[0x9A2])}`);
  add(0x9A3, 1, 'Save-screen area label id (display only)', rawAreaNameText(bytes[0x9A3]));
  add(0x9A4, 0x9B5 - 0x9A4 + 1, 'Opaque / mode-dependent display bytes', 'Varying transition/display state; preserved.');
  add(0x9B6, 0x9FB - 0x9B6 + 1, 'Constant zero tail ($11B6-$11FB)', 'Always 00 in all audited blocks; preserved.');

  let computed = 0;
  for (let offset = 0; offset < 0x9FC; offset += 2) {
    computed = (computed + (bytes[offset] | (bytes[offset + 1] << 8))) & 0xFFFF;
  }
  const stored = u16(0x9FC);
  add(
    0x9FC, 2, 'Checksum (16-bit LE word sum over 0x000..0x9FB)',
    `stored 0x${hex4(stored)}, computed 0x${hex4(computed)} (${stored === computed ? 'OK' : 'MISMATCH; fixed on save'})`
  );
  add(0x9FE, 2, 'Slot marker', `${hex2(bytes[0x9FE])} ${hex2(bytes[0x9FF])}${bytes[0x9FE] === 0xCD && bytes[0x9FF] === 0xCD ? ' (valid CD CD marker)' : ' (missing CD CD marker)'}`);
  return annotations;
}

function renderRaw(container, slot) {
  const card = editorCard(
    `Raw bytes - slot ${slot.index} (read-only)`,
    `Read-only annotated hex view of the selected slot. Slot base file offset 0x${hex4((slot.index - 1) * SLOT_SIZE)}. Bytes reflect the slot as last loaded/saved; unsaved edits are not reflected until Save writes them.`
  );
  if (state.dirty) {
    card.append(el('p', 'raw-dirty-note', 'Unsaved edits exist in this slot. These bytes show the last loaded or saved state; save or revert to refresh this inspector.'));
  }
  const summary = el('div', 'raw-summary');
  summary.append(
    el('span', 'pill ' + (slot.checksum.ok ? 'ok' : 'warn'), slot.checksum.ok ? 'Checksum OK' : 'Checksum mismatch'),
    el('span', null, `stored 0x${hex4(slot.checksum.stored)} / computed 0x${hex4(slot.checksum.computed)}`),
    el('span', null, `${slot.rawHex.length / 2} bytes (0x0000..0x09FF)`)
  );
  card.append(summary);

  const bytes = new Uint8Array(slot.rawHex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(slot.rawHex.slice(index * 2, index * 2 + 2), 16);
  }
  const annotations = buildRawAnnotations(bytes, slot);
  const wrap = el('div', 'raw-table-wrap');
  const table = el('table', 'raw-bytes-table');
  const thead = document.createElement('thead');
  thead.innerHTML = '<tr><th>Slot offset</th><th>Len</th><th>Raw bytes (hex)</th><th>Annotation</th></tr>';
  const tbody = document.createElement('tbody');
  for (const annotation of annotations) {
    for (let start = annotation.offset; start < annotation.offset + annotation.length; start += 16) {
      const end = Math.min(annotation.offset + annotation.length, start + 16);
      const length = end - start;
      const row = el('tr', 'raw-byte-row');
      row.dataset.offset = String(start);
      row.dataset.length = String(length);
      row.append(el('td', 'raw-offset', length === 1 ? `0x${hex4(start)}` : `0x${hex4(start)}..0x${hex4(end - 1)}`));
      row.append(el('td', 'raw-length', String(length)));
      const hexBytes = Array.from(bytes.subarray(start, end)).map((value) => hex2(value)).join(' ');
      row.append(el('td', 'raw-hex', hexBytes));
      const annotationCell = el('td', 'raw-annotation');
      annotationCell.append(el(
        'span',
        'raw-annotation-label',
        start > annotation.offset ? `${annotation.label} (continued)` : annotation.label
      ));
      if (annotation.detail && start === annotation.offset) {
        annotationCell.append(el('span', 'raw-annotation-detail', annotation.detail));
      }
      row.append(annotationCell);
      tbody.append(row);
    }
  }
  table.append(thead, tbody);
  wrap.append(table);
  card.append(wrap);
  container.append(card);
}

function copyTemplateBodyInModel(model, sourceIndex, targetIndex) {
  const source = model.templates[sourceIndex];
  const target = model.party[targetIndex];
  const body = JSON.parse(JSON.stringify(source));
  delete body.name;
  model.party[targetIndex] = { name: target.name.slice(), ...body };
}

function buildTemplateCopyBlock(slot) {
  const block = el('div', 'form-block template-copy-block');
  block.append(el('h4', null, 'Copy template body to a party member'));
  const grid = el('div', 'field-grid compact');

  const sourceWrap = el('label', 'field');
  sourceWrap.append(el('span', null, 'Copy from template'));
  const sourceOptions = slot.model.templates.map((template, index) => {
    const character = characterFor(template.characterId);
    const name = character && character.name ? character.name : '(blank table slot)';
    return `<option value="${index}">Template ${index + 1} - ${escapeHtml(name)} (ID 0x${hex2(template.characterId)})</option>`;
  }).join('');
  const sourceSelect = document.createElement('select');
  sourceSelect.innerHTML = sourceOptions;
  sourceSelect.value = String(state.editingTemplate !== null ? state.editingTemplate : 0);
  sourceSelect.setAttribute('aria-label', 'Copy template source');
  sourceSelect.title = 'Out-of-party template body at slot+0x1C8 + id*0x44';
  sourceWrap.append(sourceSelect);

  const targetWrap = el('label', 'field');
  targetWrap.append(el('span', null, 'To party member'));
  const targetOptions = slot.model.party.map((member, index) => {
    const character = characterFor(member.characterId);
    const name = (character && character.name) || decodeName(member.name) || '(blank)';
    const placeholder = index < slot.model.world.partyCount ? '' : ' (placeholder)';
    return `<option value="${index}">#${index + 1} ${escapeHtml(name)}${placeholder} [ID 0x${hex2(member.characterId)}, cell ${slot.model.world.formation[index]}]</option>`;
  }).join('');
  const targetSelect = document.createElement('select');
  targetSelect.innerHTML = targetOptions;
  targetSelect.value = String(clampMember(state.selectedMember));
  targetSelect.setAttribute('aria-label', 'Copy template target');
  targetWrap.append(targetSelect);

  grid.append(sourceWrap, targetWrap);

  const actionRow = el('div', 'copy-row');
  const copyButton = document.createElement('button');
  copyButton.type = 'button';
  copyButton.className = 'mini-btn';
  copyButton.id = 'copy-template-btn';
  copyButton.textContent = 'Copy template body';
  copyButton.setAttribute('aria-label', 'Copy template body to party member');
  copyButton.addEventListener('click', () => {
    const sourceIndex = Number(sourceSelect.value);
    const targetIndex = Number(targetSelect.value);
    if (!Number.isInteger(sourceIndex) || sourceIndex < 0 || sourceIndex >= slot.model.templates.length ||
        !Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex >= slot.model.party.length) {
      showBanner('Choose a source template and target party member.', 'error');
      return;
    }
    const sourceTemplate = slot.model.templates[sourceIndex];
    const sourceCharacter = characterFor(sourceTemplate.characterId);
    const sourceName = sourceCharacter && sourceCharacter.name ? sourceCharacter.name : '(blank table slot)';
    const targetName = memberDisplayName(slot, targetIndex);
    const targetCell = slot.model.world.formation[targetIndex];
    copyTemplateBodyInModel(slot.model, sourceIndex, targetIndex);
    state.selectedMember = targetIndex;
    markDirty();
    renderEditor();
    showBanner(
      `Copied template ${sourceIndex + 1} (${sourceName}) body into party member #${targetIndex + 1} ${targetName}. ` +
      `The target's 8-byte name codes and formation cell ${targetCell} were kept; the active member count is unchanged. ` +
      'This is an unsaved edit; Revert restores the previous record.',
      'info',
      7000
    );
  });
  actionRow.append(copyButton);
  block.append(grid, actionRow, el('p', 'hint-text',
    'Copies the modeled 0x44-byte template body (character ID, sex/hand, status words, HP/WP, stats, magic columns, armor, and weapons) into the chosen party record. Template bodies do not store the 8-byte name span, so the target keeps its existing name codes; its formation cell and the active member count are unchanged. Edit the target name in the Party tab if needed.'));
  return block;
}

function renderTemplateEditor(article, slot, template, index, elements) {
  const prefix = `Template ${index + 1}`;
  const base = TEMPLATE_OFFSET + index * TEMPLATE_BODY_SIZE;
  const editor = el('div', 'template-editor');

  const identityBlock = el('div', 'form-block');
  identityBlock.append(el('h4', null, 'Identity and record words'));
  const identityGrid = el('div', 'field-grid compact');
  const idWrap = el('label', 'field');
  idWrap.append(el('span', null, 'Character ID (0-59)'));
  const idInfo = el('small');
  const updateIdInfo = () => {
    const entry = characterFor(template.characterId);
    idInfo.textContent = entry
      ? `${entry.hex} ${entry.name || '(blank table slot)'}${entry.role ? ` | ${entry.role}` : ''}`
      : 'Unknown character ID';
  };
  const idSelect = createSelect(characterOptionsHtml(), template.characterId, (value) => {
    template.characterId = value;
    renderEditor();
  }, `${prefix} character ID`);
  idSelect.title = 'Template body+0x00 (packed record +0x08); names come from the 60-slot character table';
  updateIdInfo();
  idWrap.append(idSelect, idInfo);
  identityGrid.append(
    idWrap,
    numberField({
      label: 'Sex/hand byte (0-255)',
      ariaLabel: `${prefix} sex/hand byte`,
      value: template.sexHand,
      min: 0,
      max: 255,
      onChange: (value) => { template.sexHand = value; },
      hint: 'body+0x01'
    }),
    numberField({
      label: 'Status word (0-65535)',
      ariaLabel: `${prefix} status word`,
      value: template.statusWord,
      min: 0,
      max: 65535,
      onChange: (value) => { template.statusWord = value; },
      hint: 'body+0x02..0x03, 16-bit LE'
    }),
    numberField({
      label: 'Reserved word (0-65535)',
      ariaLabel: `${prefix} reserved word`,
      value: template.reservedWord,
      min: 0,
      max: 65535,
      onChange: (value) => { template.reservedWord = value; },
      hint: 'body+0x08..0x09, 16-bit LE'
    }),
    numberField({
      label: 'State gate word (0-65535)',
      ariaLabel: `${prefix} state gate word`,
      value: template.stateGate,
      min: 0,
      max: 65535,
      onChange: (value) => { template.stateGate = value; },
      hint: 'body+0x0A..0x0B, 16-bit LE'
    }),
    numberField({
      label: 'Armor lead byte (0-255)',
      ariaLabel: `${prefix} armor lead byte`,
      value: template.armorLead,
      min: 0,
      max: 255,
      onChange: (value) => { template.armorLead = value; },
      hint: 'body+0x23'
    })
  );
  identityBlock.append(identityGrid);
  editor.append(identityBlock);

  const vitalBlock = el('div', 'form-block');
  vitalBlock.append(el('h4', null, 'Vitals'));
  const vitals = el('div', 'field-grid');
  vitals.append(
    numberField({
      label: 'HP',
      ariaLabel: `${prefix} HP`,
      value: template.hp,
      min: 0,
      max: 65535,
      onChange: (value) => { template.hp = value; },
      hint: 'body+0x04..0x05, 16-bit LE'
    }),
    numberField({
      label: 'Max HP',
      ariaLabel: `${prefix} max HP`,
      value: template.maxHp,
      min: 0,
      max: 65535,
      onChange: (value) => { template.maxHp = value; },
      hint: 'body+0x06..0x07, 16-bit LE'
    }),
    numberField({
      label: 'WP',
      ariaLabel: `${prefix} WP`,
      value: template.wp,
      min: 0,
      max: 255,
      onChange: (value) => { template.wp = value; },
      hint: 'body+0x43'
    }),
    numberField({
      label: 'Max WP',
      ariaLabel: `${prefix} max WP`,
      value: template.maxWp,
      min: 0,
      max: 255,
      onChange: (value) => { template.maxWp = value; },
      hint: 'body+0x42'
    })
  );
  vitalBlock.append(vitals);
  editor.append(vitalBlock);

  const statBlock = el('div', 'form-block');
  statBlock.append(el('h4', null, 'Attributes'));
  const stats = el('div', 'field-grid compact');
  template.stats.forEach((value, statIndex) => {
    const statLabel = STAT_LABELS[statIndex] || `Stat ${statIndex + 1}`;
    stats.append(numberField({
      label: statLabel,
      ariaLabel: `${prefix} ${statLabel}`,
      value,
      min: 0,
      max: 255,
      onChange: (next) => { template.stats[statIndex] = next; },
      hint: `body+0x${hex2(0x0C + statIndex)}`
    }));
  });
  statBlock.append(stats);
  editor.append(statBlock);

  const magicBlock = el('div', 'form-block');
  magicBlock.append(el('h4', null, 'Magic columns (body+0x14..0x22)'));
  const magicWrap = el('div', 'table-wrap');
  const magicTable = el('table', 'magic-table template-edit-table');
  const magicHead = document.createElement('thead');
  magicHead.innerHTML = '<tr><th>Column</th><th>Active element</th><th>Current (0-127)</th><th>Max (0-255)</th><th>Mask (0-255)</th><th>Spells (verified bit order)</th></tr>';
  const magicBody = document.createElement('tbody');
  template.magic.forEach((magic, column) => {
    const row = el('tr');
    const columnCell = el('td');
    columnCell.append(
      el('div', null, `Column ${column + 1}`),
      el('div', 'slot-detail', `body+0x${hex2(0x14 + column)} current, +0x${hex2(0x19 + column)} max, +0x${hex2(0x1E + column)} mask`)
    );
    const firstElement = elements[column * 2];
    const secondElement = elements[column * 2 + 1];
    const elementOptions = `<option value="0">${escapeHtml(firstElement ? firstElement.name : `Element ${column * 2}`)}</option>` +
      `<option value="1">${escapeHtml(secondElement ? secondElement.name : `Element ${column * 2 + 1}`)}</option>`;
    const elementCell = el('td');
    const currentCell = el('td');
    const maxCell = el('td');
    const maskCell = el('td');
    const spellsCell = el('td');
    let maskInput = null;

    const updateCheckboxStates = () => {
      for (const checkbox of spellsCell.querySelectorAll('input[type="checkbox"]')) {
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
      spellsCell.innerHTML = '';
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
        checkbox.setAttribute('aria-label', `${prefix} ${elementInfo.name} bit ${spell.bit}: ${spell.name}`);
        checkbox.addEventListener('change', () => {
          let nextMask = 0;
          for (const box of spellsCell.querySelectorAll('input[type="checkbox"]')) {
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
      spellsCell.append(head, list);
    };
    const updateSpells = () => {
      const elementInfo = magic.stored === 0 ? firstElement : secondElement;
      if (!elementInfo || !Array.isArray(elementInfo.spells)) {
        spellsCell.innerHTML = '';
        spellsCell.append(el('span', 'template-magic-spells', 'No spell table loaded.'));
        return;
      }
      buildSpellChecks(elementInfo);
    };

    elementCell.append(createSelect(elementOptions, magic.stored, (value) => {
      magic.stored = value;
      updateSpells();
    }, `${prefix} column ${column + 1} active element`));
    currentCell.append(numberInput({
      value: magic.current,
      min: 0,
      max: 127,
      ariaLabel: `${prefix} column ${column + 1} current level`,
      onChange: (value) => { magic.current = value; }
    }));
    maxCell.append(numberInput({
      value: magic.max,
      min: 0,
      max: 255,
      ariaLabel: `${prefix} column ${column + 1} max level`,
      onChange: (value) => { magic.max = value; }
    }));
    maskInput = numberInput({
      value: magic.mask,
      min: 0,
      max: 255,
      ariaLabel: `${prefix} column ${column + 1} spell mask`,
      onChange: (value) => {
        magic.mask = value;
        updateCheckboxStates();
      }
    });
    maskInput.title = 'Raw mask byte; kept in sync with the spell checkboxes';
    maskCell.append(maskInput);
    updateSpells();
    row.append(columnCell, elementCell, currentCell, maxCell, maskCell, spellsCell);
    magicBody.append(row);
  });
  magicTable.append(magicHead, magicBody);
  magicWrap.append(magicTable);
  magicBlock.append(
    magicWrap,
    el('p', 'hint-text', 'Bit 7 of the current byte selects the paired element. Mask 0xFF = all eight spells; the numeric mask and checkboxes stay in sync. The verified order is bit i (0x01 = bit 0) = the i-th spell in the active element\'s list; switching the active element reuses the same mask byte for its paired element.')
  );
  editor.append(magicBlock);

  const armorBlock = el('div', 'form-block');
  armorBlock.append(el('h4', null, 'Armor (seven ID/auxiliary pairs, body+0x24..0x31)'));
  const armorWrap = el('div', 'table-wrap');
  const armorTable = el('table', 'weapons-table template-edit-table');
  const armorHead = document.createElement('thead');
  armorHead.innerHTML = '<tr><th>Armor slot</th><th>Item</th><th>Auxiliary byte (0-255)</th></tr>';
  const armorBody = document.createElement('tbody');
  template.armor.forEach((armorId, armorIndex) => {
    const armorLabel = ARMOR_LABELS[armorIndex] || `Armor ${armorIndex + 1}`;
    const row = el('tr');
    const labelCell = el('td');
    labelCell.append(
      el('div', null, armorLabel),
      el('div', 'slot-detail', `body+0x${hex2(0x24 + armorIndex * 2)} item, +0x${hex2(0x25 + armorIndex * 2)} aux`)
    );
    const itemCell = el('td');
    itemCell.append(createItemPicker({
      value: armorId,
      onChange: (value) => { template.armor[armorIndex] = value; },
      ariaLabel: `${prefix} ${armorLabel} armor item`
    }));
    const auxCell = el('td');
    auxCell.append(numberInput({
      value: template.armorAux[armorIndex],
      min: 0,
      max: 255,
      ariaLabel: `${prefix} ${armorLabel} armor auxiliary byte`,
      onChange: (value) => { template.armorAux[armorIndex] = value; }
    }));
    row.append(labelCell, itemCell, auxCell);
    armorBody.append(row);
  });
  armorTable.append(armorHead, armorBody);
  armorWrap.append(armorTable);
  armorBlock.append(armorWrap);
  editor.append(armorBlock);

  const weaponBlock = el('div', 'form-block');
  weaponBlock.append(el('h4', null, 'Weapons (eight ID/uses pairs, body+0x32..0x41)'));
  const weaponWrap = el('div', 'table-wrap');
  const weaponTable = el('table', 'weapons-table template-edit-table');
  const weaponHead = document.createElement('thead');
  weaponHead.innerHTML = '<tr><th>Weapon slot</th><th>Weapon item</th><th>Uses / level (0-255)</th></tr>';
  const weaponBody = document.createElement('tbody');
  template.weapons.forEach((weapon, weaponIndex) => {
    const row = el('tr');
    const labelCell = el('td');
    labelCell.append(
      el('div', null, `Weapon ${weaponIndex + 1}`),
      el('div', 'slot-detail', `body+0x${hex2(0x32 + weaponIndex * 2)} item, +0x${hex2(0x33 + weaponIndex * 2)} uses`)
    );
    const itemCell = el('td');
    itemCell.append(createItemPicker({
      value: weapon.id,
      onChange: (value) => { weapon.id = value; },
      ariaLabel: `${prefix} Weapon ${weaponIndex + 1} item`
    }));
    const usesCell = el('td');
    usesCell.append(numberInput({
      value: weapon.uses,
      min: 0,
      max: 255,
      ariaLabel: `${prefix} Weapon ${weaponIndex + 1} uses or level`,
      onChange: (value) => { weapon.uses = value; }
    }));
    row.append(labelCell, itemCell, usesCell);
    weaponBody.append(row);
  });
  weaponTable.append(weaponHead, weaponBody);
  weaponWrap.append(weaponTable);
  weaponBlock.append(weaponWrap);
  editor.append(weaponBlock);

  editor.append(el('p', 'hint-text',
    `Edits patch the 0x44-byte template body at slot+0x${hex4(base)} and mark slot ${slot.index} dirty. ` +
    'Save changes writes the slot with a recalculated checksum and a backup; Done closes this editor without discarding unsaved edits, and Revert restores the last loaded values.'));
  article.append(editor);
}

function renderTemplates(container, slot) {
  const templates = Array.isArray(slot.model.templates) ? slot.model.templates : [];
  const card = editorCard(
    'Template roster - out-of-party characters',
    'The 23 saved character-template bodies at slot+0x1C8..0x7E3, one 0x44-byte body per template id 0..22 (packed record bytes +0x08..+0x4B, without the name span). These are the characters\' current out-of-party state in the save; names come from the 60-slot character table. Use Edit on a card to patch that template body; edits mark the slot dirty and are written only with Save changes.'
  );
  if (!templates.length) {
    card.append(el('p', 'empty-note', 'This slot model has no template roster.'));
    container.append(card);
    return;
  }

  const summary = el('div', 'template-summary');
  summary.append(
    el('span', 'pill ok', `${templates.length} templates`),
    el('span', null, 'slot+0x01C8..0x07E3'),
    el('span', null, '0x44 bytes each'),
    el('span', 'pill ok', 'Editable')
  );
  if (state.editingTemplate !== null) {
    summary.append(el('span', 'pill warn', `Editing template ${state.editingTemplate + 1}`));
  }
  card.append(summary);
  card.append(buildTemplateCopyBlock(slot));

  const elements = (state.config && state.config.elements) || [];
  const roster = el('div', 'template-roster');
  templates.forEach((template, index) => {
    const base = TEMPLATE_OFFSET + index * TEMPLATE_BODY_SIZE;
    const character = characterFor(template.characterId);
    const characterName = character && character.name ? character.name : '(blank table slot)';
    const roleText = character && character.role ? ` (${character.role})` : '';
    const editing = state.editingTemplate === index;
    const article = el('article', `template-card${editing ? ' is-editing' : ''}`);
    article.dataset.templateIndex = String(index);
    article.dataset.offset = String(base);

    const head = el('div', 'template-card-head');
    const heading = el('div');
    heading.append(el('h4', null, `Template ${index + 1}`));
    const characterLine = el('p', 'template-character');
    characterLine.append(
      el('span', 'template-character-name', characterName),
      el('span', 'template-character-id', `ID 0x${hex2(template.characterId)}${roleText}`)
    );
    heading.append(characterLine);
    const actions = el('div', 'template-card-actions');
    actions.append(el('span', 'template-offset', `slot+0x${hex4(base)}`));
    const editButton = document.createElement('button');
    editButton.type = 'button';
    editButton.className = 'mini-btn template-edit-btn';
    editButton.textContent = editing ? 'Done' : 'Edit';
    editButton.disabled = state.busy;
    editButton.setAttribute('aria-label', editing
      ? `Finish editing template ${index + 1}`
      : `Edit template ${index + 1}`);
    editButton.title = editing
      ? 'Close the editor; unsaved edits stay in the slot model until Save or Revert'
      : `Edit template ${index + 1} at slot+0x${hex4(base)}`;
    editButton.addEventListener('click', () => {
      if (state.busy) return;
      state.editingTemplate = editing ? null : index;
      renderEditor();
      updateSaveControls();
    });
    actions.append(editButton);
    head.append(heading, actions);
    article.append(head);

    if (editing) {
      renderTemplateEditor(article, slot, template, index, elements);
      roster.append(article);
      return;
    }

    const vitals = el('div', 'template-vitals');
    vitals.append(
      el('span', 'template-vital', `HP ${template.hp} / ${template.maxHp}`),
      el('span', 'template-vital', `WP ${template.wp} / ${template.maxWp}`)
    );
    article.append(vitals);
    article.append(el(
      'div',
      'template-raw-fields',
      `sex/hand 0x${hex2(template.sexHand)} · status 0x${hex4(template.statusWord)} · reserved 0x${hex4(template.reservedWord)} · state gate 0x${hex4(template.stateGate)} · armor lead 0x${hex2(template.armorLead)}`
    ));

    const statsSection = el('div', 'template-section');
    statsSection.append(el('h5', null, 'Attributes'));
    const statGrid = el('div', 'template-stats');
    template.stats.forEach((value, statIndex) => {
      const stat = el('div', 'template-stat');
      stat.append(
        el('span', 'template-stat-label', STAT_LABELS[statIndex] || `Stat ${statIndex + 1}`),
        el('span', 'template-stat-value', String(value))
      );
      statGrid.append(stat);
    });
    statsSection.append(statGrid);
    article.append(statsSection);

    const magicSection = el('div', 'template-section');
    magicSection.append(el('h5', null, 'Magic columns'));
    const magicList = el('div', 'template-magic');
    template.magic.forEach((magic, column) => {
      const element = elements[column * 2 + (magic.stored ? 1 : 0)] || null;
      const row = el('div', 'template-magic-row');
      row.append(
        el('span', 'template-magic-col', `Col ${column + 1}`),
        el('span', 'template-magic-element', element ? element.name : `Element ${column * 2 + (magic.stored ? 1 : 0)}`),
        el('span', 'template-magic-levels', `${magic.current} / ${magic.max}`),
        el('span', 'template-magic-mask', `mask 0x${hex2(magic.mask)}`)
      );
      if (magic.mask) {
        const spellNames = element && Array.isArray(element.spells)
          ? element.spells.filter((spell) => (magic.mask & spell.bitMask) !== 0).map((spell) => spell.name)
          : [];
        row.append(el('span', 'template-magic-spells', spellNames.length ? spellNames.join(', ') : 'no matching spell names'));
      }
      magicList.append(row);
    });
    magicSection.append(magicList);
    article.append(magicSection);

    const equipmentSection = el('div', 'template-section');
    equipmentSection.append(el('h5', null, 'Equipment'));
    const equipment = el('div', 'template-equipment');
    const armorParts = [];
    template.armor.forEach((id, armorIndex) => {
      if (id === 255) return;
      const aux = template.armorAux[armorIndex];
      armorParts.push(`${ARMOR_LABELS[armorIndex]} ${id} ${rawItemName(id)}${aux !== 255 ? ` (aux 0x${hex2(aux)})` : ''}`);
    });
    equipment.append(el('div', 'template-equipment-line', `Armor: ${armorParts.length ? armorParts.join('; ') : 'none equipped'}`));
    const weaponParts = [];
    template.weapons.forEach((weapon, weaponIndex) => {
      if (weapon.id === 255) return;
      weaponParts.push(`[${weaponIndex + 1}] ${weapon.id} ${rawItemName(weapon.id)} (uses ${weapon.uses})`);
    });
    equipment.append(el('div', 'template-equipment-line', `Weapons: ${weaponParts.length ? weaponParts.join('; ') : 'none equipped'}`));
    equipmentSection.append(equipment);
    article.append(equipmentSection);

    roster.append(article);
  });
  card.append(roster);
  container.append(card);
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
    fieldMapField({
      label: 'Field-map word (location)',
      value: world.mapWord,
      allowUnset: false,
      onChange: (next) => { world.mapWord = next; },
      hint: 'slot+0x809..0x80A, 16-bit LE ($7E:1009-$100A). Choose a verified name or type raw hex 0x0500-0x08FF.'
    }),
    numberField({ label: 'Coordinate X', value: world.coordX, min: 0, max: 255, onChange: (next) => { world.coordX = next; }, hint: 'slot+0x80B (left/right)' }),
    numberField({ label: 'Coordinate Y', value: world.coordY, min: 0, max: 255, onChange: (next) => { world.coordY = next; }, hint: 'slot+0x80C (up/down)' }),
    areaNameField({
      label: 'Save-screen area label (display only)',
      value: world.areaNameId,
      onChange: (next) => { world.areaNameId = next; updateSummaryAreaName(next); },
      hint: 'slot+0x9A3 ($7E:11A3), 8-bit label id. Printed by the $66 text command as the save-screen area name; does not change the field-map word, coordinates, or party location.'
    })
  );
  positionBlock.append(positionGrid);
  card.append(positionBlock);

  card.append(buildVehicleBlock(world));
  card.append(buildPreviousMapBlock(world));
  card.append(buildRegionUnlockBlock(world));
  card.append(buildAreaConditionBlock(world));

  const flagBlock = el('div', 'form-block');
  flagBlock.append(el('h4', null, 'Event rank and movement'));
  const flagGrid = el('div', 'field-grid');
  flagGrid.append(
    numberField({ label: 'Event rank', value: world.eventRank, min: 0, max: 65535, onChange: (next) => { world.eventRank = next; }, hint: 'slot+0x925, 16-bit LE' }),
    numberField({ label: 'Message speed', value: world.messageSpeed, min: 0, max: 15, onChange: (next) => { world.messageSpeed = next; }, hint: 'slot+0x922 low nibble (00 fastest, 0F slowest); upper nibble is preserved' }),
    numberField({ label: 'Facing', value: world.facing, min: 0, max: 3, onChange: (next) => { world.facing = next; }, hint: 'slot+0x9A0 bits 4-5' }),
    numberField({ label: 'Speed', value: world.speed, min: 0, max: 15, onChange: (next) => { world.speed = next; }, hint: 'slot+0x9A0 bits 0-3' })
  );
  flagBlock.append(flagGrid);
  card.append(flagBlock);

  container.append(card);
}

async function init() {
  cacheDom();
  initTheme();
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

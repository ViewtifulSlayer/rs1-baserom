import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startEditorServer } from '../server.mjs';
import { SLOT_SIZE, parseSaveFile } from '../save-format.mjs';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TEST_DIR, '..', '..', '..');
const HAWK_SRM = path.join(REPO_ROOT, 'work', 'artifacts', 'en-saves', 'hawk-complete.srm');
const JP_SRM = path.join(REPO_ROOT, 'work', 'artifacts', 'rs1-jp-save-20261208.srm');

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

async function closeServer(server) {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

async function withServer(run) {
  const { server, url } = await startEditorServer({ port: 0, repoRoot: REPO_ROOT });
  try {
    return await run(url);
  } finally {
    await closeServer(server);
  }
}

async function withTempSave(fixture, run) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rs1-save-editor-'));
  const savePath = path.join(dir, 'test.srm');
  await copyFile(fixture, savePath);
  try {
    return await withServer((url) => run({ url, dir, savePath }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function request(url, pathname, options = {}) {
  const response = await fetch(new URL(pathname, url), options);
  let json = null;
  try {
    json = await response.json();
  } catch {
    // Non-JSON responses are expected for static assets and favicon.
  }
  return { response, json };
}

function postJson(url, pathname, body) {
  return request(url, pathname, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

test('GET /api/config serves name tables, element spell lists, glyphs, and quick saves', async () => {
  await withServer(async (url) => {
    const { response, json } = await request(url, '/api/config');
    assert.equal(response.status, 200);
    assert.equal(json.ok, true);
    assert.equal(json.names.length, 504);
    assert.equal(json.names[0].en, 'Rapier');
    assert.equal(json.elements.length, 10);
    assert.equal(json.elements[0].name, 'Fire');
    assert.equal(json.elements[0].spells.length, 8);
    assert.equal(json.elements[0].spells[0].id, 256);
    assert.equal(json.elements[0].spells[0].bit, 0);
    assert.equal(json.elements[0].spells[0].bitMask, 1);
    assert.equal(json.elements[0].spells[0].name, 'Hellfire');
    assert.equal(json.elements[0].spells[7].bit, 7);
    assert.equal(json.elements[0].spells[7].name, 'Incinerate');
    assert.equal(json.elements[1].spells[2].name, 'Rain Call');
    assert.equal(json.elements[6].spells[0].name, 'Poison Gas');
    assert.equal(json.elements[6].spells[7].name, 'Death Hand');
    assert.equal(json.names[0].category, 'weapons');
    assert.equal(json.names[64].category, 'items');
    assert.equal(json.names[134].category, 'armor');
    assert.equal(json.names[230].category, 'keyItems');
    assert.equal(json.names[255].category, 'empty');
    for (let id = 0; id <= 255; id += 1) {
      assert.ok(json.names[id].category, `item ${id} should have a category`);
    }
    assert.equal(json.itemCategories.length, 7);
    assert.equal(json.characters.length, 60);
    assert.equal(json.characters[0].name, 'Albert');
    assert.equal(json.characters[3].name, 'Hawke');
    assert.equal(json.characters[11].name, 'Guella-Ha');
    assert.equal(json.characters[59].empty, true);
    assert.equal(json.fieldMaps.length, 7);
    assert.equal(json.fieldMapWordMin, 0x0500);
    assert.equal(json.fieldMapWordMax, 0x08FF);
    assert.deepEqual(
      json.fieldMaps.find((entry) => entry.word === 0x0612),
      {
        word: 0x0612,
        name: 'Crystal City',
        qualifier: 'field state',
        note: 'Crystal City field states hold 0x0612 with $1681 = 0F (RUNBOOK 5.26).'
      }
    );
    assert.equal(json.fieldMaps.find((entry) => entry.word === 0x080C).name, 'Frontier');
    assert.equal(json.fieldMaps.find((entry) => entry.word === 0x081D).name, 'Valhalland');
    assert.equal(json.areaNames.length, 72);
    assert.deepEqual(
      json.areaNames.find((entry) => entry.id === 0x2E),
      { id: 0x2E, label: 'isthmus', en: 'Isthmus', jp: 'イスマス' }
    );
    assert.equal(json.areaNames.find((entry) => entry.id === 0x4E).en, 'Last Dungeon');
    assert.equal(json.regionBits.length, 16);
    assert.equal(json.regionBits[10].name, 'Ligau Isle (fake)');
    assert.equal(json.regionPresets.find((preset) => preset.id === 'safe').value, 0xFB1F);
    assert.equal(json.areaConditionBytes.length, 10);
    assert.equal(json.areaConditionBytes[1].wram, 0x10A0);
    assert.equal(json.areaConditionBytes[1].bits[6].name, 'Doradol');
    assert.equal(json.areaConditionBytes[1].bits[6].broken, true);
    assert.deepEqual(
      json.areaConditionPresets.find((preset) => preset.id === 'safe').values,
      [0xFF, 0x37, 0xEF, 0x7F, 0x1F, 0xFF, 0x1F, 0x1F, 0x6F, 0xF0]
    );
    assert.ok(Array.isArray(json.glyphs.kana));
    assert.equal(json.glyphs.kana.length, 256);
    assert.equal(json.glyphs.kanji.length, 256);
    assert.ok(json.quickSaves.some((entry) => entry.path === 'work/artifacts/en-saves/hawk-complete.srm'));
  });
});

test('GET static assets and favicon are served', async () => {
  await withServer(async (url) => {
    const home = await fetch(new URL('/', url));
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-type'), /text\/html/);
    assert.match(await home.text(), /Romancing SaGa Save Editor/);

    const app = await request(url, '/app.js');
    assert.equal(app.response.status, 200);
    assert.match(app.response.headers.get('content-type'), /javascript/);

    const css = await request(url, '/style.css');
    assert.equal(css.response.status, 200);
    assert.match(css.response.headers.get('content-type'), /text\/css/);

    const favicon = await request(url, '/favicon.ico');
    assert.equal(favicon.response.status, 204);

    const missing = await request(url, '/api/unknown');
    assert.equal(missing.response.status, 404);
    assert.equal(missing.json.ok, false);
  });
});

test('POST /api/open parses both EN and JP .srm files', async () => {
  await withServer(async (url) => {
    const en = await postJson(url, '/api/open', { path: 'work/artifacts/en-saves/hawk-complete.srm' });
    assert.equal(en.response.status, 200);
    assert.equal(en.json.ok, true);
    assert.equal(en.json.size, 8192);
    assert.equal(en.json.hash.length, 64);
    assert.equal(en.json.slots.length, 3);
    assert.deepEqual(en.json.slots.map((slot) => slot.active), [true, true, true]);
    assert.equal(en.json.slots[0].model.world.gold, 5294);
    assert.equal(en.json.slots[0].rawHex.length, SLOT_SIZE * 2);
    assert.equal(en.json.slots[0].rawHex.slice(0x809 * 2, 0x80B * 2), '1A06');
    assert.equal(en.json.slots[0].model.world.partyCount, 6);
    assert.equal(en.json.slots[0].model.world.mapWord, 0x061A);
    assert.equal(en.json.slots[0].model.party[0].characterId, 3);
    assert.equal(en.json.slots[0].checksum.ok, true);

    const jp = await postJson(url, '/api/open', { path: 'work/artifacts/rs1-jp-save-20261208.srm' });
    assert.equal(jp.response.status, 200);
    assert.deepEqual(jp.json.slots.map((slot) => slot.active), [true, false, false]);
    assert.equal(jp.json.slots[0].model.inventory[0].id, 64);
    assert.equal(jp.json.slots[1].model, null);

    const absolute = await postJson(url, '/api/open', { path: HAWK_SRM });
    assert.equal(absolute.response.status, 200);
    assert.equal(absolute.json.path, HAWK_SRM);
  });
});

test('POST /api/save edits one slot in place, recalculates checksum, and writes backups', async () => {
  await withTempSave(HAWK_SRM, async ({ url, dir, savePath }) => {
    const originalBytes = await readFile(savePath);
    const opened = await postJson(url, '/api/open', { path: savePath });
    assert.equal(opened.response.status, 200);
    const openHash = opened.json.hash;
    const slot1 = opened.json.slots[0];
    const model = clone(slot1.model);
    model.world.gold = 1234;
    model.world.jewels = 7;
    model.world.mapWord = 0x0612;
    model.world.regionUnlocked = 0x1234;
    model.world.areaConditions[1] = 0x2A;
    model.world.partyCount = 4;
    model.world.currentVehicle = 3;
    model.world.vehicleCompanion = 3;
    model.world.vehicleRecords[0] = { mapWord: 0x0612, coordX: 12, coordY: 34 };
    model.world.previousMapWord = 0x0762;
    model.world.previousCoordX = 56;
    model.world.previousCoordY = 78;
    model.world.messageSpeed = 9;
    model.party[0].characterId = 0;
    model.party[0].sexHand = 0x80;
    model.party[0].statusWord = 0x1234;
    model.party[0].reservedWord = 0x5678;
    model.party[0].stateGate = 0x9ABC;
    model.party[0].armorLead = 0x22;
    model.party[0].armorAux[0] = 9;
    model.party[0].hp = 777;
    model.party[0].stats[0] = 88;
    model.party[0].magic[0] = { stored: 1, current: 42, max: 15, mask: 0xFF };
    model.party[2] = clone(model.party[0]);
    model.world.formation[2] = model.world.formation[0];
    model.inventory[0] = { id: 64, qty: 9 };

    const saved = await postJson(url, '/api/save', {
      path: savePath,
      hash: openHash,
      slotNumber: 1,
      model
    });
    assert.equal(saved.response.status, 200);
    assert.equal(saved.json.ok, true);
    assert.equal(saved.json.slotNumber, 1);
    assert.notEqual(saved.json.hash, openHash);
    assert.equal(saved.json.checksumAfter.ok, true);
    assert.equal(saved.json.checksumAfter.computed, saved.json.checksumAfter.stored);
    assert.equal(saved.json.backupPath, `${savePath}.bak`);
    assert.equal(saved.json.slots.length, 3);
    assert.equal(saved.json.slots[0].checksum.ok, true);

    const savedBytes = await readFile(savePath);
    assert.equal(savedBytes.length, originalBytes.length);
    assert.notDeepEqual(savedBytes, originalBytes);

    const backupBytes = await readFile(`${savePath}.bak`);
    assert.deepEqual(backupBytes, originalBytes);

    const reparsed = parseSaveFile(savedBytes);
    assert.equal(reparsed.slots[0].model.world.gold, 1234);
    assert.equal(reparsed.slots[0].model.world.jewels, 7);
    assert.equal(reparsed.slots[0].model.world.mapWord, 0x0612);
    assert.equal(reparsed.slots[0].model.world.regionUnlocked, 0x1234);
    assert.equal(reparsed.slots[0].model.world.areaConditions[1], 0x2A);
    assert.equal(reparsed.slots[0].model.world.currentVehicle, 3);
    assert.equal(reparsed.slots[0].model.world.vehicleCompanion, 3);
    assert.deepEqual(reparsed.slots[0].model.world.vehicleRecords[0], { mapWord: 0x0612, coordX: 12, coordY: 34 });
    assert.equal(reparsed.slots[0].model.world.previousMapWord, 0x0762);
    assert.equal(reparsed.slots[0].model.world.previousCoordX, 56);
    assert.equal(reparsed.slots[0].model.world.previousCoordY, 78);
    assert.equal(reparsed.slots[0].model.world.messageSpeed, 9);
    assert.equal(reparsed.slots[0].model.world.partyCount, 4);
    assert.equal(reparsed.slots[0].model.party[0].characterId, 0);
    assert.equal(reparsed.slots[0].model.party[0].sexHand, 0x80);
    assert.equal(reparsed.slots[0].model.party[0].statusWord, 0x1234);
    assert.equal(reparsed.slots[0].model.party[0].reservedWord, 0x5678);
    assert.equal(reparsed.slots[0].model.party[0].stateGate, 0x9ABC);
    assert.equal(reparsed.slots[0].model.party[0].armorLead, 0x22);
    assert.equal(reparsed.slots[0].model.party[0].armorAux[0], 9);
    assert.equal(reparsed.slots[0].model.party[0].hp, 777);
    assert.deepEqual(reparsed.slots[0].model.party[2], reparsed.slots[0].model.party[0]);
    assert.equal(reparsed.slots[0].model.world.formation[2], reparsed.slots[0].model.world.formation[0]);
    assert.deepEqual(
      savedBytes.subarray(0x98, 0x98 + 0x4C),
      savedBytes.subarray(0, 0x4C),
      'copied member record should match its source byte-for-byte'
    );
    assert.equal(reparsed.slots[0].model.inventory[0].id, 64);
    assert.equal(reparsed.slots[0].model.inventory[0].qty, 9);
    assert.equal(reparsed.slots[0].checksum.ok, true);
    for (const slotIndex of [1, 2]) {
      const start = slotIndex * SLOT_SIZE;
      assert.deepEqual(
        savedBytes.subarray(start, start + SLOT_SIZE),
        originalBytes.subarray(start, start + SLOT_SIZE),
        `slot ${slotIndex + 1} must be untouched`
      );
    }

    const stale = await postJson(url, '/api/save', {
      path: savePath,
      hash: openHash,
      slotNumber: 1,
      model
    });
    assert.equal(stale.response.status, 409);
    assert.equal(stale.json.ok, false);
    assert.match(stale.json.error, /changed on disk/i);

    const secondModel = clone(saved.json.slots[0].model);
    secondModel.world.gold = 4321;
    const second = await postJson(url, '/api/save', {
      path: savePath,
      hash: saved.json.hash,
      slotNumber: 1,
      model: secondModel
    });
    assert.equal(second.response.status, 200);
    assert.equal(second.json.backupPath, `${savePath}.bak.1`);
    assert.deepEqual(await readFile(`${savePath}.bak`), originalBytes);
    assert.deepEqual(await readFile(`${savePath}.bak.1`), savedBytes);
    assert.equal(parseSaveFile(await readFile(savePath)).slots[0].model.world.gold, 4321);
    assert.equal((await readdir(dir)).filter((name) => name.startsWith('test.srm')).sort().join(','), 'test.srm,test.srm.bak,test.srm.bak.1');
  });
});

test('POST /api/copy-slot copies one slot with backups, checksum validation, and overwrite protection', async () => {
  await withTempSave(JP_SRM, async ({ url, dir, savePath }) => {
    const originalBytes = await readFile(savePath);
    const opened = await postJson(url, '/api/open', { path: savePath });
    assert.equal(opened.json.slots[0].active, true);
    assert.equal(opened.json.slots[1].active, false);
    const openHash = opened.json.hash;

    const copied = await postJson(url, '/api/copy-slot', {
      path: savePath,
      hash: openHash,
      sourceSlot: 1,
      targetSlot: 2
    });
    assert.equal(copied.response.status, 200);
    assert.equal(copied.json.ok, true);
    assert.equal(copied.json.sourceSlot, 1);
    assert.equal(copied.json.targetSlot, 2);
    assert.equal(copied.json.overwritten, false);
    assert.equal(copied.json.checksumAfter.ok, true);
    assert.equal(copied.json.sourceChecksum.ok, true);
    assert.equal(copied.json.backupPath, `${savePath}.bak`);
    assert.equal(copied.json.slots[1].active, true);
    assert.equal(copied.json.slots[1].checksum.ok, true);
    assert.deepEqual(copied.json.slots[1].model, opened.json.slots[0].model);

    const savedBytes = await readFile(savePath);
    assert.deepEqual(savedBytes.subarray(0, SLOT_SIZE), originalBytes.subarray(0, SLOT_SIZE));
    assert.deepEqual(savedBytes.subarray(SLOT_SIZE, SLOT_SIZE * 2), originalBytes.subarray(0, SLOT_SIZE));
    assert.deepEqual(savedBytes.subarray(SLOT_SIZE * 2, SLOT_SIZE * 3), originalBytes.subarray(SLOT_SIZE * 2, SLOT_SIZE * 3));
    assert.deepEqual(await readFile(`${savePath}.bak`), originalBytes);

    const refused = await postJson(url, '/api/copy-slot', {
      path: savePath,
      hash: copied.json.hash,
      sourceSlot: 1,
      targetSlot: 2
    });
    assert.equal(refused.response.status, 400);
    assert.match(refused.json.error, /active.*overwrite/i);
    assert.deepEqual(await readFile(savePath), savedBytes);
    await assert.rejects(stat(`${savePath}.bak.1`), { code: 'ENOENT' });

    const overwritten = await postJson(url, '/api/copy-slot', {
      path: savePath,
      hash: copied.json.hash,
      sourceSlot: 1,
      targetSlot: 2,
      overwrite: true
    });
    assert.equal(overwritten.response.status, 200);
    assert.equal(overwritten.json.overwritten, true);
    assert.equal(overwritten.json.backupPath, `${savePath}.bak.1`);
    assert.equal(overwritten.json.checksumAfter.ok, true);
    assert.deepEqual(await readFile(`${savePath}.bak`), originalBytes);
    assert.deepEqual(await readFile(`${savePath}.bak.1`), savedBytes);

    const stale = await postJson(url, '/api/copy-slot', {
      path: savePath,
      hash: openHash,
      sourceSlot: 1,
      targetSlot: 3
    });
    assert.equal(stale.response.status, 409);
    assert.match(stale.json.error, /changed on disk/i);

    const same = await postJson(url, '/api/copy-slot', {
      path: savePath,
      hash: overwritten.json.hash,
      sourceSlot: 1,
      targetSlot: 1
    });
    assert.equal(same.response.status, 400);
    assert.match(same.json.error, /must be different/i);

    const emptySource = await postJson(url, '/api/copy-slot', {
      path: savePath,
      hash: overwritten.json.hash,
      sourceSlot: 3,
      targetSlot: 2,
      overwrite: true
    });
    assert.equal(emptySource.response.status, 400);
    assert.match(emptySource.json.error, /empty or invalid/i);

    assert.deepEqual(
      (await readdir(dir)).filter((name) => name.startsWith('test.srm')).sort(),
      ['test.srm', 'test.srm.bak', 'test.srm.bak.1']
    );
  });
});

test('POST /api/save rejects invalid paths, hashes, slots, and models without writing', async () => {
  await withTempSave(HAWK_SRM, async ({ url, dir, savePath }) => {
    const originalBytes = await readFile(savePath);
    const opened = await postJson(url, '/api/open', { path: savePath });
    const { hash, slots } = opened.json;

    const cases = [
      [{ path: 'not-a-save.txt', hash, slotNumber: 1, model: clone(slots[0].model) }, 400, /\.srm/],
      [{ path: path.join(dir, 'missing.srm'), hash, slotNumber: 1, model: clone(slots[0].model) }, 404, /not found/i],
      [{ path: savePath, hash: 'bad', slotNumber: 1, model: clone(slots[0].model) }, 400, /hash/i],
      [{ path: savePath, hash, slotNumber: 4, model: clone(slots[0].model) }, 400, /between 1 and 3/i],
      [{ path: savePath, hash, model: clone(slots[0].model) }, 400, /between 1 and 3/i]
    ];
    for (const [body, status, pattern] of cases) {
      const result = await postJson(url, '/api/save', body);
      assert.equal(result.response.status, status, JSON.stringify(body));
      assert.equal(result.json.ok, false);
      assert.match(result.json.error, pattern);
    }

    const badModel = clone(slots[0].model);
    badModel.party[0].hp = 70000;
    const bad = await postJson(url, '/api/save', { path: savePath, hash, slotNumber: 1, model: badModel });
    assert.equal(bad.response.status, 400);
    assert.match(bad.json.error, /HP/);

    const badParty = clone(slots[0].model);
    badParty.party.pop();
    const badPartyResult = await postJson(url, '/api/save', { path: savePath, hash, slotNumber: 1, model: badParty });
    assert.equal(badPartyResult.response.status, 400);
    assert.match(badPartyResult.json.error, /length 6/);

    const badJson = await request(url, '/api/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not json'
    });
    assert.equal(badJson.response.status, 400);
    assert.match(badJson.json.error, /valid JSON/);

    assert.deepEqual(await readFile(savePath), originalBytes);
    await assert.rejects(stat(`${savePath}.bak`), { code: 'ENOENT' });
  });
});

test('POST /api/save refuses to edit an empty slot', async () => {
  await withTempSave(JP_SRM, async ({ url, savePath }) => {
    const originalBytes = await readFile(savePath);
    const opened = await postJson(url, '/api/open', { path: savePath });
    assert.equal(opened.json.slots[2].active, false);
    const result = await postJson(url, '/api/save', {
      path: savePath,
      hash: opened.json.hash,
      slotNumber: 3,
      model: clone(opened.json.slots[0].model)
    });
    assert.equal(result.response.status, 400);
    assert.match(result.json.error, /empty or invalid/i);
    assert.deepEqual(await readFile(savePath), originalBytes);
    await assert.rejects(stat(`${savePath}.bak`), { code: 'ENOENT' });
  });
});

test('POST /api/open-dropped and /api/save-dropped validate payloads and preserve backups at a chosen destination', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'rs1-save-editor-dropped-'));
  const originalBytes = await readFile(HAWK_SRM);
  const dataBase64 = originalBytes.toString('base64');
  const { server, url } = await startEditorServer({
    port: 0,
    repoRoot: REPO_ROOT,
    defaultSaveDir: dir
  });
  try {
    const config = await request(url, '/api/config');
    assert.equal(config.response.status, 200);
    assert.equal(config.json.defaultSaveDir, dir);

    const pickRoute = await postJson(url, '/api/pick-file', {});
    assert.equal(pickRoute.response.status, 404);

    const dropped = await postJson(url, '/api/open-dropped', {
      fileName: String.raw`C:\saves\hawk.srm`,
      dataBase64
    });
    assert.equal(dropped.response.status, 200);
    assert.equal(dropped.json.ok, true);
    assert.equal(dropped.json.imported, true);
    assert.equal(dropped.json.fileName, 'hawk.srm');
    assert.equal(dropped.json.path, undefined);
    assert.equal(dropped.json.slots.length, 3);
    assert.equal(dropped.json.slots[0].model.world.gold, 5294);
    assert.equal(dropped.json.hash.length, 64);

    for (const body of [
      { fileName: 'not-a-save.txt', dataBase64 },
      { fileName: 'bad.srm', dataBase64: 'not base64!' },
      { fileName: 'short.srm', dataBase64: Buffer.from('abc').toString('base64') }
    ]) {
      const invalid = await postJson(url, '/api/open-dropped', body);
      assert.equal(invalid.response.status, 400, JSON.stringify(body));
      assert.equal(invalid.json.ok, false);
    }

    const model = clone(dropped.json.slots[0].model);
    model.world.gold = 4321;
    const missingDestination = await postJson(url, '/api/save-dropped', {
      fileName: 'hawk.srm',
      dataBase64,
      hash: dropped.json.hash,
      slotNumber: 1,
      model
    });
    assert.equal(missingDestination.response.status, 400);
    assert.match(missingDestination.json.error, /destination .* path is required/i);

    const badDestination = await postJson(url, '/api/save-dropped', {
      fileName: 'hawk.srm',
      dataBase64,
      hash: dropped.json.hash,
      slotNumber: 1,
      model,
      destination: path.join(dir, 'not-a-save.txt')
    });
    assert.equal(badDestination.response.status, 400);
    assert.match(badDestination.json.error, /Only \.srm save files/);

    const target = path.join(dir, 'saved.srm');
    const saved = await postJson(url, '/api/save-dropped', {
      fileName: 'hawk.srm',
      dataBase64,
      hash: dropped.json.hash,
      slotNumber: 1,
      model,
      destination: target
    });
    assert.equal(saved.response.status, 200);
    assert.equal(saved.json.path, target);
    assert.equal(saved.json.backupPath, null);
    assert.equal(saved.json.checksumAfter.ok, true);
    const firstBytes = await readFile(target);
    assert.equal(parseSaveFile(firstBytes).slots[0].model.world.gold, 4321);

    const secondModel = clone(dropped.json.slots[0].model);
    secondModel.world.gold = 9999;
    const overwritten = await postJson(url, '/api/save-dropped', {
      fileName: 'hawk.srm',
      dataBase64,
      hash: dropped.json.hash,
      slotNumber: 1,
      model: secondModel,
      destination: target
    });
    assert.equal(overwritten.response.status, 200);
    assert.equal(overwritten.json.backupPath, `${target}.bak`);
    assert.deepEqual(await readFile(`${target}.bak`), firstBytes);
    assert.equal(parseSaveFile(await readFile(target)).slots[0].model.world.gold, 9999);

    const stale = await postJson(url, '/api/save-dropped', {
      fileName: 'hawk.srm',
      dataBase64,
      hash: '0'.repeat(64),
      slotNumber: 1,
      model,
      destination: target
    });
    assert.equal(stale.response.status, 409);
    assert.match(stale.json.error, /hash/i);
  } finally {
    await closeServer(server);
    await rm(dir, { recursive: true, force: true });
  }
});


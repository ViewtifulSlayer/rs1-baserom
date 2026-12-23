import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TEST_DIR, '..', '..', '..');
const EXE_PATH = process.env.RS1_SAVE_EDITOR_EXE
  ? path.resolve(process.env.RS1_SAVE_EDITOR_EXE)
  : path.join(REPO_ROOT, 'work', 'build', 'rs1-save-editor.exe');
const HAWK_SRM = path.join(REPO_ROOT, 'work', 'artifacts', 'en-saves', 'hawk-complete.srm');

function startExe(exePath, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(exePath, ['--no-open', '--port=0'], {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      reject(new Error(`exe did not report its URL within 30s.\nstdout:\n${stdout}\nstderr:\n${stderr}`));
    }, 30000);

    const inspectOutput = () => {
      const match = stdout.match(/RS1 Save Editor running at (http:\/\/127\.0\.0\.1:(\d+)\/)/);
      if (!match || settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        child,
        url: match[1],
        port: Number(match[2]),
        output: () => ({ stdout, stderr })
      });
    };

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      inspectOutput();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.on('exit', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`exe exited before listening (code ${code}).\nstdout:\n${stdout}\nstderr:\n${stderr}`));
    });
  });
}

async function stopExe(handle) {
  if (handle.child.exitCode !== null) return;
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try { handle.child.kill('SIGKILL'); } catch { /* already gone */ }
      resolve();
    }, 5000);
    handle.child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    handle.child.kill();
  });
}

async function requestJson(url, pathname, body) {
  const options = body === undefined
    ? undefined
    : {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      };
  const response = await fetch(new URL(pathname, url), options);
  return { response, json: await response.json() };
}

test('portable exe serves embedded assets, opens and saves a .srm, and runs the CLI', async () => {
  assert.ok(existsSync(EXE_PATH), `Portable exe not found at ${EXE_PATH}. Run: npm run save-editor:build-exe`);
  assert.ok(existsSync(HAWK_SRM), `Fixture save not found at ${HAWK_SRM}`);

  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'rs1-save-editor-exe-'));
  const runnableExe = path.join(tempDir, 'rs1-save-editor.exe');
  const savePath = path.join(tempDir, 'smoke.srm');
  await copyFile(EXE_PATH, runnableExe);
  await copyFile(HAWK_SRM, savePath);
  const originalBytes = await readFile(savePath);

  let handle = null;
  try {
    handle = await startExe(runnableExe, tempDir);
    assert.ok(handle.port > 0);
    const exeInfo = await stat(EXE_PATH);
    assert.ok(exeInfo.size > 10 * 1024 * 1024, 'exe should contain the Node runtime');

    const home = await fetch(new URL('/', handle.url));
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-type'), /text\/html/);
    const homeHtml = await home.text();
    assert.match(homeHtml, /Romancing SaGa Save Editor/);
    assert.match(homeHtml, /id="browse-btn"/);
    assert.match(homeHtml, /id="file-input"/);
    assert.match(homeHtml, /id="drop-zone"/);
    assert.match(homeHtml, /id="theme-toggle"/);
    assert.match(homeHtml, /id="save-dialog"/);
    assert.doesNotMatch(homeHtml, /api\/pick-file/);

    const app = await fetch(new URL('/app.js', handle.url));
    assert.equal(app.status, 200);
    const appJs = await app.text();
    assert.match(appJs, /openPath/);
    assert.match(appJs, /pickNativeFile/);
    assert.match(appJs, /loadDroppedFile/);

    const css = await fetch(new URL('/style.css', handle.url));
    assert.equal(css.status, 200);
    const cssText = await css.text();
    assert.match(cssText, /--bg:/);
    assert.match(cssText, /:root\[data-theme="dark"\]/);

    const config = await requestJson(handle.url, '/api/config');
    assert.equal(config.response.status, 200);
    assert.equal(config.json.ok, true);
    assert.equal(config.json.names.length, 504);
    assert.equal(config.json.names[0].en, 'Rapier');
    assert.equal(config.json.elements.length, 10);
    assert.equal(config.json.elements[0].spells[0].name, 'Hellfire');
    assert.equal(config.json.characters.length, 60);
    assert.equal(config.json.characters[0].name, 'Albert');
    assert.equal(config.json.areaNames.length, 72);
    assert.equal(config.json.areaNames.find((entry) => entry.id === 0x2E).en, 'Isthmus');
    assert.equal(config.json.glyphs.kana.length, 256);
    assert.equal(config.json.glyphs.kanji.length, 256);
    assert.deepEqual(config.json.quickSaves, [], 'portable exe should not scan repository artifacts');
    assert.equal(typeof config.json.defaultSaveDir, 'string');
    assert.ok(config.json.defaultSaveDir.length > 0, 'default save directory is suggested for picked/dropped saves');

    const dropped = await requestJson(handle.url, '/api/open-dropped', {
      fileName: 'smoke-dropped.srm',
      dataBase64: originalBytes.toString('base64')
    });
    assert.equal(dropped.response.status, 200);
    assert.equal(dropped.json.ok, true);
    assert.equal(dropped.json.imported, true);
    assert.equal(dropped.json.fileName, 'smoke-dropped.srm');
    assert.equal(dropped.json.slots[0].model.world.gold, 5294);

    const opened = await requestJson(handle.url, '/api/open', { path: 'smoke.srm' });
    assert.equal(opened.response.status, 200);
    assert.equal(opened.json.ok, true);
    assert.equal(opened.json.path, savePath);
    assert.equal(opened.json.slots.length, 3);
    assert.deepEqual(opened.json.slots.map((slot) => slot.active), [true, true, true]);
    assert.equal(opened.json.slots[0].model.world.gold, 5294);

    const model = JSON.parse(JSON.stringify(opened.json.slots[0].model));
    model.world.gold = 4321;
    const saved = await requestJson(handle.url, '/api/save', {
      path: 'smoke.srm',
      hash: opened.json.hash,
      slotNumber: 1,
      model
    });
    assert.equal(saved.response.status, 200);
    assert.equal(saved.json.ok, true);
    assert.equal(saved.json.checksumAfter.ok, true);
    assert.equal(saved.json.checksumAfter.computed, saved.json.checksumAfter.stored);
    assert.equal(saved.json.backupPath, `${savePath}.bak`);
    assert.deepEqual(await readFile(saved.json.backupPath), originalBytes);

    const reopened = await requestJson(handle.url, '/api/open', { path: 'smoke.srm' });
    assert.equal(reopened.response.status, 200);
    assert.equal(reopened.json.slots[0].model.world.gold, 4321);
    assert.equal(reopened.json.slots[0].checksum.ok, true);

    await stopExe(handle);
    handle = null;

    const cli = spawnSync(runnableExe, ['inspect', 'smoke.srm', '--slot', '1', '--json'], {
      cwd: tempDir,
      encoding: 'utf8',
      timeout: 30000,
      windowsHide: true
    });
    assert.equal(cli.status, 0, `CLI exited ${cli.status}\nstdout:\n${cli.stdout}\nstderr:\n${cli.stderr}`);
    const inspected = JSON.parse(cli.stdout);
    assert.equal(inspected.ok, true);
    assert.equal(inspected.slotNumber, 1);
    assert.equal(inspected.slot.model.world.gold, 4321);
    assert.equal(inspected.slot.labels.areaName.summary, 'Isthmus / イスマス (0x2E)');
    assert.match(inspected.slot.labels.fieldMap.summary, /0x061A/);
  } finally {
    if (handle) await stopExe(handle);
    await rm(tempDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  }
});

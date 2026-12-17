#!/usr/bin/env node
// Local pre-release checks for the RS1 save editors and base-ROM toolchain.
// Run from the repo root with: npm run pre-release
// The save-editor suites read local .srm fixtures under artifacts/, which are
// gitignored and absent on a fresh checkout or CI runner.

import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');

const STEPS = [
  { name: 'Pipeline tests', args: ['test'] },
  { name: 'Data check', args: ['run', 'check'] },
  { name: 'Node save-editor tests', args: ['run', 'test:save-editor'] },
  { name: 'WinForms save-editor tests', args: ['run', 'save-editor:winforms:test'] },
  { name: 'Build portable Node editor', args: ['run', 'save-editor:build-exe'] },
  { name: 'Portable exe smoke test', args: ['run', 'test:save-editor-exe'] }
];

const REQUIRED_FIXTURES = [
  path.join('artifacts', 'en-saves', 'hawk-complete.srm'),
  path.join('artifacts', 'rs1-jp-save-20261208.srm')
];

function collectSrmFiles(directory) {
  const files = [];
  if (!existsSync(directory)) return files;
  for (const name of readdirSync(directory)) {
    const full = path.join(directory, name);
    const info = statSync(full);
    if (info.isDirectory()) files.push(...collectSrmFiles(full));
    else if (name.toLowerCase().endsWith('.srm')) files.push(full);
  }
  return files;
}

function checkFixtures() {
  const missing = REQUIRED_FIXTURES.filter((relative) => !existsSync(path.join(REPO_ROOT, relative)));
  const srmFiles = collectSrmFiles(path.join(REPO_ROOT, 'artifacts'));
  if (missing.length === 0 && srmFiles.length >= 2) {
    console.log(`Fixture check OK (${srmFiles.length} .srm files under artifacts/).`);
    return true;
  }
  console.error('Fixture check failed: the save-editor test suites need the local .srm saves under artifacts/.');
  for (const relative of missing) {
    console.error(`  missing: ${relative}`);
  }
  if (srmFiles.length < 2) {
    console.error(`  expected at least 2 .srm files under artifacts/, found ${srmFiles.length}`);
  }
  console.error('artifacts/ is gitignored; restore the local fixture saves before running the pre-release checks.');
  return false;
}

function runStep(step, index, total) {
  console.log(`\n=== [${index + 1}/${total}] ${step.name} ===`);
  // Windows needs a shell to resolve npm.cmd; pass one command string so Node
  // does not warn about unescaped args with shell: true (npm 24 DEP0190).
  const result = process.platform === 'win32'
    ? spawnSync(`npm ${step.args.join(' ')}`, { cwd: REPO_ROOT, stdio: 'inherit', shell: true })
    : spawnSync('npm', step.args, { cwd: REPO_ROOT, stdio: 'inherit' });
  if (result.error) {
    console.error(`\nFAILED: ${step.name} could not start: ${result.error.message}`);
    return false;
  }
  if (result.status !== 0) {
    console.error(`\nFAILED: ${step.name} (exit code ${result.status ?? 'unknown'}).`);
    return false;
  }
  console.log(`PASSED: ${step.name}`);
  return true;
}

function main() {
  process.chdir(REPO_ROOT);
  console.log(`Running local pre-release checks in ${REPO_ROOT}`);
  if (!checkFixtures()) return 1;
  let completed = 0;
  for (let index = 0; index < STEPS.length; index += 1) {
    const step = STEPS[index];
    if (!runStep(step, index, STEPS.length)) {
      console.error(`\nPre-release checks failed at step ${index + 1} of ${STEPS.length}: ${step.name}`);
      console.error(`Completed ${completed} of ${STEPS.length} steps.`);
      return 1;
    }
    completed += 1;
  }
  console.log(`\nAll pre-release checks passed (${completed}/${STEPS.length}).`);
  return 0;
}

process.exitCode = main();

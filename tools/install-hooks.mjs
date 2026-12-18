#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
if (!existsSync(join(root, '.git'))) process.exit(0);

const result = spawnSync('git', ['config', 'core.hooksPath', '.githooks'], {
  cwd: root,
  stdio: 'ignore'
});
if (result.status !== 0) {
  process.stderr.write('Could not install git hooks (git config core.hooksPath .githooks failed).\n');
  process.exit(result.status ?? 1);
}

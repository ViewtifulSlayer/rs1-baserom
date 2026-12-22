import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { PATHS } from '../lib/io.mjs';

function relativeLinks(markdown, root) {
  const links = [];
  let inFence = false;

  markdown.split(/\r?\n/).forEach((line, index) => {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      return;
    }
    if (inFence) return;

    const visibleLine = line.replace(/`[^`]*`/g, '');
    for (const match of visibleLine.matchAll(/!?\[[^\]]*\]\(([^)]+)\)/g)) {
      let target = match[1].trim();
      if (target.startsWith('<')) {
        const end = target.indexOf('>');
        if (end !== -1) target = target.slice(1, end);
      } else {
        target = target.split(/\s+/)[0];
      }

      if (!target || target.startsWith('#') || target.startsWith('//')) continue;
      if (/^[a-z][a-z\d+.-]*:/i.test(target)) continue;

      const url = new URL(target, 'https://readme.invalid/');
      if (url.origin !== 'https://readme.invalid') continue;

      const relativePath = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      if (!relativePath) continue;

      links.push({ line: index + 1, target, path: resolve(root, relativePath) });
    }
  });

  return links;
}

test('README relative links resolve to existing targets', () => {
  const readmePath = join(PATHS.root, 'README.md');
  const links = relativeLinks(readFileSync(readmePath, 'utf8'), PATHS.root);
  assert.ok(links.length > 0, 'README.md should contain relative links');

  const missing = links.filter(({ path }) => !existsSync(path));
  assert.equal(
    missing.length,
    0,
    [
      'README.md has broken relative links:',
      ...missing.map(({ line, target, path }) => `  line ${line}: ${target} -> ${path}`)
    ].join('\n')
  );
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { bodyCoverage, replaceProgressBlock } from '../commands/progress.mjs';

const START = '<!-- progress:start -->';
const END = '<!-- progress:end -->';
const TABLE = '| Axis | JP |\n|---|---|\n| Routine bodies | 36 |';

test('bodyCoverage counts overlapping routine bodies once', () => {
  const entries = [
    { bank: 0, body: ['0x8000', '0x8010'] },
    { bank: 0, body: ['0x8008', '0x8020'] },
    { bank: 0, body: ['0x9000', '0x9004'] },
    { bank: 1, body: ['0x8000', '0x8004'] }
  ];
  assert.equal(bodyCoverage(entries, 0), 0x24);
});

test('bodyCoverage counts a nested entry once', () => {
  const entries = [
    { bank: 9, body: ['0xC000', '0xC100'] },
    { bank: 9, body: ['0xC040', '0xC050'] }
  ];
  assert.equal(bodyCoverage(entries, 9), 0x100);
});

test('bodyCoverage clips ranges to the 32 KiB bank', () => {
  const entries = [
    { bank: 0, body: ['0x7FF0', '0x8004'] },
    { bank: 0, body: ['0xFFFC', '0x10004'] }
  ];
  assert.equal(bodyCoverage(entries, 0), 8);
});

test('bodyCoverage ignores malformed bodies and other banks', () => {
  const entries = [
    { bank: 0, body: null },
    { bank: 0, body: ['0x8000'] },
    { bank: 1, body: ['0x8000', '0x8010'] }
  ];
  assert.equal(bodyCoverage(entries, 0), 0);
});

test('replaceProgressBlock keeps the surrounding README text', () => {
  const before = `# Title\n\n${START}\nold table\n${END}\n\nAfter\n`;
  const out = replaceProgressBlock(before, TABLE);
  assert.equal(out, `# Title\n\n${START}\n${TABLE}\n${END}\n\nAfter\n`);
});

test('replaceProgressBlock preserves CRLF line endings', () => {
  const before = `# Title\r\n\r\n${START}\r\nold table\r\n${END}\r\n\r\nAfter\r\n`;
  const out = replaceProgressBlock(before, TABLE);
  assert.equal(out, `# Title\r\n\r\n${START}\r\n${TABLE.split('\n').join('\r\n')}\r\n${END}\r\n\r\nAfter\r\n`);
  assert.ok(!out.replace(/\r\n/g, '').includes('\n'));
});

test('replaceProgressBlock refuses a README without markers', () => {
  assert.throws(() => replaceProgressBlock('# Title\n', TABLE), /needs/);
});

test('replaceProgressBlock refuses reversed markers', () => {
  assert.throws(() => replaceProgressBlock(`${END}\n${START}\n`, TABLE), /needs/);
});

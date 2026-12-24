#!/usr/bin/env node
// Slice one 32 KiB LoROM bank from an RS1 target ROM and open it in Ghidra at
// its real CPU addresses ($8000-$FFFF). The 65816 module exposes a 16-bit
// address space, so one Ghidra program holds exactly one bank; the bank number
// is carried by the project and block name, not by the address.
//
// Entry-point modes come from tools/ghidra/entry-points.json. Each entry gets
// its own MF/XF context because 65816 accumulator and index width are dynamic.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  PATHS, ROOT, ensureDir, exists, hex, parseArgs, parseNumber, readJson, rel, writeJson
} from '../../src/lib/io.mjs';
import { loadTarget } from '../../src/lib/rom.mjs';

const BANK_SIZE = 0x8000;
const LOAD_BASE = 0x8000;
const LANGUAGE = '65816:LE:16:default';
const GHIDRA_ROOT = resolve(ROOT, '../../../library/tools/ghidra');

function fail(message, code = 1) {
  console.error(`ghidra:bank: ${message}`);
  process.exit(code);
}

function usage() {
  console.log(`Usage: node tools/ghidra/bank.mjs [options]

  --bank=<n>        Bank index, decimal or 0x-hex (default 0)
  --target=jp|en    ROM target (default jp)
  --rom=<path>      ROM override, same rules as the rest of the toolchain
  --entries=<path>  Entry-point table (default tools/ghidra/entry-points.json;
                    tools/ghidra/entry-points-en.json for --target=en)
  --cdl=<paths>     ';'-separated code/data logs (default every work/artifacts/cdl-*.cdl)
  --work=<dir>      Slice and project output (default work/artifacts/ghidra)
  --project=<dir>   Ghidra project directory (default <work>/project)
  --ghidra=<dir>    Ghidra install (default GHIDRA_INSTALL_DIR, then the newest
                    version under library/tools/ghidra)
  --no-run          Slice and write the entry table, but do not launch Ghidra
  --help            Show this text

Addresses in the entry table are 16-bit CPU addresses in $8000-$FFFF. The ROM
bank is the project and block name (for example BANK_00); the printed address is
the low 16 bits of the CPU address.`);
}

function findGhidraInstall(flags) {
  const candidates = [];
  if (flags.ghidra) candidates.push(resolve(String(flags.ghidra)));
  if (process.env.GHIDRA_INSTALL_DIR) candidates.push(resolve(process.env.GHIDRA_INSTALL_DIR));
  if (exists(GHIDRA_ROOT)) {
    const versions = readdirSync(GHIDRA_ROOT, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((name) => exists(join(GHIDRA_ROOT, name, 'support')))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .reverse();
    for (const version of versions) candidates.push(join(GHIDRA_ROOT, version));
  }
  for (const dir of candidates) {
    if (exists(join(dir, 'support', 'analyzeHeadless')) || exists(join(dir, 'support', 'analyzeHeadless.bat'))) {
      return dir;
    }
  }
  fail(`no Ghidra install found. Set --ghidra=<dir> or GHIDRA_INSTALL_DIR. Looked under ${GHIDRA_ROOT}.`);
  return null;
}

function runHeadless(ghidraDir, args) {
  const isWindows = process.platform === 'win32';
  const script = join(ghidraDir, 'support', isWindows ? 'analyzeHeadless.bat' : 'analyzeHeadless');
  const safeArgs = isWindows ? args.map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)) : args;
  const result = spawnSync(script, safeArgs, { stdio: 'inherit', shell: isWindows });
  if (result.error) fail(`failed to run ${script}: ${result.error.message}`);
  return result.status ?? 1;
}

const { positional, flags } = parseArgs(process.argv.slice(2));
if (flags.help) {
  usage();
  process.exit(0);
}
if (positional.length > 0) fail(`unexpected argument "${positional[0]}". Use --bank=<n>.`);
if (flags.bank === true) fail('--bank needs a value, for example --bank=0 or --bank=0x1F.');

const target = String(flags.target ?? 'jp');
if (target !== 'jp' && target !== 'en') fail(`unknown target "${target}". Expected jp or en.`);

const bank = parseNumber(String(flags.bank ?? '0'), 'bank');
let loaded;
try {
  loaded = loadTarget(target, flags);
} catch (error) {
  fail(error.message);
}
const bankCount = Math.ceil(loaded.data.length / BANK_SIZE);
if (bank < 0 || bank >= bankCount) fail(`bank ${bank} is outside 0-${bankCount - 1} for ${target}.`);

const start = bank * BANK_SIZE;
const end = Math.min(start + BANK_SIZE, loaded.data.length);
if (end - start !== BANK_SIZE) fail(`bank ${bank} is ${end - start} bytes; LoROM banks are ${BANK_SIZE}.`);

const workDir = flags.work ? resolve(String(flags.work)) : join(PATHS.artifacts, 'ghidra');
ensureDir(workDir);

const tag = `${target}-bank${String(bank).padStart(2, '0')}`;
const cpuBank = `0x${bank.toString(16).toUpperCase().padStart(2, '0')}`;
const slicePath = join(workDir, `${tag}.bin`);
writeFileSync(slicePath, loaded.data.subarray(start, end));

const entriesPath = flags.entries
  ? resolve(String(flags.entries))
  : join(ROOT, 'tools', 'ghidra', target === 'en' ? 'entry-points-en.json' : 'entry-points.json');
const spec = exists(entriesPath) ? readJson(entriesPath) : { entries: [] };
const targetMatches = !spec.target || spec.target === target;
const allEntries = Array.isArray(spec.entries) ? spec.entries : [];
const entries = targetMatches
  ? allEntries.filter((entry) => Number(entry.bank) === bank).sort((a, b) => parseNumber(String(a.address)) - parseNumber(String(b.address)))
  : [];
if (!targetMatches) {
  console.warn(`ghidra:bank: ${rel(entriesPath)} targets ${spec.target}; no entry points applied to ${target}.`);
}

const bankEntriesPath = join(workDir, `${tag}-entries.json`);
writeJson(bankEntriesPath, {
  schemaVersion: 1,
  target,
  bank,
  cpuBank,
  source: rel(entriesPath),
  entries
});

writeJson(join(workDir, `${tag}.json`), {
  schemaVersion: 1,
  target,
  label: loaded.label,
  rom: {
    path: rel(loaded.path),
    sha256: loaded.sha256,
    crc32: loaded.crc32,
    size: loaded.size,
    copierHeader: loaded.copierHeader
  },
  bank,
  cpuBank,
  fileOffsetStart: hex(start),
  fileOffsetEnd: hex(end),
  cpuAddressRange: { start: '$8000', end: '$FFFF' },
  loadBase: hex(LOAD_BASE),
  language: LANGUAGE,
  entries: entries.length
});

console.log(`ghidra:bank: ${loaded.label} (${target}) CRC32 ${loaded.crc32}`);
console.log(`  slice      ${rel(slicePath)}  ${hex(start)}-${hex(end - 1)}  bank ${bank} (${cpuBank})`);
console.log(`  entry table ${rel(bankEntriesPath)}  ${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}`);
console.log(`  sidecar    ${rel(join(workDir, `${tag}.json`))}`);

const cdlFiles = exists(PATHS.artifacts)
  ? readdirSync(PATHS.artifacts).filter((name) => /^cdl-.*\.cdl$/i.test(name)).sort()
  : [];
const cdlPaths = flags.cdl
  ? String(flags.cdl).split(';').filter(Boolean)
  : cdlFiles.map((name) => join(PATHS.artifacts, name));
const reportPath = join(workDir, `${tag}-calls.json`);
const jobPath = join(workDir, `${tag}-job.json`);
writeJson(jobPath, {
  entriesPath: bankEntriesPath,
  bank,
  target,
  reportPath,
  cdlPaths,
  crc32: loaded.crc32
});
console.log(`  call report ${rel(reportPath)}  CDL ${cdlPaths.length === 0 ? 'none' : cdlPaths.map((p) => rel(p)).join(', ')}`);

if (flags['no-run']) {
  console.log('ghidra:bank: --no-run set; Ghidra not launched.');
  process.exit(0);
}

const ghidraDir = findGhidraInstall(flags);
const projectDir = flags.project ? resolve(String(flags.project)) : join(workDir, 'project');
ensureDir(projectDir);
const projectName = `rs1_${target}_bank${String(bank).padStart(2, '0')}`;

console.log(`  ghidra     ${ghidraDir}`);
console.log(`  project    ${rel(join(projectDir, projectName))}`);
console.log('');

const headlessArgs = [
  projectDir,
  projectName,
  '-import', slicePath,
  '-processor', LANGUAGE,
  '-loader', 'BinaryLoader',
  '-loader-baseAddr', hex(LOAD_BASE, 4),
  '-noanalysis',
  '-scriptPath', join(ROOT, 'tools', 'ghidra'),
  '-overwrite',
  '-postScript', 'LoRomBank.py', jobPath
];

process.exit(runHeadless(ghidraDir, headlessArgs));

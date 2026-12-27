#!/usr/bin/env node
import { parseArgs } from './lib/io.mjs';
import { runPreflight } from './commands/preflight.mjs';
import { runExtract } from './commands/extract.mjs';
import { runRebuild } from './commands/rebuild.mjs';
import { runVerify } from './commands/verify.mjs';
import { runBuild } from './commands/build.mjs';
import { runParity } from './commands/parity.mjs';
import { runModules } from './commands/modules.mjs';
import { runCharacters } from './commands/characters.mjs';
import { runDump } from './commands/dump.mjs';
import { runText } from './commands/text.mjs';
import { runPool } from './commands/pool.mjs';
import { runObjects } from './commands/objects.mjs';
import { runEvents } from './commands/events.mjs';
import { runCode } from './commands/code.mjs';
import { runFonts } from './commands/fonts.mjs';
import { runTigers } from './commands/tigers.mjs';
import { runInventory } from './commands/inventory.mjs';
import { runProgress } from './commands/progress.mjs';
import { runSite } from './commands/site.mjs';
import { runGate } from './commands/gate.mjs';
import { runCheck } from './commands/check.mjs';
import { runGaiaExtract, runGaiaRebuild, runGaiaVerify } from './commands/gaia.mjs';
import { fail, heading } from './lib/report.mjs';

const HELP = `
Romancing SaGa (SFC) baserom toolchain

Usage:
  node src/cli.mjs <command> [target] [options]

Commands:
  preflight            Check ROM identity, header, checksum and vectors
  extract              Split the ROM into a complete region partition
  rebuild              Concatenate regions and prove a byte-identical ROM
  verify               Recheck region hashes and rebuilt output
  build                Compose a preset; --dry-run plans without a ROM
  parity               Compare JP and EN structural maps
  modules              List module contracts; --preset=<name> resolves one
  characters discover  Fingerprint the character table location
  characters dump      Dump records from a confirmed candidate
  dump                 Write the confirmed text and table families to readable files
  text verify          Prove fixed-width text families round-trip byte-identically
  pool                 Decode the JP bank-$1A/$1B/$1C command pool; --write/--asm/--entry=N
  objects              Decode the JP bank-$1E display-object scripts; --write/--asm/--id=XX
  events               Decode the JP bank-$1D event scripts; --write/--asm/--entry=N
  code                 Decode the JP or EN code index to 65816 rows (--target=jp|en); --write/--asm/--entry=ID
  fonts                Render source-labeled EN/JP font atlas pages from the ROM and optional VRAM captures
  index:tigers         Index all 98 Tiger's Nest pages
  inventory            Summarize the patch/claim inventory
  progress             Print the README progress table; --write updates README.md
  site                 Print the docs/index.html metrics block; --write updates it
  gate tier1           Run the Tier 1 acceptance gate
  check                Validate all project data without a ROM
  help                 Show this text

Targets:
  --target=jp|en|all   Default: all (jp and en are independent targets)

Options:
  --engine=native|gaia Engine for extract/rebuild/verify (default: native); Gaia is JP-only
  --rom=<path>         Override the ROM path for any ROM-reading command
  --out=<path>         Output path for extract/rebuild/build/verify/site/fonts
  --ips                Also write an IPS patch alongside the build output
  --in=<path>          Extraction directory for rebuild/verify
  --en-rom=<path>      Override the EN ROM path for fonts
  --jp-rom=<path>      Override the JP ROM path for fonts
  --en-vram=<path>     EN item-menu VRAM capture for fonts
  --jp-vram=<path>     JP name-table VRAM capture for fonts
  --preset=<name>      vanilla, fixes, qol, restoration, fated-parity, expansion, mastered, debug-en (EN-only dev)
  --dry-run            Plan a build without reading or writing a ROM
  --with-copier-header Re-add a recorded 512-byte copier header on rebuild
  --linetracking       Emit line-tracking comments when extracting with --engine=gaia
  --allow-modified     Permit a Gaia rebuild whose hash differs from the pinned source
  --offset=<hex>       Manual character-table offset
  --stride=<n>         Manual character-record stride
  --hp-offset=<n>      Manual HP field offset within a record
  --write              Record generated proofs in data/<target>/text.json; write the README table for progress
  --check              Verify the README progress table is current
  --readme=<path>      README to check or rewrite for progress (default: README.md)
  --json               Machine-readable output where supported

ROM placement:
  roms/romancing-saga-jp.sfc   Japanese v1.1, 1 MiB LoROM
  roms/romancing-saga-en.sfc   English-patched expanded Rev 1
  Or set RS1_ROM_JP / RS1_ROM_EN. ROMs are gitignored and never downloaded.

Gaia engine (optional, JP only):
  extract, rebuild and verify accept --engine=gaia
  Reads data/gaia/jp and data/gaia/notes; lazily loads @gaialabs/core
  Defaults: work/extracted/gaia/jp and work/rebuilt/gaia/jp/jp-vanilla.sfc
`;

function targetsFrom(flags) {
  const value = flags.target ? String(flags.target) : 'all';
  if (value === 'all') return ['jp', 'en'];
  if (!['jp', 'en'].includes(value)) throw new Error(`Invalid --target="${value}". Use jp, en or all.`);
  return [value];
}

function engineFrom(flags) {
  const value = flags.engine === undefined ? 'native' : String(flags.engine).trim().toLowerCase();
  if (!['native', 'gaia'].includes(value)) throw new Error(`Invalid --engine="${flags.engine}". Use native or gaia.`);
  return value;
}

function finish(result) {
  if (result?.blocked) process.exitCode = 2;
  else if (result?.ok) process.exitCode = 0;
  else process.exitCode = 1;
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const command = positional[0];

  if (!command || command === 'help' || flags.help) {
    console.log(HELP.trim());
    return;
  }

  const engine = engineFrom(flags);
  if (engine === 'gaia') {
    if (!['extract', 'rebuild', 'verify'].includes(command)) {
      fail('--engine=gaia is supported only by extract, rebuild and verify.');
      process.exitCode = 1;
      return;
    }
    const targets = targetsFrom(flags);
    if (command === 'extract') finish(await runGaiaExtract(targets, flags));
    else if (command === 'rebuild') finish(await runGaiaRebuild(targets, flags));
    else finish(runGaiaVerify(targets, flags));
    return;
  }

  if (command === 'index:tigers') {
    finish(runTigers(flags));
    return;
  }
  if (command === 'characters') {
    const sub = positional[1];
    if (!sub) throw new Error('characters needs a subcommand: discover or dump.');
    finish(runCharacters(sub, targetsFrom(flags), flags));
    return;
  }
  if (command === 'text') {
    const sub = positional[1] ?? 'verify';
    finish(runText(sub, targetsFrom(flags), flags));
    return;
  }
  if (command === 'pool') {
    finish(runPool(flags));
    return;
  }
  if (command === 'objects') {
    finish(runObjects(flags));
    return;
  }
  if (command === 'events') {
    finish(runEvents(flags));
    return;
  }
  if (command === 'code') {
    finish(runCode(flags));
    return;
  }
  if (command === 'fonts') {
    finish(runFonts(flags));
    return;
  }
  if (command === 'gate') {
    const gateName = positional[1];
    if (!gateName) throw new Error('gate needs a name: tier1.');
    finish(runGate(gateName, flags));
    return;
  }
  if (command === 'inventory') {
    finish(runInventory(flags));
    return;
  }
  if (command === 'progress') {
    const readme = flags.readme;
    if (readme === true || (readme !== undefined && String(readme).trim() === '')) {
      fail('--readme needs a path: --readme=<path>.');
      finish({ ok: false });
      return;
    }
    finish(runProgress(flags, readme === undefined ? undefined : String(readme)));
    return;
  }
  if (command === 'site') {
    const out = flags.out;
    if (out === true || (out !== undefined && String(out).trim() === '')) {
      fail('--out needs a path: --out=<path>.');
      finish({ ok: false });
      return;
    }
    finish(runSite(flags, out === undefined ? undefined : String(out)));
    return;
  }
  if (command === 'parity') {
    finish(runParity(flags));
    return;
  }
  if (command === 'modules') {
    finish(runModules(flags));
    return;
  }
  if (command === 'check') {
    finish(runCheck(flags));
    return;
  }
  if (command === 'dump') {
    finish(runDump(targetsFrom(flags), flags));
    return;
  }
  if (command === 'build') {
    finish(runBuild(targetsFrom(flags), flags));
    return;
  }

  const targets = targetsFrom(flags);
  switch (command) {
    case 'preflight':
      finish(runPreflight(targets, flags));
      break;
    case 'extract':
      finish(runExtract(targets, flags));
      break;
    case 'rebuild':
      finish(runRebuild(targets, flags));
      break;
    case 'verify':
      finish(runVerify(targets, flags));
      break;
    default:
      fail(`Unknown command "${command}".`);
      console.log(HELP.trim());
      process.exitCode = 1;
  }
}

main().catch((error) => {
  heading('Unhandled error');
  fail(error.message);
  if (process.env.DEBUG) console.error(error);
  process.exit(1);
});

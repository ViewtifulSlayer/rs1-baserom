#!/usr/bin/env node
/**
 * Build data/references/rs1-warp-census.md from the RS1 JP ROM and extracted map data.
 *
 * Runtime reference lanes:
 *   - data/jp/code/pool.json: decoded command-pool commands whose entry opcode is
 *     $05-$08. The operand at command address + 1 forms the field-map word
 *     ((opcode << 8) | operand).
 *   - Extracted GaiaLabs *_map.asm files: every map-record `_args` list is read
 *     as little-endian word pairs. MapBuildRun consumes these words for recorded
 *     step-event tiles.
 *   - The same *_map.asm files: map-object event words (the 7th and 8th header
 *     bytes); map-object-copy inherits the preceding object's event word.
 *   - Bank-$1D event scripts: unique literal `$15F0 = #$xxxx; store` sites.
 *
 * Separate collision lane:
 *   - The 16-pointer town-block table at $19:8040 (file 0xC8040) and its 65
 *     sixteen-byte records. Their (kind << 8) | param dispatch words can fall in
 *     $0500-$08FF, but kinds $00-$0C index the bank-$1D script table and kind
 *     $0D is a map transition; they never use the $01:8005 field-map dispatch.
 *     They are reported separately and excluded from runtime reference counts.
 *
 * Usage:
 *   node tools/build-warp-census.mjs --write   regenerate the Markdown report
 *   node tools/build-warp-census.mjs --check   verify it matches the generator
 *   node tools/build-warp-census.mjs           print the census summary
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, parseArgs, writeText } from '../src/lib/io.mjs';
import { loadTarget } from '../src/lib/rom.mjs';
import { decodeEventScripts, renderEventScriptsAsm } from '../src/lib/event-scripts.mjs';
import {
  buildWarpTables,
  loadAreaNames,
  loadGaiaGroups,
  loadWarpLabels
} from './build-warp-tables.mjs';

export const WARP_CENSUS_PATH = join(ROOT, 'data', 'references', 'rs1-warp-census.md');
export const POOL_INDEX_PATH = join(ROOT, 'data', 'jp', 'code', 'pool.json');
export const OPCODES_PATH = join(ROOT, 'data', 'jp', 'code', 'opcodes.json');
export const TEXT_INDEX_PATH = join(ROOT, 'data', 'jp', 'text.json');
export const EXTRACTED_ROOT = join(
  ROOT,
  'data',
  'references',
  'local',
  'gaia-rs1-baserom',
  'extracted'
);

export const WARP_WORD_FIRST = 0x0500;
export const WARP_WORD_LAST = 0x08ff;

const hex2 = (value) => `$${value.toString(16).toUpperCase().padStart(2, '0')}`;
const hex4 = (value) => `$${value.toString(16).toUpperCase().padStart(4, '0')}`;
const fileHex = (value) => `0x${value.toString(16).toUpperCase()}`;
const numberText = (value) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

function readJsonFile(path, label) {
  if (!existsSync(path)) {
    throw new Error(`${label} not found: ${path}`);
  }
  return JSON.parse(readFileSync(path, 'utf8'));
}

function collectMapFiles(root) {
  if (!existsSync(root)) {
    throw new Error(`Extracted Gaia map directory not found: ${root}`);
  }
  const files = [];
  const walk = (dir) => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('_map.asm')) files.push(path);
    }
  };
  walk(root);
  return files;
}

const relativePosix = (root, path) => relative(root, path).split(sep).join('/');

export function parsePoolReferences(data, poolIndex) {
  if (!Array.isArray(poolIndex?.entries)) {
    throw new Error('Command-pool index needs an entries array.');
  }
  const sites = [];
  for (let entryIndex = 0; entryIndex < poolIndex.entries.length; entryIndex += 1) {
    const entry = poolIndex.entries[entryIndex];
    const entryId = Number.isInteger(entry.index) ? entry.index : entryIndex;
    for (const block of entry.blocks ?? []) {
      for (const token of String(block.commands ?? '').split(/\s+/)) {
        if (!token) continue;
        const parts = token.split(':');
        if (parts.length !== 5) {
          throw new Error(`Malformed command token in pool entry ${entryId}: ${token}`);
        }
        const [bankHex, addressHex, opcodeHex, , widthHex] = parts;
        const opcode = Number.parseInt(opcodeHex, 16);
        if (opcode < 0x05 || opcode > 0x08) continue;
        const width = Number.parseInt(widthHex, 10);
        if (!Number.isInteger(width) || width < 2) {
          throw new Error(`Entry command at pool entry ${entryId} ${token} is shorter than two bytes.`);
        }
        const bank = Number.parseInt(bankHex, 16);
        const address = Number.parseInt(addressHex, 16);
        const fileOffset = (bank & 0x7f) * 0x8000 + (address & 0x7fff);
        if (fileOffset + 1 >= data.length) {
          throw new Error(`Entry command at pool entry ${entryId} ${token} falls outside the ROM image.`);
        }
        const operand = data[fileOffset + 1];
        const word = (opcode << 8) | operand;
        if (word < WARP_WORD_FIRST || word > WARP_WORD_LAST) continue;
        sites.push({ word, poolEntry: entryId, bank, address, opcode, operand });
      }
    }
  }
  return sites;
}

export function parseMapReferences(root = EXTRACTED_ROOT) {
  const files = collectMapFiles(root);
  const argsSites = [];
  const objectSites = [];
  const oddArgsLists = [];
  let argsLists = 0;
  let argsBytes = 0;
  let objects = 0;
  let copies = 0;

  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const relativeFile = relativePosix(root, file);

    for (const match of text.matchAll(/map_record_([0-9A-Fa-f]+)_args\s*\[([\s\S]*?)\]/g)) {
      const record = match[1];
      const bytes = [...match[2].matchAll(/#([0-9A-Fa-f]{2})\b/g)].map((byte) =>
        Number.parseInt(byte[1], 16)
      );
      argsLists += 1;
      argsBytes += bytes.length;
      if (bytes.length % 2 === 1) {
        oddArgsLists.push({ file: relativeFile, record, bytes: bytes.length });
      }
      for (let index = 0; index + 1 < bytes.length; index += 2) {
        const word = bytes[index] | (bytes[index + 1] << 8);
        if (word < WARP_WORD_FIRST || word > WARP_WORD_LAST) continue;
        argsSites.push({
          word,
          file: relativeFile,
          record: `map_record_${record}`,
          pairIndex: index / 2
        });
      }
    }

    for (const block of text.matchAll(
      /map_record_([0-9A-Fa-f]+)_objects\s*\[([\s\S]*?)\r?\n\]/g
    )) {
      const record = `map_record_${block[1]}`;
      let previous = null;
      let objectIndex = 0;
      for (const line of block[2].split(/\r?\n/)) {
        const direct = line.match(/^\s*map-object\s*</);
        if (direct) {
          const bytes = [...line.matchAll(/#([0-9A-Fa-f]{2})\b/g)].slice(0, 9).map((byte) =>
            Number.parseInt(byte[1], 16)
          );
          if (bytes.length < 9) {
            throw new Error(`Malformed map-object in ${relativeFile} ${record} line ${objectIndex}.`);
          }
          const eventWord = bytes[6] | (bytes[7] << 8);
          const x = bytes[2];
          const y = bytes[3];
          previous = { eventWord, x, y };
          if (eventWord >= WARP_WORD_FIRST && eventWord <= WARP_WORD_LAST) {
            objectSites.push({
              word: eventWord,
              file: relativeFile,
              record,
              objectIndex,
              source: 'object',
              x,
              y
            });
          }
          objects += 1;
          objectIndex += 1;
          continue;
        }
        if (/^\s*map-object-copy\s*</.test(line)) {
          if (!previous) {
            throw new Error(`map-object-copy without a preceding object in ${relativeFile} ${record}.`);
          }
          if (
            previous.eventWord >= WARP_WORD_FIRST &&
            previous.eventWord <= WARP_WORD_LAST
          ) {
            objectSites.push({
              word: previous.eventWord,
              file: relativeFile,
              record,
              objectIndex,
              source: 'copy',
              x: previous.x,
              y: previous.y
            });
          }
          copies += 1;
          objectIndex += 1;
        }
      }
    }
  }

  return {
    files: files.length,
    argsLists,
    argsBytes,
    argsSites,
    oddArgsLists,
    objects,
    copies,
    objectSites
  };
}

export function parseEventConstants(data, opcodesPath = OPCODES_PATH) {
  const opcodes = readJsonFile(opcodesPath, 'Event opcode spec');
  const index = decodeEventScripts(data, opcodes);
  const asm = renderEventScriptsAsm(index, data);
  const pattern = /^\s*0x([0-9A-F]+)\s+.*\$15F0 = var #\$([0-9A-F]{4}); store/gm;
  const unique = new Map();
  let renderedLines = 0;
  for (const match of asm.matchAll(pattern)) {
    const address = Number.parseInt(match[1], 16);
    const word = Number.parseInt(match[2], 16);
    if (!unique.has(address)) unique.set(address, { address, word });
    renderedLines += 1;
  }
  const literals = [...unique.values()].sort((a, b) => a.address - b.address);
  const sites = literals
    .filter((item) => item.word >= WARP_WORD_FIRST && item.word <= WARP_WORD_LAST)
    .map((item) => ({
      word: item.word,
      address: item.address,
      scriptAddress: `$1D:${item.address.toString(16).toUpperCase().padStart(4, '0')}`
    }));
  return { sites, literals, renderedLines };
}

export function parseTownBlockRecords(data, textIndexPath = TEXT_INDEX_PATH) {
  const textIndex = readJsonFile(textIndexPath, 'JP text index');
  const family = textIndex.families?.find((candidate) => candidate.id === 'jp-town-blocks');
  if (!family?.pointerTable || !family?.dispatch) {
    throw new Error('JP text index is missing the jp-town-blocks family dispatch metadata.');
  }
  const table = family.pointerTable;
  const dispatch = family.dispatch;
  const stride = family.stride ?? 16;
  const maxBlocks = family.maxBlocksPerMap ?? 64;
  const collisions = [];
  let records = 0;

  for (let map = 0; map < table.count; map += 1) {
    const pointer = data.readUInt16LE(table.offset + map * table.entrySize);
    let offset = table.base + pointer;
    for (let block = 0; block < maxBlocks; block += 1) {
      if (offset + stride > data.length) {
        throw new Error(`Town-block record at ${fileHex(offset)} is outside the ROM image.`);
      }
      const raw = data.subarray(offset, offset + stride);
      if (raw[0] === 0xff) break;
      const kind = raw[dispatch.kindByte];
      const param = raw[dispatch.paramByte];
      const word = (kind << 8) | param;
      records += 1;
      if (word >= WARP_WORD_FIRST && word <= WARP_WORD_LAST) {
        collisions.push({
          map,
          block,
          fileOffset: offset,
          kind,
          param,
          word
        });
      }
      offset += stride;
    }
  }

  return { records, collisions };
}

export function buildWarpCensus({
  entries,
  poolSites,
  argsSites,
  objectSites,
  eventSites,
  townCollisions,
  mapMeta = null,
  eventLiterals = null
}) {
  if (!Array.isArray(entries) || entries.length !== 1024) {
    throw new Error(`Warp census needs 1,024 warp-table entries, got ${entries?.length ?? 0}.`);
  }
  const byWord = new Map();
  const rows = entries.map((entry) => {
    const row = {
      word: entry.word,
      kind: entry.kind === 'special' ? 'sentinel' : entry.kind,
      areaMap: entry.areaMap,
      scene: entry.gaiaScene ?? '',
      subMap: entry.subMap ?? '',
      poolSites: [],
      argsSites: [],
      objectSites: [],
      eventSites: [],
      townCollisions: []
    };
    if (row.word < WARP_WORD_FIRST || row.word > WARP_WORD_LAST) {
      throw new Error(`Warp-table entry ${hex4(row.word)} is outside the census range.`);
    }
    if (byWord.has(row.word)) throw new Error(`Duplicate warp-table entry ${hex4(row.word)}.`);
    byWord.set(row.word, row);
    return row;
  });

  const assign = (sites, field, label) => {
    for (const site of sites) {
      const row = byWord.get(site.word);
      if (!row) throw new Error(`${label} word ${hex4(site.word)} is outside the warp table.`);
      row[field].push(site);
    }
  };
  assign(poolSites, 'poolSites', 'Pool');
  assign(argsSites, 'argsSites', 'Map args');
  assign(objectSites, 'objectSites', 'Map object');
  assign(eventSites, 'eventSites', 'Event script');
  assign(townCollisions, 'townCollisions', 'Town block');

  const laneCounts = {
    pool: { sites: poolSites.length, words: new Set(poolSites.map((site) => site.word)).size },
    args: { sites: argsSites.length, words: new Set(argsSites.map((site) => site.word)).size },
    object: { sites: objectSites.length, words: new Set(objectSites.map((site) => site.word)).size },
    event: { sites: eventSites.length, words: new Set(eventSites.map((site) => site.word)).size },
    town: {
      sites: townCollisions.length,
      words: new Set(townCollisions.map((site) => site.word)).size
    }
  };

  const kindCounts = {};
  const classCounts = { referenced: 0, 'scene-only': 0, dead: 0 };
  for (const row of rows) {
    row.poolCount = row.poolSites.length;
    row.argsCount = row.argsSites.length;
    row.objectCount = row.objectSites.length;
    row.eventCount = row.eventSites.length;
    row.townCount = row.townCollisions.length;
    row.runtimeCount = row.poolCount + row.argsCount + row.objectCount + row.eventCount;
    if (row.runtimeCount > 0) row.class = 'referenced';
    else if (row.scene) row.class = 'scene-only';
    else row.class = 'dead';
    kindCounts[row.kind] = (kindCounts[row.kind] ?? 0) + 1;
    classCounts[row.class] += 1;
  }

  const counts = {
    total: rows.length,
    kinds: kindCounts,
    classes: classCounts,
    runtimeSites:
      laneCounts.pool.sites +
      laneCounts.args.sites +
      laneCounts.object.sites +
      laneCounts.event.sites,
    runtimeUnionWords: classCounts.referenced,
    unreferencedWords: rows.length - classCounts.referenced
  };

  return {
    rows,
    byWord,
    counts,
    laneCounts,
    mapMeta,
    eventLiterals,
    townRecords: null
  };
}

function renderTable(headers, rows) {
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => String(row[index] ?? '').length))
  );
  const renderRow = (row) =>
    `| ${row.map((cell, index) => String(cell ?? '').padEnd(widths[index])).join(' | ')} |`;
  return [
    renderRow(headers),
    `|${widths.map((width) => `-`.repeat(width + 2)).join('|')}|`,
    ...rows.map(renderRow)
  ].join('\n');
}

export function renderWarpCensus(census) {
  const { rows, counts, laneCounts, mapMeta, eventLiterals } = census;
  const lines = [];
  const countCell = (value) => (value > 0 ? String(value) : '-');

  lines.push('# Map Warp-Word Reference Census', '');
  lines.push(
    'Generated by `node tools/build-warp-census.mjs --write` from the JP ROM, `data/jp/code/pool.json`,',
    '`data/jp/code/opcodes.json`, `data/jp/text.json` and the extracted GaiaLabs `*_map.asm` files.',
    'It classifies all 1,024 field-map words `$0500-$08FF` by runtime reference lane.', ''
  );
  lines.push('## Summary', '');
  lines.push(
    `- **${numberText(counts.total)}** words: **${numberText(counts.classes.referenced)} referenced**, ` +
      `**${numberText(counts.classes['scene-only'])} scene-only**, **${numberText(counts.classes.dead)} dead**.`,
    `- Kind counts: normal ${numberText(counts.kinds.normal ?? 0)}, unused ${numberText(counts.kinds.unused ?? 0)}, ` +
      `stale ${numberText(counts.kinds.stale ?? 0)}, sentinel ${numberText(counts.kinds.sentinel ?? 0)}.`,
    `- Runtime reference sites: ${numberText(counts.runtimeSites)} across the four lanes below; ` +
      `${numberText(counts.runtimeUnionWords)} unique words are referenced.`,
    `- Town-block scan: ${numberText(laneCounts.town.sites)} dispatch-word collisions ` +
      `(${numberText(laneCounts.town.words)} unique words) across the 65 records; excluded from runtime counts.`,
    ''
  );
  lines.push(
    '`referenced` means at least one command-pool, map `_args`, map-object or event-script site names the word. ' +
      '`scene-only` means no runtime site names it, but a Gaia scene lists it. ' +
      '`dead` means no runtime site names it and no Gaia scene lists it. ' +
      'The `Town` column is `yes` for a town-block dispatch-word collision, not for a field-map reference.', ''
  );

  const laneRows = [
    [
      'Command-pool entry opcodes',
      numberText(laneCounts.pool.sites),
      numberText(laneCounts.pool.words),
      '`data/jp/code/pool.json` opcodes `$05-$08`; operand at command address + 1'
    ],
    [
      'Map record `_args`',
      numberText(laneCounts.args.sites),
      numberText(laneCounts.args.words),
      `${numberText(mapMeta?.argsLists ?? 0)} extracted record lists, little-endian word pairs`
    ],
    [
      'Map-object event words',
      numberText(laneCounts.object.sites),
      numberText(laneCounts.object.words),
      `${numberText(mapMeta?.objects ?? 0)} direct objects and ${numberText(mapMeta?.copies ?? 0)} copies; copies inherit the event word`
    ],
    [
      'Event-script literal stores',
      numberText(laneCounts.event.sites),
      numberText(laneCounts.event.words),
      'Unique `$15F0 = #$xxxx; store` byte addresses in bank-$1D event scripts'
    ],
    ['Runtime union', '-', numberText(counts.runtimeUnionWords), 'Any of the four runtime lanes above'],
    [
      'Town-block dispatch words (excluded)',
      numberText(laneCounts.town.sites),
      numberText(laneCounts.town.words),
      'Kind/param words in `$0500-$08FF`; these dispatch to the bank-$1D script table, not `$01:8005`'
    ]
  ];
  lines.push('## Lane totals', '');
  lines.push(renderTable(['Lane', 'Sites', 'Unique words', 'Rule'], laneRows), '');

  for (let high = 0x05; high <= 0x08; high += 1) {
    const first = high * 0x100;
    const last = first + 0xff;
    lines.push(`## Words ${hex4(first)}-${hex4(last)}`, '');
    const tableRows = rows
      .filter((row) => row.word >= first && row.word <= last)
      .map((row) => [
        hex4(row.word),
        row.kind,
        row.areaMap || '-',
        row.scene || '-',
        countCell(row.poolCount),
        countCell(row.argsCount),
        countCell(row.objectCount),
        countCell(row.eventCount),
        row.townCount > 0 ? 'yes' : '-',
        row.class
      ]);
    lines.push(
      renderTable(
        ['Word', 'Kind', 'Area Map', 'Scene', 'Pool', 'Args', 'Obj', 'Event', 'Town', 'Class'],
        tableRows
      ),
      ''
    );
  }

  lines.push('## Town-block dispatch collisions', '');
  lines.push(
    'The 16-pointer town-block table at `$19:8040` (file `0xC8040`) holds 65 sixteen-byte records ' +
      'at `$19:80D0-$19:85DF`. Byte `+$0F` is the script kind and `+$0E` the parameter; kinds `$00-$0C` ' +
      'index the bank-$1D event-script table and kind `$0D` is a map transition. The 32 records below ' +
      'have a `(kind << 8) | param` word in `$0500-$08FF`; these are namespace collisions, not field-map ' +
      'references. The census class shown is the word class from the runtime lanes above. In particular, ' +
      '`$069A` and `$069B` (Copper Pass) are kind-`$06` town records and are not runtime warp references.', ''
  );
  const collisionRows = [...rows]
    .flatMap((row) => row.townCollisions.map((site) => ({ row, site })))
    .sort((a, b) => a.site.map - b.site.map || a.site.block - b.site.block)
    .map(({ row, site }) => [
      String(site.map),
      String(site.block),
      fileHex(site.fileOffset),
      hex2(site.kind),
      hex2(site.param),
      hex4(site.word),
      row.class
    ]);
  lines.push(
    renderTable(['Map', 'Block', 'File offset', 'Kind', 'Param', 'Word', 'Census class'], collisionRows),
    ''
  );

  lines.push('## Map-object event-word references', '');
  const objectRows = rows
    .flatMap((row) => row.objectSites.map((site) => ({ row, site })))
    .sort((a, b) => a.site.word - b.site.word || a.site.file.localeCompare(b.site.file) || a.site.objectIndex - b.site.objectIndex)
    .map(({ row, site }) => [
      hex4(row.word),
      row.areaMap || '-',
      row.scene || '-',
      site.file,
      site.record,
      site.objectIndex.toString(16).toUpperCase().padStart(2, '0'),
      `X${site.x}`,
      `Y${site.y}`,
      site.source
    ]);
  lines.push(
    renderTable(['Word', 'Area Map', 'Scene', 'Map file', 'Record', 'Object', 'X', 'Y', 'Source'], objectRows),
    ''
  );

  lines.push('## Event-script literal-store references', '');
  const eventRows = rows
    .flatMap((row) => row.eventSites.map((site) => ({ row, site })))
    .sort((a, b) => a.site.word - b.site.word || a.site.address - b.site.address)
    .map(({ row, site }) => [
      hex4(row.word),
      row.areaMap || '-',
      row.scene || '-',
      site.scriptAddress,
      `$15F0 = ${hex4(site.word)}; store`
    ]);
  if (eventRows.length > 0) {
    lines.push(
      renderTable(['Word', 'Area Map', 'Scene', 'Script address', 'Store'], eventRows),
      ''
    );
  } else {
    lines.push('No literal 16-bit `$15F0` store names a word in `$0500-$08FF`.', '');
  }
  if (eventLiterals) {
    const otherLiterals = eventLiterals
      .filter((item) => item.word < WARP_WORD_FIRST || item.word > WARP_WORD_LAST)
      .map((item) => `${hex4(item.word)} at $1D:${item.address.toString(16).toUpperCase().padStart(4, '0')}`);
    if (otherLiterals.length > 0) {
      lines.push(
        'Other literal 16-bit `$15F0` stores seen by the scan: ' + otherLiterals.join(', ') + '. ' +
          'Dynamic stores are not counted because they do not name a fixed word.', ''
      );
    }
  }

  lines.push('## Method notes', '');
  lines.push(
    `- The command-pool lane scans every decoded block in \`data/jp/code/pool.json\` and reads the operand byte after each opcode \`$05-$08\` from the JP ROM image.`,
    `- The map \`_args\` lane reads ${numberText(mapMeta?.argsLists ?? 0)} \`map_record_*_args\` lists from ${numberText(mapMeta?.files ?? 0)} extracted \`*_map.asm\` files; ${numberText(mapMeta?.oddArgsLists?.length ?? 0)} lists have an odd byte count and their trailing unpaired byte is ignored.`,
    '- The map-object lane reads the event word from the seventh and eighth header bytes of each `map-object`; `map-object-copy` inherits the preceding object\'s event word.',
    '- The event-script lane uses the decoded bank-$1D event-script render (entries, secondary table and transitive script-jsr walk), deduplicates command addresses, and counts only literal 16-bit `$15F0` stores.',
    '- The town-block lane reads the 16 pointer words and every 16-byte record chain from the JP ROM; its dispatch-word collisions are reported separately and never added to runtime counts.',
    '- No live probes were run for this artifact. Runtime-computed field words outside these static lanes are not counted.', ''
  );

  return `${lines.join('\n')}`;
}

export function loadWarpCensusInputs({ romPath } = {}) {
  const loaded = loadTarget('jp', romPath ? { rom: romPath } : {});
  const areaNames = loadAreaNames();
  const labels = loadWarpLabels();
  const gaiaGroups = loadGaiaGroups();
  const warp = buildWarpTables({ data: loaded.data, areaNames, labels, gaiaGroups });
  const poolIndex = readJsonFile(POOL_INDEX_PATH, 'Command-pool index');
  const poolSites = parsePoolReferences(loaded.data, poolIndex);
  const mapRefs = parseMapReferences(EXTRACTED_ROOT);
  const eventRefs = parseEventConstants(loaded.data);
  const townRefs = parseTownBlockRecords(loaded.data);
  const census = buildWarpCensus({
    entries: warp.entries,
    poolSites,
    argsSites: mapRefs.argsSites,
    objectSites: mapRefs.objectSites,
    eventSites: eventRefs.sites,
    townCollisions: townRefs.collisions,
    mapMeta: mapRefs,
    eventLiterals: eventRefs.literals
  });
  census.townRecords = townRefs.records;
  const markdown = renderWarpCensus(census);
  return { ...census, markdown, romPath: loaded.path };
}

function main() {
  const args = process.argv.slice(2);
  const { flags } = parseArgs(args);
  const write = args.includes('--write');
  const check = args.includes('--check');
  const romFlag = typeof flags.rom === 'string' ? flags.rom : undefined;
  const built = loadWarpCensusInputs({ romPath: romFlag });

  if (write) {
    writeText(WARP_CENSUS_PATH, built.markdown);
    console.log(
      `Wrote data/references/rs1-warp-census.md (${built.counts.total} words, ` +
        `${built.counts.classes.referenced} referenced, ` +
        `${built.counts.classes['scene-only']} scene-only, ${built.counts.classes.dead} dead).`
    );
  }
  if (check) {
    if (!existsSync(WARP_CENSUS_PATH)) {
      throw new Error('Missing data/references/rs1-warp-census.md; run node tools/build-warp-census.mjs --write');
    }
    const current = readFileSync(WARP_CENSUS_PATH, 'utf8').replace(/\r\n/g, '\n');
    if (current !== built.markdown) {
      throw new Error('data/references/rs1-warp-census.md is out of date; run node tools/build-warp-census.mjs --write');
    }
    console.log('rs1-warp-census.md matches generator output.');
  }
  if (!write && !check) {
    console.log(
      JSON.stringify(
        {
          rom: built.romPath,
          counts: built.counts,
          lanes: built.laneCounts,
          townRecords: built.townRecords,
          objectSites: built.rows.flatMap((row) =>
            row.objectSites.map((site) => ({ word: hex4(row.word), ...site }))
          )
        },
        null,
        2
      )
    );
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { hex, PATHS, readJson, rel, writeText } from '../lib/io.mjs';
import { getCodec, loadTextMap, scanSlot } from '../lib/text.mjs';
import { discoverCharacterTable, dumpCharacterTable, loadLocator, loadSeed } from '../lib/characters.mjs';
import { loadTarget, validateTarget } from '../lib/rom.mjs';
import { blocked, heading, info, kv, ok, warn } from '../lib/report.mjs';

const pad = (value, width) => String(value).padEnd(width);
const num = (value, width) => String(value).padStart(width);

function slotTable(family) {
  const codec = getCodec(family.codec);
  if (!codec) throw new Error(`Unknown text codec "${family.codec}".`);
  const glyphs = family.glyphs ?? null;
  const lines = [
    `# ${family.id} - ${family.label}`,
    `# ${family.offsetHex}  ${family.slotCount} slots x ${family.stride} bytes  codec ${family.codec}`,
    `# ${family.semantics}`,
    '',
    `${pad('slot', 5)} ${pad('offset', 10)} ${num('glyphs', 6)}  text`
  ];
  let nonEmpty = 0;
  let unresolved = 0;
  return {
    codec,
    lines,
    read(data) {
      for (let slot = 0; slot < family.slotCount; slot += 1) {
        const start = family.offset + slot * family.stride;
        const raw = data.subarray(start, start + family.stride);
        const scan = scanSlot(codec, raw, glyphs);
        const text = scan.tokens.map((token) => token.text).join('');
        if (scan.tokens.length) nonEmpty += 1;
        unresolved += scan.tokens.filter((token) => token.resolved === false).length;
        lines.push(`${num(slot, 5)} ${hex(start)}  ${num(scan.tokens.length, 6)}  ${text}`);
      }
      return { nonEmpty, unresolved };
    }
  };
}

function townTable(family, symbols) {
  const codec = getCodec(family.codec);
  if (!codec) throw new Error(`Unknown text codec "${family.codec}".`);
  const glyphs = family.glyphs ?? family.fontPage ?? null;
  const fontPage = family.fontPage ?? null;
  const table = family.pointerTable;
  const stride = family.stride;
  const lines = [
    `# ${family.id} - ${family.label}`,
    `# pointers ${table.offsetHex} (${table.count} x ${table.entrySize})  blocks ${family.blockPool.startHex}-${family.blockPool.endHex}  codec ${family.codec}`,
    `# ${family.semantics}`,
    '# Tile codes are drawn by $00ED5A from the live VRAM page at 0x8000 (tiles 0x180-0x1BF,',
    '# 4bpp, OBJ palette 2). Below 0x40 a dakuten sprite 0x1BF is drawn over base tile',
    '# 0x180+code; 0x40-0x7F a handakuten 0x1BE over 0x180+(code-0x40); 0x80+ is tile 0x100+code.',
    fontPage
      ? '# Identities come from the fontPage table; {Txx}, {Dxx} and {Hxx} mark tiles it cannot name yet.'
      : '# No fontPage table is loaded, so every code stays a tile placeholder.',
    ''
  ];
  if (fontPage) {
    const tiles = Object.keys(fontPage.tiles ?? {}).length;
    lines.push(
      `# fontPage ${fontPage.status}: ${tiles} named tiles, source ${fontPage.source?.state ?? '-'} frame ${fontPage.source?.frame ?? '-'}`,
      `# decode ${fontPage.decode?.routine ?? '-'}`,
      ''
    );
  }
  const dispatch = family.dispatch ?? null;
  const scriptPointers = dispatch?.scriptTable?.pointers ?? [];
  if (dispatch) {
    lines.push(
      `# dispatch: byte ${dispatch.kindByte} = kind, byte ${dispatch.paramByte} = param`,
      `# kind 0x00-0x0C indexes the ${scriptPointers.length}-word script table at ${dispatch.scriptTable.address}; kind 0x${dispatch.mapTransitionKind.toString(16).toUpperCase().padStart(2, '0')} is a map transition (param low nibble = map, high nibble = next event index)`,
      ''
    );
  }
  lines.push(`${pad('map', 4)} ${pad('block', 6)} ${pad('offset', 10)} ${pad('type', 5)} ${pad('cond', 5)} ${num('H', 2)} ${num('V', 2)} ${pad('kind', 6)} ${pad('param', 5)} target  text`);
  let blocks = 0;
  let unresolved = 0;
  const transitions = [];
  return {
    lines,
    read(data) {
      for (let map = 0; map < table.count; map += 1) {
        const pointer = data.readUInt16LE(table.offset + map * table.entrySize);
        let offset = table.base + pointer;
        for (let index = 0; index < (family.maxBlocksPerMap ?? 64); index += 1) {
          const raw = data.subarray(offset, offset + stride);
          if (raw[0] === 0xFF) break;
          const scan = scanSlot(codec, raw.subarray(4, 14), glyphs);
          const text = scan.tokens.map((token) => token.text).join('');
          unresolved += scan.tokens.filter((token) => token.resolved === false).length;
          let kindText = '-';
          let paramText = '-';
          let target = '-';
          if (dispatch) {
            const kind = raw[dispatch.kindByte];
            const param = raw[dispatch.paramByte];
            kindText = `0x${kind.toString(16).toUpperCase().padStart(2, '0')}`;
            paramText = `0x${param.toString(16).toUpperCase().padStart(2, '0')}`;
            if (kind === dispatch.mapTransitionKind) {
              const destination = param & 0x0F;
              const nextIndex = param >> 4;
              target = `map ${destination} index ${nextIndex}`;
              transitions.push({ map, index, destination, nextIndex });
            } else if (kind < scriptPointers.length) {
              target = `script ${kind} -> 0x1D:${scriptPointers[kind].replace(/^0x/, '').toUpperCase()}`;
            } else {
              target = `unresolved kind 0x${kind.toString(16).toUpperCase().padStart(2, '0')}`;
            }
          }
          lines.push(`${num(map, 4)} ${num(index, 6)} ${hex(offset)} ${pad(`0x${raw[0].toString(16).toUpperCase().padStart(2, '0')}`, 5)} ${pad(`0x${raw[1].toString(16).toUpperCase().padStart(2, '0')}`, 5)} ${num(raw[2], 2)} ${num(raw[3], 2)} ${pad(kindText, 6)} ${pad(paramText, 5)} ${pad(target, 26)}${text}`);
          blocks += 1;
          offset += stride;
        }
      }
      if (transitions.length) {
        lines.push('', '# Map transitions (kind 0x0D):');
        lines.push(`${pad('map', 4)} ${pad('block', 6)} ${pad('to', 4)} ${pad('index', 6)}`);
        for (const row of transitions) {
          lines.push(`${num(row.map, 4)} ${num(row.index, 6)} ${num(row.destination, 4)} ${num(row.nextIndex, 6)}`);
        }
      }
      if (symbols?.records?.length) {
        lines.push('', '# Decoded identities from the live map font page (VRAM 0x8000, tiles 0x180-0x1FE):');
        lines.push(`${pad('map', 4)} ${pad('idx', 4)} ${pad('type', 8)} identity`);
        for (const record of symbols.records) {
          const identity = record.type === 'country' ? record.text : null;
          if (identity) lines.push(`${num(record.map, 4)} ${num(record.index, 4)} ${pad(record.type, 8)} ${identity}`);
        }
        const identified = (symbols.townSymbolIdentities?.records ?? []);
        if (identified.length) {
          lines.push('', '# Town symbol identities paired with the block of the same condition:');
          lines.push(`${pad('map', 4)} ${pad('idx', 4)} ${pad('block', 6)} identity`);
          for (const record of identified) {
            lines.push(`${num(record.map, 4)} ${num(record.index, 4)} ${num(record.pairedBlock ?? '-', 6)} ${record.identity}`);
          }
        }
      }
      return { blocks, unresolved };
    }
  };
}

function symbolTable(symbols) {
  const identities = new Map(
    (symbols.townSymbolIdentities?.records ?? []).map((record) => [`${record.map}:${record.index}`, record.identity])
  );
  const lines = [
    `# country-town-symbols - ${symbols.label}`,
    `# ${symbols.offsetHex}  ${symbols.recordCount} records x ${symbols.stride} bytes  ${symbols.countryCount} country strings, ${symbols.symbolCount} town symbols`,
    `# ${symbols.semantics}`,
    '',
    `${pad('map', 4)} ${pad('idx', 4)} ${pad('offset', 10)} ${pad('type', 8)} ${pad('raw', 12)} ${num('H', 2)} ${num('V', 2)}  label`
  ];
  for (const record of symbols.records) {
    const label = record.type === 'country'
      ? record.text
      : identities.get(`${record.map}:${record.index}`) ?? `{symbol ${record.map}:${record.index}}`;
    lines.push(`${num(record.map, 4)} ${num(record.index, 4)} ${hex(record.offset)} ${pad(record.type, 8)} ${pad(record.rawHex, 12)} ${num(record.tileH, 2)} ${num(record.tileV, 2)}  ${label}`);
  }
  return { lines, countries: symbols.countryCount, symbols: symbols.symbolCount };
}

function opcodeTable(spec) {
  const table = spec.dispatchTable;
  const lines = [
    `# ${spec.target}-script-opcodes - event-script command map`,
    `# dispatch ${table.address}  ${table.entries} entries, table ends ${table.tableEnd}`,
    `# command byte ${spec.encoding.commandByte}: opcode = byte & ${spec.encoding.opcodeMask}, terminator ${spec.encoding.terminator}`,
    `# length field ${spec.encoding.lengthField} is read only by opcodes 00, 07, 08 and 0A`,
    '# scripts live in bank $1D; opcode 02 jumps to another segment, so a script is a graph, not one linear pass',
    '',
    `${pad('op', 5)} ${pad('handler', 10)} ${pad('operand bytes', 58)} name`,
    ...spec.opcodes.map((opcode) => `${pad(opcode.opcode, 5)} ${pad(opcode.handler, 10)} ${pad(opcode.operandBytes, 58)} ${opcode.name}`)
  ];
  const open = spec.openQuestions ?? [];
  if (open.length) {
    lines.push('', '# Open questions:');
    for (const question of open) lines.push(`# - ${question}`);
  }
  return { lines, opcodes: spec.opcodes.length };
}

function characterTable(dump) {
  const lines = [
    `# character-table - layout ${dump.table.layout}`,
    `# ${dump.table.offsetHex}-${dump.table.endOffsetHex}  ${dump.table.slotCount} slots x ${dump.table.stride} bytes  sha256 ${dump.table.sha256}`,
    `# ${dump.table.populatedCount} populated, ${dump.table.blankCount} blank, ${dump.table.unusedCount} unused, ${dump.table.unmappedCount} unmapped`,
    ''
  ];
  for (const record of dump.records) {
    const name = record.nameJp ?? record.nameEn ?? '(unnamed)';
    lines.push(`## ${record.id} ${name}  [${record.slotStatus}]  ${record.offsetHex ?? '-'}`);
    lines.push(`raw ${record.rawHex ?? '-'}`);
    if (record.fields) {
      for (const [key, value] of Object.entries(record.fields)) lines.push(`  ${pad(key, 16)} ${value}`);
    }
    lines.push('');
  }
  return { lines };
}

export function runDump(targets, flags = {}) {
  const results = [];
  let okAll = true;
  let anyBlocked = false;

  for (const target of targets) {
    if (target !== 'jp') {
      info(`Content dump: ${target.toUpperCase()} has no populated database yet; skipping.`);
      continue;
    }
    if (!flags.json) heading(`Content dump: ${target.toUpperCase()}`);

    let loaded;
    try {
      loaded = loadTarget(target, flags);
    } catch (error) {
      if (error.code !== 'ROM_MISSING') throw error;
      anyBlocked = true;
      results.push({ target, status: 'blocked', error: error.message });
      if (!flags.json) blocked(error.message);
      continue;
    }

    const validation = validateTarget(loaded);
    if (!validation.ok) {
      okAll = false;
      results.push({ target, status: 'failed', errors: validation.errors });
      if (!flags.json) for (const error of validation.errors) warn(error);
      continue;
    }

    const outDir = join(PATHS.artifacts, 'dump');
    mkdirSync(outDir, { recursive: true });
    const text = loadTextMap(target);
    const written = [];
    const summary = [];

    for (const family of text.families) {
      const table = family.kind === 'town-blocks' ? townTable(family, text.countryTownSymbols) : slotTable(family);
      const counts = table.read(loaded.data);
      const path = join(outDir, `${family.id}.txt`);
      writeText(path, `${table.lines.join('\n')}\n`);
      written.push(path);
      summary.push({ id: family.id, path, ...counts });
    }

    if (text.countryTownSymbols) {
      const table = symbolTable(text.countryTownSymbols);
      const path = join(outDir, `${target}-country-town-symbols.txt`);
      writeText(path, `${table.lines.join('\n')}\n`);
      written.push(path);
      summary.push({ id: 'country-town-symbols', path, countries: table.countries, symbols: table.symbols });
    }

    const opcodeSpec = readJson(join(PATHS.root, 'db-jp', 'code', 'opcodes.json'));
    const opcodes = opcodeTable(opcodeSpec);
    const opcodePath = join(outDir, `${target}-script-opcodes.txt`);
    writeText(opcodePath, `${opcodes.lines.join('\n')}\n`);
    written.push(opcodePath);
    summary.push({ id: 'script-opcodes', path: opcodePath, opcodes: opcodes.opcodes });

    const seed = loadSeed();
    const locator = loadLocator(target);
    const discovery = discoverCharacterTable(loaded.data, seed);
    const dump = dumpCharacterTable(loaded.data, seed, locator, discovery);
    const characters = characterTable(dump);
    const characterPath = join(outDir, `${target}-character-table.txt`);
    writeText(characterPath, `${characters.lines.join('\n')}\n`);
    written.push(characterPath);
    summary.push({ id: 'character-table', path: characterPath, records: dump.records.length });

    const indexPath = join(outDir, `${target}-index.txt`);
    const indexLines = [
      `# ${target.toUpperCase()} content dump`,
      `# ROM ${loaded.path}`,
      `# sha256 ${loaded.sha256}  crc32 ${loaded.crc32}`,
      '',
      `${pad('table', 28)} ${pad('path', 52)} counts`,
      ...summary.map((row) => {
        const counts = [row.nonEmpty !== undefined ? `${row.nonEmpty} non-empty` : null,
          row.unresolved ? `${row.unresolved} tile placeholders` : null,
          row.blocks !== undefined ? `${row.blocks} blocks` : null,
          row.countries !== undefined ? `${row.countries} countries, ${row.symbols} symbols` : null,
          row.records !== undefined ? `${row.records} records` : null,
          row.opcodes !== undefined ? `${row.opcodes} opcodes` : null].filter(Boolean).join(', ');
        return `${pad(row.id, 28)} ${pad(rel(row.path), 52)} ${counts}`;
      }),
      '',
      'Only families with evidenceStatus "confirmed" in db-jp/tables/index.json are dumped.',
      'Generated output; artifacts/ is gitignored.'
    ];
    writeText(indexPath, `${indexLines.join('\n')}\n`);
    written.push(indexPath);

    if (!flags.json) {
      for (const row of summary) kv(row.id, `${row.path}${row.nonEmpty !== undefined ? ` (${row.nonEmpty} non-empty)` : ''}`);
      kv('Index', indexPath);
      kv('Files', written.length);
      ok(`${target.toUpperCase()} content dump written to ${outDir}.`);
    }
    results.push({ target, status: 'ok', outDir, files: written, summary });
  }

  return { ok: okAll, blocked: anyBlocked, results };
}

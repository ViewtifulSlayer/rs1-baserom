import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hex, PATHS, readJson, rel, writeText } from '../lib/io.mjs';
import { getCodec, loadTextMap, scanSlot, townLabelLines } from '../lib/text.mjs';
import { page13Names, poolRange, scriptEntries, scriptSegments } from '../lib/scripts.mjs';
import { discoverCharacterTable, dumpCharacterTable, loadLocator, loadSeed } from '../lib/characters.mjs';
import { loadTarget, validateTarget } from '../lib/rom.mjs';
import { blocked, heading, kv, ok, warn } from '../lib/report.mjs';

const pad = (value, width) => String(value).padEnd(width);
const num = (value, width) => String(value).padStart(width);
const hexAddress = (value) => `0x${value.toString(16).toUpperCase().padStart(4, '0')}`;

// Placeholder forms emitted by the text codecs: {XX} for an unknown Latin byte,
// {K/T/L/H/G/Dxx} for a missing glyph or font tile, and {symbol m:i} for an
// unnamed country/town symbol. The EN dump must resolve all of them.
export function findPlaceholderTokens(lines) {
  const hits = [];
  lines.forEach((line, index) => {
    const tokens = line.match(/\{(?:[0-9A-F]{2}|[A-Z][0-9A-F]{2}|symbol \d+:\d+)\}/g);
    if (tokens) hits.push({ line: index + 1, tokens, text: line });
  });
  return hits;
}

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
        unresolved += scan.tokens.filter((token) => token.resolved === false || token.kind === 'unresolved').length;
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
    ...(family.codec === 'rs1-town-en'
      ? [
          '# EN tile codes are drawn by $00ED5A, redirected to $20:9100 for codes below 0x40.',
          '# A low code selects a word in the 64-word pair table at $20:F000 (57 valid): the high byte is',
          '# the top label line and the low byte the bottom line. 0x80+ is tile 0x100+code.',
          '# Identities come from the fontPage table; a two-line label is printed as TOP / BOTTOM.'
        ]
      : [
          '# Tile codes are drawn by $00ED5A from the live VRAM page at 0x8000 (tiles 0x180-0x1BF,',
          '# 4bpp, OBJ palette 2). Below 0x40 a dakuten sprite 0x1BF is drawn over base tile',
          '# 0x180+code; 0x40-0x7F a handakuten 0x1BE over 0x180+(code-0x40); 0x80+ is tile 0x100+code.',
          fontPage
            ? '# Identities come from the fontPage table; {Txx}, {Dxx} and {Hxx} mark tiles it cannot name yet.'
            : '# No fontPage table is loaded, so every code stays a tile placeholder.'
        ]),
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
  const users = new Map();
  return {
    lines,
    users,
    read(data) {
      for (let map = 0; map < table.count; map += 1) {
        const pointer = data.readUInt16LE(table.offset + map * table.entrySize);
        let offset = table.base + pointer;
        for (let index = 0; index < (family.maxBlocksPerMap ?? 64); index += 1) {
          const raw = data.subarray(offset, offset + stride);
          if (raw[0] === 0xFF) break;
          const scan = scanSlot(codec, raw.subarray(4, 14), glyphs);
          const label = townLabelLines(scan.tokens);
          const text = label.lines.length > 1 ? label.lines.join(' / ') : label.text;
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
              const list = users.get(kind) ?? [];
              list.push({ map, block: index, param, text });
              users.set(kind, list);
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
        lines.push('', family.codec === 'rs1-town-en'
          ? '# Country labels from the EN font pages; the 35 town symbols are JP kana the patch leaves unchanged:'
          : '# Decoded identities from the live map font page (VRAM 0x8000, tiles 0x180-0x1FE):');
        lines.push(`${pad('map', 4)} ${pad('idx', 4)} ${pad('type', 8)} identity`);
        for (const record of symbols.records) {
          const identity = record.type === 'country' ? record.text : null;
          if (identity) lines.push(`${num(record.map, 4)} ${num(record.index, 4)} ${pad(record.type, 8)} ${identity}`);
        }
        const identified = (symbols.townSymbolIdentities?.records ?? []);
        if (identified.length) {
          lines.push('', family.codec === 'rs1-town-en'
            ? '# JP town-symbol identities paired with the block of the same condition:'
            : '# Town symbol identities paired with the block of the same condition:');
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

function scriptSection(spec, data, users, names = null) {
  const table = spec.scriptTable;
  const poolEnd = table.poolTail ? Number.parseInt(table.poolTail, 16) : null;
  const entries = scriptEntries(data, table, poolEnd);
  const pool = poolRange(entries);
  const named = new Map((table.entries ?? []).map((entry) => [entry.id, entry]));
  const lines = [
    `# ${spec.target}-scripts - the bank-$1D event-script table`,
    `# table ${table.address}  ${table.pointers.length} entries  pool 0x${pool.start.toString(16).toUpperCase()}${pool.end === null ? '+' : `-0x${pool.end.toString(16).toUpperCase()}`}`,
    '# Each entry is the head of a segment graph: opcode $02 jumps to another address, so an',
    '# entry that ends early continues at its goto targets. Widths come from the bank-0 handlers:',
    '# $00/$01/$0A open a store block, an expression of one-byte sub-commands (each with an',
    '# $E42A operand) that ends at the byte $1F, which is the store, not a segment terminator.',
    '# Sub-command operands: $13:XX byte at page $13, *$13:XX word at page $13 (spelled',
    '# by name once data/jp/code/script-variables.json names the field),',
    '# #$XX and #$XXXX immediate byte and word, rand(XX) a random byte in 0..XX from',
    '# $801B (vector slot 9 -> $8888) with the seed at DP $10/$11.',
    '',
    `${pad('id', 3)} ${pad('entry', 14)} ${num('bytes', 6)} ${num('overlays', 9)} ${num('segments', 9)} ${num('cmds', 5)}  role`
  ];
  const rows = [];
  for (const entry of entries) {
    const meta = named.get(entry.id) ?? {};
    const overlays = users.get(entry.id) ?? [];
    const decoded = scriptSegments(data, entry.pointer, entry.end, null, names);
    const commands = decoded.segments.reduce((total, segment) => total + segment.commands.length, 0);
    rows.push({ entry, meta, overlays, decoded, commands });
    lines.push(
      `${num(entry.id, 3)} ${pad(`${entry.pointerHex}`, 14)} ${num(entry.size ?? '-', 6)} ${num(overlays.length, 9)} ${num(decoded.segments.length, 9)} ${num(commands, 5)}  ${meta.name ?? '(unnamed)'}`
    );
  }
  lines.push('', '# Overlays that dispatch to each entry (kind byte -> script-table index):');
  lines.push(`${pad('id', 3)} ${pad('map:block', 12)} ${pad('param', 6)} place`);
  let orphan = 0;
  for (const row of rows) {
    if (!row.overlays.length) {
      orphan += 1;
      lines.push(`${num(row.entry.id, 3)} ${pad('-', 12)} ${pad('-', 6)} no map record dispatches to this entry`);
      continue;
    }
    for (const record of row.overlays) {
      lines.push(`${num(row.entry.id, 3)} ${pad(`${record.map}:${record.block}`, 12)} ${pad(`0x${record.param.toString(16).toUpperCase().padStart(2, '0')}`, 6)} ${record.text}`);
    }
  }
  for (const row of rows) {
    const span = row.entry.endHex ? `${row.entry.pointerHex}-${row.entry.endHex}` : `${row.entry.pointerHex}-?`;
    lines.push('', `## script ${row.entry.id} ${row.meta.name ?? '(unnamed)'}  ${span}  ${row.entry.size ?? '?'} bytes`);
    if (row.meta.idBasis) lines.push(`# ${row.meta.idBasis}`);
    for (const segment of row.decoded.segments) {
      lines.push('', `# segment ${segment.startHex}${segment.start === row.entry.pointer ? ' (entry)' : ''}`);
      if (!segment.commands.length && !segment.truncated) lines.push('#   (empty: terminator at the first byte)');
      for (const command of segment.commands) {
        const raw = data.subarray(
          (0x1d & 0x7f) * 0x8000 + (command.address - 0x8000),
          (0x1d & 0x7f) * 0x8000 + (command.address - 0x8000) + command.width
        );
        lines.push(`  ${command.addressHex}  ${raw.toString('hex').toUpperCase().padEnd(command.width * 2 + 4)} ${pad(command.name, 22)} ${command.text}`);
      }
      const last = segment.commands[segment.commands.length - 1];
      if (segment.terminated && last) {
        lines.push(`  ${hexAddress(last.address + last.width)}  ${'1F'.padEnd(last.width * 2 + 4)} ${pad('terminator', 22)} ends the segment`);
      }
      if (segment.truncated) {
        const raw = segment.truncated.raw ? `  bytes ${segment.truncated.raw}` : '';
        lines.push(`  ${hexAddress(segment.truncated.address)}  stop: ${segment.truncated.reason}${raw}`);
      }
      else if (!segment.terminated) {
        const why = last && last.opcode === 0x02
          ? `body ends with ${last.text}`
          : `no terminator before ${row.entry.endHex ?? '?'}`;
        lines.push(`  ${hexAddress(last ? last.address + last.width : segment.start)}  end: ${why}`);
      }
    }
    for (const problem of row.decoded.problems) lines.push(`# ! ${hexAddress(problem.address)}  ${problem.reason}`);
  }
  return { lines, entries: entries.length, orphan, users: [...users.values()].reduce((total, list) => total + list.length, 0) };
}

// The page-$13 field table: every offset the streams address, with the evidence
// behind the ones that have a name.
function page13Table(vars) {
  const page = vars.page;
  const counts = vars.summary;
  const lines = [
    `# ${vars.target}-script-variables - the page-$13 work page`,
    `# ${page.cpuAddress} (mirror ${page.mirror})  ${page.size} bytes  ${counts.fields} offsets, ${counts.operands} operands`,
    `# ${counts.namedFields} named fields covering ${counts.namedOperands} operands`,
    `# ${page.summary}`,
    `# ${page.addressing}`,
    '#',
    '# evidence:'
  ];
  for (const item of page.evidence) lines.push(`# - ${item}`);
  lines.push(
    '',
    `${pad('offset', 8)} ${pad('name', 12)} ${pad('kind', 11)} ${num('w', 2)} ${num('ops', 5)} ${num('read', 5)} ${num('word', 5)} ${num('write', 6)} ${num('ovl', 4)}  meaning`
  );
  for (const field of vars.fields) {
    lines.push(
      `${pad(field.offset, 8)} ${pad(field.name ?? '-', 12)} ${pad(field.kind, 11)} ${num(field.width, 2)} ` +
      `${num(field.operands, 5)} ${num(field.reads, 5)} ${num(field.wordReads, 5)} ${num(field.writes, 6)} ${num(field.overlays, 4)}  ${field.meaning ?? ''}`
    );
    if (field.writtenBy) lines.push(`${pad('', 8)} written by ${field.writtenBy.join(', ')}`);
  }
  const observed = vars.observation;
  if (observed) {
    lines.push('', '# Live observation', `# ${observed.state}  (${observed.rom})`, `# ${observed.method}`);
    lines.push(`# ${Object.entries(observed.read).map(([offset, value]) => `${offset}=${value}`).join('  ')}`);
    for (const note of observed.notes) lines.push(`# - ${note}`);
  }
  return { lines, fields: vars.fields.length, named: counts.namedFields };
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
    '# store blocks: $00/$01/$0A, sub-commands through $E018, byte $1F = store (index 31)',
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

function characterTable(dump, target) {
  const lines = [
    `# ${target}-character-table - layout ${dump.table.layout}`,
    `# ${dump.table.offsetHex}-${dump.table.endOffsetHex}  ${dump.table.slotCount} slots x ${dump.table.stride} bytes  sha256 ${dump.table.sha256}`,
    `# ${dump.table.populatedCount} populated, ${dump.table.blankCount} blank, ${dump.table.unusedCount} unused, ${dump.table.unmappedCount} unmapped`,
    ''
  ];
  for (const record of dump.records) {
    const name = target === 'en'
      ? record.nameEn ?? record.nameJp ?? '(unnamed)'
      : record.nameJp ?? record.nameEn ?? '(unnamed)';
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

    const outDir = flags.outDir ? String(flags.outDir) : join(PATHS.artifacts, 'dump');
    mkdirSync(outDir, { recursive: true });
    const text = loadTextMap(target);
    const written = [];
    const summary = [];

    let blockUsers = null;
    for (const family of text.families) {
      const table = family.kind === 'town-blocks' ? townTable(family, text.countryTownSymbols) : slotTable(family);
      const counts = table.read(loaded.data);
      if (table.users?.size) blockUsers = table.users;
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

    // The opcode and page-$13 tables are JP evidence; data/en has no equivalent
    // spec yet, so EN gets the text, symbol and character tables only.
    if (target === 'jp') {
      const opcodeSpec = readJson(join(PATHS.root, 'data/jp', 'code', 'opcodes.json'));
      const opcodes = opcodeTable(opcodeSpec);
      const opcodePath = join(outDir, `${target}-script-opcodes.txt`);
      writeText(opcodePath, `${opcodes.lines.join('\n')}\n`);
      written.push(opcodePath);
      summary.push({ id: 'script-opcodes', path: opcodePath, opcodes: opcodes.opcodes });

      const variableSpec = readJson(join(PATHS.root, 'data/jp', 'code', 'script-variables.json'));
      const variables = page13Table(variableSpec);
      const variablePath = join(outDir, `${target}-script-variables.txt`);
      writeText(variablePath, `${variables.lines.join('\n')}\n`);
      written.push(variablePath);
      summary.push({ id: 'script-variables', path: variablePath, fields: variables.fields, named: variables.named });

      const page13 = page13Names(variableSpec);
      const scripts = scriptSection(opcodeSpec, loaded.data, blockUsers ?? new Map(), page13);
      const scriptPath = join(outDir, `${target}-scripts.txt`);
      writeText(scriptPath, `${scripts.lines.join('\n')}\n`);
      written.push(scriptPath);
      summary.push({ id: 'scripts', path: scriptPath, scripts: scripts.entries, overlays: scripts.users });
    }

    const seed = loadSeed();
    const locator = loadLocator(target);
    const discovery = discoverCharacterTable(loaded.data, seed);
    const dump = dumpCharacterTable(loaded.data, seed, locator, discovery);
    const characters = characterTable(dump, target);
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
          row.unresolved ? `${row.unresolved} unresolved glyphs` : null,
          row.blocks !== undefined ? `${row.blocks} blocks` : null,
          row.countries !== undefined ? `${row.countries} countries, ${row.symbols} symbols` : null,
          row.records !== undefined ? `${row.records} records` : null,
          row.opcodes !== undefined ? `${row.opcodes} opcodes` : null,
          row.scripts !== undefined ? `${row.scripts} scripts, ${row.overlays} overlays` : null,
          row.fields !== undefined ? `${row.fields} fields, ${row.named} named` : null].filter(Boolean).join(', ');
        return `${pad(row.id, 28)} ${pad(rel(row.path), 52)} ${counts}`;
      }),
      '',
      `Text families and country/town symbols come from data/${target}/text.json.`,
      target === 'jp'
        ? 'Script opcode, page-$13 and segment dumps read data/jp/code and are JP-only.'
        : 'Script dumps are not written for EN: data/en has no opcode or page-$13 spec yet.',
      'Generated output; work/artifacts/ is gitignored.'
    ];
    writeText(indexPath, `${indexLines.join('\n')}\n`);
    written.push(indexPath);

    if (target === 'en') {
      const placeholderHits = written.flatMap((path) => {
        const lines = readFileSync(path, 'utf8').split(/\r?\n/);
        return findPlaceholderTokens(lines).map((hit) => ({ ...hit, file: rel(path) }));
      });
      if (placeholderHits.length) {
        okAll = false;
        const errors = placeholderHits.slice(0, 10).map(
          (hit) => `${hit.file}:${hit.line} contains ${hit.tokens.join(', ')}`
        );
        if (placeholderHits.length > 10) errors.push(`${placeholderHits.length - 10} more placeholder line(s) not listed.`);
        if (!flags.json) for (const error of errors) warn(error);
        results.push({ target, status: 'failed', errors, outDir, files: written });
        continue;
      }
    }

    if (!flags.json) {
      for (const row of summary) {
        const counts = [
          row.nonEmpty !== undefined ? `${row.nonEmpty} non-empty` : null,
          row.unresolved ? `${row.unresolved} unresolved glyphs` : null,
          row.blocks !== undefined ? `${row.blocks} blocks` : null
        ].filter(Boolean).join(', ');
        kv(row.id, `${row.path}${counts ? ` (${counts})` : ''}`);
      }
      kv('Index', indexPath);
      kv('Files', written.length);
      ok(`${target.toUpperCase()} content dump written to ${outDir}.`);
    }
    results.push({ target, status: 'ok', outDir, files: written, summary });
  }

  return { ok: okAll, blocked: anyBlocked, results };
}

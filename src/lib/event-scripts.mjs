// Bank $1D event-script index and decoder.
//
// The 13-word table at $1D:8000 points at the entries that tile
// $1D:B4C9-$1D:BE2E (pool tail $1D:BE42; word 13 at $1D:801A is $0000). The
// 26 words at $1D:801C-$1D:804F form a secondary pointer table into the same
// script pool ($1D:8050-$1D:D8FF). After the pool sit five fixed tables:
// $1D:D900 (128 x 12), $1D:DF00 (128 x 5), $1D:E180 (80 x 12),
// $1D:E540 (64 x 48) and $1D:F140 (256 x 2). The $1D:F340-$FFFF tail data is
// mapped in regions.json and its readers are recorded in RUNBOOK 5.34. The
// $1D:F550 lead is checked byte-for-byte. Dialogue is not in bank $1D: it is
// inline in the bank $1A-$1C command streams (the dialoguePool block records
// where).

import { decodeScript, fileOffset, hexBytes, scriptEntries, scriptSegments } from './scripts.mjs';

const hex4 = (value) => `0x${value.toString(16).toUpperCase().padStart(4, '0')}`;
const hex2 = (value) => value.toString(16).toUpperCase().padStart(2, '0');
const parseHex = (value) => (/^0x[0-9A-F]+$/i.test(String(value)) ? Number.parseInt(String(value), 16) : null);
const wordAt = (data, address) => data.readUInt16LE(fileOffset(address));
const bankAddr = (file) => 0x8000 + ((file - 0x0e8000) % 0x8000);

export const EVENT_SCRIPTS = {
  bank: 0x1d,
  tableCpu: '0x1D:8000',
  tableFileOffset: 0x0e8000,
  tableCount: 13,
  sentinelAddress: 0x801a,
  secondaryCpu: '0x1D:801C',
  secondaryFileOffset: 0x0e801c,
  secondaryAddress: 0x801c,
  secondaryCount: 26,
  poolStart: 0x8050,
  poolEnd: 0xd900,
  poolCpuStart: '0x1D:8050',
  poolCpuEnd: '0x1D:D900',
  poolFileStart: 0x0e8050,
  poolFileEnd: 0x0ed900,
  poolBytes: 0xd900 - 0x8050,
  poolTail: '0xBE42',
  leadStart: 0x0ef550,
  leadEnd: 0x0ef650,
  asmPath: 'work/artifacts/dump/jp-event-scripts.asm'
};

export const EVENT_TABLES = [
  {
    key: 'eventRecords',
    id: 'event-record-table',
    name: 'Bank $1D event record table (128 x 12 bytes)',
    cpu: '0x1D:D900',
    fileOffset: '0x0ED900',
    file: 0x0ed900,
    stride: 12,
    count: 128,
    layout: '128 x 12-byte records at $1D:D900-$1D:DEFF; $00:D00D computes id*12; byte +0 read by $00:A81E/$00:A906/$00:AECB/$00:CEED, byte +7 (bit $0C) by $00:AF0A/$00:D328',
    codeRefs: ['0x00A81E', '0x00A906', '0x00AECB', '0x00CEED', '0x00AF0A', '0x00D328', '0x00D00D'],
    notes: [
      'The table ends exactly at $1D:DF00, where the 5-byte table begins; ids 64-86 of 0-127 carry byte +0 bit $40 ($D900 + id*12).',
      'RUNBOOK 5.24.8 calls this the bank-$1D record system behind the event-id mapping; field names beyond the bytes the readers touch are not claimed.'
    ]
  },
  {
    key: 'eventAux',
    id: 'event-aux-table',
    name: 'Bank $1D 5-byte auxiliary table (128 x 5 bytes)',
    cpu: '0x1D:DF00',
    fileOffset: '0x0EDF00',
    file: 0x0edf00,
    stride: 5,
    count: 128,
    layout: '128 x 5-byte records at $1D:DF00-$1D:E17F, indexed (id & $7F)*5; byte +0 read by $00:A837/$00:A91F and tested for bit $08 and AND #$07',
    codeRefs: ['0x00A837', '0x00A91F'],
    notes: ['Five-byte records; the table ends exactly at $1D:E180.']
  },
  {
    key: 'spellEntries',
    id: 'spell-entry-table',
    name: 'Bank $1D spell-entry table (80 x 12 bytes)',
    cpu: '0x1D:E180',
    fileOffset: '0x0EE180',
    file: 0x0ee180,
    stride: 12,
    count: 80,
    layout: '80 x 12-byte entries at $1D:E180-$1D:E53F; $00:D854 draws entries and $00:D7E3 builds a page from +$3A masks; indexed (($51 & $0F)*8 + $20)*12 and ($1F*8 + $20)*12; +0 read by $00:AE61/$00:D65E/$00:D80B/$00:D88A, +7 by $00:AE9A/$00:D35E',
    codeRefs: ['0x00AE61', '0x00D65E', '0x00D80B', '0x00D88A', '0x00AE9A', '0x00D35E', '0x00D7E3', '0x00D854'],
    notes: ['The 12-byte spell-entry table of RUNBOOK 5.11; the table ends exactly at $1D:E540.']
  },
  {
    key: 'eventBlocks',
    id: 'event-block-table',
    name: 'Bank $1D 48-byte block table (64 blocks x 4 x 12 bytes)',
    cpu: '0x1D:E540',
    fileOffset: '0x0EE540',
    file: 0x0ee540,
    stride: 48,
    count: 64,
    layout: '64 x 48-byte blocks at $1D:E540-$1D:F13F (256 x 12-byte records); $00:D2E0 computes X = $55*48 + ($56-1)*12; +0 & $3F compared with $41 ($00:D11D/$00:D307), +4 & $FF compared with #$0A ($00:D0F2), +7 to $D3A2 ($00:D31A)',
    codeRefs: ['0x00D11D', '0x00D307', '0x00D0F2', '0x00D31A', '0x00D2E0'],
    notes: ['Each 48-byte block is four 12-byte records; the table ends exactly at $1D:F140.']
  },
  {
    key: 'eventWords',
    id: 'event-word-table',
    name: 'Bank $1D word table (256 x 2 bytes)',
    cpu: '0x1D:F140',
    fileOffset: '0x0EF140',
    file: 0x0ef140,
    stride: 2,
    count: 256,
    layout: '256 little-endian words at $1D:F140-$1D:F33F, indexed ($41 & $FF)*2; $00:D028 loads the word into $1666 and branches to $D0AF when it is zero',
    codeRefs: ['0x00D028'],
    notes: ['Values are dominated by $0100 (162), $FA63 (45) and $0300 (30); the other ten distinct words are $7654, $F543, $FC84, $FF63, $FFA5, $FFD5, $FFF8, $FFFC, $FFFD and $FFFF. The role is unnamed.']
  }
];

function collectTargets(segments) {
  const goto = new Set();
  const scriptJsr = new Set();
  const call = new Set();
  for (const segment of segments) {
    for (const command of segment.commands) {
      if (command.opcode === 0x02) goto.add(command.text.split(' ')[1]);
      else if (command.opcode === 0x05) scriptJsr.add(command.text.split(' ')[1]);
      else if (command.opcode === 0x03 && command.text.startsWith('call ')) call.add(command.text.slice(5));
    }
  }
  const sorted = (set) => [...set].sort();
  return { goto: sorted(goto), scriptJsr: sorted(scriptJsr), call: sorted(call) };
}

// Walk the $05 script-jsr target graphs. Seeds are the distinct $05 targets in
// the entry and valid secondary graphs; the walk then follows both $02 goto and
// $05 script-jsr edges transitively against the pool end. Each segment decodes
// linearly from its start to the first terminator or opcode outside the
// 13-entry table, so a truncated segment marks a data boundary where the walk
// leaves the script table.
export function walkScriptJsr(data, roots, limit = EVENT_SCRIPTS.poolEnd) {
  const sources = new Map();
  const segments = [];
  const jsrTargets = new Set();
  const gotoTargets = new Set();
  const seedTargets = new Set(roots);
  const problems = [];
  const queue = [];
  const enqueue = (target, source) => {
    if (sources.has(target)) return;
    sources.set(target, source);
    queue.push(target);
  };
  for (const root of [...roots].sort((a, b) => a - b)) {
    jsrTargets.add(root);
    enqueue(root, 'seed');
  }
  while (queue.length) {
    const start = queue.shift();
    if (start < EVENT_SCRIPTS.poolStart || start >= limit) {
      problems.push({ address: hex4(start), reason: 'script-jsr graph target is outside the script pool' });
      continue;
    }
    const decode = decodeScript(data, start, limit);
    segments.push({ start, startHex: hex4(start), source: sources.get(start), withinEntry: false, ...decode });
    for (const command of decode.commands) {
      if (command.opcode !== 0x02 && command.opcode !== 0x05) continue;
      const target = wordAt(data, command.address + 1);
      if (command.opcode === 0x05) {
        jsrTargets.add(target);
        enqueue(target, 'jsr');
      } else {
        gotoTargets.add(target);
        enqueue(target, 'goto');
      }
    }
  }
  return {
    segments,
    seedTargets: [...seedTargets].sort((a, b) => a - b),
    jsrTargets: [...jsrTargets].sort((a, b) => a - b),
    gotoTargets: [...gotoTargets].sort((a, b) => a - b),
    problems
  };
}

function buildScriptJsrBlock(walk, seedCommands) {
  const sourceCounts = { seed: 0, goto: 0, jsr: 0 };
  const truncationMap = new Map();
  const segments = walk.segments
    .map((segment) => {
      sourceCounts[segment.source] += 1;
      const last = segment.commands[segment.commands.length - 1];
      const end = last ? last.address + last.width : segment.start;
      const truncated = segment.truncated
        ? { address: hex4(segment.truncated.address), reason: segment.truncated.reason }
        : null;
      if (truncated) {
        const key = `${truncated.address}|${truncated.reason}`;
        if (!truncationMap.has(key)) {
          truncationMap.set(key, { address: truncated.address, reason: truncated.reason, segments: 0 });
        }
        truncationMap.get(key).segments += 1;
      }
      return {
        start: segment.startHex,
        source: segment.source,
        commands: segment.commands.length,
        end: hex4(end),
        terminated: Boolean(segment.terminated),
        truncated
      };
    })
    .sort((a, b) => parseHex(a.start) - parseHex(b.start));
  const truncations = [...truncationMap.values()]
    .sort((a, b) => parseHex(a.address) - parseHex(b.address) || a.reason.localeCompare(b.reason));
  return {
    description: 'Transitive $05 script-jsr walk seeded from every distinct $05 command in the 13 entry graphs and the 25 valid secondary graphs; each segment decodes against the pool end 0xD900 and the walk follows both $02 goto and $05 script-jsr edges.',
    limit: hex4(EVENT_SCRIPTS.poolEnd),
    seedCommands,
    seedTargets: walk.seedTargets.map(hex4),
    targets: walk.jsrTargets.map(hex4),
    segments,
    sources: sourceCounts,
    truncations,
    problems: walk.problems
  };
}

function scanLead(data) {
  const values = new Set();
  const nonzero = [];
  for (let file = EVENT_SCRIPTS.leadStart; file < EVENT_SCRIPTS.leadEnd; file += 1) {
    if (data[file] !== 0) {
      nonzero.push(file);
      values.add(data[file]);
    }
  }
  return {
    id: 'enemy-spell-usage',
    range: { start: '0xEF550', end: '0xEF64F', size: 256 },
    status: 'reported',
    nonzeroBytes: nonzero.length,
    values: [...values].sort((a, b) => a - b),
    firstNonzero: nonzero.length ? hex4(bankAddr(nonzero[0])) : null,
    lastNonzero: nonzero.length ? hex4(bankAddr(nonzero[nonzero.length - 1])) : null,
    note: 'The 256 bytes are 235 zero bytes and 21 bytes equal to 0x01, all at $1D:F630-$1D:F64E. No direct reader targets $1D:F550; the only computed writer arm ($8795 in the statically unreachable $877A block) would land at $F630+ and was not hit in the Phase 5 live probes, so the claim stays reported (RUNBOOK 5.34).'
  };
}

function buildTables(data) {
  const tables = {};
  for (const definition of EVENT_TABLES) {
    const first = data.subarray(definition.file, definition.file + definition.stride);
    const last = data.subarray(
      definition.file + (definition.count - 1) * definition.stride,
      definition.file + definition.count * definition.stride
    );
    tables[definition.key] = {
      id: definition.id,
      name: definition.name,
      cpu: definition.cpu,
      fileOffset: definition.fileOffset,
      stride: definition.stride,
      count: definition.count,
      bytes: definition.stride * definition.count,
      layout: definition.layout,
      codeRefs: [...definition.codeRefs],
      notes: [...definition.notes],
      firstRecord: first.toString('hex').toUpperCase(),
      lastRecord: last.toString('hex').toUpperCase()
    };
  }
  return tables;
}

export function decodeEventScripts(data, spec, options = {}) {
  const scriptTable = spec?.scriptTable ?? spec;
  const poolTail = Number.parseInt(scriptTable.poolTail, 16);
  const entries = scriptEntries(data, scriptTable, poolTail);
  const meta = new Map((scriptTable.entries ?? []).map((entry) => [entry.id, entry]));
  const covered = new Uint8Array(EVENT_SCRIPTS.poolBytes);
  const jsrSeedCommands = new Set();
  const jsrSeedTargets = new Set();
  const noteScriptJsr = (segments) => {
    for (const segment of segments) {
      for (const command of segment.commands) {
        if (command.opcode !== 0x05 || jsrSeedCommands.has(command.address)) continue;
        jsrSeedCommands.add(command.address);
        jsrSeedTargets.add(wordAt(data, command.address + 1));
      }
    }
  };
  const mark = (segments) => {
    for (const segment of segments) {
      for (const command of segment.commands) {
        for (let offset = 0; offset < command.width; offset += 1) {
          const address = command.address + offset;
          if (address >= EVENT_SCRIPTS.poolStart && address < EVENT_SCRIPTS.poolEnd) {
            covered[address - EVENT_SCRIPTS.poolStart] = 1;
          }
        }
      }
    }
  };

  const entryList = entries.map((entry) => {
    const decoded = scriptSegments(data, entry.pointer, entry.end, null);
    noteScriptJsr(decoded.segments);
    const within = decoded.segments.filter((segment) => segment.withinEntry);
    const truncated = decoded.segments.filter((segment) => segment.truncated).length;
    mark(decoded.segments);
    return {
      id: entry.id,
      name: meta.get(entry.id)?.name ?? `entry-${entry.id}`,
      pointer: entry.pointerHex,
      end: entry.endHex,
      size: entry.size,
      segments: decoded.segments.length,
      withinEntrySegments: within.length,
      commands: within.reduce((total, segment) => total + segment.commands.length, 0),
      allCommands: decoded.segments.reduce((total, segment) => total + segment.commands.length, 0),
      truncated,
      problems: decoded.problems.length,
      status: truncated === 0 && decoded.problems.length === 0 ? 'decoded' : 'partial',
      targets: collectTargets(decoded.segments)
    };
  });

  const secondaryPointers = Array.from(
    { length: EVENT_SCRIPTS.secondaryCount },
    (_, id) => wordAt(data, EVENT_SCRIPTS.secondaryAddress + id * 2)
  );
  const secondaryEntries = secondaryPointers.map((pointer, id) => {
    const pointerHex = hex4(pointer);
    if (pointer < EVENT_SCRIPTS.poolStart || pointer >= EVENT_SCRIPTS.poolEnd) {
      return {
        id, pointer: pointerHex, status: 'invalid', reason: 'pointer is outside the script pool',
        segments: 0, commands: 0, truncated: 0, problems: 0
      };
    }
    const opcode = data[fileOffset(pointer)] & 0x1f;
    if (opcode > 0x0c) {
      return {
        id, pointer: pointerHex, status: 'invalid',
        reason: `opcode 0x${hex2(opcode)} is outside the 13-entry table`,
        segments: 0, commands: 0, truncated: 0, problems: 0
      };
    }
    const decoded = scriptSegments(data, pointer, EVENT_SCRIPTS.poolEnd, EVENT_SCRIPTS.poolEnd);
    const truncatedSegments = decoded.segments.filter((segment) => segment.truncated);
    const problems = decoded.problems.length;
    if (truncatedSegments.length || problems) {
      const broke = truncatedSegments[0];
      const reason = broke
        ? `truncated at 0x${broke.truncated.address.toString(16).toUpperCase().padStart(4, '0')}: ${broke.truncated.reason}`
        : decoded.problems[0].reason;
      return {
        id, pointer: pointerHex, status: 'invalid', reason,
        segments: 0, commands: 0, truncated: truncatedSegments.length, problems
      };
    }
    mark(decoded.segments);
    noteScriptJsr(decoded.segments);
    return {
      id,
      pointer: pointerHex,
      status: 'decoded',
      segments: decoded.segments.length,
      commands: decoded.segments.reduce((total, segment) => total + segment.commands.length, 0),
      truncated: 0,
      problems: 0
    };
  });

  const scriptJsrWalk = walkScriptJsr(data, [...jsrSeedTargets], EVENT_SCRIPTS.poolEnd);
  mark(scriptJsrWalk.segments);
  const scriptJsrBlock = buildScriptJsrBlock(scriptJsrWalk, jsrSeedCommands.size);
  const scriptJsrSummary = {
    seedCommands: scriptJsrBlock.seedCommands,
    seedTargets: scriptJsrBlock.seedTargets.length,
    targets: scriptJsrBlock.targets.length,
    segments: scriptJsrBlock.segments.length,
    commands: scriptJsrBlock.segments.reduce((total, segment) => total + segment.commands, 0),
    terminated: scriptJsrBlock.segments.filter((segment) => segment.terminated).length,
    truncated: scriptJsrBlock.segments.filter((segment) => segment.truncated !== null).length,
    problems: scriptJsrBlock.problems.length
  };

  const coveredBytes = covered.reduce((total, value) => total + value, 0);
  const sum = (list, field) => list.reduce((total, item) => total + item[field], 0);
  const targetList = { goto: new Set(), scriptJsr: new Set(), call: new Set() };
  for (const entry of entryList) {
    for (const key of Object.keys(targetList)) {
      for (const target of entry.targets[key]) targetList[key].add(target);
    }
  }

  return {
    schemaVersion: 1,
    target: 'jp',
    description: 'Bank-$1D event-script index: the 13-word table at $1D:8000, the 26-word secondary table at $1D:801C, the script pool at $1D:8050-$1D:D8FF with its transitive $05 script-jsr walk, the five record tables at $1D:D900-$1D:F33F, the $1D:F550 spell-usage lead and the dialogue-pool pointer.',
    rom: options.rom ?? null,
    table: {
      cpu: EVENT_SCRIPTS.tableCpu,
      fileOffset: '0x0E8000',
      count: EVENT_SCRIPTS.tableCount,
      sentinel: hex4(wordAt(data, EVENT_SCRIPTS.sentinelAddress)),
      pointers: scriptTable.pointers.map((pointer) => hex4(Number.parseInt(pointer, 16))),
      poolTail: hex4(poolTail)
    },
    secondaryTable: {
      cpu: EVENT_SCRIPTS.secondaryCpu,
      fileOffset: '0x0E801C',
      count: EVENT_SCRIPTS.secondaryCount,
      pointers: secondaryPointers.map(hex4),
      decoded: secondaryEntries.filter((entry) => entry.status === 'decoded').length,
      invalid: secondaryEntries.filter((entry) => entry.status === 'invalid').length
    },
    pool: {
      cpuStart: EVENT_SCRIPTS.poolCpuStart,
      cpuEnd: EVENT_SCRIPTS.poolCpuEnd,
      fileStart: '0x0E8050',
      fileEnd: '0x0ED900',
      bytes: EVENT_SCRIPTS.poolBytes
    },
    summary: {
      entries: entryList.length,
      decodedEntries: entryList.filter((entry) => entry.status === 'decoded').length,
      entrySegments: sum(entryList, 'segments'),
      withinEntrySegments: sum(entryList, 'withinEntrySegments'),
      entryCommands: sum(entryList, 'commands'),
      entryAllCommands: sum(entryList, 'allCommands'),
      secondaryPointers: secondaryEntries.length,
      secondaryDecoded: secondaryEntries.filter((entry) => entry.status === 'decoded').length,
      secondaryInvalid: secondaryEntries.filter((entry) => entry.status === 'invalid').length,
      secondarySegments: sum(secondaryEntries, 'segments'),
      secondaryCommands: sum(secondaryEntries, 'commands'),
      targets: {
        goto: targetList.goto.size,
        scriptJsr: targetList.scriptJsr.size,
        call: targetList.call.size
      },
      scriptJsr: scriptJsrSummary,
      coveredBytes,
      coveragePercent: Number(((coveredBytes / EVENT_SCRIPTS.poolBytes) * 100).toFixed(2))
    },
    entries: entryList,
    secondaryEntries,
    scriptJsr: scriptJsrBlock,
    tables: buildTables(data),
    enemySpellUsageLead: scanLead(data),
    dialoguePool: {
      status: 'located',
      where: 'inline in the $1A/$1B/$1C command-stream pool (data/jp/code/pool.json; work/artifacts/dump/jp-command-pool.asm)',
      codec: 'rs1-kana-kanji glyphs; 0xFF is the line break; $3F XX is a 2x2-tile kanji glyph and $4C+ are single tiles',
      interpreter: 'The bank-0 reader at $00:A0A5 reads a stream byte; with $167F clear, byte $3F or byte >= $4C goes to $00:A443 (glyph path), bytes below $10 go to $00:A172, and bytes $10-$4B otherwise dispatch through the 60-word table at $00:A1AB (index (byte-$10)*2). $00:A443 sets $167F=1 when it sees $3F with the flag clear, so the next byte is drawn through $00:A456/$00:A4B9 as a 2x2-tile kanji glyph ($00:A50F clears $167F and builds ((byte<<2)+$0100)&$03FF | $95); bytes >= $4C draw as single tiles through $00:A4B9 (byte*2 -> word at $00:9000; $FF is special-cased at $00:A4C1 to copy $98 to $96).',
      limitation: 'Resolved in the text-aware command-pool decoder (src/lib/command-pool.mjs): $3F plus its index is a two-byte kanji token and bytes >= $4C are one-byte glyph tokens, so text-bearing entries no longer split into fake blocks. data/jp/code/pool.json textRuns holds 4862 primary runs (4887 with wrap spans) decoded through the canonical rs1-kana-kanji charset, with {Kxx}/{Gxx} placeholders where a glyph has no assigned identity.'
    }
  };
}

export function validateEventScriptsIndex(index) {
  const errors = [];
  const warnings = [];
  if (index?.schemaVersion !== 1) errors.push('Event-script index schemaVersion must be 1.');
  if (index?.target !== 'jp') errors.push('Event-script index target must be jp.');
  const table = index?.table;
  if (!table || table.cpu !== EVENT_SCRIPTS.tableCpu) errors.push(`Event-script table must sit at ${EVENT_SCRIPTS.tableCpu}.`);
  if (table?.fileOffset !== '0x0E8000') errors.push('Event-script table fileOffset must be 0x0E8000.');
  if (table?.count !== EVENT_SCRIPTS.tableCount) errors.push(`Event-script table must have ${EVENT_SCRIPTS.tableCount} entries.`);
  if (table?.poolTail !== EVENT_SCRIPTS.poolTail) errors.push(`Event-script table poolTail must be ${EVENT_SCRIPTS.poolTail}.`);
  if (table?.sentinel !== '0x0000') errors.push('Event-script table sentinel word must be 0x0000.');
  if (!Array.isArray(table?.pointers) || table.pointers.length !== EVENT_SCRIPTS.tableCount) {
    errors.push(`Event-script table must list ${EVENT_SCRIPTS.tableCount} pointers.`);
  }

  const entries = index?.entries ?? [];
  if (entries.length !== EVENT_SCRIPTS.tableCount) {
    errors.push(`Event-script index must have ${EVENT_SCRIPTS.tableCount} entries, found ${entries.length}.`);
  }
  const sorted = [...entries].sort((a, b) => (parseHex(a.pointer) ?? 0) - (parseHex(b.pointer) ?? 0));
  if (sorted.length) {
    if (sorted[0].pointer !== '0xB4C9') errors.push('Event-script entries must start at 0xB4C9.');
    for (let i = 1; i < sorted.length; i += 1) {
      if (sorted[i].pointer !== sorted[i - 1].end) {
        errors.push(`Event-script entry ${sorted[i].id} does not start at the previous entry end.`);
      }
    }
    if (sorted[sorted.length - 1].end !== table?.poolTail) {
      errors.push('Event-script entries must tile to the table poolTail.');
    }
  }

  const ids = new Set();
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (entry.id !== i) errors.push(`Event-script entry ${i} has id ${entry.id}.`);
    if (ids.has(entry.id)) errors.push(`Duplicate event-script entry id ${entry.id}.`);
    ids.add(entry.id);
    if (!entry.name) errors.push(`Event-script entry ${entry.id} has no name.`);
    if (entry.pointer !== table?.pointers?.[entry.id]) {
      errors.push(`Event-script entry ${entry.id} pointer does not match the tracked table.`);
    }
    const start = parseHex(entry.pointer);
    const end = parseHex(entry.end);
    if (start === null || end === null) {
      errors.push(`Event-script entry ${entry.id} has a malformed pointer or end.`);
    } else if (entry.size !== end - start) {
      errors.push(`Event-script entry ${entry.id} size does not match its span.`);
    }
    for (const field of ['segments', 'withinEntrySegments', 'commands', 'allCommands', 'truncated', 'problems']) {
      if (!Number.isInteger(entry[field]) || entry[field] < 0) {
        errors.push(`Event-script entry ${entry.id} has an invalid ${field}.`);
      }
    }
    if (entry.withinEntrySegments > entry.segments) {
      errors.push(`Event-script entry ${entry.id} has more within-entry segments than segments.`);
    }
    if (entry.commands > entry.allCommands) {
      errors.push(`Event-script entry ${entry.id} has more entry commands than all-segment commands.`);
    }
    if (entry.status !== 'decoded') errors.push(`Event-script entry ${entry.id} is not decoded.`);
    if (entry.truncated !== 0 || entry.problems !== 0) {
      errors.push(`Event-script entry ${entry.id} has truncated segments or graph problems.`);
    }
    for (const key of ['goto', 'scriptJsr', 'call']) {
      const list = entry.targets?.[key];
      if (!Array.isArray(list)) {
        errors.push(`Event-script entry ${entry.id} is missing its ${key} targets.`);
        continue;
      }
      for (const target of list) {
        if (!/^(?:[0-9A-F]{2}:)?0x[0-9A-F]{4}$/.test(String(target))) {
          errors.push(`Event-script entry ${entry.id} has a malformed ${key} target ${target}.`);
        }
      }
    }
  }

  const summary = index?.summary;
  if (!summary) {
    errors.push('Event-script index has no summary.');
  } else {
    const sum = (field) => entries.reduce((total, entry) => total + (Number.isInteger(entry[field]) ? entry[field] : 0), 0);
    if (summary.entries !== entries.length) errors.push(`Event-script summary entries ${summary.entries} does not match ${entries.length}.`);
    if (summary.decodedEntries !== entries.filter((entry) => entry.status === 'decoded').length) {
      errors.push('Event-script summary decodedEntries does not match the entries.');
    }
    if (summary.entrySegments !== sum('segments')) errors.push('Event-script summary entrySegments does not match the entries.');
    if (summary.withinEntrySegments !== sum('withinEntrySegments')) errors.push('Event-script summary withinEntrySegments does not match the entries.');
    if (summary.entryCommands !== sum('commands')) errors.push('Event-script summary entryCommands does not match the entries.');
    if (summary.entryAllCommands !== sum('allCommands')) errors.push('Event-script summary entryAllCommands does not match the entries.');
    const union = { goto: new Set(), scriptJsr: new Set(), call: new Set() };
    for (const entry of entries) {
      for (const key of Object.keys(union)) {
        for (const target of entry.targets?.[key] ?? []) union[key].add(target);
      }
    }
    for (const key of Object.keys(union)) {
      if (summary.targets?.[key] !== union[key].size) errors.push(`Event-script summary ${key} target count does not match the entries.`);
    }
  }

  const secondary = index?.secondaryTable;
  const secondaryEntries = index?.secondaryEntries ?? [];
  if (!secondary || secondary.cpu !== EVENT_SCRIPTS.secondaryCpu) {
    errors.push(`Event-script secondary table must sit at ${EVENT_SCRIPTS.secondaryCpu}.`);
  }
  if (secondary?.fileOffset !== '0x0E801C') errors.push('Event-script secondary table fileOffset must be 0x0E801C.');
  if (secondary?.count !== EVENT_SCRIPTS.secondaryCount) errors.push(`Event-script secondary table must have ${EVENT_SCRIPTS.secondaryCount} words.`);
  if (!Array.isArray(secondary?.pointers) || secondary.pointers.length !== EVENT_SCRIPTS.secondaryCount) {
    errors.push(`Event-script secondary table must list ${EVENT_SCRIPTS.secondaryCount} pointers.`);
  }
  if (secondaryEntries.length !== EVENT_SCRIPTS.secondaryCount) {
    errors.push(`Event-script index must have ${EVENT_SCRIPTS.secondaryCount} secondary entries, found ${secondaryEntries.length}.`);
  }
  const decodedSecondary = secondaryEntries.filter((entry) => entry.status === 'decoded').length;
  const invalidSecondary = secondaryEntries.filter((entry) => entry.status === 'invalid').length;
  for (let i = 0; i < secondaryEntries.length; i += 1) {
    const entry = secondaryEntries[i];
    if (entry.id !== i) errors.push(`Secondary entry ${i} has id ${entry.id}.`);
    if (entry.pointer !== secondary?.pointers?.[entry.id]) errors.push(`Secondary entry ${entry.id} pointer does not match the table.`);
    if (!['decoded', 'invalid', 'partial'].includes(entry.status)) errors.push(`Secondary entry ${entry.id} has invalid status ${entry.status}.`);
    if (entry.status === 'invalid' && !entry.reason) errors.push(`Secondary entry ${entry.id} is invalid without a reason.`);
    if (entry.status === 'decoded' && (entry.truncated !== 0 || entry.problems !== 0)) {
      errors.push(`Secondary entry ${entry.id} is marked decoded but has truncated segments or problems.`);
    }
    if (entry.status === 'invalid' && (entry.segments !== 0 || entry.commands !== 0)) {
      errors.push(`Secondary entry ${entry.id} is invalid but still carries segments or commands.`);
    }
  }
  if (secondary?.decoded !== decodedSecondary) errors.push('Event-script secondary table decoded count does not match its entries.');
  if (secondary?.invalid !== invalidSecondary) errors.push('Event-script secondary table invalid count does not match its entries.');
  if (summary) {
    if (summary.secondaryPointers !== secondaryEntries.length) errors.push('Event-script summary secondaryPointers does not match the entries.');
    if (summary.secondaryDecoded !== decodedSecondary) errors.push('Event-script summary secondaryDecoded does not match the entries.');
    if (summary.secondaryInvalid !== invalidSecondary) errors.push('Event-script summary secondaryInvalid does not match the entries.');
    if (summary.secondarySegments !== secondaryEntries.reduce((total, entry) => total + entry.segments, 0)) {
      errors.push('Event-script summary secondarySegments does not match the entries.');
    }
    if (summary.secondaryCommands !== secondaryEntries.reduce((total, entry) => total + entry.commands, 0)) {
      errors.push('Event-script summary secondaryCommands does not match the entries.');
    }
  }

  const pool = index?.pool;
  if (!pool || pool.bytes !== EVENT_SCRIPTS.poolBytes) {
    errors.push(`Event-script pool must be ${EVENT_SCRIPTS.poolBytes} bytes.`);
  }
  if (pool?.cpuStart !== EVENT_SCRIPTS.poolCpuStart) errors.push(`Event-script pool must start at ${EVENT_SCRIPTS.poolCpuStart}.`);
  if (pool?.cpuEnd !== EVENT_SCRIPTS.poolCpuEnd) errors.push(`Event-script pool must end at ${EVENT_SCRIPTS.poolCpuEnd}.`);
  if (pool?.fileStart !== '0x0E8050' || pool?.fileEnd !== '0x0ED900') {
    errors.push('Event-script pool file offsets must be 0x0E8050-0x0ED900.');
  }
  if (summary) {
    if (!Number.isInteger(summary.coveredBytes) || summary.coveredBytes < 0 || summary.coveredBytes > EVENT_SCRIPTS.poolBytes) {
      errors.push('Event-script summary coveredBytes is out of range.');
    } else {
      const expected = Number(((summary.coveredBytes / EVENT_SCRIPTS.poolBytes) * 100).toFixed(2));
      if (summary.coveragePercent !== expected) {
        errors.push(`Event-script summary coveragePercent ${summary.coveragePercent} does not match ${expected}.`);
      }
    }
  }

  const scriptJsr = index?.scriptJsr;
  if (!scriptJsr) {
    errors.push('Event-script index is missing the scriptJsr block.');
  } else {
    if (typeof scriptJsr.description !== 'string' || scriptJsr.description.length === 0) {
      errors.push('Event-script scriptJsr block needs a description.');
    }
    if (scriptJsr.limit !== hex4(EVENT_SCRIPTS.poolEnd)) {
      errors.push(`Event-script scriptJsr limit must be ${hex4(EVENT_SCRIPTS.poolEnd)}.`);
    }
    if (!Number.isInteger(scriptJsr.seedCommands) || scriptJsr.seedCommands < 0) {
      errors.push('Event-script scriptJsr seedCommands must be a non-negative integer.');
    }
    const checkWalkList = (list, label) => {
      if (!Array.isArray(list)) {
        errors.push(`Event-script scriptJsr ${label} must be an array.`);
        return [];
      }
      let previous = -1;
      for (const value of list) {
        if (!/^0x[0-9A-F]{4}$/.test(String(value))) {
          errors.push(`Event-script scriptJsr ${label} has malformed address ${value}.`);
          continue;
        }
        const numeric = parseHex(value);
        if (numeric <= previous) errors.push(`Event-script scriptJsr ${label} must be sorted and unique at ${value}.`);
        previous = numeric;
        if (numeric < EVENT_SCRIPTS.poolStart || numeric >= EVENT_SCRIPTS.poolEnd) {
          errors.push(`Event-script scriptJsr ${label} address ${value} is outside the script pool.`);
        }
      }
      return list;
    };
    const seedTargets = checkWalkList(scriptJsr.seedTargets, 'seedTargets');
    const targets = checkWalkList(scriptJsr.targets, 'targets');
    const targetSet = new Set(targets);
    for (const seed of seedTargets) {
      if (!targetSet.has(seed)) errors.push(`Event-script scriptJsr seed target ${seed} is missing from targets.`);
    }
    if (!Array.isArray(scriptJsr.segments)) {
      errors.push('Event-script scriptJsr segments must be an array.');
    } else {
      const walkSegments = scriptJsr.segments;
      const starts = new Set();
      const sourceCounts = { seed: 0, goto: 0, jsr: 0 };
      const truncationMap = new Map();
      let previousStart = -1;
      let commandTotal = 0;
      let terminated = 0;
      let truncated = 0;
      for (const segment of walkSegments) {
        const start = parseHex(segment?.start);
        if (start === null || !/^0x[0-9A-F]{4}$/.test(String(segment?.start))) {
          errors.push('Event-script scriptJsr segment has a malformed start.');
          continue;
        }
        if (starts.has(segment.start)) errors.push(`Duplicate event-script scriptJsr segment start ${segment.start}.`);
        if (start <= previousStart) errors.push(`Event-script scriptJsr segments must be sorted and unique at ${segment.start}.`);
        previousStart = start;
        starts.add(segment.start);
        if (start < EVENT_SCRIPTS.poolStart || start >= EVENT_SCRIPTS.poolEnd) {
          errors.push(`Event-script scriptJsr segment start ${segment.start} is outside the script pool.`);
        }
        if (!['seed', 'goto', 'jsr'].includes(segment.source)) {
          errors.push(`Event-script scriptJsr segment ${segment.start} has invalid source ${segment.source}.`);
        } else {
          sourceCounts[segment.source] += 1;
        }
        if (!Number.isInteger(segment.commands) || segment.commands < 0) {
          errors.push(`Event-script scriptJsr segment ${segment.start} has an invalid commands count.`);
        } else {
          commandTotal += segment.commands;
        }
        if (!/^0x[0-9A-F]{4}$/.test(String(segment.end))) {
          errors.push(`Event-script scriptJsr segment ${segment.start} has a malformed end.`);
        }
        if (typeof segment.terminated !== 'boolean') {
          errors.push(`Event-script scriptJsr segment ${segment.start} must record terminated.`);
        } else if (segment.terminated) {
          terminated += 1;
        }
        if (segment.truncated === null) {
          // Clean stop: terminator or pool limit.
        } else if (
          segment.truncated && typeof segment.truncated === 'object' &&
          /^0x[0-9A-F]{4}$/.test(String(segment.truncated.address)) &&
          typeof segment.truncated.reason === 'string' && segment.truncated.reason.length > 0
        ) {
          if (segment.truncated.address !== segment.end) {
            errors.push(`Event-script scriptJsr segment ${segment.start} truncated address does not match its end.`);
          }
          if (segment.terminated) {
            errors.push(`Event-script scriptJsr segment ${segment.start} cannot be both terminated and truncated.`);
          }
          truncated += 1;
          const key = `${segment.truncated.address}|${segment.truncated.reason}`;
          if (!truncationMap.has(key)) {
            truncationMap.set(key, { address: segment.truncated.address, reason: segment.truncated.reason, segments: 0 });
          }
          truncationMap.get(key).segments += 1;
        } else {
          errors.push(`Event-script scriptJsr segment ${segment.start} has an invalid truncated field.`);
        }
      }
      const seedStarts = new Set(walkSegments.filter((segment) => segment.source === 'seed').map((segment) => segment.start));
      for (const seed of seedTargets) {
        if (!seedStarts.has(seed)) errors.push(`Event-script scriptJsr seed target ${seed} has no seed segment.`);
      }
      for (const segment of walkSegments) {
        if (segment.source === 'seed' && !seedTargets.includes(segment.start)) {
          errors.push(`Event-script scriptJsr seed segment ${segment.start} is not listed in seedTargets.`);
        }
        if (segment.source === 'jsr' && !targetSet.has(segment.start)) {
          errors.push(`Event-script scriptJsr jsr segment ${segment.start} is not listed in targets.`);
        }
      }
      const sources = scriptJsr.sources;
      for (const key of ['seed', 'goto', 'jsr']) {
        if (sources?.[key] !== sourceCounts[key]) {
          errors.push(`Event-script scriptJsr source tally ${key} does not match the segments.`);
        }
      }
      const expectedTruncations = [...truncationMap.values()]
        .sort((a, b) => parseHex(a.address) - parseHex(b.address) || a.reason.localeCompare(b.reason));
      if (!Array.isArray(scriptJsr.truncations)) {
        errors.push('Event-script scriptJsr truncations must be an array.');
      } else if (JSON.stringify(scriptJsr.truncations) !== JSON.stringify(expectedTruncations)) {
        errors.push('Event-script scriptJsr truncations do not match the segment records.');
      }
      if (!Array.isArray(scriptJsr.problems)) {
        errors.push('Event-script scriptJsr problems must be an array.');
      }
      const expectedSummary = {
        seedCommands: scriptJsr.seedCommands,
        seedTargets: seedTargets.length,
        targets: targets.length,
        segments: walkSegments.length,
        commands: commandTotal,
        terminated,
        truncated,
        problems: Array.isArray(scriptJsr.problems) ? scriptJsr.problems.length : -1
      };
      if (!summary?.scriptJsr) {
        errors.push('Event-script summary is missing the scriptJsr block.');
      } else {
        for (const key of Object.keys(expectedSummary)) {
          if (summary.scriptJsr[key] !== expectedSummary[key]) {
            errors.push(`Event-script summary scriptJsr ${key} does not match the scriptJsr block.`);
          }
        }
      }
    }
  }

  for (const definition of EVENT_TABLES) {
    const tableEntry = index?.tables?.[definition.key];
    if (!tableEntry) {
      errors.push(`Event-script index is missing the ${definition.key} table.`);
      continue;
    }
    if (tableEntry.id !== definition.id) errors.push(`Event-script table ${definition.key} id must be ${definition.id}.`);
    if (tableEntry.cpu !== definition.cpu) errors.push(`Event-script table ${definition.key} cpu must be ${definition.cpu}.`);
    if (tableEntry.fileOffset !== definition.fileOffset) errors.push(`Event-script table ${definition.key} fileOffset must be ${definition.fileOffset}.`);
    if (tableEntry.stride !== definition.stride || tableEntry.count !== definition.count) {
      errors.push(`Event-script table ${definition.key} shape must be ${definition.stride} x ${definition.count}.`);
    }
    if (tableEntry.bytes !== definition.stride * definition.count) {
      errors.push(`Event-script table ${definition.key} bytes must be ${definition.stride * definition.count}.`);
    }
    if (!Array.isArray(tableEntry.codeRefs) || tableEntry.codeRefs.length === 0) {
      errors.push(`Event-script table ${definition.key} needs codeRefs.`);
    }
    if (!/^[0-9A-F]+$/.test(String(tableEntry.firstRecord))) errors.push(`Event-script table ${definition.key} has an invalid firstRecord.`);
    if (!/^[0-9A-F]+$/.test(String(tableEntry.lastRecord))) errors.push(`Event-script table ${definition.key} has an invalid lastRecord.`);
    if (tableEntry.firstRecord?.length !== definition.stride * 2) {
      errors.push(`Event-script table ${definition.key} firstRecord must be ${definition.stride} bytes.`);
    }
    if (tableEntry.lastRecord?.length !== definition.stride * 2) {
      errors.push(`Event-script table ${definition.key} lastRecord must be ${definition.stride} bytes.`);
    }
  }

  const lead = index?.enemySpellUsageLead;
  if (!lead) {
    errors.push('Event-script index is missing the enemySpellUsageLead block.');
  } else {
    if (lead.id !== 'enemy-spell-usage') errors.push('Event-script lead id must be enemy-spell-usage.');
    if (lead.range?.start !== '0xEF550' || lead.range?.end !== '0xEF64F' || lead.range?.size !== 256) {
      errors.push('Event-script lead range must be 0xEF550-0xEF64F (256 bytes).');
    }
    if (lead.status !== 'reported') errors.push('Event-script lead status must stay reported.');
    if (lead.nonzeroBytes !== 21) errors.push('Event-script lead must report 21 nonzero bytes.');
    if (JSON.stringify(lead.values) !== JSON.stringify([1])) errors.push('Event-script lead values must be [1].');
    if (lead.firstNonzero !== '0xF630' || lead.lastNonzero !== '0xF64E') {
      errors.push('Event-script lead nonzero span must be 0xF630-0xF64E.');
    }
  }

  const dialogue = index?.dialoguePool;
  if (dialogue?.status !== 'located') errors.push('Event-script index must record the located dialogue pool.');

  return { errors, warnings };
}

function labelForEntry(entry) {
  const name = String(entry.name).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase();
  return `event_script_${String(entry.id).padStart(2, '0')}${name ? `_${name}` : ''}`;
}

function formatCommand(data, command) {
  const bytes = hexBytes(data, command.address, Math.min(command.width, 10));
  const suffix = command.width > 10 ? ' ..' : '';
  return `  0x${command.address.toString(16).toUpperCase().padStart(4, '0')}  ${(bytes + suffix).padEnd(34)} ${command.text}`;
}

function buildLabels(index) {
  const labels = new Map();
  for (const entry of index.entries) labels.set(entry.pointer, labelForEntry(entry));
  for (const entry of index.secondaryEntries) {
    if (entry.status !== 'decoded') continue;
    if (!labels.has(entry.pointer)) labels.set(entry.pointer, `secondary_${String(entry.id).padStart(2, '0')}`);
  }
  for (const target of index.scriptJsr?.targets ?? []) {
    if (!labels.has(target)) labels.set(target, `jsr_${target.slice(2).toLowerCase()}`);
  }
  return labels;
}

function renderGraph(lines, data, segments, labels, state) {
  for (const segment of segments) {
    if (state.emitted.has(segment.start)) continue;
    state.emitted.add(segment.start);
    const startHex = hex4(segment.start);
    const label = labels.get(startHex) ?? `seg_${segment.start.toString(16).toUpperCase().padStart(4, '0')}`;
    lines.push(`${label}:`);
    for (const command of segment.commands) lines.push(formatCommand(data, command));
    if (segment.truncated) {
      lines.push(`  ; truncated at 0x${segment.truncated.address.toString(16).toUpperCase().padStart(4, '0')}: ${segment.truncated.reason}`);
    }
    lines.push('');
  }
}

export function renderEventScriptAsm(index, data, entryId) {
  const entry = index.entries.find((candidate) => candidate.id === entryId);
  if (!entry) return '';
  const labels = buildLabels(index);
  const lines = [
    `; Event script ${entry.id} ${entry.name}  0x${entry.pointer.slice(2)}-0x${entry.end.slice(2)}  (${entry.size} bytes, ${entry.segments} segments, ${entry.commands} entry commands)`
  ];
  const decoded = scriptSegments(data, parseHex(entry.pointer), parseHex(entry.end), null);
  const head = parseHex(entry.pointer);
  // Keep the entry head first, then the goto targets in discovery order.
  const ordered = [
    decoded.segments.find((segment) => segment.start === head),
    ...decoded.segments.filter((segment) => segment.start !== head)
  ].filter(Boolean);
  renderGraph(lines, data, ordered, labels, { emitted: new Set() });
  return `${lines.join('\n').trimEnd()}\n`;
}

export function renderEventScriptsAsm(index, data) {
  const labels = buildLabels(index);
  const state = { emitted: new Set() };
  const s = index.summary;
  const lines = [
    '; Romancing SaGa (JP) $1D event scripts',
    '; Generated by npm run events:asm from data/jp/code/event-scripts.json',
    `; Script table 0x1D:8000: ${s.entries} entries tiling 0x1D:B4C9-0x1D:BE42; secondary table 0x1D:801C: ${s.secondaryPointers} words (${s.secondaryDecoded} decoded, ${s.secondaryInvalid} invalid)`,
    `; Pool 0x1D:8050-0x1D:D900 (${EVENT_SCRIPTS.poolBytes} bytes): ${s.coveredBytes} covered (${s.coveragePercent}%); ${s.entryCommands} entry commands, ${s.entryAllCommands} all-segment commands; script-jsr walk ${s.scriptJsr.seedTargets} seed targets, ${s.scriptJsr.segments} segments, ${s.scriptJsr.commands} commands (${s.scriptJsr.truncated} truncated)`,
    ''
  ];
  for (const entry of index.entries) {
    lines.push('; ---------------------------------------------------------------------------');
    lines.push(`; entry ${entry.id} ${entry.name}: 0x1D:${entry.pointer.slice(2)}-0x1D:${entry.end.slice(2)} (${entry.size} bytes, ${entry.segments} segments, ${entry.commands} entry commands)`);
    lines.push('; ---------------------------------------------------------------------------');
    const decoded = scriptSegments(data, parseHex(entry.pointer), parseHex(entry.end), null);
    renderGraph(lines, data, decoded.segments, labels, state);
  }
  lines.push('; ---------------------------------------------------------------------------');
  lines.push(`; secondary script table 0x1D:801C (${index.secondaryTable.count} words)`);
  lines.push('; ---------------------------------------------------------------------------');
  for (const entry of index.secondaryEntries) {
    if (entry.status !== 'decoded') {
      lines.push(`; secondary ${entry.id} ${entry.pointer} invalid: ${entry.reason ?? entry.status}`);
      continue;
    }
    const decoded = scriptSegments(data, parseHex(entry.pointer), EVENT_SCRIPTS.poolEnd, EVENT_SCRIPTS.poolEnd);
    renderGraph(lines, data, decoded.segments, labels, state);
  }
  if (index.scriptJsr) {
    const walk = walkScriptJsr(data, index.scriptJsr.seedTargets.map(parseHex), EVENT_SCRIPTS.poolEnd);
    lines.push('; ---------------------------------------------------------------------------');
    lines.push(`; script-jsr walk: ${index.scriptJsr.seedTargets.length} seed targets, ${index.scriptJsr.targets.length} distinct $05 targets, ${walk.segments.length} segments`);
    lines.push('; ---------------------------------------------------------------------------');
    renderGraph(lines, data, walk.segments, labels, state);
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

// Re-exported so callers that only need a single linear body can decode it with
// the same rules the index uses.
export { decodeScript };

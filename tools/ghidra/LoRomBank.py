# Apply the RS1 entry-point table to one imported LoROM bank, then enumerate
# the routines it calls.
#
# Runs as an analyzeHeadless -postScript after bank.mjs imports a 32 KiB bank
# at base $8000. For each entry it clears the window, sets ctx_MF/ctx_XF, then
# disassembles so the accumulator and index width match the routine's entry
# state. 65816 M/X are dynamic: MF=1 is an 8-bit accumulator, XF=1 an 8-bit
# index. Ghidra follows REP/SEP, but not PLP/RTI, so each entry needs its own
# mode rather than inheriting one from a neighbour.
#
# After the entry pass the script seeds disassembly from the code/data log runs
# for this bank (default mode), then walks JSR and JSL targets in-bank until no
# new target appears. Every discovered routine and every call site is written
# to a JSON report for the code index.
#
# Args: <job.json> with entriesPath, bank, target, reportPath, cdlPaths[], crc32

import json

from java.math import BigInteger
from ghidra.app.cmd.disassemble import DisassembleCommand
from ghidra.program.model.address import AddressSet
from ghidra.program.model.symbol import SourceType

args = getScriptArgs()
if len(args) < 1:
    raise Exception('LoRomBank.py expects a single job JSON path')

with open(str(args[0]), 'r') as handle:
    job = json.load(handle)

entries_path = str(job['entriesPath'])
bank = int(job['bank'])
target = str(job['target'])
report_path = job.get('reportPath')
cdl_paths = job.get('cdlPaths') or []
expected_crc = str(job.get('crc32') or '').upper() or None

with open(entries_path, 'r') as handle:
    spec = json.load(handle)

entries = spec.get('entries') or []
entries = sorted(entries, key=lambda item: int(str(item['address']), 0))

prog = currentProgram
listing = prog.getListing()
space = prog.getAddressFactory().getDefaultAddressSpace()
ctx = prog.getProgramContext()
mf_reg = prog.getRegister('ctx_MF')
xf_reg = prog.getRegister('ctx_XF')
if mf_reg is None or xf_reg is None:
    raise Exception('ctx_MF/ctx_XF registers not found; is the 65816 language loaded?')


def hexs(value, width=4):
    return '0x%0*X' % (width, int(value))


def in_bank(addr_int):
    return 0x8000 <= addr_int <= 0xFFFF


def set_mode(start, stop, mf, xf):
    ctx.setValue(mf_reg, start, stop, BigInteger.valueOf(mf))
    ctx.setValue(xf_reg, start, stop, BigInteger.valueOf(xf))


def ensure_disassembled(addr_int, mf, xf):
    """Disassemble at addr_int if nothing is defined there. Returns True on new code."""
    if not in_bank(addr_int):
        return False
    start = space.getAddress(addr_int)
    # A CDL run start can land inside an instruction that was already decoded
    # from a neighbouring seed; setting context over it would raise
    # ContextChangeException, so leave it alone.
    if listing.getInstructionContaining(start) is not None:
        return False
    set_mode(start, start, mf, xf)
    DisassembleCommand(start, None, True).applyTo(prog, monitor)
    return listing.getInstructionAt(start) is not None


def cdl_flags(paths, bank_index, crc):
    """Per-byte code flags for this bank, merged across every supplied CDL."""
    flags = [False] * 0x8000
    for path in paths:
        path = path.strip()
        if not path:
            continue
        with open(path, 'rb') as handle:
            blob = handle.read()
        if len(blob) < 9 + 0x8000 * (bank_index + 1):
            print('WARN: %s is too short for bank %d' % (path, bank_index))
            continue
        file_crc = (ord(blob[5]) | (ord(blob[6]) << 8) | (ord(blob[7]) << 16) | (ord(blob[8]) << 24))
        if crc and ('%08X' % file_crc) != crc:
            print('WARN: %s was logged for CRC32 %08X, not %s' % (path, file_crc, crc))
            continue
        base = 9 + bank_index * 0x8000
        for pos in range(0x8000):
            if ord(blob[base + pos]) & 1:
                flags[pos] = True
    return flags


def cdl_runs(paths, bank_index, crc):
    """Start addresses of code runs in this bank across every supplied CDL.

    Runs are computed per file, not over the merged mask: a run boundary that
    exists in one log is a real entry even when another log covers the bytes
    before it. Over-seeding is harmless (a seed inside a decoded instruction is
    ignored); under-seeding silently loses a routine.
    """
    seeds = []
    for path in paths:
        path = path.strip()
        if not path:
            continue
        with open(path, 'rb') as handle:
            blob = handle.read()
        if len(blob) < 9 + 0x8000 * (bank_index + 1):
            continue
        file_crc = (ord(blob[5]) | (ord(blob[6]) << 8) | (ord(blob[7]) << 16) | (ord(blob[8]) << 24))
        if crc and ('%08X' % file_crc) != crc:
            continue
        base = 9 + bank_index * 0x8000
        pos = 0
        while pos < 0x8000:
            if ord(blob[base + pos]) & 1:
                start = pos
                while pos < 0x8000 and (ord(blob[base + pos]) & 1):
                    pos += 1
                if pos - start >= 16:
                    seeds.append(0x8000 + start)
            else:
                pos += 1
    return sorted(set(seeds))


def scan_calls():
    calls = []
    it = listing.getInstructions(True)
    while it.hasNext():
        ins = it.next()
        raw = ins.getBytes()
        if raw is None or len(raw) == 0:
            continue
        op = raw[0] & 0xFF
        if op == 0x20 and len(raw) == 3:
            to = (raw[1] & 0xFF) | ((raw[2] & 0xFF) << 8)
            calls.append({'from': ins.getAddress().getOffset(), 'to': to, 'op': 'JSR'})
        elif op == 0x22 and len(raw) == 4:
            to = (raw[1] & 0xFF) | ((raw[2] & 0xFF) << 8) | ((raw[3] & 0xFF) << 16)
            calls.append({'from': ins.getAddress().getOffset(), 'to': to, 'op': 'JSL'})
        elif op == 0x5C and len(raw) == 4:
            # JML is a tail call: no return address, but the target is still a
            # routine entry, and this is how code leaves its bank.
            to = (raw[1] & 0xFF) | ((raw[2] & 0xFF) << 8) | ((raw[3] & 0xFF) << 16)
            calls.append({'from': ins.getAddress().getOffset(), 'to': to, 'op': 'JML'})
    return calls


block_name = 'BANK_%02X' % bank
block = prog.getMemory().getBlock(space.getAddress(0x8000))
if block is not None:
    try:
        block.setName(block_name)
    except Exception as exc:
        print('WARN: could not rename block: %s' % exc)

print('')
print('=== %s / %s ===' % (block_name, target))
print('program : %s' % prog.getName())
print('language: %s' % prog.getLanguage().getLanguageID())
print('block   : %s  (%s-%s)' % (block_name, prog.getMinAddress(), prog.getMaxAddress()))
print('entries : %d' % len(entries))
print('')

sources = {}
jumptable_ranges = []
for entry in entries:
    if str(entry.get('kind')) == 'jumptable':
        base = int(str(entry['address']), 0)
        jumptable_ranges.append((base, base + int(entry.get('window', 0x80))))


def note_source(addr_int, source):
    sources.setdefault(addr_int, [])
    if source not in sources[addr_int]:
        sources[addr_int].append(source)


def in_jumptable(addr_int):
    for start, stop in jumptable_ranges:
        if start <= addr_int < stop:
            return True
    return False


def try_create_function(addr_int):
    start = space.getAddress(addr_int)
    if getFunctionAt(start) is not None:
        return
    try:
        createFunction(start, None)
    except Exception:
        pass


def instruction_span(addr_int):
    """Count instructions from addr_int until a return, capped. Fallback for stubs."""
    cur = space.getAddress(addr_int)
    count = 0
    last = addr_int
    while count < 500:
        ins = listing.getInstructionAt(cur)
        if ins is None:
            break
        count += 1
        last = cur.getOffset() + ins.getLength()
        if ins.getMnemonicString() in ('RTS', 'RTL', 'RTI', 'JMP', 'JML', 'BRA', 'BRL'):
            break
        cur = cur.add(ins.getLength())
    return count, last


for entry in entries:
    addr_int = int(str(entry['address']), 0)
    name = str(entry.get('name') or ('entry_%04X' % addr_int))
    mf = int(entry.get('mf', 0))
    xf = int(entry.get('xf', 0))
    window = int(entry.get('window', 0x80))
    kind = str(entry.get('kind', 'function'))

    start = space.getAddress(addr_int)
    stop = space.getAddress(min(addr_int + window, 0x10000) - 1)

    listing.clearCodeUnits(start, stop, False)
    set_mode(start, stop, mf, xf)
    DisassembleCommand(start, None, True).applyTo(prog, monitor)

    outcome = ''
    if kind in ('jumptable', 'label'):
        # A header stub or a table base is an address, not a routine: creating a
        # function here would follow its branch and swallow the code it jumps to.
        createLabel(start, name, True)
        outcome = 'label'
    else:
        func = getFunctionAt(start)
        if func is None:
            func = createFunction(start, name)
        if func is None:
            createLabel(start, name, True)
            outcome = 'label only (function create failed)'
        else:
            outcome = 'function'

    note = entry.get('note')
    evidence = entry.get('evidence') or []
    lines = []
    if note:
        lines.append(str(note))
    for item in evidence:
        lines.append('evidence: %s' % item)
    if lines:
        setPlateComment(start, '\n'.join(lines))

    note_source(addr_int, 'entry')
    print('%04X  %-34s MF=%d XF=%d  %s' % (addr_int, name, mf, xf, outcome))

    cur = start
    shown = 0
    while shown < 4:
        ins = listing.getInstructionAt(cur)
        if ins is None:
            break
        print('        %04X  %s' % (cur.getOffset(), ins.toString()))
        cur = cur.add(ins.getLength())
        shown += 1
    print('')

# ---- code/data log seeds -------------------------------------------------

cdl_seeds = []
cdl_added = 0
code_flags = []
if cdl_paths:
    code_flags = cdl_flags(cdl_paths, bank, expected_crc)
    cdl_seeds = cdl_runs(cdl_paths, bank, expected_crc)
    for seed in cdl_seeds:
        if ensure_disassembled(seed, 0, 0):
            cdl_added += 1
            note_source(seed, 'cdl')
            try_create_function(seed)
    print('CDL seeds : %d run starts, %d newly disassembled, %d code bytes'
          % (len(cdl_seeds), cdl_added, sum(1 for flag in code_flags if flag)))
    print('')

# ---- recursive JSR/JSL discovery ----------------------------------------

processed = set()
for pass_index in range(16):
    calls = scan_calls()
    added = 0
    for call in calls:
        target_addr = call['to']
        if call['op'] in ('JSL', 'JML'):
            if ((target_addr >> 16) & 0xFF) != bank:
                continue
            target_addr = target_addr & 0xFFFF
        if target_addr in processed:
            continue
        processed.add(target_addr)
        if ensure_disassembled(target_addr, 0, 0):
            added += 1
            note_source(target_addr, call['op'].lower())
            try_create_function(target_addr)
        elif listing.getInstructionAt(space.getAddress(target_addr)) is not None:
            # A CDL run start or an earlier flow pass can decode a call target
            # before this walk reaches it. It is still a routine entry, and
            # skipping it here leaves decoded code with no entry and the call
            # reading as unresolved. A target inside an existing function is an
            # internal label, not an entry, and stays on the container field.
            if getFunctionContaining(space.getAddress(target_addr)) is None:
                note_source(target_addr, call['op'].lower())
                try_create_function(target_addr)
    if added == 0:
        break

calls = scan_calls()

# ---- keep declared entries whole -----------------------------------------

# A CDL seed elsewhere in the bank can be fitted around an undecoded island and
# create a body that overlaps a declared entry, truncating it. Extend each
# declared entry over its own linear run, stopping at a return, an unconditional
# jump, or the next declared entry so two routines never merge.
ENTRY_KINDS = ('function',)
declared_names = {}
for entry in entries:
    if str(entry.get('kind', 'function')) in ENTRY_KINDS and entry.get('name'):
        declared_names[int(str(entry['address']), 0)] = str(entry['name'])
declared_starts = sorted(declared_names)
for index, addr_int in enumerate(declared_starts):
    func = getFunctionAt(space.getAddress(addr_int))
    if func is None:
        continue
    limit = declared_starts[index + 1] if index + 1 < len(declared_starts) else 0x10000
    run = AddressSet()
    cur = space.getAddress(addr_int)
    while cur.getOffset() < limit:
        ins = listing.getInstructionAt(cur)
        if ins is None:
            break
        # A linear run that reaches another function's first byte stops there.
        # A hand-written routine can end in BRL/BRA and the bytes after it can be
        # a CDL-seeded function of their own; adding them here would overlap it
        # and Ghidra refuses the body.
        owner = getFunctionContaining(cur)
        if owner is not None and owner.getEntryPoint().getOffset() != addr_int:
            break
        run.addRange(cur, cur.add(ins.getLength() - 1))
        if ins.getMnemonicString() in ('RTS', 'RTL', 'RTI', 'JMP', 'JML'):
            break
        cur = cur.add(ins.getLength())
    merged = AddressSet(func.getBody())
    merged.add(run)
    if merged.getMinAddress().getOffset() < addr_int:
        # A fit or an analyzer pass can glue the code island before an entry onto
        # its body (the shared epilogue at $88E7 in bank 0 is one). The declared
        # address is where the routine starts, so drop everything earlier.
        earlier = AddressSet(space.getMinAddress(), space.getAddress(addr_int - 1))
        merged.delete(earlier)
        print('  %04X  body trimmed to its declared start' % addr_int)
    if merged.getNumAddresses() != func.getBody().getNumAddresses():
        try:
            func.setBody(merged)
        except Exception as exc:
            print('WARN: could not extend %s: %s' % (func.getName(), exc))
    # A CDL fit or the call walk can recreate the function under an auto name;
    # the declared name is the one the entry table promises.
    if func.getName() != declared_names[addr_int]:
        try:
            func.setName(declared_names[addr_int], SourceType.USER_DEFINED)
        except Exception as exc:
            print('WARN: could not rename %04X: %s' % (addr_int, exc))

print('Declared entries:')
for addr_int in declared_starts:
    func = getFunctionAt(space.getAddress(addr_int))
    if func is None:
        continue
    count = 0
    it = listing.getInstructions(func.getBody(), True)
    while it.hasNext():
        it.next()
        count += 1
    print('  %04X  %-30s %3d instructions, %d bytes'
          % (addr_int, func.getName(), count, func.getBody().getNumAddresses()))
print('')

# A routine seeded by a call may still sit on CDL-marked code; that confirms it
# was executed, which is stronger evidence than "somebody called this address".
if code_flags:
    for addr_int in sources:
        if 0x8000 <= addr_int <= 0xFFFF and code_flags[addr_int - 0x8000]:
            if 'cdl' not in sources[addr_int]:
                sources[addr_int].append('cdl')

# ---- report -------------------------------------------------------------

routines = []
for addr_int in sorted(sources.keys()):
    start = space.getAddress(addr_int)
    if listing.getInstructionAt(start) is None:
        # A discovered call target that would not decode is not a routine.
        continue
    func = getFunctionAt(start)
    body = None
    instructions = 0
    if func is not None:
        body = [hexs(func.getBody().getMinAddress().getOffset()),
                hexs(func.getBody().getMaxAddress().getOffset() + 1)]
        it = listing.getInstructions(func.getBody(), True)
        while it.hasNext():
            it.next()
            instructions += 1
    else:
        instructions, last = instruction_span(addr_int)
        body = [hexs(addr_int), hexs(last)]
    first = listing.getInstructionAt(start)
    stub = bool(first is not None and instructions == 1
                and first.getMnemonicString() in ('JMP', 'JML', 'BRA', 'BRL'))
    # A label-only entry (a bank header stub, a jump-table base) has no function
    # but still carries its declared name.
    label_name = None
    if func is None:
        symbol = getSymbolAt(start)
        if symbol is not None:
            label_name = symbol.getName()
    routines.append({
        'address': hexs(addr_int),
        'fileOffset': hexs(bank * 0x8000 + (addr_int - 0x8000), 6),
        'name': func.getName() if func is not None else label_name,
        'kind': 'jumptable' if in_jumptable(addr_int) else 'routine',
        'stub': stub,
        'sources': sources[addr_int],
        'body': body,
        'instructions': instructions
    })

call_rows = []
for call in calls:
    target_bank = ((call['to'] >> 16) & 0xFF) if call['op'] in ('JSL', 'JML') else bank
    resolved = False
    container = None
    if target_bank == bank:
        target_addr = call['to'] & 0xFFFF
        resolved = listing.getInstructionAt(space.getAddress(target_addr)) is not None
        # A call into the middle of an already-decoded routine is still a real
        # target (an internal label or a nested entry). Name the routine that
        # owns it instead of dropping the edge.
        owner = getFunctionContaining(space.getAddress(target_addr))
        if owner is not None:
            container = hexs(owner.getEntryPoint().getOffset())
    call_rows.append({
        'from': hexs(call['from']),
        'to': hexs(call['to'], 6),
        'op': call['op'],
        'targetBank': target_bank,
        'resolved': resolved,
        'container': container
    })
call_rows.sort(key=lambda row: (row['from'], row['to']))

report = {
    'schemaVersion': 1,
    'target': target,
    'bank': bank,
    'entryPoints': len(entries),
    'cdlSeeds': len(cdl_seeds),
    'cdlDisassembled': cdl_added,
    'cdlCodeBytes': sum(1 for flag in code_flags if flag) if code_flags else 0,
    'instructionCount': prog.getListing().getNumInstructions(),
    'routines': routines,
    'calls': call_rows
}

if report_path:
    with open(report_path, 'w') as handle:
        json.dump(report, handle, indent=2, sort_keys=True)
        handle.write('\n')

print('Routines  : %d discovered (%d from calls, %d from CDL)'
      % (len(routines), len([r for r in routines if 'jsr' in r['sources'] or 'jsl' in r['sources']]), cdl_added))
print('Call sites: %d' % len(call_rows))
print('Report    : %s' % (report_path or '(none)'))
print('LoRomBank: applied %d entries to %s' % (len(entries), block_name))

# Apply the RS1 entry-point table to one imported LoROM bank.
#
# Runs as an analyzeHeadless -postScript after bank.mjs imports a 32 KiB bank
# at base $8000. For each entry it clears the window, sets ctx_MF/ctx_XF, then
# disassembles so the accumulator and index width match the routine's entry
# state. 65816 M/X are dynamic: MF=1 is an 8-bit accumulator, XF=1 an 8-bit
# index. Ghidra follows REP/SEP, but not PLP/RTI, so each entry needs its own
# mode rather than inheriting one from a neighbour.
#
# Args: <entries.json> <bank> <target>

import json

from java.math import BigInteger
from ghidra.app.cmd.disassemble import DisassembleCommand

args = getScriptArgs()
if len(args) < 3:
    raise Exception('LoRomBank.py expects: <entries.json> <bank> <target>')

entries_path = str(args[0])
bank = int(str(args[1]), 0)
target = str(args[2])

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

for entry in entries:
    addr_int = int(str(entry['address']), 0)
    name = str(entry.get('name') or ('entry_%04X' % addr_int))
    mf = int(entry.get('mf', 0))
    xf = int(entry.get('xf', 0))
    window = int(entry.get('window', 0x80))
    kind = str(entry.get('kind', 'function'))

    start = space.getAddress(addr_int)
    last = min(addr_int + window, 0x10000) - 1
    stop = space.getAddress(last)

    listing.clearCodeUnits(start, stop, False)
    ctx.setValue(mf_reg, start, stop, BigInteger.valueOf(mf))
    ctx.setValue(xf_reg, start, stop, BigInteger.valueOf(xf))
    DisassembleCommand(start, None, True).applyTo(prog, monitor)

    outcome = ''
    if kind == 'jumptable':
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
            outcome = 'function, %d bytes' % func.getBody().getNumAddresses()

    note = entry.get('note')
    evidence = entry.get('evidence') or []
    lines = []
    if note:
        lines.append(str(note))
    for item in evidence:
        lines.append('evidence: %s' % item)
    if lines:
        setPlateComment(start, '\n'.join(lines))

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

print('LoRomBank: applied %d entries to %s' % (len(entries), block_name))

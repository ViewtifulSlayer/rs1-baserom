# RS1 Bank 02 Display-Object Handler Map (JP)

Static table map of the display-object bytecode handler library in bank `$02` of the JP SNES ROM (`Romancing Sa-Ga`). The map covers the routine-body gap `$02:895C-$02:AA30` (8,405 bytes), the preceding dispatch-table anchor at `$02:81FC-$02:821D`, and the adjacent far-call stub zone `$02:AA31-$02:AA9F`.

## Scope and status

- ROM: `roms/romancing-saga-jp.sfc`, 1,048,576 bytes, unheadered LoROM.
- Bank/file mapping: CPU `$02:8000-$02:FFFF` maps to file offset `0x10000 + (address - 0x8000)`. All addresses below are CPU bank-2 addresses unless written as `$09:xxxx` or `$04:xxxx`.
- Evidence: static disassembly from `work/artifacts/ghidra/gap02-bodies.json` and `work/artifacts/ghidra/obj-handlers.json`; dispatch table bytes read directly from `work/artifacts/ghidra/jp-bank02.bin`.
- Confidence: dispatch targets, counts, and all handler widths are static-verified against JP bytes. RUNBOOK 5.22.1 names `$00-$3F` and several control opcodes. Upper-half names and effects in this document are static-only unless they repeat a RUNBOOK name; no upper-half label has been live-tested.
- Updated 2026-12-18: the four width conflicts (`$02`, `$78`, `$83-$86`, `$F7`) were checked against real `$1E` selector streams, and the bank-9 endpoints reached by `$C4-$C7`, `$D4-$D7`, `$DB`, `$DC`, `$D8`, `$24`, `$25`, `$DE`, and `$DF` are named in `rs1-bank09-scroll-tilemap-api.md`. The 14 wrapper handlers that call the hidden stubs and the remaining 134 routines in this map are indexed as `Bank02_DisplayObject_*` entries (all 148 routine rows in `$895C-$AA30`; the two bytecode islands remain data); two bank-9 endpoints (`$09:C85F` and `$09:CA1F`) received a live emulator smoke test on 2026-12-18. The 32 bank-2 far-call edges left unresolved by that index pass now resolve into declared bank-9 thunks and bodies; the full call-path and range tables are in `rs1-bank09-display-object-farcalls.md`.
- Existing live/fitted coverage: RUNBOOK 5.22 documents the `$7F` display-object pool, dispatch loop, and `$02:88C4`/`$02:891B` screen setup; it also names selector scripts in `$1E` and the `$F0` call/`$F1` return convention.

### Node fields used by the handlers

| Offset | Field | Use in this map |
| --- | --- | --- |
| `+$00` | in-use flag | Set by allocator; cleared when a node is freed. |
| `+$01` | flags | Bit 3 hides the node from the live count; `$3C` clears it, `$3E`/`$3D` may set it. |
| `+$02` | counter / phase | Busy wait count, toggle phase, or multi-pass flag depending on opcode. |
| `+$03` | busy counter | Nonzero keeps the node out of the live count; set by `$7D`, `$7E`, `$7F`, `$03`, `$70`, and others. |
| `+$04`/`+$06` | screen X/Y | Node position; read/written by helpers and blit opcodes. |
| `+$08`/`+$09` | tile / attribute pair | Used by centered/mirrored blit math. |
| `+$0A` | 16-bit data pointer | Current bytecode pointer; dispatcher writes returned X back here. |
| `+$0C` | id byte | Copied to spawned children by `$3B`, `$40`, `$FE`, `$3F`, `$D0-$D3`. |
| `+$10` | aux pointer | Aux `+$00` is render class: `2` sprite, `4` battle actor, `7` direct position. |
| `+$12` | draw descriptor pointer | Used by class-2 and class-4 opcodes and position helpers. |
| `+$14` | first child | `$F8` repeats while nonzero; `$7C`/`$D0-$D3`/`$3F` spawn children. |
| `+$1A`/`+$1B` | child position bytes | Written by `$3B`; matched by `$8F01` hide-bit clear. |
| `+$1C`/`+$1D` | node stack / frame | `+$1D` is the stack byte offset; frames occupy `+$1C` upward (`+$1E` is first data byte). |

### Handler calling convention

`$02:8443` reads the opcode byte at `[node+$0A]`, doubles it, and calls the word at `$02:821E + 2*opcode` with `X = node`. The handler returns the next data pointer in `X`; the dispatcher writes it to `node+$0A`. Returning `X = 0` frees the node. `$8B94` advances one byte (Nop 1), `$8BA9` advances two bytes (Nop 2).

The **Width** column below is the normal byte step from one opcode to the next (`returned X - input data pointer`). Flow-control opcodes are marked with their data footprint and flow role: `jump`, `call`, `return`, `loop`, or `flow`. `$44` is variable (`3` on aux class 2, otherwise a jump).

## Bank context range map

| Range | Bytes | Kind | Label | Notes |
| --- | ---: | --- | --- | --- |
| `$8000-$81FB` | 508 | Routines | Other indexed bank-2 routines | Outside this map; see `data/jp/code/index.json`. |
| `$81FC-$821D` | 34 | Entry routine | Pre-table pool teardown | `$81FC`: X=`$7F:8180`, `JSR $81B2`, then clears `$7F:8180`. Purpose of `$81B2` not settled here. |
| `$821E-$841D` | 512 | Data table | 256-word handler dispatch table | 256 little-endian words; 128 distinct handler targets; all lie inside `$895C-$AA30`. |
| `$841E-$895B` | 1,342 | Routines | Display-object pool, spawn, and frame routines | Indexed routines described in RUNBOOK 5.22 (`$841E` pool setup, `$8443` per-frame dispatch, `$84E2` recursive free, `$8552` create/spawn, `$85E8`, `$8650`, `$8698`, `$86DF` wrapper, `$8712`, `$874A`, `$8776`, `$87AE`, `$87F4`, `$883A`, `$88A0`, `$88C4` screen setup, `$891B` screen setup). |
| `$895C-$AA30` | 8,405 | Routines + data | Display-object opcode handler library | 148 routines + 2 embedded bytecode islands, covering every byte with no unclassified leftovers. See the detailed range map below. |
| `$AA31-$AAA3` | 115 | Far-call stubs | Stub zone `$AA31-$AAA3` | 23 indexed stubs (`$AA31-$AA45` and `$AA4A-$AA9F`); every stub is `JSL target; RTS`. The 18 stubs at `$AA4A-$AA9F` are declared as `Bank02_FarCall_<target>` entries. |
| `$AAA4-$AAC1` | 30 | Far-call stubs | Next indexed stub block | Six stubs: `$09:CB14`, `$09:CB4E`, `$09:CD9E`, `$09:CE8E`, `$09:CEC1`, `$09:CFC1`. `$AAC2` is the next routine. |

## Detailed range map: `$895C-$AA30`

The 148 routines and two data islands below tile `$895C-$AA30` exactly. Kind `Opcode` rows are dispatch targets; `Helper` rows are support routines reached by `JSR` from handlers or from related bank-2 code; `Data` rows are bytecode streams embedded between routines, not executable dispatcher entries.

| Range | Bytes | Kind | Symbol / role | Opcode(s) |
| --- | ---: | --- | --- | --- |
| `$02:895C-$02:8983` | 40 | Helper | Push byte on node stack | - |
| `$02:8984-$02:89A4` | 33 | Helper | Pop byte from node stack | - |
| `$02:89A5-$02:89CB` | 39 | Helper | Push word on node stack | - |
| `$02:89CC-$02:89F5` | 42 | Helper | Pop word from node stack | - |
| `$02:89F6-$02:8A21` | 44 | Helper | Set node X/Y from aux+$10 record plus half tile size | - |
| `$02:8A22-$02:8A3D` | 28 | Helper | Copy node X/Y from node+$12 descriptor | - |
| `$02:8A3E-$02:8A70` | 51 | Helper | Set aux+$10 X/Y from node X/Y minus half tile size | - |
| `$02:8A71-$02:8A8C` | 28 | Helper | Store node X/Y to node+$12 descriptor | - |
| `$02:8A8D-$02:8ACB` | 63 | Helper | Push call frame and switch to sub-script | - |
| `$02:8ACC-$02:8B08` | 61 | Helper | Pop call frame and return from sub-script | - |
| `$02:8B09-$02:8B34` | 44 | Helper | Read node-stack byte at indexed offset | - |
| `$02:8B35-$02:8B63` | 47 | Helper | Push 4-byte node position record | - |
| `$02:8B64-$02:8B93` | 48 | Helper | Pop 4-byte node position record | - |
| `$02:8B94-$02:8BA8` | 21 | Opcode (nop 1) | Nop 1 | multiple (Nop 1 aliases) |
| `$02:8BA9-$02:8BBE` | 22 | Opcode (nop 2) | Nop 2 | $29, $2D, $2F, $79 |
| `$02:8BBF-$02:8BD5` | 23 | Helper | Return data+3 helper | - |
| `$02:8BD6-$02:8BED` | 24 | Helper | Return data+4 helper | - |
| `$02:8BEE-$02:8C06` | 25 | Helper | Return data+5 helper | - |
| `$02:8C07-$02:8C38` | 50 | Opcode | Call selector | $F0 |
| `$02:8C39-$02:8C62` | 42 | Opcode | Return from selector | $F1 |
| `$02:8C63-$02:8C7B` | 25 | Opcode | Push node position | $F2 |
| `$02:8C7C-$02:8C94` | 25 | Opcode | Pop node position | $F3 |
| `$02:8C95-$02:8CC9` | 53 | Opcode | Repeat start | $F4 |
| `$02:8CCA-$02:8D01` | 56 | Opcode | Repeat end | $F5 |
| `$02:8D02-$02:8D2E` | 45 | Opcode | Push return and continue | $F6 |
| `$02:8D2F-$02:8D4B` | 29 | Opcode | Loop to frame +$1C | $F7 |
| `$02:8D4C-$02:8D6F` | 36 | Opcode | Wait for children | $F8 |
| `$02:8D70-$02:8D9C` | 45 | Opcode | Wait on AB02 | $FC |
| `$02:8D9D-$02:8DAF` | 19 | Opcode | Tail jump | $F9 |
| `$02:8DB0-$02:8DDB` | 44 | Opcode | Class gate | $44 |
| `$02:8DDC-$02:8DFB` | 32 | Opcode | Call sub-script | $FA |
| `$02:8DFC-$02:8E14` | 25 | Opcode | Pop call frame | $FB |
| `$02:8E15-$02:8E3F` | 43 | Opcode (shared) | Spawn child (alias FE) | $40, $FE |
| `$02:8E40-$02:8E51` | 18 | Opcode | End/free node | $FF |
| `$02:8E52-$02:8E8B` | 58 | Opcode | Scaled busy counter | $70 |
| `$02:8E8C-$02:8EC2` | 55 | Opcode | Busy arg | $7E |
| `$02:8EC3-$02:8EE1` | 31 | Opcode | Busy 1 | $7D |
| `$02:8EE2-$02:8F00` | 31 | Opcode | Busy 2 | $7F |
| `$02:8F01-$02:8F49` | 73 | Helper | Clear hide bit 3 on nodes matching node+$1A/+$1B | - |
| `$02:8F4A-$02:8F83` | 58 | Opcode | Show all nodes | $3C |
| `$02:8F84-$02:8FD3` | 80 | Opcode | Hide unless sole node | $3E |
| `$02:8FD4-$02:9007` | 52 | Opcode | Scroll compare | $3D |
| `$02:9008-$02:906E` | 103 | Opcode | Spawn 6 children | $D0 |
| `$02:906F-$02:910F` | 161 | Opcode | Spawn 6 or 1 child | $D2 |
| `$02:9110-$02:9172` | 99 | Opcode | Spawn 32 children | $D1 |
| `$02:9173-$02:91E0` | 110 | Opcode | Spawn 16 children | $D3 |
| `$02:91E1-$02:9218` | 56 | Opcode | Spawn child | $3B |
| `$02:9219-$02:9297` | 127 | Opcode | Flush spawn requests | $3F |
| `$02:9298-$02:9306` | 111 | Opcode | Spawn centered child | $41 |
| `$02:9307-$02:936C` | 102 | Opcode | Spawn fixed-offset child | $42 |
| `$02:936D-$02:9411` | 165 | Opcode | Spawn rectangle children | $43 |
| `$02:9412-$02:9424` | 19 | Helper | Call $04:8004 | - |
| `$02:9425-$02:946C` | 72 | Opcode | Bank-4 command | $22 |
| `$02:946D-$02:948C` | 32 | Opcode | Set fixed color | $76 |
| `$02:948D-$02:94CF` | 67 | Opcode | Adjust brightness | $77 |
| `$02:94D0-$02:94EC` | 29 | Opcode | Reset fixed color | $78 |
| `$02:94ED-$02:9501` | 21 | Data | Embedded bytecode streams (3 streams) | - |
| `$02:9502-$02:9550` | 79 | Opcode | Timed spawn loop | $7C |
| `$02:9551-$02:9583` | 51 | Opcode | Palette B | $01 |
| `$02:9584-$02:95DA` | 87 | Opcode | Palette A | $00 |
| `$02:95DB-$02:961D` | 67 | Opcode | Animation tick | $02 |
| `$02:961E-$02:9660` | 67 | Opcode | Multiply counter | $03 |
| `$02:9661-$02:968E` | 46 | Opcode | Class-2 call $C579 A=$11 | $71 |
| `$02:968F-$02:96BC` | 46 | Opcode | Class-2 call $C579 A=$12 | $72 |
| `$02:96BD-$02:96EA` | 46 | Opcode | Class-2 call $C579 A=$00 | $73 |
| `$02:96EB-$02:975C` | 114 | Opcode | Two-phase palette op | $74 |
| `$02:975D-$02:97C9` | 109 | Opcode | Two-phase palette op B | $75 |
| `$02:97CA-$02:97FD` | 52 | Opcode | Set frame | $08 |
| `$02:97FE-$02:9841` | 68 | Opcode | Move up | $04 |
| `$02:9842-$02:9885` | 68 | Opcode | Move down | $05 |
| `$02:9886-$02:98C9` | 68 | Opcode | Move right | $06 |
| `$02:98CA-$02:990D` | 68 | Opcode | Move left | $07 |
| `$02:990E-$02:9960` | 83 | Opcode | Blit sprite | $0C |
| `$02:9961-$02:99BC` | 92 | Opcode | Wait | $09 |
| `$02:99BD-$02:99F0` | 52 | Opcode | Draw sprite | $0A |
| `$02:99F1-$02:9A6D` | 125 | Opcode | Queue animation | $0B |
| `$02:9A6E-$02:9AAC` | 63 | Opcode | Detach children | $0D |
| `$02:9AAD-$02:9B37` | 139 | Opcode | Link sprite | $0E |
| `$02:9B38-$02:9B85` | 78 | Opcode | Toggle class-2 flag | $83 |
| `$02:9B86-$02:9BB2` | 45 | Opcode | Class-2 call $C55B | $81 |
| `$02:9BB3-$02:9BDF` | 45 | Opcode | Class-2 call $C560 | $82 |
| `$02:9BE0-$02:9C3E` | 95 | Opcode | Timed toggle A=4 | $8F |
| `$02:9C3F-$02:9C66` | 40 | Opcode | Display data call | $80 |
| `$02:9C67-$02:9CCA` | 100 | Data | Embedded bytecode streams (4 streams) | - |
| `$02:9CCB-$02:9CEE` | 36 | Opcode | Call sub-script $9C7D | $50 |
| `$02:9CEF-$02:9D1C` | 46 | Opcode | Open sprite window | $90 |
| `$02:9D1D-$02:9D5A` | 62 | Opcode | Window layout params | $92 |
| `$02:9D5B-$02:9D80` | 38 | Opcode | Close sprite window | $91 |
| `$02:9D81-$02:9DA3` | 35 | Opcode | Call sub-script $9CB3 | $5F |
| `$02:9DA4-$02:9DD5` | 50 | Opcode | Actor draw | $2A |
| `$02:9DD6-$02:9E0E` | 57 | Opcode | Actor hide | $2B |
| `$02:9E0F-$02:9E4F` | 65 | Opcode | Actor palette A | $20 |
| `$02:9E50-$02:9E88` | 57 | Opcode | Actor palette clear | $23 |
| `$02:9E89-$02:9ECD` | 69 | Opcode | Actor anim C | $26 |
| `$02:9ECE-$02:9F4C` | 127 | Opcode | Actor palette loop | $27 |
| `$02:9F4D-$02:9FF8` | 172 | Opcode | Class-4 timed actor sequence | $E0 |
| `$02:9FF9-$02:A00F` | 23 | Opcode | Commit buffer | $E2 |
| `$02:A010-$02:A02C` | 29 | Opcode | Commit buffer + helper | $E3 |
| `$02:A02D-$02:A048` | 28 | Opcode | Buffer call E44E | $E4 |
| `$02:A049-$02:A064` | 28 | Opcode | Buffer call E4B1 | $E5 |
| `$02:A065-$02:A080` | 28 | Opcode | Buffer call E46F | $E6 |
| `$02:A081-$02:A09C` | 28 | Opcode | Buffer call E490 | $E7 |
| `$02:A09D-$02:A0B8` | 28 | Opcode | Buffer call E4D2 | $E8 |
| `$02:A0B9-$02:A0D4` | 28 | Opcode | Buffer call E506 | $E9 |
| `$02:A0D5-$02:A0F0` | 28 | Opcode | Buffer call E53A | $EA |
| `$02:A0F1-$02:A10C` | 28 | Opcode | Buffer call E56E | $EB |
| `$02:A10D-$02:A130` | 36 | Opcode | Finalize buffer | $EE |
| `$02:A131-$02:A17C` | 76 | Opcode | Timed +/-4 adjustment | $EF |
| `$02:A17D-$02:A1A6` | 42 | Opcode | Actor call D7AF | $B8 |
| `$02:A1A7-$02:A220` | 122 | Opcode | Timed actor call D832 | $B9 |
| `$02:A221-$02:A24A` | 42 | Opcode | Actor call D8F2 | $BA |
| `$02:A24B-$02:A2A5` | 91 | Opcode | Actor call DC04 | $BB |
| `$02:A2A6-$02:A2EA` | 69 | Opcode | Actor anim A | $24 |
| `$02:A2EB-$02:A32F` | 69 | Opcode | Actor anim B | $25 |
| `$02:A330-$02:A358` | 41 | Helper | Lazy counter init from data+1; return data+2 | - |
| `$02:A359-$02:A374` | 28 | Opcode | Bank-9 wrapper C85F | $C4 |
| `$02:A375-$02:A390` | 28 | Opcode | Bank-9 wrapper C8CE | $C5 |
| `$02:A391-$02:A3AC` | 28 | Opcode | Bank-9 wrapper C884 | $C6 |
| `$02:A3AD-$02:A3C8` | 28 | Opcode | Bank-9 wrapper C8A9 | $C7 |
| `$02:A3C9-$02:A3E4` | 28 | Opcode | Bank-9 wrapper C8F3 | $D4 |
| `$02:A3E5-$02:A400` | 28 | Opcode | Bank-9 wrapper C989 | $D5 |
| `$02:A401-$02:A41C` | 28 | Opcode | Bank-9 wrapper C925 | $D6 |
| `$02:A41D-$02:A438` | 28 | Opcode | Bank-9 wrapper C957 | $D7 |
| `$02:A439-$02:A475` | 61 | Opcode | Timed alternation AA63/AA68 | $DE |
| `$02:A476-$02:A4C1` | 76 | Opcode | Timed alternation AA4F/AA54 | $DF |
| `$02:A4C2-$02:A4E5` | 36 | Opcode | Bank-9 two-word call | $D8 |
| `$02:A4E6-$02:A52A` | 69 | Opcode | Fade out | $D9 |
| `$02:A52B-$02:A56C` | 66 | Opcode | Fade in | $DA |
| `$02:A56D-$02:A588` | 28 | Opcode | Bank-9 wrapper CAD6 | $DB |
| `$02:A589-$02:A5A4` | 28 | Opcode | Bank-9 wrapper CAF4 | $DC |
| `$02:A5A5-$02:A5C8` | 36 | Opcode | VRAM tilemap upload | $1F |
| `$02:A5C9-$02:A5E8` | 32 | Opcode | Descriptor hide | $1C |
| `$02:A5E9-$02:A61B` | 51 | Opcode | Descriptor release | $1D |
| `$02:A61C-$02:A641` | 38 | Opcode | Descriptor load B | $12 |
| `$02:A642-$02:A667` | 38 | Opcode | Descriptor load A | $11 |
| `$02:A668-$02:A690` | 41 | Opcode | Descriptor clear and load | $10 |
| `$02:A691-$02:A6BA` | 42 | Opcode | Descriptor copy | $13 |
| `$02:A6BB-$02:A6E2` | 40 | Opcode | Descriptor refresh | $1E |
| `$02:A6E3-$02:A707` | 37 | Opcode | Actor call F510 | $A0 |
| `$02:A708-$02:A74E` | 71 | Opcode | Blit A | $14 |
| `$02:A74F-$02:A795` | 71 | Opcode | Blit C | $16 |
| `$02:A796-$02:A7DC` | 71 | Opcode | Blit D | $17 |
| `$02:A7DD-$02:A823` | 71 | Opcode | Blit B | $15 |
| `$02:A824-$02:A872` | 79 | Opcode | Blit A centered | $18 |
| `$02:A873-$02:A8C1` | 79 | Opcode | Blit B centered | $19 |
| `$02:A8C2-$02:A913` | 82 | Opcode | Blit A mirrored | $1A |
| `$02:A914-$02:A965` | 82 | Opcode | Blit B mirrored | $1B |
| `$02:A966-$02:A9B0` | 75 | Opcode | Timed effect A=6 | $7A |
| `$02:A9B1-$02:A9FB` | 75 | Opcode | Timed effect A=7 | $7B |
| `$02:A9FC-$02:AA30` | 53 | Helper | Commit display shadows to $7F:8185/$7F:8187 and $21:00/$21:32 | - |

## Dispatch and opcode tables

### Dispatch table summary

| Item | Count | Notes |
| --- | ---: | --- |
| Table entries | 256 | `$02:821E-$02:841D`, one word per opcode `$00-$FF`. |
| Distinct targets | 128 | All 128 targets are inside `$895C-$AA30` and present in `gap02-bodies.json`. |
| Single-opcode handlers | 125 | One opcode each; see the opcode tables. |
| Nop 1 alias (`$8B94`) | 125 entries | Width 1; full alias list is split across the opcode rows. |
| Nop 2 alias (`$8BA9`) | 4 entries | Opcodes `$29`, `$2D`, `$2F`, `$79`; width 2. |
| Spawn child (`$8E15`) | 2 entries | Opcodes `$40` and `$FE`; width 3. |

The remaining 256 - 125 - 4 - 2 = 125 entries are the single-opcode handlers, so 125 single-opcode entries + 3 shared/grouped targets = 128 distinct targets and 256 table entries.

### Opcode table: `$00-$3F`

| Opcode(s) | Handler | Width | Name | Static behavior / calls |
| --- | --- | --- | --- | --- |
| `$00` | `$02:9584` | 2 | Palette A | Aux class 2 only. First pass: arg byte at data+1 -> `$C574` on `aux+$12`; sets `+$02=+$03=1` and repeats current pointer. Next pass: clears `+$02`, calls `$C54C` with `A=$10`, advances 2. |
| `$01` | `$02:9551` | 2 | Palette B | Aux class 2: `$C56F` on `aux+$12` with arg byte; advances 2. |
| `$02` | `$02:95DB` | 2 | Animation tick | Aux class 2: `$C5BA` with X=`aux+$12`, Y=`aux+$1A`, A=arg; if returned frame is below arg, calls `$8F01` and returns 0 (frees node); else advances 2. |
| `$03` | `$02:961E` | 2 | Multiply counter | Aux class 2: writes arg to `$4202`, stores `$4216` low to `+$03`; advances 2. |
| `$04` | `$02:97FE` | 2 | Move up | Aux class 2: `$C592`; aux class 7: `$C3D5`; arg byte; advances 2. |
| `$05` | `$02:9842` | 2 | Move down | Aux class 2: `$C5A1`; aux class 7: `$C3E4`; arg byte; advances 2. |
| `$06` | `$02:9886` | 2 | Move right | Aux class 2: `$C597`; aux class 7: `$C3DA`; arg byte; advances 2. |
| `$07` | `$02:98CA` | 2 | Move left | Aux class 2: `$C59C`; aux class 7: `$C3DF`; arg byte; advances 2. |
| `$08` | `$02:97CA` | 2 | Set frame | Aux class 2: `$C41B` with arg, then `$C54C`; advances 2. |
| `$09` | `$02:9961` | 2 | Wait | Aux class 2: `+$02=arg*2`; uses `$C51F` or `$C515` by bit 0; busy while counter is nonzero; advances 2 when zero. |
| `$0A` | `$02:99BD` | 2 | Draw sprite | Aux class 2: `$C53D` on `aux+$12` with arg; advances 2. |
| `$0B` | `$02:99F1` | 2 | Queue animation | Aux class 2: first pass `$C52E` on `aux+$12`, `+$02=arg*2`; then `$C524`/`$C515`; `$C4FC` at end; busy; advances 2. |
| `$0C` | `$02:990E` | 5 | Blit sprite | Aux class 2: `$C41B` with data[4]; packs data[1..3] and calls `$F53F`; aux class 4 ORs `#$11` into flags; advances 5. |
| `$0D` | `$02:9A6E` | 1 | Detach children | Aux class 2: `$8A22`, `$8A3E`, `$C54C` with A=`$0F`; advances 1. |
| `$0E` | `$02:9AAD` | 1 | Link sprite | Aux class 2: first pass `$FFBB`, stores `aux+$18`, `$C53D` with `aux+$15`, `$B133`, `$85E8`, `$8A3E`, sets `+$02=1`, calls `$C57E`; later pass clears `+$02`, calls `$C583`; advances 1. |
| `$0F` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$10` | `$02:A668` | 3 | Descriptor clear and load | `$F2E9`, then `$F1AE` from word at data+1; advances 3. |
| `$11` | `$02:A642` | 3 | Descriptor load A | `$F1AE` from word at data+1; advances 3. |
| `$12` | `$02:A61C` | 3 | Descriptor load B | `$F1E2` from word at data+1; advances 3. |
| `$13` | `$02:A691` | 3 | Descriptor copy | `$FD20` with X=`aux+$12`, from word at data+1; advances 3. |
| `$14` | `$02:A708` | 5 | Blit A | `$C41B` with data[4], packs data[1..3], calls `$F53F`; aux class 4 ORs `#$11`; advances 5. |
| `$15` | `$02:A7DD` | 5 | Blit B | Same wrapper as `$14`, calls `$F665`; advances 5. |
| `$16` | `$02:A74F` | 5 | Blit C | Same wrapper as `$14`, calls `$F5A7`; advances 5. |
| `$17` | `$02:A796` | 5 | Blit D | Same wrapper as `$14`, calls `$F60E`; advances 5. |
| `$18` | `$02:A824` | 5 | Blit A centered | Adds `+$09 / 2` to the first coordinate, then `$F53F`; advances 5. |
| `$19` | `$02:A873` | 5 | Blit B centered | Same centering, then `$F60E`; advances 5. |
| `$1A` | `$02:A8C2` | 5 | Blit A mirrored | Subtracts the centered coordinate and negates it, then `$F53F`; advances 5. |
| `$1B` | `$02:A914` | 5 | Blit B mirrored | Same mirroring, then `$F60E`; advances 5. |
| `$1C` | `$02:A5C9` | 1 | Descriptor hide | `$F48A` on `aux+$12`; advances 1. |
| `$1D` | `$02:A5E9` | 1 | Descriptor release | `$89F6`, `$8A71`, `$F4AF` with A=`$0E` on `aux+$12`; advances 1. |
| `$1E` | `$02:A6BB` | 2 | Descriptor refresh | `$C41B` with arg, then `$F4AF`; advances 2. |
| `$1F` | `$02:A5A5` | 3 | VRAM tilemap upload | `$F24B` with word at data+1; advances 3. |
| `$20` | `$02:9E0F` | 2 | Actor palette A | Aux class 4: `$E5DB` with arg; `$E271` with A=`$10` and X=`aux+$12`, Y=`aux+$14`; `$E28B`; advances 2. |
| `$21` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$22` | `$02:9425` | 2 | Bank-4 command | Writes `$7F:1701=arg`, `$1702=$0F`, `$1703=$2F` (`$6F` if aux class != 4), `$1700=1`, calls `$9412` (`$04:8004`); advances 2. |
| `$23` | `$02:9E50` | 1 | Actor palette clear | Aux class 4: `$E271` with A=0, X=`aux+$12`, Y=`aux+$14`; `$E28B`; advances 1. |
| `$24` | `$02:A2A6` (`Bank02_DisplayObject_ActorAnimA`) | 2 | Actor anim A | Timed `$AA81` (`Bank02_FarCall_CA1F`) -> `$09:CA1F` (`Bank09_Thunk_CA1F`) -> `$CA23` (`Bank09_TileRowSaveA`), `$AA7C` (`Bank02_FarCall_C9F8`) -> `$09:C9F8` (`Bank09_Thunk_C9F8`) -> `$C9FC` (`Bank09_TileRowShiftA`), and `$AA86` (`Bank02_FarCall_CA40`) -> `$09:CA40` (`Bank09_Thunk_CA40`) -> `$CA44` (`Bank09_TileRowRestoreA`) with `+$02=arg*2`; advances 2 when done. |
| `$25` | `$02:A2EB` (`Bank02_DisplayObject_ActorAnimB`) | 2 | Actor anim B | Timed `$AA90` (`Bank02_FarCall_CA8E`) -> `$09:CA8E` (`Bank09_Thunk_CA8E`) -> `$CA92` (`Bank09_TileRowSaveB`), `$AA8B` (`Bank02_FarCall_CA67`) -> `$09:CA67` (`Bank09_Thunk_CA67`) -> `$CA6B` (`Bank09_TileRowShiftB`), and `$AA95` (`Bank02_FarCall_CAAF`) -> `$09:CAAF` (`Bank09_Thunk_CAAF`) -> `$CAB3` (`Bank09_TileRowRestoreB`) with `+$02=arg*2`; advances 2 when done. |
| `$26` | `$02:9E89` | 2 | Actor anim C | Timed `$E67F`/`$E65C`/`$E69C` with `+$02=arg*2`; advances 2 when done. |
| `$27` | `$02:9ECE` | 1 | Actor palette loop | Aux class 4: six-step loop using `$E5DB`/`$E271`/`$E28B` and alternating `$E622`/`$E63F`; clears on exit; advances 1. |
| `$28` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$29` | `$02:8BA9` | 2 | Nop 2 | Advance data pointer by 2 (`X = data+2`). |
| `$2A` | `$02:9DA4` | 1 | Actor draw | Aux class 4: `$E7FA`, `$E28B`; advances 1. |
| `$2B` | `$02:9DD6` | 1 | Actor hide | Aux class 4: `$E271` with A=0, `$E28B`; advances 1. |
| `$2C` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$2D` | `$02:8BA9` | 2 | Nop 2 | Advance data pointer by 2 (`X = data+2`). |
| `$2E` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$2F` | `$02:8BA9` | 2 | Nop 2 | Advance data pointer by 2 (`X = data+2`). |
| `$30-$3A` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$3B` | `$02:91E1` | 5 | Spawn child | `$8552` with Y=word at data+1 and A=`node+$0C`; sets child `+$1A=data[3]`, `+$1B=data[4]`, calls `$8698`; advances 5. |
| `$3C` | `$02:8F4A` | 1 | Show all nodes | Clears `+$01` bit 3 on all 64 pool slots at `$7F:8180`; advances 1. |
| `$3D` | `$02:8FD4` | 2 | Scroll compare | `$FD75` with X=`aux+$12`, Y=`aux+$1A`, A=arg; if result < arg, calls `$8F01` and returns 0; else advances 2. |
| `$3E` | `$02:8F84` | 1 | Hide unless sole node | Counts nodes with type != 0 and hide bit 3 clear; sets own `+$01` bit 3 unless the count is 1; advances 1. |
| `$3F` | `$02:9219` | 3 | Flush spawn requests | Loops `$20` entries through `$FFB6`/`$FFC0`/`$FFB1`, spawns children with `$8552`/`$8698`; advances 3. |

### Opcode table: `$40-$FF`

| Opcode(s) | Handler | Width | Name | Static behavior / calls |
| --- | --- | --- | --- | --- |
| `$40, $FE` | `$02:8E15` | 3 | Spawn child (alias FE) | Calls `$8A22`, then `$8552` with Y=word at data+1 and A=`node+$0C`; calls `$8698`; advances 3. |
| `$41` | `$02:9298` | 3 | Spawn centered child | Pushes node position (`$8B35`), centers via `$CB90` and calls `$F6BB`; spawns child with `$8552`/`$8698`; restores position (`$8B64`, `$8A71`); advances 3. |
| `$42` | `$02:9307` | 3 | Spawn fixed-offset child | Uses `$F713` with fixed `$A0`/`$30` offset; same spawn and position restore sequence; advances 3. |
| `$43` | `$02:936D` | 7 | Spawn rectangle children | Builds rectangle args from data[3..6], calls `$F713`, spawns with `$8552`/`$8698`, restores node position; advances 7. |
| `$44` | `$02:8DB0` | 3 or jump | Class gate | Aux class 2: advances 3. Other classes: jumps to word at data+1. |
| `$45-$4F` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$50` | `$02:9CCB` | 1 | Call sub-script $9C7D | Stores continuation data+1 in `node+$0A`; calls `$8A8D` with A=2, Y=`$9C7D`; on return advances 1. |
| `$51-$5E` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$5F` | `$02:9D81` | 1 | Call sub-script $9CB3 | Stores continuation data+1 in `node+$0A`; calls `$8A8D` with A=2, Y=`$9CB3`; on return advances 1. |
| `$60-$6F` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$70` | `$02:8E52` | 2 | Scaled busy counter | Scales arg byte via `$CB90`; stores hardware multiply result (`$4202`/`$4216`) in `+$03`; advances 2. |
| `$71` | `$02:9661` | 1 | Class-2 call $C579 A=$11 | Aux class 2: `$C579` with A=`$11`; advances 1. |
| `$72` | `$02:968F` | 1 | Class-2 call $C579 A=$12 | Aux class 2: `$C579` with A=`$12`; advances 1. |
| `$73` | `$02:96BD` | 1 | Class-2 call $C579 A=$00 | Aux class 2: `$C579` with A=`$00`; advances 1. |
| `$74` | `$02:96EB` | 3 | Two-phase palette op | Aux class 2. First pass: `$C5BF` (data[2]), `$C574` (data[1]), sets `+$02=+$03=1`, repeats. Next pass: `$C53D` with `aux+$12`, `aux+$15`; clears `+$02`, calls `$C54C` with A=`$10`; advances 3. |
| `$75` | `$02:975D` | 2 | Two-phase palette op B | Aux class 2. First pass: `$C5C4`, `$C574` (arg), sets `+$02=+$03=1`, repeats. Next pass: `$C53D`, clears `+$02`, calls `$C54C` with A=`$10`; advances 2. |
| `$76` | `$02:946D` | 2 | Set fixed color | `$7F:8186 = arg`; advances 2. |
| `$77` | `$02:948D` | 2 | Adjust brightness | Adds signed arg to nibble of `$7F:8184` (bit 7 selects high nibble); clamps; advances 2. |
| `$78` | `$02:94D0` | 1 | Reset fixed color | `$7F:8186 = $E0`; advances 1. Verified against 18 real `$1E` opcode occurrences; all parse with width 1. |
| `$79` | `$02:8BA9` | 2 | Nop 2 | Advance data pointer by 2 (`X = data+2`). |
| `$7A` | `$02:A966` | 2 | Timed effect A=6 | First pass `$FF37` with A=6, `+$02=arg*2`; while counter nonzero calls `$FF0E` with A=6; at zero calls `$FF5B` with A=6; advances 2. |
| `$7B` | `$02:A9B1` | 2 | Timed effect A=7 | First pass `$FF37` with A=7, `+$02=arg*2`; while counter nonzero calls `$FF0E` with A=7; at zero calls `$FF5B` with A=7; advances 2. |
| `$7C` | `$02:9502` | 2 | Timed spawn loop | First pass `+$02=arg`, spawns child id 2 on script `$94F7` via `$8552`; busy while counter is nonzero; at zero frees children through `$84E2`; advances 2. |
| `$7D` | `$02:8EC3` | 1 | Busy 1 | Sets `+$03=1`; advances 1. |
| `$7E` | `$02:8E8C` | 2 | Busy arg | Sets `+$03` via hardware multiply from arg; advances 2. |
| `$7F` | `$02:8EE2` | 1 | Busy 2 | Sets `+$03=2`; advances 1. |
| `$80` | `$02:9C3F` | 1 | Display data call | Calls `$AF20`, packs `$7F:15FB` byte and `$7F:119D` byte, calls `$AF42`; advances 1. |
| `$81` | `$02:9B86` | 1 | Class-2 call $C55B | Aux class 2: `$C55B` with X=aux pointer; advances 1. |
| `$82` | `$02:9BB3` | 1 | Class-2 call $C560 | Aux class 2: `$C560` with X=aux pointer; advances 1. |
| `$83` | `$02:9B38` | 1 | Toggle class-2 flag | Aux class 2: toggles `+$02`; first pass calls `$C565`, second pass calls `$C583`; advances 1. `$84-$86` are Nop 1 aliases, not operands; the RUNBOOK 3-byte claim is a mis-parse of `$74`'s operand. |
| `$84-$8E` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$8F` | `$02:9BE0` | 1 | Timed toggle A=4 | Aux class 2: timed two-phase toggle `$C592`/`$C597` with A=`$04`, counter `+$02`; advances 1. |
| `$90` | `$02:9CEF` | 1 | Open sprite window | `$FFCA`, `$C3C1` stores X to `$7F:8182`, `$8650` with A=0, `$FFBB` with X=`$6000`; advances 1. |
| `$91` | `$02:9D5B` | 1 | Close sprite window | `$C3C6` with X=`$7F:8182`, `$FFBB` with X=`$6000`, clears `$7F:8182`; advances 1. |
| `$92` | `$02:9D1D` | 3 | Window layout params | Uses `$7F:8182`; `$C3D0`, then `$C3CB` with A=`$0F` and args data[1..2] plus computed coordinates; advances 3. |
| `$93-$9F` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$A0` | `$02:A6E3` | 2 | Actor call F510 | `$F510` with X=`aux+$12`, A=arg; advances 2. |
| `$A1-$B7` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$B8` | `$02:A17D` | 1 | Actor call D7AF | Aux class 4: `$D7AF` with X=`aux+$12`; advances 1. |
| `$B9` | `$02:A1A7` | 2 | Timed actor call D832 | Aux class 4: maintains a stack frame and calls `$D832`; if nonzero, sets busy from arg multiply; advances 2 when zero. |
| `$BA` | `$02:A221` | 1 | Actor call D8F2 | Aux class 4: `$D8F2` with X=`aux+$12`; advances 1. |
| `$BB` | `$02:A24B` | 2 | Actor call DC04 | Aux class 4: `$DC04` with state `+$02` and `aux+$12`; if nonzero, sets busy from arg multiply; advances 2. |
| `$BC-$C3` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$C4` | `$02:A359` (`Bank02_DisplayObject_BG1ScrollYAdd`) | 2 | Bank-9 Y scroll +arg | Calls `$AA4F` (`Bank02_FarCall_C85F`) -> `$09:C85F` (`Bank09_Thunk_C85F`) -> `$C863` (`Bank09_BG1ScrollYAdd`): adds arg to BG1 Y shadow `$7F:818E`, then copies shadows to staging via `$C846`; advances 2. |
| `$C5` | `$02:A375` (`Bank02_DisplayObject_BG1ScrollXSub`) | 2 | Bank-9 X scroll -arg | Calls `$AA5E` (`Bank02_FarCall_C8CE`) -> `$09:C8CE` (`Bank09_Thunk_C8CE`) -> `$C8D2` (`Bank09_BG1ScrollXSub`): subtracts arg from BG1 X shadow `$7F:818C`, then stages via `$C846`; advances 2. |
| `$C6` | `$02:A391` (`Bank02_DisplayObject_BG1ScrollYSub`) | 2 | Bank-9 Y scroll -arg | Calls `$AA54` (`Bank02_FarCall_C884`) -> `$09:C884` (`Bank09_Thunk_C884`) -> `$C888` (`Bank09_BG1ScrollYSub`): subtracts arg from BG1 Y shadow `$7F:818E`, then stages via `$C846`; advances 2. |
| `$C7` | `$02:A3AD` (`Bank02_DisplayObject_BG1ScrollXAdd`) | 2 | Bank-9 X scroll +arg | Calls `$AA59` (`Bank02_FarCall_C8A9`) -> `$09:C8A9` (`Bank09_Thunk_C8A9`) -> `$C8AD` (`Bank09_BG1ScrollXAdd`): adds arg to BG1 X shadow `$7F:818C`, then stages via `$C846`; advances 2. |
| `$C8-$CF` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$D0` | `$02:9008` | 3 | Spawn 6 children | Loops six times through `$C56A`/`$FFB6`; each child uses pointer word at data+1 via `$8552`; uses `$8650`/`$84E2`/`$8698`; advances 3. |
| `$D1` | `$02:9110` | 3 | Spawn 32 children | Loops `$20` times through `$FFB6`/`$FFC0`; each child uses pointer word at data+1; advances 3. |
| `$D2` | `$02:906F` | 3 | Spawn 6 or 1 child | If `$7F:8182` is zero, six-child `$C56A` loop; otherwise one child; pointer word at data+1; advances 3. |
| `$D3` | `$02:9173` | 3 | Spawn 16 children | Loops `$10` times with `$FFA2` filter; children use pointer word at data+1; advances 3. |
| `$D4` | `$02:A3C9` (`Bank02_DisplayObject_BG1ScrollYAddGated`) | 2 | Gated Y scroll +arg | Calls `$AA63` (`Bank02_FarCall_C8F3`) -> `$09:C8F3` (`Bank09_Thunk_C8F3`) -> `$C8F7` (`Bank09_BG1ScrollYAddGated`): if `$7F:81A2` is nonzero, adds arg to BG1 Y shadow `$7F:818E` and stages via `$C846`; advances 2. |
| `$D5` | `$02:A3E5` (`Bank02_DisplayObject_BG1ScrollXSubGated`) | 2 | Gated X scroll -arg | Calls `$AA72` (`Bank02_FarCall_C989`) -> `$09:C989` (`Bank09_Thunk_C989`) -> `$C98D` (`Bank09_BG1ScrollXSubGated`): if `$7F:81A2` is nonzero, subtracts arg from BG1 X shadow `$7F:818C` and stages via `$C846`; advances 2. |
| `$D6` | `$02:A401` (`Bank02_DisplayObject_BG1ScrollYSubGated`) | 2 | Gated Y scroll -arg | Calls `$AA68` (`Bank02_FarCall_C925`) -> `$09:C925` (`Bank09_Thunk_C925`) -> `$C929` (`Bank09_BG1ScrollYSubGated`): if `$7F:81A2` is nonzero, subtracts arg from BG1 Y shadow `$7F:818E` and stages via `$C846`; advances 2. |
| `$D7` | `$02:A41D` (`Bank02_DisplayObject_BG1ScrollXAddGated`) | 2 | Gated X scroll +arg | Calls `$AA6D` (`Bank02_FarCall_C957`) -> `$09:C957` (`Bank09_Thunk_C957`) -> `$C95B` (`Bank09_BG1ScrollXAddGated`): if `$7F:81A2` is nonzero, adds arg to BG1 X shadow `$7F:818C` and stages via `$C846`; advances 2. |
| `$D8` | `$02:A4C2` | 4 | Tile-record dispatch + upload | Word at data+1 goes to X, word at data+3 goes to A; calls `$AA36` -> `$09:C6C6` -> `$C6CA` (indexes the 4-byte `$1E:BDE8` record table, calls `$C037`, sets `$7F:81A2`) then `$AA3B` -> `$09:C736` -> `$C73A` (queues `$800` bytes from `$7F:8198` to VRAM `$4000`); advances 4. |
| `$D9` | `$02:A4E6` | 1 | Fade out | Starts `$2131=$81`; increments `+$02`; writes `A OR $E0` to `$7F:8186`; busy 2; at `$1F` resets counter and advances 1. |
| `$DA` | `$02:A52B` | 1 | Fade in | Starts `+$02=$1F`; decrements; writes `A OR $E0` to `$7F:8186`; busy 2; at 0 writes `$2131=$43` and advances 1. |
| `$DB` | `$02:A56D` (`Bank02_DisplayObject_TileRowUpload_819A`) | 2 | Tile-row upload on $819A | Calls `$AA9A` (`Bank02_FarCall_CAD6`) -> `$09:CAD6` (`Bank09_Thunk_CAD6`) -> `$CADA` (`Bank09_TileRowQueue819A`) -> `$C086` (`Bank09_TileRowUpload_819A`); advances 2. |
| `$DC` | `$02:A589` (`Bank02_DisplayObject_TileRowUpload_819C`) | 2 | Tile-row upload on $819C | Calls `$AA9F` (`Bank02_FarCall_CAF4`) -> `$09:CAF4` (`Bank09_Thunk_CAF4`) -> `$CAF8` (`Bank09_TileRowQueue819C`) -> `$C037` (`Bank09_TileRowUpload_819C`); advances 2. |
| `$DD` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$DE` | `$02:A439` (`Bank02_DisplayObject_TimedAlternateGatedYScroll`) | 1 | Timed alternation AA63/AA68 | Alternates `$AA63` (`Bank02_FarCall_C8F3`) -> `$09:C8F3` (`Bank09_Thunk_C8F3`) -> `$C8F7` (`Bank09_BG1ScrollYAddGated`) and `$AA68` (`Bank02_FarCall_C925`) -> `$09:C925` (`Bank09_Thunk_C925`) -> `$C929` (`Bank09_BG1ScrollYSubGated`) by counter `+$02`; advances 1 when zero. The handler does not initialize `+$02`; first entry at zero wraps to `$FF`. |
| `$DF` | `$02:A476` (`Bank02_DisplayObject_TimedAlternateYScroll`) | 1 | Timed alternation AA4F/AA54 | Initializes `+$02=2`; alternates `$AA4F` (`Bank02_FarCall_C85F`) -> `$09:C85F` (`Bank09_Thunk_C85F`) -> `$C863` (`Bank09_BG1ScrollYAdd`) and `$AA54` (`Bank02_FarCall_C884`) -> `$09:C884` (`Bank09_Thunk_C884`) -> `$C888` (`Bank09_BG1ScrollYSub`) with A=4; busy; advances 1 when zero. |
| `$E0` | `$02:9F4D` | 2 | Class-4 timed actor sequence | Aux class 4 actor sequence using `$E3FA`, `$BBB2`, `$BBF6`; `+$03` busy comes from hardware multiply of arg; advances 2 when counter is zero. |
| `$E1` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$E2` | `$02:9FF9` | 1 | Commit buffer | `$E28B`; advances 1. |
| `$E3` | `$02:A010` | 1 | Commit buffer + helper | `$E28B`, `$E435` inside SEI; advances 1. |
| `$E4` | `$02:A02D` | 2 | Buffer call E44E | `$E44E` with arg byte; advances 2. |
| `$E5` | `$02:A049` | 2 | Buffer call E4B1 | `$E4B1` with arg byte; advances 2. |
| `$E6` | `$02:A065` | 2 | Buffer call E46F | `$E46F` with arg byte; advances 2. |
| `$E7` | `$02:A081` | 2 | Buffer call E490 | `$E490` with arg byte; advances 2. |
| `$E8` | `$02:A09D` | 2 | Buffer call E4D2 | `$E4D2` with arg byte; advances 2. |
| `$E9` | `$02:A0B9` | 2 | Buffer call E506 | `$E506` with arg byte; advances 2. |
| `$EA` | `$02:A0D5` | 2 | Buffer call E53A | `$E53A` with arg byte; advances 2. |
| `$EB` | `$02:A0F1` | 2 | Buffer call E56E | `$E56E` with arg byte; advances 2. |
| `$EC-$ED` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$EE` | `$02:A10D` | 1 | Finalize buffer | `$E85E`, `$E28B`, clears `$212D`; advances 1. |
| `$EF` | `$02:A131` | 1 | Timed +/-4 adjustment | Timed two-frame `$E44E`/`$E46F` with A=`$04`; busy counter `+$02`; advances 1. |
| `$F0` | `$02:8C07` | 3 (call) | Call selector | Adds 3 to data pointer, pushes return address on node stack (`+$1D` offset), returns word at data+1 as next X. |
| `$F1` | `$02:8C39` | flow | Return from selector | Pops saved return address from node stack into X. |
| `$F2` | `$02:8C63` | 1 | Push node position | `$8B35` pushes 4-byte position record; advances 1. |
| `$F3` | `$02:8C7C` | 1 | Pop node position | `$8B64` restores position; advances 1. |
| `$F4` | `$02:8C95` | 3 (loop) | Repeat start | Pushes count word at data+1 at frame `+$1C` and body pointer data+3 at `+$1A`; continues at data+3. |
| `$F5` | `$02:8CCA` | 1 (on exit) | Repeat end | Decrements count; if nonzero jumps to saved body (`+$1A`), else pops frame and advances 1. |
| `$F6` | `$02:8D02` | 1 | Push return and continue | Pushes return data+1 at node stack `+$1C`; continues at data+1. |
| `$F7` | `$02:8D2F` | flow | Loop to frame +$1C | Returns word at frame `+$1C` as next X without popping. Pairs with `$F6`; used as a loop tail. |
| `$F8` | `$02:8D4C` | 1 (on clear) | Wait for children | Repeats current pointer while `node+$14` (first child) is nonzero; advances 1 when zero. |
| `$F9` | `$02:8D9D` | 3 (jump) | Tail jump | Returns word at data+1 as next X without pushing a return address. |
| `$FA` | `$02:8DDC` | 4 (call) | Call sub-script | Loads Y=word data+1 and A=byte data+3, calls `$8A8D`; enters a sub-script frame. |
| `$FB` | `$02:8DFC` | 2 (return) | Pop call frame | Loads A=byte data+1, calls `$8ACC`; returns old data pointer. |
| `$FC` | `$02:8D70` | 1 (on zero) | Wait on AB02 | Calls `$AB02`; repeats current pointer while result is nonzero; advances 1 when zero. |
| `$FD` | `$02:8B94` | 1 | Nop 1 | Advance data pointer by 1 (`X = data+1`). |
| `$FF` | `$02:8E40` | flow | End/free node | Returns X=0 so dispatcher frees the node. |

## Embedded data islands

### `$02:94ED-$02:9501` (21 bytes)

Three streams used by the `$7C` child controller. The stream bytes are decoded with the widths in the opcode table; `F6` pushes its continuation and continues, and `F7` jumps to the pushed frame word without popping, so the `F6 ... F7` pairs are continuous loops and the trailing `FF` bytes are unreachable while the frame remains.

| Stream | Range | Bytes | Called by | Bytes (hex) / decoded behavior |
| --- | --- | ---: | --- | --- |
| `$94ED` | `$02:94ED-$02:94F1` | 5 | `$D0 ED 94` (six children) | `F6 8F 7D F7 FF`: `$F6` pushes `$94EE`; loop `$8F` (timed toggle A=4), `$7D` (busy 1), `$F7` (jump to `$94EE`); `$FF` unreachable. |
| `$94F2` | `$02:94F2-$02:94F6` | 5 | `$40 F2 94` (one child) | `F6 DF 7D F7 FF`: `$F6` pushes `$94F3`; loop `$DF` (timed alternation `$C85F`/`$C884`), `$7D`, `$F7`; `$FF` unreachable. |
| `$94F7` | `$02:94F7-$02:9501` | 11 | `$7C` (`$9502`) spawns child id 2 | `D0 ED 94 40 F2 94 F6 EF 7D F7 FF`: spawns six `$94ED` children (`$D0`), one `$94F2` child (`$40`), then loops `$EF` (timed +/-4 adjustment), `$7D`, `$F7`; `$FF` unreachable. |

### `$02:9C67-$02:9CCA` (100 bytes)

Four streams called from `$50`, `$5F`, and the `$D0` children. The two callable sub-scripts end in `FB 00 FF`: `$FB` pops the call frame and returns to the continuation saved by `$50`/`$5F`, and the trailing `$FF` is a terminator guard if control ever falls through.

| Stream | Range | Bytes | Called by | Bytes (hex) / decoded behavior |
| --- | --- | ---: | --- | --- |
| `$9C67` | `$02:9C67-$02:9C7C` | 22 | `$D0 67 9C` at `$9C7D` (six children) | `05 02 7D 05 04 7D 05 06 7D F4 0F 00 05 08 7D F5 75 00 08 35 82 FF`: moves down 2/4/6 with busy 1; repeat 15 times (`05 08`, `7D`); then `75 00`, `08 35`, `82`, `FF`. |
| `$9C7D` | `$02:9C7D-$02:9C9F` | 35 | `$50` at `$9CCB` | `D0 67 9C F8 90 92 10 00 05 04 22 B1 7D F4 0F 00 07 08 7D F5 07 06 7D 07 04 7D 07 02 7D 92 00 00 FB 00 FF`: spawn six `$9C67` children, `$F8` wait, `$90`, `$92 10 00`, `$05 04`, `$22 B1`, `$7D`, repeat 15 times `$07 08; $7D`, then `$07 06`, `$07 04`, `$07 02` steps, `$92 00 00`, `$FB 00`, `$FF`. |
| `$9CA0` | `$02:9CA0-$02:9CB2` | 19 | `$D0 A0 9C` at `$9CB3` (six children) | `83 7D F4 0F 00 07 08 7D F5 07 06 7D 07 04 7D 07 02 7D FF`: `$83`, `$7D`, repeat 15 times `$07 08; $7D`, then `$07 06`, `$07 04`, `$07 02`, `$7D`, `$FF`. |
| `$9CB3` | `$02:9CB3-$02:9CCA` | 24 | `$5F` at `$9D81` | `05 02 7D 05 04 7D 05 06 7D F4 0F 00 05 08 7D F5 91 D0 A0 9C F8 FB 00 FF`: moves down 2/4/6 with busy 1, repeat 15 times `$05 08; $7D`, `$91`, spawn six `$9CA0` children, `$F8`, `$FB 00`, `$FF`. |

## Far-call stubs `$02:AA31-$02:AA9F`

Every entry is `JSL target; RTS` at 5 bytes per stub. The first five stubs `$AA31-$AA45` and the 18 hidden stubs `$AA4A-$AA9F` are all in the bank-2 code index; the 18 were declared as `Bank02_FarCall_<target>` entries and are used by the upper-half wrappers and timed actors. Endpoint names below come from the statically traced bank-9 bodies; the full range map is in `rs1-bank09-scroll-tilemap-api.md`.

| Stub | JSL target | In-gap callers | Notes |
| --- | --- | --- | --- |
| `$02:AA31` | `$09:C000` | - | Indexed stub. |
| `$02:AA36` | `$09:C6C6` | `$D8` (`$A4C2`) | Indexed stub; tile-record dispatcher (`$C6CA`). |
| `$02:AA3B` | `$09:C736` | `$D8` (`$A4C2`) | Indexed stub; queues `$800` bytes from `$7F:8198` to VRAM `$4000` (`$C73A`). |
| `$02:AA40` | `$09:C77D` | - | Indexed stub; endpoint not named here. |
| `$02:AA45` | `$09:C7C4` | - | Indexed stub; endpoint `$C7C8` ends at `$C7E2`, the start of the gap map. |
| `$02:AA4A` | `$09:C7E2` | - | Hidden stub; no in-gap callers. `$C7E6` applies packed signed BG1 X/Y deltas to shadows and PPU registers. |
| `$02:AA4F` | `$09:C85F` | `$C4` (`$A359`), `$DF` (`$A476`) | Hidden stub; BG1 Y scroll +arg, ungated. |
| `$02:AA54` | `$09:C884` | `$C6` (`$A391`), `$DF` (`$A476`) | Hidden stub; BG1 Y scroll -arg, ungated. |
| `$02:AA59` | `$09:C8A9` | `$C7` (`$A3AD`) | Hidden stub; BG1 X scroll +arg, ungated. |
| `$02:AA5E` | `$09:C8CE` | `$C5` (`$A375`) | Hidden stub; BG1 X scroll -arg, ungated. |
| `$02:AA63` | `$09:C8F3` | `$D4` (`$A3C9`), `$DE` (`$A439`) | Hidden stub; gated BG1 Y scroll +arg. |
| `$02:AA68` | `$09:C925` | `$D6` (`$A401`), `$DE` (`$A439`) | Hidden stub; gated BG1 Y scroll -arg. |
| `$02:AA6D` | `$09:C957` | `$D7` (`$A41D`) | Hidden stub; gated BG1 X scroll +arg. |
| `$02:AA72` | `$09:C989` | `$D5` (`$A3E5`) | Hidden stub; gated BG1 X scroll -arg. |
| `$02:AA77` | `$09:C9BB` | - | Hidden stub; no in-gap callers. `$C9BF` flushes staged scroll to PPU `$210D/$210E`. |
| `$02:AA7C` | `$09:C9F8` | `$24` (`$A2A6`) | Hidden stub; slot A (`$7F:819A`) shift-left/requeue. |
| `$02:AA81` | `$09:CA1F` | `$24` (`$A2A6`) | Hidden stub; slot A save 32 bytes to handle+`$200`. |
| `$02:AA86` | `$09:CA40` | `$24` (`$A2A6`) | Hidden stub; slot A restore/requeue. |
| `$02:AA8B` | `$09:CA67` | `$25` (`$A2EB`) | Hidden stub; slot B (`$7F:819C`) shift-left/requeue. |
| `$02:AA90` | `$09:CA8E` | `$25` (`$A2EB`) | Hidden stub; slot B save 32 bytes to handle+`$200`. |
| `$02:AA95` | `$09:CAAF` | `$25` (`$A2EB`) | Hidden stub; slot B restore/requeue. |
| `$02:AA9A` | `$09:CAD6` | `$DB` (`$A56D`) | Hidden stub; tile-row upload on channel `$819A` via `$C086`. |
| `$02:AA9F` | `$09:CAF4` | `$DC` (`$A589`) | Hidden stub; tile-row upload on channel `$819C` via `$C037`. |

Direct wrapper opcodes pass one byte argument and advance 2: `$C4-$C7`, `$D4-$D7`, `$DB`, `$DC`. Timed actor opcodes also reach stubs: `$24` uses `$AA81`/`$AA7C`/`$AA86`, `$25` uses `$AA90`/`$AA8B`/`$AA95`, `$DE` uses `$AA63`/`$AA68`, and `$DF` uses `$AA4F`/`$AA54`.

## Static discrepancies and resolved checks

- **`$02` width resolved.** Parsed all 256 `$1E:D0F8` entry roots plus 20 selector bodies and followed spawn, `$F0`, `$F9`, and `$44` targets (471 stream roots). `$02` has zero occurrences as an opcode in those streams, so the RUNBOOK 5.22.2 1-byte claim has no `$1E` stream-fit evidence. Handler `$02:95DB` returns `X = data+2` on the class-2 success path (`$9608-$960B`: `LDX <$08>; INX; INX`), so width 2 is retained.
- **`$78` width resolved.** 18 real opcode occurrences in the 471-root graph all resolve with width 1. Example: id 70 (`$D9CA`) decodes as `$78` reset-color followed by `$40` child spawns at `$D9D6` and `$D9DC`; forcing width 2 re-groups those bytes and changes 15 root parses (5 end differently). Width 1 is confirmed.
- **`$83-$86` width resolved.** There are zero `$83-$86` opcode occurrences in the graph. IDs 26-29 end with bytes `74 07 83|84|85|86 08 04 FF`; handler `$02:96EB` for `$74` reads data[1] and data[2] and returns data+3, so the `$83-$86` byte is `$74`'s second argument, followed by `$08 04` (Set frame) and `$FF`. The dispatch table also maps `$83` to `$9B38` and `$84-$86` to Nop 1 (`$8B94`), all width 1. The RUNBOOK 5.22.2 3-byte claim is a mis-parse of that tail.
- **`$F7` behavior resolved.** One real occurrence appears at `$FEDE` (reached from id 253/$FD via `$FE9E -> $FEBF/$FED4 -> $FEDE`). It decodes as `$FEEC F6` (push `$FEED`), `$FEED F4 03 00` (repeat 3 at `$FEF0`), `$FEF0 05 03`, `$FEF2 7D`, `$FEF3 F5`, `$FEF4 08 02`, `$FEF6 F7`. `$F7` reads the stack-top word (`$FEED`, the `$F6` return address) without popping, making an outer loop; it is not a repeat-count read between `$F4` and `$F5`. Handler `$02:8D2F` confirms the stack-top return, and RUNBOOK 5.22.3 should be corrected for this opcode.
- **Upper-half labels are static.** `$A0`, `$B9`, `$BB`, `$80`, `$90-$92`, `$E0`, the `$E2-$EB` tilemap-buffer wrappers, and bank-9 endpoint names are behavioral labels from static call targets and bodies; they are not semantic game names and have not been live-verified, except the two bank-9 thunks `$09:C85F` (Y scroll add) and `$09:CA1F` (tile-row slot A save) covered by the 2026-12-18 smoke test in `rs1-bank09-scroll-tilemap-api.md`.
- **Unsettled helpers.** `$81FC-$821D` is described only by its direct sequence (`$81B2` on `$7F:8180`, then clear); `$A330` and `$A9FC` have no in-gap `JSR` references and their callers outside the gap are not traced here. `$8B09`, `$8BBF`, `$8BD6`, `$8BEE` likewise have no in-gap direct callers.
- **Bank-9 endpoints named.** `$09:C6C6`/`$09:C736` and the hidden endpoints `$09:C85F-$09:CAF4` are mapped in `rs1-bank09-scroll-tilemap-api.md`; the bank-2 wrapper and timed-stub names now reflect their shadow/PPU and tile-row behavior. The two hidden stubs without in-gap callers (`$AA4A`, `$AA77`) have endpoints `$C7E6` and `$C9BF` recorded there. The 32 additional far-call stubs outside `$AA4A-$AA9F` that are reached from this handler set resolve to 32 bank-9 thunks, 32 bodies and 9 nested helpers mapped in `rs1-bank09-display-object-farcalls.md`.

## Sources

- `rs1-baserom/roms/romancing-saga-jp.sfc` - JP ROM; bank 2 bytes and dispatch table.
- `rs1-baserom/work/artifacts/ghidra/jp-bank02.bin` - bank-2 raw image (`$8000-$FFFF`).
- `rs1-baserom/work/artifacts/ghidra/gap02-bodies.json` - 149 decoded routines including `$81FC`, the 148 in-gap routines, and both data islands.
- `rs1-baserom/work/artifacts/ghidra/obj-handlers.json` - 128 distinct dispatch targets.
- `rs1-baserom/work/artifacts/ghidra/gap02-ef.json` - helper bodies `$E435-$E56E` for the `$E2-$EB` wrappers.
- `rs1-baserom/RUNBOOK.md` - 5.22, 5.22.1, 5.22.2, 5.22.3 display-object pool, names, selectors, and width notes.
- `rs1-baserom/data/jp/code/index.json` - indexed bank-2 routines and far-call stubs.
- `rs1-baserom/data/references/rs1-bank09-scroll-tilemap-api.md` - bank-9 endpoint range map and caller-opcode table for the hidden stubs.
- `rs1-baserom/data/references/rs1-bank09-display-object-farcalls.md` - bank-9 range and call-path map for the 32 newly resolved far-call endings.
- `rs1-baserom/work/artifacts/ghidra/bank9-hidden-trace.json` - four-mode traces for 18 bank-9 endpoint bodies.
- `rs1-baserom/work/artifacts/ghidra/bank9-helpers-trace.json` - four-mode traces for helper `$C846` and tile-row helpers `$DFB9`/`$E020`/`$E04A`.

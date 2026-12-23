# RS1 Bank 09 Scroll and Tile-Row API Map (JP)

Static table map of the banking API gap in bank `$09` of the JP SNES ROM (`Romancing Sa-Ga`). The map covers `$09:C7E2-$09:CB13` (818 bytes), the 18 bank-2 far-call stubs at `$02:AA4A-$02:AA9F` that name its exported thunks, and the adjacent indexed endpoints called by the `$D8` two-word opcode and the tile-row upload wrappers.

## Scope and status

- ROM: `roms/romancing-saga-jp.sfc`, 1,048,576 bytes, unheadered LoROM.
- Bank/file mapping: CPU `$09:8000-$09:FFFF` maps to file offset `0x48000 + (address - 0x8000)`. All addresses below are CPU bank-9 addresses unless written `$02:xxxx` or `$1E:xxxx`.
- Evidence: static disassembly from `work/artifacts/ghidra/bank9-hidden-trace.json` (18 endpoint bodies, four modes each), `work/artifacts/ghidra/bank9-helpers-trace.json` (helper `$C846` plus `$DFB9`, `$E020`, `$E04A`), raw JP bytes, and the indexed context bodies in `work/artifacts/ghidra/jp-bank09-listing.txt`.
- Confidence: all 18 endpoint bodies decode cleanly at MF=0 XF=0 and all four-mode traces agree on the body extent. `$C9BF` is the only body that requires XF=0; XF=1 reads a `BRK` after 20 instructions and stops at `$C9DA`.
- Coverage boundary: this map tiles `$C7E2-$CB13` exactly. `$C9BB` and `$C7E2` have no in-gap callers; their endpoint behavior is static-only. The tile-row helpers `$DFB9` (`Bank09_TileRowShiftBuffer`), `$E020` (`Bank09_TileRowSaveBackup`), and `$E04A` (`Bank09_TileRowRestoreBackup`) are declared entries; `$DEAF` (`Bank09_QueueSlotUpload`), `$C037` (`Bank09_TileRowUpload_819C`), and `$C086` (`Bank09_TileRowUpload_819A`) are indexed as named routines. Live smoke test on 2026-12-18: calling `$09:C85F` with A=5 increased `$7F:818E` from `$1234` to `$1239` and staged `$7F:819E=$ABCD`/`$7F:81A0=$1239`; calling `$09:CA1F` with `$7F:819A=$D000` copied 32 bytes from `$7F:D000` to `$7F:D200`. See Verification notes.
- Companion map: the 32 bank-2 far-call endpoints outside `$C7E2-$CB13`, their 32 thunks, 32 bodies and 9 nested helpers are mapped in `data/references/rs1-bank09-display-object-farcalls.md`.

## Bank context range map

| Range | Bytes | Kind | Label | Notes |
| --- | ---: | --- | --- | --- |
| `$09:8000-$09:BFFF` | 16,384 | Unindexed | Bank-9 lower half | No indexed entries; outside this map and not claimed by it. |
| `$09:C037-$09:C0D4` | 158 | Routines | Indexed tile-row upload twins | `$C037` (`Bank09_TileRowUpload_819C`) and `$C086` (`Bank09_TileRowUpload_819A`); called from `$CAF8` and `$CADA`. |
| `$09:C6C6-$09:C735` | 112 | Routines | Indexed record dispatcher | Thunk `$C6C6` and body `$C6CA` (`Bank09_RecordDispatch`), called from bank-2 `$D8` through `$AA36`; indexes 4-byte records at `$1E:BDE8`. |
| `$09:C736-$09:C77C` | 71 | Routines | Indexed VRAM upload queue | Thunk `$C736` and body `$C73A` (`Bank09_QueueVramUpload_4000`), called from bank-2 `$D8` through `$AA3B`; queues `$800` bytes from `$7F:8198` to VRAM `$4000`. |
| `$09:C77D-$09:C7E1` | 101 | Routines | Preceding API block | Indexed thunk/body pairs `$C77D`/`$C781` (`Bank09_QueueVramUpload_4400`) and `$C7C4`/`$C7C8` (`Bank09_GetTileRowFlag`); `$C7C8` ends at `$C7E2`. |
| `$09:C7E2-$09:CB13` | 818 | Routines + padding | Scroll and tile-row API gap (this map) | 18 thunks, 18 endpoint bodies, helper `$C846`, and 2 zero padding bytes; detailed map below. |
| `$09:CB14-$09:CB4D` | 58 | Routines | Next indexed block | Thunk `$CB14` and body `$CB18` (`Bank09_InitTilemapBuffer`); outside this map. |

## Detailed range map: `$09:C7E2-$09:CB13`

The rows below tile `$C7E2-$CB13` with no unclassified bytes. `Thunk` rows are 4-byte exports (`JSR body; RTL`). `Body` rows are endpoint bodies entered by their preceding thunk. `Caller(s)` names bank-2 display opcodes and, where applicable, the hidden stub that starts the path.

| Range | Bytes | Kind | Symbol / role | Caller(s) |
| --- | ---: | --- | --- | --- |
| `$09:C7E2-$09:C7E5` | 4 | Thunk | Thunk `$C7E2` -> `$C7E6` | Hidden stub `$02:AA4A`; no in-gap caller. |
| `$09:C7E6-$09:C845` | 96 | Body | Signed packed BG1 scroll delta, direct PPU | `$02:AA4A` only; no in-gap caller. |
| `$09:C846-$09:C85E` | 25 | Helper | Copy BG1 scroll shadows to staging | `JSR` from `$C863`/`$C888`/`$C8AD`/`$C8D2` and the four gated bodies. |
| `$09:C85F-$09:C862` | 4 | Thunk | Thunk `$C85F` -> `$C863` | `$02:AA4F` (`$C4`, `$DF`). |
| `$09:C863-$09:C883` | 33 | Body | BG1 Y scroll +arg, ungated | `$C4`, `$DF`. |
| `$09:C884-$09:C887` | 4 | Thunk | Thunk `$C884` -> `$C888` | `$02:AA54` (`$C6`, `$DF`). |
| `$09:C888-$09:C8A8` | 33 | Body | BG1 Y scroll -arg, ungated | `$C6`, `$DF`. |
| `$09:C8A9-$09:C8AC` | 4 | Thunk | Thunk `$C8A9` -> `$C8AD` | `$02:AA59` (`$C7`). |
| `$09:C8AD-$09:C8CD` | 33 | Body | BG1 X scroll +arg, ungated | `$C7`. |
| `$09:C8CE-$09:C8D1` | 4 | Thunk | Thunk `$C8CE` -> `$C8D2` | `$02:AA5E` (`$C5`). |
| `$09:C8D2-$09:C8F2` | 33 | Body | BG1 X scroll -arg, ungated | `$C5`. |
| `$09:C8F3-$09:C8F6` | 4 | Thunk | Thunk `$C8F3` -> `$C8F7` | `$02:AA63` (`$D4`, `$DE`). |
| `$09:C8F7-$09:C924` | 46 | Body | Gated BG1 Y scroll +arg | `$D4`, `$DE`. |
| `$09:C925-$09:C928` | 4 | Thunk | Thunk `$C925` -> `$C929` | `$02:AA68` (`$D6`, `$DE`). |
| `$09:C929-$09:C956` | 46 | Body | Gated BG1 Y scroll -arg | `$D6`, `$DE`. |
| `$09:C957-$09:C95A` | 4 | Thunk | Thunk `$C957` -> `$C95B` | `$02:AA6D` (`$D7`). |
| `$09:C95B-$09:C988` | 46 | Body | Gated BG1 X scroll +arg | `$D7`. |
| `$09:C989-$09:C98C` | 4 | Thunk | Thunk `$C989` -> `$C98D` | `$02:AA72` (`$D5`). |
| `$09:C98D-$09:C9BA` | 46 | Body | Gated BG1 X scroll -arg | `$D5`. |
| `$09:C9BB-$09:C9BE` | 4 | Thunk | Thunk `$C9BB` -> `$C9BF` | Hidden stub `$02:AA77`; no in-gap caller. |
| `$09:C9BF-$09:C9F7` | 57 | Body | Flush staged BG1 scroll to PPU `$210D/$210E` | `$02:AA77` only; no in-gap caller. |
| `$09:C9F8-$09:C9FB` | 4 | Thunk | Thunk `$C9F8` -> `$C9FC` | `$02:AA7C` (`$24`). |
| `$09:C9FC-$09:CA1E` | 35 | Body | Tile-row slot A: shift 30 bytes left and requeue | `$24`. |
| `$09:CA1F-$09:CA22` | 4 | Thunk | Thunk `$CA1F` -> `$CA23` | `$02:AA81` (`$24`). |
| `$09:CA23-$09:CA3F` | 29 | Body | Tile-row slot A: save 32 bytes to handle+`$200` | `$24`. |
| `$09:CA40-$09:CA43` | 4 | Thunk | Thunk `$CA40` -> `$CA44` | `$02:AA86` (`$24`). |
| `$09:CA44-$09:CA66` | 35 | Body | Tile-row slot A: restore from handle+`$200` and requeue | `$24`. |
| `$09:CA67-$09:CA6A` | 4 | Thunk | Thunk `$CA67` -> `$CA6B` | `$02:AA8B` (`$25`). |
| `$09:CA6B-$09:CA8D` | 35 | Body | Tile-row slot B: shift 30 bytes left and requeue | `$25`. |
| `$09:CA8E-$09:CA91` | 4 | Thunk | Thunk `$CA8E` -> `$CA92` | `$02:AA90` (`$25`). |
| `$09:CA92-$09:CAAE` | 29 | Body | Tile-row slot B: save 32 bytes to handle+`$200` | `$25`. |
| `$09:CAAF-$09:CAB2` | 4 | Thunk | Thunk `$CAAF` -> `$CAB3` | `$02:AA95` (`$25`). |
| `$09:CAB3-$09:CAD5` | 35 | Body | Tile-row slot B: restore from handle+`$200` and requeue | `$25`. |
| `$09:CAD6-$09:CAD9` | 4 | Thunk | Thunk `$CAD6` -> `$CADA` | `$02:AA9A` (`$DB`). |
| `$09:CADA-$09:CAF3` | 26 | Body | Queue tile-row upload on channel `$819A` (`$C086`) | `$DB`. |
| `$09:CAF4-$09:CAF7` | 4 | Thunk | Thunk `$CAF4` -> `$CAF8` | `$02:AA9F` (`$DC`). |
| `$09:CAF8-$09:CB11` | 26 | Body | Queue tile-row upload on channel `$819C` (`$C037`) | `$DC`. |
| `$09:CB12-$09:CB13` | 2 | Padding | Zero padding (`00 00`) | - |

## Bank-2 caller opcode table

The bank-2 display-object opcodes are the visible call sites into this gap. Width is the bank-2 opcode data step; the bank-9 bodies receive the opcode argument in `A`.

| Bank-2 opcode(s) | Handler | Stub | Thunk | Body | Width | Effect |
| --- | --- | --- | --- | --- | ---: | --- |
| `$C4` | `$02:A359` | `$02:AA4F` | `$09:C85F` | `$09:C863` | 2 | BG1 Y scroll `+= arg`, ungated. |
| `$C5` | `$02:A375` | `$02:AA5E` | `$09:C8CE` | `$09:C8D2` | 2 | BG1 X scroll `-= arg`, ungated. |
| `$C6` | `$02:A391` | `$02:AA54` | `$09:C884` | `$09:C888` | 2 | BG1 Y scroll `-= arg`, ungated. |
| `$C7` | `$02:A3AD` | `$02:AA59` | `$09:C8A9` | `$09:C8AD` | 2 | BG1 X scroll `+= arg`, ungated. |
| `$D4` | `$02:A3C9` | `$02:AA63` | `$09:C8F3` | `$09:C8F7` | 2 | Gated BG1 Y scroll `+= arg`. |
| `$D5` | `$02:A3E5` | `$02:AA72` | `$09:C989` | `$09:C98D` | 2 | Gated BG1 X scroll `-= arg`. |
| `$D6` | `$02:A401` | `$02:AA68` | `$09:C925` | `$09:C929` | 2 | Gated BG1 Y scroll `-= arg`. |
| `$D7` | `$02:A41D` | `$02:AA6D` | `$09:C957` | `$09:C95B` | 2 | Gated BG1 X scroll `+= arg`. |
| `$DB` | `$02:A56D` | `$02:AA9A` | `$09:CAD6` | `$09:CADA` | 2 | Queue tile-row upload on channel `$819A` through `$C086`. |
| `$DC` | `$02:A589` | `$02:AA9F` | `$09:CAF4` | `$09:CAF8` | 2 | Queue tile-row upload on channel `$819C` through `$C037`. |
| `$24` | `$02:A2A6` | `$02:AA7C`, `$02:AA81`, `$02:AA86` | `$09:C9F8`, `$09:CA1F`, `$09:CA40` | `$09:C9FC`, `$09:CA23`, `$09:CA44` | 2 | Slot A phases: shift/requeue, save, restore/requeue. |
| `$25` | `$02:A2EB` | `$02:AA8B`, `$02:AA90`, `$02:AA95` | `$09:CA67`, `$09:CA8E`, `$09:CAAF` | `$09:CA6B`, `$09:CA92`, `$09:CAB3` | 2 | Slot B phases: shift/requeue, save, restore/requeue. |
| `$DE` | `$02:A439` | `$02:AA63`, `$02:AA68` | `$09:C8F3`, `$09:C925` | `$09:C8F7`, `$09:C929` | 1 | Timed alternation of gated Y `+arg`/`-arg`; handler does not initialize `+$02`, so first entry at zero wraps to `$FF`. |
| `$DF` | `$02:A476` | `$02:AA4F`, `$02:AA54` | `$09:C85F`, `$09:C884` | `$09:C863`, `$09:C888` | 1 | Timed alternation of ungated Y `+4`/`-4`; handler initializes `+$02=2`. |
| none | hidden stub only | `$02:AA4A` | `$09:C7E2` | `$09:C7E6` | - | No in-gap caller; applies a packed signed X/Y scroll delta directly to shadows and PPU registers. |
| none | hidden stub only | `$02:AA77` | `$09:C9BB` | `$09:C9BF` | - | No in-gap caller; flushes staged scroll words to PPU `$210D/$210E`. |
| `$D8` | `$02:A4C2` | `$02:AA36`, `$02:AA3B` | `$09:C6C6`, `$09:C736` | `$09:C6CA`, `$09:C73A` | 4 | Context endpoints outside the gap: record dispatch then `$800`-byte VRAM upload. |

## Scroll endpoint behavior

`$C846` copies the 16-bit X shadow `$7F:818C` to staging `$7F:819E` and the 16-bit Y shadow `$7F:818E` to staging `$7F:81A0`. The ungated bodies always call it; the gated bodies call it only when `$7F:81A2` is nonzero.

| Body | Operation | Shadow update | Gate | Staging |
| --- | --- | --- | --- | --- |
| `$09:C863` | Y `+= arg` | `$7F:818E` 16-bit add | none | `$C846` |
| `$09:C888` | Y `-= arg` | `$7F:818E` 16-bit subtract | none | `$C846` |
| `$09:C8AD` | X `+= arg` | `$7F:818C` 16-bit add | none | `$C846` |
| `$09:C8D2` | X `-= arg` | `$7F:818C` 16-bit subtract | none | `$C846` |
| `$09:C8F7` | Y `+= arg` | `$7F:818E` 16-bit add | `$7F:81A2 != 0` | `$C846` when gated on |
| `$09:C929` | Y `-= arg` | `$7F:818E` 16-bit subtract | `$7F:81A2 != 0` | `$C846` when gated on |
| `$09:C95B` | X `+= arg` | `$7F:818C` 16-bit add | `$7F:81A2 != 0` | `$C846` when gated on |
| `$09:C98D` | X `-= arg` | `$7F:818C` 16-bit subtract | `$7F:81A2 != 0` | `$C846` when gated on |

- The eight bodies above mask the incoming argument with `AND #$00FF` before adding or subtracting it as a 16-bit value.
- `$C7E6` is the immediate path: it treats the incoming word as two signed 8-bit deltas, adds the high byte to the Y shadow `$7F:818E` and writes `$210E` twice (low byte then high byte), then adds the low byte to the X shadow `$7F:818C` and writes `$210D` twice. It does not call `$C846`.
- `$C9BF` flushes the staged words: it writes `$7F:819E` and `$7F:819F` to `$210D`, then `$7F:81A0` and `$7F:81A1` to `$210E`. It is paired with `$C846` but has no observed caller in bank 2.

## Tile-row endpoint behavior

The three slot phases operate on a 16-bit transfer handle stored at `$7F:819A` (slot A) or `$7F:819C` (slot B). Each phase is a separate 4-byte export thunk.

| Slot | Handle pointer | Phase body | Helper calls | Effect |
| --- | --- | --- | --- | --- |
| A | `$7F:819A` | `$09:C9FC` | `$DFB9`, `$DEAF` | Shift 30 bytes left and requeue. |
| A | `$7F:819A` | `$09:CA23` | `$E020` | Save 32 bytes to handle+`$200`. |
| A | `$7F:819A` | `$09:CA44` | `$E04A`, `$DEAF` | Restore from handle+`$200` and requeue. |
| B | `$7F:819C` | `$09:CA6B` | `$DFB9`, `$DEAF` | Shift 30 bytes left and requeue. |
| B | `$7F:819C` | `$09:CA92` | `$E020` | Save 32 bytes to handle+`$200`. |
| B | `$7F:819C` | `$09:CAB3` | `$E04A`, `$DEAF` | Restore from handle+`$200` and requeue. |

The two upload wrappers load the selected handle into `X` and call the indexed tile-row upload routine:

| Body | Handle | Target routine | Target role |
| --- | --- | --- | --- |
| `$09:CADA` | `$7F:819A` | `$09:C086` | `Bank09_TileRowUpload_819A` - row upload on channel `$819A`. |
| `$09:CAF8` | `$7F:819C` | `$09:C037` | `Bank09_TileRowUpload_819C` - row upload on channel `$819C`. |

Both `$C037` and `$C086` are already indexed. They compute a 32-byte source row at `$7F:A000 + row*$20`, mark the previous handle's slot used through `$DE8C` (`Bank09_MarkSlotUsed`), allocate a type-1 slot through `$DE0D` (`Bank09_AllocDisplaySlot`), transfer the row through `$EED4` (`Bank09_TransferToVram`), queue the slot upload through `$DEAF` (`Bank09_QueueSlotUpload`), and keep the new handle at `$7F:819C` or `$7F:819A` respectively.

## Memory and PPU interface

| Address | Width | Role in this map |
| --- | ---: | --- |
| `$7F:818C` | 16-bit | BG1 X scroll shadow; updated by `$C7E6`, `$C8AD`, `$C8D2`, `$C95B`, `$C98D`. |
| `$7F:818E` | 16-bit | BG1 Y scroll shadow; updated by `$C7E6`, `$C863`, `$C888`, `$C8F7`, `$C929`. |
| `$7F:8198` | 16-bit | Source address used by `$C73A` (`Bank09_QueueVramUpload_4000`) for the `$800`-byte upload to VRAM `$4000`. |
| `$7F:819A` | 16-bit | Slot A tile-row transfer handle. |
| `$7F:819C` | 16-bit | Slot B tile-row transfer handle. |
| `$7F:819E` | 16-bit | Staged X scroll for PPU `$210D`; copied from `$818C` by `$C846`. |
| `$7F:81A0` | 16-bit | Staged Y scroll for PPU `$210E`; copied from `$818E` by `$C846`. |
| `$7F:81A2` | 16-bit | Gated-scroll flag; written by `$C6CA` (`Bank09_RecordDispatch`) from a `$1E:BDE8` record; gates `$C8F7`, `$C929`, `$C95B`, `$C98D`. |
| `$210D` | PPU write-twice | BG1HOFS; `$C7E6` writes it directly, `$C9BF` flushes `$819E/$819F`. |
| `$210E` | PPU write-twice | BG1VOFS; `$C7E6` writes it directly, `$C9BF` flushes `$81A0/$81A1`. |

## Indexed context endpoints called by `$D8`

| Endpoint | Call path | Static behavior |
| --- | --- | --- |
| `$09:C6CA` (`Bank09_RecordDispatch`) | bank-2 `$D8` (`$02:A4C2`) -> `$02:AA36` -> `$09:C6C6` -> `$C6CA` | Masks its argument to 5 bits and indexes 4-byte records at `$1E:BDE8`. Byte 0 is passed to `$C037` (`Bank09_TileRowUpload_819C`); `(byte 1 >> 3) & $1E` is stored to `$7F:81A2` and used as the X index of the local jump table at `$C6BE`; the low nibble of byte 1 is the A argument and bytes 2-3 are loaded into Y for that dispatch. It finishes with calls to `$C5F7` (`Bank09_DrawTileBlock`) and `$C699` (`Bank09_SetTileRowFlag`). |
| `$09:C73A` (`Bank09_QueueVramUpload_4000`) | bank-2 `$D8` (`$02:A4C2`) -> `$02:AA3B` -> `$09:C736` -> `$C73A` | Calls `$D05A` (`Bank09_AllocTransferEntry`) with `A=3`, fills a transfer entry with source `$7F:8198`, VRAM destination `$4000`, length `$800`, then calls `$D0BC` (`Bank09_CommitTransferEntry`) and `JSL $02:BCFE`. |

`$D8` loads the word at data+1 into `X` and the word at data+3 into `A` before calling `$09:C6CA`, then calls `$09:C73A`. The record table `$1E:BDE8` is not fully transcribed in this map; only the fields used by the `$D8` path are recorded.

## Verification notes

- Byte tiling check: 18 thunks (72 bytes) + 18 endpoint bodies (719 bytes) + one shared helper `$C846` (25 bytes) + two zero bytes at `$CB12-$CB13` = 818 bytes, covering `$C7E2-$CB13` contiguously.
- All 18 hidden stubs at `$02:AA4A-$02:AA9F` land exactly on the 18 thunk entries listed in the table above.
- Body extents chain to the next thunk with no overlaps: `$C7E6` ends at `$C846`, `$C846` ends at `$C85F`, `$C863` ends at `$C884`, and so on to `$CAF8` ending at `$CB12`.
- Four-mode trace results agree for all thunks and bodies except `$C9BF`, whose XF=1 decode hits a `BRK`; XF=0 is the usable mode and matches its paired thunk `$C9BB`.
- Live emulator smoke test (2026-12-18, Mesen2 MCP, JP ROM SHA-1 `6ab826e716869d4065307186a09925dde7cd488d`, paused at frame 26235; pre-test snapshot restored afterwards):
  - `$09:C85F` (`Bank09_Thunk_C85F`, body `$C863`) called with A=`$0005` from a `$7E:F000` WRAM stub with DBR=`$7F`: stopped at `$09:C883` (RTS) with A=`$1239`; `$7F:818C` remained `$ABCD`, `$7F:818E` changed `$1234` -> `$1239`, `$7F:819E` became `$ABCD`, `$7F:81A0` became `$1239`, and `$7F:81A2` stayed zero. Confirms the thunk/body path, `AND #$00FF` argument mask, 16-bit Y-shadow add, and `$C846` staging copy.
  - `$09:CA1F` (`Bank09_Thunk_CA1F`, body `$CA23`) called with `$7F:819A=$D000` and a 32-byte source `$7F:D000` = `00..1F`: stopped at `$09:CA3F` (RTS) with X=`$D020`, Y=`$D200`, DBR=`$7F`; `$7F:D200` matched the source bytes, `$7F:D000` was unchanged, and `$7F:819A` stayed `$D000`. Confirms the `$E020` save path and `$02:C7E8` copy.
- Static-only naming remains for the other 16 endpoints: the scroll and tile-row names come from register writes, shadow/staging addresses, and helper call targets. The two smoke-tested thunks do not write PPU `$210D/$210E`; no PPU write path was exercised live.

## Sources

- `rs1-baserom/roms/romancing-saga-jp.sfc` - JP ROM; bank-9 bytes for `$C7E2-$CB13` and the `$1E:BDE8` record table.
- `rs1-baserom/work/artifacts/ghidra/bank9-hidden-job.json` and `bank9-hidden-trace.json` - four-mode traces for 18 bank-9 endpoint bodies.
- `rs1-baserom/work/artifacts/ghidra/bank9-helpers-job.json` and `bank9-helpers-trace.json` - four-mode traces for `$C846` and tile-row helpers `$DFB9`, `$E020`, `$E04A`.
- `rs1-baserom/work/artifacts/ghidra/jp-bank09-listing.txt` - indexed bank-9 context disassembly, including `$C037` (`Bank09_TileRowUpload_819C`), `$C086` (`Bank09_TileRowUpload_819A`), `$C6CA` (`Bank09_RecordDispatch`), and `$C73A` (`Bank09_QueueVramUpload_4000`).
- `rs1-baserom/data/references/rs1-bank02-display-object-opcodes.md` - bank-2 wrapper handlers, hidden stub table, and caller opcodes.
- `rs1-baserom/data/jp/code/index.json` - indexed bank-9 entries and gap bounds (`$C7E2` to `$CB14`).
- `rs1-baserom/work/artifacts/ghidra/bank9-smoke-before.mss` and `bank9-smoke-before.mss.json` - pre-test live snapshot for the 2026-12-18 Mesen2 smoke test; the emulator was restored from it afterwards.
- `rs1-baserom/tools/ghidra/entry-points.json` - indexed entries `$C037` (`Bank09_TileRowUpload_819C`), `$C086` (`Bank09_TileRowUpload_819A`), `$C6CA` (`Bank09_RecordDispatch`), `$C73A` (`Bank09_QueueVramUpload_4000`), the three declared tile-row helpers `$DFB9`, `$E020`, `$E04A`, and the bank-2 far-call stubs `$AA4A-$AA9F` targeting the 18 gap thunks.
- `rs1-baserom/data/references/rs1-bank09-display-object-farcalls.md` - companion map for the 32 bank-2 far-call endpoints outside this range.

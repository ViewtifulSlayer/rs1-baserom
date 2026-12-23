# RS1 Bank 09 Display-Object Far-Call Endpoint Map (JP)

Static table map of the bank-9 endpoints reached by the 32 bank-2 far-call edges that were unresolved after the display-object handler gap was indexed. The map covers 32 thunks, the 32 endpoint bodies behind them (25 newly declared and 7 already indexed), and 9 call-discovered nested helpers. All 32 endpoint bodies and all 9 nested helpers now carry behavioral names.

## Scope and status

- ROM: `roms/romancing-saga-jp.sfc`, 1,048,576 bytes, unheadered LoROM.
- Bank/file mapping: CPU `$09:8000-$09:FFFF` maps to file offset `0x48000 + (address - 0x8000)`; bank-2 addresses map to `0x10000 + (address - 0x8000)`.
- Evidence: static disassembly from `work/artifacts/ghidra/bank9-unresolved-bodies-trace.json` (25 bodies, four MF/XF modes each), `work/artifacts/ghidra/bank9-nested-helpers-trace.json` (9 helpers, four modes each), `work/artifacts/ghidra/bank2-reverse-trace.json` (2 bank-2 target bodies, four modes each), `work/artifacts/ghidra/jp-bank09-calls.json` and `jp-bank02-calls.json` (call graphs), raw JP bytes, and the entry table at `tools/ghidra/entry-points.json`.
- Status: all 32 bank-2 far-call edges resolve to declared bank-9 thunk entries, and all 7 outgoing bank-9 to bank-2 edges resolve to declared bank-2 thunk entries. The JP index has 0 unresolved calls. Bank 2 has 490 routines (386 confirmed declared entries and 104 observed call targets); bank 9 has 291 routines, all entry-confirmed and all with no anonymous body left from this path. All 32 endpoint bodies and all 9 nested helpers carry behavioral names; the 3 pre-existing tile-row helpers retain their earlier names and the other 4 pre-existing bodies are named in this pass. The 88 remaining positional `Bank09_Routine_*` entries outside this path were named on 2026-12-18; no positional bank-9 names remain in the JP index.
- Coverage boundary: this map lists the 73 entries on the 32 far-call paths. Other indexed bank-9 routines between these addresses are not repeated here; the full bank-9 set is in `tools/ghidra/entry-points.json`. The 7 outgoing bank-9 to bank-2 edges are listed under Reverse bank-2 targets.
- Confidence: thunk bytes and JSR/RTL targets are byte-verified. Body extents, instruction counts, prologue shapes and call targets come from four-mode traces; every listed body decodes at MF=0 XF=0 with no BRK/COP and ends in RTS.
- Companion map: `data/references/rs1-bank09-scroll-tilemap-api.md` covers the earlier `$09:C7E2-$09:CB13` scroll and tile-row API gap.

## Bank-2 call paths (32)

Every bank-2 source is a 5-byte far-call stub: `22 lo hi 09 60` (`JSL $09:xxxx; RTS`). The target is a 4-byte bank-9 thunk: `20 lo hi 6B` (`JSR body; RTL`). The `Caller handler` column names the indexed bank-2 routine containing the `JSR` to the stub; `FUN_xxxxxxxx` entries are observed routines that have not been given a behavioral name.

| Bank-2 stub | Caller handler | Bank-9 thunk | Bank-9 body | Role |
| --- | --- | --- | --- | --- |
| `$02:AB02` | `Bank02_DisplayObject_WaitOnAB02` | `$09:D3E5` | `$09:D3E9-$09:D409` (`Bank09_WaitCounterDelta`) | WaitOnAB02 helper: returns `A = $7F:81CC - $7F:81CE + 8`. |
| `$02:C3C1` | `Bank02_DisplayObject_OpenSpriteWindow` | `$09:D650` | `$09:D654-$09:D6F6` (`Bank09_SpriteWindowOpen`) | OpenSpriteWindow setup: allocates the screen record, copies `$800` bytes, fills the window/sprite fields and calls the `$D495`, `$D542` and `$D5B0` helpers. |
| `$02:C3C6` | `Bank02_DisplayObject_CloseSpriteWindow` | `$09:D6F7` | `$09:D6FB-$09:D732` (`Bank09_SpriteWindowClose`) | CloseSpriteWindow teardown: frees the child chain through `$D510`, releases the screen record through `$02:DD82`/`$02:C785`. |
| `$02:C3CB` | `Bank02_DisplayObject_WindowLayoutParams` | `$09:D828` | `$09:D82C-$09:D8A0` (`Bank09_SpriteWindowSetLayout`) | WindowLayoutParams: maps X/Y through `$D810`, writes `X+$04/$06`, refreshes children, and calls `$F4CB`/`$F2E3`. |
| `$02:C3D0` | `Bank02_DisplayObject_WindowLayoutParams` | `$09:D8A1` | `$09:D8A5-$09:D8C1` (`Bank09_SpriteWindowGetLayoutWord`) | WindowLayoutParams helper: returns the 16-bit word at `X+$18` in `X`. |
| `$02:C3D5` | `Bank02_DisplayObject_MoveUp` | `$09:D8C2` | `$09:D8C6-$09:D8E8` (`Bank09_Class7MoveUp`) | Class-7 MoveUp: subtracts the masked argument from `X+$06`, then calls `$D733`/`$D7EC`. |
| `$02:C3DA` | `Bank02_DisplayObject_MoveRight` | `$09:D8E9` | `$09:D8ED-$09:D90F` (`Bank09_Class7MoveRight`) | Class-7 MoveRight: adds the masked argument to `X+$06`, then calls `$D733`/`$D7EC`. |
| `$02:C3DF` | `Bank02_DisplayObject_MoveLeft` | `$09:D910` | `$09:D914-$09:D936` (`Bank09_Class7MoveLeft`) | Class-7 MoveLeft: subtracts the masked argument from `X+$04`, then calls `$D733`/`$D7EC`. |
| `$02:C3E4` | `Bank02_DisplayObject_MoveDown` | `$09:D937` | `$09:D93B-$09:D95D` (`Bank09_Class7MoveDown`) | Class-7 MoveDown: adds the masked argument to `X+$04`, then calls `$D733`/`$D7EC`. |
| `$02:C3FD` | `FUN_00eecd` | `$09:DBED` | `$09:DBF1-$09:DC14` (`Bank09_SetSpriteAttr`) | Sets record `+$09` to `A` when it differs and sets the `$7F:81F2` dirty flag. |
| `$02:C402` | `FUN_00efb1` | `$09:DBCF` | `$09:DBD3-$09:DBEC` (`Bank09_CommitSpriteRecord`) | Commits the sprite record at `X` to the `$7F:81F0` OAM shadow table through `$D9FD`. |
| `$02:C411` | `FUN_00e98f` | `$09:DB2C` | `$09:DB30-$09:DB53` (`Bank09_AllocSpriteRecord`) | Allocates a 16-byte sprite record from the `$7F:81EE` pool with type `A` through `$DAC6` and marks `+$0A` active. |
| `$02:C4FC` | `Bank02_DisplayObject_QueueAnimation`, `FUN_00db73`, `FUN_00e69c`, `FUN_00ff5b` | `$09:E046` | `$09:E04A-$09:E070` (`Bank09_TileRowRestoreBackup`) | Existing tile-row helper: restores 32 bytes from handle+`$200`. |
| `$02:C51F` | `Bank02_DisplayObject_Wait`, `FUN_00e622` | `$09:DF63` | `$09:DF67-$09:DFB4` (`Bank09_WaitTimerAlloc`) | Wait timing object: allocates a 4-byte record through `$D05A`, fills `+$05`, `+$02`, `+$0C`, `+$04`, `+$00`, then calls `$D0BC`. |
| `$02:C524` | `Bank02_DisplayObject_QueueAnimation`, `FUN_00e65c`, `FUN_00ff0e` | `$09:DFB5` | `$09:DFB9-$09:DFF1` (`Bank09_TileRowShiftBuffer`) | Existing tile-row helper: shifts 30 bytes left through handle+`$02` and requeues. |
| `$02:C52E` | `Bank02_DisplayObject_QueueAnimation`, `FUN_00db73`, `FUN_00e67f`, `FUN_00ff37` | `$09:E01C` | `$09:E020-$09:E045` (`Bank09_TileRowSaveBackup`) | Existing tile-row helper: saves 32 bytes to handle+`$200`. |
| `$02:C53D` | `Bank02_DisplayObject_TwoPhasePaletteOp`, `Bank02_DisplayObject_TwoPhasePaletteOpB`, `Bank02_DisplayObject_DrawSprite`, `Bank02_DisplayObject_LinkSprite` | `$09:E373` | `$09:E377-$09:E3DC` (`Bank09_UploadDescriptorToVram`) | Computes VRAM `$AC40 + index*$20`, queues a 32-byte `$7F` DMA transfer through `$EED4`, then enqueues a wait record through `$DEAF`. |
| `$02:C565` | `Bank02_DisplayObject_ToggleClass2Flag` | `$09:E47C` | `$09:E480-$09:E53F` (`Bank09_Class2Enter`) | Class-2 toggle/enter body: updates the record at X through `$E3DD` (`Bank09_QueueDescriptorUpload`), `$E323` (`Bank09_BuildDisplayObjectPair`), `$E9C2` (`Bank09_PaletteA`), `$DB30` (`Bank09_AllocSpriteRecord`), `$DFF6` (`Bank09_ComputeSlotIndex`), `$E6A8` (`Bank09_SetChildField`), `$CFC5` (`Bank09_TileIndexToOffset`) and `$E6CE` (`Bank09_SetChildFieldB`). |
| `$02:C56F` | `Bank02_DisplayObject_PaletteB` | `$09:E976` | `$09:E97A-$09:E9BD` (`Bank09_PaletteB`) | Palette B body: selects offset `$30`/`$40` from `X+$01` bit 4, calls `$CE92`, `$E253` and `$E7AD`. |
| `$02:C574` | `Bank02_DisplayObject_PaletteA`, `Bank02_DisplayObject_TwoPhasePaletteOp`, `Bank02_DisplayObject_TwoPhasePaletteOpB` | `$09:E9BE` | `$09:E9C2-$09:E9FE` (`Bank09_PaletteA`) | Palette A body: selects offset `$40`/`$30` from `X+$01` bit 4, calls `$CE92` and `$E253`. |
| `$02:C579` | `Bank02_DisplayObject_Class2CallC579_11`, `Bank02_DisplayObject_Class2CallC579_12`, `Bank02_DisplayObject_Class2CallC579_00` | `$09:E9FF` | `$09:EA03-$09:EA3B` (`Bank09_Class2AssignLinkIndex`) | Class-2 C579 body: calls `$F540` and `$02:C6C3`, increments the result unless `$FF`, stores it at `X+$17`. |
| `$02:C57E` | `Bank02_DisplayObject_LinkSprite` | `$09:EA62` | `$09:EA66-$09:EAB2` (`Bank09_LinkSpriteFirstPass`) | LinkSprite first-pass: calls `$EA03`, looks up `$09:EA3C[(X+$17)*2]`, calls `$E9C2` and `$E377`. |
| `$02:C583` | `Bank02_DisplayObject_LinkSprite`, `Bank02_DisplayObject_ToggleClass2Flag` | `$09:EAB3` | `$09:EAB7-$09:EAF0` (`Bank09_LinkSpriteSecondPass`) | LinkSprite/ToggleClass2Flag second pass: calls `$E7AD` with `A=$1E`, looks up `$09:EA3C[(X+$17)*2+1]` and calls `$E9C2`. |
| `$02:C592` | `Bank02_DisplayObject_MoveUp`, `Bank02_DisplayObject_TimedToggleA4` | `$09:EB41` | `$09:EB45-$09:EB6A` (`Bank09_Class2MoveUp`) | Class-2 MoveUp: subtracts the masked argument from `X+$06`, then calls `$E571`/`$E653`. |
| `$02:C597` | `Bank02_DisplayObject_MoveRight`, `Bank02_DisplayObject_TimedToggleA4` | `$09:EB6B` | `$09:EB6F-$09:EB94` (`Bank09_Class2MoveRight`) | Class-2 MoveRight: adds the masked argument to `X+$06`, then calls `$E571`/`$E653`. |
| `$02:C59C` | `Bank02_DisplayObject_MoveLeft` | `$09:EB95` | `$09:EB99-$09:EBBE` (`Bank09_Class2MoveLeft`) | Class-2 MoveLeft: subtracts the masked argument from `X+$04`, then calls `$E571`/`$E653`. |
| `$02:C5A1` | `Bank02_DisplayObject_MoveDown` | `$09:EBBF` | `$09:EBC3-$09:EBE8` (`Bank09_Class2MoveDown`) | Class-2 MoveDown: adds the masked argument to `X+$04`, then calls `$E571`/`$E653`. |
| `$02:C5BA` | `Bank02_DisplayObject_AnimationTick` | `$09:ECD1` | `$09:ECD5-$09:EE61` (`Bank09_AnimationTick`) | AnimationTick: PPU multiply update, calls `$02:C63B`, adjusts `X+$04/$06/$1A/$1C`, then calls `$E571`/`$E653`. |
| `$02:C5BF` | `Bank02_DisplayObject_TwoPhasePaletteOp` | `$09:EE62` | `$09:EE66-$09:EE9B` (`Bank09_TwoPhasePaletteOpFirstPass`) | TwoPhasePaletteOp first pass: copies `X+$14/$15` to `X+$1E/$1F` when `X+$1E` is `$FF`, then swaps via `XBA`. |
| `$02:C5C4` | `Bank02_DisplayObject_TwoPhasePaletteOpB` | `$09:EE9C` | `$09:EEA0-$09:EED3` (`Bank09_TwoPhasePaletteOpBFirstPass`) | TwoPhasePaletteOpB first pass: copies `X+$1E/$1F` back to `X+$14/$15` when `X+$1E` is not `$FF`, writes `$FF` to `X+$1E/$1F`. |
| `$02:FFC0` | `Bank02_DisplayObject_Spawn32Children`, `Bank02_DisplayObject_Spawn16Children`, `Bank02_DisplayObject_FlushSpawnRequests` | `$09:F513` | `$09:F517-$09:F53B` (`Bank09_SpawnTableLookup`) | Spawn helper: indexes the `$7F:6F00` word table with a `$6000`-based X argument and returns the word in X. |
| `$02:FFCA` | `Bank02_DisplayObject_OpenSpriteWindow` | `$09:F55D` | `$09:F561-$09:F57A` (`Bank09_BattleUnit0GetField0A`) | Reads and returns the byte at `$7F:600A` in A. |

## Endpoint range map (73 entries)

Rows are sorted by bank-9 address. Thunk rows are 4-byte `JSR body; RTL` exports; Body and Helper rows are their target bodies. Other indexed bank-9 entries between these rows are omitted.

| Range | Bytes | Kind | Symbol | Role |
| --- | ---: | --- | --- | --- |
| `$09:D3E5-$09:D3E8` | 4 | Thunk | `Bank09_Thunk_D3E5` | `JSR $09:D3E9; RTL` -> `Bank09_WaitCounterDelta` |
| `$09:D3E9-$09:D409` | 33 | Body | `Bank09_WaitCounterDelta` | WaitOnAB02 helper; returns `A = $7F:81CC - $7F:81CE + 8`. |
| `$09:D495-$09:D4B4` | 32 | Helper | `Bank09_AllocSpriteWindowRecord` | Allocates the 32-byte sprite-window record from `$7F:81E8` through `$02:C4C0` with `A=$0120`; writes type 7. |
| `$09:D4B5-$09:D50F` | 91 | Helper | `Bank09_AllocNodeChain` | Allocates a node chain from the `$7F:81EC` free list, attaches sprite records through `$DB30`, and frees the chain through `$D510` on failure. |
| `$09:D510-$09:D541` | 50 | Helper | `Bank09_FreeNodeChain` | Frees a node chain, releases sprite records through `$DB94`, and pushes nodes onto the `$7F:81EC` free list. |
| `$09:D542-$09:D57E` | 61 | Helper | `Bank09_ComputeTilemapOffset` | Computes `((A*$20 + X)*2 + Y)` with the PPU multiplier and returns the tilemap offset in `X`. |
| `$09:D57F-$09:D5AF` | 49 | Helper | `Bank09_ComputeRowFactor` | Rounds and halves the 16-bit argument, multiplies through `$4202`/`$4216`, and returns the row factor. |
| `$09:D5B0-$09:D64F` | 160 | Helper | `Bank09_EmitTileRecordRect` | Emits a rectangle of tile records through `$D57F` and `$D4B5`. |
| `$09:D650-$09:D653` | 4 | Thunk | `Bank09_Thunk_D650` | `JSR $09:D654; RTL` -> `Bank09_SpriteWindowOpen` |
| `$09:D654-$09:D6F6` | 163 | Body | `Bank09_SpriteWindowOpen` | OpenSpriteWindow setup; calls `$D495` (`Bank09_AllocSpriteWindowRecord`), `$D542` (`Bank09_ComputeTilemapOffset`), `$D5B0` (`Bank09_EmitTileRecordRect`) and bank-2 helpers. |
| `$09:D6F7-$09:D6FA` | 4 | Thunk | `Bank09_Thunk_D6F7` | `JSR $09:D6FB; RTL` -> `Bank09_SpriteWindowClose` |
| `$09:D6FB-$09:D732` | 56 | Body | `Bank09_SpriteWindowClose` | CloseSpriteWindow teardown; calls `$D510` (`Bank09_FreeNodeChain`). |
| `$09:D733-$09:D7EB` | 185 | Helper | `Bank09_RefreshChildPositions` | Refreshes child sprite positions and calls `$DBF1` per child. |
| `$09:D7EC-$09:D80F` | 36 | Helper | `Bank09_CommitChildChain` | Commits the child chain through `$DBD3` per child. |
| `$09:D810-$09:D827` | 24 | Helper | `Bank09_SignExtend8To16` | Sign-extends 8-bit `A` to 16-bit. |
| `$09:D828-$09:D82B` | 4 | Thunk | `Bank09_Thunk_D828` | `JSR $09:D82C; RTL` -> `Bank09_SpriteWindowSetLayout` |
| `$09:D82C-$09:D8A0` | 117 | Body | `Bank09_SpriteWindowSetLayout` | WindowLayoutParams; calls `$D810` (`Bank09_SignExtend8To16`), `$D733` (`Bank09_RefreshChildPositions`), `$D7EC` (`Bank09_CommitChildChain`), `$F4CB` (`Bank09_GetTileBufferSlot`), `$F2E3` (`Bank09_ComputeObjectBounds`). |
| `$09:D8A1-$09:D8A4` | 4 | Thunk | `Bank09_Thunk_D8A1` | `JSR $09:D8A5; RTL` -> `Bank09_SpriteWindowGetLayoutWord` |
| `$09:D8A5-$09:D8C1` | 29 | Body | `Bank09_SpriteWindowGetLayoutWord` | WindowLayoutParams helper; returns word `X+$18` in X. |
| `$09:D8C2-$09:D8C5` | 4 | Thunk | `Bank09_Thunk_D8C2` | `JSR $09:D8C6; RTL` -> `Bank09_Class7MoveUp` |
| `$09:D8C6-$09:D8E8` | 35 | Body | `Bank09_Class7MoveUp` | Class-7 MoveUp; adjusts `X+$06`, calls `$D733` (`Bank09_RefreshChildPositions`)/`$D7EC` (`Bank09_CommitChildChain`). |
| `$09:D8E9-$09:D8EC` | 4 | Thunk | `Bank09_Thunk_D8E9` | `JSR $09:D8ED; RTL` -> `Bank09_Class7MoveRight` |
| `$09:D8ED-$09:D90F` | 35 | Body | `Bank09_Class7MoveRight` | Class-7 MoveRight; adjusts `X+$06`, calls `$D733` (`Bank09_RefreshChildPositions`)/`$D7EC` (`Bank09_CommitChildChain`). |
| `$09:D910-$09:D913` | 4 | Thunk | `Bank09_Thunk_D910` | `JSR $09:D914; RTL` -> `Bank09_Class7MoveLeft` |
| `$09:D914-$09:D936` | 35 | Body | `Bank09_Class7MoveLeft` | Class-7 MoveLeft; adjusts `X+$04`, calls `$D733` (`Bank09_RefreshChildPositions`)/`$D7EC` (`Bank09_CommitChildChain`). |
| `$09:D937-$09:D93A` | 4 | Thunk | `Bank09_Thunk_D937` | `JSR $09:D93B; RTL` -> `Bank09_Class7MoveDown` |
| `$09:D93B-$09:D95D` | 35 | Body | `Bank09_Class7MoveDown` | Class-7 MoveDown; adjusts `X+$04`, calls `$D733` (`Bank09_RefreshChildPositions`)/`$D7EC` (`Bank09_CommitChildChain`). |
| `$09:DB2C-$09:DB2F` | 4 | Thunk | `Bank09_Thunk_DB2C` | `JSR $09:DB30; RTL` -> `Bank09_AllocSpriteRecord` |
| `$09:DB30-$09:DB53` | 36 | Body | `Bank09_AllocSpriteRecord` | Allocates a sprite record from the `$7F:81EE` pool with type `A` and marks `+$0A` active. |
| `$09:DBCF-$09:DBD2` | 4 | Thunk | `Bank09_Thunk_DBCF` | `JSR $09:DBD3; RTL` -> `Bank09_CommitSpriteRecord` |
| `$09:DBD3-$09:DBEC` | 26 | Body | `Bank09_CommitSpriteRecord` | Commits the sprite record at `X` to the `$7F:81F0` OAM shadow table through `$D9FD` (`Bank09_UpdateOamShadow`). |
| `$09:DBED-$09:DBF0` | 4 | Thunk | `Bank09_Thunk_DBED` | `JSR $09:DBF1; RTL` -> `Bank09_SetSpriteAttr` |
| `$09:DBF1-$09:DC14` | 36 | Body | `Bank09_SetSpriteAttr` | Sets record `+$09` to `A` when it differs and sets the `$7F:81F2` dirty flag. |
| `$09:DF63-$09:DF66` | 4 | Thunk | `Bank09_Thunk_DF63` | `JSR $09:DF67; RTL` -> `Bank09_WaitTimerAlloc` |
| `$09:DF67-$09:DFB4` | 78 | Body | `Bank09_WaitTimerAlloc` | Wait timing object allocator; fills a 4-byte record and calls `$D0BC` (`Bank09_CommitTransferEntry`). |
| `$09:DFB5-$09:DFB8` | 4 | Thunk | `Bank09_Thunk_DFB5` | `JSR $09:DFB9; RTL` -> `Bank09_TileRowShiftBuffer` |
| `$09:DFB9-$09:DFF1` | 57 | Body | `Bank09_TileRowShiftBuffer` | Existing tile-row shift helper; 30-byte shift via `$02:C7E8`. |
| `$09:E01C-$09:E01F` | 4 | Thunk | `Bank09_Thunk_E01C` | `JSR $09:E020; RTL` -> `Bank09_TileRowSaveBackup` |
| `$09:E020-$09:E045` | 38 | Body | `Bank09_TileRowSaveBackup` | Existing tile-row save helper; 32 bytes to handle+`$200`. |
| `$09:E046-$09:E049` | 4 | Thunk | `Bank09_Thunk_E046` | `JSR $09:E04A; RTL` -> `Bank09_TileRowRestoreBackup` |
| `$09:E04A-$09:E070` | 39 | Body | `Bank09_TileRowRestoreBackup` | Existing tile-row restore helper; 32 bytes from handle+`$200`. |
| `$09:E373-$09:E376` | 4 | Thunk | `Bank09_Thunk_E373` | `JSR $09:E377; RTL` -> `Bank09_UploadDescriptorToVram` |
| `$09:E377-$09:E3DC` | 102 | Body | `Bank09_UploadDescriptorToVram` | Uploads a 32-byte descriptor to VRAM `$AC40 + index*$20` through `$EED4` (`Bank09_TransferToVram`) and enqueues a wait record through `$DEAF` (`Bank09_QueueSlotUpload`). |
| `$09:E47C-$09:E47F` | 4 | Thunk | `Bank09_Thunk_E47C` | `JSR $09:E480; RTL` -> `Bank09_Class2Enter` |
| `$09:E480-$09:E53F` | 192 | Body | `Bank09_Class2Enter` | Class-2 toggle/enter body. |
| `$09:E976-$09:E979` | 4 | Thunk | `Bank09_Thunk_E976` | `JSR $09:E97A; RTL` -> `Bank09_PaletteB` |
| `$09:E97A-$09:E9BD` | 68 | Body | `Bank09_PaletteB` | Palette B body; calls `$CE92` (`Bank09_FreeTilemapBlock`), `$E253` (`Bank09_BuildDisplayObject`), `$E7AD` (`Bank09_UpdateDisplayObject`). |
| `$09:E9BE-$09:E9C1` | 4 | Thunk | `Bank09_Thunk_E9BE` | `JSR $09:E9C2; RTL` -> `Bank09_PaletteA` |
| `$09:E9C2-$09:E9FE` | 61 | Body | `Bank09_PaletteA` | Palette A body; calls `$CE92` (`Bank09_FreeTilemapBlock`), `$E253` (`Bank09_BuildDisplayObject`). |
| `$09:E9FF-$09:EA02` | 4 | Thunk | `Bank09_Thunk_E9FF` | `JSR $09:EA03; RTL` -> `Bank09_Class2AssignLinkIndex` |
| `$09:EA03-$09:EA3B` | 57 | Body | `Bank09_Class2AssignLinkIndex` | Class-2 C579 body; calls `$F540` (`Bank09_GetObjectField0C`) and `$02:C6C3`. |
| `$09:EA62-$09:EA65` | 4 | Thunk | `Bank09_Thunk_EA62` | `JSR $09:EA66; RTL` -> `Bank09_LinkSpriteFirstPass` |
| `$09:EA66-$09:EAB2` | 77 | Body | `Bank09_LinkSpriteFirstPass` | LinkSprite first pass; calls `$EA03` (`Bank09_Class2AssignLinkIndex`), `$E9C2` (`Bank09_PaletteA`), `$E377` (`Bank09_UploadDescriptorToVram`). |
| `$09:EAB3-$09:EAB6` | 4 | Thunk | `Bank09_Thunk_EAB3` | `JSR $09:EAB7; RTL` -> `Bank09_LinkSpriteSecondPass` |
| `$09:EAB7-$09:EAF0` | 58 | Body | `Bank09_LinkSpriteSecondPass` | LinkSprite/ToggleClass2Flag second pass; calls `$E7AD` (`Bank09_UpdateDisplayObject`), `$E9C2` (`Bank09_PaletteA`). |
| `$09:EB41-$09:EB44` | 4 | Thunk | `Bank09_Thunk_EB41` | `JSR $09:EB45; RTL` -> `Bank09_Class2MoveUp` |
| `$09:EB45-$09:EB6A` | 38 | Body | `Bank09_Class2MoveUp` | Class-2 MoveUp; calls `$E571` (`Bank09_RenderChildSprites`)/`$E653` (`Bank09_CommitChildSprites`). |
| `$09:EB6B-$09:EB6E` | 4 | Thunk | `Bank09_Thunk_EB6B` | `JSR $09:EB6F; RTL` -> `Bank09_Class2MoveRight` |
| `$09:EB6F-$09:EB94` | 38 | Body | `Bank09_Class2MoveRight` | Class-2 MoveRight; calls `$E571` (`Bank09_RenderChildSprites`)/`$E653` (`Bank09_CommitChildSprites`). |
| `$09:EB95-$09:EB98` | 4 | Thunk | `Bank09_Thunk_EB95` | `JSR $09:EB99; RTL` -> `Bank09_Class2MoveLeft` |
| `$09:EB99-$09:EBBE` | 38 | Body | `Bank09_Class2MoveLeft` | Class-2 MoveLeft; calls `$E571` (`Bank09_RenderChildSprites`)/`$E653` (`Bank09_CommitChildSprites`). |
| `$09:EBBF-$09:EBC2` | 4 | Thunk | `Bank09_Thunk_EBBF` | `JSR $09:EBC3; RTL` -> `Bank09_Class2MoveDown` |
| `$09:EBC3-$09:EBE8` | 38 | Body | `Bank09_Class2MoveDown` | Class-2 MoveDown; calls `$E571` (`Bank09_RenderChildSprites`)/`$E653` (`Bank09_CommitChildSprites`). |
| `$09:ECD1-$09:ECD4` | 4 | Thunk | `Bank09_Thunk_ECD1` | `JSR $09:ECD5; RTL` -> `Bank09_AnimationTick` |
| `$09:ECD5-$09:EE61` | 397 | Body | `Bank09_AnimationTick` | AnimationTick; PPU multiply update and child sync. |
| `$09:EE62-$09:EE65` | 4 | Thunk | `Bank09_Thunk_EE62` | `JSR $09:EE66; RTL` -> `Bank09_TwoPhasePaletteOpFirstPass` |
| `$09:EE66-$09:EE9B` | 54 | Body | `Bank09_TwoPhasePaletteOpFirstPass` | TwoPhasePaletteOp first pass. |
| `$09:EE9C-$09:EE9F` | 4 | Thunk | `Bank09_Thunk_EE9C` | `JSR $09:EEA0; RTL` -> `Bank09_TwoPhasePaletteOpBFirstPass` |
| `$09:EEA0-$09:EED3` | 52 | Body | `Bank09_TwoPhasePaletteOpBFirstPass` | TwoPhasePaletteOpB first pass. |
| `$09:F513-$09:F516` | 4 | Thunk | `Bank09_Thunk_F513` | `JSR $09:F517; RTL` -> `Bank09_SpawnTableLookup` |
| `$09:F517-$09:F53B` | 37 | Body | `Bank09_SpawnTableLookup` | Spawn helper; `$7F:6F00` word-table lookup. |
| `$09:F55D-$09:F560` | 4 | Thunk | `Bank09_Thunk_F55D` | `JSR $09:F561; RTL` -> `Bank09_BattleUnit0GetField0A` |
| `$09:F561-$09:F57A` | 26 | Body | `Bank09_BattleUnit0GetField0A` | Returns byte `$7F:600A` in A. |

## Nested helpers (9)

These call-discovered routines are reached by `JSR` from the newly mapped bodies, not directly from bank 2. All nine decode cleanly at MF=0 XF=0 and end in RTS.

| Range | Bytes | Instructions | Callers | Callees | Behavior |
| --- | ---: | ---: | --- | --- | --- |
| `$09:D495-$09:D4B4` | 32 | 20 | `Bank09_SpriteWindowOpen` | `$02:C4C0` | Allocates the 32-byte sprite-window record from `$7F:81E8` through `$02:C4C0` with `A=$0120` and writes type 7. |
| `$09:D4B5-$09:D50F` | 91 | 47 | `Bank09_EmitTileRecordRect` | `$DB30` (`Bank09_AllocSpriteRecord`), `$D510` (`Bank09_FreeNodeChain`) | Allocates a node chain from the `$7F:81EC` free list, unlinks each node, clears `+$06`, attaches a sprite record through `$DB30`, and calls `$D510` when `$DB30` returns zero. |
| `$09:D510-$09:D541` | 50 | 28 | `Bank09_AllocNodeChain`, `Bank09_SpriteWindowClose` | `$DB94` (`Bank09_FreeSpriteRecord`) | Frees a node chain at X, calls `$DB94` when word `+$00` is nonzero, clears `+$00`, and pushes each node onto the `$7F:81EC` free-list head. |
| `$09:D542-$09:D57E` | 61 | 40 | `Bank09_SpriteWindowOpen` | none | Computes `((A*$20 + X)*2 + Y)` with the PPU multiplier and returns the tilemap offset in X. |
| `$09:D57F-$09:D5AF` | 49 | 32 | `Bank09_EmitTileRecordRect` | none | Rounds the 16-bit argument with `ADC #$0101`/`AND #$FEFE`, halves it, multiplies through `$4202`/`$4216`, and returns the row factor. |
| `$09:D5B0-$09:D64F` | 160 | 93 | `Bank09_SpriteWindowOpen` | `$D57F` (`Bank09_ComputeRowFactor`), `$D4B5` (`Bank09_AllocNodeChain`) | Emits a rectangle of tile records: loops over row and column counts, reads a word per source entry at Y, fills X-linked record fields, and advances Y by 4 or `$80` per row. |
| `$09:D733-$09:D7EB` | 185 | 91 | `Bank09_SpriteWindowSetLayout`, `$D8C6`, `$D8ED`, `$D914`, `$D93B` | `$DBF1` (`Bank09_SetSpriteAttr`) | Refreshes child sprite positions: applies `X+$01` bit-`$40`/`$80` centering to the Y=`X+$1C` child chain and calls `$DBF1` per child. |
| `$09:D7EC-$09:D80F` | 36 | 22 | `Bank09_SpriteWindowSetLayout`, `$D8C6`, `$D8ED`, `$D914`, `$D93B` | `$DBD3` (`Bank09_CommitSpriteRecord`) | Commits the child chain at `X+$1C`: walks the chain, calls `$DBD3` for each child, and advances through `+$06`. |
| `$09:D810-$09:D827` | 24 | 16 | `Bank09_SpriteWindowSetLayout` | none | Sign-extends 8-bit A: masks A to `$00FF` and sets the high byte to `$FF` when bit 7 is set. |

## Reverse bank-2 targets

All 7 outgoing bank-9 to bank-2 edges resolve to 4-byte `JSR body; RTL` bank-2 thunks now declared in the entry table. Five forward to already-indexed bank-2 bodies; two forward to bodies added in the same pass. `$02:C63F` (`Bank02_IntegerSqrt16`) is a 98-byte body that takes a 16-bit value in X and returns `floor(sqrt(X))` in A using the PPU divider (`$4204`/`$4206`/`$4214`), with X=0/1 shortcuts. `$02:C6C7` (`Bank02_HighBitIndex16`) is a 30-byte body that returns the highest set-bit index of 16-bit X (0-15) in A, or `$FF` for zero; it requires XF=0, while XF=1 hits `BRK $0A` at `$C6D4`.

| From | Target thunk | Source body | Target bytes | Target body | Target name |
| --- | --- | --- | --- | --- | --- |
| `$09:D4A9` | `$02:C4C0` | `Bank09_AllocSpriteWindowRecord` | `20 C4 C4 6B` | `$02:C4C4` | `Bank02_Routine_C4C4` |
| `$09:D678` | `$02:DD07` | `Bank09_SpriteWindowOpen` | `20 0B DD 6B` | `$02:DD0B` | `Bank02_Routine_DD0B` |
| `$09:D6A8` | `$02:E24E` | `Bank09_SpriteWindowOpen` | `20 52 E2 6B` | `$02:E252` | `Bank02_Routine_E252` |
| `$09:D6AE` | `$02:E2CA` | `Bank09_SpriteWindowOpen` | `20 CE E2 6B` | `$02:E2CE` | `Bank02_Routine_E2CE` |
| `$09:D71C` | `$02:DD82` | `Bank09_SpriteWindowClose` | `20 86 DD 6B` | `$02:DD86` | `Bank02_Routine_DD86` |
| `$09:EA23` | `$02:C6C3` | `Bank09_Class2AssignLinkIndex` | `20 C7 C6 6B` | `$02:C6C7` | `Bank02_HighBitIndex16` |
| `$09:ED55` | `$02:C63B` | `Bank09_AnimationTick` | `20 3F C6 6B` | `$02:C63F` | `Bank02_IntegerSqrt16` |

## Verification notes

- All 32 bank-2 stubs begin with `22 lo hi 09 60` and target the 32 listed bank-9 thunks; the index reports 0 unresolved call sites in bank 2.
- All 32 bank-9 thunks begin with `20 lo hi 6B`, where the target is `thunk + 4`; all four MF/XF modes decode the same two instructions. The 7 reverse bank-2 thunks use the same `20 lo hi 6B` shape and the same target-next-byte layout.
- All 32 bank-9 endpoint bodies and the 9 nested helpers decode at MF=0 XF=0 with no BRK/COP and end in RTS. The 7 pre-indexed bank-9 bodies retain their earlier extents and now carry behavioral names. The new bank-2 sqrt body (`$02:C63F`) agrees in all four modes; the high-bit-index body (`$02:C6C7`) requires XF=0, while XF=1 hits `BRK $0A` at `$C6D4` after 12 instructions.
- Four-mode trace notes: six newly traced bank-9 bodies differ under MF=0 XF=1 (`$D4B5`, `$D654`, `$D6FB`, `$E480`, `$E97A`, `$E9C2`); each difference is recorded in the entry evidence. The remaining 19 newly traced bank-9 bodies and all 9 nested helpers agree across modes or differ only in instruction count with the same extent.
- Live Mesen2 verification (2026-12-18, JP field state frame 26456): the call stack `Bank02_Routine_AD8B+$5B` -> `Bank02_FarCall_E406` -> `Bank09_Thunk_E406` -> `Bank09_CreateDisplayObject` -> `Bank09_BuildDisplayObjectPair` -> `Bank09_BuildDisplayObject` -> `Bank09_UpdateTilemapRegion` -> `Bank09_AllocTransferEntry` -> `Bank09_ProcessTransferQueue` -> `Bank09_FlushTransferQueueB` -> `Bank09_TransferToVram` confirms the call edges at `$E468`, `$E350`, `$E30A`, `$CF89`, `$D085`, `$D203`, and `$D2F5`. A 120-frame exec count census over the 88 newly named bank-9 entries hit 51 of them; the live caller showed the `$CB18-$D355` block is a generic tilemap-buffer/transfer-queue API, so nine names were narrowed to tilemap terms (`$CB18` `Bank09_InitTilemapBuffer`, `$CB70` `Bank09_AllocTileSlot`, `$CBAB` `Bank09_FreeTileSlot`, `$CD05` `Bank09_AllocTilemapBlock`, `$CDA2` `Bank09_ResolveTilemapAddress`, `$CE24` `Bank09_ComputeTilemapPointer`, `$CE92` `Bank09_FreeTilemapBlock`, `$CEC5` `Bank09_UpdateTilemapRegion`, `$CFC5` `Bank09_TileIndexToOffset`). Pre-test snapshot: `work/artifacts/ghidra/bank9-name-verify-before.mss`.
- Entry windows do not overlap. Current JP index after phases 1-3A: bank 2 is 490 routines (386 confirmed, 104 observed), bank 9 is 291 routines (291 confirmed, 0 stubs); the JP total is 1,608 routines (1,493 confirmed, 115 observed), 2,959 call sites, 289 cross-bank edges and 0 unresolved.

## Controlled live probes for the six still-unhit bank-9 routines (2026-12-20)

Phase 3B closed the six bank-9 routines that had no natural live hit in any tested scene. Natural-scene coverage remains zero, but each routine was executed once from a controlled WRAM entry stub so its indexed body, final `RTS`, and state changes are verified. The probe record is `work/artifacts/ghidra/bank9-six-routine-evidence-20261220.json`; the pre-test snapshot is `work/artifacts/ghidra/bank9-controlled-before-20261220.mss` (frame 26807, loaded from `bank9-name-verify-before.mss`), and the emulator was restored to that snapshot with all breakpoints cleared after the probes.

### Natural-scene census

- From the pre-test snapshot, 120 frames (26807->26927) counted `NMI $00:8488` 119 times and each of the six target bodies 0 times.
- Prior-session natural runs covered the name-verify baseline (120 frames: `$09:D1D9` 75, `$09:D211` 17, all six target bodies 0), a 600-frame field-to-battle walk that entered a random battle (all six 0), and the dialogue-kanji, dialogue-pirate-coast, plus0b2-shop-test, live-entry-01-pirate-coast, battle-status-pretest, battle-status-battlecopy, wiki-leads-battle and rs1-battle-live states. NMI and other sanity breakpoints kept counting while the six stayed at zero.
- Static reachability agrees with the natural census. `$09:C781` has no real caller: `$02:8050` -> `$BD63` -> `$C140` -> `$AA40` -> `$C77D` is intact, but the only script lead at `$1D:80D8` is a misaligned store expression, not a `CALL $02:8050`. `$09:E81C` and `$09:E842` sit behind bank-2 stubs `$02:C551` and `$02:C556`, which have zero raw references in the ROM. `$09:E867` and `$09:E8C8` are reachable only through class-2 opcodes `$81`/`$82`; the tracked display-object corpus (544 streams, 257 roots) contains zero such tokens, and the `$02:8018` thunk that JSRs `$C347` has no literal reference. `$09:D152` requires `$7E:1980 != 8` on entry to `$09:D211`; every natural `$D211` call observed had `$1980 = 8`, and `$00:856E` restores 8 before the next flush.

### Controlled one-shot probes

Each probe used a WRAM stub and stopped at the routine's final `RTS`; the snapshot was reloaded after every routine. These are execution and behavior checks under forced entry, not natural frequency evidence.

| Routine | Entry / thunk | Controlled setup | Stop | Observed state change |
| --- | --- | --- | --- | --- |
| `Bank09_QueueVramUpload_4400` | `$09:C781` via `$09:C77D` | `JSL $09:C77D` from `$7E:F000`; `$7F:8024` pre-set to 1 so the inner `$02:BCFE` wait at `$02:BD32` completes | `$09:C7C3` (final `RTS`) | `$7F:81CC` 0->1; `$7F:8024` 1->0; `$7F:8300` queue descriptor/transfer fields updated. |
| `Bank09_FlushTransferQueue` | `$09:D152` via `$09:D211` | `$00:1980` forced 8->7 (gate) and queue count `$7F:81CC = 1`; `JSR $09:D211` from `$09:0100` | `$09:D1D4` (final `RTS`) | `$7E:1980` 7 (forced); `$7E:1960` and `$7F:8300` queue descriptor fields updated by `$D211`/`$D152`; no VRAM bytes changed during the stopped single-step probe. |
| `Bank09_RenderDisplayObject` | `$09:E81C` via `$09:E818` | `X = $7F:AF80` (active display-object record, id `$6000`), `JSL $09:E818` | `$09:E83D` (final `RTS`) | No net WRAM change beyond the stack; an idempotent re-render because the child sprite outputs already matched the active record. |
| `Bank09_SetDisplayObjectAttr` | `$09:E842` via `$09:E83E` | `X = $7F:AF80`, `JSL $09:E83E` | `$09:E862` (final `RTS`) | `$7F:AF96` 3->1; eight child sprite records at `$7F:9309 + n*$10` (`+$09`) 3->1; eight OAM shadow bytes at `$7F:9563 + n*4` `$30`->`$10`; dirty flag `$7F:81F2` 0->1. |
| `Bank09_FreeDisplayObject` | `$09:E867` via `$09:E863` | `X = $7F:AF80`, `JSL $09:E863` | `$09:E8C3` (final `RTS`) | 80-byte record `$7F:AF80-$7F:AFCF` zeroed; slot `$7F:8501` 0->`$80`; tilemap/sprite records at `$7F:8980` and `$7F:9309` cleared; OAM shadow at `$7F:9561 + n*4` `$37`/`$3F`/`$47`->`$F0`. |
| `Bank09_DestroyDisplayObject` | `$09:E8C8` via `$09:E8C4` | `X = $7F:AF80`, `JSL $09:E8C4` | `$09:E938` (final `RTS`) | `$7F:AF81` `$10`->`$18` (OR `#$08` destroy flag); pointer fields at `+$12`, `+$3C`, `+$4C` zeroed; child pointers `$7F:AFA0-$7F:AFAF` zeroed; sprite/tilemap slots and OAM shadow cleared in the same regions. |

### Status of the six routines

- All six indexed bodies execute to their final `RTS` and produce deltas consistent with their static roles (`$C781` queues one transfer, `$D152` runs when its gate is opened, `$E81C`/`$E842` read the active display-object record, `$E867` clears it, `$E8C8` marks and tears it down).
- Natural live coverage for the six remains zero in tested scenes; they are documented as statically orphaned or gated, with controlled evidence kept separate from natural coverage.
- Controls and ROM identity: JP ROM SHA-1 `6ab826e716869d4065307186a09925dde7cd488d`, CRC32 `9684526d`; all probe hits used one-shot entry stops after the snapshot restore.

## Sources

- `rs1-baserom/roms/romancing-saga-jp.sfc` - JP ROM; bank-2 and bank-9 bytes.
- `rs1-baserom/work/artifacts/ghidra/jp-bank09-calls.json` - bank-9 routine and call report after the endpoint entries were added.
- `rs1-baserom/work/artifacts/ghidra/bank9-unresolved-bodies-job.json` and `bank9-unresolved-bodies-trace.json` - four-mode traces for 25 newly declared endpoint bodies.
- `rs1-baserom/work/artifacts/ghidra/bank9-nested-helpers-job.json` and `bank9-nested-helpers-trace.json` - four-mode traces for the 9 nested helpers.
- `rs1-baserom/work/artifacts/ghidra/bank2-reverse-trace-job.json` and `bank2-reverse-trace.json` - four-mode traces for the 2 newly declared bank-2 target bodies.
- `rs1-baserom/work/artifacts/ghidra/jp-bank02-calls.json` - bank-2 routine and call report after the reverse thunk entries were added.
- `rs1-baserom/work/artifacts/ghidra/add_bank09_unresolved_entries.py`, `add_bank09_nested_entries.py`, and `add_bank02_reverse_thunks.py` - entry-generation scripts and byte assertions.
- `rs1-baserom/tools/ghidra/entry-points.json` - declared entries, notes and evidence.
- `rs1-baserom/data/jp/code/index.json` - JP code index and call resolution.
- `rs1-baserom/RUNBOOK.md` - 5.22.4 counts and summary.
- `rs1-baserom/data/references/rs1-bank09-scroll-tilemap-api.md` - companion map for the `$09:C7E2-$09:CB13` scroll and tile-row API gap.
- `rs1-baserom/work/artifacts/ghidra/bank9-six-routine-evidence-20261220.json` - Phase 3B natural census and controlled one-shot probe record for the six still-unhit bank-9 routines.
- `rs1-baserom/work/artifacts/ghidra/bank9-controlled-before-20261220.mss` - restored pre-test snapshot (frame 26807) used for all six probes.

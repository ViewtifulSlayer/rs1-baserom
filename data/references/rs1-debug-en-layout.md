# Debug-EN Bank $27 and Bank $28 Layout

Byte-level map of the EN debug-menu ROM layout in banks `$27` and `$28`,
derived from `modules/debug-en/module.json` and `tools/build-debug-menu-en.mjs`
(2026-12-28 snapshot). Every range marked **FREE** is `$FF` in the pinned EN
Rev 1 base ROM and is not written by the current module. All base-EN ranges are
pre-existing content and are left untouched by the module.

## Address model

LoROM maps each 32 KB ROM bank into CPU `$8000-$FFFF`. Do not treat a bank as
a 64 KB placement window.

- Bank `$27`: bank offset `0x0000` = CPU `$27:8000` = file `0x138000`; bank end = CPU `$27:FFFF` = file `0x13FFFF`.
- Bank `$28`: bank offset `0x0000` = CPU `$28:8000` = file `0x140000`; bank end = CPU `$28:FFFF` = file `0x147FFF`.
- For either bank: file = bank file base + bank offset; CPU low 16 bits = `$8000` + bank offset.

## Capacity summary

| Bank | Window | Debug-EN blocks | Base EN content | Free | Largest contiguous free |
|---|---:|---:|---:|---:|---|
| `$27` | 32,768 | 31,468 | 0 | 1,300 | 538 bytes (`$27:FDE6-$27:FFFF`) |
| `$28` | 32,768 | 4,813 | 3,975 | 23,980 | 23,980 bytes (`$28:A254-$28:FFFF`) |
| **Total** | **65,536** | **36,281** | **3,975** | **25,280** | |

Bank `$27` is completely `$FF` in the base EN ROM, so all of its non-free
regions are debug-en allocations. Bank `$28` also holds the untouched base
stream boundary words and base stream payloads.

## Bank `$27` sequential map

| Bank offset | CPU | File | Bytes | Kind | Contents |
|---|---|---:|---:|---|---|
| 0x0000-0x010F | $27:8000-$27:810F | 0x138000-0x13810F | 272 | debug-en | **Stream boundary table** (`debug-en.stream-table`): 136 words (0x00-0x87); words 0x00-0x6A copied from base EN, 0x6B-0x86 debug streams, 0x87 end word |
| 0x0110-0x01FF | $27:8110-$27:81FF | 0x138110-0x1381FF | 240 | FREE | Erased-space gap (all `$FF` in base ROM) |
| 0x0200-0x095B | $27:8200-$27:895B | 0x138200-0x13895B | 1,884 | debug-en | **Edit Money editor** (`debug-en.money-editor`): SYS 0x53 7-digit gold/jewel editor; entry JMP $27:8541 at +0x000 |
| 0x095C-0x0FEC | $27:895C-$27:8FEC | 0x13895C-0x138FEC | 1,681 | debug-en | **Edit Magic editor** (`debug-en.magic-editor`): SYS 0x09 mode 0x07 roster/school/spell editor; entry JMP $27:895F at +0x000 |
| 0x0FED-0x0FFF | $27:8FED-$27:8FFF | 0x138FED-0x138FFF | 19 | FREE | Erased-space gap (all `$FF` in base ROM) |
| 0x1000-0x126C | $27:9000-$27:926C | 0x139000-0x13926C | 621 | debug-en | **Trigger stub** (`debug-en.trigger-stub`): L+R+Start trigger, stream runner, field reload, warp apply, world-picker result handling |
| 0x126D-0x135A | $27:926D-$27:935A | 0x13926D-0x13935A | 238 | debug-en | **Edit Magic strings** (`debug-en.magic-editor-strings`): Packed glyph strings for the Edit Magic editor plus ten 8-byte school names |
| 0x135B-0x13FF | $27:935B-$27:93FF | 0x13935B-0x1393FF | 165 | FREE | Erased-space gap (all `$FF` in base ROM) |
| 0x1400-0x170E | $27:9400-$27:970E | 0x139400-0x13970E | 783 | debug-en | **Magic-shop preview** (`debug-en.magic-preview`): SYS 0x5A stock browser; entry JMP $27:964B at +0x000 |
| 0x170F-0x1F7F | $27:970F-$27:9F7F | 0x13970F-0x139F7F | 2,161 | debug-en | **Edit Party editor** (`debug-en.party-editor`): SYS 0x09 mode 0x06 roster/stat editor; entry JMP $27:9712 at +0x000 |
| 0x1F80-0x1FFF | $27:9F80-$27:9FFF | 0x139F80-0x139FFF | 128 | FREE | Erased-space gap (all `$FF` in base ROM) |
| 0x2000-0x493B | $27:A000-$27:C93B | 0x13A000-0x13C93B | 10,556 | debug-en | **Gaia preview data** (`debug-en.gaia-preview`): Map Warp lookup data; internal layout below |
| 0x493C-0x49FF | $27:C93C-$27:C9FF | 0x13C93C-0x13C9FF | 196 | FREE | Erased-space gap (all `$FF` in base ROM) |
| 0x4A00-0x73F1 | $27:CA00-$27:F3F1 | 0x13CA00-0x13F3F1 | 10,738 | debug-en | **SYS handler** (`debug-en.sys-handler`): Dispatch, shared helpers and SYS 0x08-0x20 screens; internal layout below |
| 0x73F2-0x73FF | $27:F3F2-$27:F3FF | 0x13F3F2-0x13F3FF | 14 | FREE | Erased-space gap (all `$FF` in base ROM) |
| 0x7400-0x7DE5 | $27:F400-$27:FDE5 | 0x13F400-0x13FDE5 | 2,534 | debug-en | **Field preview data** (`debug-en.field-preview`): Screen FX, event-battle, city-overlay and magic-shop tables; internal layout below |
| 0x7DE6-0x7FFF | $27:FDE6-$27:FFFF | 0x13FDE6-0x13FFFF | 538 | FREE | Erased-space gap (all `$FF` in base ROM) |

## Bank `$28` sequential map

| Bank offset | CPU | File | Bytes | Kind | Contents |
|---|---|---:|---:|---|---|
| 0x0000-0x00D5 | $28:8000-$28:80D5 | 0x140000-0x1400D5 | 214 | base EN | Stream boundary words `0x00-0x6A` (107 words); copied unchanged into the bank `$27` table at `$27:8000-$27:80D5` |
| 0x00D6-0x00D7 | $28:80D6-$28:80D7 | 0x1400D6-0x1400D7 | 2 | base EN | Boundary word `0x6B` = `$0F87`: end of base streams / start of the former free tail |
| 0x00D8-0x00FF | $28:80D8-$28:80FF | 0x1400D8-0x1400FF | 40 | base EN | **Base header tail, 40 bytes non-`$FF`**; purpose not identified; not a boundary word or stream payload, untouched by debug-en, **not free** |
| 0x0100-0x0F86 | $28:8100-$28:8F86 | 0x140100-0x140F86 | 3,719 | base EN | Base EN system-stream payloads `0x00-0x6A` (107 streams, untouched) |
| 0x0F87-0x2253 | $28:8F87-$28:A253 | 0x140F87-0x142253 | 4,813 | debug-en | **Stream payloads `0x6B-0x86`** (`debug-en.streams`, 28 streams; per-stream directory below) |
| 0x2254-0x7FFF | $28:A254-$28:FFFF | 0x142254-0x147FFF | 23,980 | FREE | Erased-space tail (all `$FF` in base ROM); 23,980 contiguous bytes |

## Free regions

| CPU | File | Bytes | Position |
|---|---|---:|---|
| `$27:8110-$27:81FF` | 0x138110-0x1381FF | 240 | Between Stream boundary table and Edit Money editor |
| `$27:8FED-$27:8FFF` | 0x138FED-0x138FFF | 19 | Between Edit Magic editor and Trigger stub |
| `$27:935B-$27:93FF` | 0x13935B-0x1393FF | 165 | Between Edit Magic strings and Magic-shop preview |
| `$27:9F80-$27:9FFF` | 0x139F80-0x139FFF | 128 | Between Edit Party editor and Gaia preview data |
| `$27:C93C-$27:C9FF` | 0x13C93C-0x13C9FF | 196 | Between Gaia preview data and SYS handler |
| `$27:F3F2-$27:F3FF` | 0x13F3F2-0x13F3FF | 14 | Between SYS handler and Field preview data |
| `$27:FDE6-$27:FFFF` | 0x13FDE6-0x13FFFF | 538 | After Field preview data to bank end |
| `$28:A254-$28:FFFF` | 0x142254-0x147FFF | 23,980 | After debug-en stream payloads to bank end |

- Bank `$27` free subtotal: **1,300 bytes** across 7 gaps; largest contiguous gap is **538 bytes** (`$27:FDE6-$27:FFFF`, after Field preview data to bank end).
- Bank `$28` free subtotal: **23,980 bytes** in one contiguous tail (`$28:A254-$28:FFFF`).
- Combined free subtotal: **25,280 bytes** (~24.7 KiB).
- The 40 bytes at `$28:80D8-$28:80FF` are **not** included in free space.

## Internal layouts

### Bank `$27` stream boundary table (`$27:8000-$27:810F`, 272 bytes)

| Block offset | CPU | Bytes | Contents |
|---|---|---:|---|
| `0x0000-0x00D5` | `$27:8000-$27:80D5` | 214 | Words `0x00-0x6A`: base EN stream boundaries, copied unchanged |
| `0x00D6-0x010D` | `$27:80D6-$27:810D` | 56 | Words `0x6B-0x86`: 28 debug-en stream starts |
| `0x010E-0x010F` | `$27:810E-$27:810F` | 2 | Word `0x87` = `$2254`: end of debug-en stream payloads |

The table is 136 little-endian 16-bit words `0x00-0x87` (272 bytes).
The four bank-byte patches at `$20:84A3`, `$20:84A9`, `$20:84C3` and `$20:84CA`
redirect the boundary readers from bank `$28` to this table in bank `$27`.

### Debug-en stream payloads (`$28:8F87-$28:A253`, 4,813 bytes)

| Stream ID | Contents | Bank offset | CPU | File | Bytes |
|---|---|---:|---|---|---:|
| `0x6B` | Top page | 0x0F87-0x104E | $28:8F87-$28:904E | 0x140F87-0x14104E | 200 |
| `0x6C` | Exit stream | 0x104F-0x1050 | $28:904F-$28:9050 | 0x14104F-0x141050 | 2 |
| `0x6D` | Map Warp three-digit selector | 0x1051-0x109A | $28:9051-$28:909A | 0x141051-0x14109A | 74 |
| `0x6E` | Placeholder page | 0x109B-0x10EE | $28:909B-$28:90EE | 0x14109B-0x1410EE | 84 |
| `0x6F` | Edit Items page 1 | 0x10EF-0x1223 | $28:90EF-$28:9223 | 0x1410EF-0x141223 | 309 |
| `0x70` | Edit Items page 2 | 0x1224-0x1358 | $28:9224-$28:9358 | 0x141224-0x141358 | 309 |
| `0x71` | Edit Items page 3 | 0x1359-0x148D | $28:9359-$28:948D | 0x141359-0x14148D | 309 |
| `0x72` | Edit Items page 4 | 0x148E-0x15C2 | $28:948E-$28:95C2 | 0x14148E-0x1415C2 | 309 |
| `0x73` | Edit Items page 5 | 0x15C3-0x16F7 | $28:95C3-$28:96F7 | 0x1415C3-0x1416F7 | 309 |
| `0x74` | Edit Items page 6 | 0x16F8-0x182C | $28:96F8-$28:982C | 0x1416F8-0x14182C | 309 |
| `0x75` | Edit Items page 7 | 0x182D-0x1961 | $28:982D-$28:9961 | 0x14182D-0x141961 | 309 |
| `0x76` | Edit Items page 8 | 0x1962-0x1A96 | $28:9962-$28:9A96 | 0x141962-0x141A96 | 309 |
| `0x77` | Edit Items page 9 | 0x1A97-0x1BCB | $28:9A97-$28:9BCB | 0x141A97-0x141BCB | 309 |
| `0x78` | Edit Items page 10 | 0x1BCC-0x1D01 | $28:9BCC-$28:9D01 | 0x141BCC-0x141D01 | 310 |
| `0x79` | Edit Items page 11 | 0x1D02-0x1DB7 | $28:9D02-$28:9DB7 | 0x141D02-0x141DB7 | 182 |
| `0x7A` | Field Cmds menu | 0x1DB8-0x1EAA | $28:9DB8-$28:9EAA | 0x141DB8-0x141EAA | 243 |
| `0x7B` | Field Cmds: Item Rwd | 0x1EAB-0x1EF7 | $28:9EAB-$28:9EF7 | 0x141EAB-0x141EF7 | 77 |
| `0x7C` | Field Cmds: Gold Rwd | 0x1EF8-0x1F44 | $28:9EF8-$28:9F44 | 0x141EF8-0x141F44 | 77 |
| `0x7D` | Field Cmds: Audio | 0x1F45-0x1F91 | $28:9F45-$28:9F91 | 0x141F45-0x141F91 | 77 |
| `0x7E` | Field Cmds: Battles | 0x1F92-0x1FDE | $28:9F92-$28:9FDE | 0x141F92-0x141FDE | 77 |
| `0x7F` | Field Cmds: Screen FX | 0x1FDF-0x202B | $28:9FDF-$28:A02B | 0x141FDF-0x14202B | 77 |
| `0x80` | Field Cmds: World Map | 0x202C-0x2078 | $28:A02C-$28:A078 | 0x14202C-0x142078 | 77 |
| `0x81` | Field Cmds: City Ovl | 0x2079-0x20C8 | $28:A079-$28:A0C8 | 0x142079-0x1420C8 | 80 |
| `0x82` | Field Cmds: Reward Flags | 0x20C9-0x2118 | $28:A0C9-$28:A118 | 0x1420C9-0x142118 | 80 |
| `0x83` | Edit Money page | 0x2119-0x2166 | $28:A119-$28:A166 | 0x142119-0x142166 | 78 |
| `0x84` | Field Cmds: Magic Shops | 0x2167-0x21B5 | $28:A167-$28:A1B5 | 0x142167-0x1421B5 | 79 |
| `0x85` | Edit Party page | 0x21B6-0x2204 | $28:A1B6-$28:A204 | 0x1421B6-0x142204 | 79 |
| `0x86` | Edit Magic page | 0x2205-0x2253 | $28:A205-$28:A253 | 0x142205-0x142253 | 79 |

### Gaia preview data (`$27:A000-$27:C93B`, 10,556 bytes)

| Block offset | CPU | Bytes | Contents |
|---|---|---:|---|
| `0x0000-0x07FF` | `$27:A000-$27:A7FF` | 2,048 | `rowTable`: 1,024 x 2-byte interned area/scene rows |
| `0x0800-0x0FFF` | `$27:A800-$27:AFFF` | 2,048 | `returnTable`: 1,024-word return-hub table |
| `0x1000-0x10FF` | `$27:B000-$27:B0FF` | 256 | Area string offset table (128 words) |
| `0x1100-0x12FF` | `$27:B100-$27:B2FF` | 512 | Scene string offset table (256 words) |
| `0x1300-0x14FF` | `$27:B300-$27:B4FF` | 512 | Sparse Sub Map label table, 4-byte entries, `$FFFF` terminator |
| `0x1500-0x151F` | `$27:B500-$27:B51F` | 32 | `OUT OF RANGE` string |
| `0x1520-0x153F` | `$27:B520-$27:B53F` | 32 | `NONE` string |
| `0x1540-0x155F` | `$27:B540-$27:B55F` | 32 | `UNLABELED` string |
| `0x1560-0x293B` | `$27:B560-$27:C93B` | 5,084 | Glyph string pool (area, scene, Sub Map strings) |

### SYS handler (`$27:CA00-$27:F3F1`, 10,738 bytes)

| Handler offset | CPU | Bytes | Contents |
|---|---|---:|---|
| `0x0000-0x0076` | `$27:CA00-$27:CA76` | 119 | Dispatch, exit, and stack/stream baseline |
| `0x0077-0x078A` | `$27:CA77-$27:D18A` | 1,812 | Shared helpers (stream reader, glyph/print, item names, reward flags, layer/DMA, input, nibbles) |
| `0x078B-0x0C25` | `$27:D18B-$27:D625` | 1,179 | SYS 0x09 print helper (mode 04 fixed-width glyphs, mode 05 item-name lookup, mode 06 Edit Party dispatch, mode 07 Edit Magic dispatch) |
| `0x0C26-0x0F60` | `$27:D626-$27:D960` | 827 | SYS 0x08 Map Warp three-digit selector and rich preview |
| `0x0F61-0x1877` | `$27:D961-$27:E277` | 2,327 | SYS 0x0A Edit Items slot editor |
| `0x1878-0x21AC` | `$27:E278-$27:EBAC` | 2,357 | SYS 0x0C Field Cmds editor (Item/Gold Rwd, Audio, Battles, etc.) |
| `0x21AD-0x24AB` | `$27:EBAD-$27:EEAB` | 767 | SYS 0x0D screen-effect selector |
| `0x24AC-0x258F` | `$27:EEAC-$27:EF8F` | 228 | SYS 0x0E world-map picker setup |
| `0x2590-0x286F` | `$27:EF90-$27:F26F` | 736 | SYS 0x0F city-overlay editor |
| `0x2870-0x2965` | `$27:F270-$27:F365` | 246 | SYS 0x20 reward-flag overview |
| `0x2966-0x2968` | `$27:F366-$27:F368` | 3 | SYS 0x0B no-op return |
| `0x2969-0x29F1` | `$27:F369-$27:F3F1` | 137 | SYS 0x20 packed glyph string pool |

### Field preview data (`$27:F400-$27:FDE5`, 2,534 bytes)

| Block offset | CPU | Bytes | Contents |
|---|---|---:|---|
| `0x0000-0x000F` | `$27:F400-$27:F40F` | 16 | 16 screen-effect low bytes (`$0Fxx`) |
| `0x0010-0x001F` | `$27:F410-$27:F41F` | 16 | 16 one-byte screen-effect name offsets (relative to `$27:F400`) |
| `0x0020-0x00F7` | `$27:F420-$27:F4F7` | 216 | 16 `$FF`-terminated glyph names (used name pool, 216 bytes) |
| `0x00F8-0x00FF` | `$27:F4F8-$27:F4FF` | 8 | 8 bytes of `$FF` padding |
| `0x0100-0x03FF` | `$27:F500-$27:F7FF` | 768 | 128 event-battle records x 6 bytes (W0/W1/W2) |
| `0x0400-0x045F` | `$27:F800-$27:F85F` | 96 | 32 city-overlay records x 3 bytes (sound byte + field word) |
| `0x0460-0x04FF` | `$27:F860-$27:F8FF` | 160 | 80 magic-shop spell name pointers x 2 bytes |
| `0x0500-0x059F` | `$27:F900-$27:F99F` | 160 | 80 magic-shop spell prices x 2 bytes |
| `0x05A0-0x05EF` | `$27:F9A0-$27:F9EF` | 80 | 80 magic-shop spell levels x 1 byte |
| `0x05F0-0x0603` | `$27:F9F0-$27:FA03` | 20 | 10 magic-shop school name pointers x 2 bytes |
| `0x0604-0x060F` | `$27:FA04-$27:FA0F` | 12 | 12 bytes of `$FF` padding |
| `0x0610-0x09E5` | `$27:FA10-$27:FDE5` | 982 | Magic-shop glyph string pool (982 bytes) |

## Entry points and hooks

| Location | Bytes | Reference |
|---|---:|---|
| `$01:86C4` | 5 | Field pad hook: `JML $27:9000` + `NOP` (trigger stub) |
| `$00:A223` | 4 | `TextSys_Nop` hook: `JML $27:CA00` (SYS handler) |
| `$20:84A3` | 1 | Boundary reader bank byte changed `$28` -> `$27` |
| `$20:84A9` | 1 | Boundary reader bank byte changed `$28` -> `$27` |
| `$20:84C3` | 1 | Boundary reader bank byte changed `$28` -> `$27` |
| `$20:84CA` | 1 | Boundary reader bank byte changed `$28` -> `$27` |
| `$27:CA00` SYS `0x53` dispatch | 4 | `JML $27:8200` (Edit Money editor) |
| `$27:CA00` SYS `0x09 mode 0x07` dispatch | 4 | `JML $27:895C` (Edit Magic editor) |
| `$27:CA00` SYS `0x5A` dispatch | 4 | `JML $27:9400` (Magic-shop preview) |
| `$27:CA00` SYS `0x09 mode 0x06` dispatch | 4 | `JML $27:970F` (Edit Party editor) |

## Placement notes

- Bank `$27` free gaps are fragmented. The largest is 538 bytes after the Field preview data to the bank end;
  the second largest is 240 bytes between the Stream boundary table and the Edit Money. New blocks in bank `$27` must fit
  one of the listed gaps or move an existing block.
- Bank `$28` has one 23,980-byte contiguous free tail from `$28:A254` to
  `$28:FFFF`. Stream IDs beyond `0x86` would start at `$28:A254` and extend
  the bank `$27` boundary table; code or data placed there must not overlap
  those stream slots.
- The 40 bytes at `$28:80D8-$28:80FF` are non-`$FF` base data in the pinned EN
  ROM. They are not boundary words or stream payloads and are not free space.
- The base bank-`$28` boundary table at `$28:8000-$28:80D7` remains in the ROM;
  debug-en readers use the copy at `$27:8000-$27:810F` instead.


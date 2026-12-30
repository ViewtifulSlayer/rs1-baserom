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
| `$27` | 32,768 | 31,158 | 0 | 1,610 | 538 bytes (`$27:FDE6-$27:FFFF`) |
| `$28` | 32,768 | 22,015 | 3,975 | 6,778 | 3,891 bytes (`$28:F0CD-$28:FFFF`) |
| **Total** | **65,536** | **53,173** | **3,975** | **8,388** | |

Bank `$27` is completely `$FF` in the base EN ROM, so all of its non-free
regions are debug-en allocations. Bank `$28` also holds the untouched base
stream boundary words and base stream payloads.

## Bank `$27` sequential map

| Bank offset | CPU | File | Bytes | Kind | Contents |
|---|---|---:|---:|---|---|
| 0x0000-0x0155 | $27:8000-$27:8155 | 0x138000-0x138155 | 342 | debug-en | **Stream boundary table** (`debug-en.stream-table`): 171 words (0x00-0xAA); words 0x00-0x6A copied from base EN, 0x6B-0xA9 debug streams, 0xAA end word |
| 0x0156-0x01FF | $27:8156-$27:81FF | 0x138156-0x1381FF | 170 | FREE | Erased-space gap (all `$FF` in base ROM) |
| 0x0200-0x095B | $27:8200-$27:895B | 0x138200-0x13895B | 1,884 | debug-en | **Edit Money editor** (`debug-en.money-editor`): SYS 0x53 7-digit gold/jewel editor; entry JMP $27:8541 at +0x000 |
| 0x095C-0x0FEC | $27:895C-$27:8FEC | 0x13895C-0x138FEC | 1,681 | debug-en | **Edit Magic editor** (`debug-en.magic-editor`): SYS 0x09 mode 0x07 roster/school/spell editor; entry JMP $27:895F at +0x000 |
| 0x0FED-0x0FFF | $27:8FED-$27:8FFF | 0x138FED-0x138FFF | 19 | FREE | Erased-space gap (all `$FF` in base ROM) |
| 0x1000-0x12E1 | $27:9000-$27:92E1 | 0x139000-0x1392E1 | 738 | debug-en | **Trigger stub** (`debug-en.trigger-stub`): L+R+Start trigger, stream runner, field reload, warp apply, world-picker result handling |
| 0x12E2-0x13CF | $27:92E2-$27:93CF | 0x1392E2-0x1393CF | 238 | debug-en | **Edit Magic strings** (`debug-en.magic-editor-strings`): Packed glyph strings for the Edit Magic editor plus ten 8-byte school names |
| 0x13D0-0x13FF | $27:93D0-$27:93FF | 0x1393D0-0x1393FF | 48 | FREE | Erased-space gap (all `$FF` in base ROM) |
| 0x1400-0x170E | $27:9400-$27:970E | 0x139400-0x13970E | 783 | debug-en | **Magic-shop preview** (`debug-en.magic-preview`): SYS 0x5A stock browser; entry JMP $27:964B at +0x000 |
| 0x170F-0x1F7F | $27:970F-$27:9F7F | 0x13970F-0x139F7F | 2,161 | debug-en | **Edit Party editor** (`debug-en.party-editor`): SYS 0x09 mode 0x06 roster/stat editor; entry JMP $27:9712 at +0x000 |
| 0x1F80-0x1FFF | $27:9F80-$27:9FFF | 0x139F80-0x139FFF | 128 | FREE | Erased-space gap (all `$FF` in base ROM) |
| 0x2000-0x493B | $27:A000-$27:C93B | 0x13A000-0x13C93B | 10,556 | debug-en | **Gaia preview data** (`debug-en.gaia-preview`): Map Warp lookup data; internal layout below |
| 0x493C-0x49FF | $27:C93C-$27:C9FF | 0x13C93C-0x13C9FF | 196 | FREE | Erased-space gap (all `$FF` in base ROM) |
| 0x4A00-0x7200 | $27:CA00-$27:F200 | 0x13CA00-0x13F200 | 10,241 | debug-en | **SYS handler** (`debug-en.sys-handler`): Dispatch, shared helpers and SYS 0x08-0x20 screens; internal layout below |
| 0x7201-0x73FF | $27:F201-$27:F3FF | 0x13F201-0x13F3FF | 511 | FREE | Erased-space gap (all `$FF` in base ROM) |
| 0x7400-0x7DE5 | $27:F400-$27:FDE5 | 0x13F400-0x13FDE5 | 2,534 | debug-en | **Field preview data** (`debug-en.field-preview`): Screen FX, event-battle, city-overlay and magic-shop tables; internal layout below |
| 0x7DE6-0x7FFF | $27:FDE6-$27:FFFF | 0x13FDE6-0x13FFFF | 538 | FREE | Erased-space gap (all `$FF` in base ROM) |

## Bank `$28` sequential map

| Bank offset | CPU | File | Bytes | Kind | Contents |
|---|---|---:|---:|---|---|
| 0x0000-0x00D5 | $28:8000-$28:80D5 | 0x140000-0x1400D5 | 214 | base EN | Stream boundary words `0x00-0x6A` (107 words); copied unchanged into the bank `$27` table at `$27:8000-$27:80D5` |
| 0x00D6-0x00D7 | $28:80D6-$28:80D7 | 0x1400D6-0x1400D7 | 2 | base EN | Boundary word `0x6B` = `$0F87`: end of base streams / start of the former free tail |
| 0x00D8-0x00FF | $28:80D8-$28:80FF | 0x1400D8-0x1400FF | 40 | base EN | **Base header tail, 40 bytes non-`$FF`**; purpose not identified; not a boundary word or stream payload, untouched by debug-en, **not free** |
| 0x0100-0x0F86 | $28:8100-$28:8F86 | 0x140100-0x140F86 | 3,719 | base EN | Base EN system-stream payloads `0x00-0x6A` (107 streams, untouched) |
| 0x0F87-0x22C3 | $28:8F87-$28:A2C3 | 0x140F87-0x1422C3 | 4,925 | debug-en | **Stream payloads `0x6B-0x87`** (`debug-en.streams`, 29 streams; per-stream directory below) |
| 0x22C4-0x2B0F | $28:A2C4-$28:AB0F | 0x1422C4-0x142B0F | 2,124 | debug-en | **Toggles block** (`debug-en.toggles`): SYS 0x09 mode 0x08 Walk Thru Walls / Symbol Aggro (NORMAL/PASSIVE/HUNT/FRIENDLY) screen and the $01 hook stubs; entry JMP $28:A2C7 at +0x000; internal layout below |
| 0x2B10-0x2BFF | $28:AB10-$28:ABFF | 0x142B10-0x142BFF | 240 | FREE | Erased-space gap (all `$FF` in base ROM); 240 bytes |
| 0x2C00-0x3E96 | $28:AC00-$28:BE96 | 0x142C00-0x143E96 | 4,759 | debug-en | **World Unlocks code** (`debug-en.world-unlocks`): SYS 0x0E World Map setup page and World Unlocks editor; entry JMP to worldMapStart at +0x000; internal layout below |
| 0x3E97-0x47FF | $28:BE97-$28:C7FF | 0x143E97-0x1447FF | 2,409 | FREE | Erased-space gap (all `$FF` in base ROM); 2,409 bytes |
| 0x4800-0x5298 | $28:C800-$28:D298 | 0x144800-0x145298 | 2,713 | debug-en | **World Unlocks data** (`debug-en.world-data`): Region/area names, town records, preset values, warnings and glyph string pool; internal layout below |
| 0x5299-0x52FF | $28:D299-$28:D2FF | 0x145299-0x1452FF | 103 | FREE | Erased-space gap (all `$FF` in base ROM); 103 bytes |
| 0x5300-0x6178 | $28:D300-$28:E178 | 0x145300-0x146178 | 3,705 | debug-en | **Battle Rank screen** (`debug-en.battle-rank`): SYS 0x09 mode 0x09 digit editor, stage/tier readouts, world check and Y world-state reset; entry JMP $28:D303 at +0x000 |
| 0x6179-0x61FF | $28:E179-$28:E1FF | 0x146179-0x1461FF | 135 | FREE | Erased-space gap (all `$FF` in base ROM); 135 bytes |
| 0x6200-0x6639 | $28:E200-$28:E639 | 0x146200-0x146639 | 1,082 | debug-en | **Audio track metadata** (`debug-en.audio-tracks`): 45 x 5-byte entries for $0B00-$0B2C plus the interned glyph title pool; internal layout below |
| 0x663A-0x70CC | $28:E63A-$28:F0CC | 0x14663A-0x1470CC | 2,707 | debug-en | **FRIENDLY talk quotes** (`debug-en.talk-quotes`): 1,536-byte sprite-class lookup table (tilesetOffset + block*2 + alt) plus 34 two-line quote streams 0x88-0xA9; internal layout below |
| 0x70CD-0x7FFF | $28:F0CD-$28:FFFF | 0x1470CD-0x147FFF | 3,891 | FREE | Erased-space tail (all `$FF` in base ROM); 3,891 bytes |

## Free regions

| CPU | File | Bytes | Position |
|---|---|---:|---|
| `$27:8156-$27:81FF` | 0x138156-0x1381FF | 170 | Between Stream boundary table and Edit Money editor |
| `$27:8FED-$27:8FFF` | 0x138FED-0x138FFF | 19 | Between Edit Magic editor and Trigger stub |
| `$27:93D0-$27:93FF` | 0x1393D0-0x1393FF | 48 | Between Edit Magic strings and Magic-shop preview |
| `$27:9F80-$27:9FFF` | 0x139F80-0x139FFF | 128 | Between Edit Party editor and Gaia preview data |
| `$27:C93C-$27:C9FF` | 0x13C93C-0x13C9FF | 196 | Between Gaia preview data and SYS handler |
| `$27:F201-$27:F3FF` | 0x13F201-0x13F3FF | 511 | Between SYS handler and Field preview data |
| `$27:FDE6-$27:FFFF` | 0x13FDE6-0x13FFFF | 538 | After Field preview data to bank end |
| `$28:AB10-$28:ABFF` | 0x142B10-0x142BFF | 240 | Between the Toggles block and the World Unlocks code |
| `$28:BE97-$28:C7FF` | 0x143E97-0x1447FF | 2,409 | Between the World Unlocks code and the World Unlocks data |
| `$28:D299-$28:D2FF` | 0x145299-0x1452FF | 103 | Between the World Unlocks data and the Battle Rank screen |
| `$28:E179-$28:E1FF` | 0x146179-0x1461FF | 135 | Between the Battle Rank screen and the Audio track metadata |
| `$28:F0CD-$28:FFFF` | 0x1470CD-0x147FFF | 3,891 | After the FRIENDLY talk quotes to bank end |

- Bank `$27` free subtotal: **1,610 bytes** across 7 gaps; largest contiguous gap is **538 bytes** (`$27:FDE6-$27:FFFF`, after Field preview data to bank end).
- Bank `$28` free subtotal: **6,778 bytes** across 5 gaps; largest contiguous gap is **3,891 bytes** (`$28:F0CD-$28:FFFF`, after the FRIENDLY talk quotes to bank end).
- Combined free subtotal: **8,388 bytes** (~8.2 KiB).
- The 40 bytes at `$28:80D8-$28:80FF` are **not** included in free space.

## Internal layouts

### Bank `$27` stream boundary table (`$27:8000-$27:8155`, 342 bytes)

| Block offset | CPU | Bytes | Contents |
|---|---|---:|---|
| `0x0000-0x00D5` | `$27:8000-$27:80D5` | 214 | Words `0x00-0x6A`: base EN stream boundaries, copied unchanged |
| `0x00D6-0x0153` | `$27:80D6-$27:8153` | 126 | Words `0x6B-0xA9`: 63 debug-en stream starts |
| `0x0154-0x0155` | `$27:8154-$27:8155` | 2 | Word `0xAA` = `$70CD`: end of debug-en stream payloads |

The table is 171 little-endian 16-bit words `0x00-0xAA` (342 bytes).
The four bank-byte patches at `$20:84A3`, `$20:84A9`, `$20:84C3` and `$20:84CA`
redirect the boundary readers from bank `$28` to this table in bank `$27`.

### Debug-en stream payloads (`$28:8F87-$28:A2C3`, 4,925 bytes)

| Stream ID | Contents | Bank offset | CPU | File | Bytes |
|---|---|---:|---|---|---:|
| `0x6B` | Top page | 0x0F87-0x1076 | $28:8F87-$28:9076 | 0x140F87-0x141076 | 240 |
| `0x6C` | Exit stream | 0x1077-0x1078 | $28:9077-$28:9078 | 0x141077-0x141078 | 2 |
| `0x6D` | Map Warp three-digit selector | 0x1079-0x10C2 | $28:9079-$28:90C2 | 0x141079-0x1410C2 | 74 |
| `0x6E` | Battle Rank page | 0x10C3-0x1112 | $28:90C3-$28:9112 | 0x1410C3-0x141112 | 80 |
| `0x6F` | Edit Items page 1 | 0x1113-0x1247 | $28:9113-$28:9247 | 0x141113-0x141247 | 309 |
| `0x70` | Edit Items page 2 | 0x1248-0x137C | $28:9248-$28:937C | 0x141248-0x14137C | 309 |
| `0x71` | Edit Items page 3 | 0x137D-0x14B1 | $28:937D-$28:94B1 | 0x14137D-0x1414B1 | 309 |
| `0x72` | Edit Items page 4 | 0x14B2-0x15E6 | $28:94B2-$28:95E6 | 0x1414B2-0x1415E6 | 309 |
| `0x73` | Edit Items page 5 | 0x15E7-0x171B | $28:95E7-$28:971B | 0x1415E7-0x14171B | 309 |
| `0x74` | Edit Items page 6 | 0x171C-0x1850 | $28:971C-$28:9850 | 0x14171C-0x141850 | 309 |
| `0x75` | Edit Items page 7 | 0x1851-0x1985 | $28:9851-$28:9985 | 0x141851-0x141985 | 309 |
| `0x76` | Edit Items page 8 | 0x1986-0x1ABA | $28:9986-$28:9ABA | 0x141986-0x141ABA | 309 |
| `0x77` | Edit Items page 9 | 0x1ABB-0x1BEF | $28:9ABB-$28:9BEF | 0x141ABB-0x141BEF | 309 |
| `0x78` | Edit Items page 10 | 0x1BF0-0x1D25 | $28:9BF0-$28:9D25 | 0x141BF0-0x141D25 | 310 |
| `0x79` | Edit Items page 11 | 0x1D26-0x1DDB | $28:9D26-$28:9DDB | 0x141D26-0x141DDB | 182 |
| `0x7A` | Field Cmds menu | 0x1DDC-0x1ECE | $28:9DDC-$28:9ECE | 0x141DDC-0x141ECE | 243 |
| `0x7B` | Field Cmds: Item Rwd | 0x1ECF-0x1F1B | $28:9ECF-$28:9F1B | 0x141ECF-0x141F1B | 77 |
| `0x7C` | Field Cmds: Gold Rwd | 0x1F1C-0x1F68 | $28:9F1C-$28:9F68 | 0x141F1C-0x141F68 | 77 |
| `0x7D` | Field Cmds: Audio | 0x1F69-0x1FB5 | $28:9F69-$28:9FB5 | 0x141F69-0x141FB5 | 77 |
| `0x7E` | Field Cmds: Battles | 0x1FB6-0x2002 | $28:9FB6-$28:A002 | 0x141FB6-0x142002 | 77 |
| `0x7F` | Field Cmds: Screen FX | 0x2003-0x204F | $28:A003-$28:A04F | 0x142003-0x14204F | 77 |
| `0x80` | Field Cmds: World Map | 0x2050-0x209C | $28:A050-$28:A09C | 0x142050-0x14209C | 77 |
| `0x81` | Field Cmds: City Ovl | 0x209D-0x20EC | $28:A09D-$28:A0EC | 0x14209D-0x1420EC | 80 |
| `0x82` | Field Cmds: Reward Flags | 0x20ED-0x213C | $28:A0ED-$28:A13C | 0x1420ED-0x14213C | 80 |
| `0x83` | Edit Money page | 0x213D-0x218A | $28:A13D-$28:A18A | 0x14213D-0x14218A | 78 |
| `0x84` | Field Cmds: Magic Shops | 0x218B-0x21D9 | $28:A18B-$28:A1D9 | 0x14218B-0x1421D9 | 79 |
| `0x85` | Edit Party page | 0x21DA-0x2228 | $28:A1DA-$28:A228 | 0x1421DA-0x142228 | 79 |
| `0x86` | Edit Magic page | 0x2229-0x2277 | $28:A229-$28:A277 | 0x142229-0x142277 | 79 |
| `0x87` | Toggles page | 0x2278-0x22C3 | $28:A278-$28:A2C3 | 0x142278-0x1422C3 | 76 |

### Toggles block (`$28:A2C4-$28:AB0F`, 2,124 bytes)

| Block offset | CPU | Bytes | Contents |
|---|---|---:|---|
| `0x0000-0x0002` | `$28:A2C4-$28:A2C6` | 3 | Entry JMP $28:A2C7 |
| `0x0003-0x068B` | `$28:A2C7-$28:A94F` | 1,673 | Walk Thru Walls / Symbol Aggro screen (NORMAL/PASSIVE/HUNT/FRIENDLY, SYS 0x09 mode 0x08) with local text/overlay/input helpers; state `$7F:E850-$7F:E853` |
| `0x068C-0x06C5` | `$28:A950-$28:A989` | 58 | Walk hook stub for `$01:8D71` (`$28:A950`) |
| `0x06C6-0x075D` | `$28:A98A-$28:AA21` | 152 | Symbol hook stub for `$01:C797` (`$28:A98A`) |
| `0x075E-0x084B` | `$28:AA22-$28:AB0F` | 238 | Event hook stub for `$01:C1AD` (`$28:AA22`) |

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

### World Unlocks code (`$28:AC00-$28:BE96`, 4,759 bytes)

| Block offset | CPU | Bytes | Contents |
|---|---|---:|---|
| `0x0000-0x1296` | `$28:AC00-$28:BE96` | 4,759 | SYS 0x0E World Map setup page (region/entry labels, counts, locked/empty/bad-entry guards), World Unlocks region/area bitfield editor, mode-filtered safe/all/none preset screen, and bank-$28 text/overlay/input helpers |

### World Unlocks data (`$28:C800-$28:D298`, 2,713 bytes)

| Block offset | CPU | Bytes | Contents |
|---|---|---:|---|
| `0x0000-0x001F` | `$28:C800-$28:C81F` | 32 | 16 region name pointers (offsets relative to World Unlocks data) |
| `0x0020-0x003F` | `$28:C820-$28:C83F` | 32 | 16 region warning pointers (0 = none) |
| `0x0040-0x004F` | `$28:C840-$28:C84F` | 16 | Town record counts for regions 0-15 |
| `0x0050-0x024F` | `$28:C850-$28:CA4F` | 512 | 16 x 8 town records: flag nibble, mask, 16-bit name pointer |
| `0x0250-0x02EF` | `$28:CA50-$28:CAEF` | 160 | 80 area-bit name pointers (10 bytes x 8 bits) |
| `0x02F0-0x038F` | `$28:CAF0-$28:CB8F` | 160 | 80 area-bit warning pointers (0 = none) |
| `0x0390-0x0395` | `$28:CB90-$28:CB95` | 6 | Safe/all/none region preset words ($FB1F/$FF1F/$0000) |
| `0x0396-0x03B3` | `$28:CB96-$28:CBB3` | 30 | Safe/all/none area preset byte sets (10 bytes each) |
| `0x03B4-0x03BF` | `$28:CBB4-$28:CBBF` | 12 | Six preset name pointers |
| `0x03C0-0x03C7` | `$28:CBC0-$28:CBC7` | 8 | Bit masks 1,2,4,8,16,32,64,128 |
| `0x03C8-0x0A98` | `$28:CBC8-$28:D298` | 1,745 | Interned $FF-terminated glyph string pool |

### Battle Rank screen (`$28:D300-$28:E178`, 3,705 bytes)

| Block offset | CPU | Bytes | Contents |
|---|---|---:|---|
| `0x0000-0x0E78` | `$28:D300-$28:E178` | 3,705 | SYS 0x09 mode 0x09 Battle Rank editor (four decimal digits for $7E:1125-$7E:1126 clamped to 0-9998), stage/tier readouts, X safe world check through event script $16, Y world-state reset rebuilding $7E:10BD-$10EC from the $1C:F0A0 records, A save / B cancel, and bank-$28 text/overlay/input helpers |

### Audio track metadata (`$28:E200-$28:E639`, 1,082 bytes)

| Block offset | CPU | Bytes | Contents |
|---|---|---:|---|
| `0x0000-0x00E0` | `$28:E200-$28:E2E0` | 225 | 45 x 5-byte entries for $0B00-$0B2C (album-track byte 0=none, LE16 line 1 pointer, LE16 line 2 pointer) |
| `0x00E1-0x0439` | `$28:E2E1-$28:E639` | 857 | Interned $FF-terminated glyph title pool (up to 26 glyphs per line, two lines per track) |

### FRIENDLY talk quotes (`$28:E63A-$28:F0CC`, 2,707 bytes)

| Block offset | CPU | Bytes | Contents |
|---|---|---:|---|
| `0x0000-0x05FF` | `$28:E63A-$28:EC39` | 1,536 | 1,536-byte sprite-class lookup table indexed by tilesetOffset + block*2 + alt (32 object sets x 24 blocks x 2; byte = stream id 0x88 + sprite-class index 0-32, fallback 0xA9) |
| `0x0600-0x0624` | `$28:EC3A-$28:EC5E` | 37 | Stream `0x88` (Frozen Body): FROZEN STILL AND CALM / WE HARM NO ONE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x0625-0x0647` | `$28:EC5F-$28:EC81` | 35 | Stream `0x89` (Town guard): THE WATCH STAYS CALM / PASS IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x0648-0x0667` | `$28:EC82-$28:ECA1` | 32 | Stream `0x8A` (Water temple acolyte): THE WATER IS CALM / PASS IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x0668-0x068A` | `$28:ECA2-$28:ECC4` | 35 | Stream `0x8B` (Dark-haired townsman): WE MEAN YOU NO HARM / WALK ON FRIEND (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x068B-0x06AE` | `$28:ECC5-$28:ECE8` | 36 | Stream `0x8C` (Brown-haired woman): A QUIET NOD HELLO / WE WISH YOU PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x06AF-0x06CC` | `$28:ECE9-$28:ED06` | 30 | Stream `0x8D` (Curly-haired townsman): NO CAUSE FOR FEAR / GO IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x06CD-0x06ED` | `$28:ED07-$28:ED27` | 33 | Stream `0x8E` (Imperial soldier): WE HOLD OUR BLADES / PASS UNHARMED (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x06EE-0x0710` | `$28:ED28-$28:ED4A` | 35 | Stream `0x8F` (Sailor): THE CREW STANDS DOWN / SAIL IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x0711-0x0731` | `$28:ED4B-$28:ED6B` | 33 | Stream `0x90` (Blonde woman): A GENTLE WAVE HELLO / SAFE TRAVELS (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x0732-0x0751` | `$28:ED6C-$28:ED8B` | 32 | Stream `0x91` (Woman in red): SHE SMILES IN PEACE / PASS SAFELY (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x0752-0x0775` | `$28:ED8C-$28:EDAF` | 36 | Stream `0x92` (Saruin priest): THE OLD FAITH RESTS / WE MEAN NO HARM (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x0776-0x0798` | `$28:EDB0-$28:EDD2` | 35 | Stream `0x93` (Pirate): WE PIRATES HOLD FIRE / PASS IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x0799-0x07B7` | `$28:EDD3-$28:EDF1` | 31 | Stream `0x94` (Amorphous slime): WE ARE JUST OOZE / PASS IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x07B8-0x07D9` | `$28:EDF2-$28:EE13` | 34 | Stream `0x95` (Skeleton): DRY BONES GREET YOU / PASS IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x07DA-0x07F8` | `$28:EE14-$28:EE32` | 31 | Stream `0x96` (Winged): WINGS FOLD IN PEACE / PASS BELOW (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x07F9-0x081C` | `$28:EE33-$28:EE56` | 36 | Stream `0x97` (Zombie): THE DEAD MEAN NO HARM / SHUFFLE ON BY (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x081D-0x083D` | `$28:EE57-$28:EE77` | 33 | Stream `0x98` (Ogre): THE OGRE STEPS ASIDE / GO IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x083E-0x085F` | `$28:EE78-$28:EE99` | 34 | Stream `0x99` (Beast): A GENTLE BEAST NODS / PASS IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x0860-0x0881` | `$28:EE9A-$28:EEBB` | 34 | Stream `0x9A` (Demon): DEMONS KEEP A TRUCE / PASS IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x0882-0x08A4` | `$28:EEBC-$28:EEDE` | 35 | Stream `0x9B` (Fish): THE FISH LEAPS HELLO / WADE IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x08A5-0x08C5` | `$28:EEDF-$28:EEFF` | 33 | Stream `0x9C` (Insect): THE SWARM MEANS PEACE / PASS ON BY (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x08C6-0x08E6` | `$28:EF00-$28:EF20` | 33 | Stream `0x9D` (Lizard): THE LIZARD NODS HELLO / PASS ON BY (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x08E7-0x0909` | `$28:EF21-$28:EF43` | 35 | Stream `0x9E` (Aquatic): THE TIDE IS FRIENDLY / WADE IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x090A-0x092C` | `$28:EF44-$28:EF66` | 35 | Stream `0x9F` (Plant): A FLOWER SWAYS HELLO / GROW IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x092D-0x0950` | `$28:EF67-$28:EF8A` | 36 | Stream `0xA0` (Fairy): A FAIRY SHOWERS PEACE / PASS IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x0951-0x0979` | `$28:EF8B-$28:EFB3` | 41 | Stream `0xA1` (Cat): THE CAT BLINKS SLOWLY / THEN LETS YOU PASS (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x097A-0x099D` | `$28:EFB4-$28:EFD7` | 36 | Stream `0xA2` (Imperial ship): THE GREAT SHIP PASSES / SAIL IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x099E-0x09C1` | `$28:EFD8-$28:EFFB` | 36 | Stream `0xA3` (Pirate ship): THE PIRATE SHIP WAITS / SAIL IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x09C2-0x09E5` | `$28:EFFC-$28:F01F` | 36 | Stream `0xA4` (Brute): THE BRUTE NODS AT YOU / PASS IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x09E6-0x0A06` | `$28:F020-$28:F040` | 33 | Stream `0xA5` (Dragon): A DRAGON GRANTS PEACE / PASS BELOW (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x0A07-0x0A2A` | `$28:F041-$28:F064` | 36 | Stream `0xA6` (Giant): A GIANT STEPS SOFTLY / WALK ON FREELY (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x0A2B-0x0A4D` | `$28:F065-$28:F087` | 35 | Stream `0xA7` (Dinosaur): A GREAT BEAST GRAZES / PASS UNHARMED (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x0A4E-0x0A6F` | `$28:F088-$28:F0A9` | 34 | Stream `0xA8` (Horned giant): THE HORNED ONE BOWS / PASS IN PEACE (two lines, TextCmd_HalfLine + TextCmd_End) |
| `0x0A70-0x0A92` | `$28:F0AA-$28:F0CC` | 35 | Stream `0xA9` (Unknown symbol): WE OFFER YOU PEACE / TRAVEL UNHARMED (two lines, TextCmd_HalfLine + TextCmd_End) |

### SYS handler (`$27:CA00-$27:F200`, 10,241 bytes)

| Handler offset | CPU | Bytes | Contents |
|---|---|---:|---|
| `0x0000-0x0076` | `$27:CA00-$27:CA76` | 119 | Dispatch, exit, and stack baseline |
| `0x0077-0x078A` | `$27:CA77-$27:D18A` | 1,812 | Shared helpers (stream reader, glyph/print, item names, reward flags, layer/DMA, input, nibbles) |
| `0x078B-0x0878` | `$27:D18B-$27:D278` | 238 | SYS 0x09 print helper and dispatch stubs (mode 04 fixed-width glyphs, mode 05 item-name lookup, mode 06 Edit Party, mode 07 Edit Magic, mode 08 Toggles, mode 09 Battle Rank, SYS 0x53/0x5A jump stubs) |
| `0x0879-0x09F9` | `$27:D279-$27:D3F9` | 385 | Map Warp preview helpers (lookup, area/scene/coords/Sub Map print) |
| `0x09FA-0x0C35` | `$27:D3FA-$27:D635` | 572 | Map Warp overlay drawing |
| `0x0C36-0x0D4F` | `$27:D636-$27:D74F` | 282 | SYS 0x08 Map Warp three-digit selector |
| `0x0D50-0x0F70` | `$27:D750-$27:D970` | 545 | Edit Items overlay drawing |
| `0x0F71-0x10E1` | `$27:D971-$27:DAE1` | 369 | SYS 0x0A Edit Items slot editor |
| `0x10E2-0x18FD` | `$27:DAE2-$27:E2FD` | 2,076 | Field Cmds overlays (Item/Gold Rwd, Audio, Battles, Magic Shops) |
| `0x18FE-0x1A56` | `$27:E2FE-$27:E456` | 345 | SYS 0x0C Field Cmds editor loop |
| `0x1A57-0x2080` | `$27:E457-$27:EA80` | 1,578 | City Overlay overlay and classifier helpers |
| `0x2081-0x2232` | `$27:EA81-$27:EC32` | 434 | Screen FX overlay drawing and helpers |
| `0x2233-0x22D3` | `$27:EC33-$27:ECD3` | 161 | SYS 0x0D screen-effect selector |
| `0x22D4-0x22D7` | `$27:ECD4-$27:ECD7` | 4 | SYS 0x0E dispatch JML to World Map / World Unlocks at $28:AC00 |
| `0x22D8-0x2399` | `$27:ECD8-$27:ED99` | 194 | SYS 0x0F city-overlay low-byte editor |
| `0x239A-0x25B7` | `$27:ED9A-$27:EFB7` | 542 | Reward Flags overlay drawing |
| `0x25B8-0x26AD` | `$27:EFB8-$27:F0AD` | 246 | SYS 0x20 reward-flag overview |
| `0x26AE-0x26B0` | `$27:F0AE-$27:F0B0` | 3 | SYS 0x0B no-op return |
| `0x26B1-0x2777` | `$27:F0B1-$27:F177` | 199 | Audio track metadata helpers (entry lookup, title string/line print, album/title readout) |
| `0x2778-0x2800` | `$27:F178-$27:F200` | 137 | SYS 0x20 packed glyph string pool |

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
| `$01:8D71` | 8 | `PartyStepCheck` hook: `JML $28:A950` + 4 `NOP` (Toggles walk stub) |
| `$01:C797` | 4 | `NpcPath_Random` hook: `JML $28:A98A` (Toggles symbol stub) |
| `$01:C1AD` | 4 | `FieldEventStart` hook: `JML $28:AA22` (Toggles event stub) |
| `$20:84A3` | 1 | Boundary reader bank byte changed `$28` -> `$27` |
| `$20:84A9` | 1 | Boundary reader bank byte changed `$28` -> `$27` |
| `$20:84C3` | 1 | Boundary reader bank byte changed `$28` -> `$27` |
| `$20:84CA` | 1 | Boundary reader bank byte changed `$28` -> `$27` |
| `$27:CA00` SYS `0x53` dispatch | 4 | `JML $27:8200` (Edit Money editor) |
| `$27:CA00` SYS `0x09 mode 0x07` dispatch | 4 | `JML $27:895C` (Edit Magic editor) |
| `$27:CA00` SYS `0x5A` dispatch | 4 | `JML $27:9400` (Magic-shop preview) |
| `$27:CA00` SYS `0x09 mode 0x06` dispatch | 4 | `JML $27:970F` (Edit Party editor) |
| `$27:CA00` SYS `0x09 mode 0x08` dispatch | 4 | `JML $28:A2C4` (Toggles block) |
| `$27:CA00` SYS `0x09 mode 0x09` dispatch | 4 | `JML $28:D300` (Battle Rank screen) |
| `$27:CA00` SYS `0x0E` dispatch | 4 | `JML $28:AC00` (World Unlocks code) |

## Placement notes

- Bank `$27` free gaps are fragmented. The largest is 538 bytes after the Field preview data to the bank end;
  the second largest is 511 bytes between the the SYS handler and the the Field preview data. New blocks in bank `$27` must fit
  one of the listed gaps or move an existing block.
- Bank `$28` has 5 free regions totaling 6,778 bytes: 240 bytes `$28:AB10-$28:ABFF` (between the Toggles block and the World Unlocks code), 2,409 bytes `$28:BE97-$28:C7FF` (between the World Unlocks code and the World Unlocks data), 103 bytes `$28:D299-$28:D2FF` (between the World Unlocks data and the Battle Rank screen), 135 bytes `$28:E179-$28:E1FF` (between the Battle Rank screen and the Audio track metadata) and 3,891 bytes `$28:F0CD-$28:FFFF` (after the FRIENDLY talk quotes to bank end).
  Stream IDs `0x6B-0x87` live in the main stream payloads at `$28:8F87` and IDs `0x88-0xA9` in the FRIENDLY talk quote block;
  stream IDs beyond that would need a larger boundary table and space in the free tail;
  the largest free area is the 3,891-byte tail from `$28:F0CD` to `$28:FFFF`.
- The 40 bytes at `$28:80D8-$28:80FF` are non-`$FF` base data in the pinned EN
  ROM. They are not boundary words or stream payloads and are not free space.
- The base bank-`$28` boundary table at `$28:8000-$28:80D7` remains in the ROM;
  debug-en readers use the copy at `$27:8000-$27:8155` instead.


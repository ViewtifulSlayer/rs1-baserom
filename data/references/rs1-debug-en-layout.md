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
| `$27` | 32,768 | 30,765 | 0 | 2,003 | 836 bytes (`$27:F0BC-$27:F3FF`) |
| `$28` | 32,768 | 14,182 | 3,975 | 14,611 | 11,623 bytes (`$28:D299-$28:FFFF`) |
| **Total** | **65,536** | **44,947** | **3,975** | **16,614** | |

Bank `$27` is completely `$FF` in the base EN ROM, so all of its non-free
regions are debug-en allocations. Bank `$28` also holds the untouched base
stream boundary words and base stream payloads.

## Bank `$27` sequential map

| Bank offset | CPU | File | Bytes | Kind | Contents |
|---|---|---:|---:|---|---|
| 0x0000-0x0111 | $27:8000-$27:8111 | 0x138000-0x138111 | 274 | debug-en | **Stream boundary table** (`debug-en.stream-table`): 137 words (0x00-0x88); words 0x00-0x6A copied from base EN, 0x6B-0x87 debug streams, 0x88 end word |
| 0x0112-0x01FF | $27:8112-$27:81FF | 0x138112-0x1381FF | 238 | debug-en | **Edit Magic strings** (`debug-en.magic-editor-strings`): Packed glyph strings for the Edit Magic editor plus ten 8-byte school names |
| 0x0200-0x095B | $27:8200-$27:895B | 0x138200-0x13895B | 1,884 | debug-en | **Edit Money editor** (`debug-en.money-editor`): SYS 0x53 7-digit gold/jewel editor; entry JMP $27:8541 at +0x000 |
| 0x095C-0x0FEC | $27:895C-$27:8FEC | 0x13895C-0x138FEC | 1,681 | debug-en | **Edit Magic editor** (`debug-en.magic-editor`): SYS 0x09 mode 0x07 roster/school/spell editor; entry JMP $27:895F at +0x000 |
| 0x0FED-0x0FFF | $27:8FED-$27:8FFF | 0x138FED-0x138FFF | 19 | FREE | Erased-space gap (all `$FF` in base ROM) |
| 0x1000-0x12E1 | $27:9000-$27:92E1 | 0x139000-0x1392E1 | 738 | debug-en | **Trigger stub** (`debug-en.trigger-stub`): L+R+Start trigger, stream runner, field reload, warp apply, world-picker result handling |
| 0x12E2-0x13FF | $27:92E2-$27:93FF | 0x1392E2-0x1393FF | 286 | FREE | Erased-space gap (all `$FF` in base ROM) |
| 0x1400-0x170E | $27:9400-$27:970E | 0x139400-0x13970E | 783 | debug-en | **Magic-shop preview** (`debug-en.magic-preview`): SYS 0x5A stock browser; entry JMP $27:964B at +0x000 |
| 0x170F-0x1F7F | $27:970F-$27:9F7F | 0x13970F-0x139F7F | 2,161 | debug-en | **Edit Party editor** (`debug-en.party-editor`): SYS 0x09 mode 0x06 roster/stat editor; entry JMP $27:9712 at +0x000 |
| 0x1F80-0x1FFF | $27:9F80-$27:9FFF | 0x139F80-0x139FFF | 128 | FREE | Erased-space gap (all `$FF` in base ROM) |
| 0x2000-0x493B | $27:A000-$27:C93B | 0x13A000-0x13C93B | 10,556 | debug-en | **Gaia preview data** (`debug-en.gaia-preview`): Map Warp lookup data; internal layout below |
| 0x493C-0x49FF | $27:C93C-$27:C9FF | 0x13C93C-0x13C9FF | 196 | FREE | Erased-space gap (all `$FF` in base ROM) |
| 0x4A00-0x70BB | $27:CA00-$27:F0BB | 0x13CA00-0x13F0BB | 9,916 | debug-en | **SYS handler** (`debug-en.sys-handler`): Dispatch, shared helpers and SYS 0x08-0x20 screens; internal layout below |
| 0x70BC-0x73FF | $27:F0BC-$27:F3FF | 0x13F0BC-0x13F3FF | 836 | FREE | Erased-space gap (all `$FF` in base ROM) |
| 0x7400-0x7DE5 | $27:F400-$27:FDE5 | 0x13F400-0x13FDE5 | 2,534 | debug-en | **Field preview data** (`debug-en.field-preview`): Screen FX, event-battle, city-overlay and magic-shop tables; internal layout below |
| 0x7DE6-0x7FFF | $27:FDE6-$27:FFFF | 0x13FDE6-0x13FFFF | 538 | FREE | Erased-space gap (all `$FF` in base ROM) |

## Bank `$28` sequential map

| Bank offset | CPU | File | Bytes | Kind | Contents |
|---|---|---:|---:|---|---|
| 0x0000-0x00D5 | $28:8000-$28:80D5 | 0x140000-0x1400D5 | 214 | base EN | Stream boundary words `0x00-0x6A` (107 words); copied unchanged into the bank `$27` table at `$27:8000-$27:80D5` |
| 0x00D6-0x00D7 | $28:80D6-$28:80D7 | 0x1400D6-0x1400D7 | 2 | base EN | Boundary word `0x6B` = `$0F87`: end of base streams / start of the former free tail |
| 0x00D8-0x00FF | $28:80D8-$28:80FF | 0x1400D8-0x1400FF | 40 | base EN | **Base header tail, 40 bytes non-`$FF`**; purpose not identified; not a boundary word or stream payload, untouched by debug-en, **not free** |
| 0x0100-0x0F86 | $28:8100-$28:8F86 | 0x140100-0x140F86 | 3,719 | base EN | Base EN system-stream payloads `0x00-0x6A` (107 streams, untouched) |
| 0x0F87-0x22B1 | $28:8F87-$28:A2B1 | 0x140F87-0x1422B1 | 4,907 | debug-en | **Stream payloads `0x6B-0x87`** (`debug-en.streams`, 29 streams; per-stream directory below) |
| 0x22B2-0x22FF | $28:A2B2-$28:A2FF | 0x1422B2-0x1422FF | 78 | FREE | Erased-space gap (all `$FF` in base ROM); 78 bytes |
| 0x2300-0x2A0A | $28:A300-$28:AA0A | 0x142300-0x142A0A | 1,803 | debug-en | **Toggles block** (`debug-en.toggles`): SYS 0x09 mode 0x08 Walk Thru Walls / Symbol Aggro screen and the $01 hook stubs; entry JMP $28:A303 at +0x000; internal layout below |
| 0x2A0B-0x2AFF | $28:AA0B-$28:AAFF | 0x142A0B-0x142AFF | 245 | FREE | Erased-space gap (all `$FF` in base ROM); 245 bytes |
| 0x2B00-0x3D96 | $28:AB00-$28:BD96 | 0x142B00-0x143D96 | 4,759 | debug-en | **World Unlocks code** (`debug-en.world-unlocks`): SYS 0x0E World Map setup page and World Unlocks editor; entry JMP to worldMapStart at +0x000; internal layout below |
| 0x3D97-0x47FF | $28:BD97-$28:C7FF | 0x143D97-0x1447FF | 2,665 | FREE | Erased-space gap (all `$FF` in base ROM); 2,665 bytes |
| 0x4800-0x5298 | $28:C800-$28:D298 | 0x144800-0x145298 | 2,713 | debug-en | **World Unlocks data** (`debug-en.world-data`): Region/area names, town records, preset values, warnings and glyph string pool; internal layout below |
| 0x5299-0x7FFF | $28:D299-$28:FFFF | 0x145299-0x147FFF | 11,623 | FREE | Erased-space tail (all `$FF` in base ROM); 11,623 bytes |

## Free regions

| CPU | File | Bytes | Position |
|---|---|---:|---|
| `$27:8FED-$27:8FFF` | 0x138FED-0x138FFF | 19 | Between Edit Magic editor and Trigger stub |
| `$27:92E2-$27:93FF` | 0x1392E2-0x1393FF | 286 | Between Trigger stub and Magic-shop preview |
| `$27:9F80-$27:9FFF` | 0x139F80-0x139FFF | 128 | Between Edit Party editor and Gaia preview data |
| `$27:C93C-$27:C9FF` | 0x13C93C-0x13C9FF | 196 | Between Gaia preview data and SYS handler |
| `$27:F0BC-$27:F3FF` | 0x13F0BC-0x13F3FF | 836 | Between SYS handler and Field preview data |
| `$27:FDE6-$27:FFFF` | 0x13FDE6-0x13FFFF | 538 | After Field preview data to bank end |
| `$28:A2B2-$28:A2FF` | 0x1422B2-0x1422FF | 78 | Between the Stream payloads and the Toggles block |
| `$28:AA0B-$28:AAFF` | 0x142A0B-0x142AFF | 245 | Between the Toggles block and the World Unlocks code |
| `$28:BD97-$28:C7FF` | 0x143D97-0x1447FF | 2,665 | Between the World Unlocks code and the World Unlocks data |
| `$28:D299-$28:FFFF` | 0x145299-0x147FFF | 11,623 | After the World Unlocks data to bank end |

- Bank `$27` free subtotal: **2,003 bytes** across 6 gaps; largest contiguous gap is **836 bytes** (`$27:F0BC-$27:F3FF`, between SYS handler and Field preview data).
- Bank `$28` free subtotal: **14,611 bytes** across 4 gaps; largest contiguous gap is **11,623 bytes** (`$28:D299-$28:FFFF`, after the World Unlocks data to bank end).
- Combined free subtotal: **16,614 bytes** (~16.2 KiB).
- The 40 bytes at `$28:80D8-$28:80FF` are **not** included in free space.

## Internal layouts

### Bank `$27` stream boundary table (`$27:8000-$27:8111`, 274 bytes)

| Block offset | CPU | Bytes | Contents |
|---|---|---:|---|
| `0x0000-0x00D5` | `$27:8000-$27:80D5` | 214 | Words `0x00-0x6A`: base EN stream boundaries, copied unchanged |
| `0x00D6-0x010F` | `$27:80D6-$27:810F` | 58 | Words `0x6B-0x87`: 29 debug-en stream starts |
| `0x0110-0x0111` | `$27:8110-$27:8111` | 2 | Word `0x88` = `$22B2`: end of debug-en stream payloads |

The table is 137 little-endian 16-bit words `0x00-0x88` (274 bytes).
The four bank-byte patches at `$20:84A3`, `$20:84A9`, `$20:84C3` and `$20:84CA`
redirect the boundary readers from bank `$28` to this table in bank `$27`.

### Debug-en stream payloads (`$28:8F87-$28:A2B1`, 4,907 bytes)

| Stream ID | Contents | Bank offset | CPU | File | Bytes |
|---|---|---:|---|---|---:|
| `0x6B` | Top page | 0x0F87-0x1060 | $28:8F87-$28:9060 | 0x140F87-0x141060 | 218 |
| `0x6C` | Exit stream | 0x1061-0x1062 | $28:9061-$28:9062 | 0x141061-0x141062 | 2 |
| `0x6D` | Map Warp three-digit selector | 0x1063-0x10AC | $28:9063-$28:90AC | 0x141063-0x1410AC | 74 |
| `0x6E` | Placeholder page | 0x10AD-0x1100 | $28:90AD-$28:9100 | 0x1410AD-0x141100 | 84 |
| `0x6F` | Edit Items page 1 | 0x1101-0x1235 | $28:9101-$28:9235 | 0x141101-0x141235 | 309 |
| `0x70` | Edit Items page 2 | 0x1236-0x136A | $28:9236-$28:936A | 0x141236-0x14136A | 309 |
| `0x71` | Edit Items page 3 | 0x136B-0x149F | $28:936B-$28:949F | 0x14136B-0x14149F | 309 |
| `0x72` | Edit Items page 4 | 0x14A0-0x15D4 | $28:94A0-$28:95D4 | 0x1414A0-0x1415D4 | 309 |
| `0x73` | Edit Items page 5 | 0x15D5-0x1709 | $28:95D5-$28:9709 | 0x1415D5-0x141709 | 309 |
| `0x74` | Edit Items page 6 | 0x170A-0x183E | $28:970A-$28:983E | 0x14170A-0x14183E | 309 |
| `0x75` | Edit Items page 7 | 0x183F-0x1973 | $28:983F-$28:9973 | 0x14183F-0x141973 | 309 |
| `0x76` | Edit Items page 8 | 0x1974-0x1AA8 | $28:9974-$28:9AA8 | 0x141974-0x141AA8 | 309 |
| `0x77` | Edit Items page 9 | 0x1AA9-0x1BDD | $28:9AA9-$28:9BDD | 0x141AA9-0x141BDD | 309 |
| `0x78` | Edit Items page 10 | 0x1BDE-0x1D13 | $28:9BDE-$28:9D13 | 0x141BDE-0x141D13 | 310 |
| `0x79` | Edit Items page 11 | 0x1D14-0x1DC9 | $28:9D14-$28:9DC9 | 0x141D14-0x141DC9 | 182 |
| `0x7A` | Field Cmds menu | 0x1DCA-0x1EBC | $28:9DCA-$28:9EBC | 0x141DCA-0x141EBC | 243 |
| `0x7B` | Field Cmds: Item Rwd | 0x1EBD-0x1F09 | $28:9EBD-$28:9F09 | 0x141EBD-0x141F09 | 77 |
| `0x7C` | Field Cmds: Gold Rwd | 0x1F0A-0x1F56 | $28:9F0A-$28:9F56 | 0x141F0A-0x141F56 | 77 |
| `0x7D` | Field Cmds: Audio | 0x1F57-0x1FA3 | $28:9F57-$28:9FA3 | 0x141F57-0x141FA3 | 77 |
| `0x7E` | Field Cmds: Battles | 0x1FA4-0x1FF0 | $28:9FA4-$28:9FF0 | 0x141FA4-0x141FF0 | 77 |
| `0x7F` | Field Cmds: Screen FX | 0x1FF1-0x203D | $28:9FF1-$28:A03D | 0x141FF1-0x14203D | 77 |
| `0x80` | Field Cmds: World Map | 0x203E-0x208A | $28:A03E-$28:A08A | 0x14203E-0x14208A | 77 |
| `0x81` | Field Cmds: City Ovl | 0x208B-0x20DA | $28:A08B-$28:A0DA | 0x14208B-0x1420DA | 80 |
| `0x82` | Field Cmds: Reward Flags | 0x20DB-0x212A | $28:A0DB-$28:A12A | 0x1420DB-0x14212A | 80 |
| `0x83` | Edit Money page | 0x212B-0x2178 | $28:A12B-$28:A178 | 0x14212B-0x142178 | 78 |
| `0x84` | Field Cmds: Magic Shops | 0x2179-0x21C7 | $28:A179-$28:A1C7 | 0x142179-0x1421C7 | 79 |
| `0x85` | Edit Party page | 0x21C8-0x2216 | $28:A1C8-$28:A216 | 0x1421C8-0x142216 | 79 |
| `0x86` | Edit Magic page | 0x2217-0x2265 | $28:A217-$28:A265 | 0x142217-0x142265 | 79 |
| `0x87` | Toggles page | 0x2266-0x22B1 | $28:A266-$28:A2B1 | 0x142266-0x1422B1 | 76 |

### Toggles block (`$28:A300-$28:AA0A`, 1,803 bytes)

| Block offset | CPU | Bytes | Contents |
|---|---|---:|---|
| `0x0000-0x0002` | `$28:A300-$28:A302` | 3 | Entry JMP $28:A303 |
| `0x0003-0x065D` | `$28:A303-$28:A95D` | 1,627 | Walk Thru Walls / Symbol Aggro screen (SYS 0x09 mode 0x08) with local text/overlay/input helpers; state `$7F:E850-$7F:E853` |
| `0x065E-0x0697` | `$28:A95E-$28:A997` | 58 | Walk hook stub for `$01:8D71` (`$28:A95E`) |
| `0x0698-0x070A` | `$28:A998-$28:AA0A` | 115 | Symbol hook stub for `$01:C797` (`$28:A998`) |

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

### World Unlocks code (`$28:AB00-$28:BD96`, 4,759 bytes)

| Block offset | CPU | Bytes | Contents |
|---|---|---:|---|
| `0x0000-0x1296` | `$28:AB00-$28:BD96` | 4,759 | SYS 0x0E World Map setup page (region/entry labels, counts, locked/empty/bad-entry guards), World Unlocks region/area bitfield editor, mode-filtered safe/all/none preset screen, and bank-$28 text/overlay/input helpers |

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

### SYS handler (`$27:CA00-$27:F0BB`, 9,916 bytes)

| Handler offset | CPU | Bytes | Contents |
|---|---|---:|---|
| `0x0000-0x0076` | `$27:CA00-$27:CA76` | 119 | Dispatch, exit, and stack baseline |
| `0x0077-0x078A` | `$27:CA77-$27:D18A` | 1,812 | Shared helpers (stream reader, glyph/print, item names, reward flags, layer/DMA, input, nibbles) |
| `0x078B-0x0870` | `$27:D18B-$27:D270` | 230 | SYS 0x09 print helper and dispatch stubs (mode 04 fixed-width glyphs, mode 05 item-name lookup, mode 06 Edit Party, mode 07 Edit Magic, mode 08 Toggles, SYS 0x53/0x5A jump stubs) |
| `0x0871-0x09F1` | `$27:D271-$27:D3F1` | 385 | Map Warp preview helpers (lookup, area/scene/coords/Sub Map print) |
| `0x09F2-0x0C2D` | `$27:D3F2-$27:D62D` | 572 | Map Warp overlay drawing |
| `0x0C2E-0x0D47` | `$27:D62E-$27:D747` | 282 | SYS 0x08 Map Warp three-digit selector |
| `0x0D48-0x0F68` | `$27:D748-$27:D968` | 545 | Edit Items overlay drawing |
| `0x0F69-0x10D9` | `$27:D969-$27:DAD9` | 369 | SYS 0x0A Edit Items slot editor |
| `0x10DA-0x187F` | `$27:DADA-$27:E27F` | 1,958 | Field Cmds overlays (Item/Gold Rwd, Audio, Battles, Magic Shops) |
| `0x1880-0x19D8` | `$27:E280-$27:E3D8` | 345 | SYS 0x0C Field Cmds editor loop |
| `0x19D9-0x2002` | `$27:E3D9-$27:EA02` | 1,578 | City Overlay overlay and classifier helpers |
| `0x2003-0x21B4` | `$27:EA03-$27:EBB4` | 434 | Screen FX overlay drawing and helpers |
| `0x21B5-0x2255` | `$27:EBB5-$27:EC55` | 161 | SYS 0x0D screen-effect selector |
| `0x2256-0x2259` | `$27:EC56-$27:EC59` | 4 | SYS 0x0E dispatch JML to World Map / World Unlocks at $28:AB00 |
| `0x225A-0x231B` | `$27:EC5A-$27:ED1B` | 194 | SYS 0x0F city-overlay low-byte editor |
| `0x231C-0x2539` | `$27:ED1C-$27:EF39` | 542 | Reward Flags overlay drawing |
| `0x253A-0x262F` | `$27:EF3A-$27:F02F` | 246 | SYS 0x20 reward-flag overview |
| `0x2630-0x2632` | `$27:F030-$27:F032` | 3 | SYS 0x0B no-op return |
| `0x2633-0x26BB` | `$27:F033-$27:F0BB` | 137 | SYS 0x20 packed glyph string pool |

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
| `$01:8D71` | 8 | `PartyStepCheck` hook: `JML $28:A95E` + 4 `NOP` (Toggles walk stub) |
| `$01:C797` | 4 | `NpcPath_Random` hook: `JML $28:A998` (Toggles symbol stub) |
| `$20:84A3` | 1 | Boundary reader bank byte changed `$28` -> `$27` |
| `$20:84A9` | 1 | Boundary reader bank byte changed `$28` -> `$27` |
| `$20:84C3` | 1 | Boundary reader bank byte changed `$28` -> `$27` |
| `$20:84CA` | 1 | Boundary reader bank byte changed `$28` -> `$27` |
| `$27:CA00` SYS `0x53` dispatch | 4 | `JML $27:8200` (Edit Money editor) |
| `$27:CA00` SYS `0x09 mode 0x07` dispatch | 4 | `JML $27:895C` (Edit Magic editor) |
| `$27:CA00` SYS `0x5A` dispatch | 4 | `JML $27:9400` (Magic-shop preview) |
| `$27:CA00` SYS `0x09 mode 0x06` dispatch | 4 | `JML $27:970F` (Edit Party editor) |
| `$27:CA00` SYS `0x09 mode 0x08` dispatch | 4 | `JML $28:A300` (Toggles block) |
| `$27:CA00` SYS `0x0E` dispatch | 4 | `JML $28:AB00` (World Unlocks code) |

## Placement notes

- Bank `$27` free gaps are fragmented. The largest is 836 bytes between the the SYS handler and the the Field preview data;
  the second largest is 538 bytes after the Field preview data to the bank end. New blocks in bank `$27` must fit
  one of the listed gaps or move an existing block.
- Bank `$28` has 4 free regions totaling 14,611 bytes: 78 bytes `$28:A2B2-$28:A2FF` (between the Stream payloads and the Toggles block), 245 bytes `$28:AA0B-$28:AAFF` (between the Toggles block and the World Unlocks code), 2,665 bytes `$28:BD97-$28:C7FF` (between the World Unlocks code and the World Unlocks data) and 11,623 bytes `$28:D299-$28:FFFF` (after the World Unlocks data to bank end).
  Stream IDs beyond `0x87` would start at `$28:A2B2` in the 78-byte gap before the Toggles block at `$28:A300`;
  the largest free area is the 11,623-byte tail from `$28:D299` to `$28:FFFF`.
- The 40 bytes at `$28:80D8-$28:80FF` are non-`$FF` base data in the pinned EN
  ROM. They are not boundary words or stream payloads and are not free space.
- The base bank-`$28` boundary table at `$28:8000-$28:80D7` remains in the ROM;
  debug-en readers use the copy at `$27:8000-$27:8111` instead.


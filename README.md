# Romancing SaGa 1 Baserom

![IMAGE](https://i.ibb.co/mV3xY3bh/RS-Baserom.png)

[![check](https://github.com/ViewtifulSlayer/rs1-baserom/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/ViewtifulSlayer/rs1-baserom/actions/workflows/check.yml) [![EN dump guard](https://github.com/ViewtifulSlayer/rs1-baserom/actions/workflows/en-dump-guard.yml/badge.svg?branch=main)](https://github.com/ViewtifulSlayer/rs1-baserom/actions/workflows/en-dump-guard.yml)
[![Github Sponsors](https://img.shields.io/badge/GitHub%20Sponsors-30363D?&logo=GitHub-Sponsors&logoColor=EA4AAA)](https://github.com/sponsors/ViewtifulSlayer/)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/ViewtifulSlayer)

Romancing SaGa (Super Famicom) base-ROM workspace: a five-tier extraction, rebuild, restoration and expansion toolchain.

- Canonical targets: clean Japanese v1.1 and the English-patched expanded Rev 1. Both are equal build targets; neither is a byte source for the other.
- The native pipeline has no runtime dependencies and supports Node 20 or newer. The optional Gaia engine uses `@gaialabs/core` 1.0.17 and requires Node 24 or newer.
- ROM images are never committed, downloaded or redistributed.

The full procedure is in [RUNBOOK.md](RUNBOOK.md). A human-readable overview, generated from the same maps, lives in [`docs/`](docs/); enable GitHub Pages from `/docs` on `main` to publish it at [viewtifulslayer.github.io/rs1-baserom](https://viewtifulslayer.github.io/rs1-baserom/).

## Save editors

Two standalone editors for Romancing SaGa (SFC) `.srm` save files ship with each GitHub Release:

| File | Editor |
|---|---|
| `Rs1SaveEditor-<version>-win-x64.exe` | Native Windows desktop editor (.NET 10 WinForms, self-contained single exe, no .NET install required) |
| `rs1-save-editor-<version>-win-x64.exe` | Portable Node editor: loopback web UI plus the batch `inspect`, `patch` and `copy` CLI commands |

Download them from the [latest release](https://github.com/ViewtifulSlayer/rs1-baserom/releases/latest); each release also includes `SHA256SUMS.txt`. Both are Windows x64 and unsigned, so SmartScreen may warn on first launch.

They open and write `.srm` files only: no ROM is read or required, and `.mss` savestates are not edited.

**Japanese and English saves.** Both editors work with Japanese (original v1.1) and English-patched (DDSTranslation v1.2 expanded Rev 1) `.srm` saves. JP and EN saves share the same packed three-slot format and checksum, and the test suites parse and round-trip real JP and EN saves byte-for-byte with both editors.

Labels use the bilingual tables where available: the 72-entry save-screen area table shows English and Japanese names in both editors, item/weapon/armor pickers search by English name, Japanese name or item ID, spell names carry their Japanese name as a tooltip in the Node editor, and the eight party name code bytes get a decoded Japanese glyph preview.

Slot editing itself is region-agnostic.

### What the editors can do

**Save slots.** Each `.srm` holds three `0xA00`-byte save slots.

- A slot is active when it has the `CD CD` marker at `+0x9FE`; inactive slots can be selected but not edited.
- On open, each active slot is checked against its stored checksum (`+0x9FC`, 16-bit LE word sum of `+0x000..+0x9FB`), and both editors show stored vs computed values.

**World.** Gold, jewels, active party member count (0-6), the field-map word (location) and the save-screen area label (display-only label id chosen from the 72-entry English/Japanese table).

- The 16 unlocked-region bits have checkboxes synchronized with the raw word, `None` / `Safe maps` / `All maps` presets, and labels for the Ligau aliases and the fake Ligau bit.
- The ten location/area condition bytes have per-bit checkboxes, a safe preset and warnings for bits that dispatch to broken or hidden behavior.
- The Node web editor also edits the six formation cells, map coordinates X/Y, event rank, message speed, facing, speed, the previous field-map word and coordinates, and the vehicle/travel block (current vehicle, vehicle companion, and four stored vehicle records).

**Party.** Six packed party records.

- For each member: character ID (0-59 from the 60-slot character table with class/role labels), eight name codes with a decoded Japanese glyph preview, HP / Max HP, WP / Max WP, eight attributes, seven armor slots and eight weapon slots with uses.
- Armor, weapon and inventory pickers search by English name, Japanese name or item ID, with a coarse category filter and a live match count.
- The Node web editor also reorders the party (member records and formation cells move together), copies a full packed member record onto another member, and edits the active member count in its Party tab (WinForms exposes the count in World basics).
- The WinForms Party tab shows the remaining packed record words (sex/hand, status, reserved, state gate, armor lead, armor aux) in a collapsible advanced section.

**Magic.** Five packed columns per member covering the ten elements in pairs: (Fire, Water), (Earth, Wind), (Light, Dark), (Evil, Spirit), (Sorcery, Mirage).

- Each column edits the active element, current level, max level and the spell mask.
- The eight verified spells of the active element are checkboxes (with `All` / `None`) kept synchronized with the numeric mask.

**Inventory.** 62 two-byte slots (item ID + quantity) with the searchable item picker; item ID `0xFF` (255) is the empty marker.

**Template Roster.** The 23 saved `0x44`-byte character template bodies at `slot+0x1C8..+0x7E3`, one per template id 0-22, hold each character's out-of-party state.

- Edit a template body (character ID, vitals, attributes, magic columns, armor, weapons and the packed record words).
- Copy a template body into a party member; the target keeps its name codes, formation cell and active count.

**Raw Bytes.** A read-only annotated hex view of the whole `0xA00`-byte slot: slot offset, length, hex bytes and a decoded annotation for each modeled and unmodeled field.

- The WinForms grid can copy cells to the clipboard.
- Unsaved edits are noted and appear after saving.

**Saving and safety.** Edits stay in memory until **Save changes**.

Every write:

- Recalculates the slot checksum.
- Rejects the save if the file changed on disk since it was opened.
- Writes a numbered backup next to the file (`save.srm.bak`, then `.bak.1`, `.bak.2`, ...) before writing.
- Atomically replaces the `.srm`; bytes outside the modeled fields are preserved exactly.

**Reload from disk** / **Reload** and **Revert** discard in-memory edits.

**Desktop and browser UI.** WinForms: a left rail with the file card, save slots and section navigation, card clusters with collapsible advanced/location sections, persisted light and dark themes, Open dialog, drag-and-drop, Reload, Revert and Save changes.

Node web editor: loopback-only UI (`127.0.0.1`), path entry with quick-pick of local saves, **Browse...** file input, drag-and-drop, an in-page destination prompt with a remembered folder when saving a picked or dropped file for the first time, Reload from disk, Revert, Copy slot (source to target), Save changes and a light/dark mode toggle.

### Batch CLI

The Node editor executable doubles as a scriptable CLI (from source: `node tools/save-editor/cli.mjs` or `npm run save-editor:cli -- --help`):

```bash
rs1-save-editor.exe --help
rs1-save-editor.exe inspect save.srm --slot 1 --json
rs1-save-editor.exe patch save.srm --slot 1 --set world.gold=9999 --set party[0].hp=500 --dry-run
rs1-save-editor.exe patch save.srm --slot 1 --model slot.json --json
rs1-save-editor.exe copy save.srm --from 1 --to 2 --overwrite
```

- `inspect <save.srm> [--slot 1-3] [--json]` validates slots and prints a readable summary or machine-readable JSON, with decoded area-name and field-map labels for active slots.
- `patch <save.srm> --slot 1-3 (--set <path>=<value> ... | --model <file|->)`
  - `--set` edits numeric leaf fields such as `world.gold`, `world.regionUnlocked`, `world.areaConditions[0]`, `party[0].hp`, `party[0].magic[0].mask`, `party[0].weapons[2].id` or `inventory[0].id`.
  - `--model` replaces the slot model from JSON (`--model -` reads stdin and accepts `inspect --slot N --json` output).
  - `--dry-run` validates and reports without writing.
  - `--expect-sha256 <hash>` rejects a changed file.
  - `--json` prints the result.
  - Writes use the same checksum, backup and atomic replace path as the UI.
- `copy <save.srm> --from 1-3 --to 1-3 [--overwrite]` copies one active slot onto another, preserving unmodeled bytes and recalculating the destination checksum; overwriting an active target needs `--overwrite`.

From a source checkout:

- `npm run save-editor` starts the web editor.
- `npm run save-editor:winforms:publish` builds `work/build/winforms/Rs1SaveEditor.exe`.
- `npm run save-editor:build-exe` builds `work/build/rs1-save-editor.exe` (needs the devDependencies).

The save-editor tests are `npm run test:save-editor`, `npm run save-editor:winforms:test` and `npm run test:save-editor-exe`; `npm run pre-release` runs them with the pipeline checks.

Full format and field notes are in [RUNBOOK.md](RUNBOOK.md) section 5.25.

## EN debug menu (development)

`debug-en` is an EN-only development preset that patches the expanded English-patched Rev 1 ROM with a Magic-style field debug menu. It is not part of any release preset, and a JP build is rejected before writing output.

```bash
# Check that modules/debug-en/module.json matches its generator
npm run debug-en:check

# Verify the bank $27/$28 layout map matches the module
npm run debug-en-layout:check

# Regenerate the layout map after changing block sizes or offsets
npm run debug-en-layout:write

# Regenerate the module patches after editing the generator
npm run debug-en:generate

# Build the patched EN ROM (requires roms/romancing-saga-en.sfc)
npm run build:debug-en
```

The build writes `work/build/en/en-debug-en.sfc`, `work/build/en/en-debug-en.ips` and `work/build/en/debug-en.report.json`; all are gitignored local outputs. `modules/debug-en/module.json` holds the raw module patch records and `tools/build-debug-menu-en.mjs` is the generator. The bank `$27`/`$28` layout map in [data/references/rs1-debug-en-layout.md](data/references/rs1-debug-en-layout.md) is generated from the module by `tools/build-debug-en-layout.mjs`; `npm run debug-en-layout:check` fails when block ranges or free gaps go stale. The IPS file is a standard diff against the pinned expanded EN Rev 1 ROM (1,572,864 bytes, CRC32 `BAAA8625`); apply it to that ROM with any IPS patcher. `npm run build:debug-en` passes `--ips`; add `--ips` to any `build` invocation to emit a patch next to its output.

**Controls.**

- **Open:** press **L + R + Start** in the field. Start alone still opens the normal field pause menu.
- **Top page:** Up/Down selects a row, A confirms and B returns to the field. The subtitle shows the current save-screen area name, and the portrait follows the character in roster slot 1 (whatever character id that slot holds).
- **Map Warp:** The thousands digit is fixed at `0`; Left/Right cycles the hundreds, tens and ones digits (starting on the 1s digit, highlighted red), and Up/Down changes the active digit (hundreds wraps 5-8; tens/ones wrap 0-F), keeping the word inside `$0500-$08FF`. The preview shows `AREA ID` (raw area byte plus literal record `+7` area name, regular digits), `SCENE` (Gaia scene key, thin read-only digits), `X`/`Y` entry coordinates from `$19:E800`, and the manual `SUB` label from the sidecar (`VOID` for `*unused*` rooms, `UNLABELED` when no label; non-normal rows show `X N/A  Y N/A`). A applies the new word and returns to the field; the warp invalidates the field visual cache so map palettes reload, and sets the previous-map record to a same-area `_01` hub (or restores the pre-warp copy for hub/sentinel targets) so real `$08FE`/`$08FF` exits do not bounce through earlier debug warps; B cancels and returns to the top page.
- **Edit Party:** Lists the six party records at `$7E:0000-$7E:02FF` (slot, stored 8-byte name, two-digit character ID, four-digit current/max HP); Up/Down wraps the six slots, A opens the selected slot editor and B returns to the top page. The slot editor edits character ID (0-59), current HP (0-999), max HP (0-999) and the eight saved stats (`STR VIT DEX AGI INT WIL COM CHA`, 0-99) in a two-column grid with the active field red; Left/Right cycles the fields, Up/Down wraps the value, A clamps HP to max and writes the record plus the live stat mirror (`+$1E..+$25`), and B discards the working copy; both return to the roster.
- **Edit Items:** Up/Down selects a slot or page row; A opens the selected inventory slot; B returns to the top page. There are 11 pages covering all 62 slots (six per page, two on page 11) in a 29-column box whose `SLOT ID QTY NAME` rows show the slot number, three-digit decimal ID, three-digit quantity, and the EN item name read from the base-ROM name table (`EMPTY` for ID 255 or an empty slot); Prev page and Next page wrap between page 1 and page 11, and Back returns to the top page.
- **Item slot editor:** Left/Right selects ID or QTY; Up/Down changes the value by 1; L decreases and R increases the value by 10; the overlay shows a live `NAME` line for the current ID; A saves the pair to the inventory slot and returns to the same item page; B cancels the edit and returns to the same page.
- **Edit Magic:** Lists the six party records at `$7E:0000-$7E:02FF` (slot, stored 8-byte name, two-digit character ID); Up/Down wraps the six slots, A opens the ten-school list and B returns to the top page. The school list pages five schools at a time (`PAGE 1/2` / `PAGE 2/2`, flipping automatically at school 4/5) and shows each school's current level (`+$26..+$2F`), max level (`+$30..+$39`) and learned-spell mask (`+$3A..+$43`) as `CUR/MAX MASK`; Up/Down wraps the ten schools and A opens the school editor. The editor edits current level and max level (0-255 wrapping) and the eight learned-spell bits (bit 0 = first spell through bit 7 = eighth spell) in a two-page field grid; Left/Right wraps fields 0-9, Up/Down adjusts a level or toggles the selected spell bit, A writes current level, max level and mask to the record and returns to the school list, and B discards the working copy and returns to the school list. Working bytes live at `$7F:E840-$7F:E845`.
- **Edit Money:** Edits the live gold and jewel counters (`$7E:1006-$1007` and `$7E:1008`) through a seven-digit selector (`GOLD 0000-9999`, `JEWELS 000-255`) starting on the gold 1s digit. Left/Right wraps across the digits, Up/Down cycles the active digit (the active digit is red), and jewel digit ranges keep the value inside 0-255. A saves the recomputed counters and returns to the top page; B cancels without writing and returns to the top page.
- **Field Cmds:** Up/Down selects Item Rwd (`09xx`), Gold Rwd (`0Axx`), Reward Flags, Audio (`0Bxx`), City Ovl (`0Cxx`), Magic Shops, World Map (`0Dxx`), Battles (`0Exx`) or Screen FX (`0Fxx`); A opens and B returns to the top page. The five hex subpages edit the low byte of the command word (Left selects its high nibble, Right its low nibble; Up/Down cycles 0-F) and preview the item ID, ROM item name (or `EMPTY`) and flag state, gold/jewel reward (`GOLD dddd` or `JEWELS ddd`, following the reward byte) and flag state, audio class plus, for `SEQUENCE` entries, `ALBUM dd` (or `NONE`) and up to two title lines from the tracked audio sidecar, city-overlay sound/field word plus branch class, or normal-battle/event-battle type with W0/W1/W2; Screen FX selects the 16 decoded `$0Fxx` screen-effect parameters. On Item Rwd and Gold Rwd, X clears the selected entry's bit in the `$10FD-$111C` reward flag block and flips the display to `FLAG NEW` so that reward can trigger again, while Y opens the Reward Flags overview at that entry's bit and B returns to the same reward page; Audio and Battles ignore X and Y (Audio draws its own `L/R DIGIT  U/D VALUE` row). A confirms and reloads the field cleanly through kind 4 before dispatching the chosen field word; B cancels back to Field Cmds. Right-aligned values use fixed-width digits (SYS `0x09` mode `0x04`), so mid-row cursor jumps no longer garble labels in the EN variable-width font.
- **Reward Flags:** An 8-page overview of all 256 chest/item reward flags in `$10FD-$111C` (4 byte rows per page, bit 0 shown on the left). Each row shows its byte address and 8 bits; Up/Down wraps the 4 rows, Left/Right wraps the 8 bits, L/R shoulder buttons wrap the 8 pages, and A toggles the highlighted bit in place. The selected bit is red and the readout shows `LOW xx BIT n NEW/SET` plus the selected reward's item ID and gold/jewel value (`ITEM ddd  GOLD dddd` when the `$1D:FAC0` reward byte has bit 7 clear, or `ITEM ddd  JEWELS ddd` when bit 7 is set; gold is reward byte * 20 and jewels is reward byte & `$7F`); B returns to Field Cmds without dispatching a field command when opened directly, or to the originating Item Rwd/Gold Rwd page when opened with Y.
- **World Map (`0Dxx`):** The setup page reads the live region bits (`$7E:109D-$109E`) and area-condition bits (`$7E:109F-$10A8`) to show the selected region's readable name, a `LOCKED` effective skipped region when the selected one is locked, `OPEN n/n ENTRIES` or `OPEN NO TOWN ENTRIES`, `ENTRY n NAME` or `NO RECORD`/`OUT OF RANGE`, `WORD`, and `READY  A TO OPEN` or a `CANNOT OPEN NO REGIONS` / `NO ENTRIES` / `BAD ENTRY` / `ENTRY HIDDEN` reason. Left/Right changes the region (0-F), Up/Down changes the starting entry (0-F), A only opens the native map picker when the setup is ready, X opens the World Unlocks editor, and B returns to Field Cmds. The picker skips locked regions; A confirms the highlighted entry and B returns the region's saved starting entry (native behavior), not a no-op cancel. The stub validates the returned `$15F0-$15F1` word against the visible entries at `$7F:2B50` (`$7E:1234` count), accepts a returned `$0Dxx` region-switch word as a clean reload, reloads the current field cleanly through kind 4, rejects unmatched/hidden/empty results without dispatching them, applies map words (`$0500-$08FF`) through the Map Warp/hub path, and dispatches other valid word classes once.
- **World Unlocks editor:** From the World Map setup page, X opens a live editor for `$7E:109D-$109E` (16 named region bits on LOW/HIGH rows) and `$7E:109F-$10A8` (ten named area bytes, four rows per page, three pages). Left/Right selects a bit, Up/Down switches the region row or wraps the area byte (including between pages), A toggles the live bit, L/R switches tabs, and B returns to World Map setup. The readout names the selected bit (for example `DORADOL` or `KANT ISLE`) and shows its ON/OFF state plus warning text for zero regions, empty-town regions, and the broken Doradol/Iron Rock/Kant Isle bits. X opens mode-filtered presets: `SAFE MAPS`/`ALL MAPS`/`NO MAPS` for region bits and `SAFE AREAS`/`ALL AREAS`/`NO AREAS` for area bytes, with warnings when a preset includes fake Ligau, broken bits, or hides all town entries; Up/Down chooses and A applies.
- **City Overlay (`0Cxx`):** Left/Right selects the high or low nibble of the low byte and Up/Down changes it (starts at `0C60`). For `0C60-0C7F` the preview shows the generated `$09:BC00` sound byte and field-command word; `0C60-0C77` show `BRANCH FALLBACK 0FF1` because event script 12 only takes the table path at `0C78`, while `0C78-0C7F` show `BRANCH TABLE 78/7F`. Other values classify the matching script-12 branch (`BE9B` `$F8`, `BF2C` `$FD`, `C031` `$2C`, `C46D` `$F0`, `C4C0` `$F4`, `BA8D` low < `$40`, `C1C3` low < `$60`, `BD77` low >= `$80`) or `NO TABLE ROW`. A confirms through the clean kind-4 reload; B returns to Field Cmds.
- **Magic Shops (`0C40-0C5F`):** Up/Down wraps the school nibble across the ten real schools (0-9: Fire, Water, Earth, Wind, Light, Dark, Evil, Spirit, Sorcery, Mirage), skipping the unused filler nibbles A-F (`0C4A-0C4F`/`0C5A-0C5F`), and Left/Right toggles basic/advanced (`0C4x`/`0C5x`). The header shows `MAGIC word`, `BASIC` or `ADVANCED`, and the school name; each school shows its 7 basic stock rows (slots 1-7) or 8 advanced rows (slots 1-8, adding the ultimate), with slot, spell name, price and level. A confirms the selected word through the clean kind-4 reload, and B returns to Field Cmds.
- **Toggles:** Up/Down selects `WALK THRU WALLS` (OFF/ON) or `SYMBOL AGGRO` (NORMAL/PASSIVE/HUNT/FRIENDLY) with the selected row red; Left/Right or A changes the selected value, and B returns to the top page. Walk Thru Walls ON bypasses the party tile/layer gate while keeping `StepBlockFlagsCheck`, NPC touch/step events, doors and the 128x128 map-edge bound. Symbol Aggro PASSIVE demotes `$0E`-event `$F3`/`$F4` battle symbols and `$035B`-event dragon-quest talk symbols to random wander; HUNT turns `$0E`-event `$F0-$F3` symbols into direct chasers; FRIENDLY shares the passive calm, suppresses queued `$0Exx` contact battles at `FieldEventStart`, and--only when the player bumps into a symbol or presses A against it (`$F6` bit 6 set)--speaks the matching two-line quote keyed by the contact symbol's visible sprite class (lookup table `$28:E63A`, 1,536 bytes indexed by tileset offset + block * 2 + Alt bit; streams `0x88-0xA9` at `$28:EC3A`, with a fallback for blocks outside the table) with the vanilla party-side talk-window style (`$15FA` 0 below / 1 left / 2 above / 3 right); a symbol that walks into the party is silenced with no quote or battle. `$035B` talks and scripted `$09/$0A/$0C` triggers are untouched; NORMAL restores vanilla dispatch. State lives at `$7F:E850-$7F:E853`.
- **Battle Rank:** Shows the live 16-bit Event/Battle Rank (`$7E:1125-$1126`) as four red-highlighted decimal digits (0-9998, starting on the 1s digit), the live stage (`$7E:10F5`, shown as `STAGE nn/32` or `STAGE MAX`), the derived formation tier 0-15 and a `WORLD CHECK`/`WORLD RESET` result row. Left/Right selects a digit, Up/Down changes it (the ones digit wraps `8 <-> 0` at 999x so 9999 is unreachable), A writes the rank and returns to the top page, B cancels without writing, and X saves the working rank and runs the world-state check through event script `$16` (`$00:8021`, no map reload) to report the stage before and after. Y saves the working rank, sets `$7E:10F5` directly to the stage implied by that rank (0-32), rebuilds the 96 rank nibbles at `$7E:10BD-$10EC` from the `$1C:F0A0` stage records with the game rules (preserving non-rank sticky flags), sets `$10BC=1`, and reports `WORLD RESET old TO new` without reloading the field. State lives at `$7F:E865-$7F:E87A`.

The preset is a development tool: its module lives at `modules/debug-en/module.json`, its automated tests are in `src/tests/debug-menu-en.test.mjs`. The release workflow builds `en-debug-en.ips` from the module patch records and attaches it to GitHub releases; `node tools/build-debug-menu-en.mjs --ips-out=<path>` produces a standalone patch without a ROM.

The full all-screens Mesen audit passes 71/71 checks on the rebuilt ROM (`work/build/en/en-debug-en.sfc`, SHA-256 `8babe32c...`), including the four-mode Symbol Aggro Toggles cycle and rendered Audio album/title assertions (`0B00` `ALBUM 29` / `Destined Fate`, `0B01` `ALBUM 07` / `Theme of Aisha` / `Out in the Steppes`, raw `0B80` with no readout rows). The dedicated FRIENDLY contact probe also passes 19/19 checks on that ROM: player bump and A contacts resolve Mt. Scurve's `0E04` Insect symbol at runtime (`tilesetOffset $00C0`, `gfx $47`, `facingMove $2A`, table index `206` -> stream `0x9C`) and open `THE SWARM MEANS PEACE` / `PASS ON BY` from all 33 bytes of that stream with the vanilla party-side window style (`$15FA` 2 / text row `0x13` with the party above the symbol, style 0 / row `0x02` below it) and close with no battle, while a symbol that walks into the party is suppressed silently and the party can walk away cleanly; the audit procedure and evidence are recorded in [RUNBOOK.md](RUNBOOK.md).

## Status

| Tier | State | What exists |
|---|---|---|
| 1 Foundation | Passing | Preflight, region partition, byte-perfect rebuild, 60-slot character table, 28 JP / 5 EN registered data tables, 1,617-entry JP / 1,774-entry EN routine index, 124-entry RAM map per ROM, 98-page Tiger manifest, 49-entry patch inventory |
| 2 Bugfix | Contract only | `modules/fixes`, acceptance criteria, no patches |
| 3 QoL | Contract only (release) | `modules/qol`, optional Fated-parity randomizer contract; `modules/debug-en` EN-only development preset (not a release preset) |
| 4 SFC Restoration | Contract only | Core, world and magic module contracts |
| 5 Expansion | Contract only | Systems, protagonists, Minstrel, economy contracts |

**Tier 1 gate.** Tier 1 passes with both ROMs present. The gate checks preflight, extraction, byte-identical rebuild and verify, the character table at `0x0F2208` (stride 64, confidence 1), six JP / three EN text families that round-trip byte-identically, the 98-page Tiger manifest, the 49-entry patch inventory and a clean project check.

**Registered tables.** Five tables per ROM are registered in `data/<target>/tables/index.json`, all confirmed:

- The character table
- Monster names
- The 504-slot item/technique/location table
- The 65 town blocks
- The country/town symbols

JP adds twenty-three more:

- The 80-slot technique-name family
- The 23-slot template-name family
- The 108-slot area-name text block (first 108 slots of a 256-slot table)
- The command-pool boundary table at `$1C:A61E-$AE22`
- Eleven bank-`$1E` display-object tables (four lookup tables, three auxiliary byte views, the 256-word pointer table, the extra pointer word, the script stream pool and the 32 x 4-byte tile-record table)
- Eight bank-`$1D` event-script tables (the 13-pointer script table, the 26-word secondary table, the 22,704-byte script pool and the five record tables from `$1D:D900` to `$1D:F33F`)

**Script decoders.**

- The command pool decodes as 1024 entries (2578 blocks, 58806 commands) with 4862 decoded text runs, and its `pool --asm` export appends the 171 bank-`$00` command handlers (3309 instructions, 25 with 28 branch exits).
- The 544 bank-`$1E` display-object streams cover 98.09% of the 11,261-byte pool.
- The bank-`$1D` event-script decoder covers the 13 scripts (1,432 entry commands) and locates the dialogue pool inline in the bank-`$1A-$1C` command streams (4862 text runs: 2207/2038/617 in banks `$1A`/`$1B`/`$1C`, 4887 with the wrap spans).

**Bank-`$1D` script pool.** The bank-`$1D` script pool is now fully classified:

- An embedded 86-word pointer table at `$1D:97F5-$1D:98A0` supplies 84 new script roots and raises the untracked linear walk from 15,460 to 22,322 bytes, leaving 382 bytes (168 table-tail, 47 padding, 119 unrooted script and 48 terminator bytes).
- The `$1D:F340-$1D:FFFF` tail is mapped with verified script readers under active bank `$1D` (including live `$8B3A`/`$FD5D`/`$13:DD` hits).
- The `$877A` block, `$B525` and the record layouts remain open.

**Code index.**

- The general code-index exporter renders all 1,617 JP entries (48,566 instructions) to `data/jp/code/code-asm.json` and `work/artifacts/dump/jp-code.asm`, and the 1,774-entry EN index (52,052 instructions) to `data/en/code/code-asm.json` and `work/artifacts/dump/en-code.asm` using the EN entry-point table in `tools/ghidra/entry-points-en.json` (1,452 JP-seeded records, 255 independent EN records including 42 bank-0x20 routines, 10 byte-identical partial-bank entries and 98 independently decoded partial-bank entries, 46 reviewed differing-body records with 159 decoded call sites, and 21 continuation records in partial banks 0 and 3 with 17 decoded call sites; all 1,774 EN entries confirmed, 3,192 call sites and 0 unresolved edges, with 775 byte-identical partial-bank bodies in `identicalBodies`).
- The bank-1 `$87ED-$8929` gap is indexed: four complete MF=1 routines (130 instructions / 316 bytes), the four `$8680-$86B3` `$809F` dispatch stubs (27 instructions / 67 bytes) and their 15-instruction helper `$877D` (27 bytes) add nine entries and 172 instructions / 410 bytes. `$86B3` indexes its 16-byte body (`$86B3-$86C2`); the slot trailing `$86C3` byte is an unreachable RTS after `BRL $88EC`.
- The `$03:8D5D-$03:8D62` gap after `jp-b03-8d07`/`en-b03-8d07` is the upstream `LoadGameZeroThenEnding` stub (`LDA #$00; JSL $00:802D`, bytes `A9 00 22 2D 80 00`), which falls through into `$03:8D63` (`EndingMain`). It is byte-identical in JP and EN, has no indexed caller and stays outside both indexes; its `$00:802D` target is the EN `en-b00-802d` slot (`JMP $8987`, forwarding to the `$00:8797` load path).
- `$88E0` is the reachable `JSR $89FE` inside `jp-b01-8897`, recorded as a call site rather than an entry point; `jp-b01-89fe` lists it among its callers.

**Code and RAM limits.** The code and RAM maps are the partial surface:

- the JP code index covers 8 of 32 banks (6 with routine inventories, 2 classified as non-code),
- the EN index covers 23 of 48 banks: 7 routine-bearing banks (including the independently decoded bank 0x20), 15 data-only expansion banks 0x21-0x2F and the empty bank-18 row; all 775 byte-identical JP bodies in the byte-different banks 0, 1 and 3 are transferred as partial entries, the 46 JP entries whose EN bodies differ were reviewed and recorded with EN boundaries and 159 decoded call sites, 21 continuation entries in banks 0 and 3 cover the bank-0x20 hook tails, bank-3 targets and three EN-only wrappers with 17 decoded call sites, and 98 independently decoded partial-bank entries decode uncovered blocks in those partial banks (26 bank-0 dispatch slots, 34 bank-1 handler/table targets and 38 bank-3 branch/tail entries) with 147 decoded call sites (14 in the first 50-entry slice, 102 in the deeper 42-entry batch and 31 in the 6-entry gap-closing batch),
- each 124-entry RAM map still carries three mapping-debt questions (`gold_reader`, `event_rank_consumer`, `doradol_page_entry`).

**Magic layout.**

- The learned-spell mask readers are identified: `$00:D7E3` builds each Magic page from the element byte, `$00:BFB8` gates the list on any mask byte being nonzero, and `$00:D5BE` skips an element page whose `+$30` max level or `+$3A` mask is zero (`$00:D7A3` tests the max byte first, so the mask is never read on a zero max).
- All ten elemental magic levels are display-confirmed: the eight that open in a normal save match `party_record0_levels_fire_wind` and its max twin, and writing the mask plus the pair forced the Dark and Evil pages, which read `Dark 11/11`, `Dark 42/11`, `Evil 22/22` and `Evil 11/22`; that closes `element_level_layout`.

**Party record.** The party-record word at `+$14..+$15` and the battle status copy at `$7F:600C` are now recorded in both maps:

- `+$14..+$15` is an observed state word with no identified consumer (the `$00:D7A3` scan gates Magic pages on the `+$30` max level and `+$3A` mask, not `+$14`).
- The battle HUD consumer at `$03:B87E` is observed, while the individual ailment-bit icons remain reported.

**Inventory and slots.**

- The 62-slot party inventory at `$7E:101D-$7E:1098` is recorded with its saved copy at slot+0x081D.
- The six formation bytes at `$7E:1687-$7E:168C` are recorded as pending 3x3 placements (80-88), not current positions.
- This closes `item_slot_durability` and `weapon_slot_persistence`: the `+$53` block is the weapon-slot array, saved at slot+0x3A..0x49 and restored on load.

**Global state.** The global block now also records:

- Jewels at `$7E:1008`, the live-confirmed field-map word at `$7E:1009-$7E:100A`, and the coordinate pair at `$7E:100B-$7E:100C`.
- The six current 3x3 formation cells at `$7E:1000-$7E:1005` (`party_formation_members_1_4` and `party_formation_members_5_6`), written by `$00:C0B0`, read by `$09:F44D` and saved at slot+0x0800..0x0805.
- The four stored vehicle records at `$7E:100D-$7E:101C` (`vehicle_record_1` through `vehicle_record_4`), each a field-map word, X and Y.
- The `$7E:10FA` scenario byte is recorded as a saved cave-overlay mirror, not a live selector.
- The `$7E:109D-$10A8` region and area bitfields are recorded as one 16-bit region word and ten area bytes.
- All ten bytes are confirmed by an eighty-case single-bit sweep: every named bit drew its record's tile pair and `+$0E` word, while the fifteen bits that drew nothing are exactly the bits whose country id and mask have no record, which is why the reference file calls them empty.

**Doradol page.** Doradol's page is inert rather than missing: page `$80` is the engine's sentinel page at `$00:AEF4`, and the `$13:0E/$13:10` table bases it copies between are never published, so script 6 writes a byte onto itself.

**Map screen.** The map-screen layer is now recorded as well.

- The 16 four-byte records at `$19:8000` make maps 5-7 three more fake Ligaus alongside map 10: maps 5, 6, 7 and 10 all reuse Ligau's layout pointer `$A0B7`, carry `$198002` word zero and point to empty `$FF` label chains. These are world-map region records (indexed by `$1681`), distinct from the field-map records at `$19:E800` (`$7E:1009-$100A`); the field-map table has 200 zero entries in four free runs (`$05F4-$05FF`, `$071C-$071F`, `$07CE-$07FF`, `$0876-$08FB`) and both ROMs leave area-name IDs `$45-$4C` blank. Bank `$18` map records and bank `$19` layouts are packed, so four new locations need relocation/expander work as well as pointer edits; RUNBOOK 5.38 has the detailed mapping and minimum package.
- `$198002` is the map-screen compass placement word, read once at `$00:EBD1`; map 15's `$0A05` places the 12-sprite cluster at X=72, Y=104, matching the live OAM shadow.
- `$7E:1681` is the active map id and Select-map page byte (`$00:E7CE` leaves the last viewed page in place), and `$7E:100B`/`$7E:100C` are the global map X/Y coordinates, confirmed by rightward and downward walks.
- The `$7E:109F = $0A` seen in early Frontier saves is a Weston + New Road state, not a safe mask.

**Map records.**

- Doradol's map-9 block-2 record at `$19:819A` is resolved (`$80` parameter, kind `$06`), leaving how a kind-`$06` settlement is entered in normal play as the open `doradol_page_entry` question. Doradol, Iron Rock and Kant Isle all dispatch into shared kind handlers (scripts 2, 6 and 7), so the clean conversion point is each 16-byte town record or its map-chain pointer rather than the shared handler; only kind `$0D` reads its parameter as a destination. RUNBOOK 5.38 has the offsets and hook-point detail.
- On the script side, entry 876 is the one confirmed map-record launch among the fifteen high-bank switch sources; the other fourteen have no proven launcher.

**Vehicles and Coral Sea.**

- The engine has the ordinary ship (`$10FC = 03`) and the scripted Lady Luck (`$10FC = 04`) with four vehicle records at `$100D-$101C`. The saved Coral Sea states use Lady Luck (`$10FB/$10FC = 00/04`), with vehicle record 4 at `$0806` (map record `$18:FCBF`, `coral_sea_01`); the ordinary ship in `hawk-complete.srm` is record 3 at `$06E5` (map record `$18:F3E5`, `isle_of_evil_01`). The Coral Sea captures keep `$10A6 = 06` and `$10A7 = 00` (Kant Isle and the sea exits closed), so no normal-play ship route to Coral Sea or Kant Isle is shown by the records or captures; RUNBOOK 5.38 has the evidence.

**Field events.** The field event layer is also mapped:

- 31 rolling slots use 16-byte command blocks based at `$7E:A400`, slot cursors in the 31-byte `$7E:1165` table, and the 16-entry `$01:C404` command table.
- Live JP testing confirmed the natural `$F4` handler through `$01:C797`; an injected `$F3` byte reached the `$01:C7B1` branch, while the remaining handlers stay static-only.

**Protagonist.** No B-side protagonist ID has been assigned. The confirmed 60-slot table has no free populated record for one.

## Progress

Tiers 2-5 have contracts but no release implementation (the EN-only `debug-en` preset is a development tool), so there is no honest single completion percentage. The Tier 1 research surface is tracked as separate axes; each denominator is the full set that axis is drawn from, and a newly discovered bank or address can move a percentage down.

<!-- progress:start -->
| Axis | JP | EN | Measured against |
|---|---|---|---|
| ROM bytes inside a named region | 86.9% (910,866 / 1,048,576) | 8.8% (137,911 / 1,572,864) | every ROM byte; the rest is unmapped bank debt |
| Bytes fully mapped, not partial | 8.3% (87,494) | 0.96% (15,040) | every ROM byte; code spans are named but partial |
| Code banks inventoried | 25% (8 / 32) | 47.9% (23 / 48) | LoROM banks of 32 KiB |
| Routine-body coverage, banks with routines | 52.1% (102,472 / 196,608) | 48% (110,046 / 229,376) | union of routine bodies over banks that have routines |
| Call sites resolved | 100% (3,003 / 3,003) | 100% (3,192 / 3,192) | sites inside inventoried banks only |
| RAM map entries confirmed | 28.2% (35 / 124) | 23.4% (29 / 124) | entries in that ROM's RAM map |
| Registered data tables | 28 | 5 | the table registry; the true table count is unknown |
| Text families round-tripping | 6 / 6 | 3 / 3 | families with matching round-trip hashes |

Per-bank routine-body coverage (denominator: one 32 KiB bank; a dash means no row in that target; banks 18 and 25 carry no routines):

| Bank | JP routines | JP body bytes | JP coverage | EN routines | EN body bytes | EN coverage |
|---|---|---|---|---|---|---|
| 0x00 | 519 | 25,243 | 77% ███████▊░░ | 560 | 25,315 | 77.3% ███████▊░░ |
| 0x01 | 223 | 28,024 | 85.5% ████████▌░ | 257 | 31,326 | 95.6% █████████▌ |
| 0x02 | 490 | 27,412 | 83.7% ████████▍░ | 490 | 27,412 | 83.7% ████████▍░ |
| 0x03 | 88 | 6,956 | 21.2% ██▏░░░░░░░ | 128 | 8,629 | 26.3% ██▋░░░░░░░ |
| 0x04 | 6 | 1,226 | 3.74% ▍░░░░░░░░░ | 6 | 1,226 | 3.74% ▍░░░░░░░░░ |
| 0x09 | 291 | 13,611 | 41.5% ████▏░░░░░ | 291 | 13,611 | 41.5% ████▏░░░░░ |
| 0x20 | - | - | - | 42 | 2,527 | 7.7% ▊░░░░░░░░░ |
<!-- progress:end -->

**How to read this table.**

- Read the table as map depth, not progress through the five tiers.
- The tables are the finished axis; code and RAM remain partial.
- ROM byte naming is the laggard: only six JP and seven EN banks carry a code span, and most banks are still unmapped.
- Routine-body rows show how much of each inventoried bank is covered by indexed routine bodies, not just how many banks have a row.
- The EN code index is a transfer from JP for byte-identical banks and external targets, with the 775 byte-identical bodies in banks 0, 1 and 3 now transferred as partial entries alongside 46 reviewed differing-body entries (159 call edges decoded from the EN ROM), 21 continuation entries (17 call edges decoded from the EN ROM) and 98 independently decoded partial-bank entries (147 call edges decoded from the EN ROM); 255 independent EN entry-point records (including 42 bank-0x20 routines and 10 byte-identical partial-bank entries) complete the table, and banks 0x21-0x2F are data-only rows. All 3,192 EN call sites resolve.
- In the per-bank table, each coverage cell also carries a ten-cell bar; a sliver marks nonzero coverage below one bar cell (about 1.3%).

**Regenerating and checking.**

- The Tier 1 gate passes with both ROMs present; re-check with `node src/cli.mjs gate tier1`.
- The table is generated from the map files by `npm run progress`; `npm run progress:check` fails when it is stale.
- The landing page metrics use the same data (`npm run site`); `npm run site:check` fails when its block is stale.

## Source rights

The Tiger's Nest manifest records only page identity, provenance, hashes and derived metrics. It does not reproduce article text, tables, formulas, images, section headings or Japanese page titles. See [NOTICE.md](NOTICE.md) for the source's rights statement, the ROM-derived data policy and the removal process.

## Continuous integration

**Push/PR checks.** `.github/workflows/check.yml` runs on pushes to `main` and on pull requests:

- The test suite
- The data check
- The README progress-table check
- The landing-page metrics check
- The Tiger manifest check

**EN dump guard.** `.github/workflows/en-dump-guard.yml` runs the EN content dump guard on every push against a synthetic EN ROM fixture, so CI needs no copyrighted ROM.

- When the guard fails, it uploads the generated dump as the `en-dump-guard-failure` artifact.
- The same guard also runs against the real EN ROM in `npm test` when `roms/romancing-saga-en.sfc` is present.

**Self-hosted guard.** `.github/workflows/en-dump-guard-self-hosted.yml` is the optional real-ROM counterpart.

- It runs only on manual dispatch (`workflow_dispatch`), on a runner labeled `rs1-rom`, and reads the ROM from `RS1_ROM_EN_PATH`; on failure it uploads `work/artifacts/dump` as `en-dump-guard-failure-self-hosted`.
- Keep that path outside the checkout so `actions/checkout` cannot delete it.
- Dispatch it only while that runner is online; a missing runner leaves the job queued.
- It is not triggered by pushes, so an offline runner cannot add a skipped check to ordinary builds.
- The former `ENABLE_SELF_HOSTED_ROM_GUARD` variable is no longer read.

**Release workflow.** `.github/workflows/release.yml` runs on `v*` tag pushes (or manual dispatch with an optional `tag` input) on `windows-latest`:

- It runs `npm test` and `npm run check`.
- It builds and smoke-tests the WinForms save editor and the portable Node save editor.
- It creates or updates a GitHub Release with `Rs1SaveEditor-<version>-win-x64.exe`, `rs1-save-editor-<version>-win-x64.exe`, `en-debug-en.ips` (the non-release EN debug-menu development patch) and `SHA256SUMS.txt`.
- The fixture-based save-editor test suites are not run in that workflow because their `.srm` fixtures live under the gitignored `work/artifacts/` directory.

**Local pre-release.** Before tagging, run the local pre-release check with `npm run pre-release`, which:

- Checks the local fixtures
- Runs the pipeline tests, data check, debug-en layout map check, save-editor suites and WinForms tests
- Publishes and launch-smoke-tests the WinForms exe
- Runs the portable-exe smoke test

## Quick start

```bash
cd projects/rs1-baserom

# Validate all project data without a ROM
node src/cli.mjs check

# Refresh the README progress table after map changes
npm run progress

# Build the 98-page Tiger's Nest factual manifest
node src/cli.mjs index:tigers

# Put the ROMs here (gitignored):
#   roms/romancing-saga-jp.sfc
#   roms/romancing-saga-en.sfc
# Or pass --rom=<path>, or set RS1_ROM_JP / RS1_ROM_EN.

node src/cli.mjs preflight
node src/cli.mjs extract
node src/cli.mjs rebuild
node src/cli.mjs characters discover
node src/cli.mjs text verify
node src/cli.mjs gate tier1

# Optional GaiaLabs engine for JP (requires npm install)
npm run gaia

# Plan any preset without a ROM
node src/cli.mjs build --preset=expansion --dry-run

# Tests use synthetic LoROM fixtures, not a copyrighted ROM
npm test
```

## Commands

| Command | Purpose |
|---|---|
| `preflight` | ROM size, header, mapping, checksum, vectors, hashes |
| `extract` | Split the ROM into a complete, non-overlapping region partition |
| `rebuild` | Concatenate regions and refuse to write if the hash drifts |
| `verify` | Recheck region hashes and rebuilt output |
| `build --preset=<name>` | Compose modules; `--dry-run` writes a plan only; `--ips` writes a patch next to the output |
| `parity` | Compare JP and EN structural maps |
| `modules` | List contracts; `--preset=<name>` resolves dependencies and conflicts |
| `characters discover` | Fingerprint the character table with the 25 known HP values |
| `characters dump` | Dump records from a candidate or confirmed locator |
| `dump` | Write the confirmed text, symbol and character tables for JP and EN |
| `text verify` | Decode, re-encode and prove name tables and town blocks |
| `pool` | Decode the JP bank-`$1A-$1C` command pool |
| `objects` | Decode the JP bank-`$1E` display-object scripts |
| `events` | Decode the JP bank-`$1D` event scripts |
| `code` | Decode the JP or EN code index to 65816 rows |
| `fonts` | Render source-labeled EN/JP font atlas pages from the ROM and optional VRAM captures |
| `index:tigers` | Build the 98-page factual manifest (no article text, headings or local paths) |
| `inventory` | Summarize the patch and claim inventory |
| `progress` | Regenerate the progress table in `README.md`; `--check` verifies it is current |
| `site` | Regenerate the landing page metrics in `docs/index.html`; `--check` verifies it is current |
| `gate tier1` | Run the Tier 1 acceptance gate |
| `check` | Validate schemas, modules, presets, regions, seed data and inventory |

**Command details.**

- `dump` writes to `work/artifacts/dump/`.
- `text verify`: proves fixed-width name tables and 16-byte town blocks byte-identically; `--write` records the proofs.
- `pool`: `--write` writes `data/jp/code/pool.json`; `--asm` renders `work/artifacts/dump/jp-command-pool.asm` (pool entries plus the 171 bank-`$00` command handlers); `--check` validates; `--entry=N` prints one entry.
- `objects`: `--write` writes `data/jp/code/display-objects.json`; `--asm` renders `work/artifacts/dump/jp-display-objects.asm`; `--check` validates; `--id=XX` prints one object.
- `events`: `--write` writes `data/jp/code/event-scripts.json`; `--asm` renders `work/artifacts/dump/jp-event-scripts.asm`; `--check` validates; `--entry=N` prints one script.
- `code`: `--target=jp|en` selects the target (default `jp`); `--write` writes `data/<target>/code/code-asm.json`; `--asm` renders `work/artifacts/dump/<target>-code.asm`; `--check` validates; `--entry=ID` prints one entry. The EN target uses `tools/ghidra/entry-points-en.json`; `npm run code:check` remains the JP check, and `node src/cli.mjs code --check --target=en` checks EN.
- `fonts`: writes `work/artifacts/fonts/` by default (`--out=<path>` alternate) with `en-map-font.png`, `jp-map-font.png`, a JSON `manifest.json`, and optional capture pages. The `0x180`-`0x19C` EN and `0x180`-`0x1BF` JP map font tiles come from each ROM at file offset `0x67000`; pass `--en-vram=<path>` for the EN item/menu page at byte `0x4000` and `--jp-vram=<path>` for the JP name-table page at byte `0x0000`. Use `--en-rom=<path>` / `--jp-rom=<path>` to override the ROMs for this command.

Add `--json` for machine-readable output where supported. `npm run ghidra:bank|index|transfer` drive the Ghidra harvest; `ghidra:index` writes `data/<target>/code/index.json`.

**Gaia engine (optional).** `extract`, `rebuild` and `verify` accept `--engine=gaia` for the JP target. It lazily loads `@gaialabs/core` and reads the GaiaLabs JP mapping in `data/gaia/`, which comes from [GaiaLabsDev/gaia-games](https://github.com/GaiaLabsDev/gaia-games) under `games/rs1` (provenance and license notes are in [NOTICE.md](NOTICE.md)); native remains the default. Its outputs stay separate under `work/extracted/gaia/jp/` and `work/rebuilt/gaia/jp/jp-vanilla.sfc`. Run `npm run gaia` for the standard Gaia flow: it runs `extract:gaia`, `rebuild:gaia` and `verify:gaia` in sequence, and the individual scripts remain available. The `@gaialabs/analysis` adoption assessment is in [RUNBOOK.md](RUNBOOK.md) Appendix E. `extract:gaia` emits line-tracking comments (`--linetracking`). Rebuild refuses a hash mismatch by default; pass `--allow-modified` to write an edited ROM. The same upstream map is published as a static site at [gaialabsdev.github.io/games/rs1](https://gaialabsdev.github.io/games/rs1/) (ROM contents at [games/rs1/map/jp](https://gaialabsdev.github.io/games/rs1/map/jp/), docs at [games/rs1/docs](https://gaialabsdev.github.io/games/rs1/docs/)), built from `main` of [GaiaLabsDev/gaia-games](https://github.com/GaiaLabsDev/gaia-games) and [GaiaLabsDev/gaia-kit](https://github.com/GaiaLabsDev/gaia-kit) by [GaiaLabsDev/GaiaLabsDev.github.io](https://github.com/GaiaLabsDev/GaiaLabsDev.github.io); the site repo stores no copy of the map and republishes on merges to gaia-games `main` or on its hourly rebuild.

## Layout

```
data/common/     tiers, presets, schemas, character seed
data/jp/         JP config, region map, RAM map, tables, code index (incl. command-pool, command-handler, display-object, event-script and code-ASM indexes), character locator, text map
data/en/         EN config, region map, RAM map, tables, code index and code-ASM index, character locator, text map
data/gaia/       GaiaLabs JP mapping from GaiaLabsDev/gaia-games games/rs1 (blocks, names, notes) for the optional Gaia engine
data/references/ Tiger manifest, patch inventory, Fated behavior log, offset leads, JP site tables, map tables, character blocks
modules/         one contract per module; debug-en is the EN-only development implementation
docs/            static GitHub Pages landing page with a generated metrics block
src/lib/         ROM, region, module, pipeline, character, Tiger logic
src/engines/     optional GaiaLabs engine adapter
src/commands/    CLI command handlers
src/tests/       synthetic-ROM tests
tools/ghidra/    bank slicing, JP/EN entry-point tables and JP-to-EN transfer
work/            generated extracted, rebuilt, build and artifact output (gitignored)
```

Generated output goes to `work/extracted/`, `work/rebuilt/`, `work/build/` and `work/artifacts/`; all are gitignored.

## Reference tables

Local reference artifacts cited by the maps and runbook:

- [data/references/jp-site-tables.md](data/references/jp-site-tables.md) - JP-sourced text glyphs, character graphics, gender/dominant hand, parents' occupations, magic proficiency, and item/equipment name tables.
- [data/references/rs1-map-tables.md](data/references/rs1-map-tables.md) - region unlock PAR codes and map/area labels.
- [data/references/RS1 Character Blocks.md](data/references/RS1%20Character%20Blocks.md) - human-facing party-slot record layouts; see [data/references/rs1-character-blocks.md](data/references/rs1-character-blocks.md) for the companion record-layout reference.
- [data/references/rs1-warp-tables.md](data/references/rs1-warp-tables.md) - generated field-map warp table for all 1,024 words (`$0500-$08FF`) with Area Map, Area ID, Gaia scene key, manual Sub Map labels and entry X/Y coordinates; manual labels live in [data/references/rs1-warp-tables.labels.json](data/references/rs1-warp-tables.labels.json).
- [data/references/rs1-warp-census.md](data/references/rs1-warp-census.md) - generated read-only reference census for all 1,024 field-map words (`$0500-$08FF`) across command-pool, map `_args`, map-object and event-script lanes, with scene-only and dead classes plus a separate town-block dispatch-collision table.
- [data/references/rs1-map-args-tiles.md](data/references/rs1-map-args-tiles.md) - generated stream-to-tile decode of all 227 map records: 1,104 recorded step-trigger slots (1,099 `_args`-backed, 5 spill), 1,557 effective trigger tiles, 22 shared interior stream templates and per-record word/tile/destination rows.
- [data/references/rs1-field-command-tables.md](data/references/rs1-field-command-tables.md) - generated 16-class field-command reference (`$0000-$0FFF`) with reward, audio, shop-stock, magic-shop, city-overlay and event-battle tables plus `$0Fxx` sub-commands and screen effects.
- [data/references/rs1-audio-tracks.json](data/references/rs1-audio-tracks.json) - tracked audio-track metadata sidecar for the 45 `$0B00-$0B2C` sequences: album track numbers 1-38, soundtrack presentation order and one- or two-line titles; validated by `tools/audio-track-metadata.mjs` before the debug-en generator embeds it at `$28:E200`.
- [data/references/rs1-debug-en-layout.md](data/references/rs1-debug-en-layout.md) - generated byte-level map of the debug-en banks `$27` and `$28`, with block, gap, free-region, stream-directory and internal sub-layout ranges.
- [data/references/rs1-monster-families.md](data/references/rs1-monster-families.md) - generated mapping of the 507 `$0Exx` contact map objects to the 3-bit monster family mask used by the battle engine and their 33 visible contact-symbol sprite classes, with formation selection, symbol coverage, sprite-class labels and family examples; exact per-object and per-symbol data lives in [data/references/rs1-monster-families.json](data/references/rs1-monster-families.json).

- [data/references/patches/archive-index.md](data/references/patches/archive-index.md) - metadata-only English index of the 128-file local third-party patch/tool/art archive across RS1, RS2, RS3 and shared references; exact filenames, hashes, sizes and duplicate flags live in [data/references/patches/archive-index.json](data/references/patches/archive-index.json). The archive files themselves are local-only references and are not tracked.
- [data/references/patches/rs1-dossier.md](data/references/patches/rs1-dossier.md) - detailed English notes on the eight unique RS1 reference items in that archive, including Galahad & Schirach 6.5, Clean Death 2.1, Beloved Sheryl and the confirmed Copper Pass attribution.

## Map warp tables

`data/references/rs1-warp-tables.md` is generated from the ROM field-map tables: `map_entrances` at `$19:E800` (file `0xCE800`, 1,024 four-byte entries for words `$0500-$08FF`), the 276-word map-record pointer table at `$18:8000` (file `0xC0000`), `tools/save-editor/area-names.csv` and `data/gaia/jp/groups.json` (the GaiaLabs scene groups). Each row shows the low/high word bytes, Area Map, raw Area ID, Gaia `Scene` variant, Sub Map and entry X/Y coordinates; zero entries are `*Unused*`, `$08FE`/`$08FF` are the previous-map sentinels, and records beyond the 276-entry table are marked stale. The generated header records 810 normal entries, 200 unused, 12 stale, 2 sentinels, 54 manual Sub Map labels, 0 manual Area Map overrides and 812 Gaia-mapped words across 227 scenes and 70 areas. Normal rows keep the literal record `+7` Area Map and Area ID; seven shared-byte alias rows show the literal area name while listing their Gaia scene separately (`$0680/$0687/$068D`: Kant Isle + `assassins_guild_01`; `$0736/$0739/$0743/$0744`: Mazewood + `valhalland_01`; live-checked 2026-12-27).

```bash
# Regenerate the Markdown from the ROM and the manual-label sidecar
npm run warp-tables:write

# Verify the tracked Markdown matches the generator
npm run warp-tables:check
```

Manual Sub Map labels and optional Area Map overrides live in `data/references/rs1-warp-tables.labels.json`, keyed by the four-digit hex word (`0500`-`08FF`); each entry takes `subMap` and/or `areaMap`. Edit the sidecar and rerun `npm run warp-tables:write`. The generator never rewrites the sidecar, so every manual label survives regeneration; `node tools/build-warp-tables.mjs --write` and `--check` are the direct tool commands.

## Map warp-word census

`data/references/rs1-warp-census.md` is generated by `tools/build-warp-census.mjs` from the JP ROM, `data/jp/code/pool.json`, `data/jp/code/opcodes.json`, `data/jp/text.json` and the extracted GaiaLabs `*_map.asm` files. It classifies all 1,024 field-map words (`$0500-$08FF`) into 606 referenced, 206 scene-only and 212 dead words. The four runtime reference lanes are command-pool entry opcodes `$05-$08` (256 sites, 155 unique words), map-record `_args` lists (966 sites, 471 words), map-object event words including inherited `map-object-copy` entries (2 sites, 2 words) and unique literal `$15F0` stores in bank-$1D event scripts (1 site, 1 word: `$08FF` at `$1D:D51F`). `referenced` means at least one runtime lane names the word; `scene-only` means only a Gaia scene names it; `dead` means neither. The report also scans all 65 town-block records and lists the 32 `(kind << 8) | param` dispatch-word collisions in `$0500-$08FF` separately: these dispatch to the bank-$1D event-script table, not `$01:8005`, so they are excluded from runtime counts. In particular, `$069A` and `$069B` (Copper Pass) are kind-`$06` town records and remain scene-only.

```bash
# Regenerate the Markdown census
npm run warp-census:write

# Verify the tracked Markdown matches the generator
npm run warp-census:check
```

The generator is `tools/build-warp-census.mjs`; `node tools/build-warp-census.mjs --write` and `--check` are the direct tool forms. `src/tests/warp-census.test.mjs` checks the generated Markdown, all 1,024 classifications, lane totals, object/event references and the town-block collision exclusions.

## Map `_args` stream-to-tile step triggers

`data/references/rs1-map-args-tiles.md` is generated by `tools/build-map-args-tiles.mjs` from the JP ROM map streams, the map records in `system/field/map_record_index.asm`, the extracted GaiaLabs `*_map.asm` `_args` lists and the warp tables. It decodes all 227 map records (22,667 stream commands) into 1,104 recording slots: 1,099 are backed by `_args` words and 5 read spill words past the list. First-match deduplication leaves 1,557 effective trigger tiles (13 later duplicate recordings are ignored). The report groups the 22 shared interior stream templates and lists every record slot with its byte offset, stored word, exact tile coordinate(s) and warp destination. The 9 records with no recording slots never advance `$EA`, so their `_args` pairs are not step-trigger words. The only conditional-sensitive slots are in `frozen_lake_01` and `tarmitta_01`. Live-checked in debug-en on 2026-12-31: all six shared B1F6/B34F records build an in-game `$7E:153A` list (count at `$7E:188B`) matching the eight decoded tiles and words, stepped Melvir/Loban exits land at their decoded warp-table destinations, and the shared `$08FE`/`$08FF` rooms restore the saved previous map (`work/artifacts/scratch/shared-interior-triggers-live.json`). Horizontal and vertical line recordings list the higher coordinate first, matching `MapPlotHLine`/`MapPlotVLine`, and rectangle outlines follow `MapOpRect` order. The three shared BAA7/BB8B Palace records (`melvir_07`, `melvir_08`, `melvir_09`) were also live-checked: each builds a 32-byte `$7E:153A` list matching the eight decoded tiles and words, including the right-to-left `$0519` line `(62,106)`, `(61,106)`, `(60,106)`, and stepping through the reciprocal entries lands at each warp-table destination (`work/artifacts/scratch/palace-interior-triggers-live.json`). The three rectangle-outline slots (`giants_village_01` `$06B7`, `jewel_beast_02` `$0747`, `tarmitta_01` `$067B`) were live-checked too: their `$7E:153A` lists match the corrected `MapOpRect` order, stepping onto each outline fires its decoded destination, and `tarmitta_01` used the conditional slot-7-skipped branch (72-byte list; `work/artifacts/scratch/rect-outline-triggers-live.json`). The conditional-sensitive `frozen_lake_01` slot 1 was live-checked in both branches: pass (low nibble `7` of `$7E:10D7`) builds `[(57,21) $07BD, (53,53) $0C72]` and stepping on `(53,53)` fades to `$07BE` (`frozen_lake_02`, 63,60), while skip (low nibble `0`) builds only `[(57,21) $07BD]` and the same step stays on `$07C2` with no event; slot 0 fires `$07BD` -> `valhalland_01` (65,110) in both branches (`work/artifacts/scratch/frozen-lake-conditional-live.json`). Estamir Sewer / South Estamir trigger slots were live-checked on 2027-01-01: `$0672` at `(40,34)` enters `0672` at `(69,95)`, its `$08FF` tile `(69,99)` returns to `066C` at `(40,34)`, `$066B` at `(76,86)` and `$066C` at `(81,25)` link `066C` and `066B`, `$0669` at `(49,38)` and `$066A` at `(82,14)` link `0669` and `066A`, and `0672` has one active gfx-`$27` object with event `$00FF` that opens no dialogue (`work/artifacts/scratch/estamir-0672-south-live.json`, 29/29 checks).

```bash
# Regenerate the Markdown step-trigger report
npm run map-args-tiles:write

# Verify the tracked Markdown matches the generator
npm run map-args-tiles:check
```

The direct tool forms are `node tools/build-map-args-tiles.mjs --write` and `--check`. `src/tests/map-args-tiles.test.mjs` checks the tracked Markdown, all 227 records and totals, the 5 spill slots, the zero-slot `crystal_city_01` case and the exact tile coordinates and words for the shared B1F6/B34F interiors.

## Field-command tables

`data/references/rs1-field-command-tables.md` is generated from the ROM field-command dispatch table (`field_command_kinds` at `$01:BE8C`) and the tables its handlers index: the reward byte table at `$1D:FAC0`, audio pointers at `$04:C800`, shop stock at `$09:AF00`, shop prices at `$1D:F840`, magic-shop names at `$1C:D420`, magic prices at `$1D:FA20`, spell records at `$1D:E180`, city-overlay entries at `$09:BC00` and event-battle records at `$09:AC00`. It documents all 16 word classes (`$0000-$0FFF`), 256 reward bytes (231 gold, 25 jewel, all usable as item IDs), 128 audio low bytes (45 sequences, 19 zero, 64 out-of-bounds, 128 raw), 64 shop entries (228 stocked items, 7 unused), 10 magic schools (80 stock rows across 32 command entries, 12 filler), 32 city-overlay entries and 128 event-battle records (46 all-`$00FF`), including the `$0Dxx` world-map picker and the `$0E80-$0EFF` event-battle split. The `$0C00-$0C3F` shop section lists all 64 entries with the four item ids per shop, English item names from `data/jp/item-technique-names.json` and the 16-bit prices from `$1D:F840`; all-zero entries (`$18`, `$3A-$3F`) are marked unused. The `$0C40-$0C5F` magic-shop section decodes the 10 schools and their basic (`0C40-0C49`) and advanced (`0C50-0C59`) command words, the 7-spell basic and 8-spell advanced stock lists with prices and spell-record `+0 & $3F` level bytes, the 80-word `$1D:FA20-$1D:FABF` price table, and the filler nibbles `10-15` (`0C4A-0C4F`, `0C5A-0C5F`), which resolve to name slots `336-383` (weapon techniques) and read past the price and spell tables. The `$0C00-$0CFF` city-overlay section maps event script 12's eight special checks in order (`$F8`, `$FD`, `$2C`, `$F0`, `$F4`, `< $40`, `< $60`, `>= $80`) and the `$78` table gate: rows `$60-$77` exist in `$09:BC00` but fall through to `$0FF1`, while `$78-$7F` play the row sound and dispatch the row field word. The `$0C60-$0C7F` table also resolves each row's field word through the warp tables into Area Map, Area ID, Gaia scene, Sub Map and X/Y destination, and each sound byte through the `$04:C800` audio pointer table; all 32 words decode, with the live rows `$78-$7F` landing at Old Castle, Monsters, Constance, Theodore, Aurefont, Mt. Scurve, Mt. Tomae and Crystal City.

```bash
# Regenerate the Markdown field-command reference
npm run field-command-tables:write

# Verify the tracked Markdown matches the generator
npm run field-command-tables:check
```

The generator itself is `tools/build-field-command-tables.mjs`; `node tools/build-field-command-tables.mjs --write` and `--check` are the direct tool forms. The `$0B00-$0B2C` sequence titles and soundtrack album order live in the tracked sidecar [data/references/rs1-audio-tracks.json](data/references/rs1-audio-tracks.json), validated by `tools/audio-track-metadata.mjs`; `tools/build-debug-menu-en.mjs` embeds its 45 five-byte entries and interned glyph titles at `$28:E200` for the debug-en Audio page.

## Monster-family contact map

`data/references/rs1-monster-families.md` and `.json` are generated by `tools/build-monster-families.mjs` from the extracted JP monster records, formation group/fixed tables and map-object records plus the 192-slot EN monster-name dump. The reference maps all 507 `$0Exx` contact map objects (409 group and 98 fixed) to the 3-bit monster family mask and to the 33 visible contact-symbol sprite classes (29 standard 16x16 tile blocks plus 4 Alt 32x32 sheets, resolved from each map's `object_set` tileset, graphics block and Alt bit; 133 distinct object-set/block/Alt entries), lists the 80 distinct low-byte symbols actually used by map objects, and records that formation cell byte `00` is monster `00` (Zombie), not an empty cell (including word `$0000` reached by `0ED3` in `galessa_steppes_01`). `spriteClasses` lists each class's key, label, tile blocks, maps and object count, and each object carries `objectSet`, `spriteClass` and `spriteClassIndex`. It also records that group word index 22 (`bucket 15 + variant 7`) is unreachable and that monster IDs above the 192-slot EN name table use `#XX` placeholder names.

```bash
# Regenerate the JSON and Markdown (requires the local extracted source checkout and EN name dump)
npm run monster-families:write

# Verify both files against the local extracted source data
npm run monster-families:check

# Validate the tracked JSON and Markdown together without the external source (CI)
npm run monster-families:check-reference
```

The tracked source-independent check runs in CI via `npm run monster-families:check-reference`. The generator is `tools/build-monster-families.mjs`; it also accepts `--gaia=<dir>` and `--names=<file>` to point at alternate copies of the external source data. `node tools/build-monster-families.mjs --write` and `--check` are the direct tool forms.

## External references

Third-party Japanese reference and modification-code pages used to cross-check the tables and maps. These sites are not affiliated with this project.

- [CodeFrontier Romancing SaGa codes](http://www.codefrontier.com/kaizou_code/sfc_romancing_saga/code.htm) - modification codes and the corresponding source for the aa/bb/cc/dd/ee/gg tables in `data/references/jp-site-tables.md`.
- [SFC modification-code blog](http://snescode.blog137.fc2.com/blog-entry-32.html#item) - party, spell, item and equipment cheat-code lists plus an item name table.
- [SFC Cheat Wiki](https://wikiwiki.jp/snes007/%E3%83%AD%E3%83%9E%E3%83%B3%E3%82%B7%E3%83%B3%E3%82%B0%20%E3%82%B5%E3%83%BB%E3%82%AC) - community cheat-code wiki with character-slot layouts and reported RAM addresses.
- [Terimaland Code65816](https://terimaland.com/Code65816/html/PR_SFC_RomancingSaGa1.html) - ASM/ROM modification codes for event, movement, gold-cap and menu patches.

## ROM policy

- JP v1.1: 8 Mbit LoROM, 64 Kbit SRAM, 1 MiB headerless.
- EN: English-patched expanded Rev 1 (DDSTranslation v1.2); size is recorded by preflight, and CRC32 `BAAA8625` plus SHA-256 `e70f37fe...` are pinned in `data/en/config.json`.
- A 512-byte copier header is stripped for analysis and recorded for exact rebuilds.
- The JP and EN targets are extracted independently. JP offsets are never assumed valid for EN.

## License

The project is licensed under the [MIT License](LICENSE); third-party notices and rights are in [NOTICE.md](NOTICE.md). The imported GaiaLabs mapping data under `data/gaia/` carries its upstream MIT terms in [`data/gaia/LICENSE`](data/gaia/LICENSE).

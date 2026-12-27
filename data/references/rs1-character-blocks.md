# RS1 Character Blocks - Record Layout Reference

Companion layout reference to the human-facing per-address guide in [RS1 Character Blocks.md](RS1%20Character%20Blocks.md). It condenses the layout, rules, confidence labels, and open items into one place.

Party-slot WRAM layout for Romancing SaGa (SNES). The six party records occupy `$7E:0000-$7E:02FF`, one `$80`-byte block per slot. This reference also covers the shared party and global fields immediately after the records.

Confidence markers used in the tables:

- **Confirmed** - live-observed and recorded in `data/jp/ram-map.json` / `data/en/ram-map.json`, or byte-checked in the evidence cited below.
- **Observed** - read live or supported by static code plus saved fixtures, but not yet dynamically proven.
- **Reported** - carried from the legacy note or an external table; not yet live-verified.
- **Open** - observed gap or unknown semantics.

## Party slot addresses

Slot numbers are 1-based. `data/jp/ram-map.json` uses 0-based record indices, so slot 1 is record 0. Each record is `$80` bytes:

`slot_base = $7E:0000 + (slot - 1) * $80`

| Slot | Record | Base | End |
| ---: | ---: | --- | --- |
| 1 | 0 | `$7E:0000` | `$7E:007F` |
| 2 | 1 | `$7E:0080` | `$7E:00FF` |
| 3 | 2 | `$7E:0100` | `$7E:017F` |
| 4 | 3 | `$7E:0180` | `$7E:01FF` |
| 5 | 4 | `$7E:0200` | `$7E:027F` |
| 6 | 5 | `$7E:0280` | `$7E:02FF` |

Live-verified RAM-map entries currently cover records 0-3. Records 4-5 follow the same `$80` stride in the legacy note.

## Record field map

Offsets are relative to the slot base. For slot 1 the relative offset is also the low 16 bits of the `$7E` address (for example, `+$26` is `$7E:0026`). A size of 1 is a byte; `u16` values are little-endian.

| Offset | Bytes | Field | Status and notes |
| --- | ---: | --- | --- |
| `+$00..+$07` | 8 | Name glyphs 1-8 | Confirmed. Font-coded 8-byte label; `00` terminates and `FF` pads. Changing it changes only the displayed label; identity is `+$0A`. |
| `+$08..+$09` | 2 | Unassigned gap | Open. Save repack skips it; it read `00 00` in every active and empty record checked. |
| `+$0A` | 1 | Character ID | Confirmed. Index into the 60-record character table at ROM file offset `0x0F2208`, stride 64 (HP at `+1`, defense at `+58`, base stats at `+7..+14`). |
| `+$0B` | 1 | Sex, handedness and equipment-change lock | Confirmed. Packed bits; see below. |
| `+$0C..+$0D` | 2 | Status flags (`u16` LE) | Split confirmed: low byte `+$0C` is the normal-ailment mask; high byte `+$0D` is the persistent/mental mask. Active records read `0000`; empty records read `8000` (death bit). Individual bit labels are reported; see below. |
| `+$0E..+$0F` | 2 | Current HP (`u16` LE) | Confirmed. Roster copy read by the field and menus; same relative offset as the `$7F:6xxx` battle copies. |
| `+$10..+$11` | 2 | Max HP (`u16` LE) | Confirmed. Paired with current HP at `+$0E`. |
| `+$12` | 1 | Parents' classes | Reported legacy encoding (`1F+8M`, `1F+8F`, `2F+8M`, `2F+8F`, etc.; bleeds into male, female, right-handed and left-handed bits through `FF`). Not live-verified. |
| `+$13` | 1 | Unknown; highlighted in status screen | Reported/Open. |
| `+$14..+$15` | 2 | Per-character state word | Observed/Open. Values vary and do not match character-table stats. A read-breakpoint sweep on 2026-12-13 found only the save-screen copy and packer load; no functional reader or bit meaning is known. Not a stat. |
| `+$16..+$1D` | 8 | Saved stats | Confirmed saved copy, packed to SRAM: Strength, Vitality, Dexterity, Agility, Intelligence, Willpower, Compassion, Charisma. |
| `+$1E..+$25` | 8 | Live stat mirror | Confirmed. The status screen reads this copy; the save routine zero-fills it, so none of these bytes are in the per-record save. |
| `+$26..+$2F` | 10 | Current magic levels | Confirmed. One byte per element (see element table); counts to 99 (`0x63`). |
| `+$30..+$39` | 10 | Max magic levels | Confirmed. One byte per element; counts to 99 (`0x63`). A Magic page opens only when the max level and spell mask are nonzero. A stored `0x64` (100) displays as `99/99`. |
| `+$3A..+$43` | 10 | Learned-spell masks | Confirmed. One byte per element; `00` = none, `FF` = all. Bit 0 (`01`) is the first spell through bit 7 (`80`) as the eighth spell in ascending list order. |
| `+$44` | 1 | Unknown | Open. |
| `+$45..+$52` | 14 | Armor slots | Reported. Seven 2-byte pairs: item ID then Off/On byte; offsets below. |
| `+$53..+$62` | 16 | Weapon slots | Confirmed. Eight 2-byte pairs: item ID then uses/level; offsets below. IDs `00`-`1F` are weapons and shields; `FF` marks an empty slot. Separate from the party inventory at `$7E:101D`. |
| `+$63..+$65` | 3 | Unknown gap | Open. |
| `+$66` | 1 | Defense (status screen) | Reported. |
| `+$67` | 1 | Armor weight | Reported. |
| `+$68` | 1 | Defense-related (changes with gear) | Reported/Open. |
| `+$69..+$7F` | 23 | Unknown gap | Open. |

These rows cover all 128 bytes (`$00..$7F`) of each slot.

### Sex, handedness and equipment-change locks (`+$0B`)

| Value or bits | Meaning |
| --- | --- |
| `0x00` / `0x40` / `0x80` / `0xC0` | Male/right-handed / Male/left-handed / Female/right-handed / Female/left-handed |
| `0x10` | Refuses armor changes |
| `0x20` | Refuses weapon changes |
| `0x30` | Refuses both; combined with `0x80` this gives `0xB0` |

The status screen masks this byte twice: `0x80` for Sex and `0x40` for Handedness. The equipment refusal gates the A press that would open a change (the weapon and armor pages still open); it does not hide the page.

### Status flag bits (`+$0C..+$0D`)

| Mask | `+$0C` low byte (normal) | `+$0D` high byte (persistent/mental) |
| ---: | --- | --- |
| `0x01` | Phantom | Panic |
| `0x02` | Meditation | Charm |
| `0x04` | Poison | Possession |
| `0x08` | Transform | Fled |
| `0x10` | Sleep | Marionette |
| `0x20` | Paralysis | Knockout |
| `0x40` | Curse | Petrify |
| `0x80` | Blind | Death |

Active records read `0x0000`; empty records read `0x8000` (the `+$0D` death bit). The labels are reported from Tiger's Nest page 28; the battle-copy display consumer at `$03:B87E` is observed, and the lower-bit labels are not yet live-confirmed.

## Element order and magic offsets

Add the slot base to each relative offset. The ten elements are stored in this order in all three blocks:

| Index | Element | Current magic level | Max magic level | Learned-spell mask |
| ---: | --- | --- | --- | --- |
| 0 | Fire | `+$26` | `+$30` | `+$3A` |
| 1 | Water | `+$27` | `+$31` | `+$3B` |
| 2 | Earth | `+$28` | `+$32` | `+$3C` |
| 3 | Wind | `+$29` | `+$33` | `+$3D` |
| 4 | Light | `+$2A` | `+$34` | `+$3E` |
| 5 | Dark | `+$2B` | `+$35` | `+$3F` |
| 6 | Evil | `+$2C` | `+$36` | `+$40` |
| 7 | Spirit | `+$2D` | `+$37` | `+$41` |
| 8 | Sorcery | `+$2E` | `+$38` | `+$42` |
| 9 | Mirage | `+$2F` | `+$39` | `+$43` |

## Armor and weapon slot offsets

All offsets are relative to the slot base. For slot 1 they are also the `$7E:00xx` addresses.

### Armor slots (`+$45..+$52`)

| Piece | Item ID | State byte |
| --- | --- | --- |
| Head | `+$45` | `+$46` |
| Body | `+$47` | `+$48` |
| Arms | `+$49` | `+$4A` |
| Feet | `+$4B` | `+$4C` |
| Neck | `+$4D` | `+$4E` |
| Ring | `+$4F` | `+$50` |
| Shield | `+$51` | `+$52` |

The state byte is labeled "Off/On?" in the legacy note; its exact meaning is not live-verified.

### Weapon slots (`+$53..+$62`)

| Weapon slot | Item ID | Uses/level |
| ---: | --- | --- |
| 1 | `+$53` | `+$54` |
| 2 | `+$55` | `+$56` |
| 3 | `+$57` | `+$58` |
| 4 | `+$59` | `+$5A` |
| 5 | `+$5B` | `+$5C` |
| 6 | `+$5D` | `+$5E` |
| 7 | `+$5F` | `+$60` |
| 8 | `+$61` | `+$62` |

The weapon item ID indexes the 504-slot shared name table directly (JP ROM file offset `0x0E4A20`, stride 10). IDs `00`-`1F` are weapons and shields; `FF` is empty. This block is separate from the 62-slot consumable inventory at `$7E:101D-$7E:1098`.

## Magic page display observations

- The EN late-game Save 3 (2026-12-13) matched the current/max pairs at `+$26..+$39` for Fire, Water, Earth, Wind, Light, Spirit, Sorcery and Mirage. Examples: Barbara Fire 99/99; Guella Ha Water 51/51 and Claudia 99/99; Aisha Earth 99/99; Guella Ha Wind 50/50; Light Guella Ha 15/15, Sif 10/10, Claudia 25/25, Aisha 66/66; Spirit Guella Ha 30/30, Sif 15/15, Claudia 30/30, Aisha 37/37; Sif Sorcery 99/99; Claudia Mirage 99/99.
- Dark and Evil never open in a normal save because every party member reads `00` in the `+$3F`/`+$40` masks. Writing the mask and current/max pair on Barbara's record 5 forced both pages:

| School | Forced write (current/max) | Printed |
| --- | --- | --- |
| Dark | `+$2B/+$35 = 0B/0B` | Dark 11/11 |
| Dark | `+$2B` changed to `2A` (max remains `0B`) | Dark 42/11 |
| Evil | `+$2C/+$36 = 16/16` | Evil 22/22 |
| Evil | `+$2C` changed to `0B` (max remains `16`) | Evil 11/22 |

- Each page listed its school's eight spells, and the spell numbers scaled with the current level, so that column is computed.
- The left number is the current `+$26` row and the right number is the max `+$30` row: with `+$26/+$30 = 2A/07`, the Fire page printed `42/ 7` after reopening. Stored `0x64` (100) is capped at `99/99`.
- Learned-spell mask bit `i` selects that element's i-th spell in ascending list order (`01` = first, `80` = eighth). This was tested on Fire (Hellfire through Incinerate), Evil (Poison Gas / Death Hand) and Water (`07` = Healing Water, Strength Water, Rain Call). A page also needs a nonzero max level at `+$30..+$39`.
- The older "Current MP" and "Max MP" labels are withdrawn; these bytes are elemental magic levels.

## Shared party and global fields

| Address | Bytes | Field | Status and notes |
| --- | ---: | --- | --- |
| `$7E:0F22-$7E:0F23` | 2 | Attract-sequence counters | Reported/legacy. Old note says both bytes count upward during the attract sequence and stop at `44 04`; exact width and meaning are unverified. |
| `$7E:1000-$7E:1005` | 6 | Current party formation cells 1-6 (3x3 grid positions) | Observed. Two RAM-map rows: `party_formation_members_1_4` (`$7E:1000-$7E:1003`) and `party_formation_members_5_6` (`$7E:1004-$7E:1005`). `$00:C0B0` copies the low nibble of the six pending cells at `$7E:1687-$7E:168C` into `$1000-$1005`; `$09:F44D` reads `$7E:1000 + member` (`LDA $00:1000,X` at `$09:F468`). Saved with the global block at `slot+0x800..0x805` (`world.formation` in the save editor). Distinct from the pending cells. |
| `$7E:1006-$7E:1007` | 2 | Gold (`u16` LE) | Confirmed. The 9,999 display cap is enforced where gold is added; writing `FFFF` makes the display read past the cap. |
| `$7E:1008` | 1 | Jewels | Confirmed live; the menu displayed 0 while this byte was `00`. |
| `$7E:1009-$7E:100A` | 2 | Field-map word (`u16` LE: low byte map id, high byte map kind/group) | Observed (RUNBOOK 5.26 69-block audit). `$01:801F` reads `$1009` into `$15F0` and calls map handler `$BAD6`; `$01:BB24`/`$01:BB70` write it back; the 4-byte map-table entries at `$19:E800` are indexed by `(word - $0500) * 4`. Saved at `slot+0x809..0x80A` and modeled as `world.mapWord` in the save editor. Distinct from `$7E:1681`. |
| `$7E:100B` | 1 | Map coordinate X (left/right) | Confirmed live. Read `40` at Crystal City; walking right raises it. |
| `$7E:100C` | 1 | Map coordinate Y (up/down) | Confirmed live. Read `34` at Crystal City; walking down raises it. |
| `$7E:100D-$7E:101C` | 16 | Four stored vehicle records | Observed. Four 4-byte records (`vehicle_record_1`..`vehicle_record_4` at `$7E:100D/$1011/$1015/$1019`): 16-bit LE field-map word, X, Y. `$01:82B3` initializes all four to map `$08FE`, X `$38-$3B`, Y `$40`; `$01:846C/$846F` writes the map word and `$01:8472/$8475` writes X for record `(vehicle-1)*4`; `$01:BD85..$BD8E` updates the active vehicle record. Saved at `slot+0x80D..0x81C`; records 1-2 read map words `$0600` and `$069D` in the saved fixture. |
| `$7E:101D-$7E:1098` | 124 | Party inventory (62 slots x 2 bytes) | Confirmed. Each slot is item ID then quantity. The ID indexes the 504-slot shared name table directly (JP `0x0E4A20`, stride 10); `FF` marks an empty slot. Slot n ID address = `$7E:101D + 2*(n-1)`. |
| `$7E:109D-$7E:109E` | 2 | World-map region unlock bitfield | Confirmed. 16-bit LE bitfield with 13 map bits; see [rs1-map-tables.md](rs1-map-tables.md) for the bit list and safe-entry values. |
| `$7E:109F-$7E:10A8` | 10 | Area-condition/unlock bytes | Confirmed per map table. One byte per pair of country IDs; see [rs1-map-tables.md](rs1-map-tables.md). |
| `$7E:10FC` | 1 | Vehicle | Reported: `00` walk, `01` horse, `02` wagon, `03` ship, `04` Lady Luck. |
| `$7E:1122` | 1 | Message speed | Reported: `00` fastest, `0F` slowest (legacy note adds "I think"). |
| `$7E:1125-$7E:1126` | 2 | Event battle rank (`u16` LE) | Confirmed. Read when entering a map that forces a world-state check; editing it changes world state only on entry. Replaces the legacy "Battle Count" label. |
| `$7E:1687-$7E:168C` | 6 | Pending formation cells, members 1-6 | Confirmed. Values `50`-`58` (80-88 decimal) select formation cells 1-9. |

## Open items

- Record gaps still unassigned: `+$08..+$09`, `+$44`, `+$63..+$65` and `+$69..+$7F`.
- `+$13` is reportedly highlighted in the status screen; `+$14..+$15` is an observed state word with no known reader. Neither is explained.
- Armor state bytes (`+$46`, `+$48`, ..., `+$52`) and `+$66..+$68` come from the legacy note and are not live-verified.
- Individual status-flag labels are reported; only the active/empty values and the battle-copy display consumer are observed.
- Legacy shared rows (`$7E:0F22-$7E:0F23`, `$7E:10FC`, `$7E:1122`) remain unverified.

## Sources

- `data/jp/ram-map.json` and `data/en/ram-map.json` (124 entries per target) are the canonical live-observed RAM map and hold the full evidence notes for the confirmed rows.
- [rs1-map-tables.md](rs1-map-tables.md) holds the map and area unlock bit tables.
- [RS1 Character Blocks.md](RS1%20Character%20Blocks.md) is the human-facing per-address guide that this reference complements.
- The raw appended scratch block from the legacy note was moved to `work/artifacts/character-blocks-raw-scratch.txt` (local, gitignored).
- Legacy lead for the `$7E:1000-$7E:1005` formation rows: [CodeFrontier Romancing SaGa codes](http://www.codefrontier.com/kaizou_code/sfc_romancing_saga/code.htm); the current evidence is the RAM-map code references and saved fixtures.

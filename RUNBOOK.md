# RS1 Baserom Runbook

Status: Tier 1 has both ROMs, byte-perfect rebuilds, a confirmed 60-slot character dump, and nine proven text families (JP monster, item, town, technique, template and area names; EN monster, item and town). The structurally verified `0xC8060` country/town-symbol inventory is recorded in `data/jp/text.json` with its seven country labels and all 35 town-symbol identities decoded; `data/en/text.json` records the same 42 records with the 35 identities transferred and the seven English country labels decoded as Bafal, Frontier, Kjaraht, Knights Dominion, Valhalland and Rosalia. All 65 EN town-block labels are decoded from the patch's two-line font page, including Bayre Plateau, Kaklim Desert, Galessa Steppes, Crystal City and Crystal Lake. The Tier 1 gate passes. JP bank `$1E` now carries a tracked display-object decoder and ASCII `.asm` export (257 pointer roots, 544 streams, 98.09% of the 11,261-byte script pool decoded; 5.33). The command-pool `.asm` export includes the 171 bank-`$00` command handlers and 4862 decoded text runs (5.24.10). Tiers 2-5 release presets have contracts, not implementations; the EN-only `debug-en` development preset is implemented (10.4).

This document is the authoritative procedure for the project. When behavior and this file disagree, fix one of them in the same change. All paths are relative to `projects/rs1-baserom/` unless stated otherwise.

## 1. Goal and boundaries

Build a reproducible Romancing SaGa (SFC) base-ROM workspace with five independently selectable tiers:

1. Foundation: extraction, rebuild, maps, dumps, indexes.
2. Bugfix: objective defects only.
3. QoL: optional convenience, vanilla balance.
4. SFC Restoration: cut content with SFC evidence.
5. Expansion: new systems and content built on the base game.

Non-goals:

- Distributing ROM images, extracted graphics, scripts or third-party patches.
- Porting the WonderSwan Color version or Minstrel Song into the SFC engine.
- Stacking third-party IPS/BPS patches on the baserom.
- Assigning B-side protagonist IDs before the character table is dumped.
- Treating WSC or Minstrel Song as proof of SFC developer intent.

## 2. Inputs and evidence

### 2.1 Canonical targets

| Target | ROM | Role |
|---|---|---|
| `jp` | Japanese v1.1, 8 Mbit LoROM, 64 Kbit SRAM, 1 MiB headerless | Canonical offsets and JP-patch reference |
| `en` | English-patched expanded Rev 1, DDSTranslation v1.2 | English "Mastered" edition |

Both are equal build targets with separate extraction directories. The JP map is not assumed valid for EN. The EN patch expands and relocates data; preflight records its actual size, header and hashes.

A 512-byte copier header is stripped for analysis, recorded byte-for-byte, and can be reattached on rebuild with `--with-copier-header`.

### 2.2 Evidence statuses

Every claim in `data/references/patches/inventory.json` carries one status:

| Status | Meaning |
|---|---|
| `confirmed` | Direct SFC ROM evidence, a local asset, or a primary document |
| `corroborated` | Two or more independent secondary sources agree |
| `reported` | One secondary source or an unverified shared-thread claim |
| `contradicted` | A better source or the actual data disproves it |
| `blocked` | The source cannot be read under the workspace policy |
| `design` | A proposal, not an evidence claim |

Decisions are `adopt`, `decompose`, `reimplement`, `reject`, `defer`, `reference-only` or `record`.

### 2.3 Evidence ladder

Prefer, in order:

1. Direct observation in the extracted SFC ROM.
2. Official manuals and contemporaneous documentation.
3. WSC behavior, as a reference for a restored thread.
4. JP patch behavior, as a reference implementation.
5. Minstrel Song, as a reimagining reference.
6. Shared conversations and unsourced summaries.

A lower rung never overrides a higher one. A contradicted claim stays in the inventory with a note; it is not deleted.

### 2.4 Source blacklist

Do not retrieve from `tcrf.net`, `datacrystal.romhacking.net`, `romhacking.net`, `romhack.ing` or `weirdgloop.org`. Local captures already in the workspace may be read. Cite the secondary source instead of the blocked host.

## 3. The five tiers

| Tier | Name | Default | Release label | Gate | Modules |
|---|---|---|---|---|---|
| 1 | Foundation | Yes | Data map | `tier1` | none |
| 2 | Bugfix | Off | Bugfix | `tier2` | `fixes` |
| 3 | QoL | Off | QoL | `tier3` | `qol`, `randomizer` |
| 4 | SFC Restoration | Off | Restoration | `tier4` | `restoration-core`, `restoration-world`, `restoration-magic` |
| 5 | Expansion | Off | Expansion | `tier5` | `systems`, `protagonists`, `minstrel`, `economy` |

Tier 1 is the gate for everything else. No gameplay patch lands before the rebuild is byte-perfect and the character table is dumped. Tier 4 is the clean restoration target. Tier 5 sits on top as modules, not forks.

Tiers are cumulative only through explicit presets. A Tier 5 build does not silently include QoL, and a Restoration build does not silently include Expansion.

## 4. Repository and build model

### 4.1 Data roots

| Path | Contents |
|---|---|
| `data/common/` | Tiers, presets, schemas, character seed, shared policy |
| `data/jp/` | JP config, region map, character locator, text map, RAM map, `tables/index.json`, `code/index.json` |
| `data/en/` | EN config, region map, character locator, text map, RAM map, table index and a code index transferred from JP |
| `data/gaia/` | GaiaLabs JP mapping data from [GaiaLabsDev/gaia-games](https://github.com/GaiaLabsDev/gaia-games) `games/rs1` (blocks, names, notes; published at [gaialabsdev.github.io/games/rs1](https://gaialabsdev.github.io/games/rs1/)) for the optional Gaia engine; see `NOTICE.md` |
| `modules/` | One `module.json` contract per module |
| `data/references/` | Reference tables (JP site tables, map tables, character blocks), Tiger manifest, patch inventory, Fated behavior log, offset leads |
| `data/references/local/` | Local-only downloads, third-party captures and third-party tools; ignored through `.git/info/exclude` and never published |
| `src/` | Zero-dependency ESM toolchain |
| `tools/ghidra/` | Ghidra bank slicer, entry-point mode table, Jython postscript |
| `work/` | Generated output root: `work/extracted/`, `work/rebuilt/`, `work/build/` and `work/artifacts/`; gitignored |

### 4.2 Region partition

`regions.json` declares only regions that have a source. The builder adds a full 32 KiB bank partition, carves declared regions out, and validates that the result covers the ROM exactly once.

- Unmapped banks are explicit mapping debt, not padding.
- A short final bank is an explicit `tail` region.
- Overlapping, out-of-range or gapped maps are rejected before extraction.
- Coverage is reported as mapped percent. A 0.1 percent mapped ROM is expected at the start.

As mapping improves, add a region with `id`, `kind`, `start`, `end`, `status`, `tier`, `note` and `evidence`. The bank partition adjusts automatically.

### 4.3 Extract and rebuild

`extract` writes one file per region plus `rom.json`, `regions.json` and `coverage.json`.

`rebuild` checks every region's length and SHA-256, concatenates in order, and compares the result to the recorded source SHA-256. It refuses to write on any mismatch. A byte-perfect rebuild is therefore a property of the extraction, not a claim.

### 4.4 Module contract

Every module declares:

| Field | Meaning |
|---|---|
| `id` | Stable module id |
| `tier` | 2-5 |
| `releaseLabel` | Must match the tier label |
| `status` | `planned`, `scaffolded`, `in-progress`, `verifying`, `released`, `reference` |
| `targets` | Optional target restriction: `jp` or `en`; omitted means both |
| `summary` | What the module changes |
| `requires` | Hard dependencies, resolved automatically |
| `recommends` | Warnings only |
| `provides` | Capabilities other modules can rely on |
| `conflicts` | Modules that cannot be selected together |
| `owns` | ROM ranges, RAM ranges, event flags and text IDs |
| `mappingDebt` | Addresses and structures that must be located before a patch |
| `patches` | Byte-level operations, applied in dependency order |
| `evidence` | Claims with status and references |
| `acceptance` | What must be true before release |

Validation fails on duplicate ids, unknown dependencies, cycles, duplicate `provides`, unknown targets or preset/module target mismatches, overlapping ownership, invalid patches, and contradicted claims marked `adopt`. A patch may not overlap another patch.

### 4.5 Presets

| Preset | Tiers | Modules |
|---|---|---|
| `vanilla` | 1 | none |
| `fixes` | 2 | `fixes` |
| `qol` | 2-3 | `fixes`, `qol` |
| `restoration` | 2, 4 | `fixes`, `restoration-core`, `restoration-world`, `restoration-magic` |
| `fated-parity` | 2-3 | `fixes`, `qol`, `randomizer` |
| `expansion` | 2, 4-5 | restoration plus `systems`, `protagonists`, `minstrel`, `economy` |
| `mastered` | 2-5 | all non-conflicting modules |
| `debug-en` | 3 | `debug-en` (EN only; development, not a release preset) |

The randomizer conflicts with B-side protagonists and Minstrel events. It is never in a release preset. `debug-en` is EN-only and a development tool: it is not part of any release preset, and a JP build is rejected before output.

`build` first proves the baseline, then applies patches. A build with zero patches writes the verified vanilla baseline and reports `changedBytes: 0`; that is a scaffold state, not a completed module.

### 4.6 Data map: ROM, RAM and tables

The data map is split by what a fact describes, not by which file was easiest to write.

| Part | File | Holds |
|---|---|---|
| ROM | `data/<target>/regions.json` | Semantic regions over the byte partition: `id`, `kind`, `start`, `end`, `status`, `note`, `evidence` |
| RAM | `data/<target>/ram-map.json` | Work-RAM addresses: `cpuAddress`, `wramOffset`, `width`, `name`, `kind`, `meaning`, `evidenceStatus`, `codeRefs`, `verifiedBy` |
| Tables | `data/<target>/tables/index.json` | Registry of known ROM tables: `location`, `record` (stride, count, terminator, layout), `codec`, `dataHome`, `evidenceStatus` |
| Code | `data/<target>/code/index.json` | Routine boundaries and every `JSR`/`JSL` site: `id`, `cpuAddress`, `fileOffset`, `kind`, `stub`, `evidenceStatus`, `sources`, `instructions`, `body`, `forwardsTo`, `callers`, `callees`; plus a `calls` array with `from`, `op`, `target`, `resolution`, `entryId` and, for a call that lands on a jump, `through` |

Schemas are `data/common/schema/region.schema.json`, `ram-map.schema.json`,
`table-index.schema.json` and `code-index.schema.json`.

Rules:

- One home per fact. A table's data stays in the file named by `dataHome`; the registry
  records shape and location and never copies the records.
- `confirmed` requires a method. A confirmed RAM entry carries `verifiedBy`, and `check`
  warns when it does not.
- `codeRefs` names the code that touches the address. It is the difference between a map
  and a list of numbers, and it is the field most often deferred. Leave it empty rather
  than guessing.
- RAM evidence statuses are `confirmed` (a breakpoint hit or a differential observation),
  `observed` (read live, meaning unproven), `reported` (external only) and `contradicted`.
- `mappingDebt` records what is known to be missing, with the failed search attached so it
  is not repeated.
- `check` validates both files: address and offset must agree, spans must not silently
  overlap, and every `dataHome` must exist.

Current totals are generated in the README progress table (`npm run progress`;
`npm run progress:check`). This section records the map structure and provenance
rather than duplicating those counters. Open mapping-debt rows are tracked in each
target's RAM map.

JP declares semantic regions inside the full bank partition, and EN declares its
own region set for the expanded ROM. JP's routine inventory covers the indexed
code banks, with data-bank rows for banks 18 and 25; the latter carries the
town/symbol structures. EN's code index is transferred from JP for the
byte-identical banks (2, 4, 9 and 18), with partial rows for banks 0, 1 and 3
carrying the 775 byte-identical JP bodies, the byte-identical external call
targets, the 46 reviewed differing bodies (with 159 decoded call sites), 21
continuation entries (with 17 decoded call sites) and 98 independently decoded
partial-bank entries (with 147 decoded call sites). The EN town-block family sits
at the JP pointer table and block offsets, and every label decodes from the
patch's two-line font page; the country/town-symbol family sits at the identical
pointer table, with byte-identical symbol records and English country labels
decoded from the live label pages. Both are registered as tables.

Progress is uneven by design. Twenty-eight JP and five EN tables are registered and confirmed,
and the six JP and three EN text families round-trip byte-identically; code banks, RAM entries
and ROM byte naming remain partial. Because a newly discovered bank or address
moves its denominator, those percentages are a map-depth gauge, not a
completion estimate. Regenerate the README table with `npm run progress`;
`npm run progress:check` fails when the block is stale.

Coverage is the weak axis here and provenance is the strong one. A third-party wiki map is
far broader than anything in this repo, but its rows carry no per-fact evidence status and
no reader column; ours carries both, at the cost of covering almost nothing. Treat such
maps as leads for where to look, never as the record.

The `codeRefs` column needs a disassembly, so it stays mostly empty until code and data
separation is done. Section 5.12 is the downstream visualization for this same data.

## 5. Tier 1: Foundation

### 5.1 Preflight

Run `preflight` against each target before any other ROM work. It records:

- Headerless size, copier header presence, SHA-256 and CRC32.
- LoROM/HiROM candidate scoring and the selected header.
- Title, map mode, ROM type, ROM size code, SRAM size code, country and version.
- Checksum, complement, both standard checksum sums, and the full-file sum.
- Native and emulation vectors, including reset.
- Warnings where the header disagrees with the declared target.

The verifier accepts three checksum conventions: fields zeroed, fields set to `0xFF`, and the full-file sum including the fields. Romancing SaGa's JP releases use the full-file variant.

The JP target pins CRC32 `9684526D` and its SHA-256 in `data/jp/config.json`; the EN target pins CRC32 `BAAA8625` and its SHA-256 in `data/en/config.json`. A mismatch against a pinned identity is an error.

A checksum mismatch is a warning, not an automatic failure: patched and expanded ROMs may carry a stale checksum. A wrong title or a size outside the declared range is an error.

Output: `work/artifacts/preflight-<target>.json`.

### 5.2 Header, vectors and bank map

JP declares 102 regions (41 mapped, 61 partial) and EN declares 11 (5 mapped, 6 partial). JP's mapped set holds the SNES header (`0x7FC0-0x7FE0`), the vector table (`0x7FE0-0x8000`), the character table, item/technique names, monster names, town blocks, the command-pool boundary, the bank-`$1C` name text blocks, the bank-`$1D`/`$1E` lookup and record tables, and the directly-read palette/tile blocks, bank-18 tables and bank-1F tiles mapped in 5.36; EN maps the five regions that transfer (header, vectors, character table, item/technique names, monster names). The six code spans (banks 0, 1, 2, 3, 4 and 9) are `partial` on both targets and record how much of each span is actually routine bodies. The remaining partial bytes are the outer-bank graphic/audio/data regions of 5.36 and the code spans. JP maps 87,494 bytes (8.34%) inside a 113-piece partition (102 declared regions merged with the bank cuts) and EN maps 15,040 bytes (0.96%) inside a 64-piece partition; the JP bytes inside partial regions (823,372) and the 122,871 EN code-span bytes are named but not counted as mapped. Named JP bytes total 910,866 (86.9%); 137,710 JP bytes remain unmapped in banks `$00-$04`, `$09`, `$12` and `$19`. This is deliberate: the guide's story data and the ROM layout are independent evidence.

`data/references/offsets/leads.json` records reported addresses from the romancing @Wiki struct supplement: the event-battle conversation table at `0x4AC00-0x4AEFF`, enemy spell usage at `0xEF550-0xEF64F`, and the chest gold encoding. They are leads, not mapped regions, and must be confirmed on the target ROM before use.

### 5.3 Byte-perfect rebuild

Acceptance for each target:

1. `extract` covers the ROM exactly once.
2. `rebuild` writes a ROM whose SHA-256 equals the source.
3. `verify` rechecks every region hash.
4. A deliberately modified region file is refused, not silently rebuilt.

The repository test proves this on a synthetic 1 MiB LoROM with a valid header and checksum. It also verifies the known-good JP v1.1 dump when that ROM is present locally; the check is skipped in CI because ROMs are not committed.

### 5.4 Character table dump

This is mandatory before any B-side protagonist work.

#### Known ID space

The confirmed IDs are:

| ID | Character | Role |
|---|---|---|
| `0x00`-`0x07` | Albert, Jamil, Gray, Hawke, Aisha, Claudia, Barbara, Sif | Protagonists |
| `0x08`-`0x11` | Diana, Galahad, Myriam, Guella-Ha, Elman, Dowd, Sylvan, Brau, Theodore, Neidhart | Subcharacters |
| `0x12`-`0x13` | Schiele, Haoran | Full NPC data, never join in vanilla |
| `0x14`-`0x15` | Jean, Raphael | Subcharacters |
| `0x16`-`0x19` | empty | Blank record template |
| `0x1A` | Schirach placeholder | Lone `0x01` flag, no HP or stat record |
| `0x1B` | Death placeholder | Blank record; no stat record |
| `0x1C`-`0x1E` | Red Mage, Soldier 1, Soldier 2 | Enemy data |
| `0x1F`-`0x3B` | empty | Blank record template |

The table is 60 slots from `0x0F2208` to `0x0F3107`, stride 64, HP at `+1`. Slots `0x1F`-`0x3B` are blank, and the next table begins at `0x0F3108`. The shared-thread claim of a 24-entry table ending at `0x17`, with six free generic slots at `0x12-0x17`, is wrong and is recorded as contradicted. The six generic name entries are real, but they are not distinct populated records in this table and must not be inferred.

Schiele and Haoran each have 100 HP, a Rapier and out-of-party growth in the documented stat rows. That is evidence of data, not evidence that the SFC intended either as a protagonist.

#### Discovery

`characters discover` uses the 25 known HP values as a sequence fingerprint. It tries:

- The sparse layout, where empty IDs still occupy record slots (`0x00-0x1E`).
- The compact layout, where records are packed without empty slots.
- Strides from 16 to 128 bytes in 2-byte steps.
- HP field offsets 0, 1, 2, 4, 6 and 8.

A candidate must match at least 20 of 25 HP values, including the first four. Results are ranked by matches, confidence, HP offset and offset.

An HP-only fingerprint can alias: shifting the table start and the HP field by the same amount produces the same matches. The confirmed record starts with the packed sex/hand byte, so HP is at `+1`; the built-in scan is an alias finder, not a confirmation. Use the confirmed locator values for a dump.

#### Confirmation

Before writing a locator as confirmed:

1. Check father and mother class bytes against the documented classes for at least four records.
2. Check the base-stat row, defense and weight against the documented rows.
3. Record `tableOffset`, `stride`, `hpOffset`, `recordLayout`, `slotCount`, `confidence` and `confirmedBy` in `data/<target>/character-locator.json`.
4. Re-run `characters dump` and verify that HP matches the seed for every populated record and that blank slots are enumerated.

`layout-v1` is the confirmed record layout:

| Offset | Field |
|---|---|
| `+0` | packed sex/handedness (`X0`) |
| `+1`-`+2` | HP, u16le |
| `+3` | packed parents (`XY`: mother high nibble, father low nibble) |
| `+7`-`+14` | base stats (腕-魅) |
| `+58` | defense |
| `+59` | weight |

Bytes `+4`-`+6` and `+15`-`+57` remain unmapped. The dump enumerates all 60 slots, including blank records, and records `slotStatus`, raw hex, decoded fields, offsets, confidence and unresolved items. A blank slot is either all zeroes or the observed 36-zero / 14-`0xFF` / 14-zero template.

Output: `work/artifacts/characters-<target>.json`.

#### Free-slot audit

Do not assign a B-side ID from the seed alone. The dump must establish:

- Which IDs have real records and which are blank.
- Where the six generic names sit; they are not populated records in `0x00`-`0x3B`.
- Whether Schirach has a separate record from Schiele; `0x1A` is flag-only, not a stat record.
- The table ends at `0x3B`; no populated character record exists beyond `0x1E`.
- Which records can be relocated without breaking event references.

Only then can `modules/protagonists` choose four candidates.

### 5.5 Text-family map

Current state: `located` for both targets. The Tier 1 text criterion passes.

| Target | Family | Range | Record | Slots | Codec |
|---|---|---|---|---|---|
| `jp` | `jp-monster-names` | `0x0E6340`-`0x0E6ABF` | 192 x 10 B | 192 non-empty, 1 full | `rs1-kana-kanji` |
| `jp` | `jp-item-technique-names` | `0x0E4A20`-`0x0E5DCF` | 504 x 10 B | 471 non-empty, 33 empty, 20 full | `rs1-kana-kanji` |
| `jp` | `jp-technique-names-80` | `0x0E5E20`-`0x0E6140` | 80 x 10 B | 43 non-empty, 37 empty, 0 full | `rs1-kana-kanji` |
| `jp` | `jp-template-names` | `0x0E6140`-`0x0E61F8` | 23 x 8 B | 22 non-empty, 1 empty, 0 full | `rs1-kana-kanji` |
| `jp` | `jp-area-names` | `0x0E6D40`-`0x0E70A0` | 108 x 8 B | 100 non-empty, 8 empty, 18 full | `rs1-kana-kanji` |
| `jp` | `jp-town-blocks` | `0xC8040` pointer table; `0xC80D0`-`0xC85DF` blocks | 16 pointers + 65 x 16 B blocks | 65 data blocks + 16 EOB (81 slots) | `rs1-town` |
| `en` | `en-monster-names` | `0x10A400`-`0x10AFFF` | 192 x 16 B | 192 non-empty, 3 full | `ddst-latin` |
| `en` | `en-item-technique-names` | `0x108000`-`0x109F7F` | 504 x 16 B | 471 non-empty, 33 empty, 11 full | `ddst-latin` |
| `en` | `en-town-blocks` | `0xC8040` pointer table; `0xC80D0`-`0xC85DF` blocks | 16 pointers + 65 x 16 B blocks | 65 data blocks + 16 EOB (81 slots), 14 full | `rs1-town-en` |

The structurally verified `0xC8060` inventory is recorded separately under `countryTownSymbols`: 16 map pointers, 42 five-byte records (7 country strings and 35 town symbols); the country labels and all 35 town-symbol identities are decoded.

The two monster tables align slot for slot. Both have 192 non-empty slots. The JP table has 9 `0x3F`-prefixed kanji pairs, and the EN table gives the translated name for every slot. Examples: slot 0 is `6B E8 72` / "Zombie"; slot 157 is `3F 4E 3F 4D 3F 74` / "Imperial Soldier"; slot 186 is `3F 32 3F 33` / "Giant". The full crib list is in `data/jp/text.json` and `data/en/text.json`.

The JP item family is the counterpart of the EN 504-slot table at `0x108000`. It is a shared name table, not item-only: slots `0xCA` and above are locations. The shared name-page map decodes 471 non-empty slots and leaves 33 empty; the decoded table is in `data/jp/item-technique-names.json`, aligned slot for slot with the EN names. Cribs cover slots 0-2 (レイピア, エストック, ヴェルニーレイピア), `0x80`-`0x89` (リングメイル through 死の鎧), `0xB0`-`0xC9` (デステニィストーン through フロンティア) and `0xDB` (アイテム219). Where the ROM stores a kana reading (きのたて, きずぐすり, せきかをとく, 死のよろい), the crib keeps the ROM text and records the guide spelling in `guideText`.

The EN table decodes all 471 non-empty slots. Twenty-one slots carry codes outside the letter rows: `0xBE`-`0xC7` are the digits 0-9, and `0xD7`/`0xD8`/`0xDC` are the `le`/`ll`/`in` ligatures, so the dump reads `Item 42`, `Intelligence Book`, `Special Gauntlet1` and `Illusory Lightning`. The evidence is the live item-menu font page at VRAM `0x4000`; the saved state is `work/artifacts/rs1-en-itemmenu-20261211.mss` (frame 53191, VRAM SHA-1 `f0342d08ddee2e077b21b4d6df5e6422e532fa55`), the page render is `work/artifacts/rs1-en-item-font-page-20261211.png` and the ligature crop is `work/artifacts/rs1-en-item-ligatures-20261211.png`.

The JP town family is the 16-byte map overlay structure from the `rs1re.txt` reference (the local scratch copy is not retained):

- `0xC8040`: 16 little-endian pointers, one per display map.
- Pointer values are `$8000`-based SNES addresses in bank `$19`; file offset = `0xC0000 + pointer`.
- Each map is a list of 16-byte blocks ending with a block whose first byte is `0xFF`.
- Block layout: `0x00` type, `0x01` condition mask, `0x02` tile H, `0x03` tile V, `0x04`-`0x0D` 10-byte string, `0x0E` global 1, `0x0F` global 2.
- The 16 maps contain 65 blocks and 16 `0xFF` end-of-block records. All conditions are one of `0x01`, `0x02`, `0x04`, `0x08`; all positions are `<= 0x3F`; all strings are `0x00`/`0xFF`-terminated within 10 bytes and `0xFF`-padded.
- The `0xC8060` table is the separate 5-byte country/town-symbol block family; it is not part of this family.

The EN family sits at the same addresses: all 16 pointer words are byte-identical to JP and every
block is at its JP offset, so the patch relabelled the family in place rather than moving it. Kind,
condition and the two dispatch bytes match JP in all 65 blocks; 34 horizontal and 20 vertical
positions moved, and 566 bytes differ inside the 10-byte string fields. Fourteen EN labels fill all
ten string bytes with no `0xFF` padding, against none in JP. Bytes `0x80`-`0x99` render A-Z (for
example `0xC83EB` is MELVIR, `0xC840B` is MAZEWOOD and `0xC841B` is AUREFONT), `0x9A` is an
apostrophe (`ASSASSINS' GUILD` at `0xC81CA`), `0x9B` renders `.` (`MT.TOMAE`, `MT.SCURVE`) and
`0x9C` renders a space (`TO LOBAN`, `CORAL SEA`). Codes `0x01`-`0x38` are not single letters: the
patch redirects `$00ED5A` to `$20:9100`, which looks the code up in the 64-word pair table at
`$20:F000` (57 valid entries, `0x00`-`0x38`) and draws two tiles. The high byte is the top line and the low byte the bottom line, so
`0xC817A` (`05 06 8E 8D 93 88 84 91`) reads `TO` over `FRONTIER`, and `0xC82EA` (`1C 1D ...`) reads
`TO` over `NORTHPOINT`. All 65 labels decode; the 16 two-line labels are listed in 5.15.

Codec rules:

- JP (`rs1-kana-kanji`): `0x00` is EOT; `0xFF` is terminator and padding. `0x3F` plus one byte is a kanji. The JP `rs1-kana-kanji` families share one 160-kana, 10-digit and 105-kanji name-page map: `0x8A`-`0xBB` hiragana, `0xBC`-`0xF6` katakana (with `0x4D` as ヴ), `0x4E`-`0x61` and `0x62`-`0x75` voiced kana, `0x76`-`0x7A` and `0x7B`-`0x7F` semi-voiced kana, and `0x80`-`0x89` digits. The monster table uses 115 kana and 7 kanji; the item table uses 140 kana, 97 kanji and 8 digit codes; the 80-slot technique table adds kanji `0x20`, and the area-name block adds kanji `0x16`, `0x17` and `0x37` plus the terminal marker `0xF7` (`…`). The base offsets were taken from the `rs1re.txt` reference (WriteTownString at `0x00ED5A`-`0x00EDEC`); the local scratch copy is not retained. The canonical result is `data/jp/charset/rs1-kana-kanji.json`. The identity map is recorded once as canonical data in `data/jp/charset/rs1-kana-kanji.json` (160 kana, 10 digits, 105 kanji); the family maps in `data/jp/text.json` carry per-family usage evidence, and a test requires them to stay equal to that file. The page is OBJ tiles `0x180`-`0x1FF`: OAM attribute `0x25` sets name bit 8, so the tile read is `code + 0x100`. Codes `0x80`-`0xDB` were rendered from a live VRAM dump and agree with the table-derived map, including `0x80`-`0x89` as the digits and `0x8A` as あ.
- JP town (`rs1-town`): `0x00` and `0xFF` end the string. A byte `>= 0x80` is used directly as the OBJ tile number. A byte `< 0x40` draws mark tile `0xBF` eight pixels above the glyph and then the base tile for `code + 0x80`; a byte in `0x40`-`0x7F` draws mark tile `0xBE` and the base tile for `code + 0x40`. `0x3F` is a marker here, not a kanji escape. The base page is not the name-table page: applying the `rs1-kana-kanji` identities to the blocks produces nonsense, so the codec records raw tile tokens and the identities stay unassigned.
- EN (`ddst-latin`): `0x8A`-`0xA3` are A-Z, `0xA4`-`0xBD` are a-z, `0xBE`-`0xC7` are 0-9, `0xD1` is space, and `0xFF` is terminator and padding. `0xC8`, `0xCC` and `0xCF` render `.`, `'` and `-`. `0xD7`, `0xD8` and `0xDC` are 8x8 ligature tiles that expand to `le`, `ll` and `in`; the item-menu font page at VRAM `0x4000` confirms them (`work/artifacts/rs1-en-item-font-page-20261211.png`). The monster family uses no punctuation.
- EN town (`rs1-town-en`): `0x00` and `0xFF` end the string. A byte `>= 0x80` is one 8x8 tile
  `0x100+code` on the bottom line. A byte `< 0x40` selects a word in the `$20:F000` table: the
  high byte is drawn at `y-8` (top line) and the low byte at `y` (bottom line), so one code carries
  one letter on each of two lines. The family's `fontPage` records the 29 high-page tiles and the
  57 pairs, and each block's `labels` entry keeps its `lines` and joined `text`. Bytes `0x40`-`0x7F`
  are unused by the 65 labels.

Proofs are generated, not hand-written:

```bash
node src/cli.mjs text verify --target=all --write
node src/cli.mjs text verify --target=all   # read-only recheck
```

`text verify` decodes every slot to glyph tokens, re-encodes it, pads with `0xFF`, and compares the whole family byte for byte. For `jp-town-blocks` it parses the 16 screen pointers, every 16-byte block and every `0xFF` end-of-block, rebuilds the records and compares the pointer table and record stream. It writes `work/artifacts/text-<target>.json`. With `--write` it records `roundTrip`, `proof.sourceSha256`, `proof.encodedSha256` and `proof.match` in `data/<target>/text.json`.

Current proof hashes:

```text
jp-monster  6809cfcdf845008aa5347e8620a8f6941121c72966b4251bc6efab28012b422e
jp-item     361f3e37fc3cdcfeccb36b4274d369c6366b5b2e733b1b9840cbb4980b782eb5
jp-town     b60344ca2dec164d2416b309701bb261bfc83871cb2da9196418093c3b047fe1
en-monster  6dc95f1b08b9aab5e39fdca86f5cfa22c699bf476bb85eb8f66c8edf344425eb
en-item     28cd429b8886d37934fdbd768a3cdfe707b501f4ab250c5a6cf2fbe58914f5e3
en-town     41dbb9336226656596175b69bcb845e9f0a88ebb9b25c1a3e2b1c69482067d86
jp-technique-names-80  421cbb0f4e2845eae42e7d48ad5f005e02e8e2441d02d5c75694b7f7dd17c83b
jp-template-names      f6b69d966a718f3c6d5c33fcc440ba863fe40650d276202533d9e19e8be42805
jp-area-names          a8ab9b488ec921bd4687c499fec8720b2df498207c8b02e73a970838fe39fd3c
```

Completed text targets:

- Full shared JP name-page map: 160 kana, 10 digits and 105 kanji, resolving all 192 monster slots and all 471 non-empty item, technique and location slots.
- JP counterpart of the 504-slot EN item and technique table: located at `0x0E4A20`, round-trip proven, and decoded into `data/jp/item-technique-names.json` with the EN name beside every slot.
- 80-slot JP technique-name family: `0x0E5E20-0x0E6140`, 43 non-empty, 196 tokens, zero unresolved after kanji `0x20` = `攻`; `jp-technique-names-80` round-trips byte-identically. See 5.31.
- 23-slot JP template-name family: `0x0E6140-0x0E61F8`, 22 non-empty, 88 tokens, zero unresolved; these are the names `$C412` reads at `$1C:E140 + id*8`. See 5.31.
- 108-slot JP area-name text block: `0x0E6D40-0x0E70A0` (`$1C:ED40-$1C:F09F`), 100 non-empty, 18 full, 542 tokens, zero unresolved; adds kanji `0x16` = `男`, `0x17` = `女`, `0x37` = `湖` and the truncation marker `0xF7` = `…`. See 5.29 and 5.31.
- 16-byte town-block family: located at `0xC8040` / `0xC80D0` and structurally proven by the pointer walk and the `jp-town-blocks` proof (65 data blocks + 16 EOB).
- EN town-block family: registered as a table at the identical JP addresses, with its own proof (`en-town-blocks`, 65 data blocks + 16 EOB, 1328 bytes round-tripping byte-identically). All 65 labels decode through `rs1-town-en` and the 57-pair page at `$20:F000`; the proof sheet is `work/artifacts/rs1-en-town-label-proof-20261211.png`.
- EN item table: all 471 non-empty slots decode with zero unresolved glyphs. The 21 digit and ligature slots are resolved from the live item-menu font page at VRAM `0x4000`, and the dump carries `Item 42`, `Intelligence Book`, `Special Gauntlet1` and `Illusory Lightning` as text.
- Canonical glyph map: recorded in `data/jp/charset/rs1-kana-kanji.json`, cross-checked against a live VRAM rendering of the page, and pinned by a test that compares it with every JP `rs1-kana-kanji` family map.

Remaining text work is content-level, not Tier 1 gating:

- The JP map-font page is fully named (`fontPage` in `data/jp/text.json`, 62 tiles over `0x180`-`0x1BD`), so all 65 town blocks decode to text with no residual tokens. The town strings use their own VRAM tile page, so do not apply the `rs1-kana-kanji` name-page map to them. See the map-font subsection in 5.15.
- The EN town font page is also fully named: `fontPage` in `data/en/text.json` has 29 high-page tiles and 57 low-code pairs, and all 65 `labels` decode without placeholders. The two-line labels are listed in 5.15.
- The separate 5-byte country/town-symbol family at `0xC8060` is structurally verified: 16 pointers, 42 records (7 country strings, 35 town symbols), recorded under `countryTownSymbols` in `data/jp/text.json`; country labels and all 35 town-symbol identities decoded, with one `glyphText` variant (map 3:1 `ウェィプ`, standard name `ウェイプ`). See 5.10.
- The Tier 1 gate requires at least one family per target with `roundTrip: true` and matching source/encoded hashes; both targets exceed that.

### 5.6 Tiger's Nest manifest

`index:tigers` builds a factual manifest for all 98 locally captured pages from `projects/rs-guide-english/docs/romancing-tigers-nest/raw/`. The manifest records:

- A stable manifest id, page number, our own English label, category and source URL.
- SHA-256, byte size, text length, numeric density, table and row counts.
- `dataBearing` (data, progression or maps page), `deepExtract` (capture candidate), `textCached` and `localCapture` flags.

It deliberately does not record Japanese page titles, site headings, navigation labels or local HTML paths. It contains no article text, tables, formulas or images. The rights statement and capture policy are in `NOTICE.md`; `check` rejects a manifest that reintroduces the removed fields or lacks the rights block.

Current result: 98 pages, 58 data pages, 67 capture candidates, 11 text caches. Categories are data (58), theory (27), progression (8), reference (3), maps (1), index (1).

The 11 text caches are local scratch files under the workspace-level `tests/rs1_baserom_scratch/tigers_text/raw`; they are not distributed. With that tree present, `npm run index:tigers` reports `Text cached 11`; if it is absent, the count falls to 0 and the manifest check warns.

Use the pages as validation fixtures, not as ROM offsets:

- Page 81: subcharacter stats, including Schiele and Haoran.
- Page 82: protagonist initial stats.
- Page 126: all treasure chests.
- Page 117/118: enemy symbol placement.
- Monster formation pages 54-79.
- Page 127: gold-cap rebuttal.

The manifest is generated. Re-run it when a page is added; do not hand-edit it.

### 5.7 Patch and claim inventory

`data/references/patches/inventory.json` holds the WSC, JP patch, Minstrel Song, Fated and shared-thread claims. Each entry has a source type, category, tier, evidence status, decision, summary and references.

Tracked metadata for the local third-party reference archive lives beside the inventory: [data/references/patches/archive-index.md](data/references/patches/archive-index.md) is the human-readable index of the 128 archive entries (hashes, sizes and duplicate flags are in [data/references/patches/archive-index.json](data/references/patches/archive-index.json)), and [data/references/patches/rs1-dossier.md](data/references/patches/rs1-dossier.md) holds the detailed English notes on the eight unique RS1 items. These files are metadata-only; the archive files themselves stay local and excluded under section 5.8.

Add an entry when:

- A new patch or claim is encountered.
- A claim is contradicted.
- A decision changes.

Do not delete a contradicted entry. It is the record of why a path was rejected.

### 5.8 Publication

Publish offsets, schemas, derived tables and extraction scripts on GitHub, not ROM files or copyrighted assets. Every published table records the source ROM CRC32, the script that produced it and the evidence status. Transparency is the point; redistribution is not.

The Tiger's Nest manifest is metadata only. Do not publish its source HTML, text caches, images, headings or copied tables. Game data is captured from the ROM; the source pages are leads and cross-checks. See `NOTICE.md`.

Local reference captures, third-party patches and third-party tools stay in `data/references/local/`; that directory is ignored through `.git/info/exclude` and is never published. Temporary scratch scripts and experiments belong under `work/artifacts/scratch/`, which is already gitignored.

Local clones under `data/references/local/` keep their own `node_modules` and are never published. The canonical upstream map is [GaiaLabsDev/gaia-games](https://github.com/GaiaLabsDev/gaia-games) under `games/rs1`; `@gaialabs/core` and `@gaialabs/analysis` live in [GaiaLabsDev/gaia-kit](https://github.com/GaiaLabsDev/gaia-kit). The published GaiaLabs hub renders this map at [gaialabsdev.github.io/games/rs1](https://gaialabsdev.github.io/games/rs1/) (ROM contents at [/games/rs1/map/jp/](https://gaialabsdev.github.io/games/rs1/map/jp/), docs at [/games/rs1/docs/](https://gaialabsdev.github.io/games/rs1/docs/)); it is a static build from `main` of `gaia-games` and `gaia-kit` by [GaiaLabsDev/GaiaLabsDev.github.io](https://github.com/GaiaLabsDev/GaiaLabsDev.github.io), which stores no copy of the map and rebuilds on merges to gaia-games `main` or hourly (see its README and `.github/workflows/site.yml`). The older `gaia-rs1-baserom` and `gaia-analysis` clones predate that split (the former uses a `file:../gaia-analysis` junction), are not runtime dependencies, and should not be treated as current; `npm run gaia` loads the installed `@gaialabs/core` package directly. The adoption assessment for `@gaialabs/analysis` is in Appendix E.

### 5.9 Tier 1 gate

`gate tier1` runs, in order:

1. Preflight JP and EN.
2. Extract JP and EN.
3. Rebuild JP and EN; require byte identity.
4. Verify region hashes and outputs.
5. Discover and dump the character table for both; require confidence at least 0.9 and a non-empty `confirmedBy` record.
6. Require three located text families per target, each with a byte-identical round-trip.
7. Require the 98-page Tiger manifest.
8. Require a valid inventory and a clean project check.

Exit codes: 0 passed, 1 failed, 2 blocked. A blocked gate means an input is missing, not that the implementation failed.

### 5.10 Overworld labels and map capture (non-gating)

Two text-adjacent items sit outside the Tier 1 gate.

**Country and town symbols at `0xC8060`.** `WriteCountryString` (`0x00EC0A`-`0x00EC9F`)
reads the map number from `$1681`, indexes 16 little-endian word pointers at `$198060`
(`0xC8060`), then walks 5-byte records at file offset `0xC0000 + pointer` (bank `$19`
exposes ROM from `$8000`, so do not use `0xC8000 + pointer`). Record layout: `+0` is
`0xFF` at end of list, `0xFE` starts a country string, and any other value is a
town-symbol selector; `+1` is the character count for a country or the condition mask
for a town symbol; `+2` is tile H; `+3` is tile V; `+4` is ObjName, the OAM icon tile
base for a town symbol or the text tile base for a country.

JP v1.1 holds 42 records across the 16 maps: 7 country strings and 35 town symbols.
Maps 2, 5, 6, 7 and 10 are empty; maps 0 and 1 share a byte-identical country record.
The structure is verified, and all 35 town-symbol identities are decoded in
`countryTownSymbols.townSymbolIdentities`. Each symbol was paired with the `0xC8040`
town-overlay block on the same map and condition whose tile position is nearest; the
block's 10-byte string was decoded with the live map font page (VRAM `0x8000`, tiles
`0x180`-`0x1FE`, dakuten `0x1BF`, handakuten `0x1BE`). The `+4` byte is not a text code:
it is an OAM icon tile (`0x7D`-`0x7F`), so do not apply `rs1-kana-kanji` to it. The
direct screen check is map 15, where the fresh world map displays `クリスタルシティ` at
symbol 0, `イスマス` at 3 and `エスタミル` at 5; all three pairings match. Country text is
8x16: the first N tiles at `0x100 + ObjName` form the top row and the next N form the
bottom row (2N tiles per string). The full pair list, including the paired block index
and raw block text, is in `data/jp/text.json`.

The seven records decode as: `エスタミル` (maps 0 and 1), `クリスタルシティ` (map 8),
`イスマス王国。` (map 9), `タルミッタ王国` (map 11), `サラマンダー王国。` (map 12) and
`ローザリア。` (map 15). The stored character counts include the trailing `。` where
present; every decoded text length matches its stored count.

The EN patch kept this table in place: all 16 pointer words are byte-identical, so the
same 42 records sit at the same offsets, with the same 7 country / 35 symbol split and
the same five empty maps. All 35 town-symbol records are byte-identical too, so their
identities transfer from JP unchanged (`townSymbolIdentities.status` is `transferred`,
and its `pairedRawHex` and `glyphText` describe the JP block, not the EN label). Only
the seven country records changed, and only in character count, tile H and ObjName:

| Map | JP record | EN record | Count | Tile H | ObjName |
|---|---|---|---:|---:|---:|
| 0, 1 | `FE0509092C` | `FE04090924` | -1 | 0 | -8 |
| 8 | `FE08070C36` | `FE06080C2C` | -2 | +1 | -10 |
| 9 | `FE07080812` | `FE0608080E` | -1 | 0 | -4 |
| 11 | `FE07090C46` | `FE0C070C38` | +5 | -2 | -14 |
| 12 | `FE09080D00` | `FE07090D00` | -2 | +1 | 0 |
| 15 | `FE06080820` | `FE0508081A` | -1 | 0 | -6 |

Maps 0 and 1 still share one byte-identical record. The EN character counts are
4, 4, 6, 6, 12, 7 and 5, but they count 8x16 cells, not letters: the EN Latin glyphs
are proportional. `Bafal` is 5 letters in 4 cells and `Valhalland` is 10 in 7, while
`Knights Dominion` fills its 12 cells.

The labels decode from the live label pages. A country record points at page
`0x100 + ObjName`; the page draws N 8x8 tiles on the top row and N on the bottom row,
with OBJ base `0x8000`, so page `0x124` starts at VRAM `0xA480`. OAM attribute bit 0
supplies tile bit 8 (the map-0 label uses OAM tiles `0x24`-`0x2B`). Rendering each page
from a live EN Bafal world-map state gives:

| Map | Page | Cells | Label |
|---|---:|---:|---|
| 0, 1 | `0x124` | 4 | Bafal |
| 8 | `0x12C` | 6 | Frontier |
| 9 | `0x10E` | 6 | Kjaraht |
| 11 | `0x138` | 12 | Knights Dominion |
| 12 | `0x100` | 7 | Valhalland |
| 15 | `0x11A` | 5 | Rosalia |

The same six pages are byte-identical in the Frontier state, whose OAM uses page
`0x12C` for the map-8 label, which pins the ObjName mapping. The English labels are
the region names, not translations of the JP kingdom labels: map 0 is `Bafal`, not
`エスタミル`, and map 12 is `Valhalland`, not `サラマンダー王国`. The spelling also
matches the 504-slot location names (`Valhalland`, `Rosalia`, `Frontier`, `Kjaraht`,
`Knights Dominion`, `Bafal Empire`).

The source is `work/artifacts/rs1-en-bafal-vram-20261211.bin` (SHA-256
`a6528ae8d107cf908d87e966563e3a955d6309bc3349d049c60fd64bfe3cc5fc`) from state
`work/artifacts/rs1-en-map-bafal-20261208.mss` (frame 74778); the proof render is
`work/artifacts/rs1-en-country-label-proof-20261211.png` (SHA-256
`5e329af97db9d8cd22f15a93a69a9c9cc9d1a85a95487313c98ac48a031044c3`).
`countryLabelDecode.status` is `decoded`, and each of the seven EN country records
carries its `text`.

The EN walk is pinned by `romProof`: the 32-byte pointer table hashes to
`4d837108cf2394167019c3d9a42b35989cc6e9f57738f0cc443e83bee59771a6` and the 210 bytes
of records to `0c8ab30a453a80caf25d94456a22fc6e767f7f5bce899e24b20d592efb654a23`.
The whole inventory is under `countryTownSymbols` in `data/en/text.json`; the table entry
is `country-town-symbols` in `data/en/tables/index.json`.

The 35 identities, in symbol-index order per map, are:

| Map | Town-symbol identities |
|---|---|
| 0 | メルビル; ゴールドマイン |
| 1 | ローバーン; ブルエーレ; アイアンロック |
| 3 | ゴドンゴ; ウェイプ |
| 4 | ジェルトン; トマエ火山 |
| 8 | ウエストエンド; ムラ; ムラ; どうくつ; ダンジョン; バンパイア; ジュエルビースト |
| 9 | タルミッタ; ドラドール; アサシンギルド; エスタミル |
| 11 | ミルザブール; オイゲンシュタット; バイゼルハイム; モンスター; コンスタンツ; テオドール |
| 13 | ノースポイント |
| 14 | ウロ; オールドキャッスル |
| 15 | クリスタルシティ; アルツール; オービル; イスマス; スカーブ山; エスタミル |

`ムラ` is a generic village label and covers two separate map-8 symbols. Maps absent
from the table have no town symbols.

The inventory distinguishes `identity` (the standard or known town name) from
`glyphText` (the exact game-font strip when it differs). One row differs: map 3 symbol
1 is `ウェイプ` in `identity` and `ウェィプ` in `glyphText` (small ィ tile `0x1BA`).
Map 8 symbol 3 was recorded as `ゴドンゴ` with a `ゴドンコ` glyph variant until the map
font page was decoded in full; those four tiles are と, う, く and つ, so the record is
now `どうくつ` with no variant (below).

The rendered proof sheet is `work/artifacts/town-symbol-proof.png` (SHA-256
`46560873d5ea0548e720cd32c3b11807141382abad1291e651e451fe003a557f`), generated by
`work/artifacts/render-town-symbol-proof.py`. It shows each row's `+4` icon tile, condition
and tile position, assigned identity, paired `0xC8040` block and both raw byte strings;
the three map-15 rows visible on the fresh world map are marked. The label text is a
readable Japanese-font transcription, not a game-font render, so use the proof sheet
for the pair audit and the raw block bytes for glyph work.

The game-font proof is `work/artifacts/town-symbol-proof-gamefont.png` (SHA-256
`0fe8fb740aed0a3ee464988fb4edf31afd9780b9c821c334d5e3c4809764c4e9`), generated by
`work/artifacts/render-town-symbol-proof-gamefont.py`. It draws each `pairedRawHex` byte as
tile `0x100 + byte`. A byte below `0x40` uses base tile `0x100 + byte + 0x80` plus
dakuten tile `0x1BF`; a byte in `0x40`-`0x7F` uses base tile `0x100 + byte + 0x40`
plus handakuten tile `0x1BE`. The glyph strips are the actual 8x8 VRAM map font. The
`GLYPH / IDENTITY` column prints the exact strip and, when it differs, the standard
name on a `std:` line. The map-15 strips match the labels visible on the fresh world
map; the 3:1 variant is a glyph audit.

The map 8 screen check was forced from the fresh state. Set `$1681 = 8`, set the 8:3
visibility nibble at `$109F` high nibble to `0x2`, and call `ProcessMapText`
(`0x00ECC5`) with the OAM shadow cleared. The routine writes the 8:3 strip as five
sprites: dakuten `0x1BF` at (56,104), then `0x190`, `0x18F`, `0x18E` and `0x184` at
(56-80,112). On the decoded page those four tiles are と, う, く and つ, so the strip
reads `どうくつ` under the dakuten: the same word as the Frontier slot-5 block at
`0xC80E0`. The earlier `ゴドンコ` reading came from two katakana misreads (`0x190` as コ
and `0x184` as コ) that the full page decode replaced with と and つ. The forced screen is
`work/artifacts/map8-forced-screen.png`; the annotated proof is
`work/artifacts/map8-forced-8-3.png`. The background is the shared world-map BG with OBJ
labels suppressed; the label sprites are the baserom's own OAM output.

The fresh state `work/artifacts/rs1-worldmap-fresh-20261208.mss` is a correctly labeled full
world map at frame 9769 from the new-game route. Its VRAM dump
`work/artifacts/rs1-worldmap-vram-fresh-20261208.bin` (SHA-256
`6326692b4457c7c8700bdf5e05de938473d9cfe5ed7868a19442df6d8d288838`) is byte-identical
to the earlier live dump; the fresh screenshot matches the full-map reference. The
older `work/artifacts/rs1-worldmap.mss` remains mislabeled: its frame 2007 is the castle
prologue, so keep it out of label provenance.

The clean Rosalia reference is `work/artifacts/rs1-map15-clean-20261208.mss` (frame 23938,
`$1681 = 15`, SHA-256
`15577243e7967fcd63db9aac0719006536339780c756b5d4a85d1c2d7b05cc4f`), saved during
Albert's scenario. It was originally named `rs1-map8-clean-20261208.mss`; the map
check showed it is map 15, not map 8, so it was renamed. Its OAM carries the map-15
country label `ローザリア。` at tiles `0x20`-`0x2B` and the 15:3 town label `イスマス`
at tiles `0x96`, `0xA1`, `0xAE`, `0xA1` with icon `0x7D`; both match the inventory. The
clean screenshot is `work/artifacts/map15-clean-state.png`. The state is a playthrough
reference for the Rosalia map, not the 8:3 capture. The 8:3 screen evidence remains the
forced render above; the new normal-play Frontier pair is map 8, but its `$109F` high
nibble is 0, so it does not show 8:3 (see the region atlas below).

**World-map region atlas (EN/JP).** Six normal-play pairs were captured from both
targets. The EN and JP states in each pair read the same map ID at `$1681` and show
the same region layer. The screenshots are
`work/artifacts/rs1-en-map-<region>-20261208.png` and
`work/artifacts/rs1-jp-map-<region>-20261208.png`, except the Rosalia pair, whose files
are `work/artifacts/rs1-{en,jp}-rosalia-20261208.png`.

| Region | `$1681` | EN labels | JP labels |
|---|---:|---|---|
| Bafal | 0 | `Bafal`; `MAZEWOOD` | `バファル`; `迷いの森` |
| Coral Sea | 2 | `PIRATE COAST`; `CORAL SEA` | `パイレーツコースト`; `サンゴ海` |
| Frontier | 8 | `Frontier`; `WESTON`; `NEW ROAD` | `フロンティア`; `ウェストン`; `ニューロード` |
| Kjaraht | 9 | `Kjaraht`; `TARMITTA`; `ESTAMIR`; `TO FRONTIER` | `クジャラート`; `タルミッタ`; `エスタミル`; `フロンティア` |
| Knights Dominion | 11 | `Knights Dominion`; `TO VALHALLAND` | `騎士団領`; `ヴァルハランド` |
| Rosalia | 15 | `Rosalia`; `ESTAMIR` | `ローサリア`; `エスタミル` |

These are the world-map region layer, not the `0xC8060` local-map overlay. In
particular, the Frontier labels `Frontier`, `WESTON` and `NEW ROAD` are not the map-8
town identities (`ウエストエンド`, `ムラ`, `ムラ`, `ゴドンゴ`, ...); do not add them
to `countryTownSymbols` without a separate table proof.

The Frontier pair (`work/artifacts/rs1-en-map-frontier-20261208.mss` and
`work/artifacts/rs1-jp-map-frontier-20261208.mss`) is the first clean normal-play state
with `$1681 = 8`. It is not the clean 8:3 capture: both states read
`$109F = 0x0A`, so the 8:3 condition high nibble is 0 and the 8:3 OAM strip
(`0x1BF`, `0x190`, `0x18F`, `0x18E`, `0x184`) is absent. The forced render above
remains the 8:3 screen evidence. A clean verification requires a normal state with
`$1681 = 8` and `$109F` high nibble `0x2`; merely opening map 8 is not enough.

The Rosalia pair is from Albert's map, not Aisha's. Its OAM carries the same 15:3
`イスマス` tiles (`0x96`, `0xA1`, `0xAE`, `0xA1`) as the clean map-15 reference;
the clean reference remains the screen-visible proof. The region screen is not a
second display block.

The special Valhalland states
(`work/artifacts/rs1-{en,jp}-map-valhalland-select-20261208.mss`) are map 12
(`$1681 = 0x0C`), with `Valhalland` / `ヴァルハラント`. They were captured with Select
inside Valhalland because the region is not normally reachable on the map. The
Knights Dominion sign uses `ヴァルハランド` (`ド`), while the Valhalland map itself uses
`ヴァルハラント` (`ト`). These states are a special Select-only capture, not part of
the six-region set.

**Map-loader check.** The map-screen loader at `$00:E5D5` masks the low nibble into
`$1681`, then calls `$E655` (fixed graphics `$0CC000` -> VRAM and fixed palette),
`$E7CE`, `$E732` and `$E94B`. It does not index a display block by `$1681`; the
map-specific tables are the 16 four-byte map records at `$198000` (word0 layout
pointer, word1 compass placement at `$198002`), the town-label pointers at
`$198040`, and the country-label pointers at `$198060`. The two map-15 states
read `$1681 = 0x0F`, have identical `$109D` condition bytes, and produce
identical OAM label strips (`ローザリア。`, `イスマス`). The map-15 screen
therefore uses one shared display dataset, not a display/travel duplicate. The
field/travel map is a separate load path, not a second copy fetched by `$E5D5`.

**Map-screen compass word at `$198002`.** `$00:EBC6` loads `$1681`, scales it
by four (`REP #$20`, `AND #$00FF`, two `ASL A`, `TAX`), then executes
`LDA $198002,X` at `$00:EBD1`, followed by `JSR $ECB8` and `JSR $EBDE`.
`$00:EBD1` (`BF 02 80 19`) is the only indexed long read of `$198002` in JP
v1.1. The consumer draws the 12-sprite compass cluster (3 columns x 4 rows,
24x32 pixels, OAM tiles `$F3-$FE`) at
`X = ((lo + 0x04) & 0x1F) * 8` and `Y = ((hi + 0x03) & 0x1F) * 8`, where `lo`
and `hi` are the low and high bytes of the word at `$198002` (map-record
word1). The live map-15 state reads `$0A05` (bytes `05 0A`), which gives X=72
and Y=104; its OAM shadow at `$1A00` held tiles `$F3-$FE` at X=72,80,88 and
Y=104,112,120,128. Placements for map 4 (`$1104`, X=64, Y=160) and maps
5-7/10 (`$0000`, X=32, Y=24) are derived, not live-tested. `$198000` is the
base of the 16-entry four-byte record table; `$198002` is its compass-position
word (word1), not a table base.

**Maps 5-7 are three more fake Ligaus.** The map-record table at `$19:8000`
(file `0xC8000`) is 16 four-byte entries, byte-identical in JP v1.1 and EN. Map 4
(real Ligau) is `B7 A0 04 11`; maps 5, 6, 7 and the known fake Ligau, map 10, are
all `B7 A0 00 00`. They share map 4's layout pointer `$A0B7` (read through
`$00:8CBF`, `LDA $198000,X`) and have a zero `$198002` word. Their label chains are
empty for the same reason map 10's are: the `$198040` town pointers are map 5
`$85CC`, map 6 `$85CE`, map 7 `$85D0`, map 10 `$8205`; the `$198060` country
pointers are `$85CD`, `$85CF`, `$85D1`, `$8206`; every target begins with `$FF`
(empty list), while map 4 points to real data at `$8580` and `$85C1`. This is
static ROM evidence, not a live map-screen test: forcing maps 5-7 on the map
screen and whether the viewer can page to them remain unverified.

`0xC8060` follows the 16 town-block pointers at `0xC8040`. Any edit to one table must
preserve the other.

**Map capture.** A paused Mode 1 inn frame renders from raw Mesen2 PPU dumps at
56,889 / 57,344 pixels identical (99.21 percent) with
`work/artifacts/render-ppu-frame.py`; two small sprite regions remain.
The full town atlas is deferred until there is one save state per map, the renderer is
moved out of gitignored `work/artifacts/`, and the 64x64 BG3 layout and window overlay are
implemented.

**Menu-test field states.** JP menu and WRAM tests on record 2 start from
`work/artifacts/rs1-jp-field-quiet-20261212.mss` (frame 25306, `$1681 = 0x0F`, party Albert
60/60, Diana 70/70, Soldier 1 40/40, Soldier 2 40/40, Gold 200). It saves the map-15
field with the menu closed and no enemy on screen; loading it and pressing Y opens the
menu, checked on two consecutive reloads, one of them after 120 idle frames with no
battle. Record 2 inside the state reads `$7E:010A = 0x1D`, `+$0B = 0x00`, saved stats
`$7E:0116..$011D` all 04, mirror `$7E:011E..$0125` all 04 and HP 40/40, the baseline the
2026-12-12 gate and saved-copy tests used. Screenshots: `work/artifacts/jp-quiet-field-01-menu.png`
through `-04-reload-menu.png`. Do not use `work/artifacts/rs1-jp-field-20261212.mss` as a menu
base: it resumes onto a pending encounter and the Y press is consumed by a battle command
window. The EN field state the same tests used is `work/artifacts/rs1-en-field-20261212.mss`.

### 5.11 Runtime memory: the record-1 stat block (formerly the battle counter)

This section exists because no other part of the runbook owns a WRAM address. Emulator
observation against JP v1.1; the live eight-stat mirror is confirmed by the 2026-12-12
differentials on records 0, 1 and 2, record 3 remains `observed`, and the old rank link is
withdrawn. Re-measure rather than trusting this prose if a later session contradicts it.

**Reclassified (2026-12-11).** The 16-bit-counter reading in this section is superseded.
`$7E:0096` is the first byte of the record-1 eight-stat block at `+$16..+$1D` (Strength,
Vitality, Dexterity, Agility, Intelligence, Willpower, Compassion, Charisma), with the
live runtime copy at `+$1E..+$25`. The status screen reads the live copy: an EN test on
2026-12-12 wrote `+$16` 6 -> 9 with no display change, while `+$1E` 6 -> 9 changed Strength
to 9. A second pass wrote each byte of the live copy's upper half in isolation: `+$22` 6 -> 9
changed only Intelligence, `+$23` 7 -> 9 only Willpower, `+$24` 7 -> 9 only Compassion and
`+$25` 5 -> 9 only Charisma, so the four labels map to the four bytes in order. The split
repeats on record 0, whose base is `$7E:0000`: `$7E:0016` (saved) 5 -> 9 left Albert's screen
at Strength 5 while `$7E:001E` (live) 5 -> 9 changed it to 9, and `$7E:0025` 4 -> 9 changed
only Charisma. Record 0's block is therefore `$7E:0016..$1D` saved and `$7E:001E..$25` live.
Records 2 and 3 read the same layout in the same state: saved and live copies both hold `04`
across the eight stats, and the Soldier 1 and Soldier 2 status screens show all 4s. The
`+$16..+$1D` block is the saved copy and packs to `slot+0x60..0x67` on the 0x4C stride. The
`0x0706 -> 0x0707` change is Strength 6 -> 7; the same
dump also moved `+$04` (Intelligence) and the mirror at `+$08`, so it is stat growth, not a
counter increment. The write trace below still proves the byte is written at battle end; it
no longer supports a battle tally. The rest of this section is retained as the evidence
record; the map rows are `party_record1_strength` through `party_record1_charisma`.

**`$7E:0096`** (first byte of the eight-byte block, mirrored at `$7E:009E`) advances when
the result screen clears and the field returns, not when the encounter begins.

| Moment | `$7E:0096` | `$1712` mode |
|---|---|---|
| Field, before battle | 1798 | 7 |
| Battle entry | 1798 | 8 |
| Mid-battle | 1798 | 8 |
| Field, after victory | 1799 | 7 |
| Second battle, entry | 1798 | 8 |
| Second battle, after victory | 1799 | 7 |

The baseline held at 1798 through 400 idle field frames, so it is not a timer or a step
counter. A logging write breakpoint on `$7E:0096`-`$0097` recorded exactly one hit across
a complete battle: value `0x07`, `pc` `$00:E0E4` (PRG offset `0x60E4`), on the frame the
victory screen cleared. Nothing writes it during entry or the roughly 20,000 combat
frames between.

**The write is indirect.** The store is `STA [$69]` at `$00:E0E2`, inside a copy loop
entered with `LDX #$164E`:

```text
LDX #$164E
LDA $0000,X
INX
STA [$69]
LDY $69
INY
STY $69
```

So `$7E:0096` is a mirror of a byte in the copied block, not the authoritative value.
`INC $96` at `$81:BCAE` is unrelated: the D register is non-zero at runtime (`$1200`,
`$1700`, `$7857` observed), so direct-page `$96` is never `$7E:0096`.

**This is not a battle routine.** Confirmed against JP v1.1 (CRC32 `9684526D`) by
disassembling `$00DDA2`-`$00DF47` and `$00DE3B`-`$00DEB7`. The copier is opcode 0 of the
event/text bytecode interpreter, and it takes its parameters from the script stream: dest
`$1649`, bank `$164B`, length `$164C`, mode `$164D`, source `$164E`.

- `$00DDA2` is the interpreter step. It mirrors the read pointer `$6F`/`$70` to `$7F:5800`
  and `$7F:5801`, then `LDA [$6F]`, masks `AND #$1F`, and returns when that equals `$1F`.
  Otherwise it indexes `JMP ($DDCF,X)` with `X = (opcode & $1F) * 2`.
- The table at `$DDCF` holds 13 entries. Entry 0 is `$DF02`, the block copy. Entries 7
  and 8 share `$DE3B`, which adds 1 to the first byte and carries into the bytes after it,
  up to `((opcode >> 4) & 7) + 1` (1-8) of them; id 8 branches to `$DE8C` before that loop.
- `$DF02` sets mode 0, stores length `(opcode >> 4) & 7` (0-7) in `$22`, reads the dest low
  byte from the stream and defaults the dest high byte to `$13`. Length 3-4 treats the
  operand as a pointer and loads a word from page `$13` as the destination (`$00DF29`);
  length 5 and above takes the high byte from the stream (`$00DF33`). It then clears
  `$164B` (bank 0), writes `$1649`/`$164C` and continues at `$DDC1`.
- `$00E0BB` performs the copy three bytes unrolled, ending `STZ $6B` / `JMP $DDA2`.
- `$00E4CE` advances `$6F` by 1; `$00E4DE` advances it by 2.

The increment opcode is ruled out as the counter's writer. It fixes the destination high
byte at `$13` with no override path and takes its bank from `$1648`, so its targets always
land in page `$13`-`$16` and never at `$0096`. Only the copy opcode can name `$0096`, and
it does so from script data: one stream byte supplies the low byte, and the high byte
comes either from a further stream byte (length 5-7) or from a pointer slot (length 3-4).
A ROM-wide scan for the stream form that would carry a literal `$00` high byte
(`60 96 00`, opcode 0 at length 6) finds nothing, so the surviving path is the pointer
one: a script copies to whatever word sits in page `$13`, and that word is `$0096` at the
time of the write. The counter is reached by indirection, which is why searching for a
hardcoded `$0096` in the script data cannot find it.

Consequence for the defeat question: there is no victory or defeat branch anywhere in this
path, so the copier cannot settle it. Whether `$0096` is written depends on which script
stream runs at battle end. This replaces the earlier assumption that `$00:E0E4` sat in a
battle-end handler.

**Measured on a real battle end.** JP v1.1, state `work/artifacts/rs1-battle-live-20261208.mss`
(map 15 battle, mode 8, counter `$0706`), input override held on A. A halting write
breakpoint on `$7E:0096` stopped before the store at frame 32160, pc `$00:E0E2`:

| Parameter | Address | Value |
|---|---|---|
| dest | `$1649` | `$0096` |
| dest bank | `$164B` | `$00` |
| length | `$164C` | `$0003` |
| mode | `$164D` | `$00` |
| source | `$164E` | `07 00 00` |
| script pointer | `$7F:5800` | `$D7C8` |

Mode 7 left at frame 32730. Before: `$0090-$009F` = `46 00 00 05 00 04 06 07 05 04 06 07 07
05 06 07`. After: `4E 00 00 05 00 04 07 07 05 04 07 07 07 05 07 07`. The word at
`$0096` goes `$0706` to `$0707`, so only the low byte moves; `$0097` was already `$07`.
Five other bytes in `$0090-$00A5` also step `06` to `07` in the same pass, and `$0090`
steps `46` to `4E`. Another run of the same state reproduced the identical
`pc $00:E0E4` / value `0x07` hit at frame 77055.

**Correction: `$0096` is written during the battle too.** The earlier note that a complete
battle produces exactly one hit is wrong. A log breakpoint on `$0096`-`$0097` across one
battle recorded a write at frame 32160 and again at 77055, both `pc $00:E0E4`, both value
`0x07`. The battle-end write is the one followed by `$1712` returning to 7. Treat the raw
hit count as noise and key on the mode change.

**Why ROM searches miss the script.** `$7F:5800` holds a *RAM* pointer, `$90EC` mid-battle
and `$D7C8` at the counter write, not a ROM address. The bytecode stream is staged into
bank `$7F` before it runs, so a ROM scan for the opcode sequence cannot find it. Search the
`$7F` image instead, or breakpoint `$7F:5800` and correlate with whatever copied it there.

**The page-13 pointer path is how `$0096` is reached.** At frame 32062 a 4-byte copy ran
with dest `$1649 = $0090`, produced by the word at `$1390` holding `$0090` (`$164B = 0`,
length `$0004`, source `4E 00 00 4E`). That established page-13 slots as copy
destinations, and a second pass closed the loop on the counter itself. Watching `$1396`
for the value `0x96` across the same battle:

| Frame | Address written | Value | pc | PRG |
|---|---|---|---|---|
| 32160 | `$0096` | `0x07` | `$00:E0E4` | `0x60E4` |
| 32591 | `$1396` | `0x96` | `$00:E0E4` | `0x60E4` |
| 32620 | `$13xx` | `0x96` | `$00:DE6A` | `0x5E6A` |

So `$1396` does hold `$0096` around the battle end, put there by the same copy routine that
writes the counter, and touched again by the increment handler at `$00:DE6A`. The
length-3 pointer indirection is therefore consistent: the script names the slot, and the
slot names `$0096`.

No routine computes `$0096` from a base. A ROM scan finds no `LDA`/`LDX`/`LDY #$0096`, no
`STA`/`INC`/`STZ` absolute or long to `$0096`, and the slot is empty on the field. The
value is script-authored and restored on each battle, which is why every static search for
a hardcoded `$0096` comes back empty. The slot was observed being rewritten at 32591 and
32620, after the counter write at 32160, so it is repopulated as part of the battle-end
script rather than being the trigger for it.

Calibration from the field: a logging breakpoint on `$1649`-`$164E` produced 103 writes
from one menu interaction, with destinations including `$10B5`, `$10BB`, `$13F6`, `$13B6`,
`$1301`, `$15F0`, `$1702` and `$1700`, and lengths 0-6. Every destination outside page `$13`
implies length above 4, so those scripts supply their own high byte.


**Escape does not increment it.** From the same field state, ordering にげる each round
left the counter at 1798 where a victory from that state gives 1799. This contradicts the
page 74 prediction that "every battle entry counts, regardless of win, loss, escape or
item finish" (`data/references/tigers/module-map.json`, `tiger-074`); the page loses to the
target ROM under the evidence ladder. Rank will not creep upward from fleeing.

**Party HP fields (verified).** In battle the four party units keep live HP as 16-bit
little-endian values at `$7F:600E + $100*n` for n = 0-3, current HP at `+0x0E` and max HP
at `+0x10`. The roster copies sit at `$7E:0000 + $80*n` with the same relative offsets and
hold the uninjured value; the `$7F:6xxx` copies are the live ones.

Address caution: these were found through Mesen's *linear* work-RAM offset
(`0x1600E`), which is not a CPU address. Linear `0x1600E` is CPU `$7F:600E`, because
`$7E` covers linear `0x00000-0x0FFFF` and `$7F` covers `0x10000-0x1FFFF`. Do not write
`$7E:1600E`; that offset does not exist in a 64 KiB bank.

Evidence: at the map 15 battle the `$7F:6xxx` copies read `3C`, `45`, `28`, `28` against a
HUD of 60, 68-69, 40, 40, while the roster copies read 60/60, 70/70, 40/40, 40/40. Writing
`1` to all four current-HP fields produced a party wipe in 1,387 frames, after which the
copies read `00`. That is a functional confirmation, not just a value match. Re-read
through CPU space after the battle: `$7F:600E` = `39 00 3C 00`, i.e. 57/60.

**Defeat does not increment it, and does not preserve it either.** With the party at 1 HP
the battle ended at frame 27428 and the interpreter never wrote `$0096`; the only hits in
the whole run were the win-path writes recorded above. Instead the clear loop at
`$00:8191` ran; the store is at `$00:8194`, and the breakpoint reports `pc $00:8198`
because that is the next instruction:

```text
$8191  LDA #$0000
$8194  STA $000000,X
$8198  INX
$8199  INX
$819A  CPX #$1700
$819D  BNE $008194
$819F  STA $7F0000
       ...  MVN $7F,$7F
```

That zeroes `$0000-$16FF`, the whole block holding `$0096`, then copies `$7F` blocks and
falls through to the title and name-entry screen. A wipe is therefore a full game-over
reset, so the counter cannot be read as "unchanged" from RAM: it is cleared and only the
save file carries the durable value.

Consequence: page 74's claim that every battle entry counts regardless of outcome is
contradicted on defeat as well as on escape. Neither a lost battle nor a fled one writes
the counter; only a win does, through the script copy at `$00:E0E4`.

Method caveat: the defeat was induced by writing the party HP fields, not by playing the
party to death. The branch that executes is the game's own game-over path, but the setup is
assisted, and the HP write is the only non-game input.

**What is not established.**

- The old formation-rank/"battles resolved" reading of `$7E:0096` is withdrawn; the byte
  is Strength. The current battle-rank model (`$7E:1125-$1126`, stage `$7E:10F5`, derived
  formation tier) is under "The event rank at `$7E:1125-$7E:1126`" in 5.15; page 74's
  stage 62 / 32,639-battle claim is not part of that model.
- Defeat. Measured, but with an assisted setup: see the method caveat above. The party HP
  fields were found afterwards at `$7F:600E` (four units, `0x100` stride) and set to 1 to
  force the game-over path, so an unassisted wipe is still untested. The earlier failure to
  find them came from searching both 64 KB banks for the HUD values in a 24-byte window;
  the fields sit in the `$7F` half of work RAM. Their writer is in 5.14.
- The copy source. `$7E:164E` reads 0 on the field while the store wrote 7, so the
  authoritative byte inside that block is still unidentified.
- EN. Every measurement is JP v1.1.

`$7F:C79E` is dead: it reads 0 on the field, 1 at battle start and 0 again later in the
same battle, and no absolute or long instruction reads or writes it.

**Probe artifacts.** `work/artifacts/rs1-field-f0-20261208.mss` (pre-battle field) and
`work/artifacts/rs1-battle-live-20261208.mss`, with analysis in the workspace-level
`tests/rs1_baserom_scratch/diff_battle_wram.py`. Both trees are gitignored, so this
section is the durable record.

### 5.12 Candidate visualization: symbol-file treemaps (not adopted)

`https://github.com/gingerbeardman/snes-memory-maps` (MIT, Python 3 standard library only)
renders SVG and CSV treemaps of the ROM and of WRAM. It is a presentation layer, not a
discovery tool: it parses a linker map or a symbol file and draws it. It contributes no
addresses and resolves no structure.

It cannot be used yet. It needs either a linker map from a build system this project does
not use, or a wla-dx `.sym` / asar symbol file. Section 5.15 supplies a disassembler, but
there is no symbol-file export yet and code and data separation is still pending, so the
tool has nothing to read.

The work order is unchanged. Code and data separation comes first, then a disassembly
that emits a symbol file; only then is a treemap of that output worth rendering. The
Ghidra work in 5.15 is the first half of that sentence, not the treemap.

Two properties make it a reasonable fit once that exists:

- The wla-dx and asar modes take label-to-address pairs and infer sizes from label gaps.
  Romancing SaGa is LoROM, so the physical-bank assumption those modes make holds here.
- The RAM view is address-preserving and does not need a linker script.

Its documented limits matter when reading any result: inferred sizes are approximate,
trailing free space inside a bank is invisible, and dynamic stack and heap high-water
marks cannot be derived from a static map. A rendered treemap is not evidence of what a
region contains; the region map stays the authority. Sections 13 and 14 are unaffected.

### 5.13 The save block: what the `MVN` spans cover

The save path starts at `$00:8654`. It stores the slot index to `$70:1E00`, clears the
slot, then fills it with repacked copies. Three slots of `0x0A00` bytes sit at `$70:0000`,
`$70:0A00` and `$70:1400`; the index at `$70:1E00` falls just past the third one. The
clear is a `STA $70:0000,X` loop over `0x0500` words.

The copies are `MVN` spans, not one block. The machine encoding is destination bank first,
source second, so `54 70 00` is `MVN $70,$00` (work RAM into SRAM). The mirror routine at
`$00:0797` copies the other way with `54 00 70` and validates a slot by comparing
`$70:09FC,X` with the checksum from `$00:8866` and `$70:09FE,X` with `$CDCD`, which fixes
the direction beyond doubt.

Per record, the save routine packs the following ranges out of a `0x80`-stride source record:

| Span | Source | Bytes | Packed destination |
|---|---|---|---|
| 1 | `+0x00..+0x07` | 8 | `+0x00..+0x07` |
| gap | `+0x08..+0x09` | 2 | zero-filled, never saved |
| 2 | `+0x0A..+0x1D` | 20 | `+0x08..+0x1B` |
| gap | `+0x1E..+0x25` | 8 | zero-filled, never saved |
| 3 (five columns) | `+0x26..+0x43`, three rows of five byte-pairs | 15 | `+0x1C..+0x2A` |
| 4 (tail) | `+0x44..+0x64` | 33 | `+0x2B..+0x4B` |

In this section, `image[+X]` means an offset inside one record's 0x4C-byte packed
image; `slot+X` means the absolute save-slot offset, which adds the record index times
0x4C.

Span 4 is a 33-byte tail, and the eight weapon slots at `+$53..+$62` are inside it at
`slot+0x3A..0x49`. The earlier 61-byte model stopped at `slot+0x3C` and missed the tail; the
2026-12-13 save/reload differential wrote `2A 09 2B 07` to `$7E:0053`, saved, and read it
at `slot+0x3A`, which proves the tail and the 0x4C-byte packed record.

Loop 1 runs 6 records from `$0000` (`LDX #$0000`, counter `#$0006`; six iterations,
records 0-5, destination `slot+0x000..0x1C7`). Loop 2 runs 23 records from `$030A`
(counter `#$0017`, destination `slot+0x1C8..0x7E3`): the character-template bodies,
copying span 2, the `$8702` pack and the 33-byte tail, but not the name span. The
`JSR $8702` at `$86C9` is loop 2's per-record packer call, not a separate block. The record call is not a no-op, and it is not a fixed even-offset
transpose. For each column `i = 0..4`, the packer
forms a primary triple `a = rec[+$26+2i]`, `b = rec[+$30+2i]`, `c = rec[+$3A+2i]` and a
secondary triple `a' = rec[+$27+2i]`, `b' = rec[+$31+2i]`, `c' = rec[+$3B+2i]`. If
`a|b|c != 0` it writes `a`, `b`, `c` to `image[+0x1C+i]`, `image[+0x21+i]`,
`image[+0x26+i]`; if all three are zero it writes `0x80|a'`, `b'`, `c'` to the same three
bytes. `$874D` reverses the branch on load and leaves the secondary bytes zero when the
column is unflagged. Those 15 bytes land at `+0x1C..+0x2A`; the 33-byte tail copy begins at
`+$44` and lands at `+0x2B..+0x4B`. Both destination ranges are literal. Equivalently, the
source block is three rows of five two-byte pairs at `+$26`, `+$30` and `+$3A`; the packer
takes pair `i` from each row.

**The odd bytes are conditionally saved.** `+$31` is the second secondary byte of column 0
(`rec[+$27+0x0A]`), packed at image `+0x21` only when `+$26/+$30/+$3A` are all zero. The
2026-12-13 record-0 audit was explicit: the late-game state (`00/00/00`) saved `+$31 = 54` and
reloaded it unchanged, while the pattern state (`2E/38/42`) dropped `+$31 = 39` and reloaded
`00`. The old claim that `+$31` is outside the packer is withdrawn.

The ten learned-spell masks at `+$3A..+$43` are the third row of the same five columns.
`+$3A/+$3C/+$3E/+$40/+$42` (Fire, Earth, Light, Evil, Sorcery) are primary bytes and are
restored in every column. `+$3B/+$3D/+$3F/+$41/+$43` (Water, Wind, Dark, Spirit, Mirage) are
secondary bytes and are restored only when that column's primary triple is all zero. The
record-0 pattern pass lost `43/45/47/49/4B` in active columns; the late-game pass preserved
`07/FF/0F` in empty columns. None of the six late-game records has a nonzero odd mask in an
active column, so the real party satisfies the pairing invariant, but the packer does not
enforce it.

`+$08/+$09` are not in any span and reload as zero; `+$1E..+$25` are not saved and are
recomputed effective stats (the late-game `+$21` reloaded as `55` while base `+$19` was
`4B`). The `+$26..+$39` rows are the ten elemental magic levels, current at `+$26..+$2F` and
max at `+$30..+$39`, in the order Fire, Water, Earth, Wind, Light, Dark, Evil, Spirit,
Sorcery, Mirage. The character Magic page prints them as `current/max` and opens a page only
when that element's `+$3A..+$43` mask is nonzero. The 2026-12-13 late-game pass matched eight
of the ten positions by display, and a write test (`2A/07`) printed `Fire 42/ 7`, which fixes
the `+$26` row as current and the `+$30` row as max. The last two positions were forced open
later the same day on Barbara's record: `+$2B/+$35 = 0B/0B` with the `+$3F` mask at `FF`
printed `Dark 11/11`, `+$2B = 2A` printed `Dark 42/11`, and `+$2C/+$36 = 16/16` with the
`+$40` mask at `FF` printed `Evil 22/22` (then `11/22` with `+$2C = 0B`). All ten positions are
display-confirmed, the six level rows are `confirmed` in both maps, and `element_level_layout`
is closed. The spell values on those pages scaled with the current level, so that column is
computed, not stored.

The six party records occupy 0x4C packed bytes each (`8 + 20 + 15 + 33`), which the saved
slot confirms: record 0's weapon block sits at `slot+0x3A..0x49` and record 1's name begins
at `slot+0x4C`. Loop 2 writes 23 body-only records of `0x44` bytes each (`20 + 15 + 33`)
at `slot+0x1C8..0x7E3`; `slot+0x7E4..0x7FF` is never written and reads zero (5.28).
A final `MVN` copies 508 bytes from `$1000..$11FB` to `slot+0x0800`, and the checksum plus
`$CDCD` marker go to `slot+0x09FC` and `slot+0x09FE`.

**The record-1 stat block is inside a saved span.** `$7E:0096` is record 1 (`$80` base) at
`+0x16`, the first of the eight stats `+0x16..+0x1D`, inside span 2 (`+0x0A..+0x1D`). With
the corrected 0x4C packed stride, record 1's block packs to `slot+0x60..0x67`. Record 0's
block at `$7E:0016..$1D` is the same span 2 at the
start of the slot, so it lands at `slot+0x14..0x1B`. Records 2 and 3 follow at
`slot+0xAC..0xB3` and `slot+0xF8..0xFF`. The status screen reads the live copy at `+$1E..+$25`; this
saved block is what the save packs. The same arithmetic maps record 0's HP `$7E:000E`
(`+0x0E`) to `slot+0x0C` and max HP `$7E:0010` (`+0x10`) to `slot+0x0E`; an independent JP
save dump reads `32 00` at both of those offsets. Record 1's HP `$7E:008E` maps to
`slot+0x58` and its max HP to `slot+0x5A`.

Consequence for 5.11: stat growth is durable, but only through an explicit save. Nothing
writes SRAM at battle end, so the gain stays in WRAM until the player saves, and a
game-over clears WRAM before any save can run.

### 5.14 Party battle HP: what writes damage

`$7F:600E` is written by the same interpreter copy opcode that writes the record-1 stat block.
A halting write breakpoint on `$7F:600E` stops at `$00:E0E2` (`STA [$69]`) with `A=$3B`
(59), `X=$164F`, and this parameter block:

| Address | Value | Meaning |
|---|---|---|
| `$1649` | `$600E` | destination offset |
| `$164B` | `$7F` | destination bank |
| `$164C` | `$0004` | length code, not a byte count |
| `$164E` | `3B 00 00 01` | staged source bytes |

The handler at `$00:E0BB` is `LDA $164B / STA $6B / LDX $1649 / STX $69 / LDA $164C`, then
it converts the length code: 1-2 copy `code+1` bytes, 3 copies 1, 4 copies 2, and 5 or more
copy `code-4`. Code 4 is therefore one 16-bit word, and code 3 is the single byte the
counter uses.

One battle, driven from a fixed savestate, walked `$7F:600E` through 60, 59 (frame 26595),
58 (27801) and 57 (29523), every store through `$00:E0E2`. The write is script-authored:
the battle script stages the post-damage word at `$164E` and the copy opcode stores it. No
dedicated damage routine was found, and none is expected in this engine.

A second writer exists and did not change the value. At frame 33095 a routine running from
work RAM (`pc $09:1EB4`, which is `$7E:1EB4` code installed at boot) rewrote 57/0 to
`$7F:600E`. Its role is unestablished, but it carries no damage.

**What is not established.** The copy is generic; it names no damage source. Which script
stream stages the value, and how the subtraction is expressed in that stream, is not
resolved.

### 5.15 Ghidra 65816: bank slicing and entry-point modes (non-gating)

The workspace has a WDC 65816 processor module for Ghidra: `ghidra-65816` v0.1.0
(https://github.com/ViewtifulSlayer/ghidra-65816, a fork of achan1989/ghidra-65816),
installed at `library/tools/ghidra/11.4.2/Ghidra/Processors/65816/`. It registers
language `65816:LE:16:default`. A 16-bit address space holds one 32 KiB bank at
`$8000`-`$FFFF`, so the full 1 MiB is not a single program; the bank number lives in the
project and block name (`BANK_00`) and printed addresses are the low 16 bits. A 24-bit
language and a LoROM loader are deferred to a future Ghidra upgrade.

`node tools/ghidra/bank.mjs --bank=<n>` slices bank `n` from the target ROM with the same
resolution rules as every other command (`--target`, `--rom`, `RS1_ROM_JP` / `RS1_ROM_EN`,
copier header stripped), imports it as a Raw Binary at base `$8000` with `BinaryLoader`,
and runs `tools/ghidra/LoRomBank.py`. The script names the block, applies
`tools/ghidra/entry-points.json`, and for each entry clears the window, sets
`ctx_MF`/`ctx_XF`, disassembles, creates a function and writes a plate comment. Output
goes to `work/artifacts/ghidra/`: the slice, a filtered entry table, a sidecar with the ROM
hashes and range, and the Ghidra project.

Rules:

- `MF` is accumulator width (`1` = 8-bit, `0` = 16-bit); `XF` is index width. Ghidra
  follows `REP`/`SEP`, but not `PLP`/`RTI`, so each routine needs the mode it is entered
  with.
- `entry-points.json` is the JP table and `entry-points-en.json` is the EN table. `bank.mjs`
  selects the table for the target and warns only when the table's declared target does not
  match; `inventory.mjs` honors `bodyRepair` only when the table targets the chosen ROM. The
  EN table adds 255 independent records (including 42 bank-0x20 routines, 10
  byte-identical partial-bank entries and 98 independently decoded partial-bank
  entries), 46 reviewed differing-body records with 159 decoded call sites and 21
  continuation records to its JP-derived seed (all 1,774 EN code-index entries now have
  a record).
- Decompilation is unreliable upstream. Use this for instruction boundaries, `codeRefs`
  and disassembly, not for C output.

Verified 2026-12-10 on JP v1.1: all twelve bank-0 entries disassemble as recorded in
5.10, 5.11, 5.13 and 5.14, including the copy handler's length-code branch
(`CMP #$03` / `BCC` / `CMP #$05` / `BCS` / `SBC`) and the `REP #$20` switch inside
`WriteCountryString`. Nine of the twelve are entered with `MF=1`; under the default
`MF=0` the interpreter's `AND #$1F` decodes as `AND #$C91F`.

#### Routine inventory

`node tools/ghidra/inventory.mjs` (`npm run ghidra:index`) merges the per-bank reports
into `data/<target>/code/index.json`. Each bank run already writes
`work/artifacts/ghidra/<target>-bankNN-calls.json`; the merge adds cross-bank resolution, stable
ids (`jp-b00-8220`), callers and callees per routine, and a top-level `calls` array that
keeps every site, including the ones that leave the indexed banks.

An entry is a routine boundary, not a symbol. `evidenceStatus` is `confirmed` only for a
declared entry point (55 in bank 0, 8 in bank 1, 15 in bank 2, 18 in bank 3); everything
else is `observed`, because a call target or a CDL run start proves code exists there,
not that it is a function entry
with a known mode. `sources` records which of `entry`, `cdl`, `jsr`, `jsl` and `jml` found
it. Internal routines stay `observed` even when every caller is confirmed: entry-point
status is the only thing that promotes an address, and a claim of reachability is not a
checked boundary.

Every call carries a `resolution`:

| Resolution | Meaning |
|---|---|
| `entry` | Lands on an indexed routine |
| `trampoline` | Lands on a jump - a dispatch-table slot or a one-instruction `JMP` stub. `entryId` is the routine behind the jump and `through` names the jump itself |
| `jumptable` | Lands in a declared jump-table window whose slot does not decode to an indexed routine |
| `inside-entry` | Lands inside an indexed routine's body (an internal label) |
| `runtime` | Lands in work RAM, where the bytes are written at run time: real code, but no ROM address. The stub is described in `entry-points.json` under `runtime` and in the RAM map |
| `unindexed` | Decodes, but no indexed routine starts there |
| `no-instruction` | Nothing decodes at the target in that bank |
| `outside-indexed-banks` | Another bank that this index does not cover |

The merge also sets `sparse` when a routine's body span is wider than its instructions
could cover. A 65816 instruction is at most 4 bytes, so a wider span means Ghidra fitted
the function around an undecoded island: the entry is real, the extent is not a claim.

#### Transferring the index to the other target

`node tools/ghidra/transfer.mjs` (`npm run ghidra:transfer`) seeds the EN index from the JP
one. It compares every indexed bank byte for byte and copies only banks that are identical; a
differing bank is skipped, and naming one with `--banks` is an error. A copied routine keeps its
address, body, mode evidence and name because the bytes are the same; only the id prefix changes
(`jp-b09-c000` becomes `en-b09-c000`). A call that leaves the transferred banks is normally kept
as `outside-indexed-banks`, and incoming calls from banks that were not transferred are omitted,
because those banks differ between the targets and a source-side call site there is not evidence
for the other image.

When such a call names a JP routine whose body, target bytes and jump slot are byte-identical in
EN, the tool copies only that entry boundary (and the one-instruction jump it passes through),
marks the entry `partial`, and adds a `partial` bank row. It does not claim a full bank inventory.
The three former gaps now resolve: `$02:BCB8 -> $00:8003` reaches `en-b00-88f3` through
`en-b00-8003`; `$02:C275 -> $00:9827` reaches `en-b00-9432` through `en-b00-9800`; and
`$09:F50B -> $03:B800` reaches `en-b03-b800`. The index records these under
`transfer.externalTargets`.

The transfer also applies records from the destination target's entry-point table
(`entry-points-en.json` for EN). A matching record adds `entry` to `sources`, sets
`nameSource` to `entry-point`, confirms the entry and takes the declared name;
`transfer.targetEntryPoints` records the table and matched count. All 255 independent EN
records, 46 reviewed differing-body records and 21 continuation records are present in the EN
index, and all 1,774 EN entries are confirmed.

A skipped-bank JP entry whose EN body differs cannot use the byte-identical body copy.
When its destination entry-point record carries a reviewed `bodyRepair`, the transfer imports
that one boundary with the repaired EN body and instruction count, marks it `partial`, and
records `bodySource: "entry-point-review"`; the rest of the bank is not opened.
`transfer.reviewedEntryPoints` records the count and the six trimmed boundaries. All 46
differing JP entries (bank 0: 40, bank 1: 1, bank 3: 5) were reviewed against EN: 40 keep the
JP start/end span, six trim the EN end at a tail JMP/JML or bank-20 hook (`a4b9` to `$A522`,
`bea3` to `$BEA8`, `bebd` to `$BEC2`, `c6db` to `$C6DF`, `ed5a` to `$ED88`, `b03-bbdc` to
`$BBFD`), and `a01a` keeps its JP span as a sparse CFG walk because its intra-body JMP target
remains inside the body. The same review decodes the 46 EN bodies' call sites from the EN
ROM: 159 calls (153 CFG rows plus six on intra-body JMP tails at `$A05D` and `$892C`),
resolving 147 entry, 7 inside-entry and 5 trampoline edges with 0 unresolved;
`transfer.reviewedEntryPoints` records the call count and resolutions. Five reviewed calls
retarget to the EN-only wrappers `$FF00`, `$FF10` and `$FF20`. The seven JP call sites
dropped by the review (`A524`, `B5BC`/`B5C9`/`B5CC`, `D7EA`, `BC1D`/`BC29`) were verified
against the EN ROM; none is a live EN call site (details in `differingBodies.note`).

Twenty-one reviewed continuation records cover the bank-0x20 return targets and bank-3 targets
that remained outside the partial EN bodies: 16 in bank 0 (`en-b00-bea8`, `bead`, `bec2`,
`bec7`, `c6e0`, `c6f0`, `cac5`, `ed92`, `ed96`, `edbb`, `edc8`, `ede2`, `ff00`, `ff10`,
`ff20`, `ff30`) and five in bank 3 (`en-b03-8000`, `8009`, `8012`, `bc2c`, `bc3c`). Each record carries
`continuation: true`, an explicit `window` and mode, and EN caller/ROM evidence; the three
bank-3 `$8000` slots are copied as stubs. The transfer decodes them directly from the EN ROM
with the code-ASM CFG rules, marks the entries `partial` with
`bodySource: "entry-point-continuation"` and decodes their call sites from the EN ROM;
`transfer.continuationEntryPoints` records the 21 entries in banks 0 and 3 plus 17 call sites,
all resolved to entries (including three cross-bank bank-$20 hooks). `$00:CAC5` is the
byte-identical JP routine that was not in the earlier external-target list, `$00:FF30` is
an EN-only routine in pre-header space, and `$00:FF00`/`$FF10`/`$FF20` are EN-only wrappers
called by the reviewed differing bodies.

The 98 independent partial-bank records decode uncovered EN blocks directly from the target
ROM with the same CFG rules as code-ASM (`independent: true`, `bodySource:
"independent-decode"`). The first 50-entry slice added: bank 0's 26 missing JMP slots in the
`$8000` (6: `$8021-$8030`) and `$9800` (20: `$9809-$9845`) dispatch tables; 16 bank-1 records
(the 11 `$C404` slot-block handlers `$C424`, `$C425`, `$C456`, `$C46F`, `$C4DD`, `$C54D`,
`$C5BD`, `$C62B`, `$C687`, `$C6E1`, `$C73B` plus the five `$EF58` dispatch targets `$EF78`,
`$F2E2`, `$F425`, `$F5F6`, `$FA4C`); and 8 bank-3 records (`$8333`, the four `$8F68-$8F8C`
branch handlers and the `$B803`/`$B806`/`$B824` dispatch run). Together those 50 cover 792
instructions / 1,675 decoded bytes and contribute 14 decoded call sites (13 entry and one
inside-entry `$F425 -> $F428`). The deeper 42-entry batch adds 15 bank-1 records (`$800B`,
`$C2DF`, `$C367`, `$CC36`, `$CD8B`, `$D2BC`, `$D2D0`, `$D2D6` and the seven `$F607` dispatch
handlers `$F61B`, `$F68E`, `$F701`, `$F774`, `$F7E7`, `$F88E`, `$F937`) and 27 bank-3 records
(`$80D4`, `$820C`, `$8252`, `$8255`, `$850F`, `$8525`, `$856B`, `$85C5`, `$86A4`, `$876A`,
`$8AFB`, `$8B15`, `$8B35`, `$8B45`, `$8B61`, `$8B72`, `$8B8E`, `$8BAD`, `$8BBF`, `$8BD6`,
`$8BE9`, `$8C22`, `$8C70`, `$8C82`, `$99EE`, `$9A12`, `$9A3E`), covering 1,581 instructions /
3,425 decoded bytes and adding 102 call sites (67 existing-entry, 34 new-entry, one
inside-entry `$800B -> $C137`; 0 unresolved). The final 6-entry gap-closing batch,
found by the deeper 42-entry review, adds 3 bank-1 records (`$82E2`, `$BFF4`, `$C137`) and
3 bank-3 records (`$821A`, the `$8301` JMP slot, `$8304`), covering 135 instructions / 315
decoded bytes and contributing 31 call sites (30 entry and one inside-entry `$C137 -> $C164`;
0 unresolved). Across all three batches the 98 records cover 2,508 instructions / 5,415
decoded bytes and contribute 147 call sites (145 entry and two inside-entry), all resolved.
Because the new `$82E2` block overlaps a JP-transferred sparse body, the source-call transfer
in `transfer.mjs` now skips JP calls owned by an independent or continuation entry, so the 31
fresh EN-decoded calls replace 18 stale JP transfers instead of duplicating them. `transfer.independentEntryPoints` now records 140 entries in banks 0, 1, 3 and 32 (42
bank-0x20 plus these 98); the bank-0 table slots are one-instruction JMP stubs, and the
`$03:820C` and `$03:8252` slots are one-instruction JML/JMP stubs.

The transfer also copies the remaining byte-identical skipped-bank JP bodies as partial
entries: 775 entries (bank 0: 474, bank 1: 222, bank 3: 79) beyond the nine byte-identical
entries already in the EN index and the 46 reviewed differing bodies and 21 continuation
entries. Each keeps its JP body, mode and name, is marked `partial` with
`bodySource: "byte-identical-body"` and `transferredFrom`, and its JP call sites are
transferred with target references remapped to the EN index (1,566 new call sites; the
reviewed differing bodies and continuation entries contribute their own 159 and 17 decoded
calls). In
`tools/ghidra/entry-points-en.json`, 765 of the 775 carry seeded JP records and 10 are
independent EN records (nine bank-0 single-instruction JMP slots at `$8006`, `$8009`,
`$800C`, `$800F`, `$8018`, `$801E`, `$9803`, `$9806` and `$981B`, plus the bank-1 helper
`$AE35`); nine other byte-identical JP entries were already present in EN before this
expansion (the four bank-0 external targets `$8003`, `$88F3`, `$9432`, `$9800`, the bank-0
continuation `$CAC5`, the bank-3 external target `$B800` and the bank-3 continuation slots
`$8000`, `$8009` and `$8012`). `transfer.identicalBodyEntryPoints` records the count and
banks, and `entry-points-en.json` carries an `identicalBodies` summary of the same 775
entries.

The EN-only expansion banks `0x20-0x2F` were decoded on 2026-12-24. Bank `0x20` is the only
code bank in the range: 42 independent routines (36 direct EN caller targets and six internal
helpers `$8100`, `$8690`, `$87E0`, `$8DC0`, `$9330`, `$9480`) with caller-derived modes and
CFG-verified windows. The transfer decodes them directly from the EN ROM
(`transfer.independentEntryPoints`: 42 entries in bank 32) and adds their call edges: 26 call
sites, all resolved, including the 16 former continuation targets now landing on the 18
reviewed continuation entries in banks 0 and 3. Banks `0x21-0x2F` are recorded as 15 data-only rows (`transfer.dataBanks`) with
mapped name tables, pointer/text/credits blocks and $FF padding. The bank-0/3 direct call
sites into `$20` remain omitted under the existing partial-entry transfer rule, but each
bank-0x20 record's evidence names its caller.

`data/en/code/index.json` now covers banks 2, 4, 9 and 18 in full, partial bank 0 (560
routines), bank 1 (257 routines) and bank 3 (128 routines) with the 775 byte-identical bodies
plus the 46 reviewed differing bodies, 21 continuation entries and 98 independently decoded
entries, 42 independently decoded bank-0x20 routines and 15 data-only rows for banks
0x21-0x2F: 1,774 routines, all confirmed, 61 stubs, 20 sparse entries, 3,192 call sites and 0
unresolved edges. Banks 0, 1 and 3 remain byte-different (638, 3 and 42 bytes), so their
bodies are transferred entry by entry rather than as whole banks; call edges come from the
byte-identical bodies, the 46 reviewed differing bodies (159 decoded calls), the continuation
entries (17 decoded calls) and the 98 independently decoded entries (147 decoded calls). The
index records the transfer basis, skipped banks, external targets, reviewed differing entry
points, identical-body entry points, independent entry points, continuation entry points,
data banks and applied target entry points under `transfer`.

The six bytes between the indexed bank-3 routines `$8D07` and `$8D63` (`$03:8D5D-$03:8D62`,
file `0x18D5D-0x18D62`) are `LoadGameZeroThenEnding` in the GaiaLabsDev `gaia-games` dev
naming (2026-12-26): bytes `A9 00 22 2D 80 00` decode as `LDA #$00; JSL $00:802D` and fall
through into `LDX #$1F1F` at `$03:8D63` (`EndingMain` upstream). The bytes are byte-identical
in JP and EN and no indexed call targets `$03:8D5D` (upstream records no ROM caller), so both
indexes leave the gap unindexed. The `JSL` target is `LoadGame_FarJump` at `$00:802D` (EN
slot `en-b00-802d`, `JMP $8987`, forwarding to the `$00:8797` load/checksum path); JP has no
`jp-b00-802d` entry. This is an unreached ending/load path, not a missing call edge.

Banks 0, 1, 2, 3, 4, 9 and 18 on JP v1.1: 531 routines (150 confirmed, 23 stubs, 21 sparse)
and 850 call sites - 790 on an entry, 41 through a jump, 16 inside a routine, 1 into work
RAM, 2 unresolved.

The two unresolved are stray: bank 3's `JSR $00A0` and `JSR $55BF` sit in code Ghidra
fitted across an undecoded island, and both addresses are outside the LoROM window, so
neither is a call. The work-RAM edge is `$00:DFFB JSR $16B2`, which turned out to be a
stub the script interpreter writes per call rather than installed code; the last
subsection of this chapter records the breakpoint pass that settled all three low-RAM
addresses, and with it two of the false calls this paragraph used to list.

No call leaves the indexed banks any more. The four that did - bank 2's two `JSL`s to bank
9 and bank 3's two to bank 4 - land on 4-byte `JSR target; RTL` thunks and are `entry`
resolutions now.

Bank 1 has 358 call sites, 346 of them in-bank, and 5,650 bytes marked as code by the CDL.
Twelve of its calls leave the bank: seven to `$00:8003`, four to `$00:8018` and one to
`$00:980C`. All twelve now resolve through the bank-0 jump they name - `$88F3`, `$887B`
and the `$9345` thunk - instead of stopping at a three-byte `JMP`.

#### Bank 1 entry points

Bank 1 is entered through a four-slot table at its base, not through a vector. `$8000`
holds `80 14`, a `BRA $8016` that skips the table, followed by three 3-byte `BRL` thunks:

| Address | Bytes | Target | Proven by |
|---|---|---|---|
| `$8000` | `80 14` | `BRA $8016` | `JML $01:8000` at `$00:9333` |
| `$8002` | `82 AA 00` | `$80AF` | `JML $01:8002` at `$00:932F` |
| `$8005` | `82 A4 3E` | `$BEAC` | `JSL $01:8005` at `$00:A184`, CDL-executed |
| `$8008` | `82 76 01` | `$8181` | `JSL $01:8008` at `$00:C5CC` and `$00:DCFF` |

Those two jumps are the arms of a three-way dispatch selected by `$16B8` at `$00:9318`:
`LDA $16B8` / `BEQ $9333` takes `JML $01:8000` when the value is zero (cold entry),
otherwise `DEC A` / `BEQ $9326` takes the arm that runs `LDX #$0100` / `LDY #$0000` /
`JSR $9F2A` and then `JML $01:8002`, and any larger value falls through to `JML $03:8006`.
That is the mode switch out of bank 0, and it is the only place in the ROM whose bytes
name `$01:8000` or `$01:8002`.

Each target was decoded with its own mode before being declared:

- `$8016` (11 instructions, 25 bytes) is the init path: `LDX #$1800` / `PHX` / `PLD`, reads
  `$1009` into `$15F0`, seeds `$F6`, calls `$BAD6` and merges into the dispatcher.
- `$80AF` (34 instructions, 82 bytes) is the dispatcher: copies `$0E` to `$08`, calls
  through the pointer tables at `$8081`/`$8087`/`$809F`, `JSL $00:8003` at `$80CA`, and
  ends in `JMP ($8081,X)`, so it never returns.
- `$8181` (30 instructions, 51 bytes) saves B/D/Y/X/A, sets `D=$1800`, tests bits in `$80`
  and calls `$B605`, `$815D`, `$EF27`, `$D836` and `$D2DC` before restoring and `RTL`.
- `$BEAC` (20 instructions, 32 bytes) saves B, sets `DBR=PBR`, sets `D=$1800`, dispatches
  on `$15F0` through `JSR ($BE8C,X)` and returns with `RTL`.

`MF=1` is required for `$8016`, `$80AF` and `$8181`; under `MF=0` the immediate at `$801B`
absorbs the next opcode (`A9 80 85` decodes as `LDA #$8580`). The two call sites of
`$8008` both use 8-bit A (`A9 3C`, `89 10`), which agrees. `$BEAC` sets its own widths
with `REP #$20`/`SEP #$20` and decodes the same either way.

Two things this does not settle. The `$00:932F` and `$00:9333` jumps are not CDL-executed,
so the mode-switch path is unexercised in the recordings; and the thunk targets are
reached by `BRL`, which is a branch, so the index shows the thunks with no `callees` and
the targets with no `callers`. The relationship lives in `entry-points.json` only.

#### Banks 2, 3 and 18

Bank 2 exports through 4-byte `JSR target; RTL` thunks. Twenty-two of them run from
`$8000` to `$805C` on a 4-byte grid; `$8044` (`JSR $C2B3`) is the only one bank 0 calls
directly, from the `JSL` at `$00:892F`. Declaring `$8044` and its target `$C2B3` resolves
that call; the target is CDL-executed, so the thunk was reached in the recordings. Bank 2
has only 143 bytes of CDL code, so most of its 9 routines are still inferred.

Bank 3 exports through a 7-slot `JMP` table at `$8000`, and every slot has a caller:

| Slot | Target | Called from |
|---|---|---|
| `$8000` | `$8824` | `JSL $03:8000` at `$00:8B10` |
| `$8003` | `$8028` | `JML $03:8003` at `$00:813A` |
| `$8006` | `$8210` | `JML $03:8006` at `$00:8117` and `$00:9322` |
| `$8009` | `$99CD` | `JSL $03:8009` at `$00:8B15` |
| `$800C` | `$8D07` | `JML $03:800C` at `$00:A32C` |
| `$800F` | `$8D63` | `JML $03:800F` at `$00:A330` |
| `$8012` | `$9A6E` | `JSL $03:8012` at `$00:8B1A` |

`$00:8B10`, `$8B15` and `$8B1A` are themselves 5-byte `JSL $03:80xx; RTS` thunks inside a
dispatch routine at `$00:8B00`. The targets were decoded under both widths: all seven need
`MF=1` (`A9 02 / 14 05` is `LDA #$02` / `TRB $05`) and all seven need `XF=0` (`LDX #$1F1F`
turns into `LDX #$1F` and a garbage operand at `XF=1`). The bank-3 pass below corrected
`$8D07` and `$8D63` from the `MF=0` this subsection first recorded. Bank 3 was never
executed in the recordings - 0 CDL code bytes - so none of this is confirmed by execution,
only by the call sites and the decode.

Bank 3 is also the heaviest cross-bank caller: 12 of its 16 outgoing calls are
`JSL $00:8003`, the bank-0 dispatch slot, so that slot is the service entry the mode
handlers use. The other four leave for bank 4 twice (`$04:8004`), bank 0's VRAM helper
`$CAC5` once and bank 0's slot `$980F` once.

Three bank-3 entries were proven by bank 0's display wrappers and are now declared. The
wrappers at `$9416`, `$9424` and `$9432` reach them with `JSL`, which nothing inside bank
3 does, so the bank-3 pass alone could never have found them.

| Entry | Size | What it does | Proved by |
|---|---|---|---|
| `$B980` | 20 instructions, 49 bytes | `LDX #$6000`, `JSL $00:CAC5`, `JSR $B83D`, sets `$16CD` and `$2115`, then copies `$A0` words from `$15F0C0` to `$2118` in a 16-bit loop | `JSL $03:B980` at `$00:9442` |
| `$B9B1` | 87 instructions, 186 bytes | sets `D=$1200` and `DBR=0` itself, clears `$16CD`, `JSR $BC41`, seeds `$28`, `$1C`, `$55`, `$57` | `JSL $03:B9B1` at `$00:941F` |
| `$BB3E` | 75 instructions, 158 bytes | the same setup with `$3C` stored in `$2B` before the seed | `JSL $03:BB3E` at `$00:942D` |

All three bodies are clean - no sparse fits - and `$B980` ends on `SEP #$20 / RTL` at
`$B9AE` exactly where `$B9B1` begins. Declaring them pulled 11 more bank-3 routines out
of the `JSR` walk, two of them flagged sparse (`$9688` and `$BA6B`), and added four
cross-bank call sites: the new code calls `$00:8003` twice and slot `$980F` once, and
`$B980` calls `$00:CAC5` directly. Bank 3 is now 54 routines, 17 confirmed, 69 call sites.

Bank 18 is a data bank. It has no header code (its base is zeros), no CDL code bytes and
no callers in the ROM, and the one `JSL` that names it (`$00:A054` to `$12:9C99`) lands in
tile-like data inside the sparse `FUN_0088C2` fit. Indexing it adds a bank row that says
so; it declares no entries.

Bank 25 (`$19`) is the next data-only row. It holds the 16 town pointers at `0xC8040`, the 65
town blocks at `0xC80D0-0xC85DF` and the 42 five-byte country/town-symbol records at `0xC8060`,
all already mapped by the `town_blocks` region and the `jp-town-blocks` / `country-town-symbols`
tables. The code index records `dataOnly: true`, zero routines and three `dataStructures` entries:
the 16 town-screen pointers at `0xC8040-0xC805F`, the 16 country/town-symbol pointers at
`0xC8060-0xC807F`, and the interleaved 16-byte town-block / 5-byte symbol pool at
`0xC80D0-0xC85DF` (65 blocks, 16 end records, 42 symbol records). The 64 bytes at
`0xC8000-0xC803F` are not yet identified, so they are left out of the map. The row is declared in
`tools/ghidra/entry-points.json` under `dataBanks`, so `npm run ghidra:index -- --target=jp`
reproduces it instead of dropping it as an unreported bank.

Bank 0's own dispatch was extended while closing these calls. The table at `$8000` holds
17 `JMP` slots (`$8000-$8030`), and a second table at `$9800` holds 24 (`$9800-$9845`,
ending where `JSR $9A5E` begins). Declaring the second table as a 72-byte jump window
resolved the bank-1 call to `$00:980C`.

#### Banks 4 and 9

Banks 4 and 9 are the last two banks named by a cross-bank call. Bank 4 has 108 CDL code
bytes from three run starts, so its export path was executed; bank 9 has no CDL at all and
is static evidence only. Both are entered through 4-byte `JSR target; RTL` thunks, the same
shape bank 2 uses, so the declaration pattern is the same: the thunk is the entry the call
names, and the target is declared because the thunk's `JSR` names it.

| Bank | Entry | Size | What it does | Proved by |
|---|---|---|---|---|
| 4 | `$8004` | thunk, 4 bytes | `JSR $8139; RTL` | `JSL $04:8004` at `$00:809E` and `$00:8222`, CDL-executed |
| 4 | `$8139` | 394 instructions, 787 bytes | sets both widths, `DBR=4`, `D=$1700`, then dispatches on `$00`; calls `$85B5` twice | `JSR $8139` at `$04:8004`, CDL-executed |
| 9 | `$DC15` | thunk, 4 bytes | `JSR $DC19; RTL` | `JSL $09:DC15` at `$02:C3F8` |
| 9 | `$DC19` | 55 instructions, 88 bytes | `PHD/PHP/REP #$20`, sets `D` from its own stack, `DBR=$7F`, then tests `$81F0` and `$8020` | `JSR $DC19` at `$09:DC15` |
| 9 | `$E7A9` | thunk, 4 bytes | `JSR $E7AD; RTL` | `JSL $09:E7A9` at `$02:C54C` |
| 9 | `$E7AD` | 56 instructions, 107 bytes | the same prologue trimmed by 2, stores X in `$02`, calls `$02:C455`, increments `$8028` | `JSR $E7AD` at `$09:E7A9` |

Bank 4 opens with a thunk pair - `JSR $8008 / RTL` at `$8000` and `JSR $8139 / RTL` at
`$8004` - then code at `$8008`. Only `$8004` is called, so the sibling at `$8000` stays
undeclared until something reaches it, the same rule bank 2's other 21 thunks follow. The
`$8139` body is the longest declared routine in the index at 787 bytes; it ends at `$844F`
and both of the `JSR`s inside it go to `$85B5`.

Bank 9's `$E7AD` calls `$02:C455`, which turned out to be another 4-byte thunk
(`JSR $C459; RTL`) sitting immediately before its target at `$C459`. Both are declared, so
the new edge resolved on the first merge instead of becoming a gap. The rest of bank 9 is
one chain of `JSR`s: `$D9FD`, `$DB58`, `$DBD3`, `$DBF1`, `$E540`, `$E571`, `$E653`,
`$E67A`, `$E6A8`, `$E6CE`, `$EED4` and `$CFC5`, each reached exactly once.

#### Bank 0's two dispatch tables

All 41 slots of the two tables are now declared entry points, and together they name 40
distinct targets: `$9300` is slot `$8009` and slot `$9833`. Both tables are runs of
three-byte `JMP`s with no header, so a slot is a jump, not a routine, and the routine is
whatever the jump names. The targets are listed in slot order below, so the nth address
is the nth slot.

| Table | Slots | Targets in slot order |
|---|---|---|
| `$8000` | 17 (`$8000-$8030`) | `$8220 $88F3 $8312 $82F8 $8305 $88B8 $8652 $8797 $887B $8888 $81CB $8964 $897B $897F $8983 $8987 $898B` |
| `$9800` | 24 (`$9800-$9845`) | `$984C $9A0C $8B00 $9300 $9345 $9452 $CAC5 $9356 $9349 $DD7C $9415 $9416 $9424 $9432 $93C9 $93E9 $93FF $9300 $930E $9848 $944A $944E $9337 $935A` |

Thirteen of the 40 are not plain routines. Eleven are four-byte `JSR target; RTL` thunks
(`$897B $897F $8983 $8987 $898B $9345 $9356 $935A $944A $944E $9452`), one is a four-byte
`JSR $9A5E; RTS` subroutine (`$9848`), and one is a bare `RTL` (`$9415`) that makes its
slot a no-op. `$9848` and slot `$983C`'s `$944A` chain through `$9A5E`, which the display
wrappers at `$93E2`, `$93F9` and `$940F` also call before they restore and return.

Three targets are worth singling out.

- `$8012` is `REP #$20` and falls through into `SaveSlot_Write` at `$8654`. It is a
  two-byte width-setting proxy, not a routine: a call to `$00:8012` runs the save writer
  with 16-bit A, while a direct call to `$8654` inherits the caller's width. The index
  keeps both as entries, so `$8652` shows one instruction and `$8654` the 174-byte body.
- `$9806` is `Bank00_Routine_8B00`: `LDA $16BD` selects a `JSL` to `$03:8000`, `$03:8009`
  or `$03:8012`, a RTS for 2, and a fall-through to the `$4310` DMA setup at `$8B1F` for 0.
  Bank 0 calls bank 3 through it, and twelve of the 18 calls to `$00:8003` come back from
  bank 3, so the two banks call each other through their dispatch slots.
- `$9836` is `$930E`, the three-way mode switch recorded in 5.15: it falls through to
  `$931A`, where `LDA $16B8` selects `$01:8000`, `$01:8002` or `$03:8006`.

The index follows the jumps. A call whose target is a slot or a one-instruction `JMP` is
recorded as `trampoline`: `entryId` is the routine behind the jump and `through` names the
jump, and the entry itself carries `forwardsTo`, so the hop can be crossed from either
side. 41 calls resolve this way, 18 of them the calls to slot `$8003`, which forward to
`$88F3`. A trampoline and its destination both list the call site, so caller counts
across a hop double-count.

Bank 3's seven slots are one-instruction `JMP`s declared as functions rather than as a
table, so they get the same treatment: `JSL $03:8009` at `$00:8B15` now resolves to
`$99CD`, not to the three-byte `JMP` at `$03:8009`.

Two corrections came out of this pass.

- `MapScreen_Load` was declared at `$E5D7`. The routine actually starts at `$E5D5`, where
  `AND #$0F` masks the map id before `STA $1681`; `$E5D7` is the store, two bytes into the
  routine. The proof is `JSR $E5D5` at `$00:940C`, immediately after `PLA`, from slot
  `$9830`'s wrapper. The entry moved and the `no-instruction` gap it left closed.
- The `$8000` table's window was 256 bytes, from when only the table's existence was
  known. The table is 51 bytes and data begins at `$8033` (`7B FF 7F FB ...`), so the
  window is now 51 and the entry pass no longer clears 205 bytes of data.

The bank-0 report also had one body that started before its own entry: a fit had glued
the shared epilogue at `$88E7` (`JSR $84AC; PLY; PLX; REP #$20; PLA; PLD; PLB; PLP; RTL`)
onto `$88F3`. `LoRomBank.py` now trims any declared body back to its declared address, so
an entry's `body[0]` is the entry.

#### Work-RAM calls: one stub and two misreads

Three edges into bank 0's low RAM (`$0000-$1FFF`, the `$7E` mirror) survived the bank pass
because none of them names an address in the image. A breakpoint pass in Mesen settled all
three, and two of them were never calls.

**`$16B2` is a stub the interpreter writes per call.** It holds five bytes of code, but not
the same five: `22 <lo> <hi> <bank> 60`, that is `JSL <address from the script stream>` /
`RTS`. The handler is `$00:DFD4`, opcode 3 in the interpreter's 16-entry jump table at `$DDCF`
(`LDA [$6F]` / `AND #$1F` / `ASL` / `JMP ($DDCF,X)`); it stores the word under the script
pointer at `$16B3`, the next byte at `$16B5`, `$22` at `$16B2` and `$60` at `$16B6` - and
`$00:DFFB` calls it after pushing `P`, `B`, `D`, `A`, `X` and `Y`. The return
continues with `PLY`/`PLX`/`PLA`/`PLD`/`PLB`/`PLP` and `JMP $E007`, the next script opcode.

A write log over `$16B2-$16B6` for 900 frames after reset recorded 55 writes, every one of
them from that block, always the same five bytes in the order `$16B3`, `$16B4`, `$16B5`,
`$16B2`, `$16B6`. The targets it named were `$02:8030` and `$02:8020` (the bank-2
`JSR`/`RTL` grid) and `$00:9818`, `$9821` and `$9824` (bank-0 `JMP` slots). An execute
breakpoint on `$16B2` hit six times in 600 battle frames, so live scripts use it.

So it is neither boot-installed code nor a routine: it has no ROM address and its content
changes. The `JSR` is recorded as `resolution: "runtime"`, a class for edges that land in
work RAM, and the stub itself is described in `entry-points.json` under `runtime` and as
the RAM map row `script_call_stub`.

**`$00:1CA6` and `$00:1CF0` were operand bytes read as opcodes.** Both came from fragments
that a CDL run start had created inside a routine fitted with `MF=0`:

| False call | Bytes | What they are |
|---|---|---|
| `$A031 JSR $1CA6` | `20 A6 1C` | the operand of `BF 20 A6 1C` (`LDA $1CA620,X`) at `$A030` |
| `$8511 JSR $1CF0` | `20 F0 1C` | the operand of `29 20` (`AND #$20`) at `$8510`, then `F0 1C` (`BEQ $8530`) at `$8512` |

Mesen confirmed both by halting on the address as an operand read - pc `$A030` and `$8510`
- rather than as an opcode fetch.

The root cause is the same in both places. `$A01A` is a table reader: it copies
`$7E:1CA61E`/`$1CA61F` to `$1C`/`$1D`, indexes `$7E:1CA620,X`/`$1CA621,X` into
`$22`/`$23`, stores those at `$129C,Y`/`$129D,Y` and masks `$1684` with bit 0. Under
`MF=0` its `29 01` at `$A02C` became `AND #$01D0`, and the bytes after it decoded as
`EOR ($BF,X)` and a `JSR`. The NMI's VRAM DMA service is the same story: `$84EF` had been
created as a CDL fragment in the middle of it, and under `MF=0` the `29 20` at `$8510` grew
to `AND #$F020`.

Declaring the two routines with `MF=1` fixed the extent as well as the edges. `$84AC`, the
NMI handler's service routine (`JSR $84AC` at `$84A0`), is 84 instructions and 194 bytes
ending exactly on `Clock_Tick` at `$856E`; `$A01A` is 62 instructions. Bank 0 went from 132
routines and 158 call sites to 129 and 156: the fragments at `$84EF`, `$8559` and `$A04C`
were absorbed, two false `JSR`s and one false `JSL` disappeared, and the corrected NMI
decode added its own `JSR $862E` at `$84BC`.

`$A054`'s `JSL $12:9C99` went with them. It was never a call either: `$A050` is `99 9C 12`
(`STA $129C,Y`) and `$A053` is `A5 23` (`LDA $23`), so the `22 99 9C 12` the old fit read
starts two bytes into two different instructions. Bank 18 keeps zero routines because
nothing calls it, not because a call into its data was left open.

#### Script CALL targets

The CALL handler is worth one step more than the stub it builds: the operand it reads is a
24-bit code address from the script stream, so every script call names an entry that no
`JSR` or `JSL` in the ROM mentions. Harvesting it means watching for the `$22` write to
`$16B2` and logging `$16B3-$16B5` at that moment. Across the saved states that gave:

| Target | What it is | Calls | Seen in |
|---|---|---|---|
| `$00:9818` | `$9800` table slot, `JMP $9349` | 203 | both battles |
| `$02:8034` | 4-byte thunk, `JSR $891B` | 156 | both battles |
| `$02:8030` | 4-byte thunk, `JSR $88C4` | 56 | both battles |
| `$00:9821` | `$9800` table slot, `JMP $9416` | 47 | both battles |
| `$02:8020` | 4-byte thunk, `JSR $C27D` | 24 | both battles |
| `$00:9824` | `$9800` table slot, `JMP $9424` | 14 | both battles |
| `$04:8004` | 4-byte thunk, `JSR $8139` | 5 | second battle |
| `$01:8005` | `BRL` thunk, `$BEAC` | 2 | second battle |
| `$02:8000` | 4-byte thunk | 1 | second battle |
| `$02:8004` | 4-byte thunk | 1 | second battle |

That is 509 calls over 11,000 frames of two battles (`rs1-battle-live-20261208` and
`rs1-battle1-20261208`). The castle prologue (2,320 frames), the field states (about 1,000)
and the world map (3,000) produced none, so in these builds the opcode belongs to battle
scripts. The same probe can count script calls per scene without a disassembler.

Declaring the three bank-2 thunks is what made this pass large. Their targets pulled bank
2's far-call stubs (`JSL $09:xxxx / RTS`, a 5-byte table from `$AA90` and another from
`$FF85`) into the index, those named bank 9 entries, and bank 9's code called back into bank
2 and bank 3. Three declaration batches closed the loop:

- Bank 2: `$8020`, `$8030` and `$8034` from the harvest, then `$8182`, `$81AE`, `$BCFE`,
  `$C6A1`, `$C785`, `$C7E8`, `$C966` and `$E3F6` from bank 9's calls. Bank 2 goes 11 -> 102
  routines.
- Bank 9: 22 export thunks `$CE8E`, `$D056`, `$D0B8`, `$D1D5`, `$D351`, `$DB90`, `$DC71`,
  `$DCEE`, `$DE09`, `$DE88`, `$DF00`, `$E939`, `$EAF1`, `$EB19`, `$EFD4`, `$F2DF`, `$F3E9`,
  `$F42A`, `$F492`, `$F4C7`, `$F4ED` and `$F53C`, each `JSR <address+4> / RTL` with the
  routine immediately behind it. Bank 9 goes 18 -> 67.
- Bank 3: `$B800`, a one-instruction `JMP $B824` at the base of a dispatch run.

Every target was checked for the export shape before it was declared, and six were run in
the emulator to separate a real entry from a decoding accident: `$02:88C4` executes 32
times in 2,000 battle frames and its `JSR $C3F3` 15 times, while `$09:DCEE` - the wrong half
of that pair, as it turned out - never does. The index is 531 routines and 850 call sites,
and the only two gaps are still the strays in bank 3.

#### Entry modes of the harvest

Declaring a thunk at `MF=0`/`XF=0` does not decide the mode of the routine behind it. The
call walk that follows `JSR $891B` disassembles the target in the mode of the call site, so
every routine the harvest added was entered at `MF=0`/`XF=0` whether or not that was its
own state. The audit decoded each discovered entry twice - `MF=0` against `MF=1`, then
`XF=0` against `XF=1` - and compared the streams instruction by instruction to the first
flow terminator.

- Accumulator width is inert in this population. All 85 routines (58 in bank 2, 27 in bank
  9) open with the same four bytes, `0B 08 C2 20` = `PHD / PHP / REP #$20`, so the first
  width-consuming instruction already follows an explicit switch. The other 22 bank-2
  entries are the `JSL $09:xxxx / RTS` far stubs: five bytes, two instructions, no width.
- Index width is not inert in 26 of them. Each has an `LDX`, `LDY`, `CPX` or `CPY` immediate
  before any `REP`/`SEP` that touches X. Decoded with `XF=0`, 16 of the 21 bank-2 bodies end
  exactly where the next routine's `PHD/PHP/REP #$20` prologue begins, one on a bank-2 far
  stub, one on an export thunk, one on zero padding and two on plain code; all five bank-9
  bodies end on the next `JSR target / RTL` export thunk. With `XF=1` the same bytes take a
  one-byte immediate, turn the high byte into `BRK`, and stop 4 to 25 instructions early.
- The emulator agrees where it can be asked. A 4,000-frame run of
  `rs1-battle-live-20261208` logged 235 hits over 24 of the 26 entries, and every hit's `P`
  had bit 4 clear, so X is 16-bit on entry. `P` bit 5 varied across those hits (`$01`, `$20`,
  `$21`, `$22`, `$23`, `$81`, `$A1`), which is why MF had to be decided from the prologue
  rather than from the caller. `$02:B054` and `$02:B59A` did not execute in the sample; their
  extents rest on the epilogue and the next boundary.

No routine needed a different mode, so the fix was to stop leaving the right one implicit.
The 26 index-sensitive routines are now declared entries with `mf: 0`, `xf: 0` and a window
covering the whole function body - four of them end their linear path in `BRA` and continue
as a body reached by an earlier branch - so a later change to a thunk's mode cannot re-decode
them. Bank 2 has 36 entry points (was 15), bank 9 has 31 (was 18), confirmed routines go
124 -> 150, and the routine, call and unresolved totals do not move: 531, 850, 2.

#### Naming the remaining bodies

Pinning the modes left 102 bodies in banks 2 and 9 that were still named `FUN_00xxxx` in
Ghidra: 81 that the script CALL harvest reached (59 routines and 22 of the far-call stubs)
and 21 that the earlier `JSR` indexing of banks 2 and 9 had found. A call into either bank
still landed on a decoded body with no name, so the same three facts the last pass used -
prologue, call sites, extent - were enough to declare all 102.

- 24 are not routines at all. They are five bytes, `22 <lo> <hi> 09 60` = `JSL $09:xxxx` /
  `RTS`, the bank-2 half of the far-call pairs whose bank-9 half was already declared. They
  are named `Bank02_FarCall_<target>` for the export thunk they reach, for example
  `$AAB3` -> `JSL $09:CE8E` -> `Bank09_Thunk_CE8E` -> `JSR $CE92`. The note records the
  second hop, so the name says where the call really goes.
- 78 are real routines: 42 in bank 2, 36 in bank 9. Every one opens with `0B 08 C2 20` =
  `PHD / PHP / REP #$20` and a fourth byte of `48` (`PHA`, 69 of them) or `8B` (`PHB`, 9).
  Since `REP #$20` is the third instruction, MF is always set before any accumulator
  immediate and the entry MF is inert. Thirteen build a stack frame with `TSC / SEC / SBC #n`.
- Index width matters in exactly two, `$02:84E2` (`LDY #$40` at `$8542`) and `$02:8552`
  (`LDX #$00` at `$85D9`). Both immediates sit behind a branch, so the first-terminator
  probe never reached them. `XF=0` keeps both as 3-byte instructions; `XF=1` spends the high
  byte as `BRK`. That decided the decode, and the emulator agreed: 13 entries each in 4,000
  frames of `rs1-battle-live-20261208`, `P` bit 4 clear at every hit. `$84E2` also calls
  itself at `$84FE`. The other 76 contain no index immediate before an explicit `REP`/`SEP`.
- Every body ends `RTS`, and every `BRA`/branch target in all 102 stays inside its own body,
  so each window is closed at both ends. Nothing overlaps an existing entry.

Names stay positional for the routines (`Bank02_Routine_8552`, `Bank09_Routine_D2D2`) because
the call graph proves structure, not purpose; the calls, callees and caller are in the note
and evidence instead. Banks 2 and 9 now have no `FUN_` left: bank 2 is 102 routines, all
confirmed, and bank 9 is 67, all confirmed. Confirmed entries go 150 -> 252, entry points
36 -> 102 in bank 2 and 31 -> 67 in bank 9, and the routine, call and unresolved totals still
do not move: 531, 850, 2. The 110 `FUN_` names that remain at this point are in banks 0, 1, 3
and 4.

#### Finishing banks 0 and 1

The declaration batches had already typed 71 `FUN_` bodies in banks 0 and 1 into
`entry-points.json`, but the index still showed them anonymous: `inventory.mjs` takes each
name from the bank report, and both reports had been written before those declarations
existed. Re-importing the two banks carried the names through, and the import exposed three
things that a re-index alone would have hidden.

- `$01:CFAC` claimed 445 bytes to `$D169`, but `$D065` sits inside that span with its own
  111-instruction body. The control-flow trace shows `$CFAC` reaches `$D148` from a single
  `BRL` at `$D011` and never enters `$D065`'s code; those are two parallel bodies that both
  loop back to `$CF13`. `$CFAC`'s window is now 185 bytes, and the `$D148` tail is
  `Bank01_Shared_D148`, an 18-instruction label that decodes identically under all four entry
  modes.
- `$00:E776` had a `JSR $E776` at `$E606` and a decoded body but no entry. The call walk
  recorded a target only when it did the disassembly itself, so a body that a CDL run or an
  earlier flow had already decoded was never named, and its call read as unresolved. The walk
  now records an already-decoded target too, provided it sits outside every function body; a
  mid-body target stays an internal label. `$E776` is declared at MF=1 XF=0, 88 bytes, and
  falls through into `Bank00_Routine_E7CE` for its last six instructions. `XF=1` reads
  `LDX #$00 / JSR $8C20 / DEX` at `$E79A` where `XF=0` reads the 3-byte
  `LDX #$2000 / JSR $CA8C`.
- Six more call targets were only decoded once the wider windows were in place: `$00:8C3A`,
  `$00:9932`, `$00:A405`, `$01:81CE`, `$01:81DE` and `$01:B716`. Each was traced in all four
  modes. Four need MF=1 (`$9932`, `$A405`, `$81DE`, `$B716`): MF=0 stops on a `BRK` or leaves a
  branch target undecoded, while MF=1 reaches the `RTS` at the next boundary. `$81CE` is the
  one that needs XF=0 - XF=1 breaks its 3-byte `LDX #$040C` into `LDX #$0C / TSB <$A4`. `$8C3A`
  is inert: all four modes decode the same 29-instruction stream.

Three of the 71 are alternate entries rather than independent routines: `$00:8C6D` falls
through into `Bank00_Routine_8C97`, `$01:A08D` into `Bank01_Routine_A08F` and `$01:D850` into
`Bank01_Routine_D8AA`. Each is a `JSR` target, so the name is still the address a call uses,
and its note records the shared tail.

Banks 0 and 1 now have no `FUN_` left and no same-bank unresolved call. Bank 0 is 170
routines (160 confirmed) and bank 1 is 213, all confirmed. The index is 611 routines, 1,023
call sites, 86 cross-bank edges and 0 unresolved. Two consecutive `npm run ghidra:index`
merges produce the same SHA-256 `801769b2...`, `npm run check` reports 0 errors and
`npm test` passes 24/24.

#### Finishing banks 3 and 4

Banks 3 and 4 were the last two with anonymous bodies: 37 `FUN_` in bank 3 and 2 in bank 4.
Every body was traced in all four entry modes over the gap to its next neighbour, and that
trace named the 39, but the pass did not end where it started.

- The window fixes came first. `$B980` claimed 64 bytes and ran into `$B9B1` at 49, so it is
  now 49; `$B9B1` and `$BB3E` were declared at 48 and are 186 and 158. Five more were off:
  `$8028` 64 -> 172, `$8210` 48 -> 66, `$8824` 64 -> 65, `$99CD` and `$9A6E` 48 -> 33, and
  bank 4's `$8139` 64 -> 790.
- `$8D07` and `$8D63` were declared at `MF=0`, and at that width `$8D07` desyncs on the
  `LDA #$00 / STA $16BD` pair at `$8D31` and dies on a `BRK` at `$8D3A`. Both are `MF=1`
  routines. `$8D07` is 33 instructions, not 20, and `$8D63` is 143 instructions and 325
  bytes, not 20 and 64. This was a declaration defect rather than a decoding accident: the
  subsection above had verified only the index width of the pair.
- The longer `$8D63` body changed the size of the bank. Its calls reach `$8EA8`, `$8ED1`,
  `$90D4`, `$90FA`, `$91C3`, `$921D`, `$964F`, `$9A8F`, `$9BC3`, `$9BE1`, `$9C21`, `$9C27`,
  `$9C2E`, `$9C5D`, `$9C8D`, `$9CD7` and `$9DE0` plus `$868D`, `$87C6`, `$8865`, `$8CE8`,
  `$8CF4`, `$8D00`, `$92E6`, `$9372`, `$95CB` and `$97AA` - 26 routines the 20-instruction
  decode never reached. Each was traced in four modes and named (round 2); the four bodies
  that their decode then named were traced and named as well (round 3). Bank 3 is 88
  routines, not 55, and none are `FUN_`.
- `$8F94` is the one body whose control flow runs backwards. Its `$FA`-`$FD` command handlers
  sit at `$8F5E`-`$8F93`, before its entry point, and only the `BEQ` chain from `$8F94`
  reaches them; the block is `Bank03_Shared_8F5E`, declared as a label because it is a set of
  handler tails, not a routine.
- `$8291` tail-jumps to `$834B` and calls `$8362`, two 11-instruction VRAM row helpers in the
  gap after it. They are `Bank03_Routine_834B` and `Bank03_Routine_8362`.
- Four alternate entries came out of the last two rounds: `$921D` (93 instructions with an
  out-of-line tail at `$92CC`), `$92C6` (`LDY #$00 / JMP $92A7`, a two-instruction entry into
  `$921D`), `$964F` (27 instructions, RTS at `$9687`) and `$9C1B` (two stores to `$2122`
  that fall into `$9C21`).
- Bank 4's two bodies, `$8545` and `$85B5`, are both inert across MF and require `XF=0`;
  `$8545` is 19 instructions and 46 bytes, `$85B5` 37 and 77.

Every imported bank now has no unnamed function: bank 0 182 routines (172 confirmed, 12
stubs), bank 1 213 (4 stubs), bank 2 102, bank 3 88 (8 stubs), bank 4 4, bank 9 67 and bank
18 none. The index is 656 routines, 1,152 call sites, 131 cross-bank edges and 0 unresolved,
and `check` no longer lists a gap in bank 3. `npm run check` reports 0 errors (the three EN
warnings remain), `npm test` passes 24/24, and two consecutive `npm run ghidra:index` merges
produce the same SHA-256 `759130e6...`.

One trap cost a re-import and belongs here. In `tools/ghidra/entry-points.json`, `mf` is the
65816 M flag, so `mf: 1` means an **8-bit** accumulator and `mf: 0` means 16-bit. The first
declaration of the interpreter handlers used `mf: 0` for 8-bit code; `$DEBA` then decoded as
`LDA #$8D00 / EOR $A716` and the byte `$22` inside `STA $22` became a `JSL $9003C9`, adding
two false gaps to the index. All twelve first-pass declarations were corrected to `mf: 1`,
and the `$E42A` operand decoder added later was declared `mf: 1` from the start.

#### Map-font page and the town tile-string decode

The town-overlay strings in `0xC8040` are live OBJ tile codes, not ROM kana, and the page
they name is now extracted. `$00ED5A` (WriteTownString, bank 0) fixes the encoding:

- code `0x00`-`0x3F` writes dakuten sprite `0x1BF` at `(x, y-8)`, then base tile
  `0x180 + code` at `(x, y)`;
- code `0x40`-`0x7F` writes handakuten sprite `0x1BE` at `(x, y-8)`, then base tile
  `0x180 + (code - 0x40)`;
- code `0x80`-`0xFE` writes base tile `0x100 + code` with no mark;
- `0x00` ends the string, `0xFF` is padding, and each code advances `x` by 8.

The routine stores attribute `0x25`, whose bit 0 is the OAM tile bit 8, so the tiles read
through `0x100 + code`. The page is VRAM bytes `0x8000`-`0x9FFF` (words `0x4000`-`0x4FFF`,
OBSEL base `0x4000` + address offset `0x1000`), tiles `0x180`-`0x1BF`, 4bpp, OBJ palette 2.
Tiles `0x1C0`-`0x1FF` in the same 8 KiB page are map and UI graphics, not this font. The
screen check is direct: the map-15 label `エスタミル` uses OAM tiles `0x198`, `0x1A1`,
`0x1A3`, `0x1AF`, `0x1B5` (attribute `0x25`), and tile `0x198` at VRAM `0xB300` matches the
screen glyph exactly. The first render attempts failed only because they used palette 5;
palette 2 has index 1 = black (shadow), 2 = white (fill), and index 0 transparent.

`data/jp/text.json` family `jp-town-blocks` carries the page as `fontPage`, and it is now
complete: 62 tiles over `0x180`-`0x1BD`. The kana half came from the 35 decoded town
symbols (no code conflicts), plus `0x1A7` = ニ from `ニューロード`, `0x1AC` = ヘ from
`ベイル` (and the `...へ` map-transition labels), `0x181` = 湖 from `マラル湖`, and
`0x182` = 海 from `サンゴ海` (the last two cross-checked against the EN labels
`lake malar` and `coral sea`). The dakuten and handakuten tables turn the marked codes
into voiced and semi-voiced kana, which brings `ジャングル`, `ウェィプ`, `ギルド`, `ゼル`,
`バルハラント` and `ポ` into the dump as text; the tables carry hiragana bases as well as
katakana, because the page holds both.

The 8x8 tile is four bit planes of 16 bytes, and **one plane carries the glyph**: the ink
is the bit-0 plane at `vram[0x8000 + tile*32 + y*2]`, while the other three planes hold the
drop shadow. Reading a union of all four planes is what made the first attempt at the kanji
fail: every tile came out a solid blob. On the bit-0 plane `0x183` is unambiguously 山 and
`0x186` 火, which calibrates the read. Three kanji then read directly: `0x185` = 草 (艹 over
日 over 十), `0x187` = 高 (亠, 口, 冂 with a 口 inside) and `0x188` = 原 (厂, 白, 小). Two
block pairs confirm the reading independently: map 4 block 3 is `草` + `原`, and its EN
record at the same offset is `plains`; map 0 block 4 and map 1 block 3 are `ベイル` + `高` +
`原`, i.e. `ベイル高原`.

**The page is not one kana set.** Eight tiles resisted a shape read because the page is a
bespoke set, not a gojūon run: `0x180`-`0x188` are kanji, `0x189`-`0x192` are hiragana
(の よ い さ は く う と も ま) and `0x193`-`0x1BD` are katakana in strict gojūon order. The
hiragana half holds only the ten glyphs whose hiragana and katakana forms differ, so
`まよいのもり` at `0xC840B` draws まよいのもリ: tile `0x1B4` sits between ラ and ル in the
katakana run, and one shape serves both kana.

The rest were named from live evidence, not shapes. The Bafal world-map screen draws
`まよいのもり` as six 8x8 sprites at x 120-160, y 160, and `get_oam` returns exactly
`0x192 0x18A 0x18B 0x189 0x191 0x1B4`; the ROM block at `0xC840B` holds
`92 8A 8B 89 91 B4`, the same six codes in the same order, so sprite order is string order
and the six tiles are ま よ い の も り. The captured frame is 239 lines against a 224-line
OAM space, so the label's pixels land 7 rows below the OAM y (x 121-166, y 167-174);
`work/artifacts/dump/jp-map-label-proof.png` prints the rebuilt strip beside that crop and the
two agree glyph for glyph. The last three came from the duplicated label pairs, whose
published per-map lists give `コパー峠` twice (Kjarat side, Knights side) and `カクラム砂漠`
twice (Garesa side, Northpoint side): `0xC81AA`/`0xC8207` are `コパー` + `0x180`, so `0x180`
= 峠; `0xC82C3`/`0xC82FA` are `カクラムさばく`, so `0x18C` = さ, `0x18D` = は and `0x18E` = く.

That decode also corrected four katakana misreads on the hiragana half: `0x184` = つ,
`0x18E` = く, `0x18F` = う and `0x190` = と. The Frontier label set proves all four in one
word, because the five sprites dakuten + `0x190 0x18F 0x18E 0x184` spell `どうくつ`, the
Frontier slot-5 block at `0xC80E0`; the forced map-8 render of that strip is now read as
`どうくつ` and the 8:3 town symbol follows it (see 5.10). The same tiles close the old
`...コド` oddity: the island records at `0xC84C2`, `0xC84F2`, `0xC8502` and `0xC8522` read
`アロンとう`, `マスクとう`, `カントとう` and `リガウとう`, i.e. 島 written とう, and the EN
`... isle` blocks of the same index agree.

With that table, `npm run dump` prints readable names instead of placeholders: all 65 blocks
decode, with no residual `{Txx}`/`{Dxx}`/`{Hxx}` token. The map-transition labels end in
tile `0x1AC` (ヘ), so `ローバーンへ` is the game's own `to Lobann` sign and matches the EN
block of the same index. The round-trip proof now uses the `fontPage` for both town
families, so `proof.unresolvedGlyphs` is 0 and every `proof.samples` entry carries readable
text; `checkGlyphMap` still applies its full coverage rules only when a family declares
`glyphs`.

#### The EN two-line town font page

The EN patch kept the town blocks at their JP offsets but replaced the low-code branch of
`$00ED5A`. The routine's first instructions are unchanged; at `$ED82` (file `0x6D82`) the
patch swaps `LDA $190000,X` for `JML $20:9100`. The replacement reads the code, sends `0x40`
and above to the original routine and, for a code below `0x40`, does `ASL`/`TAX` and reads a
word from `$20:F000` (file `0x107000`):

- high byte = the tile drawn at `y-8`, i.e. the first label line;
- low byte = the tile drawn at `y`, i.e. the second label line.

The pair is not an 8x16 glyph: it is two 8x8 letters, one per line. `05` is T over F and
`06` is O over R, so `0xC817A` reads `TO` over `FRONTIER`. The table is 64 words; 57 are valid
(`0x00`-`0x38`, though no label uses `0x00`) and `0x39`-`0x3F` are `0xFFFF`.

The page is the live EN map font at VRAM `0x8000`, tiles `0x180`-`0x19C`: A-Z at
`0x180`-`0x199`, `0x19A` apostrophe, `0x19B` period and `0x19C` space. The source is
`work/artifacts/rs1-en-kjaraht-vram-20261211.bin` (SHA-256
`b83535313584da261240e34118ceaee554377ff9dc564e38ddc04622dde52a48`) from state
`work/artifacts/rs1-en-map-kjarat-20261208.mss` frame 89337; the sprite table is
`work/artifacts/rs1-en-kjaraht-oam-20261211.bin` (SHA-256
`f38871813b0ec5c315ebb2379388902a3f7f0ae740e771ac3497734a12c434ea`). The map-15 Aisha
state's OAM run at y=32/40 draws `1E 1F 20 21 09 03 22 38 23 24` as `STEPPES OF` over
`GALESSA`, which pins the top/bottom order independently of the table read.

The 16 two-line labels are:

| Map:block | Offset | Codes | Top line | Bottom line | Joined |
|---|---|---|---|---|---|
| 0:4 | `0xC842B` | `30 0F 31 32 01 80 94` | BAYRE | PLATEAU | BAYRE PLATEAU |
| 1:3 | `0xC847C` | `30 0F 31 32 01 80 94` | BAYRE | PLATEAU | BAYRE PLATEAU |
| 2:1 | `0xC84D2` | `33 34 2D 35 36 0A` | PIRATE | COAST | PIRATE COAST |
| 8:0 | `0xC80D0` | `37 01 02 03 04` | JEWEL | BEAST | JEWEL BEAST |
| 9:0 | `0xC817A` | `05 06 8E 8D 93 88 84 91` | TO | FRONTIER | TO FRONTIER |
| 9:3 | `0xC81AA` | `07 08 09 09 0A 0B` | COPPER | PASS | COPPER PASS |
| 9:5 | `0xC81CA` | `0C 0D 0E 0F 10 11 12 13 11 14` | ASSASSINS' | GUILD | ASSASSINS' GUILD |
| 11:0 | `0xC8207` | `07 08 09 09 0A 0B` | COPPER | PASS | COPPER PASS |
| 11:7 | `0xC8277` | `15 08 8B 87 80 8B 8B 80 8D 83` | TO | VALHALLAND | TO VALHALLAND |
| 13:1 | `0xC82C3` | `16 17 18 19 1A 1B` | KAKLIM | DESERT | KAKLIM DESERT |
| 14:0 | `0xC82EA` | `1C 1D 91 93 87 8F 8E 88 8D 93` | TO | NORTHPOINT | TO NORTHPOINT |
| 14:1 | `0xC82FA` | `16 17 18 19 1A 1B` | KAKLIM | DESERT | KAKLIM DESERT |
| 14:4 | `0xC832A` | `1E 1F 20 21 09 03 22 38 23 24` | STEPPES OF | GALESSA | STEPPES OF GALESSA |
| 15:0 | `0xC8346` | `1E 1F 20 21 09 03 22 38 23 24` | STEPPES OF | GALESSA | STEPPES OF GALESSA |
| 15:2 | `0xC8366` | `25 26 27 28 29 2A 2B` | CRYSTAL | CITY | CRYSTAL CITY |
| 15:3 | `0xC8376` | `2C 2D 2E 2F 29 2A 2B` | CRYSTAL | LAKE | CRYSTAL LAKE |

The other 49 labels are single-line high-page strings (`MELVIR`, `MAZEWOOD`, `AUREFONT`,
`TO LOBAN`, `NEW ROAD`, ...), so their joined text is the bottom line alone. Trailing spaces
in the 10-byte field are padding and are trimmed in `lines`/`text`; `rawHex` keeps them.

The spellings cross-check against the 504-slot location table: `Bayre Plateau` (slot
`0xD0`), `Kaklim Desert` (`0xCD`), `Galessa Steppes` (`0xCE`), `Crystal City` (`0xB1`) and
`Northpoint` (`0xB8`); `Jewel Beast` is monster slot 190. The proof sheet is
`work/artifacts/rs1-en-town-label-proof-20261211.png` (SHA-256
`41e0385b0e510669a2bbe0d0ad4c092df078de6e79950b0338dba6352184a928`); the 57-pair chart is
`work/artifacts/rs1-en-low-glyph-pairs-20261211.png` (SHA-256
`729d3830778ebf7e7e45bb0adf794613aaff8d9c1027e8ef8ea15decb8242b1c`). The family round trip
is unchanged at `41dbb9336226656596175b69bcb845e9f0a88ebb9b25c1a3e2b1c69482067d86`;
`proof.samples` now carry the joined text and `lines`, and `check` requires all 65 `labels`
to match the pointer walk and their samples.

#### Content dump and the script command map

`npm run dump` writes the confirmed extraction surface of both targets to `work/artifacts/dump/`
as plain text. Each target gets an index (`jp-index.txt`, `en-index.txt`); `npm run dump:jp`
and `npm run dump:en` narrow the run.

The JP side writes `jp-monster-names.txt` (192 non-empty), `jp-item-technique-names.txt`
(471), `jp-town-blocks.txt` (65 blocks; the font-page decode resolves all 298 base tile
codes), `jp-country-town-symbols.txt` (7 country, 35 town), `jp-character-table.txt` (60
records), `jp-script-opcodes.txt`, `jp-script-variables.txt` and `jp-scripts.txt`.

The EN side writes `en-monster-names.txt` (192 non-empty), `en-item-technique-names.txt`
(471 non-empty), `en-town-blocks.txt` (65 blocks, all labels decoded),
`en-country-town-symbols.txt` (7 EN country labels plus the 35 JP town symbols the patch
left unchanged) and `en-character-table.txt` (60 records). The EN town family has no
`dispatch` object yet, so its kind/param/target columns stay `-`; the labels are unaffected.
The opcode, page-$13 and segment dumps stay JP-only: data/en has no equivalent spec, so the
EN index says so instead of labelling JP tables as EN output.

All 471 non-empty EN item slots now decode without placeholders. Twenty-one slots use codes
outside the letter rows: `BE`-`C7` are the digits 0-9 in labels such as `Item 42` and
`Special Armor 2`, while `D7`, `D8` and `DC` are the ligature tiles `le`, `ll` and `in`
(`Intelligence Book`, `Illusory Lightning`). The test pins `Item 42`, `Intelligence Book`,
`Special Gauntlet1` and `Illusory Lightning`; the dump writes them as text.

`dump --target=en` scans every written line before reporting success. A `{XX}`, `{TXX}`,
`{KXX}` or `{symbol m:i}` placeholder fails the run and names the file and line, so a font
page or glyph map that regresses cannot produce a silently incomplete EN dump.

`.github/workflows/en-dump-guard.yml` runs `npm run test:en-dump-guard` on every push. That
test builds a 1.5 MiB synthetic EN ROM with known item, monster and town labels, including a
two-line `TO / FRONTIER` block and one block for every printable low-pair code (`0x01`-`0x38`),
and checks the country-symbol dump. The 57-entry pair table also has `0x00`; that byte is the
string EOT, so it cannot occur inside a block and the test covers its entry through the codec
instead. The test runs the real `dump --target=en` path into a temp directory and checks both
outcomes: a clean fixture writes no placeholder lines, and a deliberate `0x01` item byte fails
the guard with `{01}`. When the guard fails, the workflow uploads the generated dump as the
`en-dump-guard-failure` artifact. CI needs no copyrighted ROM; the real-ROM dump test still runs
in `npm test` when the EN ROM is present.

`.github/workflows/en-dump-guard-self-hosted.yml` is the optional real-ROM counterpart. It is
manual-only (`workflow_dispatch`): register a self-hosted runner with the `rs1-rom` label, keep
the EN ROM outside the checkout, and set `RS1_ROM_EN_PATH` to that absolute path. Dispatch it
only while the runner is online; otherwise the job stays queued. Pushes no longer trigger it, so
an offline runner cannot add a skipped check to ordinary builds. The former
`ENABLE_SELF_HOSTED_ROM_GUARD` variable is no longer read. The job runs
`node src/cli.mjs dump --target=en --rom="$RS1_ROM_EN_PATH"` and fails on placeholders; it
does not delete the ROM. On failure it uploads `work/artifacts/dump` as the
`en-dump-guard-failure-self-hosted` artifact.

The dump is generated output; the registry of what is confirmed stays in
`data/<target>/tables/index.json`.

The interpreter is now mapped in `data/jp/code/opcodes.json`. `$DDCF` holds **13** entries,
not 16: the table ends exactly at `$DDE9`, the first byte of the `$0B` handler (`20 CE E4`,
`JSR $E4CE`). A command byte is `LLLOOOOO`; the opcode is `byte & $1F`, `$1F` ends a
segment, and the length field `((byte >> 5) & 7) + 1` is read only by `$00`, `$07`, `$08` and
`$0A`. Every other opcode has a fixed operand size, which is why a parser that consumes the
length field for every command desyncs after one or two commands.

- `$03` is the CALL: the command byte is plain `03` followed by a 16-bit address and a bank
  byte. Bytes `03 30 80 02` sit at `$1D:98C9`, `03 20 80 02` at `$1D:D030` and `03 18 98 00`
  at `$1D:D720`, matching the targets the `$16B2` execution breakpoint recorded.
- `$02` jumps to another segment, `$05`/`$06` are the intra-bank script call/return, `$09`
  indexes `$1D:1300`, `$0B`/`$0C` mirror the two 128-byte `$7F0000`/`$7F0080` buffers, and
  `$00`, `$07`/`$08`, `$0A` manipulate WRAM through `$1648`/`$1649`/`$164B`.
- The loader reads 13 pointers from `$1D:8000` (`$B6B9`, `$B4C9`, `$B9E9`, `$BD0A`, `$BD0E`,
  `$BD25`, `$BD29`, `$BE27`, `$BE2E`, `$B5BB`, `$B61B`, `$BCEF`, `$BA05`). The 13 pointers
  tile one pool, `$1D:B4C9`-`$1D:BE2E` (2405 bytes), so each body runs to the next pointer
  in address order. Scripts are segment graphs (`$02` GOTO); the table index comes from the
  map-event records. Entry bodies and naming: see the script-table subsection below. The
  `$1D:1300` bounds remain open.
- The `$E018` execute table has **32** entries (`$E018-$E057`), not ten, and a shared operand
  decoder at `$E42A` (60 instructions, `$E42A-$E4A8`, MF=1). Every entry the stores use is now
  named from its handler (see below).

#### The script table: entry bodies and names

`data/jp/code/opcodes.json` `scriptTable.entries` names all 13 entries, and `npm run dump`
writes the map-record mapping plus the decoded segment prefixes to
`work/artifacts/dump/jp-scripts.txt`. A name here comes from the overlays that dispatch to the
entry, not from what the body does; `idBasis` records which records those are.

| id | entry | bytes | records | first command |
|---|---|---|---|---|
| 0 | cave-overlay | 816 | 1 (どうくつ) | `$00` store, `$13:96` |
| 1 | dungeon-beast-overlay | 242 | 4 | `$01` |
| 2 | cape-rock-overlay | 28 | 6 | `$00` store, `$13:00` |
| 3 | town-forwarder-a | 4 | 6 | `$05 A5 D7` -> `$D7A5`, then `$1F` |
| 4 | unreferenced-4 | 23 | 0 | `$05 35 D7` -> `$D735` |
| 5 | town-forwarder-b | 4 | 9 | `$05 4B B4` -> `$B44B`, then `$1F` |
| 6 | plateau-town-overlay | 254 | 13 | `$05 19 D7` -> `$D719` |
| 7 | field-overlay-stub | 7 | 10 | `$00` copier, `A0 00 21 CC 07`, `$1F` |
| 8 | unreferenced-8 | 20 | 0 | `$00` store, `$13:B4`, then `02 6A C0` |
| 9 | unreferenced-9 | 96 | 0 | `$05 A9 D1` -> `$D1A9` |
| 10 | unreferenced-10 | 158 | 0 | `$05 A9 D1` -> `$D1A9` |
| 11 | unreferenced-11 | 27 | 0 | `$00` store, `$13:C3` |
| 12 | city-overlay | 746 | 8 | `$00` store, `$13:F6` |

Three facts come from the bodies rather than the names:

- **ids 3 and 5 are one-command forwarders.** `$1D:BD0A` is `05 A5 D7 1F` and `$1D:BD25` is
  `05 4B B4 1F`: one `script-jsr` (`$05`, a fixed 3-byte operand) and a terminator. Fifteen
  of the 57 script-bearing map records -- six town overlays on id 3, nine on id 5 -- run
  through two routines at `$D7A5` and `$B44B`, and the per-overlay `param` byte is the only
  thing that separates them at entry.
- **id 12's param is an index, not a place id.** Its eight callers use `$78`-`$7F`, a
  contiguous run in map order, while the other entries' params are scattered (id 2: `4F`,
  `77`, `D4`, `D7`, `F3`, `F5`). A place id would not be dense.
- **Five entries have no map-record caller** (4, 8, 9, 10, 11), matching the kind histogram:
  only `00`, `01`, `02`, `03`, `05`, `06`, `07` and `0C` appear in records, plus `0D` for the
  eight map transitions.

Entry 8 has no successor pointer, so its upper bound comes from the body itself: `$1D:BE2E`
runs `20 B4 33 25 11 1F`, `21 B4 2D 00 1F`, `C0 25 11 2C 00 1F` and then `02 6A C0`, a goto to
`$C06A`. Its body ends at `$BE42`, and `scriptTable.poolTail` records that.

**Every stream decodes, and the widths come from the handlers, not from fitting the pool.**
`$DDC1` is a second dispatch: `LDA [$6F]` / `AND #$1F` / `ASL` / `JMP ($E018,X)`. The byte
after a store prefix's address is therefore a sub-command index, not the next script command.
`$E018` holds 32 words and index 31 is `$E058`, which advances one byte and, with `$164D=0`,
jumps to `$E0BB` to write one to three bytes from `$164E` to `$164B:$1649` and return to
`$DDA2`. So inside a store block the byte `$1F` is the store, not a segment terminator.

That settles the operand counts the earlier reading left open:

- `$00` (`$DF02`) reads **one** address byte. Fields 5-7 read a second byte at `$DF33` as the
  address high byte; fields 3-4 instead replace the address with the word at `$13:<byte>`
  (`$DF29`). The stream never carries a two-byte address behind this opcode.
- `$0A` (`$DEBA`) is the mirror: fields 0-2 read a 16-bit address word, fields 3-7 read one
  byte and substitute the `$13` word.
- `$01` (`$DF4A`) carries no address. It sets `$164D=1` and jumps to `$E17D`, which reads one
  `$E42A` operand and re-dispatches.
- `$07`/`$08` (`$DE3B`) read one address byte; the length field is a repeat count, `$22 =
  field+1`.
- `$09` (`$DF52`) reads **one index byte**, not a word: `JSR $E4CE` / `LDA [$6F]` / `STA $22` /
  `JSR $E4CE`, then the `$1D:1300` lookup. The earlier table recorded a two-byte operand.

A sub-command is one byte plus an `$E42A` operand, and `$E42A` reads one stream byte (two when
that byte's own field is 7). A bare `$1F` is never taken as an operand because it dispatches
first, and that one distinction is what carries `$1D:B4C9` and `$1D:B6B9` to their last byte.

The sub-commands are a small expression language over one 24-bit accumulator at
`$164E-$1650`, with the operand staged at `$1651-$1653`. Each one ends in `JMP $DDC1`, so they
chain left to right:

| index | handler | name | what it does |
|---|---|---|---|
| `$00`, `$15`-`$1E` | `$E17D` | push | operand to `$164E` |
| `$01` | `$E18F` | mul | signed 24x24 multiply through `$E4FC` (`$4202`/`$4203`/`$4216`) |
| `$02` | `$E223` | div | signed divide through `$E572` (16-step restore-divide) |
| `$03` | `$E274` | add | `$164E += $1651`, carry into `$1650` |
| `$04` | `$E291` | sub | `$E59D` compares then subtracts, carry dropped |
| `$05` | `$E2AE` | and | |
| `$06` | `$E2CA` | or | |
| `$07` | `$E2E6` | and-not | AND then `EOR #$FFFF` |
| `$08` | `$E307` | xor | |
| `$09` | `$E323` | not | `EOR #$FFFF` on the operand |
| `$0A` | `$E33E` | shr | `LSR`/`ROR` loop, count = operand |
| `$0B` | `$E357` | shl | `ASL`/`ROL` loop, count = operand |
| `$11` | `$E29A` | sub-zero | subtract, then clamp to zero on borrow |
| `$0C`-`$10`, `$12`-`$14` | `$E36D` | var | variable read: `$E385` rereads the next byte and routes `$12`/`$13`/`$14` to `$E398`/`$E3BB`/`$E3D8`, else `$E418` |
| `$1F` | `$E058` | store | write the accumulator to `$164B:$1649` |

`$E42A` does not treat the operand as a literal for every field: fields 0-2 read the word at
`$13:<byte>`, fields 3-4 read a pointer there and follow it, field 5 is a random byte, field
6 is an immediate byte and field 7 an immediate word. The dump spells those out as
`$13:XX`, `*$13:XX`, `rand(XX)`, `#$XX` and `#$XXXX`. Across the 3,062 unique commands in
the tracked graph the 2,972 `$E42A` operands split as fields 0-2 = 1,090, 3-4 = 310, 5 = 15,
6 = 1,064 and 7 = 493.

**Field 5 is a random number.** `$E4B8` sets `$07=0`, `$08=<byte>` and calls `$801B`, which is
slot 9 of the bank-0 vector table (`$8000` holds 17 three-byte `JMP`s, `$8000-$8032`) and jumps
to `$8888`. That routine steps a seed at direct-page `$10`/`$11`:

- `$10 = (3 * $10 + $11) & $FF`, then `$11 = ($11 + 1) mod 15` (`$8895`-`$889B`).
- `$08 = $08 - $07 + 1` (the range), then `$88A9` subtracts the range from `$10` while it does
  not borrow, adds it back once, and adds `$07`.

So the result is `seed mod (hi - lo + 1) + lo`, and with the interpreter's `lo = 0` that is a
random byte in `0..<operand>`. The seed lives at DP `$10`/`$11`, which is why the API wrapper at
`$887B` (slot 8) sets `D = $1200` before calling `$8888`; the interpreter already runs with that
direct page, so `$801B` can jump straight to the body. 15 operands in the tracked graph use
this form (none in the 13 entry streams), and they sit in variance formulas such as
`... mul rand(B6); div *$13:64`, where the random multiplier is a percentage. The dump prints
them as `rand(XX)`.

Validated on all 13 entries: every body decodes to a terminator or ends exactly on its last
byte, 1,432 commands, no segment that overruns its entry, and no `$02` target that is not a
command boundary. Entry 0 ends on its final byte (`$1F` at `$BEB8`) and entry 1 on its own
(`$1F` at `$B5BA`); entries 2 and 8 land exactly on their pool bounds. A decode that produces
opcode `$0D` or higher is still desynced, because `$DDCF` holds exactly 13 words and ends at
`$DDE9`.

#### The event-id mapping

The 16 word pointers at `$198040` (file `0xC8040`) are not just town-overlay data. They are
the **event lists**: each map screen owns a chain of 16-byte records at file
`0xC0000 + pointer` (bank `$19`, reached as `$19:0000,X` because the table words already
carry the `$8000` base). A record ends the list when `+0` is `$FF`; otherwise `+0` is a
group byte, `+1` a condition mask (`01`/`02`/`04`/`08`), `+2`/`+3` tile position, `+4`-`+13`
the 10-byte map-font tile string, and the last two bytes are the dispatch word.

Read them little-endian: **`+$0E` is the parameter and `+$0F` is the kind**. The chain is:

1. `$ECC5` walks the list for `$1681`, tests each `+1` against `$C7A4` (map flags), and for
   a visible record calls `$ED5A` (position/tile string) then `$ED33`.
2. `$ED33` appends an 8-byte queue entry at `$7F:2B50 + n*8`: `+0` word `$31`, `+2` word the
   dispatch word, `+4` word `$38`, `+6` byte `$3A`.
3. `$E7F7` reads the queue: `X = $36*8`, `LDA $7F:2B53,X` (the kind), `CMP #$0D`.
   - kind `$0D` is **not a script**: `$1681 = param & $0F` (destination map screen) and
     `$36 = param >> 4` (event index to resume at). It returns without touching `$15F2`.
   - any other kind stores `param` in `$15F0` and the kind in `$15F1`, then sets `$15F2`.
4. The bank-1 loop at `$C0FF`/`$C12A` reads `$15F0` with `REP #$20`, masks `AND #$FF00` and
   `XBA`, so the accumulator arrives at `JSL $00:8021` holding **the kind**. That slot's thunk
   (`$8964` -> `$981B: JMP $DD7C`) is the only caller of the loader, which indexes
   `$1D:8000 + 2*kind`.

So kind `$00`-`$0C` is the script-table index and the parameter is the script argument left
in `$15F0`; kind `$0D` is a map transition. JP v1.1 holds 65 blocks with kinds
`00:1 01:4 02:6 03:6 05:9 06:13 07:10 0C:8 0D:8`; nothing uses `04`, `08`, `09`, `0A` or
`0B`, so five table entries have no map-record caller. The eight `$0D` records form a
reciprocal graph -- 0<->1, 2<->3, 2<->4, 13<->14 -- which is what fixes the interpretation:
a destination nibble only makes sense if it names the map that jumps back.

The chain is static, not runtime-confirmed: on an idle map `$E7F7` never executes, so a
loaded save state shows the last mirrored pointer but no dispatch. What the bytes fix is the
width: `$C101` reads `$15F0` with `REP #$20`, masks `AND #$FF00` and `XBA`, so the value in A
at `JSL $00:8021` is the high byte of the record word, i.e. `+$0F`. The `$0D` test runs on that
same byte at `$E807`-`$E80D` before either path. One live observation does support the segment
model: the Kjarat state's `$7F:5800` holds `$BE42`, which is only reachable through the
`$02 42 BE` GOTO at `$BE91`, not from any table entry.

`data/jp/text.json` family `jp-town-blocks` now carries this as `dispatch`, and
`text verify --write` re-derives the per-map `events` arrays, so the mapping is checked
against the ROM rather than annotated by hand. `npm run dump` writes each block with its
kind, parameter and resolved target in `work/artifacts/dump/jp-town-blocks.txt`. The 10-byte
string is a map-font tile string whose glyphs live in the VRAM page, not the ROM; the
`fontPage` table above decodes it to text, so every block reads as its label.

#### The page-$13 work page

Every bank-$1D expression reads and writes through page `$13`. A sub-command operand byte with
its length field 0-2 is a byte at `$13:XX`; with field 3-4 the same offset is read as a word
(`*$13:XX`); opcodes `$07`/`$08` increment the word at `$13:<byte>` because `$DE3B` fixes the
high byte at `$13`. The interpreter resolves that through the bank-0 mirror - `$00:1300` is
`$7E:1300` - so the page is ordinary work RAM, not a bank of its own.

Nothing else in the ROM observes it. A scan of all 1 MiB for the `13 7E` long-addressing pair
found three hits, and all three are operand bytes inside unrelated instructions; no absolute
access to page `$13` appears anywhere in the bank-0 listing. Boot clears `$0000-$16FF` at
`$00:8191` (`CPX #$1700`), which puts the page inside the cleared block: it is script scratch,
not save data. Across the 13 entry streams, the 25 valid secondary graphs and the script-jsr
target graph (39 graphs, 3,062 unique commands) the page carries 2,941 operands over 130
offsets.

One engine routine publishes the head of the page. `$00:AE50`-`$AF56` runs on the map screen
and needs no script:

| Field | Written by | From |
|---|---|---|
| `$13:00` | `$AE96`, `$AF06` | `($41 & $0380) >> 7`; the `$AEF5` path stores `$80` instead when `$161B,Y` is `$10` |
| `$13:73` | `$AE83`, `$AED7` | `(($51 mod 10) & $0F) or $80`; or `$1619,Y` |
| `$13:74` | `$AE88`, `$AEDA` | `$20`; or `0` |
| `$13:75` | `$AF50` | `$1614,Y`, only when `$1615,Y` is 0, after clearing `$1684` bit 2 |
| `$13:76` | `$AEE9` | `($161C,Y - $161A,Y) >> 1` |

The routine is gated on a per-entity flag read from bank `$1D` - `$1DE180,X` for bit `$40`,
`$1DD900,X`/`$1DD907,X` for `$0C` - so it is the same bank-$1D record system the event-id
mapping uses, seen from the drawing side. `$13:73` and `$13:74` are one little-endian word:
the engine writes the two bytes separately, and the streams read the result with `*$13:73`.

`data/jp/code/script-variables.json` holds the field table and `npm run dump` writes
`work/artifacts/dump/jp-script-variables.txt`. Eleven fields are named, which covers 1,290 of the
2,941 operands (44%):

| Offset | Name | Kind | Basis |
|---|---|---|---|
| `$13:00` | `pageSel` | engine | the `$AE96`/`$AF06` writes |
| `$13:73` | `cellValue` | engine | the `$AE83`/`$AED7` writes |
| `$13:74` | `cellOffset` | engine | high byte of the same word, added after scaling |
| `$13:75` | `cellAlt` | engine | the single `$AF50` write |
| `$13:76` | `cellSpan` | engine | the extent halved, and `div *$13:76` reads it as a divisor |
| `$13:7F` | `mask` | script | written and read in the script-jsr target graph; `var-7f` loads it from the workPtr record |
| `$13:80` | `range` | script | script-written in the script-jsr target graph; loaded by `var-7f` or `var` and compared with `#$5F` |
| `$13:96` | `copyDest` | script | the record-1 Strength byte at `$7E:0096` (`$1396` holds `$0096` at battle end) |
| `$13:98` | `workPtr` | script | loaded from `$13:1D`, stepped, read back |
| `$13:9A` | `workIndex` | script | `#$FAC0 + $13:B6` bit-field pointer (`1 shl $13:B8`, read with `*workIndex`) |
| `$13:9C` | `workPtr2` | script | `$13:D2 * 2 + $9891` (entry 1 / script-jsr) or `$97F5` (script-jsr), then dereferenced |

The other 119 offsets stay unnamed on purpose. Their read/write counts and the overlays that
touch them are recorded, but no static evidence fixes what they hold: 20 of them are read and
never written by any tracked command, and a name invented from the shape of an expression
would be worse than the offset. One live read (`read_memory` on
`snesWorkRam` `0x1300`, castle-prologue state) is recorded in `observation` and agrees with the
engine paths - `$13:00` reads `$80`, the byte that branch stores - but a single state cannot
name a field.

`tools/build-page13-table.mjs` regenerates the table from the ROM (it decodes with names
disabled, so it never feeds on its own output), and the test *every page-$13 operand resolves
through the variable table* keeps the counts and the renderer in step: a named field must never
fall back to hex, and no offset may appear in a stream without a row.

#### The $1000 block, the item ids and bank 4's real role

`$7E:1000-$7E:11FB` is the only work-RAM block the save path copies verbatim: the final
`MVN` at `$00:8654` moves 508 bytes to `slot+0x0800`, outside the per-record repack in 5.13.
A console observation puts gold at `$7E:1006`, six bytes into that block, which packs to
`slot+0x0806`. An independent EN endgame save (slot 1) agrees: `slot+0x806` reads `14 AE`
(5,294 gold), `slot+0x925` - `$7E:1125` - reads `1C 0D`, and the `$CDCD` marker with a
non-zero checksum sits at `slot+0x9FE`/`slot+0x9FC`, so the packing is the same in the
patched release.

Two static routines touch the head of the same block. `$00:C0B0` fills `$1000-$1005` from
`$1687,X AND #$0F` over six iterations (`CPX #$0006`), so these are the six current 3x3
formation cells (the editor's `world.formation`), not map ids; `$09:F44D` reads the array by
member and the saved copy is `slot+0x800..0x805` (5.28). `$00:C3CF` writes
`$1000+($119D AND #$0F)` from the byte table at `$C3E9` and then
increments `$119D`, so its index is a counter masked to 16. The two views only agree at
`$1000-$1005`; if `$119D` ever passes 5, the second routine writes into the gold word. Either
the counter is clamped elsewhere or that call runs with a data bank that is not 0, which is
the one thing the static bytes cannot settle.

The weapon ids live in the party records; the item inventory lives in the `$1000` block. On
English hardware (FXPak Pro data training) the protagonist's first weapon slot reads an id at
`$7E:0053` with its value at `$7E:0054`, that is record 0 at `+$53`/`+$54`. The id is the slot
number of the 504-entry name table, not a private item number: ids `$00-$1F` produce weapons,
`$40` produces the wound medicine and `$FF` an empty slot. JP slot 64 decodes at `0x0E4CA0` to
the same medicine, so the console result and the extracted table agree without a translation
shim. The sweep then covered all 255 ids, and each produced the row the English 256-row table
lists at that id, so the id space is the name-table slot space across the whole range:
`$00-$1F` weapons and shields, `$2A-$3F` enemy skills and placeholder rows, `$40-$55`
consumables, `$80-$AC` armor and `$E0-$EC` gems and key items.

The 62-slot party item inventory is at `$7E:101D-$7E:1098`, two bytes per slot (id, quantity),
with `0xFF` as the empty marker. The slots are static: consuming or selling an item clears its
slot without shifting the rest, and the next item fills the first `0xFF` slot; the menu only
looks compacted because it skips empty slots when drawing. The final `MVN` at `$00:8654`
copies `$1000-$11FB` whole, so the block is saved at slot+0x081D. The EN state
`work/artifacts/rs1-en-saved-slot2-20261208.mss` read `40 03` (Balm x3) at slot 1 and `FF` through
slot 62, and SRAM slots 0 and 1 hold `40 03` at slot+0x081D. The `+$53` pairs are weapon slots,
not the inventory: the same state read `04 00` (Iron Sword) and `08 00` (Axe) there. The
2026-12-13 save/reload differential packs them at slot+0x3A..0x49 inside the 33-byte tail
and restores them on load, so `weapon_slot_persistence` is closed; the item inventory question
is also closed.

Bank 4 is not part of the money path. Its 32 KiB is byte-identical in JP and EN, and only
`$8000-$8602` is 65816 code (the field CDL marks executed code only in `$800D-$857B`): the
sound service at `$8139` sets `DBR=4` and `D=$1700`,
dispatches on DP `$00`, and every one of the bank's 55 APU-port accesses sits in
`$8030-$85AD`, ending with the `CMP $2140` wait loop and `STA $2140` handshake at `$85A6`.
Everything past the `RTS` at `$8602` is SPC700 program and sample data, which is why a raw
byte scan for `$1006` produced `8C 06 10` at `$04:D2C0` and `BD 06 10` at `$04:DF13`: both
are operands inside that data, and disassembling them desyncs to `BRK` within ten
instructions. The same scan finds no absolute or long reference to `$7E:1006` in either
target, so the gold reader has to be found at run time with a read breakpoint.

#### The party record layout

The party records are `$80`-stride blocks at `$7E:0000`, `$0080`, `$0100` and `$0180` (5.13,
`party_roster_hp`). Console work on English hardware filled in three offsets, and all three
are consistent with that stride and with the repack spans in 5.13:

| Offset | Field | Records read | Status |
|---|---|---|---|
| `+$0E` / `+$10` | current / max HP | 0-3 | read live |
| `+$31` | elemental water level | 1 (`$00B1`) | written on console |
| `+$53..+$62` | eight 2-byte weapon slots (id, uses/level) | 0-3 (`$0053`, `$00D3`, `$0153`, `$01D3`) | written on console |
| `$101D..$1098` | 62 two-byte item slots (id, quantity) | global block | read live + SRAM copy |

`+$53` is 16 bytes: eight weapon slots of (id, uses/level). The four bases are the same offset
in four consecutive records, so the block belongs to the record and not to the global block.
Records 4 and 5 would put it at `$0253` and `$02D3`, which follows from the stride and has not
been read.

The split between saved and unsaved fields is the useful part. The stat block at `+$16..+$1D`
is in span 2 and packs to `slot+0x14..0x1B` for record 0 and `slot+0x60..0x67` for record 1.
`+$53..+$62` is restored on load and is empirically confirmed at `slot+0x3A..0x49`; the save
routine copies a 33-byte tail from `+$44`, so the weapon block is inside that tail. The 62-slot
inventory is separate and is saved whole. `weapon_slot_persistence` is closed by the
differential in 5.21; the old `item_slot_durability` question was based on treating `+$53` as
the item inventory and is closed. The earlier claim that `+$31` packs to `slot+0x27` is
withdrawn, but `+$31` is not outside the block: it is the second secondary byte of packer
column 0 and lands at image `+0x21` only when `+$26/+$30/+$3A` are all zero. The conditional
save rule is in 5.13 and was measured on record 0; the packer applies the same per-record
rule to this record's `+$B1`. Both halves of `element_level_layout` are now measured: the ten
level offsets are display-confirmed, including the forced Dark and Evil pages, and the odd
max-row bytes follow the packer rule. The level-layout question is closed.

The water byte's gate is separate from the byte. `$00B1` keeps its value while the spell is
unknown and the menu simply does not draw it. The mask block is observed live at record
`+$3A..+$43` (record 0 `$7E:003A-$7E:0043`, record 1 `$7E:00BA-$7E:00C3`), one byte per
element in the order Fire, Water, Earth, Wind, Light, Dark, Evil, Spirit, Sorcery, Mirage.
`0x00` is none and `0xFF` is all; intermediate bytes are subsets. In the EN state
`work/artifacts/rs1-en-spell-masks-20261213.mss`, record 0 read `00 07 00 FF 01 00 00 0F 00 00`
and record 1 read `00 07 00 01 01 00 00 0F 00 00`; Lexyk's Magic pages showed Water 3,
Wind 8 and Light 1, and Guella Ha's showed Water 3 and Wind 1. Those page counts match the
`0x07`, `0xFF` and `0x01` bytes. The bit-to-spell order is mapped: bit i (`0x01` = bit 0)
selects that element's i-th spell in ascending table order, which is how the page lists them.
The 2026-12-13 single-bit pass on Barbara's record read `01` Hellfire through `80` Incinerate
for Fire, `01` Poison Gas and `80` Death Hand for Evil, and `07` Healing Water, Strength Water
and Rain Call for Water. The page list is rebuilt from the live mask while the menu is open, and a page also needs
the element's max level to be nonzero. Both conditions are decided in the same gate,
`$00:D7A3`, and the order is what makes a mask-only page disappear. It is entered with
`X = record + $26 + element`, so `$000A,X` is the `+$30` max-level byte and `$0014,X` is the
`+$3A` mask. It loads the max byte first and returns carry clear on `BEQ $D7C2`, before the
mask load at all; only a nonzero max reaches `LDA $0014,X`, and a zero mask then walks its
eight zero bits and returns clear too. The pager consumes that carry at `$00:D5CF` to skip
the element, and the `$00:D61B` walk does the same for its `$4E` span. A mask-only page with
a zero max level is therefore skipped because the mask is never read. The readers are now
identified on the EN image; JP
bank 0 differs and was not re-run, so the addresses are EN CPU addresses. `$00:D7E3` builds the page,
entered once per page from `$00:D6D8`: it reads the element byte once at `$00:D7FF` with
`LDA [$41],Y` (`Y=$14`), stores it in `$53`, then loops `$00:D804..$00:D83B` eight times with
`LSR $53; BCC`, drawing one entry per set bit through `$00:D854` from the `$0C`-byte table at
`$1D:E180`. `$41` holds record `+$26` + element, so `[$41]+$14` is `+$3A` + element.
`$00:BFB8` scans all ten bytes through `$1C` and takes the `$DD34` path only when every byte is
zero, and the pager at `$00:D5BE` calls `$00:D7A3` (max test at `$0A,X`, then the `$14,X`
mask test) to skip an element page that fails either test. The 2026-12-13 live counts on
Aisha's page make the order visible: six `$00:D7A3` entries with `X = $0226/$0227/$0228`
produced only two `$00:D7A8` mask loads, because Fire and Water returned at the max test.
Forced-PC runs at `$00:D7A3` with `X = $0226` (`+$30 = 0`, mask `FF`) executed
`$D7A3 -> $D7A6 -> $D7C2` with carry clear and no `$D7A8`, and with `X = $0228`
(`+$30 = $63`) executed `$D7A3 -> $D7A6 -> $D7A8 -> $D7AB -> $D7C4` with `A = FF` and carry
set. The state `work/artifacts/element-levels-00-roster-20261213.mss` was reloaded afterwards
and the temporary write discarded. On Aisha's `FF` Earth page the counts were one `$D7E3` entry, eight `$D804`
passes and eight `$D854` draws; the save screen's record copy reads the same ten bytes from
`$00:A71D`. The save path treats the five odd mask bytes as secondary and preserves
them only in an empty column (5.13).

Where the other elemental levels sit is now measured. The 2026-12-13 late-game pass opened
each party member's Magic page and matched its header against the record pair: Fire 99/99
(Barbara, `64/64` with the display capped), Water 51/51 and 99/99 (Guella Ha, Claudia),
Earth 99/99 (Aisha), Wind 50/50 (Guella Ha), Light 15/15, 10/10, 25/25 and 66/66 (Guella Ha,
Sif, Claudia, Aisha), Spirit 30/30, 15/15, 30/30 and 37/37, Sorcery 99/99 (Sif) and Mirage
99/99 (Claudia). A write test printed `Fire 42/ 7` from `+$26/+$30 = 2A/07`, so the `+$26` row
is current and the `+$30` row is max. Dark (`+$2B`) and Evil (`+$2C`) were forced open the same
day: writing the mask and the pair on Barbara's record printed `Dark 11/11` and `Dark 42/11`,
then `Evil 22/22` and `Evil 11/22`, so those pages read the same pairs as the rest. The spell
numbers under each page scaled with the level, which makes them a computed power column rather
than fixed costs. The two states
also carry an eight-value base-stat block at `+$16..+$1D` and its runtime mirror at
`+$1E..+$25` (both read `06 07 04 04 04 06 05 06` for the same character). It is mapped as
`party_record1_strength` through `party_record1_charisma`, with the mirror at
`party_record1_stats_mirror_lo`/`_hi`; it is not the water byte's array.

#### The event rank at `$7E:1125-$7E:1126`

`$7E:1125-$7E:1126` is the game's one persistent 16-bit Event/Battle Rank (u16 LE; saved block
`slot+0x0925`). `event_battle_start` increments it together with the separate
`$7E:1123-$1124` battle counter (`$1123` selects reserve-character growth records). A console edit
of `$1125` does not change world state until a world-state check runs: `event_script_2nd_08`
(`event_rank_stage_loop`) advances the stage byte `$7E:10F5` while the rank meets the next
threshold. `[EVENT:16]` is that trigger; `EventScriptRun(A=0x16)` (`$00:8021` -> word
`$1D:802C`, secondary table entry 8) is synchronous and needs no map reload for flag state.
Research log: [20261229-03 battle-rank research](../../library/sessions/current/20261229-03_rs1-baserom_battle-rank-modifier-research.md);
the debug-en editor and live checks are in 10.4.

**Rank model.** The 16-word `formation_value_thresholds` table (0, 40, 84, 132, 184, 240, 300,
364, 432, 504, 580, 660, 744, 832, 924, 1020) gives a derived formation tier 0-15; a 0-6 roll
variant picks a formation group row, and `FormationSelect` stores the per-battle choice at
`$7F:8030`, copied to `$13B1` for battle formulas. There is no separate persistent Enemy Rank.
The stage table `rank_10f5_thresholds` at `$09:BC60` lists stage 0-31 thresholds
`0020,0030,0040,0050,0060,0070,0090,00A0,00B0,00F0,0140,0150,0190,01A0,01B0,01C0,01CC,01DC,0230,0240,0250,0260,0270,02D0,0320,0330,0340,0350,0360,0370,03C0,0410`,
then `270F` from index `0x20`; stage 32 is therefore reached at rank 1040. Each stage advance
applies a 48-byte `rank_stage_records` record from `$1C:F0A0-$1C:F6FF` (34 records, stages 0-33)
to nibbles `$40-$9F` of the array at `$109D` (`$10BD-$10EC`). Rank 9999 must never be saved: at
stage 32 the threshold is 9999, so it advances to stage 33, applies record 33, then loops to the
missing record 34. The debug-en editor clamps to 0-9998.

**The two static loads.** A byte scan for an opcode followed by `25 11` finds two loads of the
word in the JP ROM, `AF 25 11 00` at `$02:BF37` and `$02:BFBC`, inside `$02:BED8` and
`$02:BF5F`. The first ends with `PLB`/`PLP`/`PLD`/`RTS` at `$BF5B-$BF5E`; the second runs to
`$C000`. Earlier notes called `$02:BED8` a map-entry Event Rank reader; that role is withdrawn.
Gaia `name-mapping.md` renames `$02:BED8` `DisplayEngineInitRoll`, and `display_engine_start.asm`
shows the battle-start display setup: it loads the backdrop, does
`REP #$20; LDA $00:1125; TAX; JSR $B88E` (`FormationStart`, with `$15F0/$15FC`) and passes the
rank to formation selection. The companion `$02:BF5F` calls `$B8C0` and has no caller: it fills
16 bytes with `$63` at `$7F:6016 + n*$100` for six units through `$C789`, and its wrapper at
`$BD88` has no reference in either ROM. The first load takes the 16-bit word in X; the second
has no `REP` of its own, so its width depends on the mode the `$09:C736` thunk leaves. The word
load explains the second code: `$7E112600` writes `$00` to `$1126`, the high byte of the same
word, so the pair is one rank value and the cheat pins the high byte at zero.

Bank 2 had no index entry between `$BD02` and `$C27D`. The gap is now closed by five
declarations: the wrappers at `$BD3E`, `$BD63` and `$BD88` and the two routines at `$BED8` and
`$BF5F`. The wrappers are the call sites, and two of them are themselves reached from the
script-call thunk grid at `$8000` and `$8050`/`$8058`/`$805C` (`JSR $BD3E`/`$BD63`; `RTL`), so
`$02:BED8` runs in normal play at battle start. Declaring the five lifted the bank from 102 to
107 entry points and the index from 656 to 750 routines, because these routines' callees were
followed for the first time.

The 89 anonymous bodies that pass left behind are now named, and bank 2 has no `FUN_` function
left: 68 `Bank02_Routine_*` bodies and 21 `Bank02_FarCall_*` trampolines, each declared with
the extent Ghidra reaches from it, so the bank's 201 entry points cover its 201 routines
exactly. The 21 trampolines were the whole of the old unresolved count: every one is
`22 lo hi 09 60`, a `JSL` into bank 9 followed by `RTS`.

The bank-9 side of those edges is declared as well. Each far call lands on a 4-byte `JSR`/`RTL`
thunk in bank 9, and 19 of the 21 thunks jump into a routine that begins at the very next byte,
so both halves are declared: 21 `Bank09_Thunk_*` and 19 `Bank09_Routine_*`. The two remaining
targets, `$CFC5` and `$DFF6`, were already declared. All 21 thunks decode to the same two
instructions in all four MF/XF modes, and each target is entered at MF=0 XF=0: 13 change width
or desync on a BRK at XF=1, six are inert. Closing those edges surfaced eight in the other
direction, `JSL $02:C7A6`, `$02:C7C7` and `$02:CB8C` from bank 9. They are three more 4-byte
bank-2 API thunks over the routines at `$C7AA`, `$C7CB` and the already-declared `$CB90`, and
declaring those five closes them.

The last 29 anonymous bank-9 bodies are declared too, so bank 9 is covered the way bank 2 is:
136 entries over 136 routines and no `FUN_` name left. Every one of the 29 decodes at MF=0
XF=0 with no BRK/COP and ends RTS on its own last byte, and the four-mode probe of the earlier
edges already showed MF is inert across this bank, so the mode is corroborated rather than
assumed. They sit in five runs - `$C037-$C154`, `$C5AF-$C6BD`, `$CB70-$CD9D`, `$DAC6-$DB53`
and `$E0C4-$F3C1` - and every window stops at the next entry.

Three of them now carry behavioural names. `$C037` and `$C086` are
`Bank09_TileRowUpload_819C` and `Bank09_TileRowUpload_819A`: both take a row index from the
high byte of the argument, compute a 32-byte source at `$7F:A000 + row*$20` (a 1 KiB page of
32-byte rows), commit the previous transfer handle with `$DE8C`, queue a type-1 32-byte entry
through `$DE0D` and keep the new handle at `$7F:819C` and `$7F:819A` respectively, so the pair
double-buffers two rows. `$CBE1` is `Bank09_TextWindowRender_81C6`: it works in the 32-column
tile buffer at `$7F:81C6`, uses argument bits 6-7 to pick the 0x180-tile (12-row) buffer at
`$81C6` or the 0x140-tile (10-row) buffer at `$8346`, measures the string with the bank-2 scan
helpers `$C7A6`/`$C7C7` and fills runs through `$C785`. Its caller `$CDA2` converts the returned
offset into a VRAM byte address with the Mode-7 multiplier (`$211B`/`$211C`, product at `$2134`),
base `$0800` or `$6C00`, which is what ties the buffer contents to the PPU.

The same pass caught six truncated windows. `ProbeModes4` stops at a branch, and `$CDA2`,
`$CEC5`, `$DC19`, `$E7AD`, `$F3C6` and bank 2's `$C459` continue past it, usually into the
`PHP` ... `PLP`/`PLD`/`RTS` frame restore that Ghidra decodes as a `BRK` because it does not
follow `PLP`. All six windows now cover the true extent and none touches a neighbour. Ghidra's
analysis of `$CDA2` still stops at `$CE1F`, so the reviewed code-index body carries the full
130-byte extent `$CDA2-$CE23`; the raw bytes from `$CE1A` are
`TSC/CLC/ADC #$0003/TCS/PLA/PLP/PLD/RTS`, ending `$CE23`.

The last unclaimed stretch, `$E818-$E938`, turned out to be another API block and is declared:
four 4-byte thunks and their bodies, `$E818`->`$E81C`, `$E83E`->`$E842`, `$E863`->`$E867` and
`$E8C4`->`$E8C8`, each pair ending exactly where the next begins and the last body ending at
`$E938`, one byte before the declared `$E939` thunk. It follows the same layout as the
`$E7A9`/`$E7AD` and `$E939`/`$E93D` pairs, but nothing in the indexed banks calls it and
neither CDL recording marks it, so the layout rather than a trace is what identifies it. Bank 9
is now 144 entries over 144 routines with no unclaimed code between `$C000` and `$F46F`.

The index is now 824 routines (814 confirmed), 1,505 call sites and 0 unresolved, up from 750
routines, 1,375 call sites and 21 unresolved. Bank 2 has 201 entry points and bank 9 has 136,
with no unresolved edge and no anonymous body in either bank.

One static writer is indexed: the script store at `$00:BE39` writes `pageSel` (`$13:00`, the
current page selector) to `$1125` before jumping to `$C06A`, in script 8 of the bank-`$1D`
table, which no map record dispatches.

The running totals above are chronological. The authoritative counts are in
`data/jp/code/index.json`: 1,617 routines (1,502 confirmed, 115 observed), 3,003 call sites, 289
cross-bank edges and 0 unresolved, with EN at 1,774 routines (all confirmed; 255 entry points
independently confirmed, 775 byte-identical partial-bank bodies transferred, 46 differing JP
bodies reviewed with 159 decoded calls, 21 continuation entries in partial banks 0/3 with 17
decoded call sites and 98 independently decoded partial-bank records with 147 decoded call
sites), 3,192 call sites and 0 unresolved edges. The JP entry table
adds the 37 bank-9 scroll and tile-row gap entries (`$09:C7E2-$09:CB13`), three named tile-row
helpers (`$DFB9`, `$E020`, `$E04A`), the 18 hidden bank-2 far-call stubs (`$02:AA4A-$02:AA9F`,
bodies ending at `$02:AAA3`), the 14 `Bank02_DisplayObject_*` wrapper handlers
(`$02:A2A6-$02:A589`) that call those stubs, and the remaining 134 `Bank02_DisplayObject_*`
handlers (`$02:895C-$02:A9FC`) in the display-object gap. Rebuilding bank 2 also added 102
call-target routines outside the gap as observed entries; the reverse pass promoted one
(`$02:C63F`) to a declared entry, leaving 101 observed call targets. The next bank-9 pass
declared 32 far-call thunks, 25 endpoint bodies and 9 nested helpers, resolving all 32 bank-2 to
bank-9 calls. The final reverse pass declared 7 bank-9 to bank-2 thunks (`$02:C4C0`, `$02:DD07`,
`$02:E24E`, `$02:E2CA`, `$02:DD82`, `$02:C6C3`, `$02:C63B`) and two target bodies (`$02:C63F`
`Bank02_IntegerSqrt16`, `$02:C6C7` `Bank02_HighBitIndex16`); the other five thunks forward to
existing bodies. Bank 2 is now 477 routines (376 confirmed entries plus 101 observed call
targets), and the JP index has 0 unresolved calls. The endpoint and range tables are in
`data/references/rs1-bank09-display-object-farcalls.md`.

### 5.16 The equipment-change gates at `+$0B`

The packed sex/handedness byte at record `+$0B` is also the equipment-change gate. The low bits
are the X0 display encoding; bits 4-5 are the two refusal flags the guide documents as `0x30`
and `0xB0`:

| Value | Status screen | Weapon change | Armor change |
|---|---|---|---|
| `0x00` | Male / Right | allowed | allowed |
| `0x80` | Female / Right | allowed | allowed |
| `0x10` | Male / Right | allowed | refused |
| `0x20` | Male / Right | refused | allowed |
| `0x30` | Male / Right | refused | refused |
| `0xB0` | Female / Right | refused | refused |

`0x40` (Male / Left) and `0xC0` (Female / Left) were exercised for the display only; no
equipment sequence was run at those two values. The status screen masks the byte twice:
`AND #$80` at `$00:ABCC` picks Sex and `AND #$40` at `$00:ABFF` picks Handed, from the
record byte loaded at `$00:ABC4` / `$00:ABF7`.

**Handlers.** Both sit in bank 0 and both read the menu actor's record:

- Weapons: entry `$00:B3E6`. `JSR $CCDE` turns the actor into `$1C = actor * $80`; `CLC` /
  `ADC #$0B` / `STA $1C` points at `+$0B`; `LDA ($1C)` at `$00:B3F3` reloads it and
  `AND #$20` at `$00:B3F5` reaches `JMP $00:A0D2` when the bit is set, refusing the action.
- Armor: entry `$00:B3FC`. The same byte load at `$00:B409`, `AND #$10` at `$00:B40B`, and
  the shared `$00:A0D2` refusal path.

The JP handlers are byte-identical: `0x33E6-0x33FB` and `0x33FC-0x3411`, inside a
byte-identical block `0x33C0-0x3411`, with the `$CCDE` helper identical at `0x4CDE-0x4CEF`.
Bank 0 differs in 638 bytes elsewhere, none in this region.

**The gate is on the change press, not the page.** Weapons and Armor both open at any value.
At `0x30` the Armor page opened on the equipped Head slot but two A presses gave no
Unequip panel, and the Weapons page opened with Equip selected but two A presses gave no item
list. At `0xB0` the status screen read Sex Female / Handed Right-handed with Defense 6 and the
eight stats unchanged, and both change presses were refused the same way. At `0x10` the Armor
page refused while Weapons still opened its list; at `0x20` Weapons refused while Armor still
showed the Unequip panel.

**The write test.** At `0x00`, A on Head showed Unequip and A on it wrote
`$7E:0145..$7E:0146` `8E 01 -> FF 00` and Defense `6 -> 4`; picking Chain Helm from the item
list restored `FF 00 -> 8E 01` and Defense `4 -> 6`. At `0x80` the Unequip prompt appeared
again. The body slot (`$7E:0147..$7E:0148` `80 01`), HP/MP and the eight stats never moved, and
the menu rewrote only the cached derived bytes at `+$66/+$67` (`06 26 -> 04 21 -> 06 26`). The
byte was restored to `0x00` after every run, and the 128-byte record dump was byte-identical to
the pre-test dump when no equipment changed.

**States and screenshots.** Use `work/artifacts/rs1-jp-field-quiet-20261212.mss` (frame 25306, map 15,
record 2 baseline: `+$0B` `0x00`, head `8E 01`, body `80 01`, Defense 6, eight stats `04`) and
`work/artifacts/rs1-en-field-20261212.mss`. Do not use `work/artifacts/rs1-jp-field-20261212.mss`: that
state resumes onto a pending encounter and the Y press is consumed by a battle command window.
Decisive frames: `jp-rerun-08-weapon-20-refused` / `-09-weapon-00-list`,
`-11-armor-10-refused` / `-12-armor-00-panel`, `-13-armor-20-allowed`;
`jp-combo-04-armor-30-refused`, `-06-weapon-30-refused`, `-07-status-b0`,
`-09-armor-b0-refused`, `-11-weapon-b0-refused`; `en-combo-05-armor-30-refused`,
`-07-weapon-30-refused`, `-08-status-b0`, `-10-armor-b0-refused`, `-12-weapon-b0-refused`.

**Scope.** Record 2's own byte was set to `0x10`, `0x20`, `0x30`, `0x80` and `0xB0`; records 0, 1
and 3 were never set to `0x30` or `0xB0` (record 3 stayed at `0x00` as the EN control and still
allowed the change). The reader and handlers are shared across records, so the other rows inherit
the behaviour without their own combined-value run. The map rows are `party_record0_sex_hand`
through `party_record3_sex_hand`; the `codeRefs` on each name the handler addresses above.

### 5.17 Landing page and generated metrics (non-gating)

`docs/index.html` is the GitHub Pages landing page. It is a static, self-contained file:
inline CSS and one small copy-to-clipboard script, no external fonts, CDNs or analytics.
It is not part of the Tier 1 gate and does not read a ROM.

The metrics block between `<!-- site-metrics:start -->` and
`<!-- site-metrics:end -->` is generated, not hand-written:

```bash
npm run site          # rewrite the block from data/jp/ and data/en/
npm run site:check    # fail when the block is stale
```

`site` reuses `collectProgress()` from `src/commands/progress.mjs`, so the page and the
README table are driven by one data source. `.github/workflows/check.yml` runs
`npm run site:check`. The block has no timestamp; a change to any input produces a
deterministic diff.

The page is served from a project subpath (`/rs1-baserom/`), so internal links are
relative and README, RUNBOOK and NOTICE links use absolute GitHub blob URLs.
`docs/sitemap.xml` records the canonical URL; update it if the Pages URL changes.
`docs/.nojekyll` disables Jekyll processing.

Publishing: repository Settings -> Pages -> Deploy from a branch -> `main` / `/docs`.
The page must not host ROM images, extracted graphics, scripts, third-party patches or
Tiger's Nest article text, tables, images or Japanese page titles. Its footer mirrors
`NOTICE.md` and points removal requests at the issue tracker.

### 5.18 The `$10FA` scenario byte is a saved mirror

`$7E:10FA` packs to `slot+0x08FA` inside the `$1000-$11FB` copy from 5.13 and holds the
protagonist value in every save checked: `0x03` Hawke, `0x04` Aisha and `0x00` Albert. It
is not the live scenario selector.

The only direct reference in the 13 bank-`$1D` event scripts is the store block at
`$1D:B6CF` (`A0 FA 10 0C 0C 1F`), which copies `$13:0C` to `$10FA`. The preceding
instruction at `$1D:B6CA` loads `$13:0C` from `*$13:0A`, and `$1D:B6D5` uses `$13:0C`
itself for the `$13:B6` table index. The event logic therefore consumes the page
variable; `$10FA` receives a copy.

A raw-ROM scan found no `LDA`, `CMP` or `STA` absolute, long or indexed form targeting
`$10FA` in either target; the single `A0 FA 10` hit is the script opcode above. On the JP
Aisha Crystal City state, a direct `snesWorkRam` read counter at `0x10FA` saw zero reads
through the field, the Y menu, the map-entry banner and 120 idle frames, while a control
counter at record 0 `+$0E` fired when the menu opened. Writing `0x03` left the byte at
`0x03`, the party record at Aisha `0x04`, and the scene and banner at Crystal City.

An exact-byte counter cannot see a block copy into a staging buffer, so a consumer through
a staging copy is not excluded. The `scenario_leader_reader` debt is closed as a negative
result for the field, menu and map-entry paths. The new-game protagonist-selection path
was not reached: a soft reset from the save menu did not return to the title, and the title
attempt selected LOAD before the character-select screen. The row is now
`saved_scenario_mirror` in both RAM maps, with `$1D:B6CF` as its `codeRefs` entry.

### 5.19 The party-record state gate and the battle-status HUD

Record `+$14..+$15` is a two-byte per-character state word, not a stat. It sits immediately
before the eight saved stats at `+$16..+$1D`. The values are state-dependent rather than
character constants: JP field record 0 Albert `02 00` and Sif `00 05`; EN Hawke `04 01`,
Claudia `01 00`, Sif `01 00` and Guella Ha `05 02`; JP Hawke read `01 01` while the EN
endgame save read `04 01`.

No reader of the two bytes has been identified. `$00:D7A3`, called from `$00:D5CF` and
`$00:D61B`, is not one: it is entered with `X = record + $26 + element`, so its `$000A,X`
and `$0014,X` loads are the `+$30` max level and the `+$3A` spell mask, and none of the
addresses it forms reach `+$14`. The earlier attribution of this word to that scan was a
misreading of the indexed base and was corrected on 2026-12-13. `$00:D651`, the bit walk
that reads `$1F/$20` and `$1D:E180`, belongs to the spell-list path, not a `+$14` bit test.
The row is `party_record0_state_gate` in both maps at `observed`, which covers the live
read of the bytes; the consumer, the bit meanings and the role of `+$15` stay open.

A read-breakpoint sweep on 2026-12-13 found no functional reader on the reachable surfaces.
With log read breakpoints on `+$14..+$15` for records 0-5, opening the Save panel from the EN
endgame roster produced 12 reads, both bytes of all six records, every one at `PC $00:A71D`
with `X` walking `20, 21, 148, 149, ...`; that is the record copy into the slot preview, not
a test. The status, Magic list and pages, Weapons, formation and Item/Save/Speed/Sound
screens produced none, 1200 idle field frames on `rs1-en-field-20261212` produced none, and
about 1740 battle frames on JP `rs1-battle-live-20261208` produced none, although unit 0 at
`$7F:6000` held `02 00` to match Albert's record.

A byte scan of both images found the same `$0014`/`$0015` operand sites. Inside known code
banks they decode as the spell-mask read `$00:D7A8`, a second Magic-page scanner
`$02:8D5E`, the `$7F` battle-array indexes (`$02:B910`, `$02:B91A`, `$02:ABEE`,
`$02:EDC7`, `$09:E337`, `$09:E74B`, `$09:E9A7`, `$09:E9EF`, `$09:EE81`, `$09:EE8D`), the
packer loads `$00:872F` (storing the word into `$70:000A,X`), `$00:8765` and `$00:877D`
(the unpacker writing it back), and the display-object spawner at `$02:851E`, `$02:8591` and
`$02:85A5` that copies the parent's child head `+$14` into the new node's `+$18` and writes
the node back into the parent's `+$14`. That insert also fills `+$0A`, `+$0C` and `+$12` in
the new node, so it is not the party record; an earlier description of it as a record clone
is withdrawn, and the structure it links is the `$7F` display-object pool recorded in 5.22.
No absolute `$7E:0014` read and no long write to the word exists in either image. The reorder commit and the
scenario join and leave paths were not exercised, so a consumer there is not excluded.

The battle HUD reads a separate copy of the status word. Battle unit 0 carries it at
`$7F:600C`, and the loop walks 16 records at a `$100`-byte stride. `$03:B87E` loads
`$7F:600C,X`, shifts to the highest set bit and calls `$03:B8A3`; that routine reads
`+$6C`, masks `#$1F1F`, subtracts `#$0100`, shifts left three and indexes `$03:B920`, and
`$03:B8D3` writes four-byte descriptors into `$7F:5350` and `$7F:53B0`. `$09:F540` remains
the full status-word supplier to battle logic.

A live JP write of `0x04` to `$7F:600C` was read by `PC $03:B882` on the next status
refresh, which proves the consumer. The icon did not appear in the frozen command-menu
frame: record 0's `+$6C` is `0x1300`, the placement lands near X=0/Y=0x90, and the
descriptor buffer read back as blank OAM entries (`00 F0 00 00`). The row is
`party_battle_status_flags` in both maps at `observed`; the per-bit icon labels remain
reported from Tiger's Nest page 28. The earlier direct write to `$7E:000C` was the
party-record copy and did not reach this one, so it was not a test of the HUD path.

Both maps now hold 117 RAM entries: JP 22 confirmed and EN 18 confirmed, with the same
three mapping-debt questions. The 5.23 block adds no debt beyond the Doradol page-table
question recorded there; the open work is the `+$15` role, a visible one-bit icon test, and
any consumer on the reorder or scenario paths.

### 5.20 The 62-slot party inventory and the corrected formation bytes

The party item inventory is the 62 two-byte slots at `$7E:101D-$7E:1098`: item id then
quantity, with `0xFF` as the empty marker. The slots are static. Consuming or selling an
item clears its slot without moving the rest; the next item fills the first empty slot. The
menu looks compacted only because the draw skips empty slots. The ids use the same 504-slot
name table as the weapon slots, and `$40` is Balm.

**Durability.** The final `MVN` in the save path at `$00:8654` copies `$7E:1000-$7E:11FB`
whole to slot+0x0800, so slot 1 lands at slot+0x081D. In `work/artifacts/rs1-en-saved-slot2-20261208.mss`
the live block read `40 03` at slot 1 and `FF` through slot 62; SRAM slots 0 and 1 both held
`40 03` at slot+0x081D, and slot 0 held `FF FF` at slot+0x0897 (slot 62). Read breakpoints on
`$7E:101D` and `$7E:101E` fired once when the item menu opened. The block is therefore
durable and read by the menu, which closes `item_slot_durability`.

**What `+$53` is.** The eight pairs at record `+$53..+$62` are weapon slots, not the item
inventory: the same state read `04 00` (Iron Sword) and `08 00` (Axe) there. They are a
fourth per-record save span: `+$53..+$62` packs to `slot+0x3A..0x49` and is restored on load.
The earlier debt treated `+$53` as the item block, which is why the inventory looked unsaved;
`weapon_slot_persistence` is now closed by the save/reload differential in 5.21.

**Formation bytes.** `$7E:1687-$7E:168C` are the six party members' pending 3x3 formation
cells: `0x50-0x58` (80-88 decimal) select cells 1-9. The range is 80-88, not 80-85, and the
byte holds the new placement rather than the current position. The EN save state read
`00 00 00 00 00 00` (no pending move); the user's differential tests produced the full
0x50-0x58 range. Both maps record the six bytes as `party_placement_member_1` through
`party_placement_member_6`.

### 5.21 Weapon-slot persistence and the global byte block

**Weapon slots.** The eight two-byte weapon slots at party-record `+$53..+$62` are saved in the
per-record save image at `slot+0x3A..0x49`. The test wrote `2A 09 2B 07` plus twelve `FF`
bytes into `$7E:0053..$7E:0062` in the EN Crystal City state (Albert/Diana/Soldiers), saved
to Save 2, and read the identical 16 bytes at `$70:0A3A..$70:0A49`. A power cycle and Load
restored `2A 09 2B 07 FF x12` at `$7E:0053`. The save path is `SaveSlot_Write` at `$00:8654`:
its 33-byte tail copy at `$86A5` starts at `+$44`, so the weapon block at `+$53..+$62` lands
at `slot+0x3A..0x49`. The load path is the checksum/validate routine at `$00:8797`, reached
through the `$8987` thunk. `$00:8804` is the `PLB` after the tail `MVN`, not a copy entry.
The packed record is `0x4C` bytes; record 1's name begins at `slot+0x0A4C` and its weapon
block at `slot+0x0A86` begins `04 02`, matching live `+$D3/+$D4`. This closes
`weapon_slot_persistence` and corrects 5.13's earlier 61-byte model.

**The packer's conditional bytes.** The 15-byte block at image `+0x1C` is five 3-byte columns,
not an even-offset transpose (5.13). That rule makes `+$31` and five of the ten spell masks
conditional. `+$31` is column 0's second secondary byte and is written to image `+0x21` only
when `+$26/+$30/+$3A` are all zero; the record-0 audit saved `54` in that branch and
dropped `39` when the triple was `2E/38/42`. The odd masks `+$3B/+$3D/+$3F/+$41/+$43` (Water, Wind, Dark,
Spirit, Mirage) are third-row secondary bytes and follow the same rule; the late-game pass
preserved `07/FF/0F` in empty columns and lost `43/45/47/49/4B` in active ones. The six
late-game records have no nonzero odd mask in an active column, so the observed party satisfies the
pairing invariant, but the packer does not enforce it. `+$08/+$09` are unsaved and reload as
zero; `+$1E..+$25` are unsaved and recomputed.

**Global block.** `$7E:1006-$7E:100D` read `C8 00 00 12 06 40 34 00` at Crystal City with
the menu open (gold 200, jewels 0). The maps record `$1006-$1007` as the existing little-endian
gold word, `$1008` as jewels, `$1009-$100A` as the 16-bit field-map word (low byte 0x12, high
byte 0x06; distinct from `$1681` = 0x0F), `$100B` as the left/right coordinate (0x40 here),
`$100C` as the up/down coordinate (0x34 here), and `$100D-$101C` as four stored vehicle
records (field-map word, X, Y). The coordinate
order is settled by a 2026-12-14 two-axis walk on the map-15 field: a rightward walk moved
`$100B` 0x40 -> 0x42 with `$100C` fixed at 0x24, and the following descent took `$100C`
0x24 -> 0x67 while `$100B` moved only 0x42 -> 0x40. The field-map word at `$1009/$100A` and
the unmodelled global bytes are audited in 5.26, which also records the 2026-12-26 live
read/write confirmation.

### 5.22 The `$7F` display-object pool and its spawn/free routines

A separate `$7F` structure is a tree of display objects, not a party structure. Its base pointer
is `$7F:8180`; in the JP battle state it held `$9E00`, so the live array occupied
`$7F:9E00-$7F:ADFF`. `$02:841E` loads that pointer into X and calls the generic slot
allocator `$02:C4C4` with `A = $4040`: the low byte is the `$40`-byte stride and the high byte
is the 64-slot count. The allocator walks the slots, returns the first with `+$00 = 0`, and
sets `+$00 = 1` on it. The adjacent `$7F` globals are the descriptor base at `$7F:8216`, the
descriptor free-list head at `$7F:821A` and a `$40`-byte scratch block at `$7F:821C` that
`$02:E895` clears. The handler table is not in `$7F`: `JSR (abs,X)` reads its pointer from
the program bank, so the 256-entry table is `$02:821E-$02:841D` in bank 2 ROM, and `$7F:821E` is four
bytes into the scratch.

Each node is `$40` bytes:

| Offset | Field |
| --- | --- |
| `+$00` | in-use flag, set by the allocator |
| `+$01` | flags; bit 3 keeps the node out of the live count |
| `+$02`/`+$03` | counters; `+$03 != 0` also keeps it out |
| `+$04`/`+$06` | screen X/Y |
| `+$08`/`+$09` | tile/attribute pair |
| `+$0A` | 16-bit data pointer |
| `+$0C` | id byte |
| `+$10` | auxiliary pointer tested by `$02:8698` |
| `+$12` | `$20`-byte draw descriptor |
| `+$14` | first child |
| `+$16` | parent when the node is the first child, otherwise the previous sibling |
| `+$18` | next sibling |

The create routine is `$02:8552`, reached through the wrapper at `$02:86DF`. The wrapper sets
`DBR = $7F`, takes the parent in X (0 for a top-level node), the data pointer in Y and the id
in A. `$02:8552` allocates a slot, stores the id at `+$0C`, the data pointer at `+$0A` and a
descriptor from `$02:E957` at `+$12`. With a parent it copies `$12` bytes from the parent
(`+$00..+$11`, so the position fields are inherited), zeroes `+$01..+$03`, then links the
node as the first child: `node+$18 = parent+$14`, old head `+$16 = node`, `node+$16 = parent`
and `parent+$14 = node`. A top-level node skips the copy and takes `$02:8650`, which writes
`+$10`. `$02:85E8` writes `+$04`/`+$06`/`+$08`/`+$09` from 8-pixel coordinates with centering;
`$02:8698` refreshes the descriptor and sets descriptor `+$01` bit 4 when its type byte is 4.

Per-frame work goes through `$02:8443`: it reads the first byte of `[node+$0A]`, doubles it
and executes `JSR ($821E,X)`. The handler's returned X is the next data pointer, which
`$02:8476` writes back to `+$0A`; a handler that returns 0 makes `$02:8443` free the node. Most
opcodes are two bytes, `$8B94` advances one byte and `$8BA9` two. The first 64 entries are named
in 5.22.1; the slot-script control entries are named in 5.22.2; the full upper-half opcode map
and bank-9 scroll/tile-row additions are in 5.22.4 and `data/references/rs1-bank02-display-object-opcodes.md`.

`$02:8492` counts live nodes by walking 0x40 slots and skipping `+$03 != 0` or `+$01` bit 3,
and the `$02:8840` caller polls that count. `$02:84E2` frees recursively: it takes children
from `+$14`, unlinks each node through `+$16`/`+$18` (next `+$16 = prev`; if `prev+$18 ==
node` then `prev+$18 = next`, otherwise `prev+$14 = next`), releases `+$12` through
`$02:E973` and clears the `$40` bytes with `$02:C789`. The insert is a first-child push, not
a clone of any party record.

The JP battle run read three nodes at `$7F:9E00`, `$9E40` and `$9E80`; all three had `+$00 =
01` and `+$0C = $1E`, nodes 0 and 1 read `+$04`/`+$06` `$00A0`/`$005C` and `$0078`/`$0040`,
`+$08` `$1810` and `$3030`, `+$0A` `$D3EE`, `$F7AE` and `$FE87`, and `+$12` `$BC00`, `$BC20`
and `$BC40`. A 526-frame breakpoint run saw 13 spawn calls, all with `DBR = $7F` and parent,
link and data pointers at or above `$0800`; no `$7E:00xx` pointer appeared. The insert's own
stores are `+$0A`/`+$0C`/`+$12` in the new node and the `+$14`/`+$16`/`+$18` links; the
`$12`-byte copy also reads only a `$7F` record, so the earlier "linked-record insert ...
structure not identified" note on `party_record0_state_gate` is resolved. The parents observed
are not all nodes: `$9E40` is a node, while `$7F:D3D5`, `$F7A3` and `$E246` are
non-node-aligned `$7F` records with a child-head word at `+$14`. A 2026-12-13 trace entered `$02:9AAD` (table entry `$0E`) with `X = $1C`, and the handler's
returned X was written back to `+$0A`, proving the dispatch is a bytecode loop. A forced spawn
with `A = $1E`, `Y = $F9DC` built node `$7F:9E00` with `+$0C = $1E`; the data block was all
zero, so that run took the empty-data path. The `$1E` id is the script display-object class,
not a per-object type. Both maps record the pointer as `display_object_array_ptr` and the pool
as `display_object_pool`, both at `observed`; the request array is `display_object_request_array`.

### 5.22.1 The `$02:821E` opcode table and the `$1E` object class

The dispatcher's table has 256 words, `$02:821E-$02:841D`. This section names the first 64,
`$00-$3F`; the upper-half entries are summarized in 5.22.4 and fully tabled in
`data/references/rs1-bank02-display-object-opcodes.md`. The
handler receives the node in the direct-page `$06` slot, the data pointer in `$08`, and the
node's `+$0A` data block; the aux record at `node+$10` carries the render class at `+$00`:
`2` is the sprite path, `4` the battle-actor path and `7` the direct-position path. The handler
returns the next data pointer in X. `$8B94` returns `+$0A + 1`, `$8BA9` returns `+$0A + 2`, and
a return of 0 frees the node.

| Op | Handler | Name | Effect |
| --- | --- | --- | --- |
| `$00` | `$9584` | Palette A | Class 2: `$C574` (`$09:E9BE`) with `aux+$12`; sets `+$02 = +$03 = 1`. Otherwise clears `+$02` and calls `$C54C` with `#$10`. |
| `$01` | `$9551` | Palette B | Class 2: `$C56F` (`$09:E976`) with `aux+$12`. |
| `$02` | `$95DB` | Animation tick | Class 2: `$C5BA` (`$09:ECD1`) with X = `aux+$12`, Y = `aux+$1A`, A = arg; calls `$8F01` when the returned frame is below the argument. |
| `$03` | `$961E` | Multiply counter | Class 2: writes arg to `$4202` and stores `$4216` low to `+$03`. |
| `$04` | `$97FE` | Move up | Class 2: `$C592` (`$09:EB41`); class 7: `$C3D5`. |
| `$05` | `$9842` | Move down | Class 2: `$C5A1` (`$09:EBBF`); class 7: `$C3E4`. |
| `$06` | `$9886` | Move right | Class 2: `$C597` (`$09:EB6B`); class 7: `$C3DA`. |
| `$07` | `$98CA` | Move left | Class 2: `$C59C` (`$09:EB95`); class 7: `$C3DF`. |
| `$08` | `$97CA` | Set frame | Class 2: `$C41B`, then `$C54C`. |
| `$09` | `$9961` | Wait | Class 2: `+$02 = arg * 2`; `$C51F` or `$C515` by bit 0; repeats until the counter reaches 0. |
| `$0A` | `$99BD` | Draw sprite | Class 2: `$C53D` (`$09:E373`) with `aux+$12` and arg. |
| `$0B` | `$99F1` | Queue animation | Class 2: `$C52E` (`$09:E01C`), `+$02 = arg * 2`, `$C524`/`$C515`, `$C4FC` at the end. |
| `$0C` | `$990E` | Blit sprite | Class 2: `$C41B` with `data[4]`, then `$F53F`; 5-byte opcode. |
| `$0D` | `$9A6E` | Detach children | Class 2: `$8A22`, `$8A3E`, `$C54C` with `#$0F`. |
| `$0E` | `$9AAD` | Link sprite | Class 2: first pass calls `$FFBB`, `$C53D`, `$B133`, `$85E8`, `$8A3E`, sets `+$02 = 1` and `$C57E`; later pass clears `+$02` and calls `$C583`. |
| `$0F` | `$8B94` | Nop 1 | `+$0A + 1`. |
| `$10` | `$A668` | Descriptor clear and load | `$F2E9`, then `$F1AE` from the data word; 3-byte opcode. |
| `$11` | `$A642` | Descriptor load A | `$F1AE` from the data word; 3-byte opcode. |
| `$12` | `$A61C` | Descriptor load B | `$F1E2` from the data word; 3-byte opcode. |
| `$13` | `$A691` | Descriptor copy | `$FD20` with `aux+$12`; 3-byte opcode. |
| `$14` | `$A708` | Blit A | `$C41B`, `$F53F`; 5-byte opcode; class 4 ORs `#$11` into the flags. |
| `$15` | `$A7DD` | Blit B | `$C41B`, `$F665`; 5-byte opcode. |
| `$16` | `$A74F` | Blit C | `$C41B`, `$F5A7`; 5-byte opcode. |
| `$17` | `$A796` | Blit D | `$C41B`, `$F60E`; 5-byte opcode. |
| `$18` | `$A824` | Blit A centered | Adds `+$09 / 2` to the first coordinate, then `$F53F`; 5-byte opcode. |
| `$19` | `$A873` | Blit B centered | Same centering, then `$F60E`; 5-byte opcode. |
| `$1A` | `$A8C2` | Blit A mirrored | Subtracts the centered coordinate, negates it, then `$F53F`; 5-byte opcode. |
| `$1B` | `$A914` | Blit B mirrored | Same mirroring, then `$F60E`; 5-byte opcode. |
| `$1C` | `$A5C9` | Descriptor hide | `$F48A` on `aux+$12`. |
| `$1D` | `$A5E9` | Descriptor release | `$89F6`, `$8A71`, `$F4AF` with `#$0E`. |
| `$1E` | `$A6BB` | Descriptor refresh | `$C41B` with arg, `$F4AF`. |
| `$1F` | `$A5A5` | VRAM tilemap upload | `$F24B`; chooses `$7F:825C` or `$7F:825E` when the value is 7. |
| `$20` | `$9E0F` | Actor palette A | Class 4: `$E5DB`, `$E271` with `#$10`, `$E28B`. |
| `$21` | `$8B94` | Nop 1 | `+$0A + 1`. |
| `$22` | `$9425` | Bank-4 command | Writes `$7F:1701/$1702/$1703`, sets `$1700 = 1`, calls `$9412`, which tails to `$04:8004`. |
| `$23` | `$9E50` | Actor palette clear | Class 4: `$E271` with `#$00`, `$E28B`. |
| `$24` | `$A2A6` | Actor anim A | `$AA81`/`$AA7C`/`$AA86`, timed by `+$02`. |
| `$25` | `$A2EB` | Actor anim B | `$AA90`/`$AA8B`/`$AA95`, timed by `+$02`. |
| `$26` | `$9E89` | Actor anim C | `$E67F`/`$E65C`/`$E69C`, timed by `+$02`. |
| `$27` | `$9ECE` | Actor palette loop | Class 4: six-step `$E5DB`/`$E271` loop with `$E622`/`$E63F`, then clears. |
| `$28` | `$8B94` | Nop 1 | `+$0A + 1`. |
| `$29` | `$8BA9` | Nop 2 | `+$0A + 2`. |
| `$2A` | `$9DA4` | Actor draw | Class 4: `$E7FA`, `$E28B`. |
| `$2B` | `$9DD6` | Actor hide | Class 4: `$E271` with `#$00`, `$E28B`. |
| `$2C` | `$8B94` | Nop 1 | `+$0A + 1`. |
| `$2D` | `$8BA9` | Nop 2 | `+$0A + 2`. |
| `$2E` | `$8B94` | Nop 1 | `+$0A + 1`. |
| `$2F` | `$8BA9` | Nop 2 | `+$0A + 2`. |
| `$30`-`$3A` | `$8B94` | Nop 1 | Eleven nop placeholders, each `+$0A + 1`. |
| `$3B` | `$91E1` | Spawn child | `$8552` with Y = the word at data+1 and A = the parent `+$0C` id; sets the child `+$1A`/`+$1B` from `data[3]`/`data[4]` and calls `$8698`; 5-byte opcode. |
| `$3C` | `$8F4A` | Show all nodes | Clears `+$01` bit 3 on all 64 slots. |
| `$3D` | `$8FD4` | Scroll compare | `$FD75`; calls `$8F01` when the result is below the argument. |
| `$3E` | `$8F84` | Hide unless sole node | Counts live nodes, then sets own `+$01` bit 3 unless the count is 1. |
| `$3F` | `$9219` | Flush spawn requests | Loops `$20` entries through `$FFB6`/`$FFC0`/`$FFB1`, spawns children with `$8552` and `$8698`. |

The `$1E` id is the script display-object class. The pointer table is also in bank `$1E`, so the
id may double as the table-bank selector; only `$1E` has been observed. `$02:8712` and
`$02:874A` set `A = $1E` and
call the create wrapper `$02:86DF`; the data pointer comes from the ROM word table at
`$1E:D0F8` (256 words, ids `$00-$FF`, `$02:874A`). `$02:8712` adds `$0100` to the id before
doubling; its only caller, `$02:BA42`, arrives with A = 0, so the read is the single word at
`$1E:D2F8` = `$FE90` (id `$100`). There is no second 256-word table: `$1E:D2FA` begins the
script pool (5.33). `$02:8776` reads the 32 request
bytes at `$7F:8000` and calls `$02:874A` for each nonzero byte with X = the array position 0-31.
The byte is not a flag: it travels to `$02:874A` in A and indexes the 256-word table
(`ASL A; TAX; LDA $1ED0F8,X`), so the byte selects the script. The position is pushed to `$01`
by `$02:874A` and never read (the only `$01` accesses in `$86DF-$87AD` are that push and its
pop). The array is a 32-entry request list whose entries name any of the 256 scripts, not a
bitmask and not a fixed position-to-script map. A zero byte means no request, so id `$00`
cannot be selected through this array at all.

The writer is the event interpreter, not the screen builder. The copy opcode `$00:DF02` stages
the destination in `$1649`/`$164B`, the length code in `$164C` and the source bytes at `$164E`;
the `$1F` sub-command then runs the copy handler `$00:E0BB`, which copies up to three bytes per
invocation through `STA [$69]` at `$00:E0E2`. A live JP write breakpoint on `$7F:8000-$7F:801F`
in `rs1-battle-live-20261208` caught that store with destination `$7F:8000`, staged source
`00 00 00` and the event pointer `$6F/$70/$71 = $1D:D2C6` (D = `$1200`); the next caught copy to
the same destination staged `12 00 00`. The state was saved after the initial fill, so the run
proves the producer path and a later byte-0 update, not the first fill. `$02:88C4` and
`$02:891B` only consume the array through `$02:8776`; neither writes it.

The screen setup is `$02:88C4` and `$02:891B`. `$02:88C4` sets `$7F:8020` bit 1 on entry and
clears it on exit; `$02:891B` leaves that bit alone. Both call `$02:E895`, which allocates the
`$7F:8216` 0x800-byte descriptor base, the `$7F:8218` 0x280-byte list and the `$7F:8260`
0x100-byte buffer; it builds a 0x4F-entry free list at `$7F:821A` whose nodes are 8 bytes
apart, clears `$7F:821C-$825B`, and resolves two VRAM bases into `$7F:825C` and `$7F:825E`.
Both then call `$02:8776` and the rest of the screen builder. `$02:88C4` writes `$7F:16CD` 0
then 1; `$02:891B` writes it 2 during setup then 1 at the end.

The handler bodies gate on the aux record at `node+$10`: `aux+$00 = 2` is the sprite path,
`4` the battle-actor path and `7` the position-only path. `aux+$12` is the sprite/tile record,
`aux+$14` the second record used by the type-4 handlers, `aux+$18` a byte cleared by `$0E`,
and `aux+$1A` a word passed to the animation tick. The opcode names come from the static
disassembly; the dispatch and the `$1E` spawn are live-confirmed.

### 5.22.2 The first 32 `$1E:D0F8` scripts (ids `$00-$1F`)

`$02:8776` walks request positions 0-31, and `$02:874A` indexes the word table at `$1E:D0F8`
with X = 2*byte. The byte is therefore a script id `$00-$FF`, not a slot. The 32 scripts below
are the first 32 words of a 256-word table that runs `$1E:D0F8-$1E:D2F7` (ids `$00-$FF`).
The word at `$1E:D2F8` is a single extra pointer (`$FE90`, id `$100`) read by `$02:8712`; it
is not a second 256-word table (5.22.1, 5.33). The table is in ROM, not work RAM, but each word
is the data pointer that a request byte turns into a node.

The pointers and the first five bytes of each stream are (row labels are decimal 0-31; the ids
elsewhere are hex, so decimal 24 is `$18`):

```text
00 FB9A  3E F0 27 D4 F4     08 D322  F0 A1 EA 3C FF     16 D373  F0 2B E7 1F 07     24 D3D5  F0 ED D3 40 D1
01 D2FF  F0 5D E9 3C FF     09 D327  F0 CF EA 3C FF     17 D395  F0 BA E7 F0 36     25 D3E4  F0 ED D3 40 53
02 D304  F0 8B E9 3C FF     0A D32C  F0 2B E7 F0 36     18 D39F  22 89 7E 08 73     26 D486  F0 2F E9 F0 40
03 D309  F0 BC E9 3C FF     0B D33C  F0 3E E7 F0 36     19 D3A8  F0 ED D3 40 5F     27 D492  F0 5D E9 F0 40
04 D30E  F0 E1 E9 3C FF     0C D346  F0 5E E7 F0 36     20 D3B1  F0 ED D3 40 85     28 D49E  F0 8B E9 F0 40
05 D313  F0 0F EA 3C FF     0D D350  F0 71 E7 F0 36     21 D3BA  F0 ED D3 40 98     29 D4AA  F0 BC E9 F0 40
06 D318  F0 3C EA 3C FF     0E D35A  F0 81 E7 F0 36     22 D3C3  F0 ED D3 40 AB     30 D4B6  F0 A8 F3 F0 19
07 D31D  F0 6D EA 3C FF     0F D364  F0 A1 E7 F0 F6     23 D3CC  F0 ED D3 40 BE     31 FD87  F0 5E E7 40 87
```

Id `$00` starts with `$3E` (hide unless sole node) and id `$18` with `$22` (bank-4 command);
every other id starts with `$F0`. `$F0` is the call opcode: its handler `$8C07` adds 3 to the data
pointer, pushes that address on the node's `+$1C` stack (the byte offset is at `+$1D`) and
returns the 16-bit word at data+1 as X. `$02:8476` writes X back to `+$0A`, so the word is the
selector and the next data pointer; the return address is data+3, which makes `$F0` plus its
two-byte selector a three-byte call. The selectors are `$E95D`, `$E98B`, `$E9BC`, `$E9E1`,
`$EA0F`, `$EA3C`, `$EA6D`, `$EAA1`, `$EACF` for ids `$01-$09`, `$E72B`, `$E73E`, `$E75E`, `$E771`,
`$E781`, `$E7A1`, `$E7BA` for ids `$0A-$0F` and `$11` (id `$10` reuses `$E72B`), `$D3ED` for ids
`$13-$19`, `$E92F` for id `$1A`, `$E95D`, `$E98B`, `$E9BC` for ids `$1B-$1D`, `$F3A8` for id `$1E`,
`$E75E` for id `$1F` and `$D427` for id `$00`.

`$F1` (`$8C39`) is the matching return: it pops the saved address and returns it. The selector
scripts end in `$F1` where checked (`$D3ED`, `$D427` and `$F3A8` all contain it), which proves
the call/return pair. `$FF` (`$8E40`) returns 0, so `$02:8443` frees the node. `$40` (`$8E15`)
is a child spawn: it calls `$8552` with Y = data+1 and A = the parent's `+$0C` id, refreshes the
descriptor and returns data+3.

Ids `$01-$09` put `$3C` (show all nodes) and `$FF` (end) at the return address, so each
finishes with a free once its selector returns. Ids `$0A-$11` and `$1F` continue past the first
call: the word at data+3 is a second `$F0` selector, and ids `$0A-$0E` and `$10-$11` make a
third call. The five-byte heads above stop before that selector, which is why the first pass
missed it. A `$F0` is always three bytes, so `F0 2B E7 F0 36 D3` is two calls, not a
descriptor operand; the same holds for `$11 A8 F0` only where a descriptor really is being
loaded. Id `$10` runs `$1F 07 00` (a three-byte VRAM upload) before its second and third calls.

Widths checked against real `$1E` selector streams (256 `$1E:D0F8` roots plus 20 selector
bodies and followed spawn/`$F0`/`$F9`/`$44` targets, 471 roots): `$02` has zero occurrences, so
its static width 2 is retained; `$78` is 1 byte across 18 real occurrences; `$83` is 1 byte and
`$84-$86` are Nop 1 aliases, all width 1, because the bytes `74 07 83|84|85|86 08 04 FF` are
`$74`'s second operand followed by `$08 04` and `$FF`, not four 3-byte opcodes. `$1C`
(descriptor hide) is 1 byte, `$1F` (VRAM upload) 3 bytes, `$7D` (busy 1) 1 byte, and `$7E`
(busy arg) is 2 bytes. The `$F7` behavior is corrected in 5.22.3. A full walk of all 257 roots
and every discovered call, gate, spawn and jump target is in 5.33 (544 streams).

The 32 words and the five-byte heads are byte-identical between the JP and EN images (checked
2026-12-13); no EN request array or node has been read live.

### 5.22.3 The `$F0` selector bodies

The selector bodies are ordinary object streams in bank `$1E`, entered by `$F0` and left by
`$F1`. A small set of handlers carries the control inside them; the rest are the graphics
opcodes named in 5.22.1. Widths here come from each handler's returned X, not from fitting the
stream, and all twenty unique selectors decode to `$F1` or to a `$F9` jump that ends on one.

| Op | Handler | Meaning |
| --- | --- | --- |
| `$F4` | `$8C95` | Push a repeat frame. Count is the word at data+1, body is data+3, width 3. The frame is stored in the node at `+$1A` (body) and `+$1C` (count). |
| `$F5` | `$8CCA` | Repeat. Decrements the frame count; while nonzero it jumps to the saved body, otherwise it returns data+1. |
| `$F7` | `$8D2F` | Loop to frame `+$1C`. Returns the word at frame `+$1C` without popping; pairs with `$F6` and acts as a loop tail. One real occurrence at `$FEDE`; not a repeat-count read between `$F4` and `$F5`. |
| `$F8` | `$8D4C` | Wait for children. While `node+$14` (first child) is nonzero it returns the same pointer, so the opcode repeats; once the child list is empty it returns data+1. |
| `$F9` | `$8D9D` | Tail jump. Returns the word at data+1 without pushing a return address; used for the shared continuations `$EB17` and `$EB1F`. |
| `$40` / `$FE` | `$8E15` | Spawn one child at the word at data+1; width 3. `$FE` is an alias. |
| `$44` | `$8DB0` | Class gate. Aux class 2 skips the word and advances 3 bytes; every other class jumps to the word. |
| `$3E` | `$8F84` | Hide this node unless it is the only live node. Width 1. |
| `$7D` / `$7E` / `$7F` | `$8EC3` / `$8E8C` / `$8EE2` | Set the node busy counter (`+$03`) to 1, to the argument byte, or to 2. |
| `$D0` / `$D2` | `$9008` / `$906F` | Spawn six children carrying the pointer word at data+1, each with its own offset. |
| `$D3` / `$D1` | `$9173` / `$9110` | Spawn sixteen (`$D3`) or thirty-two (`$D1`) children the same way. |

The table gives each of the first 32 scripts (ids `$00-$1F`) a named behaviour; the first
column is the id in decimal, which is the value a request byte carries. Any of the 32 request
positions may name any id, so this is a catalogue of the low ids, not a position map. The names
describe what the stream draws: a burst of small sprites, a single icon plate, a two-tile row
sprite, a trigger or the backdrop root. They are not game labels. The only captured screen that
exercised one of these ids is the battle setup, whose request byte 0 held `$18` (id `$D3D5`,
row sprite 6). The field menu and the idle battle both read `$7F:8000` as zero and an empty
pool, and opening the battle command menu put `$CC` in request byte 0, which selects id `$CC`
(`$E246`) through `$02:874A`. The descriptor records loaded by the icon plates are not decoded
artwork, so the plate letters are address labels, not spell or item names.

| ID | Start | Chain | Named on-screen behaviour |
| --- | --- | --- | --- |
| 0 | `$FB9A` | `$3E`; call `$D427`; repeat 8 of `$43` (operand `95 F0 10 20 70 C0 7E`), anim tick; jump `$D44A` | Backdrop root. Class 2: 6 palette-link children (`$D433`), busy 4, then 6 drifters (`$D43D`: down 2, left 2, eight times). Other classes: 32 palette actors (`$ED31`) plus `$ED36`. Tail `$D44A`: 6+6 palette flashes (class 2) or wait for children, op `$78`, busy 1. |
| 1 | `$D2FF` | `$E95D`; `$3C`; `$FF` | Lower spark burst. Class 2: 4 x `$ED5A` (tile `$4F` at X -4, Y 8, 2-step), busy 4, frame 2. Other classes: 8 x `$ED6A` (tile `$4F` at -8, 0). Tail `$EB1F` (palette `$66`). |
| 2 | `$D304` | `$E98B`; `$3C`; `$FF` | Diagonal spark burst. Class 2: 4 x (`$ED76` + `$ED8B`; tile `$4D` at +13,+8 and +13,-8), busy 2, frame 2. Other classes: 8 x `$ED7F` (tile `$4D` at -8, 0). Tail `$EB17` (palette `$33`). |
| 3 | `$D309` | `$E9BC`; `$3C`; `$FF` | Same diagonal burst as id `$02`, different upload pages; tail `$EB1F`. |
| 4 | `$D30E` | `$E9E1`; `$3C`; `$FF` | Right-side spark burst. Class 2: 8 x `$ED94` (tile `$50` at 0,+12, 2-step, busy 2). Other classes: 8 x `$EDA5` (tile `$50` at -8, 0). Tail `$EB1F`. |
| 5 | `$D313` | `$EA0F`; `$3C`; `$FF` | Seven lower sparks. Class 2: 7 x `$EDB1` (tile `$50` at 0,+13), busy 1, frame 2. Other classes: 8 x `$EDA5`. Tail `$EB17`. |
| 6 | `$D318` | `$EA3C`; `$3C`; `$FF` | Paired lower sparks. Class 2: 6 x (2 x `$EDC1`; tile `$50` at -1,+10), busy 4, frame 2. Other classes: 8 x `$EDA5`. Tail `$EB17`. |
| 7 | `$D31D` | `$EA6D`; `$3C`; `$FF` | Descriptor-copy sparks. Class 2: 8 x (desc copy `$28,$02` twice, spawn `$EDD1` = tile `$5A` at 0,-8, busy 1, release 8). Other classes: 8 x `$EDDD`. Tail `$EB1F`. |
| 8 | `$D322` | `$EAA1`; `$3C`; `$FF` | Centered sparks. Class 2: 8 x `$41 $EDE9` (centered tile `$4F`, 4 x refresh `$40`/`$80`, busy 1). Other classes: 8 x `$ED6A`. Tail `$EB1F`. |
| 9 | `$D327` | `$EACF`; `$3C`; `$FF` | Teardown sparks. Class 2: 8 x (desc copy `$28,$02` twice, spawn `$EDF9` = tile `$52` at 0,-8, busy 2, release 8). Other classes: 8 x `$EE05`. Tail `$EB17`. |
| 10 | `$D32C` | `$E72B`; `$D336`; `$E64E`; `$FF` | Icon plate A. Record `$CCC0` + scripts `$F420`, `$EF88`, `$F0A8`; upload 6->2, 7->1. `$D336` spawns `$FE87` (actor palette loop, op `$73 $FF`); `$E64E` runs two 3-blit palette fades. |
| 11 | `$D33C` | `$E73E`; `$D336`; `$E64E`; `$FF` | Icon plate B. Record `$C540` + `$CCC0`, `$FAB0`; upload 6->2, 7->0; same `$FE87` + fade tail. |
| 12 | `$D346` | `$E75E`; `$D336`; `$E64E`; `$FF` | Icon plate C. Record `$C6C0` + `$CCC0`, `$E580`, `$F498`; upload 6->2, 7->6; same `$FE87` + fade tail. |
| 13 | `$D350` | `$E771`; `$D336`; `$E68A`; `$FF` | Icon plate D. Record `$C840` + `$E178`, `$EF88`; upload 6->2, 7->1; `$FE87` + `$E68A` (7-step descriptor-copy fade). |
| 14 | `$D35A` | `$E781`; `$D336`; `$E68A`; `$FF` | Icon plate E. Record `$C9C0` + `$F420`, `$FAB0`; upload 6->2, 7->1; `$FE87` + `$E68A`. |
| 15 | `$D364` | `$E7A1`; `$E6F6`; `$22 $E3`; `$3F $F45A`; `$F8`; `$3C`; `$7D`; `$FF` | Icon plate F. Record `$CB40` + `$EF58`, `$FAB0`; upload 6->2, 7->0. Then a 6-blit palette flash (`$E6F6`), bank-4 `$E3`, flush `$F45A`, wait for children, show all, busy 1. |
| 16 | `$D373` | `$E72B`; `$1F 07 00`; `$D336`; `$E6B7`; `$FF` | Icon plate A with VRAM page 7. Same record/scripts as id `$0A`, then `$1F 07 00`, `$FE87` and `$E6B7` (two-branch blit/fade). |
| 17 | `$D395` | `$E7BA`; `$D336`; `$E64E`; `$FF` | Icon plate G. Record `$CE40` + `$F138`, `$E580`, `$F498`; upload 6->2, 7->6; `$FE87` + `$E64E`. |
| 18 | `$D39F` | `$22 $89`; `$7E 08`; `$73 $7D`; `$0E $3C`; `$FF` | Command trigger, no graphic of its own: bank-4 command `$89`, busy 8, op `$73 $7D`, link `$3C`, free. |
| 19 | `$D3A8` | `$D3ED`; spawn `$EB5F`; `$F8`; `$7D`; `$FF` | Row sprite 1. `$D3ED` class 2 spawns the mover `$D3F5`, then `$EB5F` draws tile `$57` at 0,0 attr 40 and tile `$42`. |
| 20 | `$D3B1` | `$D3ED`; spawn `$EB85`; `$F8`; `$7D`; `$FF` | Row sprite 2. `$EB85`: tile `$57` attr D0 then `$42`. |
| 21 | `$D3BA` | `$D3ED`; spawn `$EB98`; `$F8`; `$7D`; `$FF` | Row sprite 3. `$EB98`: tile `$58` attr 40 then `$43` attr 40. |
| 22 | `$D3C3` | `$D3ED`; spawn `$EBAB`; `$F8`; `$7D`; `$FF` | Row sprite 4. `$EBAB`: tile `$59` then `$44`. |
| 23 | `$D3CC` | `$D3ED`; spawn `$EBBE`; `$F8`; `$7D`; `$FF` | Row sprite 5. `$EBBE`: tile `$56` then `$55`. |
| 24 | `$D3D5` | `$D3ED`; spawn `$EBD1`; `$F8`; `$7D`; `$FF` | Row sprite 6. `$EBD1`: tile `$54` attr 40 then `$53`. |
| 25 | `$D3E4` | `$D3ED`; spawn `$EB53`; `$F8`; `$7D`; `$FF` | Row sprite 7. `$EB53`: single tile `$41` attr 40. |
| 26 | `$D486` | `$E92F`; `$EB40`; `$74 07`; `$83 08 04`; `$FF` | Spark burst + strip. 8 x tile `$4E` at 0,+10, then `$EB40` (4 x tile `$0E`), op `$74 $07`, op `$83 $08 $04`. |
| 27 | `$D492` | `$E95D`; `$EB40`; `$74 07`; `$84 08 04`; `$FF` | Slot-1 burst + the same strip; op `$84`. |
| 28 | `$D49E` | `$E98B`; `$EB40`; `$74 07`; `$86 08 04`; `$FF` | Slot-2 burst + the same strip; op `$86`. |
| 29 | `$D4AA` | `$E9BC`; `$EB40`; `$74 07`; `$85 08 04`; `$FF` | Slot-3 burst + the same strip; op `$85`. |
| 30 | `$D4B6` | `$F3A8`; `$D419`; `$13 0C 0C`; `$22 $CD`; 3 x (`$40 $EE29`, `$7E 03`, `$13 04 0C`); `$7E 08`; jump `$D45A` | Icon plate H + icon rows. `$F3A8` hides unless sole, uploads 6/0 and 7/0, loads `$CFC0`. `$D419` forks: class 2 spawns `$D43D` drifters, other classes jump `$D420` (33 children). Then 3 x `$EE29` (14-blit bouncing icon) and the 6+6 palette-flash tail. |
| 31 | `$FD87` | `$E75E`; spawn `$FE87`; `$F8`; `$ECB6`; `$E68A`; `$3C`; `$FF` | Icon plate C + spin. Same record/scripts as id `$0C`; spawns `$FE87`, waits, then `$ECB6` (three-branch blit/palette spin with 12 x `$F3D1` children) and `$E68A`. |

The class-2 prelude `$EB0A` is `palette $44`, `palette $55`, then six frames of `frame 2` + `mul 1`.
The two shared tails are `$EB17` (`palette $33`, `mul 8`, `waitKids`, `$73 $0E`, return) and
`$EB1F` (`palette $66`, `mul 8`, `waitKids`, `$73 $0E`, return). Every burst selector's class-2
and other-class paths converge on one of them, so the burst always ends by waiting for its
children.

The burst children are the visible graphic. `$ED5A`, for example, is `$14 $4F $FC $08 $00`
(blit tile `$4F` at X=-4, Y=8), a descriptor copy and a two-step animation; `$ED3E` blits tile
`$4E` at (0,10). The particle scripts use tiles `$4D-$5A`, so rather than a window or a text box,
ids `$01-$09` and `$1A-$1D` build small-sprite effects. The icon selectors load a graphics
record (`$12`, B) plus one to three descriptor scripts (`$11`, A) and return without spawning;
the id continuation then spawns `$FE87` and runs the fade (`$E64E`, `$E68A`, `$E6B7` or `$E6F6`).

A forcing test on 2026-12-13 failed for a useful reason: writing `$7F:8000` and pressing Start
does not run `$02:8776` (count breakpoint 0 over 128 frames). The array is only consumed inside
a real `$02:88C4` or `$02:891B` screen setup, so a request can be forced only across a screen
transition. Transient battle effects seen during that test were the game's own and are not
id evidence. The one captured setup is the battle screen, where request byte 0 held `$18` on
entry to `$02:88C4`. Id `$18` is `$D3D5`, whose chain calls the shared row selector `$D3ED`;
live node 0's data pointer is `$D3EE`, that selector after its `$3E`, so the byte and the node
agree.

### 5.22.4 Upper-half opcodes and the bank-9 scroll/tile-row API

The display-object handler library in the gap `$02:895C-$02:AA30` (8,405 bytes) is tiled by
`data/references/rs1-bank02-display-object-opcodes.md`: 148 routines plus two embedded bytecode
islands, and all 256 words of `$02:821E-$02:841D` dispatch to 128 distinct targets inside the
gap. The upper-half table covers the `$C4-$C7`, `$D4-$D7`, `$DB`, `$DC`, `$D8`, `$24`, `$25`,
`$DE` and `$DF` wrappers that call bank 9, plus the remaining `$40-$FF` handlers and the
`$E2-$EB` tilemap-buffer wrappers. Those upper-half names are static behavioral labels, not
game names; the first 64 entries and the `$F0` selector bodies retain the live-confirmed
evidence in 5.22.1-5.22.3.

The 18 hidden far-call stubs at `$02:AA4A-$02:AA9F` are declared as `Bank02_FarCall_<target>`
entries (`mf=0`, `xf=0`, 5 bytes each) and tile contiguously through `$02:AAA3`, before the
existing `$02:AAA4` stub. Sixteen have wrapper call sites among the 14 `Bank02_DisplayObject_*`
handlers now declared at `$02:A2A6-$02:A589` (`$C4-$C7`, `$D4-$D7`, `$DB`, `$DC`, `$24`, `$25`,
`$DE`, `$DF`); `$AA4A` and `$AA77` have no in-gap wrapper caller. Every stub is
`22 lo hi 09 60` (`JSL $09:xxxx; RTS`) and lands on a declared bank-9 thunk.

The bank-9 gap `$09:C7E2-$09:CB13` (818 bytes) is indexed as 37 entries: 18 thunks, 18 endpoint
bodies, shared staging helper `$C846`, and two zero padding bytes at `$CB12-$CB13`. Three
call-discovered helpers are declared as well: `$DFB9` `Bank09_TileRowShiftBuffer` (57 bytes,
36 instructions, ends `$DFF1`), `$E020` `Bank09_TileRowSaveBackup` (38 bytes, 27 instructions,
ends `$E045`), and `$E04A` `Bank09_TileRowRestoreBackup` (39 bytes, 28 instructions, ends
`$E070`), all `mf=0`, `xf=0`, ending `RTS`, and calling `$02:C7E8`. The scroll wrappers update
the BG1 shadows at `$7F:818C/$818E`, stage through `$C846` into `$7F:819E/$81A0` behind gate
`$7F:81A2`, and flush through PPU `$210D/$210E`; the tile-row wrappers use handles
`$7F:819A/$819C`, backup at handle+`$200`, and upload targets `$C086`/`$C037`. The full range
map and opcode caller table are in `data/references/rs1-bank09-scroll-tilemap-api.md`.

The current JP index is 1,617 routines (1,502 confirmed, 115 observed), 3,003 call sites, 289
cross-bank edges and 0 unresolved; bank 2 is 490 routines (386 confirmed declared entries,
including all 148 gap handlers, plus 104 observed call targets outside the gap) and bank 9 is
291, all confirmed. The Phase 3A bank-9 gap pass added 41 entries (250 -> 291) and closed every
remaining callable gap; bank 2 also gained the IRQ wrapper pair `$02:800C`/`$02:BCC0` (488 ->
490), and bank 4 gained two boot-transfer entries (4 -> 6). All call sites now resolve. The 88
remaining positional bank-9 routines outside the far-call path are now named (table below); no
`Bank09_Routine_*` names remain in the JP index. All
148 routines in the `$02:895C-$AA30` gap are indexed as `Bank02_DisplayObject_*` entries (134
added on 2026-12-18; the two bytecode islands remain data). The 18 new bank-2 stubs resolve
their `JSL` to the matching bank-9 thunks, so each of the new target thunks lists its bank-2 stub
in `callers`; the 14 wrapper handlers resolve `JSR` edges into those stubs. The 32 bank-2 to
bank-9 calls that were unresolved after the handler pass now resolve to 32 declared bank-9 thunks
and 32 endpoint bodies (25 newly declared, 7 already indexed); 9 call-discovered nested helpers
were declared as well. All 32 endpoint bodies and all 9 nested helpers carry behavioral names in
the reference; the 3 pre-existing tile-row helpers retain their earlier names and the other 4
pre-existing bodies are named in this pass (`$DB30` `Bank09_AllocSpriteRecord`, `$DBD3`
`Bank09_CommitSpriteRecord`, `$DBF1` `Bank09_SetSpriteAttr`, `$E377`
`Bank09_UploadDescriptorToVram`). The 9 nested helpers are `$D495` `Bank09_AllocSpriteWindowRecord`,
`$D4B5` `Bank09_AllocNodeChain`, `$D510` `Bank09_FreeNodeChain`, `$D542`
`Bank09_ComputeTilemapOffset`, `$D57F` `Bank09_ComputeRowFactor`, `$D5B0`
`Bank09_EmitTileRecordRect`, `$D733` `Bank09_RefreshChildPositions`, `$D7EC`
`Bank09_CommitChildChain`, and `$D810` `Bank09_SignExtend8To16`. The final 7
bank-9 to bank-2 calls resolve to declared 4-byte bank-2 thunks (`$02:C4C0`, `$02:DD07`, `$02:E24E`, `$02:E2CA`, `$02:DD82`, `$02:C6C3`, `$02:C63B`),
five over already-indexed bodies and two over newly declared target bodies `$02:C63F`
`Bank02_IntegerSqrt16` (98 bytes) and `$02:C6C7` `Bank02_HighBitIndex16` (30 bytes); bank 2 has
0 unresolved call sites and the JP index has 0 unresolved calls. These targets are listed under
Reverse bank-2 targets in `data/references/rs1-bank09-display-object-farcalls.md`. A 2026-12-18
Mesen2 smoke test called `$09:C85F` with A=5 (Y shadow `$7F:818E` `$1234` -> `$1239`, staging
`$7F:819E=$ABCD`/`$7F:81A0=$1239`) and `$09:CA1F` with `$7F:819A=$D000` (copied 32 bytes
`$7F:D000` -> `$7F:D200`), confirming the scroll-add and tile-row save paths. The pre-test
snapshot is `work/artifacts/ghidra/bank9-smoke-before.mss`; the emulator was restored from it
afterwards.

**Six still-unhit bank-9 routines (Phase 3B, 2026-12-20).** Natural-scene probes left all six
routines below at zero hits (the 120-frame census from frame 26807 counted NMI 119 times; the
prior-session field-to-battle walk, name-verify baseline and dialogue/battle states were also
zero), and static checks explain why: `$09:C781` has no real caller (`$1D:80D8` is a misaligned
store, not `CALL $02:8050`), `$09:E81C`/`$09:E842` sit behind unreferenced bank-2 stubs
`$02:C551`/`$02:C556`, `$09:E867`/`$09:E8C8` need class-2 opcodes `$81`/`$82` (zero tokens in
the 544-stream display-object corpus), and `$09:D152` needs `$7E:1980 != 8` at `$09:D211`
entry. Controlled one-shot probes from a restored WRAM stub executed each indexed body to its
final `RTS`; the results are in `work/artifacts/ghidra/bank9-six-routine-evidence-20261220.json`
(JP ROM SHA-1 `6ab826e716869d4065307186a09925dde7cd488d`), and the snapshot
`work/artifacts/ghidra/bank9-controlled-before-20261220.mss` (frame 26807) was restored with
breakpoints cleared afterwards:

| Routine | Entry / thunk | Stop | Key observed delta |
| --- | --- | --- | --- |
| `Bank09_QueueVramUpload_4400` | `$09:C781` / `$09:C77D` | `$09:C7C3` | `$7F:81CC` 0->1; release `$7F:8024` 1->0; `$7F:8300` queue fields updated. |
| `Bank09_FlushTransferQueue` | `$09:D152` via `$09:D211` | `$09:D1D4` | Gate `$7E:1980` forced 8->7 with `$7F:81CC=1`; `$7E:1960` and `$7F:8300` queue fields updated; no VRAM write during the stopped single-step probe. |
| `Bank09_RenderDisplayObject` | `$09:E81C` / `$09:E818` | `$09:E83D` | Idempotent re-render of active record `$7F:AF80`: no net WRAM change beyond the stack. |
| `Bank09_SetDisplayObjectAttr` | `$09:E842` / `$09:E83E` | `$09:E862` | `$7F:AF96` 3->1; eight child records `$7F:9309+n*$10` (`+$09`) 3->1; OAM shadow `$7F:9563+n*4` `$30`->`$10`; dirty `$7F:81F2` 0->1. |
| `Bank09_FreeDisplayObject` | `$09:E867` / `$09:E863` | `$09:E8C3` | Record `$7F:AF80-$7F:AFCF` zeroed; slot `$7F:8501` 0->`$80`; tilemap/sprite records and OAM shadow cleared. |
| `Bank09_DestroyDisplayObject` | `$09:E8C8` / `$09:E8C4` | `$09:E938` | `$7F:AF81` `$10`->`$18` (OR `#$08`); pointer and child-pointer fields zeroed; sprite/tilemap slots and OAM shadow cleared. |

These probes confirm execution and behavior under forced entry; they are separate from natural
coverage, which remains zero for the six routines.

**Remaining bank-9 behavioral names (2026-12-18).** The 88 positional `Bank09_Routine_*`
entries outside the far-call path now carry behavioral names. Ranges are the measured
extents in the rebuilt JP code index; all 88 are confirmed entries. The names describe the
observed data flow, not game names.

**`$09:C004-$09:C7C8`**

| Address | Range | Name |
|---|---|---|
| `$09:C004` | `$09:C004-$09:C036` | `Bank09_InitTileRowBuffer` |
| `$09:C115` | `$09:C115-$09:C154` | `Bank09_QueueTileGraphicsUpload` |
| `$09:C5AF` | `$09:C5AF-$09:C5F6` | `Bank09_ExpandTileBlock` |
| `$09:C5F7` | `$09:C5F7-$09:C698` | `Bank09_DrawTileBlock` |
| `$09:C699` | `$09:C699-$09:C6BD` | `Bank09_SetTileRowFlag` |
| `$09:C6CA` | `$09:C6CA-$09:C735` | `Bank09_RecordDispatch` |
| `$09:C73A` | `$09:C73A-$09:C77C` | `Bank09_QueueVramUpload_4000` |
| `$09:C781` | `$09:C781-$09:C7C3` | `Bank09_QueueVramUpload_4400` |
| `$09:C7C8` | `$09:C7C8-$09:C7E1` | `Bank09_GetTileRowFlag` |

**`$09:CB18-$09:D355`**

| Address | Range | Name |
|---|---|---|
| `$09:CB18` | `$09:CB18-$09:CB4D` | `Bank09_InitTilemapBuffer` |
| `$09:CB70` | `$09:CB70-$09:CBAA` | `Bank09_AllocTileSlot` |
| `$09:CBAB` | `$09:CBAB-$09:CBE0` | `Bank09_FreeTileSlot` |
| `$09:CD05` | `$09:CD05-$09:CD9D` | `Bank09_AllocTilemapBlock` |
| `$09:CDA2` | `$09:CDA2-$09:CE23` | `Bank09_ResolveTilemapAddress` |
| `$09:CE24` | `$09:CE24-$09:CE8D` | `Bank09_ComputeTilemapPointer` |
| `$09:CE92` | `$09:CE92-$09:CEC0` | `Bank09_FreeTilemapBlock` |
| `$09:CEC5` | `$09:CEC5-$09:CFC0` | `Bank09_UpdateTilemapRegion` |
| `$09:CFC5` | `$09:CFC5-$09:CFE6` | `Bank09_TileIndexToOffset` |
| `$09:CFEB` | `$09:CFEB-$09:D02C` | `Bank09_InitTransferQueue` |
| `$09:D05A` | `$09:D05A-$09:D099` | `Bank09_AllocTransferEntry` |
| `$09:D0BC` | `$09:D0BC-$09:D151` | `Bank09_CommitTransferEntry` |
| `$09:D152` | `$09:D152-$09:D1D4` | `Bank09_FlushTransferQueue` |
| `$09:D1D9` | `$09:D1D9-$09:D210` | `Bank09_ProcessTransferQueue` |
| `$09:D211` | `$09:D211-$09:D2D1` | `Bank09_FlushTransferQueueA` |
| `$09:D2D2` | `$09:D2D2-$09:D350` | `Bank09_FlushTransferQueueB` |
| `$09:D355` | `$09:D355-$09:D3E4` | `Bank09_ReleaseTransferEntries` |

**`$09:D40E-$09:E93D`**

| Address | Range | Name |
|---|---|---|
| `$09:D40E` | `$09:D40E-$09:D46B` | `Bank09_InitSpriteWindowPool` |
| `$09:D962` | `$09:D962-$09:D9D3` | `Bank09_InitSpritePool` |
| `$09:D9FD` | `$09:D9FD-$09:DAC5` | `Bank09_UpdateOamShadow` |
| `$09:DAC6` | `$09:DAC6-$09:DB2B` | `Bank09_FindFreeSpriteRecord` |
| `$09:DB58` | `$09:DB58-$09:DB8F` | `Bank09_ResetSpriteRecord` |
| `$09:DB94` | `$09:DB94-$09:DBCE` | `Bank09_FreeSpriteRecord` |
| `$09:DC19` | `$09:DC19-$09:DC70` | `Bank09_UploadOamShadow` |
| `$09:DC75` | `$09:DC75-$09:DCDE` | `Bank09_RefreshAllSpriteRecords` |
| `$09:DCF2` | `$09:DCF2-$09:DDA0` | `Bank09_RebuildOamShadow` |
| `$09:DDA5` | `$09:DDA5-$09:DDE6` | `Bank09_InitSpriteOrderTable` |
| `$09:DE0D` | `$09:DE0D-$09:DE87` | `Bank09_AllocDisplaySlot` |
| `$09:DE8C` | `$09:DE8C-$09:DEAA` | `Bank09_MarkSlotUsed` |
| `$09:DEAF` | `$09:DEAF-$09:DEFF` | `Bank09_QueueSlotUpload` |
| `$09:DF04` | `$09:DF04-$09:DF42` | `Bank09_QueueFixedUpload` |
| `$09:DFF6` | `$09:DFF6-$09:E01B` | `Bank09_ComputeSlotIndex` |
| `$09:E075` | `$09:E075-$09:E0A1` | `Bank09_InitDisplayObjectPool` |
| `$09:E0C4` | `$09:E0C4-$09:E127` | `Bank09_AllocDisplayObject` |
| `$09:E128` | `$09:E128-$09:E143` | `Bank09_GetChildSpriteRecord` |
| `$09:E144` | `$09:E144-$09:E1BE` | `Bank09_ComputePaletteAddress` |
| `$09:E1BF` | `$09:E1BF-$09:E203` | `Bank09_QueuePaletteUpload` |
| `$09:E204` | `$09:E204-$09:E252` | `Bank09_ComputePaletteSlot` |
| `$09:E253` | `$09:E253-$09:E322` | `Bank09_BuildDisplayObject` |
| `$09:E323` | `$09:E323-$09:E372` | `Bank09_BuildDisplayObjectPair` |
| `$09:E3DD` | `$09:E3DD-$09:E405` | `Bank09_QueueDescriptorUpload` |
| `$09:E40A` | `$09:E40A-$09:E47B` | `Bank09_CreateDisplayObject` |
| `$09:E540` | `$09:E540-$09:E570` | `Bank09_ResetChildSprites` |
| `$09:E571` | `$09:E571-$09:E652` | `Bank09_RenderChildSprites` |
| `$09:E653` | `$09:E653-$09:E679` | `Bank09_CommitChildSprites` |
| `$09:E67A` | `$09:E67A-$09:E6A7` | `Bank09_SetChildSpriteAttr` |
| `$09:E6A8` | `$09:E6A8-$09:E6CD` | `Bank09_SetChildField` |
| `$09:E6CE` | `$09:E6CE-$09:E729` | `Bank09_SetChildFieldB` |
| `$09:E7AD` | `$09:E7AD-$09:E817` | `Bank09_UpdateDisplayObject` |
| `$09:E81C` | `$09:E81C-$09:E83D` | `Bank09_RenderDisplayObject` |
| `$09:E842` | `$09:E842-$09:E862` | `Bank09_SetDisplayObjectAttr` |
| `$09:E867` | `$09:E867-$09:E8C3` | `Bank09_FreeDisplayObject` |
| `$09:E8C8` | `$09:E8C8-$09:E938` | `Bank09_DestroyDisplayObject` |
| `$09:E93D` | `$09:E93D-$09:E975` | `Bank09_FindDisplayObject` |

**`$09:EAF5-$09:F540`**

| Address | Range | Name |
|---|---|---|
| `$09:EAF5` | `$09:EAF5-$09:EB18` | `Bank09_DecrementObjectCounter` |
| `$09:EB1D` | `$09:EB1D-$09:EB40` | `Bank09_IncrementObjectCounter` |
| `$09:EED4` | `$09:EED4-$09:EF4D` | `Bank09_TransferToVram` |
| `$09:EF52` | `$09:EF52-$09:EFA1` | `Bank09_InitTileBuffer` |
| `$09:EFA2` | `$09:EFA2-$09:EFD3` | `Bank09_AllocTileBufferSlot` |
| `$09:EFD8` | `$09:EFD8-$09:F02F` | `Bank09_SetObjectBounds` |
| `$09:F030` | `$09:F030-$09:F084` | `Bank09_UploadObjectTileRow` |
| `$09:F085` | `$09:F085-$09:F0CD` | `Bank09_LookupObjectTile` |
| `$09:F0CE` | `$09:F0CE-$09:F127` | `Bank09_UploadObjectTiles` |
| `$09:F128` | `$09:F128-$09:F15C` | `Bank09_ComputeObjectTileAddress` |
| `$09:F15D` | `$09:F15D-$09:F1EC` | `Bank09_CopyObjectTileData` |
| `$09:F1ED` | `$09:F1ED-$09:F240` | `Bank09_ComputeObjectVramAddress` |
| `$09:F241` | `$09:F241-$09:F298` | `Bank09_UploadObjectPalette` |
| `$09:F299` | `$09:F299-$09:F2DE` | `Bank09_UploadObjectDescriptor` |
| `$09:F2E3` | `$09:F2E3-$09:F339` | `Bank09_ComputeObjectBounds` |
| `$09:F33A` | `$09:F33A-$09:F3C1` | `Bank09_BuildTileObject` |
| `$09:F3C6` | `$09:F3C6-$09:F3E8` | `Bank09_CreateObject` |
| `$09:F3ED` | `$09:F3ED-$09:F40B` | `Bank09_ClearObjectFields` |
| `$09:F410` | `$09:F410-$09:F429` | `Bank09_GetObjectField0A` |
| `$09:F42E` | `$09:F42E-$09:F448` | `Bank09_GetObjectField0E` |
| `$09:F44D` | `$09:F44D-$09:F46F` | `Bank09_ReadBank10Table` |
| `$09:F496` | `$09:F496-$09:F4C6` | `Bank09_GetObjectBounds` |
| `$09:F4CB` | `$09:F4CB-$09:F4EC` | `Bank09_GetTileBufferSlot` |
| `$09:F4F1` | `$09:F4F1-$09:F512` | `Bank09_AdjustObjectField70` |
| `$09:F540` | `$09:F540-$09:F55C` | `Bank09_GetObjectField0C` |

**Live verification of the 88 names (2026-12-18, Mesen2 MCP).** A paused JP field state
(frame 26456, `$09:EF05` inside `Bank09_TransferToVram`) exposed a live display-object
creation stack: `Bank02_Routine_AD8B+$5B` -> `Bank02_FarCall_E406` -> `Bank09_Thunk_E406`
-> `Bank09_CreateDisplayObject` -> `Bank09_BuildDisplayObjectPair` -> `Bank09_BuildDisplayObject`
-> `Bank09_UpdateTilemapRegion` -> `Bank09_AllocTransferEntry` -> `Bank09_ProcessTransferQueue`
-> `Bank09_FlushTransferQueueB` -> `Bank09_TransferToVram`. The call sites match the
disassembly (`$E468`, `$E350`, `$E30A`, `$CF89`, `$D085`, `$D203`, `$D2F5`). A 120-frame
exec count breakpoint census over all 88 new entries hit 51 of them at least once
(`Bank09_UpdateOamShadow` 672, `Bank09_GetChildSpriteRecord` 552, `Bank09_TransferToVram` 234,
`Bank09_UploadOamShadow` 119, `Bank09_RenderChildSprites` 84, `Bank09_CommitChildSprites` 84,
`Bank09_QueuePaletteUpload` 78, `Bank09_ProcessTransferQueue` 75, `Bank09_ResetSpriteRecord` 64,
`Bank09_ReleaseTransferEntries` 56, `Bank09_RebuildOamShadow` 53, and 40 more); the other 37
were not reached in that scene. The live caller showed that the `$CB18-$D355` block is a
generic tilemap-buffer and transfer-queue API used by both text windows and display objects,
so nine names were narrowed back to tilemap terms: `$CB18` `Bank09_InitTilemapBuffer`,
`$CB70` `Bank09_AllocTileSlot`, `$CBAB` `Bank09_FreeTileSlot`, `$CD05`
`Bank09_AllocTilemapBlock`, `$CDA2` `Bank09_ResolveTilemapAddress`, `$CE24`
`Bank09_ComputeTilemapPointer`, `$CE92` `Bank09_FreeTilemapBlock`, `$CEC5`
`Bank09_UpdateTilemapRegion`, and `$CFC5` `Bank09_TileIndexToOffset`. The pre-test snapshot is
`work/artifacts/ghidra/bank9-name-verify-before.mss`; the emulator was restored from it afterwards.

| Address | Name | 120-frame hits |
|---|---|---:|
| `$09:CB70` | `Bank09_AllocTileSlot` | 13 |
| `$09:CBAB` | `Bank09_FreeTileSlot` | 8 |
| `$09:CD05` | `Bank09_AllocTilemapBlock` | 13 |
| `$09:CDA2` | `Bank09_ResolveTilemapAddress` | 13 |
| `$09:CE24` | `Bank09_ComputeTilemapPointer` | 34 |
| `$09:CE92` | `Bank09_FreeTilemapBlock` | 8 |
| `$09:CEC5` | `Bank09_UpdateTilemapRegion` | 13 |
| `$09:CFC5` | `Bank09_TileIndexToOffset` | 8 |
| `$09:D05A` | `Bank09_AllocTransferEntry` | 24 |
| `$09:D0BC` | `Bank09_CommitTransferEntry` | 25 |
| `$09:D1D9` | `Bank09_ProcessTransferQueue` | 75 |
| `$09:D211` | `Bank09_FlushTransferQueueA` | 17 |
| `$09:D2D2` | `Bank09_FlushTransferQueueB` | 8 |
| `$09:D355` | `Bank09_ReleaseTransferEntries` | 56 |
| `$09:D9FD` | `Bank09_UpdateOamShadow` | 672 |
| `$09:DAC6` | `Bank09_FindFreeSpriteRecord` | 16 |
| `$09:DB58` | `Bank09_ResetSpriteRecord` | 64 |
| `$09:DC19` | `Bank09_UploadOamShadow` | 119 |
| `$09:DCF2` | `Bank09_RebuildOamShadow` | 53 |
| `$09:DE0D` | `Bank09_AllocDisplaySlot` | 4 |
| `$09:DE8C` | `Bank09_MarkSlotUsed` | 2 |
| `$09:DEAF` | `Bank09_QueueSlotUpload` | 10 |
| `$09:DFF6` | `Bank09_ComputeSlotIndex` | 8 |
| `$09:E0C4` | `Bank09_AllocDisplayObject` | 2 |
| `$09:E128` | `Bank09_GetChildSpriteRecord` | 552 |
| `$09:E144` | `Bank09_ComputePaletteAddress` | 13 |
| `$09:E1BF` | `Bank09_QueuePaletteUpload` | 78 |
| `$09:E204` | `Bank09_ComputePaletteSlot` | 13 |
| `$09:E253` | `Bank09_BuildDisplayObject` | 13 |
| `$09:E323` | `Bank09_BuildDisplayObjectPair` | 2 |
| `$09:E3DD` | `Bank09_QueueDescriptorUpload` | 2 |
| `$09:E40A` | `Bank09_CreateDisplayObject` | 2 |
| `$09:E540` | `Bank09_ResetChildSprites` | 8 |
| `$09:E571` | `Bank09_RenderChildSprites` | 84 |
| `$09:E653` | `Bank09_CommitChildSprites` | 84 |
| `$09:E67A` | `Bank09_SetChildSpriteAttr` | 8 |
| `$09:E6A8` | `Bank09_SetChildField` | 8 |
| `$09:E6CE` | `Bank09_SetChildFieldB` | 8 |
| `$09:E7AD` | `Bank09_UpdateDisplayObject` | 8 |
| `$09:E93D` | `Bank09_FindDisplayObject` | 21 |
| `$09:EED4` | `Bank09_TransferToVram` | 234 |
| `$09:EFD8` | `Bank09_SetObjectBounds` | 6 |
| `$09:F030` | `Bank09_UploadObjectTileRow` | 2 |
| `$09:F3C6` | `Bank09_CreateObject` | 2 |
| `$09:F410` | `Bank09_GetObjectField0A` | 2 |
| `$09:F42E` | `Bank09_GetObjectField0E` | 8 |
| `$09:F44D` | `Bank09_ReadBank10Table` | 2 |
| `$09:F496` | `Bank09_GetObjectBounds` | 13 |
| `$09:F4CB` | `Bank09_GetTileBufferSlot` | 21 |
| `$09:F4F1` | `Bank09_AdjustObjectField70` | 4 |
| `$09:F540` | `Bank09_GetObjectField0C` | 8 |

### 5.23 The `$7E:109D-$10A8` region and area bitfields

The twelve bytes at `$7E:109D-$7E:10A8` are two tables read by three routines, not one flat
byte map. `$109D/$109E` are a 16-bit region-unlock word, one bit per world-map number.
`$109F-$10A8` are ten area-condition bytes, one per pair of country ids. A town record's first
byte is the country id; its `+$01` byte is the four-bit condition mask. The record's map number
at `$1681` does not index this block.

**Region word.** `$00:E7DB` does `REP #$20`, masks A to the map number, builds `1 << map_number`,
then `AND $109D`; the word is read from `$109D/$109E`. `$00:93C9` reads both bytes, ORs them, and
skips the world-map setup call when both are zero. The bits are:

| Map | Bit | Mask | Region |
|---:|---:|---:|---|
| 0 | 0 | `0001` | East Bafal |
| 1 | 1 | `0002` | West Bafal |
| 2 | 2 | `0004` | Coral Sea |
| 3 | 3 | `0008` | Walon Isle |
| 4 | 4 | `0010` | Ligau Isle [real] |
| 5 | 5 | `0020` | Ligau Isle [fake alias] |
| 6 | 6 | `0040` | Ligau Isle [fake alias] |
| 7 | 7 | `0080` | Ligau Isle [fake alias] |
| 8 | 8 | `0100` | Frontier |
| 9 | 9 | `0200` | Kjaraht |
| 10 | 10 | `0400` | Ligau Isle [fake] |
| 11 | 11 | `0800` | Knights Dominion |
| 12 | 12 | `1000` | Valhalland |
| 13 | 13 | `2000` | Northpoint |
| 14 | 14 | `4000` | North Rosalia |
| 15 | 15 | `8000` | South Rosalia |

Bits 5-7 are the slots for maps 5-7, the three shared-record Ligau aliases with empty
label lists (see 5.10); neither documented PAR value sets them. The safe-only PAR is
`$109D=$1F`, `$109E=$FB` (excludes the fake-Ligau bit `$04`); the all-maps form is
`$109D=$1F`, `$109E=$FF`.

**Area bytes.** `$00:C7A4` takes the country id in A, sets `X = A >> 1`, loads `$109D,X`, and
returns the high nibble for an even id or the low nibble for an odd id. `$00:ECE2` (map text) and
`$00:EC27` (country labels) pass the town record's first byte and AND the returned nibble with
record `+$01`; the label is drawn, and its selectable entry queued, only when that bit is set.
The ten bytes cover country ids 4-23:

| Byte | Ids | High nibble (even id) | Low nibble (odd id) | Masks |
|---|---|---|---|---|
| `$109F` | 4/5 | `10` Jewel Beast, `20` Cave, `40` Dungeon, `80` Village East | `01` Village North, `02` Weston, `04` Vampire, `08` New Road | `0x0A` seen; `0xFF` all |
| `$10A0` | 6/7 | `10` To Frontier, `20` Estamir South, `40` Doradol, `80` Copper Pass | `01` Tarmitta, `02` Assassins' Guild, `04` Lake Malar, `08` empty | `0x3F` safe; `0xF7` all |
| `$10A1` | 8/9 | `10` Copper Pass, `20` Mirsaburg, `40` Monsters, `80` Weiserheim | `01` Constance, `02` Eugenstadt, `04` Theodore, `08` To Valhalland | `0xEF` safe; `0xFF` all |
| `$10A2` | 10/11 | `10` Northpoint, `20` Kaklim North, `40` To Rosalia | `01` To Northpoint, `02` Kaklim South, `04` Old Castle, `08` Uro | `0x7F` all seven |
| `$10A3` | 12/13 | `10` Steppes North | `01` Steppes South, `02` Mt. Scurve, `04` Crystal City, `08` Crystal Lake | `0x1F` all five |
| `$10A4` | 14/15 | `10` Altours, `20` Isthmus, `40` Yeoville, `80` Estamir North | `01` Melvir, `02` To Loban, `04` Mazewood, `08` Aurefont | none given; `0xFF` all |
| `$10A5` | 16/17 | `10` Bayre East | `01` To Isthmus, `02` To Melvir, `04` Loban, `08` Bayre West | `0x1F` all five |
| `$10A6` | 18/19 | `10` Bruelle, `20` Iron Rock | `01` Walon Isle, `02` Pirate Coast, `04` Coral Sea, `08` Mask Isle | `0x1F` safe; `0x3F` adds Iron Rock |
| `$10A7` | 20/21 | `10` Kant Isle, `20` To Melvir, `40` To Ligau Isle | `01` Godongo, `02` Jungle, `04` Oapu, `08` To Coral Sea | `0x6F` safe; `0x7F` adds Kant Isle |
| `$10A8` | 22/23 | `10` To Coral Sea, `20` Jelton, `40` Mt. Tomae, `80` Plains | `01`-`08` empty | `0xF0` all four |

The record ids confirm the split: map 8 uses 4 and 5, map 9 uses 6 and 7, map 11 uses 8 and 9,
maps 13 and 14 use 10 and 11, maps 14 and 15 use 12 and 13, map 15 and map 0 use 14 and 15, map 1
uses 16 and 17 for the Bayre pair, map 1 uses 18 for Bruelle and Iron Rock, map 3 uses 21 for the
Walon towns, and map 4 uses 22 for Jelton, Mt. Tomae and Plains. The source tables list the eight
bits in this order, so a byte's low four names belong to the odd id and its high four to the even
id.

Three corrections to `data/references/rs1-map-tables.md`: the second `$7E10A0__` header (Knights
Dominion) is `$10A1`, as its own PAR code `7E10A1EF` shows; `$10A7=$7F` includes the Kant Isle bit
`$10`, so the six safe maps are `$6F`; and `$10A0=$3F` includes the empty `$08` slot, so the five
named safe towns are `$37`. `$10A2=$7F` and `$10A3=$1F` match their seven and five named bits.

**Copper Pass entry gate (confirmed 2027-01-01).** `$00:ECC5` (`ProcessMapText`) builds the
selectable town-entry list for the current map. At `$00:ECE2-$00:ECE9` it calls `$00:C7A4` with
each town record's country id (`+$00`) and ANDs the returned nibble with the record's condition
mask (`+$01`); a zero result branches to `$ED04`, skipping both the label draw and the entry
append to `$7F:2B50` (count at `$34`). Map 9 block 3 at `$19:81AA` (country 6, mask `$08`,
parameter `$9A`, kind `$06`) requires the high nibble of `$10A0` (bit `$80`; `$00:C7A4(6)`,
`X=3`) and queues field word `$069A`. Map 11 block 0 at `$19:8207` (country 8, mask `$01`,
parameter `$9B`, kind `$06`) requires the high nibble of `$10A1` (bit `$10`; `$00:C7A4(8)`,
`X=4`) and queues `$069B`. Each bit unlocks only its own region's entry.

Selection adds no second area-bit check. `$E7F7` copies the entry parameter/kind into
`$15F0/$15F1`, kind `$06` dispatches through `$01:BEAC`'s handler table to `$01:BAD6`, and
`$BAD6` stores the full `$15F0` word in `$1009/$100A` and indexes the field-map table at
`$19:E800 + (word-$0500)*4`. `$069A` at `$19:EE68` (`91 20 12 23`) and `$069B` at `$19:EE6C`
(`91 30 1D 23`) both resolve to map record `$091` (`$18:C570`, `copper_pass_01`) with different
starting coordinates. This is an entry-list/label gate, not a check inside the map loader: a
debug-warp path that passes `$069A` or `$069B` directly to `$01:BAD6` bypasses it.
Verified statically against the JP v1.1 ROM and the 6.5 patched harness; not separately
emulator-tested in this pass. The JP 6.5 patch's `$03FF` stream (`$22:A614`:
`3B 06 88`, `3B 08 81`) sets `$10A0` bit `$80` and `$10A1` bit `$10` from the Underworld Death
event, so the patch enables Copper Pass through this gate.

**Death-event wipeout guard (confirmed 2027-01-01).** The Underworld Death event-battle record
`$7B` at `$09:AEE2` also adds word `$0410` (`$22:AB50`: `3A 31 01 1E 0D 01 2F 00 FF`), separate
from the `$03FF` area-bit unlock. `$0410` tests country `$31` mask `$01` (the low nibble of
`$10B5`, set to 1 only on the victory path at `$1D:8C99`): when the bit is set it skips
bank-`$1D` script 13 (`$1D:8C7C`) and runs entry command `$012F` (low nibble of `$10BC` = 2);
when clear it runs script 13, which starts the reset path (`$1701=#$12`, sound/BGM, call
`00:8100`). This matches the 2005-02-23 changelog fix for story progress after a wipeout against
Death and is not part of the Copper Pass unlock. Verified statically against the 6.5 patched
harness; not emulator-tested.

**The broken bits.** The three broken locations are area bits that dispatch to scripts with no
valid destination, not missing region bits. Doradol is `$10A0` bit `$40` (country 6, map 9 block 2,
script 6). Its overlay writes `$10BC = var $13:01` at the shared exit `$BD60`, after the table
arithmetic at `$BD31-$BD4A`; the `$D719` call at the start is a two-instruction segment that copies
`$13:00` (pageSel) to `$10BC` and returns. `$10BC` has no reader anywhere in either image. Its only
occurrences are five script store operands (`A0 BC 10 CC` at `$1D:BD60`, `$C085`, `$C1BC`, `$D719`
and `$D7C1`); a scan of every 16-bit absolute, long, direct-page and indexed load and store form
finds no other `BC 10` pair, and there is no indirect jump, immediate pointer or DMA setup aimed at
the byte. `$10BC` is write-only, so it cannot select the destination.

The record parameter is not `pageSel`. The script-variable dump names `$13:00` as the
engine-published page selector and leaves `$13:01` as the read-only per-overlay parameter (the
only unnamed read-only byte with 114 reads across nine overlays); script 6 copies `$13:01` to
`$10BC` once and never reads it. Page `$80` is not a Doradol value either: `$00:AEF4` does
`LDA $161B,Y / CMP #$10 / BNE / LDA #$80 / STA $1300`, so any cell whose `$161B` byte is `$10`
publishes pageSel `$80`, and the castle-prologue state reads the same `$80`.

**The page table is inert.** Script 6's body copies one byte from `range*pageSel + $13:10` to
`range*pageSel + $13:0E` (`$BD31-$BD4A`): `copyDest` and `workPtr` are built from the same
multiplier, and the `$01` store at `$BD4A` writes the byte read at `$BD3B` back through `workPtr`.
Neither offset is ever published. Both are read-only in all thirteen streams (four and twelve
operands), no instruction in the ROM stores to `$130E` or `$1310` (whole-ROM scan of the absolute
store forms; the cell publisher at `$00:AE50-$AF56` writes only `$1300` and `$1373-$1376`, and the
boot clear at `$00:8191` is the only other writer), and both read zero in the live field state
(`$13:00=2`, `$13:01=0`, `$13:0E=$13:10=$13:80=0`). The two pointers therefore coincide, so the
copy writes a byte back onto itself and the table resolves no entry for any page, `$80` included.
Doradol's page is inert, not missing, and `$80` cannot select a destination or an empty map; what
the record itself says is in the next block. Kant Isle is `$10A7` bit `$10` and dispatches
to script 7, whose whole body is `$2100 = $13:07` (INIDISP) and a terminator: a literal screen-off,
not a map load. Iron Rock is `$10A6` bit `$20` and dispatches to script 2 with parameter `$77`; it
has no destination at all either. Clearing the bit is therefore the correct fix for all three; what
a record would need instead is kind `$0D`, whose low nibble is the destination map screen.

**The map-9 block-2 record.** Map 9's chain starts at the pointer word `$19:8052` (`$817A` in bank
`$19`). Block 2 is the third of seven 16-byte records, and the chain ends with the `$FF` terminator
at `$19:81EA`. The JP record is
`06 04 03 03 26 B3 26 B9 B5 FF FF FF FF FF 80 06`:

| Offset | Value | Role |
|---|---|---|
| `+$00` | `06` | string type / country id, passed to `$00:C7A4`; `X = 3` selects `$10A0` |
| `+$01` | `04` | condition mask, ANDed with the returned nibble on the map-text path at `$00:ECE2`; `04` is the high-nibble form of bit `$40` (Doradol), because `$C7A4` shifts an even id's nibble down four places |
| `+$02` | `03` | label tile column |
| `+$03` | `03` | label tile row |
| `+$04..+$0D` | `26 B3 26 B9 B5 FF...` | 10-byte tile string, ドラドール, `$FF`-padded |
| `+$0E` | `80` | global parameter; the only field that could name a map |
| `+$0F` | `06` | global kind, which is also the script-table index |

The EN image holds the same record at the same offset with tile pair `04 04` and the ASCII string
`DORADOL` (`06 04 04 04 83 8E 91 80 83 8E 8B FF FF FF 80 06`), so the layout and both globals are
shared. `$00:ECC5` queues the word to `$7F:2B50`; only kind `$0D` reads the parameter as a
destination (`$1681 = param & $0F`, `$36 = param >> 4` at `$00:E7F7`), which is how the eight
reciprocal records link maps. Kind `$06` forwards the pair to the script as its argument, and the
title path sets `$1681` from the caller's packed byte itself (`AND #$0F / STA $1681` at `$E613`)
before the record is consulted. Under the kind-`$0D` rule `$80` would read "map 0, resume 8", but
the kind is `$06`, so that reading never happens: this record names no destination, and the
parameter dies in the write-only `$10BC`.

The neighbouring blocks make the pairing explicit. Block 3 is country 6 mask `$08` (Copper Pass,
area bit `$80`, same parameter `$9A` and kind in both images), and blocks 4-6 are the three
country-7 records (`$01` Tarmitta, `$02` Assassins' Guild, `$04` Lake Malar). The `$04` at block 2
is therefore this byte's `$40` bit in nibble form, not country 7's `$04`, which is why the sweep
matched it against Doradol.

**The record class in numbers.** Parsing all 65 town-block records (the 16 pointers at `0xC8040`,
16-byte stride, `$FF` terminator) puts the kind byte in a narrow range: kind `$00` 1, `$01` 4,
`$02` 6, `$03` 6, `$05` 9, `$06` 13, `$07` 10, `$0C` 8, `$0D` 8, with `$04` and `$08-$0B` unused.
The thirteen kind-`$06` records, the class Doradol belongs to, are all settlements or waypoints:

| Record | Name | `+$0E` |
|---|---|---|
| 9:2 | Doradol | `80` |
| 9:3 | Copper Pass | `9A` |
| 9:4 | Tarmitta | `74` |
| 11:0 | Copper Pass (Knights' side) | `9B` |
| 13:1 | Kaklim Desert | `C0` |
| 14:1 | Kaklim Desert | `BD` |
| 14:3 | Uro | `C2` |
| 14:4 | Steppes of Galessa | `9D` |
| 15:0 | Steppes of Galessa | `9C` |
| 15:3 | Crystal Lake | `2C` |
| 15:4 | Altours | `30` |
| 15:6 | Yeoville | `35` |
| 15:7 | Estamir | `44` |

Two consequences. First, `$80` is not a null marker: it is also the parameter of Frontier's Vampire
record (8:6, kind `$01`), so no field in the record marks a missing page, and Doradol's value is an
ordinary member of a range that runs from `$2C` to `$C2`. Second, the class is functional: every
other kind-`$06` record is a place the game loads, so the inert copy in the overlay script cannot be
what loads a settlement in normal play - it is a refresh the engine does not depend on - and
Doradol's missing piece is its own content, not the record shape or its kind. The paired halves
carry near values (`9A`/`9B` for Copper Pass, `9C`/`9D` for the Steppes, `BD`/`C0` for Kaklim),
which reads as hand-assigned location ids rather than a table offset.

**Where the packed byte comes from.** `$E612` is reached only from the slot-15 thunk
(`$00:93F6`), and `$E5D5` from two sites: the slot-16 stub at `$00:940C` and `$00:C835` directly.
Both thunks are entered only through bank 0's dispatch table at `$9800` (slots 15 and 16, the stubs
at `$982D` and `$9830`), so the byte is a call argument, not a record field. `$E612` splits it:
`AND #$0F / STA $1681` at `$E613` takes the map, and `LSR` four times, `AND #$0F`, `STA $36` at
`$E61F` takes the entry index. `$E7F7` then uses `$36` as
an index: `LDA $36 / REP #$20 / AND #$FF / ASL` three times gives `X = 8 * index`, and it reads
`$7F:2B53,X` for the kind and `$7F:2B52,X` for the parameter, which places the 8-byte entries at
`$7F:2B51` (entry `+$01` = record `+$0E`, entry `+$02` = record `+$0F`). So the caller supplies the
map and the entry index, and the record supplies the parameter and kind that the index selects.

There is no destination table on that side either. The only record-driven destination is the
kind-`$0D` arm at `$E80F-$E81E`, which writes the parameter's low nibble to `$1681` and its high
nibble to `$36`. The exit path has the same shape from the other end: `$00:C830` calls `JSR $A16B`
and hands the result to `MapScreen_Load` at `$00:C835`, so leaving a town computes a map-plus-index
rather than reading a per-label destination. Doradol's entry therefore mixes both halves: map 9 and
index 2 from the caller, parameter `$80` and kind `$06` from the record.

**External evidence.** Japanese material calls these the four hidden locations and agrees with the
negative result. Tiger's Nest, 地図と地名 (`https://alice4.ie-t.net/50.htm`), names ドラドール,
コパー峠, アイアンロック and カント島 as the 裏4地点, states that Copper Pass has a dedicated map
while the other three are "places that exist only as a name" (地名だけの場所), and gives `-` for
all four in the place-name acquisition list. GAME改造倉庫's map-byte table
(`http://karen.saiin.net/~g-kaizou/c_rs1_map.php`) assigns `$7E10A0` bit `$40` to ドラドール, bit
`$80` to コパー峠 and the low nibble's `$08` to 無し？ (none?), and its all-maps PAR uses
`7E10A0B7`, which keeps Copper Pass' `$80` but omits the empty `$08` and Doradol's `$40`; the note
on that code reads アイアンロックとかドラドールは危険地域なので省いています, that is, Iron Rock and
Doradol are hazardous areas and were left out. A save editor
(`https://xn--u9jwf7a5etc9a4jo25y5exc.com/misemono/how_rsg1a.html`) warns that Iron Rock and Doradol
bug out from entering the town alone (町に入るだけでバグる) and leaves both unchecked even under
select-all. The romancing @Wiki analysis page (`https://w.atwiki.jp/romancing/pages/102.html`) uses
the same map numbering (map 9 = クジャラート) and warns that forcing a map with code `0D` and then
entering the place that is still selected makes the screen very messy
(そのまま選択状態になっている場所に入るとひどく画面が乱れる), which is the selection-state mismatch
this section traces to `$1681` and the page table. None of these pages has the record anatomy, so
they corroborate the result without duplicating it.

**The Iron Rock contrast.** Iron Rock is the one hidden location reported to do something: entering
it from the map starts Barbara's ending, and the current RTA route uses that to clear the game
without fighting Saruin (`https://note.com/rajang678/n/n72e14d3cd250`,
`https://clutchon.x0.to/brandnew_rs1`). Tiger's Nest still lists it as a name-only place, and its
record has kind `$02` with parameter `$77` and no destination, so neither description is complete
on its own.

Script 2 is read, and it does not branch on the parameter. The 28-byte body at `$1D:B9E9` decodes:

| Address | Bytes | Decode |
|---|---|---|
| `$B9E9` | `00 00 CC 00 1F` | `$13:00 = $13:00`, a self-copy of pageSel |
| `$B9EE` | `05 2B D5` | `script-jsr $D52B` |
| `$B9F1` | `07 00` | `inc $13:00` |
| `$B9F3` | `01 00 CF 1C 1F` | store block reading `$13:1C` |
| `$B9F8` | `02 EE B9` | `goto $B9EE` |
| `$B9FB` | `A0 01 17 13 21 11 1F` | `$1701 = max($13:21)` |
| `$BA02` | `02 EF BC` | `goto $BCEF` |

No store block in the entry or the loop reads `$13:01`; the only parameter-like read is `$13:21`
at `$B9FB`, which is unreachable because `$B9F8` is an unconditional goto and a whole-bank scan
finds no `goto`/`script-jsr` operand `FB B9` and no `03 FB B9 1D` call. The callee settles it
independently: `$D52B` seeds page-$13 scratches, calls `$D2B1` and `$C5AE`, then loops on
`goto $D54D` from `$D625`, and its only `script-return` at `$D628` is unreachable, so the first
`script-jsr` never returns and the outer loop is not even the binding constraint. JP and EN are
byte-identical over the entry and over the `$D52B` body.

The shared tail does use the parameter, but it is a sound call. `$BCEF` (script 11) is reached by
`goto` from scripts 1 and 12 (`$B51F`, `$C10E`, `$C4BD`, `$C4FC`) and by the dead `$BA02`. It
stores `$13:01` to `$13:C3` and `$1121`, then calls `$D390`, which sets `$1700 = $13:01` and
`$1702 = $13:0F` before `call $04:8004`. `$04:8004` is the bank-4 sound service: `$04:8139` sets
DBR = 4 and DP = `$1700`, dispatches on DP `$00`, and drives the APU ports at `$2140-$2143` (the
RAM map already records bank 4 as a sound service). On the scripts that reach the tail the
parameter therefore reads as a music or sound request, not a destination. That reading is static
and not live-tested, and it is dead for script 2 and only copied to the write-only `$10BC` in
script 6, so it stays a lead rather than a settled field meaning.

The scene-hook reading is therefore excluded for script 2. Since neither record has a destination
and the body does not branch, the difference has to be in the caller's packed byte or the map-cell
path, the same gap the `doradol_page_entry` question names. That also bounds Doradol's black
screen, which comes from the same path with nothing left to run.

**Live area-bit check.** The JP Kjaraht map state reads `$10A0 = 0x31` and draws exactly the three
labels whose bits are set: Tarmitta (`0x01`), To Frontier (`0x10`) and Estamir (`0x20`); the five
clear bits have no label. The JP Frontier state reads `$109F = 0x0A` and draws Westend (`0x02`,
the source table's Weston) and New Road (`0x08`); the region label is a separate layer. Writing a
single bit alone does not change the baked label strip, because `ProcessMapText` runs at map open
and the captured states do not poll input in this environment (the MCP input flag is false).

A 2026-12-14 check added one caveat to reading `$1681` from these captures. The Select map is a
paged viewer: R/L walk the region list (`0,1,2,3,4,8,9,11,12,13,14,15`, skipping the four maps
with no records) and each page stores its region number in `$1681` from `$00:E7CE`. Closing the
viewer does not restore the field's value and does not reload the field, so a state captured with
the map open holds the *viewed* region. The labels and area bytes in those states remain valid
because the label pass reads the viewed region; the byte is not evidence of where the party is.

**Single-bit sweep.** The label pass was forced instead of waiting for a map reopen. A WRAM stub
writes one bit into the area byte, sets `$1681` to the map that carries the country pair, calls
`$00:ECC5`, and copies the entries it builds at `$7F:2B50` to `$7E:4000` (73 bytes per case: the
byte at `DP $34` and nine 8-byte entries). All eighty cases (ten bytes x eight bits) ran in six
frames. Sixty-five bits drew a label and every one matched the expected record's tile pair and
`+$0E` word; the other fifteen drew nothing because the map's record list has no record with that
country id and mask. The empty slots are absent records, not blank names:

| Byte | Bits that drew nothing | Reason |
|---|---|---|
| `$109F` | none | all eight named towns |
| `$10A0` | low `08` | no country-7 mask `08`; the reference file's (Empty) row |
| `$10A1` | none | all eight named towns |
| `$10A2` | high `80` | no country-10 mask `08` |
| `$10A3` | high `20`-`80` | no country-12 masks `02`/`04`/`08` |
| `$10A4` | none | all eight named towns |
| `$10A5` | high `20`-`80` | no country-16 masks `02`/`04`/`08` |
| `$10A6` | high `40`-`80` | no country-18 masks `04`/`08` |
| `$10A7` | high `80` | no country-20 mask `08` |
| `$10A8` | low `01`-`08` | no country-23 records; the four (Empty) rows and the `F0` mask |

The sweep also shows that every named bit is the record mask the reference file assigns to it, in
both nibbles, and that the set-bit direction of the earlier live check was not a coincidence.

Both maps now hold 117 entries: JP 32 confirmed / 81 observed / 4 reported; EN 28 confirmed / 85
observed / 4 reported. The ten area bytes are confirmed by the sweep; the two-byte region word
stays observed because only its readers and PAR values are proven. The block replaces the two
unknown `condition_byte_109d` and `condition_byte_109f` rows with the region word and ten area rows.
The Doradol page-table question is the third mapping-debt item. The record is resolved at
`$19:819A`, its parameter cannot select a map, and the packed byte the entry path receives carries
only the map and the label index, so nothing on this path names a destination for a kind-`$06`
record. The kind-`$02` read above points the same way: script 2 does not consume the parameter
either, so the parameter is not a shared destination field. What remains is how these settlements
are entered at all: the label path turns the screen off and starts the overlay script, and
Tarmitta carries the same kind, so a differential on Tarmitta's real entry, not on a forced label
press, is the evidence the debt still needs.

### 5.24 The bank-0 script machine and its 60-opcode command set

This is a second script machine, separate from the bank-`$1D` event interpreter that
`src/lib/scripts.mjs` decodes. The bank-`$1D` interpreter dispatches 13 opcodes through the
table at `$E018`; this one dispatches 60 through `$A1AB`, with a further 122 through `$A238`.
The two share the `$E42A` operand reader and nothing else.

#### 5.24.1 Where the bytes come from

`$00:9F2A` takes a stream index in X, clamps it to `$0000-$03FF`, sets `$1684 = 1`, and falls
into `$9F47`. That routine sets `D = $1200` (`LDX #$1200; PHX; PLD; PLX`), clears `$120F`,
`$166C`, `$16B8`, `$128E` and `$12EF`, seeds `$12ED = $1673`, zeroes `$12E4`, loads job 0 with
`JSR $9FF7`, runs it with `JSR $A0A5`, then clears `$16D5`.

The running job index is `$7E:129B`. Job n occupies eight bytes at `$129C + 8n`: pointer
lo/hi, bank, limit lo/hi. `$A01A` fills one slot from a pointer pair, and there are two
sources for that pair:

| `$1684` bit 0 | Table | Pointer | Bank |
|---|---|---|---|
| clear | `$1C:A620`, two bytes per index (5.24.9) | offset, ORed with `$8000` | `$1A`, `$1B` if bit 15 set, `$1C` past index `$036A` |
| set | `$7E:F000`, four bytes per index | `$F100 + word` | 0 |

`$9F2A` sets the bit, so an indexed launch uses the WRAM table and a buffer at `$7E:F100`.
The ROM table is the staged copy that gets edited in place.

#### 5.24.2 Reading and dispatch

`$A3C6` reads the byte at the 24-bit pointer (`PLB` to the stream bank, `LDA ($9C,X)`).
`$A3D3` advances it, wrapping to the next bank at `$8000` rather than `$0000`, and returns Z
when the pointer equals the limit. `$A16B` is both, in that order:

```text
A16B  20 D3 A3   JSR $A3D3     ; advance, Z set at the limit
A16E  20 C6 A3   JSR $A3C6     ; read
A171  60         RTS
```

So `$A16B` consumes the next byte and leaves the pointer on it. `$A0A5` reads the opcode with
plain `$A3C6` (no advance), the handler consumes operands with `$A16B`, and the shared exit
`JMP $A0D2` advances once past the last consumed byte and loops while the limit is not reached.

Dispatch: with `$167F` clear, opcodes below `$10` go to `$A172`, `$3F` and `$4C` and above go
to `$A443`, and `$10-$4B` are indexed as `(op - $10) * 2` into `$A1AB` and reached with
`PHX; LDX; JMP ($A1AB,X)`. A nonzero `$167F` sends the next byte to `$A443` as a kanji glyph.
Most handlers open with `PLX` and leave through `JMP $A0D2`; the exceptions are the ones that
start with an absolute load or `PHY`.

Correction (5.34): the `$3F` byte never reaches the table - `$A0B6-$A0B8` routes it to
`$A443` - and a nonzero `$167F` does not stop the machine, it selects the glyph path. The
5.24.3 table, `src/lib/command-pool-spec.mjs` and the tracked decoder
(`src/lib/command-pool.mjs`) carry the text-aware reading; 5.24.9/5.24.10 hold the resulting
census and 5.34 records the interpreter evidence.

#### 5.24.3 The 60-opcode table

The byte count is the number of operand bytes a command consumes after its opcode, normally
fetched through `$A16B`. A handler that reads a byte with `$A3C6` directly, or loops, consumes
a variable number and is marked. `$3F` is a prefix: its second byte is read by the main loop on
the next pass, not by a handler (`$2F` with an operand of `$3F` consumes the same extra byte).

| Op | Handler | Bytes | Effect |
|---|---|---|---|
| `$00-$03` | `$A190` | 1 | switch the current job to stream `(opcode << 8) | byte`, then re-read (5.24.6) |
| `$04-$0F` | `$A176` | 1 | entry command, see 5.24.4 |
| `$10` | `$BEA3` | 0 | `$128C = 0`, `Y = $0000`, draw |
| `$11` | `$BEBD` | 0 | `$128C = 1`, `$128E = 0`, `Y = $2000`, draw |
| `$12` | `$C634` | 0 | toggles `$1600,Y` to `$FF` and calls `$DCF1` |
| `$13` | `$C666` | 1 | `$128E = 1`, `$1282 = byte`, draw |
| `$14` | `$C695` | 1 | flushes `$DD5B` `byte` times |
| `$15` | `$C6DB` | 0 | not read |
| `$16` | `$BE9B` | 0 | `$1296 = $28` |
| `$17` | `$B9A9` | 0 | `$1672 = 0`, `$1614,Y = 0`, `$BA7A` |
| `$18` | `$B91E` | 0 | `$CC20` |
| `$19` | `$B427` | 0 | branches on `$1615,Y` |
| `$1A` | `$A151` | 0 | restarts at `$A0D7` |
| `$1B` | `$B385` | 2 | pushes a job: 16-bit index, `INC $129B`, `$9FF7`, `$CCDE` |
| `$1C` | `$B86A` | 3 loop | script call loop, reads further bytes with `$A3C6` |
| `$1D` | `$B726` | 0 | decimal print through `$B7F0` |
| `$1E` | `$AF5A` | 1 | starts bank-`$1D` event script `byte` (`$DD7C` reads `$1D:8000+X`) |
| `$1F` | `$AF7B` | 2 | `$13:byte1 = byte2` (literal store into page `$13`) |
| `$20` | `$B059` | 2 loop | reads bytes until one is `>= 8`, then until `>= $0A` |
| `$21` | `$AFD4` | 1 | clamps `$160F,Y` against the operand |
| `$22` | `$AF8D` | 1 | `$1607,Y += byte + $121A` |
| `$23` | `$AF9A` | 0 | `$1608,Y -= 1`, `$160F,Y -= 1` |
| `$24` | `$AFAC` | 0 | `$1608,Y += 1`, `$160F,Y += 1` |
| `$25` | `$AFBE` | 0 | `$1607,Y -= 1` |
| `$26` | `$AFC9` | 0 | `$1607,Y += 1` |
| `$27` | `$ADE1` | 0 | redraw through `$801E`, `$C708`, `$CA0B` |
| `$28` | `$A65F` | 2 | map-unlock bit test, both operands |
| `$29` | `$A69B` | 2 | map-unlock bit write (`$C7BD`) |
| `$2A` | `$A6AA` | 1 | increment a map-unlock bit |
| `$2B` | `$A6C4` | 1 | decrement a map-unlock bit |
| `$2C` | `$A6DC` | 1 | `$CCDE`, then `$C7F2` |
| `$2D` | `$ADC8` | 1 | `$CC97`, then `$C7E9` |
| `$2E` | `$C5AF` | 0 | `$12E8 = 1` |
| `$2F` | `$C5A0` | 1 | `$12E9 = 1`; the operand goes to `$A443`, so an operand of `$3F` makes the next byte a kanji glyph (5.34) |
| `$30` | `$C58B` | 1 | `$1294 = byte & $0F`, `$1293 = byte >> 4` |
| `$31` | `$C578` | 1 | `$BEDC`, then `$129x` from `byte & $0F`, `$12F3 = 1` |
| `$32` | `$B6AD` | 0 | `$B773`, `$1E = 0`, `$CC46` |
| `$33` | `$B6C5` | 0 | `$B773`, `$1E = 0`, `$B6D1` |
| `$34` | `$B938` | 0 | `$B925`, then `$B947` on `$1614,Y` |
| `$35` | `$B9D1` | 0 | draw, then `$BA7A` |
| `$36` | `$B9DB` | 0 | stores `$1614,Y` through the `$12ED` pointer |
| `$37` | `$B9E6` | 0 | decrements `$12ED`, `$1672 = byte`, `$1614,Y = byte` |
| `$38` | `$BA36` | 1 | `$1614,Y = byte`, `$1672 = byte` |
| `$39` | `$B9F4` | 0 | `$12EF ^= 1` |
| `$3A` | `$A606` | 2 | map-unlock bit test, `AND` |
| `$3B` | `$A632` | 2 | map-unlock bit test, `ORA` |
| `$3C` | `$B990` | 0 | `$1672 = 0`, `$1614,Y = 0`, `$1685 = 1` |
| `$3D` | `$B8B7` | 2 | map-unlock test plus a computed range |
| `$3E` | `$ADD7` | 0 | `$1290 ^= $FF` |
| `$3F` | `$A443` | 2 | kanji prefix: `$A443` sets `$167F = 1`; the next byte is the 2x2-tile kanji glyph index (5.34) |
| `$40` | `$A227` | 1 + sub | sub-dispatch, see 5.24.5 |
| `$41` | `$B007` | 2 | `$A498`, `$A59A`, then `$161A/$161B` arithmetic |
| `$42` | `$A9C4` | 1 | `$12F2 = byte` |
| `$43` | `$A68C` | 0 | `$1686 ^= $0F`, `$DD5B` |
| `$44` | `$AE0F` | 0 | `$C708`, `$CA0B`, `$9FC1`, draw |
| `$45` | `$B203` | 0 | position math on `$1607/$1608`, then `$B279` |
| `$46` | `$C5E0` | 0 | reads `$1122`, `$DCF1`, `$800C` |
| `$47` | `$AF68` | 3 | `$23 = b1`, `$22 = b2`, `b3 -> STA ($22)`: literal store through a pointer |
| `$48` | `$AE03` | 0 | `$801E`, `$94D6` |
| `$49` | `$B2FB` | 2 | compares a 16-bit operand against `$121F/$1220` |
| `$4A` | `$B2BA` | 3 | walks a table at `$7E:xx`, writing through `$1C` |
| `$4B` | `$B2A5` | 0 | compares `$119D` against `$12F2` |

`$1A` is the only control opcode that ends a block early: it restarts the job at `$A0D7`.
`$3F` is not a stop. It is the kanji prefix, intercepted at `$A0B6-$A0B8` before the `$A1AB`
table and handed to `$A443`, which sets `$167F = 1` when the flag is clear; the next stream
byte is then drawn as a 2x2-tile kanji glyph (`$A50F` clears `$167F` again, 5.34). Bytes `$4C`
and above take the same `$A443` path without the prefix and draw as single tiles (`$A4B9`).
`$C5A0` (`$2F`) passes its operand to `$A443` too, so `$2F $3F` makes the following byte a
kanji glyph (`$2F $3F XX` is a 3-byte sequence). The `$3F` slot at `$A1AB` still points at
`$A223`, the shared no-op used by eleven `$40` subcommands, but the interpreter never reaches
it for `$3F`.

#### 5.24.4 Opcodes `$04-$0F`: the entry command

`$A172` splits on the opcode: below `$04` goes to `$A190`, `$04-$0F` are the entry command.

```text
A176  8D F1 15   STA $15F1      ; kind = opcode
A179  20 6B A1   JSR $A16B      ; packed map and entry index
A17C  8D F0 15   STA $15F0
A184  22 05 80 01 JSL $01:8005  ; -> BRL $01:BEAC
```

`$01:BEAC` sets `D = $1800`, copies DP `$0C` (`$180C`) to DP `$2E` (`$182E`), then loads
`$15F0` as a 16-bit word, swaps bytes with `XBA`, masks the low nibble and indexes the
16-word handler table at `$01:BE8C`:

```text
BEBB  AD F0 15   LDA $15F0      ; low byte = $15F0, high byte = $15F1
BEBE  EB         XBA            ; low byte becomes $15F1
BEBF  29 0F 00   AND #$000F
BEC2  0A         ASL A
BEC3  AA         TAX
BEC4  E2 20      SEP #$20
BEC6  FC 8C BE   JSR ($BE8C,X)
```

The index is therefore `$15F1 & 0F` - the high byte that `$A176` stored as the opcode -
not `$15F0 & 0F`. The `$A16B` operand byte in `$15F0` carries the destination map in its low
nibble and the entry index in its high nibble:

| `$15F1 & 0F` | Handler | `$15F1 & 0F` | Handler |
|---|---|---|---|
| 0-3 | `$C0C4` | 9, 10, 12 | `$C0FF` |
| 4 | `$BEF7` | 11 | `$C0AA` |
| 5-8 | `$BAD6` | 13 | `$BECC` |
| | | 14 | `$C11A` |
| | | 15 | `$BEFC` |

`$BEC9` is only the return tail (`PLD; PLB; RTL`); each handler ends on its own. Handler
`$BECC` (index 13) clears `$15F2`, calls `$00:982D` (slot 15, `$93E9` -> `JSR $E612`), then
tests `$15F2` at `$BEEC`: if it is nonzero the handler returns without clearing `$F6`. The
bank-1 loop at `$8144`/`$8149` copies `$18F0` to `$15F0` once and then re-enters `$01:BEAC`
while `$F6` is nonzero, which is how a selected map record's parameter/kind word reaches this
table.

The kind in `$15F1` is not write-only. It is stored at `$A176`, `$E82C` and `$E863`, and it
is read as the high byte of every 16-bit load of `$15F0`: `$01:BEAC` and
`$01:C0FF`/`$C12A` use `AND #$FF00; XBA`, while `$01:C0C4` loads the whole word with
`LDX $15F0` to form `(kind << 8) | parameter`.

#### 5.24.5 The `$40` sub-table

`$A227` consumes one byte, doubles it, and jumps through `$A238`, which holds 122 words. There
are 109 distinct handlers; `$08-$0F`, `$20`, `$53` and `$5A` share the bare `PLX; JMP $A0D2`
no-op at `$A223`, and `$21`/`$22` share `$A9CD`. Every handler is listed below. The `Ops`
column is the operand bytes fetched with `$A16B`; a handler that reads more through `$A3C6` or
loops is marked. `Y` throughout is the job byte offset times eight, so `$1600,Y` is the
current object's record.

| Sub | Handler | Ops | Effect |
|---|---|---|---|
| `$00` `$02` | `$CB7B` | 0 | opens a text context: `$12DE = $3E`, `$126C/$126D = $1D:10`, `$126C -> $161A,Y` |
| `$01` `$03` | `$CB5F` | 0 | same family at offset `$53`, `$12DE = $08` |
| `$04` | `$CB48` | 0 | `$12DF = $B925($1614,Y)`, `$BDBD`, then `$1613,Y ^= $80` |
| `$05` | `$C91D` | 0 | if `$120F = 0`: `$C95C`, `$94D6`, `$94F5`, `$CA0B`, `$DD5B`, `$2100 = $0F`, `$12E4 = 0` (fade in) |
| `$06` | `$C915` | 0 | `$128F = $FF` |
| `$07` | `$C8BB` | 4 | four `$166E-$1671` stores from the operands, then `$9DAB` |
| `$08-$0F` `$20` | `$A223` | 0 | no-op |
| `$10` | `$CE57` | 0 | `$127A = $CCDE($12F2)`, `$163E = $7A`, `$166C = 1` |
| `$11` | `$C89D` | 1 | `JSR $8012` (bank-0 slot 6) with the byte |
| `$12` | `$C8AB` | 1 | same call, result to `$12F7` |
| `$13` | `$D579` | 0 | `$16B7 = $C0`, `$127A`, `$12F9 = 0`, `$166C = 1`, `$163E` from `$126C/$126D` |
| `$14` | `$C8E3` | 3 | `$166C = 2`, `$1605/$1606,Y = $1F`, `$1613,Y = 0`, `$1607,Y = 1` |
| `$15` | `$C8DC` | 0 | `$166C = 0` |
| `$16` | `$C86D` | 1 | `$163E = $CCDE($12F2)`, `$1C += $26`, `$5185` |
| `$17` | `$C82F` | 1 | `JSR $A16B`, then `JSR $E5D5`: unconditional map change |
| `$18` | `$C83D` | 0 | screen off, `$2100 = $80`, `$4200 = 0`, `$CA20`, `$801E`, `$EE13`, screen on |
| `$19` | `$B44F` | 1 | searches the 16-bit table at `$0045` for the operand, counting in `$1222` |
| `$1A` | `$B9BB` | 0 | `$19 = 0`, draw, `$1672 = 0`, `$1614,Y = 0`, `$BA7A` |
| `$1B` | `$B59B` | 0 | branches on `$1615,Y` (`$FE`, `0`, `1`, `2`, `3`) |
| `$1C` | `$B594` | 0 | `JSR $B613` |
| `$1D` | `$B54E` | 1 | `$1682/$1683 = 0`, `$1684 ^= 2`, then `$B5DA` |
| `$1E` | `$B4DC` | 2 | `$38/$39` from the operands, `$3A = 0`, `$C7F2` |
| `$1F` | `$AD66` | 1 | `$69 = $1213/$1214 + $45 + byte`, reads `($69)` |
| `$21` `$22` | `$A9CD` | 1 | `$69 = $45 + $1C + byte`, then `$A948` |
| `$23` | `$AB31` | 0 | `$129A = $1607,Y`, `$38 = $CCDE($12F2)`, `$C7F2` |
| `$24` | `$AD3A` | 0 | `$1C += $0E`, `$1E = 0`, `$B6D1`, conditional `$A443` |
| `$25` | `$C566` | 2 | packs a nibble: `$12F2 = (($12F2 & $0F) | b1 << 4)`, or the low form, then `$12F3 = 1` |
| `$26` | `$C227` | 0 | `$12F4 = 1`, `$C235`, `$C038` |
| `$27` | `$BFD8` | 0 | reads `$7F:2B50 + $1614,Y` and sets bit 15 of `$1687,X` |
| `$28` | `$C0D2` | 0 | copies `$1687` bytes down, `$C0F2` loop |
| `$29` | `$B3CD` | 0 | branches on `$1615,Y` |
| `$2A` | `$C0B0` | 0 | copies `$1687-$168C` (six character positions) into `$1000-$1005` |
| `$2B` | `$C0C7` | 0 | `$12F4 = 1`, `$BF36` |
| `$2C` | `$A70D` | 0 | copies `$FF` over `$7F:54xx`, `$7F:2B50 -> $7F:5400` |
| `$2D` | `$A725` | 0 | the reverse copy, `$7F:5400 -> $7F:2B50` |
| `$2E` | `$B412` | 0 | branches on `$12F7` bit 7 |
| `$2F` | `$B817` | 2 | decimal print: repeated `$B7D8` with `$1F = 10000/1000/100/10`, writes `$12CE` |
| `$30` | `$D1A8` | 0 | saves `$7A`, `PHD`/`PHB`, `JSL $02:8040`, `$16B7 = $80`, clears `$1255-$1258` |
| `$31` | `$AA5B` | 2 | `$AA C2`, `$DD5B`, then polls `$8009` and `$800C` for a key |
| `$32` | `$A9FE` | 2 | the same poll with the result left in `$1255` |
| `$33` | `$C549` | 4 | `$48`, `$68EB`, `$16DC = 0`, `$953D`, `$BEDC` |
| `$34` | `$C245` | 2 | HDMA setup through `$2121/$2122`, five transfers |
| `$35` | `$C941` | 0 | wait loop on `$120F`, then `$C95C`, `$94D6`, `$CA0B`, `$0F -> $2100` |
| `$36` | `$AB8F` | 1 | `$38 = $EFC0 + byte * 8`, `$3A = $1C`, `$C7F2` |
| `$37` | `$AB52` | 1 | `$1C += $12`, reads a nibble from `($1C)`, adds `$12` |
| `$38` | `$AB6D` | 1 | `$1C += $12`, reads the high nibble, adds `$08` |
| `$39` | `$ABB4` | 0 | `$1C += $0B`, picks `$40` or `$48` from `($1C)` |
| `$3A` | `$ABE7` | 0 | `$1C += $0B`, picks `$50` or `$58` |
| `$3B` | `$AC1A` | 0 | `$1C += $0A`, `($1C) * 8 + $60` |
| `$3C` | `$AD0B` | 0 | branches on `$1615,Y`, `$1C += $0B`, `$DCC0` |
| `$3D` | `$AC4D` | 0 | `$1C += $12`, `$1614,Y & $0F` |
| `$3E` | `$AC7A` | 0 | `$1C += $12`, `$1614,Y << 4` |
| `$3F` | `$ACA8` | 0 | `$1C += $0B`, `$1614,Y >> 3 & $40` |
| `$40` | `$ACE1` | 0 | `$1C += $0B`, `($1C) >> 4 & $04` |
| `$41` | `$C292` | 0 | `$120F = 0` |
| `$42` | `$B4BC` | 1 | `$38 = $13:0000 + byte * 2`, `$3A = $1C`, `$C7E9` |
| `$43` | `$B542` | 0 | `$1684 ^= 1`: flips the ROM/WRAM pointer source |
| `$44` | `$C500` | 0 | reads `$70:000B` and `$70:0008`, sets `$16DC` |
| `$45` | `$C3F2` | 0 | rebuilds all 23 records at `$0300` via `$C412`; measured in 5.24.8 |
| `$46` | `$C378` | 1 | inserts one ordering entry at `$1000`, increments `$119D`; measured in 5.24.8 |
| `$47` | `$C2CB` | 1 | removes one entry: `$1005 = 0`, block move closes the gap; measured in 5.24.8 |
| `$48` | `$AEBE` | 0 | writes `$1373/$1374/$1376/$1300` from the `$1619,Y` page record; measured in 5.24.8 |
| `$49` | `$AF3C` | 0 | if `$1684 & 4`: clears it, `$1614,Y -> $1375` |
| `$4A` | `$AE26` | 0 | `$1C = ($1614 & 7) + 1`, reads `$41`, `$1F/$20` |
| `$4B` | `$B861` | 3 | draw, then `$129B = 0`: returns execution to job 0 |
| `$4C` | `$BFB1` | 0 | scans ten bytes at `$1C` for a `$3A`, then `$DD34` |
| `$4D` | `$BFA7` | 1 | `$16B8 = byte` |
| `$4E` | `$C680` | 1 | `$16BC = byte` |
| `$4F` | `$C68B` | 0 | `$16BC = 0` |
| `$50` | `$C283` | 0 | `$1C = $94:BA`, `$1D = $94:BB` |
| `$51` | `$A87F` | 0 | `$1C = $53 + $1C`, loops on `($1C)` until `$FF` |
| `$52` | `$A8AE` | 0 | `$A8DA`, `$1639 = $FF`, `$163C/$163D = $1C`, `$161C -> ...` |
| `$53` | `$A223` | 0 | no-op |
| `$54` | `$A86D` | 0 | `$1C = $161C`, `$1D = $161D`, writes `$FF` through `$1C/1D` |
| `$55` | `$A767` | 0 | `$1300 = $12F2`, `$1C = $45 + $1C + $1614 * 2`, loop on `$FF` |
| `$56` | `$A7F2` | 0 | as `$55` but from `$1614` absolute |
| `$57` | `$C692` | 1 | `JSR $A334`, `$CCDA`, then `$DD5B` byte times |
| `$58` | `$B77E` | 0 | `$129A = $1607,Y`, `$B773`, reads through `$1C` |
| `$59` | `$B3A1` | 0 | if `$16BE != 0`: `$12F2`, `$1C`, tests bit `$40` of `($1C)+$0D` |
| `$5A` | `$A223` | 0 | no-op |
| `$5B` | `$BA4E` | 0 | `$B773`, `$1614,Y = ($1C)`, `$1672 = same` |
| `$5C` | `$BA5D` | 0 | `$B773`, `($1C) = $1614,Y` |
| `$5D` | `$BA69` | 0 | `$1700 = $11A2 + $84`, `$04:8004`: sound request |
| `$5E` | `$D15B` | 0 | `$12F8 = 1`, `$166C = 1`, `$DA75`, `$12F8 = 0` |
| `$5F` | `$A9B2` | 0 | `$16BF = $12F2` |
| `$60` | `$A9BB` | 0 | `$12F2 = $16BF` |
| `$61` | `$C6B9` | 0 | `$12E4 = 0`, `$801E`, `$94D6`, `$94F5` |
| `$62` | `$C6B0` | 0 | `$2100 = 0`: screen off |
| `$63` | `$BA43` | 1 | `$7E:A300 = byte` |
| `$64` | `$B3E6` | 0 | `$1C += $0B`, tests bit `$20` of `($1C)` |
| `$65` | `$B3FC` | 0 | `$1C += $0B`, tests bit `$10` of `($1C)` |
| `$66` | `$AB0C` | 0 | `$129A = $1607,Y`, `$38 = $ED40 + $11A3 * 8`, `$3A = $1C`, `$C7F2` |
| `$67` | `$AAF5` | 0 | `$1700 = $01`, `$1702 = $0F`, `$1703 = $4F`, `$04:8004` |
| `$68` | `$B525` | 3 | `$38/$39` from two bytes, `$3A = 0`, `$129A = $1607,Y`, `$C7F9` |
| `$69` | `$C2BD` | 2 | `$CCDE($12F2)`, `$1C` search in `$000A` |
| `$6A` | `$C299` | 0 | clears `$0071-$0074` every `$80` bytes to `$0300` |
| `$6B` | `$C6CD` | 0 | `$12E4 = 0`, `$801E` |
| `$6C` | `$B6B9` | 0 | `$B773`, `$1E = 0`, `$CC79` |
| `$6D` | `$B4F1` | 0 | builds a name at `$12CE` from `$FF88`, `$20` and `$3A` translated |
| `$6E` | `$C5BE` | 0 | draw, `JSL $00:800C`, `$17 = $3C`, `JSL $01:8008`, waits on `$800C` bit 4 |
| `$6F` | `$A32C` | 0 | `JML $03:800C` |
| `$70` | `$A330` | 0 | `JML $03:800F` |
| `$71` | `$AA17` | 0 | `$1255 = $1122`; `$AA C2`, `$DD5B`, polls `$8009`/`$800C` |
| `$72` | `$D56F` | 0 | `$16D3/$16D4 = 0` |
| `$73` | `$ADAB` | 1 | `$A920`, `$38 = $E340 + result`, `$3A = $1C`, `$C7E9` |
| `$74` | `$A704` | 0 | `$16D5 = $10` |
| `$75` | `$A7C5` | 0 | as `$56`, `$22/$23` variant |
| `$76` | `$A6FD` | 0 | `$16D5 = 0` |
| `$77` | `$B9FE` | 1 | `$1614,Y -> ($1C)` through `$CCDE` |
| `$78` | `$BA15` | 1 | reads `($1C)` into `$1614,Y` with a clamp |
| `$79` | `$B3AB` | 0 | `$1C += $0D`, tests bit `$40` of `($1C)` |

The families are visible in the addresses: `$ABxx` and `$ACxx` are the object-attribute
readers, `$B4xx-$BAxx` the object record and message helpers, `$C2xx-$C5xx` the text and menu
handlers, `$C8xx-$CBxx` the scene and fade handlers, and `$D1xx-$D5xx` the bank-3 dispatch.
Entries marked with `($1C)` compute a pointer first, so their operand count is zero but they
read table bytes indirectly.

What is still open: the effects above are read from the instruction stream, not proven in a
live run, and about a third of them only name the RAM they touch rather than what the screen
does. A Japanese sub-command list, if one of the saved pages has it, would settle those in one
pass.

The handler is `$C82F`, not `$C830`; `$C830` is the `JSR $A16B` itself:

```text
C82F  FA        PLX
C830  20 6B A1  JSR $A16B   ; map
C833  DA        PHX
C834  5A        PHY
C835  20 D5 E5  JSR $E5D5   ; MapScreen_Load
C838  7A        PLY
C839  FA        PLX
C83A  4C D2 A0  JMP $A0D2
```

`$E5D5` masks the operand with `#$0F` and never writes `$36`, so `$40 $17` is a map change
with no label resolution. It cannot select a town.

#### 5.24.6 The stream switch and a live fixture

`$A190` is not a pointer builder. It reads one byte and moves the current job to another
stream:

```text
A190 5A        PHY
A191 48        PHA            ; opcode $00-$03
A192 20 34 A3  JSR $A334      ; draw
A195 20 6B A1  JSR $A16B      ; one operand
A198 85 1F     STA $1F
A19A 68        PLA
A19B 85 20     STA $20        ; index = opcode << 8 | operand
A19D 9B        TXY
A19E A6 1F     LDX $1F
A1A0 06 1F     ASL $1F
A1A2 26 20     ROL $20
A1A4 20 1A A0  JSR $A01A      ; fill job slot Y from table entry X
A1A7 7A        PLY
A1A8 4C A5 A0  JMP $A0A5      ; read at the new pointer
```

So `$00-$03 nn` replaces the current job with stream `(opcode << 8) | nn`; the four opcodes
cover the four 256-entry pages of the `$1C:A620` table. That table is two bytes per index and
entry *i* ends where entry *i+1* starts, so 5.24.9 is the corrected census of all 1024 entries.

A live JP field state (`work/artifacts/rs1-jp-field-quiet-20261212.mss`) gives the table at
`$7E:1290`. `$129B` is the current job, and the four slots run from `$129C`:

```text
1290: 00 58 A2 05 08 00 20 00 20 00 00 00 71 F3 00 74
12A0: F3 00 00 00 72 FE 00 89 FE 00 00 00 47 F7 00 57
12B0: F7 00 00 00 55 F3 00 55 F3 00 00 00 00 00 00 00
```

| Job | Pointer | Limit | Bytes | Stream |
|---|---|---|---|---|
| 0 | `$00:F371` | `$F374` | 3 | `49 02 6E`: one command, a compare against `$6E02` |
| 1 | `$00:FE72` | `$FE89` | 23 | opens `4B 00 35`, a switch into stream `$0035`; the rest of that span is not this job's code |
| 2 | `$00:F747` | `$F757` | 16 | `1A 00 40 25 01 22 02 18 40 23 10 22 04 40 24 2E` |
| 3 | `$00:F355` | `$F355` | 0 | empty |

The table is live, not static: across this session job 0 moved from `$00:F371` to `$1A:E537`
with a one-byte limit at `$E538`, which is the ROM-table path loading a new slot mid-scene.
That switch is the direct evidence that the pointer pair is what the machine follows.

Two cautions about using these as decoder fixtures. A switch replaces the job's own pointer, so
everything after a switch in the same span is unreachable and must not be decoded. That rules
out jobs 1 and 2 as fixtures: job 1 opens with `4B` then `00 35`, and job 2 opens with `1A`
then `00 40`, so both leave their span within three or four bytes even though a width-based
walk reaches the limit. Job 0 is the sound fixture - `49 02 6E` is a single command whose
three bytes land exactly on `$F374` - and entry 0 at `$1A:8000` now decodes all 37 of its
bytes to the limit under the text-aware rules (commands, kanji prefixes and single-tile
glyphs), so it serves as the static fixture too.

#### 5.24.7 Debug-menu implications

The two mechanisms are distinct and a debug menu needs both:

- A safe warp is the entry command: set `$15F1 = kind`, `$15F0 = map | index << 4`, then
  `JSL $01:8005`, or call `$E612` directly with the packed byte. This runs the map's own
  handler and the label resolution, so the destination is a real entrance.
- A bare map change is `$40 $17 nn` or `$E5D5(nn)`, which reloads tiles, palette and labels
  but leaves `$36` alone. This is the cutscene teleport, not a visit.
- Writing `$1681` alone changes nothing visible. That is the viewer's behaviour, reproduced.

Because the destination is a label index rather than a coordinate, a warp table cannot list
arrival coordinates from the record. The coordinates come from the map's own entry handler and
the map-cell path, which is still the open mapping-debt item.

#### 5.24.8 `$45`-`$48` measured in a live scene

None of these four runs while a field is idle. Over 180 frames in
`work/artifacts/rs1-jp-field-quiet-20261212.mss` they produced zero executions and zero writes to
`$0300-$0E7F`. There is also no `JSR` or `JSL` to any of the four anywhere in the ROM, so the
`$A238` dispatch is the only route: they are script-issued, not engine-issued. A script search
turned up `$40 47` in two candidate streams and no `$40 45`, `$40 46` or `$40 48` at all, but
that pool is mixed text and command bytes, so it is not a reliable usage census.

The effects below were measured by pointing the live CPU at each handler in that same field
state (frame 27857) and reading the write breakpoints and the before/after dumps. The trigger
is synthetic; the executed code, the inputs and the resulting RAM are the real ones.

##### `$45` = rebuild all 23 records at `$0300`

`$C3F2` loops index 0..`$16`, calling `$C412` with A = index and Y = `$0300 + index*$80`. `$C412`
fills a `$80`-byte record from two ROM tables (`$1C:E140`, 8 bytes per id, and `$1E:A208`,
64 bytes per id):

| Record | Source |
|---|---|
| +`$00`..+`$07` | `$1C:E140 + index*8` |
| +`$08`/+`$09` | 0 |
| +`$0A` | index (the record id) |
| +`$0B` | `$1E:A208 + index*64` |
| +`$0C`/+`$0D` | 0 |
| +`$0E`..+`$11` | the word at `$1E:A209 + index*64`, stored twice |
| +`$12`..+`$1D` | 12 bytes from `$1E:A20B` |
| +`$1E`..+`$25` | 8 bytes from `$1E:A20F` |
| +`$26`..+`$2F`, +`$30`..+`$39` | the same 10 bytes from `$1E:A217`, duplicated |
| +`$3A`..+`$43` | 10 bytes from `$1E:A221` |
| +`$44`..+`$58` | 21 bytes from `$1E:A22B` |
| +`$59`..+`$62` | `FF 00` five times |
| +`$63`, +`$64`..+`$6B` | `$1E:A240` byte, then the 8 bytes from that address |
| +`$6C`..+`$7F` | never written |

Measured: 1,506 writes into `$0300-$0E7F`, every one from a PC inside `$C412`. After the call
all 23 records match that table byte for byte (2,484 bytes compared, 23 of 23).

Two consequences for anything that reads the table. The last `$14` bytes of each record are
never written, so they keep whatever was there before `$45` ran. And the duplicated
+`$26`..+`$39` pair plus the cleared +`$59`..+`$62` are the magic-level and weapon areas of a
character record, so this table is a character template roster, not a battle participant list.

##### `$48` = write the page state for one object

The first test is inverted from a naive reading: `LDA $1615,Y; BNE $AF32` means a non-zero
`$1615` is the skip path. A probe with `$1615 = $FF` wrote nothing at all. With `$1615 = 0`:

```text
$1619,Y -> $D00D -> X = id * 12        (12-byte records at $1D:D900)
$1D:D900,X & $40 must be set, or the handler jumps to $B386 instead
$1373 = $1619,Y
$1374 = 0
$1376 = ($161C,Y - $161A,Y) >> 1       (8-bit store, high byte discarded)
$1300 = $80 if $161B,Y == $10, else (($161A,Y & $0380) << 1) >> 8
```

Both `$1300` branches measured live with `$1615 = 0`, `$1619 = $40`, `$161C = $0220`:

| `$161A` | `$161B` | `$1373` | `$1374` | `$1376` | `$1300` | writer PC |
|---|---|---|---|---|---|---|
| `$0180` | `$01` | `$40` | `$00` | `$50` | `$03` | `$AEDA`, `$AEDD`, `$AEEC`, `$AF09` |
| `$1080` | `$10` | `$40` | `$00` | `$D0` | `$80` | `$AEDA`, `$AEDD`, `$AEEC`, `$AEF8` |

`$D00D` multiplies the id by 12 (`ASL`, `ASL`, twice more, `ADC`). Only ids 64-86 of the 128
records at `$1D:D900-$1D:DEFF` carry the `$40` bit (5.34 corrects the earlier 149-record
estimate), so `$1619` has to be one of those for the body to run at all. `$1375` is never
written.

##### `$46` = insert one entry into the ordering list

`$C378` takes one operand, calls `$CCDE($119D)` for the slot, and branches:

- operand `>= $17`: `$C412(operand - $17)` rebuilds that character-table record into the slot
- operand `< $17`: `$CCDE(operand)` forms `operand * $80` and `MVN` copies 128 bytes from
  `$0300 + operand*$80` to the slot at `$119D * $80`

It then walks the 9-byte ordering table at `$C3E9` (`00 03 06 01 04 07 02 05 08`) against
`$1000,X`, stores the first entry that is not already there at `$1000 + ($119D & $0F)`, and
increments `$119D`.

The walk restarts at `$C3B1`, not `$C3B6`: the `BNE` at `$C3CB` is `D0 E4`, which lands on
`$C3B1` (`LDA $119D`) and reloads `$1D` with the live count on every pass. `$1C` starts at 9
and decrements once per matched table entry, so it is a cursor over `$C3E9`; `$1D` bounds how
many list entries each pass may compare. The result is that the first value in
`00 03 06 01 04 07 02 05 08` that is not already somewhere in `$1000-$1005` is what gets
stored.

Measured with `DBR = $00`, `$119D = 4`, `$1000-$1005 = 00 03 06 01 00 00`, and operand 3 (read
from the ROM byte at `$00:C3EA`): 209 write callbacks, all inside `$0000-$1FFF`.

| Site | Bytes | What it did |
|---|---|---|
| `$C3A4` | 128 | `MVN` copied template record 3 (`$0480`) over slot 4 (`$0200`); `$020A` landed as `03` |
| `$C3DE` | 1 | `STA $1000,X` with X = 4 wrote `$04` to `$7E:1004` |
| `$C3E1` | 1 | `INC $119D` took the count 4 -> 5 |

The walk consumed `$00`, `$03` and `$06` (all already present), then `$01` (also present), and
stopped on `$04` at `$C3ED` with X = `$119D & $0F` = 4, so `$1000-$1005` became
`00 03 06 01 04 00`.

The earlier pass reported this store going to ROM space with `DBR = $30`. That cannot happen:
`$A3C6` ends with `LDA #$00; PHA; PLB`, so the operand fetch leaves `DBR = $00` before any
handler body runs. Every handler that reads an operand executes its absolute stores in bank 0,
which is the WRAM mirror `$7E:0000-$7E:1FFF`.

##### `$47` = remove one entry

`$C2CB` takes one operand and scans `$000A,X` with X stepping by `$80`, for `$119D` records. The
base is `$0000`, not `$0300`: record *n* of the `$45` table sits at `$0300 + n*$80`, which this
scan only reaches at iteration *n + 6*. On a hit it:

- if the found position is `< 5`, shifts `$1000+X = $1000+X+1` for X from the position to 4
- in both cases `STZ $1005`, so the six-entry list is truncated either way and only the shift
  loop is conditional
- then reads `$000A,X`; if that is `< $17` it calls `$CCDE` and `MVN`s 128 bytes from the found
  party record to `$0300 + id*$80`, writing the outgoing member back over its own template
- unless the position is exactly 5, compacts the records above the hole: `MVN`s
  `$0300 - (position+1)*$80` bytes from `$80*(position+1)` down to `$80*position`
- clears `$0280`, shifts `$0280-$02FE` to `$0281-$02FF`, stamps `$028D = $80`, and decrements
  `$119D`

The position is compared against 5 because the list at `$1000-$1005` is six entries long.

Measured with `DBR = $00`, `$119D = 4`, and operand 0 (the id at `$000A`): 913 write
callbacks, all inside `$0000-$13FF`. Stack pushes at `$1E00-$1FFF` were outside the logged
range, and the write log's PC column is the address of the next instruction, so each row maps
to the site that is one instruction earlier.

| Site | Bytes | What it did |
|---|---|---|
| `$C308` | 5 | shifted the list: `$1001-$1005` to `$1000-$1004`, giving `03 06 01 00 00` |
| `$C311` | 1 | `STZ $1005` |
| `$C32D` | 128 | `MVN` copied party record 0 (`$0000`) over template 0 (`$0300`), so `$0300` became `8A` |
| `$C34C` | 640 | `MVN` shifted `$0080-$02FF` down to `$0000-$027F`; `$0000` became `6F` (old `$0080`) and `$0080` became `A6` (old `$0100`) |
| `$C356` | 1 | `STA $0280 = 0` |
| `$C365` | 127 | `MVN` shifted `$0280-$02FE` up to `$0281-$02FF` |
| `$C36D` | 1 | `STA $028D = $80` |
| `$C370` | 1 | `DEC $119D` took the count 4 -> 3 |

The order matters. The 128-byte `MVN` at `$C32D` runs before the compaction, and it copies
from the found party record to `$0300 + id*$80`, so a removal writes the outgoing member back
over its own template slot. The compaction then shifts `$0300 - (position+1)*$80` bytes, which
is `$0280` at position 0 and shrinks by `$80` per position. The `$0280` buffer is record 5 of
the same `$0000-$02FF` area: it is zeroed at +`$00`, shifted one byte, and stamped `$80` at
+`$0D`.

That length has no floor. Positions 0-5 give `$0280`, `$0200`, `$0180`, `$0100`, `$0080` and
the skipped 0, but position 6 or higher makes `$0300 - (position+1)*$80` negative, and the
16-bit wrap turns it into a near-`$10000` copy. The scan itself runs over `$119D` records, so
the routine is only self-consistent while `$119D <= 6` - which is the live case here (`$119D =
4`) and the reason the earlier `$119D = 23` probe was not a usable test of the compaction.

##### What this leaves open

- All four are now proven end to end: `$45` and `$48` in the earlier pass, `$46` and `$47` with
  `DBR = $00` and a full per-byte write log.
- The real script contexts are in 5.24.9. `$45` and `$48` have none, `$46` and `$47` have
  twelve entry-block hits across ten entries and sixty-seven across the whole pool.

#### 5.24.9 The command pool, decoded

The census 5.24.8 asked for. `$A01A` builds a job from a table entry, and its bytes settle three
things that earlier readings only approximated:

```text
A01B  AF 1E A6 1C  LDA $1CA61E     ; the split, not a table base
A01F  85 1C        STA $1C
A021  AF 1F A6 1C  LDA $1CA61F
A025  85 1D        STA $1D
A027  A6 1F        LDX $1F          ; index * 2
A029  AD 84 16     LDA $1684
A02C  29 01        AND #$01
A02E  D0 41        BNE $A071        ; bit 0 set -> the WRAM table
A030  BF 20 A6 1C  LDA $1CA620,X    ; start
A034  85 22        STA $22
A036  BF 21 A6 1C  LDA $1CA621,X
A03A  85 23        STA $23
A03C  FA           PLX              ; X = the index again
A03D  A9 1A        LDA #$1A
A03F  E4 1C        CPX $1C
A041  90 04        BCC $A047
A043  1A           INC A
A044  1A           INC A            ; index >= $036A -> base $1C
A045  80 05        BRA $A04C
A047  A6 22        LDX $22
A049  10 01        BPL $A04C
A04B  1A           INC A            ; start bit 15 -> bank + 1
A04C  99 9E 12     STA $129E,Y      ; job bank
A04F  A9 80        LDA #$80
A051  04 23        TSB $23          ; start |= $8000
A053  A5 22        LDA $22
A055  99 9C 12     STA $129C,Y      ; job pointer
A058  A5 23        LDA $23
A05A  99 9D 12     STA $129D,Y
A05D  A6 1F        LDX $1F
A05F  BF 22 A6 1C  LDA $1CA622,X    ; limit = the NEXT entry's start
A063  99 9F 12     STA $129F,Y
A066  BF 23 A6 1C  LDA $1CA623,X
A06A  09 80        ORA #$80
A06C  99 A0 12     STA $12A0,Y
```

- The table is two bytes per index at `$1C:A620`, not four. There is no limit column: `$A05F`
  reads `$1CA622,X`, the next entry's start. The 1024 entries are one contiguous boundary
  list, and entry *i* ends where entry *i+1* begins. 5.24.1's "four bytes per index" and
  5.24.6's "57 of 73" both came from reading it as [start, limit] pairs; the table spans
  `$A620-$AE21` and the last limit is `$8000`.
- `$1CA61E` holds `$036A` and `$A03F` compares it with X. Entries 0-873 therefore live in the
  `$1A`/`$1B` pair and 874-1023 in `$1C`. The split is forced by the table itself: index 874 is
  the one place where the raw pointer steps backward, so a single 32 KB pair cannot hold the
  chain, and with the split every step is monotonic. Bit 15 of the raw pointer picks the odd
  bank of the pair, so the pool is `$1A`, `$1B`, `$1C`.
- Both callers pass the same 16-bit index in X. `$9FF7` - used by `$9F47` and by `$1B` -
  passes the index directly. `$A190`, the switch, does not hand over the one-byte operand:
  `$A195` reads the operand and `$A198` stores it at `$1F`, `$A19A` pulls the opcode and
  `$A19B` stores it at `$20`, then `$A19E LDX $1F` loads the word `(opcode << 8) | operand`
  into X before `JSR $A01A`. `PLX` at `$A03C` restores
  the index, so `CPX $1C` compares the full index against `$036A` on both paths and the
  decoder's `index >= $036A` rule is the one the ROM uses.
- A live read settles it. In the `rs1-jp-field-quiet` state, with job 0 pointed at a WRAM
  stream and `$A190` entered with A = the opcode, X = Y = job*8 and D = `$1200`, stopping at
  `$A04F` (one instruction after the `STA $129E,Y` at `$A04C`) gives:

| Switch | Operand | A at `$A04F` | X at `$A04F` | `$129E` | Job slot after `$A06C` |
|---|---|---|---|---|---|
| index `$0001` | `$00 $01` | `$1A` | `$0025` | `$1A` | ptr `$8025`, bank `$1A`, limit `$83B9` |
| index `$0369` | `$03 $69` | `$1B` | `$FFEC` | `$1B` | ptr `$FFEC`, bank `$1B`, limit `$81A0` |
| index `$036A` | `$03 $6A` | `$1C` | `$036A` | `$1C` | ptr `$81A0`, bank `$1C`, limit `$81AD` |

  The X column shows the branch: below the split the handler overwrites X with the raw
  pointer (`$A047 LDX $22`) to test its bit 15, while at and above the split X still holds
  the index. Entry `$0369` is the last low entry and its span wraps from `$1B:FFEC` through
  `$1B:FFFF` into `$1C:8000-$1C:819F`, which is where entry `$036A` starts. The census:

| Measure | Value |
|---|---|
| Entries | 1024, of which 4 are empty (`start >= limit`) |
| Non-empty spans | 1020: `$1A` 407, `$1B` 464, `$1C` 149 |
| Entry-point walks | 23903 commands; 436 reach the exact limit, 39 switch exactly, 2 restart exactly |
| Early ends | 535 switches that land before the limit |
| Decode failures | 8 entry walks run past the limit; across all blocks 34 spans overran and 5 end on an unknown `$40` subcommand |
| Blocks | 2578 when the bytes after a control transfer are walked too; 39 spans end in an unresolved block |
| `$40` at entry points | 181 commands across 20 distinct subs |
| `$40` across all blocks | 409 commands across 38 subs |
| `$1E` commands | 257 across all blocks, 105 of them at entry blocks |
| Text tokens | 41653 single-tile glyphs, 1787 kanji prefixes; 4862 runs (1724 resolved, 3138 unresolved; 43440 tokens, 45227 bytes) |

A span can hold more than one command-aligned block: a switch replaces the job pointer, so the
remaining bytes are not executed by that job, but they are still authored code (entry 3 carries
a second insert block at `$84D2` that the entry itself never reaches). 576 of the 1020 entries
leave their span before it ends, so the entry-point count is the honest one for "which script
runs this" and the block count is the honest one for "how much roster editing exists".

The `$3F` kanji prefix is why the text-aware totals replace the earlier stop-at-`$3F` census:
`$3F` and the following kanji index are one two-byte token, bytes `$4C` and above are one-byte
glyph tokens, and `$2F $3F XX` is a three-byte sequence, so no text byte splits a block. The
4862 runs are the inline dialogue; each run is decoded through the canonical `rs1-kana-kanji`
charset and is resolved when every glyph has a known character (5.34).

##### The twelve entry-point roster edits

| Entry | Address | Command | Operand |
|---|---|---|---|
| 1 | `$1A:$802E` | `$40 47` | `$08` |
| 1 | `$1A:$8031` | `$40 47` | `$1D` |
| 1 | `$1A:$8034` | `$40 47` | `$1E` |
| 3 | `$1A:$84C1` | `$40 46` | `$05` |
| 66 | `$1A:$95A0` | `$40 46` | `$07` |
| 525 | `$1B:$8EBE` | `$40 46` | `$00` |
| 533 | `$1B:$90E5` | `$40 46` | `$01` |
| 556 | `$1B:$97D8` | `$40 47` | `$0D` |
| 579 | `$1B:$A080` | `$40 46` | `$06` |
| 635 | `$1B:$B912` | `$40 46` | `$0B` |
| 661 | `$1B:$C08A` | `$40 46` | `$33` |
| 845 | `$1B:$FBDE` | `$40 46` | `$08` |

Nine of the ten entries are named by a pool edge. Walking switch and `$1B` edges over all 2578
blocks gives 2137 edges (1698 switches, 439 pushes) into 576 of the 1024 indices (579 distinct
values if three out-of-range values from 10 `$1B` operands are counted; see "The 37 switches into
bank $1C" below), and nine of the ten sit inside that set:

| Entry | What names it |
|---|---|
| 1 | one switch, from entry 841 at `$1B:$FA52` |
| 3 | `$1B` pushes from 551 at `$1B:$963F` and from 801 at `$1B:$EB29` |
| 66 | one switch, from entry 651 at `$1B:$BF34` |
| 525 | three switches, from 513 at `$1B:$8B8F`, 524 at `$1B:$8E81` and `$1B:$8EA4` |
| 533 | three switches, from 140 at `$1A:$B88C`, 514 at `$1B:$8BA3` and 531 at `$1B:$90B3` |
| 556 | two switches, from 555 at `$1B:$9777` and `$1B:$97BC` |
| 579 | three switches, from 578 at `$1B:$A034`, 580 at `$1B:$A0DF` and `$1B:$A13F` |
| 635 | one switch, from entry 256 at `$1A:$E070` |
| 661 | one switch, from entry 660 at `$1B:$C078` |
| 845 | no switch or `$1B` push names it |

Four of the ten are named by the index immediately before them (524, 555, 578, 660), which is
the authoring pattern: a scene at index *n* branches to its roster-edit continuation at
*n + 1*. Every naming source except entry 651 (`$1B:$BF34`, entry block) sits in a tail block,
so a naming edge is an authored cross-reference rather than proof of live execution. Entry 661
is the only `$46` operand at or above `$17`, so it is the only one that takes the `$C412`
rebuild path instead of the template copy; `$33` is id 51 in that other table. Entry 845 has no
naming edge in the pool.

Counting the post-switch segments as well gives 67 commands across 52 entries: `$46` 36 times and
`$47` 31 times. `$40 45` and `$40 48` do not appear once, in either count, and neither handler has
a `JSR` or `JSL` anywhere in the ROM (`$C3F2` and `$AEBE`). In the JP image both are unreachable:
they exist as dispatch slots with no caller and no script. `$46` and `$47` have no call site
either, so a debug menu cannot borrow an engine routine for roster edits - it has to call `$C378`
or `$C2CB` directly with `DBR = $00`, `$1C` holding the operand, and the job slot in `$129B`.

##### The counter that moves with the roster

Thirty-eight of the 67 hits are immediately preceded by `$2A A0` or `$2B A0` - the increment and
decrement of unlock byte `$A0` - and the rest sit in the same run: entry 66 increments it right
after its insert, and entry 1 decrements it three times and then removes three characters.
Entry 3 increments it once and inserts one; entry 525 increments and inserts id 0; entry 533
increments and inserts id 1; entry 556 removes id `$0D` and then decrements; entry 579
increments and inserts id 6; entry 635 increments and inserts id `$0B`; entry 661 increments and
inserts id `$33`; entry 845 increments and inserts id 8. The count matches the number of edits
in every case. Whatever `$A0` is, the scripts treat it as the roster count, and a roster edit
that skips it would desynchronise the two.

##### Why the byte scan was wrong

`src/lib/command-pool.mjs` (5.24.10) reproduces all of the above; the earlier scratch
`work/artifacts/pool-census.mjs` was the stop-at-`$3F` walk. Inside the 1020 spans there are 142 raw
`40 45`-`40 48` pairs, but only 67 sit at a block-command position. The other 75 are values: the
scripts store `$40` into page `$11` with `47 11 xx 40`, so every such store puts a literal `$40`
immediately before the next `$47`. That is the whole reason the earlier scan counted 250 pairs
across the ROM and found nothing usable.

##### The 37 switches into bank $1C

Every switch into the high half is a `$03` command: `$00`-`$02` can reach at most `$02FF`.
Decoding all 1020 spans and all 2578 blocks gives 1698 switch commands, 37 of which target an
index at or above `$036A`. They come from 29 source entries and reach 31 target entries,
indices 879-1018, all inside `$1C:$821E-$A5D4`. Sources sit in all three pool banks: `$1A`
four, `$1B` nine, `$1C` twenty-four.

Seventeen of the 37 sit on an entry block and play. The other 20 sit in a tail block after an
earlier control transfer: a switch replaces the job pointer, and a job only starts at a table
entry, which is always a span start (5.24.6), so those 20 are never reached by the machine.
Sixteen of the 31 target entries are named by an entry-block switch; the other 15 are named
only by tails.

| Source | Address | Where | Target | Target span |
|---|---|---|---|---|
| 150 | `$1A:$BCC2` | tail | 999 | `$1C:$A200-$A233` |
| 200 | `$1A:$D27D` | entry | 920 | `$1C:$8DC7-$8EE6` |
| 252 | `$1A:$DF23` | entry | 973 | `$1C:$99A3-$99DE` |
| 252 | `$1A:$DFF0` | tail | 967 | `$1C:$95E8-$9617` |
| 523 | `$1B:$8E01` | tail | 916 | `$1C:$8BC1-$8BFB` |
| 574 | `$1B:$9F3C` | tail | 995 | `$1C:$9F1C-$9F7C` |
| 593 | `$1B:$A497` | entry | 895 | `$1C:$8457-$8604` |
| 720 | `$1B:$CF5B` | tail | 1017 | `$1C:$A531-$A58F` |
| 720 | `$1B:$CF5D` | tail | 1018 | `$1C:$A58F-$A5D4` |
| 728 | `$1B:$D39F` | tail | 893 | `$1C:$842D-$8438` |
| 803 | `$1B:$EC70` | entry | 1014 | `$1C:$A3E4-$A4A8` |
| 862 | `$1B:$FE68` | entry | 1015 | `$1C:$A4A8-$A50F` |
| 862 | `$1B:$FE6D` | tail | 1015 | `$1C:$A4A8-$A50F` |
| 876 | `$1C:$81C3` | entry | 879 | `$1C:$821E-$8222` |
| 890 | `$1C:$837A` | tail | 925 | `$1C:$8F4D-$8F66` |
| 891 | `$1C:$83C3` | entry | 892 | `$1C:$8409-$842D` |
| 900 | `$1C:$86E6` | entry | 899 | `$1C:$869E-$86DE` |
| 920 | `$1C:$8DCF` | entry | 919 | `$1C:$8DB0-$8DC7` |
| 930 | `$1C:$9024` | tail | 931 | `$1C:$9048-$9078` |
| 936 | `$1C:$9106` | tail | 937 | `$1C:$9110-$912B` |
| 936 | `$1C:$9108` | tail | 938 | `$1C:$912B-$9165` |
| 939 | `$1C:$919F` | tail | 940 | `$1C:$91A4-$91B6` |
| 941 | `$1C:$91BE` | tail | 940 | `$1C:$91A4-$91B6` |
| 960 | `$1C:$94D6` | tail | 966 | `$1C:$95D1-$95E8` |
| 974 | `$1C:$99E1` | entry | 980 | `$1C:$9AA3-$9AB3` |
| 975 | `$1C:$9A0C` | entry | 987 | `$1C:$9BF9-$9C17` |
| 979 | `$1C:$9A8F` | entry | 991 | `$1C:$9D48-$9D56` |
| 983 | `$1C:$9AFD` | entry | 973 | `$1C:$99A3-$99DE` |
| 984 | `$1C:$9B3A` | entry | 972 | `$1C:$9936-$99A3` |
| 986 | `$1C:$9BE0` | entry | 996 | `$1C:$9F7C-$9FA5` |
| 989 | `$1C:$9D04` | tail | 992 | `$1C:$9D56-$9ECF` |
| 989 | `$1C:$9D06` | tail | 993 | `$1C:$9ECF-$9F12` |
| 992 | `$1C:$9D5D` | entry | 994 | `$1C:$9F12-$9F1C` |
| 992 | `$1C:$9E53` | tail | 995 | `$1C:$9F1C-$9F7C` |
| 996 | `$1C:$9F9B` | entry | 989 | `$1C:$9CFA-$9D42` |
| 996 | `$1C:$9FA1` | tail | 992 | `$1C:$9D56-$9ECF` |
| 996 | `$1C:$9FA3` | tail | 993 | `$1C:$9ECF-$9F12` |

Sorted by source entry, so the repeated entries are the entries with two or three high
switches (252, 720, 862, 936, 989, 992 and 996). Six targets are named twice (940, 973, 992,
993, 995, 1015), none three times; 973 is the only repeat named by two entry switches (252
and 983), while 1015 is named once by entry 862's entry switch and once by its own tail.
Within the 17 entry switches only 920 and 996 are themselves named by an entry-block switch or
`$1B` push (920 from 200, 996 from 986); 992 is named only by tails (from 989 and 996). The
other fifteen are not named by any entry-block switch or `$1B` push in the pool. One of them,
876, is named by a map record (`$19:8396`, below).

Following the 17 entry switches and the first block of each target gives 15 chains. Six end
back outside `$1C`: 200 -> 920 -> 919 -> 64 (`$1A`) -> 67 (`$1A`) limit; 593 -> 895 -> 385
(`$1A`) -> 594 (`$1B`) limit; 803 -> 1014 -> 255 (`$1A`) restart; 862 -> 1015 -> 680 (`$1B`)
limit; 900 -> 899 -> 201 (`$1A`) -> 255 (`$1A`) restart; 986 -> 996 -> 989 -> 255 (`$1A`)
restart. The other nine stay inside `$1C`: 252 -> 973, 983 -> 973, 975 -> 987, 979 -> 991,
984 -> 972, 974 -> 980, 891 -> 892 and 992 -> 994 end at the limit (target 991's first block
is all text: two kanji prefixes and ten glyph tokens); 876 -> 879 overruns, because the 4-byte
span `06 12 40 4B` is a `$06` command followed by a `$40 4B` that needs three operand bytes.
Entry 892's first block is 36 tokens - 35 glyphs above `$4B` and one `$10` draw - that run to
the limit.

**Entry 876 is launched by a map record.** Map 15's town/event pointer at `$198040[15]` is
`$8346`; block 5 starts at `$19:8396` and reads
`0E 02 12 11 96 A1 AE A1 FF FF FF FF FF FF 6C 03` (the `イスマス` label), so its parameter
is `$6C` and its kind is `$03`. `$E7F7` writes that pair to `$15F0/$15F1` and sets `$15F2`;
the bank-1 loop at `$8144`/`$8149` then re-enters `$01:BEAC`, whose `$15F1 & 0F` index selects
handler `$C0C4`. That handler loads `$15F0` as a 16-bit `X = $036C = 876` and calls
`JSL $00:980C` -> `$00:9345` (`JSR $9F2A; RTL`), launching command-pool entry 876 (starts at
`$1C:$81C0`; its `$03 $6F` switch at `$81C3` is the 879 edge in the table above). This is
the only map-record match among the fifteen; the other fourteen still have no proven
launcher.

**Live map-screen confirmation (JP).** Loading `work/artifacts/rs1-map15-clean-20261208.mss`
(map 15, `$1681 = 0F`, `$7F:5410 = 6C 03`) with no memory writes and pressing A on the map
screen hit `$01:C0C4` at frame 23971 with `$15F0 = $036C` (bytes `6C 03`, parameter `$6C`
and kind `$03`), `$15F1 = 03` and `$15F2 = 01`. Resuming from that stop hit `$00:9F2A`
with X = `$036C` = 876 on the same frame. A count/log run recorded `$01:BEAC`,
`$01:C0C4` and `$00:9F2A` once each before the field loaded. This confirms the route live;
the other fourteen still have no proven launcher.

**The other fourteen remain unproven.** A static launcher audit of the remaining
high-bank switch sources (200, 252, 593, 803, 862, 891, 900, 974, 975, 979, 983, 984,
986 and 992) found no literal route. Walking all 1020 non-empty command-pool spans
(2578 blocks) for `$00-$03` switches and `$1B` pushes names none of them from an
entry block; 992 is named only by tails from 989 and 996, which do not execute. A
scan of Table B at `$00:F000` finds no hit either.
The direct `$9F2A` call sites resolve to fixed values or the map-record word as well:
`$00:932C` loads X = `$0100` (256); `$00:9309`/`$9317`/`$9340` enter `$9F42` with
X = 9, 10 and 11; `$00:9345` forwards the caller's X; and the three bank-1 `$00:980C`
calls pass `$040C` (1036) at `$01:81D7`, `$0400` at `$01:8232` (which `$9F2A` clamps
to 7), and `$15F0` in handler `$C0D6` (the map-record path above).

One indirect route remains open. `$00:9818` enters `$9349`, which does `LDX $1990;
JSR $9F2A`. Bank-`$1D` scripts reach it through the `$1D:D720` subroutine (CALL
`03 18 98 00`) after storing `$1990`. A corrected audit supersedes the earlier
29-site count: a raw bank-`$1D` scan finds 50 `C0 90 19` byte sequences, of which 39
are store blocks in the decoded script graph (`$B5F8`-`$C4C0`), one is helper block
`$D2A3`, and ten lie below `$B4C9` outside the script graph. The `$E42A` operand
field is bits 7-5 of the sub-command byte, so the 39 blocks decode to 38 immediate
word stores and one variable read at `$1D:BE1B` (`*copyDest` under operand-bank
`$09`, with no fixed value). Only two immediate stores match the fourteen targets:
`$1D:C4C0` writes `$1990 = #$0323` (803), and `$1D:C49A` writes `$1990 = #$03DA`
(986); `$1D:C46D` writes `#$03D9` (985), which is not a target. Helper `$1D:D2A3`
writes `($13:00 / $10) + $0110`; `$13:00` (`pageSel`) is one byte, so its range is
`$0110`-`$011F`, none of the fourteen.

Both target writes sit behind the city-overlay branch at `$1D:BA0D`. Script 12
(kind `$0C`) is reached from eight map records with parameters `$78`-`$7F`; its
entry calls `$1D:D1A9`, which copies the low byte of `$15F0` (read through the
bank-`$1D` WRAM mirror) to `$13:B6`, and `$1D:BA0D` compares `$13:B6` with `$F8`,
`$FD`, `$2C`, `$F0`, `$F4`, `$40`, `$60` and `$80`. Handler `$01:C0FF` masks only
the kind byte and the loader `$DD7C` does not change `$15F0`, so on the map-record
path `$13:B6` is `$78`-`$7F` and none of the eight branches is taken; execution
continues at the default block `$1D:BA4D`. The `$F4` branch at `$BA32` is the only
reference to `$C4C0` (803), and the `$F0` branch at `$BA2A` leads to `$C46D`
(985); when the `$C46D` tail's `$13:B7` compare fails, `$E106` skips its goto and
falls through to `$C49A` (986). Both target routes are therefore closed to the
eight city map records.

This map-record gate was confirmed live in the JP ROM. Injecting map 15 block 2's
real Crystal City dispatch word (`$0C7F`) at the map-screen selection reached
`$01:C0FF` with `$15F0 = $7F`, `$15F1 = $0C` and `$15F2 = $01`; a write breakpoint
on `$7E:13B6` hit at `$00:E0E2` with value `$7F`, and `$13:B6` read `$7F` with
`$13:B7 = $0D` afterward.

Map-event opcode `$1E` at `$00:AF5A` can start script 12 without a map record. The
handler path was exercised live with a synthetic `$1E 0C` job (not a vanilla event)
and a forced `$15F0`:

- With `$15F0` low byte `$7F`, `$00:AF5A` called `$00:DD7C` with script 12 and
  `$00:E0E2` wrote `$7F` to `$13:B6`.
- With `$15F0` low byte `$F4`, `$13:B6` became `$F4`, `$1D:C4C0` wrote
  `$1990 = #$0323` (803), and `$00:9F2A` was reached with X = 803.
- With `$15F0` low byte `$F0`, `$13:B6` became `$F0`, `$1D:C46D` wrote
  `$1990 = #$03D9` (985), and `$00:9F2A` was reached with X = 985; the `$C49A`
  (986) fallthrough was not reached in the following 30 frames while the 985 job
  remained active.

The synthetic job proves the handler mechanics only. The text-aware command-pool walk
covers 2578 blocks and 257 `$1E` commands, none with operand `$0C`; Table B at
`$00:F000` has 3 `$1E` commands, none with operand `$0C`; the only raw `1E 0C` pair in
banks `$1A`-`$1C` is `$1C:$C10D`, outside any decoded command, and no `1E 0C` pair
occurs in `$00:F100`-`$FFFF`.

**The `$15F0` writer audit.** Vanilla scripts can write `$15F0 = $F0`/`$F4`,
but only through command-pool entry opcode `$0F`, which is not an event-script
launch. Of 576 entry commands `$04-$0F` in the pool, 39 carry operand `$F0` (37)
or `$F4` (2; `$1A:$86D0` and `$1B:$C375`, both tail blocks); all 39 use opcode
`$0F`. `$00:A17C` writes `$15F1 = $0F` and `$15F0 = $00F0`/`$00F4`, then
`$01:BEAC` dispatches handler index 15, `$BEFC`. `$BEFC` takes `($15F0 >> 3)`
through `$BF0D`; both `$F0` and `$F4` select index `$1E` -> `$BF54`. `$BF54`
sends `$F0` to `$B6FF` (INIDISP fade loop) and `$F4` to `$B8BA` (color-math
transition loop); both return through `$BFC7` (`STZ $F6; RTS`) without starting a
script or writing `$1990`, `$13:B6`, or calling `$9F2A`/`$980C`.

The actual script-12 launch paths do not supply `$F0`/`$F4`. Its eight kind-`$0C`
map records use parameters `$78-$7F`, and none of the 65 map-block dispatch
words has parameter `$F0` or `$F4`. Opcode `$0C` entry commands occur at 13 pool
sites and 5 Table B sites, with none of the operands `$F0`/`$F4`; `$1E 0C` occurs
zero times. The eight bank-`$1D` stores to `$15F0` resolve as `$8085` = `$0FFE`;
`$80D1` = imm8 `$FF`; `$BA61` = `$0FF1`; `$BA76` = a word at `$13:96` from the
3-byte table at `$09:BC00` (`$0500-$078D` for B6 `$60-$7F`); `$BE79` =
`($13:B6 & $7F) + $0D00` (low byte `$00-$7F`); `$D51F` = `$08FF`; `$D7DA` =
`$0FFE`; and `$8090` restores `$13:F7`, which `$1D:8061` saved from absolute
`$15F0` at script `$0E` entry. None manufactures `$F0`/`$F4`.

Direct code writers are bounded as well: `$01:860E-$01:864F` store fixed
`$0FC0-$0FC3`; `$01:8CD8` stores `$0F90`; `$01:98D3` stores `$0F90-$0F9F`;
`$00:E825`/`$00:E85C` and `$01:8146` copy map-queue words, whose static map
records contain no `$F0`/`$F4`; `$01:8022` copies `$1009`. The only remaining
bank-`$1D` reference to `$15F0` is the single read at `$1D:8064` in script `$0E`'s
save block. No vanilla script or map-init path sets `$15F0` to `$F0`/`$F4`
before an event launch; the city `$F0`/`$F4` branch remains synthetic-only.
That event path and the `$BE1B` variable store therefore remain unresolved; this
is not a proven launcher for any of the fourteen.

`$1B` also enters the high half directly. Of its 439 decoded pushes, 7 name in-range entries at
or above `$036A`: four on entry blocks (410, 411 and 412 at `$1B:$8078`, `$80AB`, `$80D5` push
936; 627 at `$1B:$AFB4` pushes 883) and three in tails (843 -> 886, 890 -> 925, 1009 -> 886).
The other 10 `$1B` operands name values above 1023 - `$1B01` (6913) seven times, `$4A20`
(18976) twice and `$8B90` (35728) once - and those three distinct values are the difference
between the 576 in-range targets and the 579 distinct values noted above. Nine of them sit in
tails and one is on entry block 528 at `$1B:$8F2E`. `$1B` takes its 16-bit index big-endian in
the stream (the first operand byte is the high byte): `$B385` stores the second operand byte to
`$1C` and the first to `$1D`, then `LDX $1C` loads the stored word little-endian. Reading the
stream operand little-endian mis-sorts the 439 pushes into 429 out-of-range and loses the 429
in-range / 10 out-of-range split recorded above.

**The `$01:CF5C` record-range gate and its bank-`$18` script loader.** The `$109D` nibble
accessor has one caller in the ROM: `$01:BCDB` (`JSR $CF0D`), inside the map/event script
interpreter. The call sits behind `$DE` bit 5 (`$01:BCD3-$BCD7`: `LDA $DE; BIT #$20; BEQ
$BCE0`; the bit-5 set path does `STX $ED; JSR $CF0D`, the clear path `JSR $CF1B`), where `$DE`
is the script command flag byte read from the stream at `$01:BC24-$BC27` (`LDA $8000,X; STA
$DE`). `$01:BCCF-$BCD1` sets `$7C = $06`, the first slot: slot 6 writes `$1127 + 12 = $1133`,
symbol 1 of the coordinate table.

The index is not a register argument. `$01:CF0D-$CF19` reads a two-byte record header from the
script stream (`$18:8000,X`, DBR `$18`): the low byte to `$EC`, `INX`, the high byte, `INX`,
`CMP $0D` (`$7E:180D = $FF`), `BNE $CF5C`. The high byte is what reaches `$CF5C` in A. The
records the interpreter was walking in the live run are:

```text
18:B53E  1A 4C 11 38 3B 08 56 FF 00 01
18:B548  00 4C 11 38 3C 08 51 FF 00 01
18:B552  00 65 0F 1E 0F 1C 41 0B 0E 01
18:B55C  F3 FE 0F 20 0E FE 4F 23 12 FE
```

so the indices are `$4C` (76) twice and `$65` (101). `$01:CF64` saves the index to `$BA`,
`$01:CF66-$CF6E` computes `X = (index >> 1) & $FF` and reads `$109D,X`, and `$01:CF73-$CF87`
keeps the low nibble for an odd index and the high nibble for an even one. Index 101 gives
`X = $32` and `$7E:10CF = $01`, low nibble 1; index 76 gives `X = $26` and `$7E:10C3 = $E0`,
high nibble 14.

The nibble is a range gate on the record that follows it. With X restored by `PLX`, `$CF88`
loads the byte after the header and splits it:

- `$CF8D-$CF91`: `AND #$0F; CMP $B6; BCC $CFA9` - skip when the low nibble is below the value.
- `$CF93-$CF9F`: `LSR` x4; `CMP $B6; BCC $CFA9` - skip when the value is below the high
  nibble.
- `$CFA1-$CFA5`: `LDA $7C; CMP #$1F; BCS $CFA9` - skip when the slot is 31 or more.

A record loads only when its packed bound byte satisfies `high nibble <= value <= low
nibble` and the slot is below 31. On a pass, `$CFAC-$D005` stores the payload into the slot
arrays `$7E:1127 + 2*slot` (word), `$7E:143E + slot` (byte), `$7E:145D + slot` (byte) and
`$7E:147C + 2*slot` (word), and `$D009-$D043` stores a count at `$7E:A400 + slot*16` and
copies that many bytes at `+1`. On a fail, `$CFA9` branches to `$D04A`, which skips the
record: `INX` seven times, the length byte to `$98`, `TXA; CLC; ADC $98; TAX`, `BRL $FEAE`.
`INC $7C` at `$D045` then `BRL $CF13` continues with the next slot.

A header high byte of `$FF` ends the list and falls into `$CF1B`: when bit 7 of `$80` is
clear, `$CF22-$CF59` rebuilds the 31-byte `$7E:1165-$7E:1183` table (indices 0-`$1E`;
`AND #$B0` for indices below
`$7C`, `AND #$F0` and `ORA #$40` from `$7C` to `$1E`), then returns `$7C` in A. A header high
byte of `$FE` branches from `$CF60` to `$D065`, which runs the same nibble gate (`X = $7F`,
`$7E:111C`, high nibble because `$FE` is even) and then, at `$D0AE-$D11D`, copies the previous
slot's record forward (`$147A -> $147C`, `$143D -> $143E`, `$145C -> $145D`,
`$7E:A3F0 -> $7E:A400`) instead of reading a fresh payload.

Live in the JP ROM (frame 23170), `$7E:10C3 = $E0` (index 76, nibble 14) and `$7E:10CF = $01`
(index 101, nibble 1). Both `$4C` records carry bound `$11` (range [1,1]) and were skipped;
the `$65` record carries bound `$0F` (range [0,15]) and was loaded. The slot 6 result matches
the record bytes at `$18:B555-$B55C`: `$7E:1133 = $1E`, `$7E:1463 = $41`,
`$7E:1488-$1489 = $0B $0E` and `$7E:A460-$A461 = $01 $F3`. (`$1134` and `$1444` read `$0A` and
`$1D` 200 frames later where the record carried `$0F` and `$1C`.) The read log at
`$01:CF71`/`$01:D073` records `$18:10CF = $01` with X = `$32`.

The EN ROM is byte-identical over the caller (`$01:BCDB`), the header reader (`$01:CF0D-$CF5C`,
79 bytes) and the accessor/gate/copy/FE block (`$01:CF5C-$D120`, 452 bytes), so the gate
transfers with the engine. That makes `$7E:10CF` a progress-tier nibble that gates one
map-script record (index 100/101), not a standalone Frontier collapse stage counter.

**The `$01:C404` slot-block command table.** Each slot's `$7E:A400` block is a small
command stream, and the next stage of the trace is the 16-entry handler table that
interprets it. The slot runner `$01:C38D` (three `JSR` calls plus a fall-through at
`$01:C384`) advances the rolling cursor `$7E` one slot per pass and skips when:

- bit 6 (`$40`) of `$7E:1165 + slot` is set;
- bits 2-3 of `$7E:143E + slot` are both clear (the motion-mode nibble the renderer
  at `$01:D8B0-$DA33` uses to scale glide decay);
- the slot's byte count at `$7E:A400 + slot*16` is zero;
- the cursor in the low nibble of `$7E:1165 + slot` is past the count. The cursor is
  forced to 1 when zero and compared with the count at `$01:C3D5`.

`$01:C3DB-$C3E7` computes `X = slot*16 + cursor`, loads the command byte at
`$7E:A400,X` into `$CA`, and returns when that byte is zero. `$01:C3EF-$C3FC` keeps
the high nibble, shifts it into a word index and executes `JSR ($C404,X)`. The low
nibble is the command's count, or the sub-opcode for high nibble 0. The 16 words at
`$C404-$C423` are `C425 C46F C4DD C54D C5BD C62B C687 C6E1 C73B C424 C456 C424
C424 C424 C424 C797` and decode as follows:

| High nibble | Handler | Command |
|---|---|---|
| 0 | `$C425` | `$02 X Y` sets the `$7E:1127` word (tile X,Y) from the two bytes after the command and adds 3 to the cursor. Every other byte with high nibble 0 returns without moving the cursor. |
| 1 | `$C46F` | `$1n`: move Y+ n steps and set facing direction `00` (Y+); `$10` faces Y+ without moving. |
| 2 | `$C4DD` | `$2n`: move Y- n steps and set facing direction `01` (Y-). |
| 3 | `$C54D` | `$3n`: move X- n steps and set facing direction `10` (X-). |
| 4 | `$C5BD` | `$4n`: move X+ n steps and set facing direction `11` (X+). |
| 5 | `$C62B` | `$5n`: move Y+ n steps; `$143E` is not written. |
| 6 | `$C687` | `$6n`: move Y- n steps; `$143E` is not written. |
| 7 | `$C6E1` | `$7n`: move X- n steps; `$143E` is not written. |
| 8 | `$C73B` | `$8n`: move X+ n steps; `$143E` is not written. |
| 9 | `$C424` | `RTS` no-op; cursor unchanged. |
| A | `$C456` | `$An`: resume walking in the direction stored in `$143E` bits 0-1; branches to handlers 1-4. |
| B-E | `$C424` | `RTS` no-op; cursor unchanged. |
| F | `$C797` | `$F0-$F4` are the random/scripted-step commands below; `$F5-$FF` fall through to the `$F0` path. |

Slot state used by the move commands is `$7E:1127 + 2*slot` (tile X) and
`$7E:1128 + 2*slot` (tile Y), `$7E:143E + slot` (direction bits 0-1: `00` Y+, `01`
Y-, `10` X-, `11` X+), and the per-direction glide phase bytes at
`$7E:14BA/$14BB + 2*slot` (Y-/Y+) and `$7E:14F8/$14F9 + 2*slot` (X-/X+). Each
successful move step adds `$10` to the moved direction's byte, and the four phase
helpers `$CA8B`, `$CAA6`, `$CAC1` and `$CADC` check the four bytes against their
thresholds before the step. The eight move handlers and `$An` do not call the
destination-tile check `$01:9661`; the `$F0-$F4` helpers do.

Handlers 1-8 and A share the completion rule: a low nibble of zero, or a bound hit
(Y/X reaching `$7F` for the positive directions, Y/X reaching 0 for the negative
directions), writes the facing bits for 1-4/A and advances the cursor by 1. A
successful step decrements the command byte's low nibble; a blocked step leaves it
unchanged and retries next pass. Handlers 1-4/A write `$143E` bits 0-1 on every
return, including blocked and immediate-completion passes; handlers 5-8 never write
`$143E`.

`$F0-$F4` all call the 8-bit LCG through `$00:8018` -> `$00:887B`/`$8888` (DP
`$1200` state `$1210/$1211`, range `$1207/$1208` set to `$00/$FF`), and none advance
the command cursor:

- `$F0` (and `$F5-$FF`): RNG byte shifted right six times gives 0-3; `JSR $C850`
  uses those bits as a new direction and attempts one step with the bound, phase and
  `$9661` checks. `$C850` writes `$143E` only on a successful step.
- `$F1`: RNG byte shifted right five times gives 0-7; `$C850` keeps the current
  direction when bit 2 is set, otherwise uses bits 0-1 as the new direction.
- `$F2`: `JSR $C979` first tries one step in the current `$143E` direction. When
  blocked it draws a 0-7 value and calls `$C850` as a fallback. The handler then
  does `INC $7E` itself, so the runner's `$C3FF INC $7E` advances the slot pointer
  by 2 instead of 1.
- `$F3`: one RNG byte, bit 7 set takes the `$F1` path (which draws its own
  byte), clear takes the `$F4` path.
- `$F4`: draws 0-7 and calls `$CAF7`, which acts like `$C850` but allows only
  steps that move toward the party tile at `$7E:100B/$100C` and refuses overshoot
  (Y+ only when Y < party Y, Y- only when Y > party Y, X- only when X > party X,
  X+ only when X < party X). It retries once on failure and returns after the
  second attempt.

The supporting routines are `$C850` (random/current-direction step), `$C979`
(deterministic current-direction step), `$CAF7` (toward-party step), the four phase
helpers above, `$01:9661` (destination-tile passability), and `$00:8888` (the LCG).
The table words and all sixteen handler targets were checked against the JP ROM
bytes at `$C404-$C7FF`.

The table is confirmed live in the JP field state
`work/artifacts/rs1-jp-field-quiet-20261212.mss` (map 15, `$1681 = 0F`, frame 25306).
With log breakpoints on `$01:C3EF` (after the command load), `$01:C3FC` (the
indirect dispatch), `$01:C797` (the `$F0-$F4` group) and `$01:C7B1` (the `$F3`
branch), frames 25453-25461 logged 12 natural dispatches: every command byte at
`$01:C3EF` was `$F4` with X at the slots 10-17 block-cursor offsets (`$A1`, `$B1`,
`$C1`, `$D1`, `$E1`, `$F1`, `$101`, `$111`), `$01:C3FC` logged X = `$1E` (the `$F`
high-nibble index) each time, and `$01:C797` logged all 12 entries. The `$01:C7B1`
`$F3` branch had no natural hits; the vanilla slots 10-17 all carry `$F4`.

Writing `$7E:A4A1` (slot 10's command byte) from `$F4` to `$F3` in emulator RAM
produced a live `$F3` pass at frame 25468: `$01:C3EF` logged A = `$F3` with X =
`$A1`, `$01:C3FC` logged X = `$1E`, `$01:C797` logged the F-group entry, and
`$01:C7B1` logged A = `$F3`, X = `$1E`, K = 1, DBR = 1; it was the only `$01:C7B1`
hit in that run. The state was then reloaded unmodified; slot 10's block at
`$7E:A4A0` reads `01 F4 DD DD` again. This confirms `$F4` live and `$F3`
synthetically; the remaining handler entries are still static-only.

#### 5.24.10 The command pool as tracked code

5.24.9's census now lives in tracked code instead of the scratch `work/artifacts/pool-census.mjs`:

| Path | Role |
|---|---|
| `src/lib/command-pool-spec.mjs` | The 76-entry main opcode table (5.24.3) and the 122-entry `$40` sub-table (5.24.5), transcribed with handlers, operand counts and effects. A test parses the two RUNBOOK tables and fails on any drift. |
| `src/lib/command-pool.mjs` | Boundary-table reader, text-aware block walker, text-run collector, index builder, ASCII `.asm` renderer, pool-index validator and command-handler renderer/validator. |
| `src/commands/pool.mjs` | `npm run pool` summary, `pool --write`, `pool --asm`, `pool --check`, `pool --entry=N`. |
| `data/jp/code/pool.json` | The tracked index (3.79 MB): 1024 entries, command-aligned blocks, switches, `$1B` pushes, roster edits, unresolved walks, wrap spans and 4887 decoded text runs. |
| `data/jp/code/pool-handlers.json` | The tracked bank-`$00` handler index: one MF=1 XF=0 body per unique 5.24.3/5.24.5 handler address (171 handlers, 3309 instructions, 6981 bytes), normalized row tokens `ADDR:LENGTH:TEXT`. |
| `work/artifacts/dump/jp-command-pool.asm` | The generated entry-by-entry `.asm` dump plus the bank-`$00` handler appendix (6.26 MB, gitignored, ASCII-only, 4887 `; text` lines). |

The boundary reader takes the split word `$1C:A61E = $036A`, the 1025 little-endian words at
`$1C:A620-$AE21` (file `0xE2620-0xE2E21`) and the final raw word `0x0000` that becomes the
last limit `$8000`. Entry *i* maps to `bank = $1A + (i >= $036A ? 2 : 0) + ((raw & 0x8000) ? 1 : 0)`,
`start = raw | $8000`, `limit = nextRaw | $8000`; the split is the one place where the raw
word steps backward (`$FFEC` to `$01A0`).

The counting rule is the one 5.24.9's main table used: the primary census covers the 1020
non-wrap spans (the raw-empty spans are 146, 408, 873 and 1023; 408 and 873 are the wrap
spans), and every block after a control transfer is walked to the span limit. The text-aware
walk treats `$3F` plus its kanji index as one two-byte token, `$4C` and above as one-byte
glyph tokens, and `$2F $3F XX` as a three-byte sequence, so no text byte ends a block. It
reproduces every verified total: 2578 blocks, 23903 entry commands, 58806 all-block commands,
41653 glyph tokens, 1787 kanji tokens, 4862 text runs (1724 resolved, 3138 unresolved; 43440
tokens, 45227 bytes), 1698 switches (37 high, 17 entry-block), 439 `$1B` pushes (429 in-range,
7 of them high, 10 out-of-range), 257 `$1E` commands (105 entry), `$40` 181 entry / 409
all-block (20 / 38 distinct subs), `$40 $45-$48` 67 hits in 52 entries (12 in 10 entries at
entry blocks; `$46` 36, `$47` 31, `$45`/`$48` 0), 39 unresolved spans (34 overran, 5 unknown
sub), and the entry-end histogram `switch` 535, `limit-exact` 436, `switch-exact` 39,
`restart-exact` 2, `overran` 8. The older 4337/4421/4514 block counts and 302 `$1E` count came
from the stop-at-`$3F` walk; 2578 and 257 are canonical.

With the two wrap spans included the index also holds `withWrap`: 1022 decoded spans, 2585
blocks, 23907 entry commands, 59241 all-block commands and 4887 text runs (1727 resolved,
3160 unresolved; 43799 tokens, 45605 bytes). Entry 408 crosses `$1A:$FFFB` into `$1B:$8042`
(4 blocks, 42 commands); entry 873 crosses `$1B:$FFEC` into `$1C:$81A0` (3 blocks, 393
commands). Entry 873's `$1C:$8000-$819F` tail is inline text decoded from the wrapped stream
and is flagged as such in `wrapSpans`.

The `.asm` dump is deterministic and ASCII-only. Each entry is labelled `entry_NNNN:` with a
header naming its span and status; commands use `0xBB:0xAAAA` addresses, raw operand bytes,
an opcode mnemonic (`op_11`, `entry_cmd 0x06 0x1A`, `sub_73 0xE7`, `switch 0x0199`,
`push_job 0x036F`, `event_script 0x0C`, `kanji 0x14`, `glyph 0x8C`) and the 5.24.3/5.24.5
effect comment. Switch and push targets print as `-> entry_NNNN`. Each text run adds a
comment after its block (`; text 0x1A:0x800A (9 tokens, 10 bytes): "..."`, with non-ASCII
glyphs written as `\uXXXX` escapes and unresolved glyphs as `{K5B}`/`{GFF}` placeholders). A
block that stops on an unknown subcommand prints `; unresolved: ...` and the remaining span
bytes as `.byte` lines (for example entry 367 after `no sub $E9` at `$1A:$F9FC`); an overran
walk prints its end address instead (entry 876's last block starts a `$40 $4B` at `$1C:$81D0`
and overruns the `$81D2` limit, ending at `$1C:$81D5`).

**Command-handler appendix.** The dump also appends a body for every one of the 171 unique
handler addresses named by the 5.24.3 main table and the 5.24.5 `$40` sub-table, read from
`data/jp/code/pool-handlers.json`. Four handlers already exist in `data/jp/code/index.json`
(`$A151` op_1A inside `Bank00_Routine_A0A5`, `$A227` op_40, `$A443` op_3F as `jp-b00-a443`
and `$A65F` op_28); the other 167 were traced from the bank-0 Ghidra project at `MF=1,
XF=0`, the only entry mode that reaches every handler's terminator without BRK/COP/WDM (the
other modes desync in 16, 32 and 20 bodies). All 171 bodies decode cleanly: 3309
instructions and 6981 decoded bytes over 7056 span bytes; 75 bytes between branches stay
undecoded (`$AE26` `$AEB7-$AEB9`; `$D1A8` `$D364-$D3A1` and `$D3EA-$D3F3`). 25 handlers have 28
branch exits, and every exit target lands inside another handler body or an indexed bank-0
routine (for example `$A7F2 -> $A7BE` inside `$A767`, `$A9FE -> $AA6A` inside `$AA5B`,
`$B059 -> $B056` inside `$B007`). A handler whose address is shared by several opcodes or
subcommands lists them on its `Labels:` line (`$A176` carries `op_04`-`op_0F`; `$A443` carries
`op_3F`; `$A223` carries eleven `$40` subs). Each handler prints as `handler_XXXX:` with
`; Handler 0xA176  MF=1 XF=0  extent 0xA190`, `; Labels:`, `; Branch exits:` and, for the four
indexed bodies, `; In code index:`. Rows use repo syntax (`STA $15F1`, `JSL $01:8005`,
`JMP ($A238,X)`, `BRA $A0D7`, `LDA $1D:D900,X`) with the instruction bytes read back from the
JP ROM.

`npm run pool:check` validates the tracked index (schema, 1024 entries, summary totals,
switch/push/roster-edit counts, unresolved count) and the command-handler index (exact 5.24
label map, sorted non-overlapping rows, MF=1 XF=0, row syntax, no BRK/COP/WDM, first row,
extent, instruction/byte totals, gap ranges, branch exits recomputed from the branch text,
summary totals). `check` runs the same validations. `npm run pool:write` regenerates the
index from the JP ROM; `npm run pool:asm` regenerates the dump (both sections). `--entry=N`
prints one entry; `--target=en` is refused because EN banks are not decoded.

#### 5.24.11 Field map objects, dragon-quest passive symbols and aggro hooks

The field map-object loader (`MapRecordLoad` `$01:CF13`, `$7C` initialised to 6 before the call in
`map_load.asm`) stores each accepted object starting at slot `$7C`: gate byte, range byte, X/Y,
facing (`$143E`), graphics (`$145D`), event word (`$147C` low, `$147D` high), path count, and path
bytes copied to `$7E:A400 + slot*16`. The gate byte selects a four-bit story flag: index
`gate >> 1`, parity `gate & 1` chooses the high or low nibble of the 512-nibble table at
`$7E:109D`. The range byte passes when `highNibble(range) <= flag <= lowNibble(range)`, so
`$01` means 0..1, `$0E` means 0..14, `$2E` means 2..14 and `$FF` means 15. `$FF` ends the object
list and `$FE` is `map-object-copy`, which reuses the previous entry's gate and copies
facing/gfx/event/path from the previous loaded slot. Count 0 writes the default path
`$01,$F1` (8-way random wander). Objects can stack at the same tile: `NpcFindAtTile`
(`$01:94AE` region) scans from `$7C-1` down to 0, so the later matching object wins.

The four dragon-request menus write gate `$82` (flag 66, high nibble of `$7E:10DE`) for
Tinyfeather and gate `$83` (flag 65, low nibble of `$7E:10DE`) for Flame Tyrant. The pool
sequence is 0 -> 1 on accepting -> 2 on the request explanation -> 3/4 on turn-in, with state
15 set by entry 587. In Mt. Scurve and Mt. Tomae the same tile swaps from the hostile event
`$0E0D` (battle symbol, path `$F3`/`$F4`) to event `$035B` (pool entry 859, `$1B:FE07`: the
boss told them not to fight you), usually with the default `$01,$F1` wander path. The friendly
variant is not always stationary: in `mt_tomae_02/03/04` the range `$2E` friendly objects carry
an explicit path `$F3` (50% wander / 50% chase) while still using talk event `$035B`;
`mt_tomae_01`/`mt_tomae_05` and all `mt_scurve` range `$2E` objects use the default `$F1`
wander. Flag 15 restores the hostile `$0E0D` event with path `$F4`. Water Dragon and Adyllis
do not have this swap (`water_d_temple_05` only has gates `$57/$58/$80`; `great_pit_04` has one
gate `$91` object; Adyllis opens a shortcut object instead). `mt_tomae_01-04` also have gate
`$77` (flag 59 low nibble, `$7E:10D8` low nibble) monsters with path `$F4` active for 0..14;
those are a separate extra-monster set, not the dragon-request switch.

Across the 148 map files that contain path `$F3` or `$F4`, 461 map-object records use those
chase/wander commands; 445 of them have event-word high byte `$0E` (battle/event-battle
symbols) and 16 use other event high bytes (00/01/02/03/0C) for scripted actors. The NPC
handler `NpcPath_Random` (`$01:C797`) implements `$F0`/`$F1` wander, `$F2` current-direction,
`$F3` 50% wander/50% chase and `$F4` direct chase through `NpcTryStepToward` (`$01:CAF7`).
This gives two clean debug-en hook sites: patch `$01:8D71` (8 bytes
`LDA $11A0; BIT #$0080; BNE $8DB3`) to jump to a bank-`$28` walk-through-walls stub that,
when enabled, blocks out-of-map destinations (`$AA`/`$AC` outside 0..`$7F`) at `$01:8E4E` and
otherwise jumps straight to `$01:8DE8` (keeps tile descriptor copies, NPC touch, step
events and door side effects; map-edge bounds and the `$10FB`/`$04` bit-3 step locks remain in
force), and patch the first 4 bytes of `NpcPath_Random` at `$01:C797` (`LDA $CA; CMP #$F0`)
to route by a mode byte: normal replays the original comparison; passive sends `$F3`/`$F4`
battle symbols (event high byte `$0E`) and `$F3`/`$F4` dragon-quest talk symbols (event word
`$035B`) to `$01:C7CC` (`$F1` wander); hunt sends `$F0-$F3` battle symbols (event high byte
`$0E`) to `$01:C81D` (`$F4` chase).

### 5.25 Standalone save editor and batch CLI

`tools/save-editor/` holds a zero-runtime-dependency Node 20+ editor for `.srm` saves. It
implements the packed save format documented in 5.13, 5.20 and 5.21 and never reads ROM
data. It edits `.srm` files only; `.mss` savestates are not edited. The field-map word at
`slot+0x809` (`$7E:1009/$100A`) is resolved in 5.26 and modeled as the 16-bit
`world.mapWord`; the editor preserves bytes outside the modeled fields.

| File | Role |
|---|---|
| `save-format.mjs` | Pure parser/encoder: 3 x `0xA00` slots, `CD CD` marker at `+0x9FE`, checksum at `+0x9FC` (16-bit LE word sum over `+0x000..+0x9FB`), 0x4C-byte party records, 23 0x44-byte template bodies at `+0x1C8..+0x7E3`, 62-slot inventory at `+0x81D`, global block at `+0x800`, and pure `copySlotBytes` slot copy |
| `catalog.mjs` | Name-table loader, glyph decoder, spell-bit metadata, item-picker categories, region/area unlock bit metadata, and the 72-entry JP/EN area-name table |
| `area-names.mjs`, `area-names.csv` | Static JP/EN save-screen label table keyed by the display-only area label id at `slot+0x9A3` (see 5.29) |
| `save-io.mjs` | Shared file operations: `.srm` path resolution, SHA-256 check, unique `.bak`/`.bak.N` backups, atomic temp-file + rename writes, checksum recalculation, `copySlotFile`, and dropped-file open/save helpers |
| `server.mjs` | Loopback-only web UI (`127.0.0.1`), `GET /api/config`, `POST /api/open`, `POST /api/save`, `POST /api/copy-slot`, `POST /api/open-dropped`, `POST /api/save-dropped` |
| `cli.mjs` | Batch `inspect`, `patch`, and `copy` commands with human/JSON output |
| `public/` | English browser UI (Party, Magic, Inventory, World & Flags, Template Roster, Raw Bytes), light/dark theme toggle, Browse file input, in-page save-destination prompt, and drag-and-drop drop zone |
| `resources.mjs`, `embedded-assets.mjs` | Asset access layer: repository files in development, generated in-memory base64 map in the SEA build |
| `build-exe.mjs`, `sea-entry.mjs` | Node SEA packaging script and portable-exe entry point (server default; CLI `inspect`/`patch`/`copy`) |
| `tests/exe-smoke.test.mjs` | Built-exe smoke test, run separately with `npm run test:save-editor-exe` |

**Magic mask bit order (verified).** Each packed column at image `+0x1C/+0x21/+0x26`
stores the active element's current level, max level and mask. Bit 7 of the current byte
selects the second element of the pair `(Fire, Water)`, `(Earth, Wind)`, `(Light, Dark)`,
`(Evil, Spirit)`, `(Sorcery, Mirage)`. For the active element, bit `i` (`0x01` = bit 0)
selects the `i`-th spell in ascending name-table order, slot `256 + element * 8 + i`.
This was verified against the EN single-bit screenshots `work/artifacts/spellbits-fire-00`
through `spellbits-fire-07-20261213.png` (Hellfire, Fire Weapon, Self-Immolation,
Fireball, Elemental, Fire Wall, Phoenix, Incinerate), `spellbits-evil-00/07` (Poison
Gas/Death Hand), `spellbits-water-07` (Healing Water, Strength Water, Rain Call) and
`spell-masks-guella-wind-20261213.png` (Ice Javelin). Real EN masks in
`work/artifacts/en-saves/hawk-complete.srm` fit the same table (Water `0x07`, Fire `0xFF`,
Earth `0xFF`, Light `0x01`, Spirit `0x0F`/`0xFF`, Sorcery `0xFF`, Mirage `0xFF`). The
Magic tab and the Template Roster editor's five magic columns expose the bits as the same
checkbox controls (All/None plus eight verified spells) synchronized with the numeric
mask; changing the active element reuses the same mask byte for the paired element. As in
5.13/5.21, a game page is only drawn when both the element's max level and its mask are
nonzero.

**Item pickers.** Armor, weapon and inventory pickers embed a search box (English name,
Japanese name, or item ID) and a coarse category filter. These categories are UI filters
over documented name-table ID ranges, not new per-item type data:

| Category | Item IDs |
|---|---|
| Weapons & Shields | 0-41 |
| Techniques & Enemy Skills | 42-63, 90-127 |
| Items & Consumables | 64-89 |
| Armor & Accessories | 128-176 |
| Locations, Labels & Other | 177-223, 240-254 |
| Gems & Key Items | 224-239 |
| Empty | 255 |

**Batch CLI.** `node tools/save-editor/cli.mjs inspect <save.srm> [--slot 1-3] [--json]`
validates slots and prints a readable summary or JSON. `--slot N --json` returns
`{ok, path, size, hash, slotNumber, slot}` and can be passed back to
`patch --model -`. Active inspect slots also carry a `labels` object with decoded
`areaName`, `fieldMap`, `previousFieldMap`, and `vehicleFieldMaps` entries (each with
structured fields plus a human-readable `summary`; inactive slots use `labels: null`).
`patch <save.srm> --slot 1-3 (--set <path>=<value> ... | --model <file|->)`
accepts numeric leaf paths such as `world.gold=9999`, `party[0].hp=500`,
`party[0].magic[0].mask=0x07`, `party[0].weapons[2].id=4` or `inventory[0].id=64`.
The map and location unlock bits are also path-addressable as
`world.regionUnlocked=<0..0xFFFF>` and `world.areaConditions[0..9]=<0..255>`.
`--expect-sha256 <hash>` rejects a changed file, `--dry-run` validates and reports
changed fields without writing or creating a backup, and `--json` emits the machine
readable result. A patch that changes no fields skips the write and backup. Real writes
use the same active-slot check, checksum recalculation, `.bak`/`.bak.N` backup and atomic
replace as the web UI. The UI footer points at `node tools/save-editor/cli.mjs --help`.

**Slot copy.** `save-format.mjs` exports `copySlotBytes(bytes, sourceSlot, targetSlot)`, which
requires an active source slot and different slots, copies the complete `0xA00` source
slot (including unmodeled bytes), recalculates the destination checksum, and writes the
`CD CD` marker. `save-io.mjs` wraps it in `copySlotFile` with the same SHA-256 stale-file
check, unique `.bak`/`.bak.N` backup, and atomic write used by slot saves; copying onto an
active target requires explicit `overwrite` confirmation. The web UI's **Copy from slot /
To slot** row requires unsaved edits to be saved or reverted first, confirms before
overwriting an active target, and refreshes the slots and checksum banner after copying.
The CLI form is `copy <save.srm> --from <1-3> --to <1-3> [--overwrite]
[--expect-sha256 <hash>] [--dry-run] [--json]`. A corrupt source checksum is repaired in
the copied target and reported. Tests cover empty-target copy, active-target refusal and
overwrite, same-slot and empty-source refusal, backup rollover, stale-hash rejection,
dry-run, and slot isolation.

**Portable Windows executable.** `npm run save-editor:build-exe` runs
`tools/save-editor/build-exe.mjs`, which bundles `sea-entry.mjs` with esbuild into a
CommonJS SEA entry and inlines the browser UI (`index.html`, `app.js`, `style.css`), the
`data/jp` name table, the glyph table, the `data/common` character seed, and the area-name
CSV as base64 assets. It bundles with esbuild, generates a Node SEA blob, copies the
running `node.exe`, and injects the blob with postject (both packages are devDependencies).
The output is
`work/build/rs1-save-editor.exe` (about 90 MB on Node 24.21, x64; already covered by the
project's ignored `work/build/` directory). Build on Windows because the script packages the
local `node.exe`; `postject` prints a signature warning after injection and the resulting
exe is unsigned. Run it from any directory: double-clicking starts the loopback editor
and opens the browser, relative `.srm` paths resolve from the current working directory,
and quick-save discovery under `work/artifacts/` is disabled because the portable exe has no
repository tree. CLI commands work from the same binary (`rs1-save-editor.exe inspect
save.srm --slot 1 --json`, `patch`, `copy`); `--help` shows server options, and
`inspect --help` or `patch --help` shows CLI usage. `npm run test:save-editor-exe` copies
the built exe to a temp directory and checks embedded static assets, `/api/config` tables,
glyphs, characters, and area names, `/api/open`, `/api/open-dropped`, and `/api/save` on
a temporary Hawke save with backup and checksum validation, and CLI JSON inspect.

**Dark mode.** The top bar has a Dark mode / Light mode toggle. With no saved choice the
page follows `prefers-color-scheme`; clicking persists `dark` or `light` in
`localStorage` under `rs1-save-editor-theme` and sets or removes `data-theme="dark"` on
`<html>`. `style.css` uses CSS variables for every color and sets `color-scheme: dark` in
the dark block so native controls and scrollbars follow the theme. The neutral gray-box
visual pass was dropped as unnecessary; the existing layout is unchanged apart from the
toggle and file-loading controls.

**File picker and drag-and-drop.** **Browse...** (and clicking the drop zone) opens a
hidden `<input type="file" accept=".srm">`; the browser's own file picker supplies the
selected `.srm` bytes without exposing a filesystem path, so the UI sends the base64
payload to `POST /api/open-dropped`. Dropping one `.srm` file onto the page (the file
panel shows a dashed drop target while dragging) uses the same path.
`openDroppedSaveFile` validates the `.srm` name, base64 payload, minimum size, and save
structure, then returns `{ok, imported:true, fileName, hash, size, slots}` without writing
to disk. `/api/config` includes a `defaultSaveDir` (the user's Documents folder when
present, otherwise the home directory) used to prefill the destination prompt. The UI
marks the file as `Unsaved <name> (in memory; not yet saved)`, keeps Reload/Copy disabled,
and keeps editing/reverting in memory. The first **Save changes** on an in-memory file
opens an in-page destination prompt prefilled with `<lastSaveDir>\<name>` after a
previous in-memory save has recorded a folder (otherwise `<defaultSaveDir>\<name>`); the
destination must end in `.srm`. The destination folder is saved in browser
`localStorage` under `rs1-save-editor-save-dir` after a successful `/api/save-dropped`
write and reused as the suggested folder for the next in-memory save prompt. `POST /api/save-dropped` receives the original base64
bytes, hash, slot, edited model, and `destination`. `saveDroppedSlotFile` validates the
destination path, verifies the hash and active slot, writes a `.bak`/`.bak.N` backup first
if the destination exists (no backup for a new file), and returns a normal save result so
later saves write in place through `POST /api/save`. Cancelling the prompt leaves the
in-memory save open and unsaved. The browser file APIs do not expose the original
filesystem path, which is why the first save of a picked or dropped file asks for a
destination. An earlier implementation used hidden PowerShell `OpenFileDialog`/
`SaveFileDialog` helpers (`POST /api/pick-file`, `file-dialogs.mjs`); Windows showed those
dialogs behind the browser because the background server cannot raise a foreground window,
leaving the UI stuck busy, so they were removed. Tests cover the file-input Browse flow,
dropped open and save (invalid destination, invalid payloads, stale hash, new file, and
overwrite backup), the theme toggle, and drag-and-drop handling.

**Release workflow.** `.github/workflows/release.yml` runs on `v*` tag pushes;
`workflow_dispatch` also accepts an optional `tag` input and otherwise uses
`v<package.json version>`. On `windows-latest` with Node 24 and .NET 10 it runs `npm test`
and `npm run check`, builds the WinForms solution in Release, publishes
`work/build/winforms/Rs1SaveEditor.exe` via `npm run save-editor:winforms:publish`, installs
Node dependencies and builds `work/build/rs1-save-editor.exe` via
`npm run save-editor:build-exe`, smoke-tests both executables (the Node exe's `--help`
and `inspect --help`, and launching and closing the WinForms exe), and creates or updates
the GitHub Release with `Rs1SaveEditor-<version>-win-x64.exe`,
`rs1-save-editor-<version>-win-x64.exe`, and `SHA256SUMS.txt`. The fixture-based
save-editor suites (`npm run test:save-editor`, `npm run test:save-editor-exe`,
`dotnet test`) are not run in this workflow because their `.srm` fixtures live under the
gitignored `work/artifacts/` directory; the workflow compiles the WinForms tests without
running them.

**Local pre-release check.** `npm run pre-release` (`tools/pre-release-check.mjs`) runs
the local checks before tagging: it verifies the gitignored `work/artifacts/` fixture saves
are present, then runs `npm test`, `npm run check`, `npm run debug-en-layout:check`,
`npm run test:save-editor`,
`npm run save-editor:winforms:test`, publishes the WinForms editor to
`work/build/winforms/Rs1SaveEditor.exe` via `npm run save-editor:winforms:publish`, launches and
closes that exe with `tools/save-editor-winforms/smoke-exe.ps1` (checking the window title
and clean exit 0), rebuilds `work/build/rs1-save-editor.exe` via
`npm run save-editor:build-exe`, and runs `npm run test:save-editor-exe`, stopping at the
first failure with the step name and exit code. It needs Node, the npm devDependencies
(`happy-dom`, `esbuild`, `postject`), the local `.srm` fixtures, and the .NET 10 SDK on
Windows.

**Cutting a release.** Releases are tag-driven; only the user pushes tags. Start from a
clean `main` pushed to `origin` with `npm run pre-release` passing. Set `"version"` in
`package.json` to the release version, commit and push it, then tag that commit and push
the tag:

```bash
cd projects/rs1-baserom
git tag -a v1.0.0 -m "RS1 Save Editor 1.0.0"
git push origin v1.0.0
```

The tag push starts `.github/workflows/release.yml` on `windows-latest`; watch it in the
repository's Actions tab. When it succeeds, the GitHub Release `RS1 Save Editor <tag>`
holds `Rs1SaveEditor-<version>-win-x64.exe`, `rs1-save-editor-<version>-win-x64.exe`, and
`SHA256SUMS.txt`. To release without pushing a local tag, run the `release` workflow
manually from the Actions tab with the `tag` input set to `vX.Y.Z` (blank uses
`v<package.json version>`); `gh release create --target` creates the tag on the dispatched
commit if it does not exist. Re-running the workflow, or dispatching again for the same
tag, updates the existing release and replaces its assets.

**Verification.** `npm run test:save-editor` runs 50 tests covering byte-for-byte round
trips of all active `.srm` fixture slots, field/checksum validation, the 23 saved template
bodies (parse, encode, validation, raw-view annotations, editable Template Roster cards,
verified magic-column spell checkboxes, and the template-body copy action), the verified
mask decode against real EN masks, map/location bit metadata and presets, the 72-entry
JP/EN area-name table and save-screen area-label selector, API config/open/save/backups/409s and slot
copy, picked/dropped-file endpoints and destination validation, CLI inspect/patch/copy,
`--model` stdin, dry-run/no-change/invalid-edit behavior, and happy-dom UI tests of the
item pickers, spell checkboxes, world/location bit controls, Template Roster editing and
copy, Raw Bytes tab, dark-mode toggle, Browse file-input flow, and drag-and-drop
load/save flow with the destination prompt and remembered destination-folder reuse.
`npm run test:save-editor-exe` runs the portable-exe smoke test separately (1 test).
`npm run save-editor` starts the web app; `npm run save-editor:cli -- --help` shows the CLI
usage.

### 5.26 Global-block audit and the field-map word

This closes the read-only audit of the unmodelled global bytes and the `$7E:1009` map id. The
saved block `slot+0x800..0x9FB` is the exact `$7E:1000-$7E:11FB` image: `saved-slot2.mss`
`memoryManager.workRam` bytes `$1000..$11FB` equal slot 2 of
`work/artifacts/rs1-en-saved-slot2-20261208.srm` byte-for-byte (only `+0x9FC..+0x9FF` checksum and
marker differ). The audit parsed `memoryManager.workRam` from every `.mss` artifact as a
TLV entry and compared 8 active `.srm` slots plus 61 live states (69 blocks total) against
the static code below. Saved fixtures are the JP save, the two EN saves, and all three
`hawk-complete.srm` slots; live evidence includes the map, field, save/reload, spell-bit and
odd-byte states.

**The map id is a field-map word, not `$1681`.** `$1009` is the low byte of a 16-bit field-map
word and `$100A` is its high byte (the map kind/group). The cold field path at `$01:801F`
does `LDX $1009` / `STX $15F0` and calls the map handler `$BAD6`; the same handler copies
`$15F0` into `$1009` (`$01:BB24`, `$01:BB70`) and indexes the 4-byte map-table entries at
`$19:E800` with `(word - $0500) * 4` and `ASL A` twice. That 4096-byte table
(`$19:E800-$19:F7FF`) is byte-identical in JP and EN. `$01:BB0B..$01:BB16` saves the previous
map word and coordinates to `$111D-$1120`; `$01:BB66..$01:BB8F` restores them. The handler
dispatch uses the high byte as `$15F1` for kinds 0-15, and the observed `$100A` values
`06`/`07`/`08` all fall in the 5-8 `$BAD6` arm.

Across the 69 blocks `$100A` is `06` (39), `07` (15) or `08` (15). The word does not equal
`$1681`: Crystal City field states hold `$0612` with `$1681 = 0F`; the EN/JP Frontier map-screen
states hold `$0762` / `$080C` with `$1681 = 08`; the EN/JP Valhalland captures hold `$07A3` /
`$081D` with `$1681 = 0C`; the saved slots hold `$061A`, `$0707`, `$070D`, `$069D` and `$0600`.
The Select viewer changes `$1681` to the viewed region and this word follows the party's
field map instead. `$1009` is therefore the field map id, paired with `$100A` as its kind;
the editor models both bytes together as the 16-bit `world.mapWord` (5.25).

**Live read/write confirmation (2026-12-26).** The word was changed live in both field states
(`rs1-jp-field-20261212.mss`, `rs1-en-field-20261212.mss`) and the CPU was redirected to the
cold field entry at `$01:8016` with a stop at `$01:BB35`. Both states start at `$0612` with
`$1681 = 0F`. Writing `$0712` (high byte `07`, low byte unchanged) produced `$15F0 = $0712`,
`X = $0848` (the `$19:E800` offset for `($0712 - $0500) * 4`) and header `$15E0 = $800D`;
writing `$061A` (low byte `1A`, high byte unchanged) produced `$15F0 = $061A`, `X = $0468`
and header `$15E0 = $8009`. In both cases `$1009-$100A` kept the written word, `$1681` stayed
`0F`, and the original state was restored. The probe is `work/artifacts/scratch/live_fieldmap_word.py`
with raw results in `work/artifacts/scratch/fieldmap-word-live-20261226.json`; this promotes
`field_map_word` from observed to confirmed in both RAM maps.

**Verified unmodelled fields.** These bytes have static code plus save/live evidence:

| Slot offset | WRAM | Width | Field | Evidence |
|---|---|---:|---|---|
| `+0x80D..0x81C` | `$100D-$101C` | 4 x 4 | Four vehicle records: 16-bit field-map word + X + Y | `$01:8466/$01:846C/$01:846F` write coords and record at `(vehicle-1)*4`; `$01:BD6E..$01:BD8E` updates the active vehicle record; `$01:82B3` initializes all four to `$08FE` and `(0x38+i, 0x40)`; the four records are `vehicle_record_1`..`vehicle_record_4` in both RAM maps. `hawk` slot 3 stores ship `$06E5` at `(0x32,0x59)` and `$0800` at `(0x7F,0x7F)` sentinel. |
| `+0x8FB` | `$10FB` | 1 | Vehicle companion byte | Shares both writers with `$10FC` (`$01:8452/$01:8455`, `$01:C065/$01:C068`); read at `$01:8E63`. Equal to `$10FC` in 66/69 blocks; the three vehicle-4 captures hold `$10FB = 00`, `$10FC = 04`. |
| `+0x8FC` | `$10FC` | 1 | Current vehicle: 00 walk, 01 horse, 02 wagon, 03 ship, 04 Lady Luck | `$01:8267`, `$01:8764`, `$01:8C9F`, `$01:BD6E`, `$01:D2F3`; observed 0, 1, 2 and 4 in the fixtures. |
| `+0x91D..0x920` | `$111D-$1120` | 4 | Previous field-map word and coordinates | Saved from `$1009-$100C` by `$01:BB0B..$01:BB16`, restored by `$01:BB66..$01:BB8F` during a map transition. |
| `+0x8ED` bits 4-7 | `$10ED` | 1 nibble | Script-side party/recruit count (nibble index `$A0` in the `$109D` table) | Script VM `$2A A0`/`$2B A0` (`$00:A6AA`/`$00:A6C4`) increments/decrements this nibble; 40 of 67 roster-edit commands pair with it; equals `+0x99D` in all active fixture slots: `hawk-complete.srm` 6 (`0x60`), JP and EN early saves 1 (`0x10`). |
| `+0x922` | `$1122` | 1 | Message speed, low nibble (00 fastest, 0F slowest) | `$00:C5E6` masks it with `0F`; observed 00, 01 and 08 in the fixtures. |
| `+0x927..0x92E` | `$1127-$112E` | 8 | Four 16-bit vehicle X/Y coordinate cache words | Written from `$100B` at `$01:8466` with the same `(vehicle-1)*2` index. Matches the coordinate half of the four `$100D..$101C` records in 68/69 blocks; the exception is the mid-transition `rs1-mapb` state. |
| `+0x933..0x962` | `$1133-$1162` | 48 | 24 map-symbol coordinate pairs (X,Y, 2 bytes each) | Confirmed in the RAM map by `$01:D860`/`$01:D938`/`$01:94DC` reads at base `$1127 + X` with X=12..58; values vary per slot and hold FF/00 sentinels. |
| `+0x99D` | `$119D` | 1 | Active party member count | `$46` (`$C378`) inserts at slot `$119D` and `INC $119D`; `$47` (`$C2CB`) scans `$119D` records and `DEC $119D`. Also read around the `$02:BED8` (`DisplayEngineInitRoll`) rank load and its `$02:BF5F` companion at `$02:BF37/$02:BFBC`; observed 01-06 across the 69-block audit, and the saved fixtures read 1 or 6 and match the `$10ED` high nibble above. |
| `+0x9A3` | `$11A3` | 1 | Save-screen area label id (display only) | Main writer `$01:BC13` copies the map-header byte to `$11A3`; the script command `$66` handler at `$00:AB0C` reads it and indexes the JP `$1C:ED40` / EN `$21:B400` name table. This is a printed label, not the map/location word. Live EN save-screen check: `0x2B` shows Crystal City and `0x29` shows Galessa Steppes. `hawk-complete.srm` slot 1 holds `0x2E` (Isthmus); the JP fixture holds `0x2B` (Crystal City). See 5.29. |
| `+0x9A1` | `$11A1` | 1 | Previous facing/speed byte | Copied from `$11A0` at `$01:BB19`, read at `$01:BB9C` and xor'd with `$10` before restoring `$11A0`. Observed saved values 04/14/84/94. |
| `+0x8FA` | `$10FA` | 1 | Saved scenario mirror | Covered by the `$10FA` entry in the RAM map and 5.18; equals the party record scenario byte in the saves (03 Hawke, 04 Aisha, 00 Albert). |

**Opaque, padding and mode-dependent ranges.** These are preserved by the editor but remain
unassigned or only statistically characterised; do not infer game semantics from them:

| Slot offset | WRAM | Bytes | Observation across 69 blocks |
|---|---|---:|---|
| `+0x899..0x89C` | `$1099-$109C` | 4 | Constant `FF` in all 69 blocks; immediately after the 62-slot inventory but no direct code reference found. |
| `+0x8A9..0x8F9` | `$10A9-$10F9` | 81 | Varying story/progress state, 2-56 nonzero bytes per block. `$10ED` high nibble is the verified script roster count above; the rest has no stable field semantics beyond the `$10F8` good-deed lead from external JP lists (not independently verified here). |
| `+0x8FD..0x91C` | `$10FD-$111C` | 32 | Varying flags, opaque. |
| `+0x921`, `+0x923..0x924` | `$1121`, `$1123-$1124` | 3 | Varying bytes between message speed and event rank; `$1123-$1124` is the separate battle counter used by reserve-character growth (see "The event rank at `$7E:1125-$7E:1126`" in 5.15); `$1121` remains opaque. |
| `+0x92F..0x932` | `$112F-$1132` | 4 | Constant `00` in all 69 blocks. |
| `+0x963..0x983` | `$1163-$1183` | 33 | Varying small values (00, 01, 04, 10, 20, 40, 80, 81, C0, etc.); likely bit/flag state but no direct absolute reference found. |
| `+0x984..0x99C` | `$1184-$119C` | 25 | Constant `00` in all 69 blocks. |
| `+0x99E..0x99F` | `$119E-$119F` | 2 | Varying; opaque. |
| `+0x9A2`, `+0x9A4..0x9AB`, `+0x9AD..0x9B5` | `$11A2`, `$11A4-$11AB`, `$11AD-$11B5` | 18 | Mostly varying display/transition bytes. `$11A4` is written to PPU `$212C` at `$01:B9A2` and equals `1F` in ordinary field states vs `37` in the two Coral Sea ship captures; `$11A8` is `20` vs `02` there. `$11AE` is written from `$15E6` at `$01:BD7F` when a vehicle is active. The rest are opaque (the `$11A3` gap is the area-name id above). |
| `+0x9B6..0x9FB` | `$11B6-$11FB` | 70 | Constant `00` in all 69 blocks; tail of the copied block. |

No checksum or slot-copy code changes were needed for this audit. The editor's byte-preserving
encode path already leaves every offset in these tables unchanged unless a field is edited.

**Generated map warp tables (2026-12-27).** `data/references/rs1-warp-tables.md` is generated by
`tools/build-warp-tables.mjs` from the `map_entrances` table at `$19:E800` (file `0xCE800`, 1,024
four-byte entries for words `$0500-$08FF`: word 0 is `(flags << 12) | record`, word 1 is low byte
X and high byte Y), the 276-word map-record pointer table at `$18:8000` (file `0xC0000`; record
byte `+7` is the area-name id copied to `$7E:11A3`), `tools/save-editor/area-names.csv`, and
`data/gaia/jp/groups.json` (GaiaLabs scene groups). The generated file contains all 64 low-nibble
tables and a header with counts and the classification legend: zero words are `*Unused*`, `$08FE`
and `$08FF` are the `*Previous map (+1 Y)*` and `*Previous map*` sentinels, and record indices
beyond 276 are `*Stale record $xxx*`. The header reports 810 normal entries, 200 unused, 12 stale,
2 sentinels, 812 Gaia-mapped words across 227 scenes and 70 areas, and 7 shared-byte area
mismatches.

The normal-row columns are the low/high word bytes, `Area Map` (the literal record `+7` area-name
label), `Area ID` (the raw `$xx` byte), `Scene` (the Gaia scene key from `groups.json`), `Sub Map`
(manual label) and `Warp Destination` (entry X/Y). Literal record area names stay authoritative:
seven shared-byte alias words load a different area byte than Gaia's canonical scene label, so
the table shows the literal Area Map/Area ID and the Gaia scene separately. Live-checked
2026-12-27: `$0680`, `$0687`, `$068D` load area `$0A` Kant Isle with scene `assassins_guild_01`,
and `$0736`, `$0739`, `$0743`, `$0744` load area `$01` Mazewood with scene `valhalland_01` (Gaia
canonical labels are `$1C` Assassins' Guild and `$24` Valhalland). `Scene` is blank for unused,
stale and sentinel rows; `$08FE`/`$08FF` are listed under `melvir_11`/`melvir_01` in Gaia groups but
remain previous-map sentinels.

Manual `Sub Map` labels and optional `Area Map` overrides live in
`data/references/rs1-warp-tables.labels.json`, keyed by the four-digit word (`0500`-`08FF`); each
entry accepts `subMap` and/or `areaMap`. The sidecar currently holds 54 Sub Map labels and no Area
Map overrides; the retyped `$0530` and `$0538` `*unused*` labels mark void rooms, and `$0530` now
derives its Area Map `Loban` from the record byte `+7` instead of an override. Every label is at
most 24 characters so the debug-en Sub Map preview stays single-line. Edit the sidecar and
regenerate; the generator never rewrites the sidecar, so manual labels survive reruns.
`src/tests/warp-tables.test.mjs` checks all 1,024 words, classification counts, recovered labels,
Gaia scene coverage and sidecar round-trip.

```bash
npm run warp-tables:write   # regenerate data/references/rs1-warp-tables.md
npm run warp-tables:check   # verify the tracked table matches generator output
node tools/build-warp-tables.mjs --write   # direct tool form
node tools/build-warp-tables.mjs --check
```

**Generated map warp-word reference census (2026-12-31).** `data/references/rs1-warp-census.md` is generated by `tools/build-warp-census.mjs` from the JP ROM, `data/jp/code/pool.json`, `data/jp/code/opcodes.json`, `data/jp/text.json` and the extracted GaiaLabs `*_map.asm` files. It classifies all 1,024 field-map words `$0500-$08FF` into 606 referenced, 206 scene-only and 212 dead words. The four runtime lanes are: command-pool entry opcodes `$05-$08` (256 sites, 155 unique words; operand at command address + 1), map-record `_args` little-endian word pairs across 224 extracted lists in 227 files (966 sites, 471 words; five odd-byte lists ignore their trailing unpaired byte), map-object event words including inherited `map-object-copy` entries across 1,376 direct objects and 2,828 copies (2 sites, 2 words: `$05E9` in Melvir and `$056C` in Valhalland), and unique literal `$15F0` stores in bank-$1D event scripts (1 site, 1 word: `$08FF` at `$1D:D51F`). `referenced` means at least one runtime lane names the word; `scene-only` means no runtime site names it but a Gaia scene lists it; `dead` means neither. The town-block lane reads the 16 pointers at `$19:8040` and all 65 sixteen-byte records; 32 records have a `(kind << 8) | param` dispatch word in `$0500-$08FF` (kinds `$05-$07`), but those kinds index the bank-$1D event-script table rather than `$01:8005`, so the report lists them as namespace collisions and excludes them from runtime counts. In particular, `$069A` and `$069B` (Copper Pass) are kind-`$06` town records, not runtime warp references. No live probes were run for this artifact. `src/tests/warp-census.test.mjs` checks the tracked Markdown, all 1,024 classifications, lane totals, object/event references and collision exclusions.

```bash
npm run warp-census:write   # regenerate data/references/rs1-warp-census.md
npm run warp-census:check   # verify the tracked report matches generator output
node tools/build-warp-census.mjs --write   # direct tool form
node tools/build-warp-census.mjs --check
```

**Generated map `_args` stream-to-tile triggers (2026-12-31).** `data/references/rs1-map-args-tiles.md` is generated by `tools/build-map-args-tiles.mjs` from the JP ROM streams, the map records in `system/field/map_record_index.asm`, the extracted GaiaLabs `*_map.asm` lists and the warp tables. It decodes all 227 map records (22,667 stream commands) into 1,104 recording slots: 1,099 args-backed slots plus 5 spill slots that read words after `_args` (`aurefont_07`, `eugenstadt_02`, `mirsaburg_02`, `northpoint_01`, `under_desert_06`). The 224 `_args` lists hold 1,182 pairs; 83 pairs are unused by recording commands, and 5 odd-byte lists ignore their trailing byte. First-match deduplication (`MapRecordedTileFind`) leaves 1,557 effective trigger tiles and ignores 13 later duplicates; `frozen_lake_05` slot 0 is the one recording slot with no in-bounds pattern tile. 29 control `$01` conditionals occur, with only `frozen_lake_01` slot 1 and `tarmitta_01` slot 7 changing when the skip branch is taken. All 22 shared stream-header pairs have recorded slots. The largest shared interior group is `map_stream_16_B1F6` + `map_stream_16_B34F` (6 records: `aurefont_02`, `bruelle_02`, `bruelle_03`, `loban_02`, `melvir_02`, `melvir_03`), whose 8 slots fix the trigger tiles `(7,11)`, `(36,11)`, `(65,11)`, `(94,11)`, `(7,35)`, `(65,35)`, `(97,39)` and `(60,31)` in every record. For `melvir_02` (`map_record_9201`, 8 args pairs) those slots resolve to `$0772`, `$0773`, `$0771`, `$083C`, `$0819`, `$0532`, `$0514` and `$0533`, so the shared layout carries explicit Melvir exit words where `loban_02` uses `$08FE` sentinels in the first five slots. `loban_02` slot 5 at `(65,35)` stores `$0532` (Loban / Outside Locked Room, X: 44 / Y: 38); the matching entry `$052F` lands at `(65,32)` in `loban_02`. Nine records have no recording slots and never advance `$EA`; `crystal_city_01` (`map_record_8228`) is the main case (13 `_args` pairs, 121 drawing commands, zero slots), so its pairs are not step-trigger words. Flood-fill, copy-rect and 4x4 plot warnings (all with bit 0 clear) never create recording slots and cannot affect trigger coordinates. Live-checked in debug-en on 2026-12-31 against `work/build/en/en-debug-en.sfc` (SHA-256 `8babe32c15df63556a13c29cf908b9d5e6d0be6a514c9cfc7ab4c3987dd4007a`): all six shared B1F6/B34F records build a 32-byte recorded list at `$7E:153A` with the byte count at `$7E:188B` (`FieldCmd_Map` sets direct page `$1800`), exactly matching the eight decoded tiles and words; stepping down from the reachable Melvir and Loban entries fired `$0772`, `$0773`, `$0771`, `$083C`, `$0819`, `$076F`, `$0770`, `$0775`, `$0514` and `$0532` at their warp-table destinations, while the shared `$08FE`/`$08FF` rooms restored `$7E:111D-$1120` (`$08FE` with +1 Y). The probe passed 19/19 checks; evidence is in `work/artifacts/scratch/shared-interior-triggers-live.json` and `work/artifacts/scratch/probe_shared_interior_triggers.py`. The decoder's horizontal/vertical line order was corrected on the same day to list the higher coordinate first (`MapPlotHLine`/`MapPlotVLine`), and rectangle outlines follow `MapOpRect`. The shared `map_stream_16_BAA7` + `map_stream_16_BB8B` Palace template (`melvir_07`/`08`/`09`, 8 tiles, slots `$051A`, `$051C`, `$051D`, `$0519`, `$051B`, `$084F`) was also live-checked 11/11: each record builds the same 32-byte list (including the right-to-left `$0519` line `(62,106)`, `(61,106)`, `(60,106)`) and every stepped entry lands at its warp-table destination (`work/artifacts/scratch/palace-interior-triggers-live.json`, `work/artifacts/scratch/probe_palace_interior_triggers.py`). The three rectangle-outline slots (`giants_village_01` `$06B7`, `jewel_beast_02` `$0747`, `tarmitta_01` `$067B`) were also live-checked 6/6: their `$7E:153A` lists match the corrected `MapOpRect` order, stepping onto an outline tile fires `$06B7` -> `old_castle_05` (116,114) area `$27`, `$0747` -> `jewel_beast_01` (27,69) area `$11` and `$067B` -> `sekhet_palace_01` (41,43) area `$3D`, and `tarmitta_01` was in its conditional slot-7-skipped branch (72-byte list, no `$0C62` entry; `work/artifacts/scratch/rect-outline-triggers-live.json`). The conditional-sensitive `frozen_lake_01` slot 1 was also live-checked 8/8 in both flag branches: setting the tested low nibble of `$7E:10D7` to `$7` produced the 8-byte list `[(57,21) $07BD, (53,53) $0C72]`, with a step on (53,53) fading through `$0FF1` and loading `$07BE` (`frozen_lake_02`, 63,60, area `$3F`), while nibble `$0` produced only the 4-byte list `[(57,21) $07BD]` and the same step stayed on `$07C2` with no event; slot 0 fired `$07BD` -> `valhalland_01` (65,110) area `$24` in both branches (`work/artifacts/scratch/frozen-lake-conditional-live.json`, `work/artifacts/scratch/probe_frozen_lake_conditional.py`). Estamir Sewer / South Estamir triggers were also live-checked 29/29 on 2027-01-01 against the same debug-en ROM (`work/artifacts/scratch/probe_estamir_0672_south.py`, `work/artifacts/scratch/estamir-0672-south-live.json`): stepping onto `estamir_sewer_01` slot 0 tile `(40,34)` fired `$0672` -> `estamir_sewer_03` (69,95) area `$3C` with `prevWord=$066C`/`prevXY=(40,34)`, and its `$08FF` tile `(69,99)` returned to `066C` at `(40,34)`; slot 7 `(76,86)` fired `$066B` -> `south_estamir_03` (81,25) area `$19` and `(81,25)` fired `$066C` back to `estamir_sewer_01` (76,87); `south_estamir_01` `(49,38)` fired `$0669` -> `south_estamir_03` (82,11) and `(82,14)` fired `$066A` -> `south_estamir_01` (49,39). `estamir_sewer_03` has the 15-tile all-`$08FF` return list and one active object at `(69,85)` (slot 6, gfx `$27`, event `$00FF`; A sets `$15F0=$00FF` with no window/text), while shared-template `0667` at `(93,85)` uses `$0C43` and opens the Wind magic shop; scene-only `0660`/`0662`/`0668` share `south_estamir_03`'s five-entry list and `0668` is blocked below `(11,92)` by slot 7 object `(11,93)` event `$00FF`. `src/tests/map-args-tiles.test.mjs` checks the tracked Markdown, totals, spill words, zero-slot handling, the B1F6/B34F and BAA7/BB8B interior coordinates and words, line and rectangle-outline order, conditional branch behavior, and the live-check notes.

```bash
npm run map-args-tiles:write   # regenerate data/references/rs1-map-args-tiles.md
npm run map-args-tiles:check   # verify the tracked report matches generator output
node tools/build-map-args-tiles.mjs --write   # direct tool form
node tools/build-map-args-tiles.mjs --check
```

**Generated field-command tables (2026-12-28).** `data/references/rs1-field-command-tables.md` is
generated by `tools/build-field-command-tables.mjs` from the 16-word `field_command_kinds` table at
`$01:BE8C` (file `0xBE8C`, indexed by `($15F1 & 0x0F)` from `FieldCommandDispatch` at `$01:BEAC`)
and the tables its handlers index: reward bytes at `$1D:FAC0` (file `0xEFAC0`, 256 bytes), audio
pointers at `$04:C800` (file `0x24800`, 45 sequence pointers plus 19 zero entries), shop stock at
`$09:AF00` (file `0x4AF00`, 64 x 4 item-id bytes indexed by low byte for `$0C00-$0C3F`) with item
prices at `$1D:F840` (file `0xEF840`, 320 little-endian words for item ids `0-319`, ending at
`$1D:FABF` just before the reward byte table), magic-shop name slots 256-383 at `$1C:D420` (file
`0xE5420`, 10 bytes per slot in `data/jp/item-technique-names.json`), magic prices at `$1D:FA20`
(file `0xEFA20`, 80 words `$FA20-$FABF`), spell records at `$1D:E180` (file `0xEE180`, 80 x 12
bytes `$E180-$E53F`), city-overlay entries at `$09:BC00` (file `0x4BC00`,
32 x 3 bytes) and event-battle records at `$09:AC00` (file `0x4AC00`, 128 x 6 bytes). It lists all
16 word classes (`$0000-$0FFF`), the 256 reward bytes (231 gold, 25 jewel, every byte also an item
id), 128 audio low bytes (45 sequences, 19 zero pointers, 64 out-of-bounds lookups, 128 raw sound
commands), 64 shop entries (228 stocked items, 7 unused), 10 magic schools (80 stock rows across 32
command entries, 12 filler), 32 city-overlay entries, 128 event-battle
records (46 all-`$00FF`) and the `$0Fxx` sub-command/screen-effect parameters. The new
`$0C00-$0C3F` section lists each shop's four item ids, English names (from
`data/jp/item-technique-names.json`) and ROM prices; all-zero entries (`$18`, `$3A-$3F`) are marked
unused (item id 0 is Rapier, so zero bytes would otherwise decode as four Rapiers), and
`event_script_0EBAC6`/`0EBAE5` are the stock and price readers. The `$0C40-$0C5F` section decodes
the magic-shop block: low nibbles 0-9 pick the ten schools (Fire, Water, Earth, Wind, Light, Dark,
Evil, Spirit, Sorcery, Mirage), `0C40-0C49` are the basic shops (`$13:F2 < $50`, pool entry `$0119`,
slots 1-7) and `0C50-0C59` the advanced shops (`$13:F2 >= $50`, pool entry `$011A`, slots 1-8 with
the ultimate); `$1D:EC211` fills the eight name/price rows from name slots `256-383`, the 80-word
`$1D:FA20` price table and the 80 x 12-byte `$1D:E180` spell records (byte `+0 & $3F` shown as
`Level`). Nibbles 10-15 (`0C4A-0C4F`, `0C5A-0C5F`) are filler: the same formula resolves to weapon
technique name slots `336-383`, while the price word runs into the `$1D:FAC0` reward bytes and the
spell record runs past `$1D:E53F` into `$1D:E540`.
The `$0D00-$0DFF` section records the world-map picker (low nibble = region, high nibble =
starting entry; kind-`$0D` entries switch regions; A stores the selected entry word in
`$15F0-$15F1` and sets `$15F2=1`; B restores the opening entry saved at `$7F:5410-$5411` and also
sets `$15F2=1`), and the `$0E00-$0EFF` section separates ordinary battles (`0E00-0E7F`) from
event-battle records (`0E80-0EFF`; `0EFF` is the all-`$00FF` record observed starting the Saruin
battle). Live-checked in debug-en 2026-12-27: `0D00` opened region 0 (5 entries) with Down/Up
moving and wrapping `$36`; the kind-`$0D` entry `0D2D` switched to region D at entry 2 (3 entries);
`0D3F` opened region F at entry 3 (8 entries); and A/B stored the entry word with `$15F2=1`.
The `$0C00-$0CFF` section maps event script 12's eight special checks in order (equality
`$F8/$FD/$2C/$F0/$F4`, then `< $40`, `< $60`, `>= $80`), the `$78` gate that leaves rows
`$60-$77` on the `$0FF1` fallback, and the `$78-$7F` sound/word table path. The `$0C60-$0C7F`
rows now also decode every 16-bit field word through the warp tables (`tools/build-warp-tables.mjs`)
into Area Map, Area ID, Gaia scene, Sub Map and X/Y destination, and resolve each sound byte
through the `$04:C800` audio pointer table. All 32 words resolve to map destinations; the live
`$78-$7F` rows dispatch to Old Castle, Monsters, Constance, Theodore, Aurefont, Mt. Scurve,
Mt. Tomae and Crystal City, while the dormant `$60-$77` rows hold Water D. Temple, Under Desert,
Sekhet Palace, Twinmoon Temp., Estamir Sewer, Melvir sewer passages, Great Pit, Silver's Cave,
Frozen Lake and Melvir South Entrance duplicates.

```bash
npm run field-command-tables:write   # regenerate data/references/rs1-field-command-tables.md
npm run field-command-tables:check   # verify the tracked table matches generator output
node tools/build-field-command-tables.mjs --write
node tools/build-field-command-tables.mjs --check
```

### 5.27 Map and location unlock bit displays

`tools/save-editor/catalog.mjs` now carries the named map and location metadata from 5.23 and
`/api/config` exposes it as `regionBits`, `regionPresets`, `areaConditionBytes`, and
`areaConditionPresets`. The world model stores `world.regionUnlocked` (the 16-bit word at
`slot+0x89D`, `$7E:109D-$109E`) and `world.areaConditions` (the ten bytes at
`slot+0x89F..0x8A8`, `$7E:109F-$10A8`). The previous single-purpose `world.frontier` and
`world.ligau` fields are replaced by the full ten-byte array, which includes both of those
bytes at indices 0 and 9. `encodeSlot` validates the array length and each byte range, writes
all ten offsets, and still preserves unmodeled global bytes. `world.mapId` remains the raw
low byte at `slot+0x809`; its hint now states that the high byte at `+0x80A` is the preserved
kind of the 16-bit field-map word resolved in 5.26.

**Region map bits.** The World & Flags tab draws all 16 bits as named checkboxes, synchronized
with a raw word input and a live summary of unlocked map names. The presets are **Safe maps**
(`0xFB1F`: `$109D=$1F`, `$109E=$FB`), **All maps** (`0xFF1F`: includes fake Ligau bit 10), and
**None** (`0x0000`). Bits 5-7 are the three shared-record Ligau alias slots and stay clear in
both documented map presets. Real fixture values fit the display: `hawk-complete.srm` slots
1-3 hold `0xFB1F`, while the JP save holds `0xE000` (Northpoint, North Rosalia, South
Rosalia).

**Location area bits.** Ten per-country cards render all 80 bits as named checkboxes, each
with a raw byte input, bit-mask label, and an enabled-bit warning area. The metadata follows
the corrected 5.23 split (low nibble for the odd country id, high nibble for the even id;
unused/empty bits shown as empty). Presets are **Safe areas** with the corrected values
`[FF, 37, EF, 7F, 1F, FF, 1F, 1F, 6F, F0]`, **All areas** (`[FF x 10]`), and **None**
(`[00 x 10]`). The three broken bits are flagged in the UI and warn when checked: Doradol
(`$10A0` bit 6 / `0x40`), Iron Rock (`$10A6` bit 5 / `0x20`), and Kant Isle (`$10A7` bit 4 /
`0x10`). `hawk-complete.srm` holds area bytes `9F 37 2A 7F 17 FF 1B 1F 07 E0`; the JP save
holds `00 00 00 7B 15 00 00 00 00 00`.

**CLI and verification.** The batch CLI accepts the bit fields through the same model paths:
`--set world.regionUnlocked=0xFB1F`, `--set world.areaConditions[0]=0xFF`, and so on. Human
`inspect` output decodes the selected region and area names and prints a WARNING line for an
enabled broken bit; JSON output carries `regionUnlocked` and `areaConditions` directly.
`npm run test:save-editor` passes 28 tests, including metadata/mask/preset checks, API config
and save round-trips of the new fields, CLI patch/inspect paths with warning output, and
happy-dom UI coverage of all 16 region checkboxes, all 10 area cards (80 checkboxes), raw-input
synchronization, presets, broken-bit warnings, dirty state, and Revert.

### 5.28 Template roster, party count and add/remove research

Research only; no add/remove feature was implemented. This records what the save format
and the roster handlers already provide for adding or removing party members.

**The save carries the character-template roster.** `SaveSlot_Write` (`$00:8654`) runs two
packed loops before the global `MVN`. Loop 1 copies the six party records: 6 iterations
from `$0000`, stride `$80`, full `0x4C` images, destination `slot+0x000..0x1C7`. Loop 2
runs 23 iterations (`#$0017`) from `$030A` (template record `+$0A`), stride `$80`, and
writes the packed body without the 8-byte name span: span 2 (20 bytes) + `$8702` pack (15)
+ tail (33). Destination is `slot+0x1C8 + id*0x44` for ids `0x00..0x16`
(`slot+0x1C8..0x7E3`). `slot+0x7E4..0x7FF` is never written and reads zero. This corrects
5.13's earlier seven-party-record / 24-overlapping-record reading, which came from
treating the loop counters as inclusive.

| Body offset | Packed-record offset | Content |
|---|---|---|
| `+0x00` | `+0x08` | character/template id (matches `$7E:000A + n*$80` for the party) |
| `+0x01` | `+0x09` | sex/hand byte (`$1E:A208` record byte 0) |
| `+0x02..+0x03` | `+0x0A..+0x0B` | zero |
| `+0x04..+0x05` | `+0x0C..+0x0D` | current HP (`$1E:A209` word) |
| `+0x06..+0x07` | `+0x0E..+0x0F` | max HP (`$C412` stores the same word at WRAM `+$0E` and `+$10`; it grows later) |
| `+0x08..+0x13` | `+0x10..+0x1B` | 12 bytes from `$1E:A20B` (parents, unknown, base stat row) |
| `+0x14..+0x22` | `+0x1C..+0x2A` | the five packed magic/spell columns |
| `+0x23..+0x43` | `+0x2B..+0x4B` | 33-byte tail (weapon slots at `+0x3A..+0x49`) |

The template bodies are current state, not just base recruitment stats. The JP early save
has template 0 (`id 0x00`) at 50/56 HP and base stats `04 05 04 04 05 05 05 04`; the Hawke
endgame save has the same template at 50/682 HP and `20 2a 2e 24 2f 2e 2f 29`, with growth
across the other ids too. Ids `0x00..0x16` are the 23 records `$45`/`$C412` builds from the
60-slot character table at `$1E:A208` (protagonists `0x00..0x07`, subcharacters
`0x08..0x15`, blank `0x16`); ids `0x17` and above are not in the saved template array and
use the `$C412(operand - $17)` rebuild path when inserted by `$46`.

The 8-byte name span (`packed +0x00..+0x07`) is not stored in the template area. `$C412`
builds it from `$1C:E140 + id*8`, which is the name source for a template inserted by `$46`.
An editor adding a member from a template body therefore has to supply the name codes
separately (the existing name data or the ROM table).

**Party count.** `$7E:119D` (saved at `slot+0x99D`, modeled as `world.partyCount`) is the
engine's active-party count. `$46` (`$C378`) copies the template into slot
`$119D` (`$CCDE($119D)` = `$119D * $80`), stores the first unused formation cell from the
preference order at `$C3E9` (`00 03 06 01 04 07 02 05 08`) at `$1000 + ($119D & 0F)`, then
`INC $119D`. `$47` (`$C2CB`) scans `$000A,X` with stride `$80` over `$119D` records, shifts
`$1000-$1005` down and clears `$1005`, writes the outgoing record back to its template
(`$0300 + id*$80` when id `< $17`), compacts records above the hole, and `DEC $119D`. The
`$1000-$1005` array is the formation-cell list (the editor's `world.formation`), not a
character-order list; `$C3E9` is the free-cell preference order.

**Script-side count (`$A0` nibble).** In the script VM, `$2A`/`$2B`
(`$00:A6AA`/`$00:A6C4`) increment/decrement the 4-bit nibble at index `$A0` of the
256-byte table based at `$109D`. `$A0` is even, so the target is the high nibble of
`$109D + ($A0 >> 1)` = `$10ED` (saved at `slot+0x8ED` bits 4-7). Forty of the 67
`$40 46`/`$40 47` roster-edit commands in the command pool are immediately paired with
`$2A A0` or `$2B A0`, and the scripts treat that nibble as their party count. In every
active fixture slot it equals `$119D`:

| Fixture | `slot+0x99D` | `slot+0x8ED` high nibble |
|---|---:|---:|
| `hawk-complete.srm` slots 0-2 | 6 | 6 (`0x60`) |
| `rs1-jp-save-20261208.srm` slot 0 | 1 | 1 (`0x10`) |
| `rs1-en-saved-slot2-20261208.srm` slots 0-1 | 1 | 1 (`0x10`) |
| `rs1-en-save-restored-20261208.srm` slots 0-1 | 1 | 1 (`0x10`) |

Any add/remove edit must update both `slot+0x99D` and the `$8ED` high nibble; changing
`world.partyCount` alone would desync the engine and script counts.

**Recruitment flags.** No per-character recruitment bitfield has been found in the save.
The only verified recruit/party bookkeeping is `$119D` and the `$A0` nibble. The remaining
unmapped nibble table (`slot+0x8A9..0x99C`) and the opaque progress bytes likely hold
quest/recruit gates, but no nibble or bit can be attributed to a character from the current
data; that needs script/log analysis. A save-edited recruit should satisfy the engine's own
roster paths (record, formation, `$119D`, `$10ED`), but story scenes, NPC removal and
dialogue gates are untested and may need matching script flags.

**What an add/remove edit would need (design, not implemented).**

- Add: require `partyCount < 6`; build record `partyCount` from the template body at
  `slot+0x1C8 + id*0x44` and prepend the 8-byte name span; set `formation[partyCount]` to
  the first unused cell from `[0,3,6,1,4,7,2,5,8]` (or a chosen cell); increment
  `partyCount` and the `$8ED` high nibble.
- Remove: find the member by `characterId`; copy its `+0x08..+0x4B` body back to
  `slot+0x1C8 + id*0x44` for ids `< 0x17`; shift later records and formation cells down;
  leave an empty placeholder in the vacated last record (vanilla empty records are mostly
  zero with `+0x0B = 0x80` and `+0x0C..+0x0D = 0x0001`); decrement `partyCount` and the
  `$8ED` high nibble.
- **Editor modeling (implemented 2026-12-16 06:37:06 UTC).** `save-format.mjs` parses the 23
template bodies as `model.templates[0..22]` using the same member-field schema as party
records (without a name span), validates them on encode, and writes each field back at
`slot+0x1C8 + id*0x44 + (packed_offset - 0x08)`. The Raw Bytes tab annotates each template
body field by field (`Template 1 character ID` through `Template 23 WP`) and labels
`0x7E4..0x7FF` as unused zero padding. The **Template Roster** tab (`data-tab="templates"`)
presents all 23 templates as cards with the decoded character name/id/role, offset,
HP/WP, raw record words, labeled attributes, active-element magic columns, and equipped
armor/weapons. Each card has an **Edit** button that opens
an inline editor for that individual 0x44-byte body and switches to **Done**; only one card
is edited at a time. The editor exposes every modeled template field: character ID,
sex/hand, status word, HP/max HP, WP/max WP, reserved word, state gate, all eight stats,
five magic columns (active element, current, max, mask, and the same verified All/None
eight-checkbox spell controls with synchronized numeric mask used by the Magic tab), armor
lead, seven armor item pickers with auxiliary bytes, and eight weapon item pickers with
uses, using the same item-picker search/category controls and numeric validation as the
Party and Magic tabs. Edits patch `slot.model.templates[index]` directly, mark the selected
slot dirty, and flow through the existing Save changes path (checksum recalculation plus
`.bak` backup) or Revert; Done closes the editor without discarding unsaved edits. The
editing card spans the roster grid width and keeps the per-template offset display. Above
the cards, a **Copy template body to a party member** block selects any of the 23 template
sources and any of the six party records; **Copy template body** copies the modeled
0x44-byte body into the target record while preserving the target's 8-byte name codes, its
formation cell, and the active member count, then marks the slot dirty through the normal
Save/Revert path. This is an editor-side body transfer, not an in-game add/remove.
`npm run test:save-editor` passes 43/43, including fixture template values (JP template 0:
50/56 HP and base stats; Hawke template 0: 50/682 HP and grown stats), a template-body edit
round-trip, validation ranges, raw-view annotation checks, a happy-dom Template Roster test
covering all 23 cards and decoded fields, a Template Roster editing test covering per-card
Edit/Done, field edits across every category, live spell checkbox/mask synchronization and
character-ID re-renders, invalid-value blocking, a second template card, dirty state, and
Revert, and a template-body copy test covering the UI transfer, preserved name/formation,
dirty state, and Revert; the format suite covers `copyTemplateToPartyMember` body equality,
name preservation, encode/reparse, and index validation.
- Still open: live verification that a save-edited add/remove survives load, field menus,
  battles and a re-save; the identity of per-character story/recruit flags; template ids
  `0x17+`; and whether the WRAM template name spans are rebuilt on load by a non-JSR path.
  Section 5.28.1 is the concrete live verification plan for a save-edited template body.

#### 5.28.1 Live emulator verification plan for a save-edited template body

Plan only as of 2026-12-16; the live pass is not yet run. It verifies that bytes written by
the Template Roster editor are loaded into the live template roster and are what the game
displays and saves again.

**Fixtures and working copies.** Never edit the `work/artifacts/` fixtures in place. Copy
`work/artifacts/rs1-en-saved-slot2-20261208.srm` to a scratch path and record its SHA-256; use
active slot 2 (file base `0x0A00`; `partyCount = 1`, party record 0 is Aisha and records 1-5
are empty) with template 11 (index 10, character ID `0x0A` Myriam), which is out of party.
For the JP pass copy `work/artifacts/rs1-jp-save-20261208.srm` and use its active slot 1 (the same
`partyCount = 1` and template index 10). Use the matching ROMs and confirm their identity:
EN `roms/romancing-saga-en.sfc` (SHA-1 `855ff97d4a9145c8cea23b4b41e45de1fcfd998b`), JP
`roms/romancing-saga-jp.sfc` (SHA-1 `6ab826e716869d4065307186a09925dde7cd488d`). The save-load
routine `$00:8797` and unpacker `$00:874D` are byte-identical in both ROMs.

**Sentinel edit.** Patch template 11 with values that are valid under the editor and
unambiguous in menus. A deterministic CLI example on the EN working copy (the same model
field names drive the UI edits):

```bash
node tools/save-editor/cli.mjs patch scratch.srm --slot 2 \
  --set templates[10].hp=311 --set templates[10].maxHp=722 \
  --set templates[10].wp=12 --set templates[10].maxWp=34 \
  --set templates[10].stats[0]=71 --set templates[10].stats[1]=62 \
  --set templates[10].stats[2]=53 --set templates[10].stats[3]=44 \
  --set templates[10].stats[4]=35 --set templates[10].stats[5]=26 \
  --set templates[10].stats[6]=17 --set templates[10].stats[7]=88 \
  --set templates[10].magic[2].stored=0 --set templates[10].magic[2].current=34 \
  --set templates[10].magic[2].max=77 --set templates[10].magic[2].mask=3 \
  --set templates[10].armor[1]=130 --set templates[10].armorAux[1]=9 \
  --set templates[10].weapons[0].id=5 --set templates[10].weapons[0].uses=20 \
  --json
```

The body sits at file offset `slotBase + 0x1C8 + 10*0x44 = slotBase + 0x470` (`0xE70` for
EN slot 2, `0x470` for JP slot 1), 0x44 bytes long. The edit leaves `characterId = 0x0A`, so
the decoded name remains Myriam and the 8-byte name span stays separate from the body.

**Loading the edited save.** Use `mesen2-mcp` with the matching ROM and a scratch SRAM
image. Deliver the edited slot either by copying the working `.srm` into the emulator's save
folder before a fresh `load_rom`, or by writing the 0x0A00 slot (or the whole 0x1E00 file) to
`snesSaveRam` at `(slotNumber - 1) * 0x0A00` with `write_memory`; verify the bytes with
`read_memory` and do not let a stale in-RAM SRAM flush overwrite the working copy. Save the
pre-load title/menu state with `save_state_file`, boot to the title Load screen, and load the
edited slot. Clear breakpoints and restore the saved state afterward.

**Breakpoint and WRAM checks.** Set count breakpoints at CPU `$00:8797` and `$00:874D` (not
halting) for the load window. Loading one valid slot should hit `$8797` once and `$874D` 29
times (6 party records plus 23 template records). The template loop starts at `$030A` and
writes record `id` to `$7E:0300 + id*0x80`; for template index 10 the record base is
`$7E:0800`. Saved body bytes map to the live record as follows:

| Saved body | Live WRAM record | Content |
|---|---|---|
| `+0x00..+0x13` | `+$0A..+$1D` | character ID, sex/hand, zero word, HP/max HP, reserved/stateGate, 8 stats |
| (same 8 stats) | `+$1E..+$25` | stat mirror written by the load loop |
| `+0x14..+0x22` | `+$26..+$43` | unpacked five columns: current `+$26..+$2F`, max `+$30..+$39`, masks `+$3A..+$43` |
| `+0x23..+0x43` | `+$44..+$64` | armorLead, 7 armor ID/aux pairs, 8 weapon ID/uses pairs, max WP, WP |

The live name span (`+$00..+$07`) and `+$08/+$09` are not written by the template load
loop. Read them after boot/load and record what they hold; if they equal the `$1C:E140 +
id*8` table the name-span question is answered for this boot path, otherwise note the result
and keep it separate from the body verification. The load loop copies the base stats into
`+$1E..+$25`, but a later equipment recompute may change that mirror; verify the base stat
bytes at `+$14..+$1B` first and compare the mirror with the engine's effective values.

For template 11 (`$7E:0800`), expect these sentinel bytes after load (all other bytes in the
record should match a baseline load of the unedited copy, apart from the conditional
secondary column bytes that the unpacker leaves at zero):

| WRAM offset | Expected byte(s) | Field |
|---|---|---|
| `$080C..$080D` | `37 01` | HP 311 |
| `$080E..$080F` | `D2 02` | max HP 722 |
| `$0814..$081B` | `47 3E 35 2C 23 1A 11 58` | Strength 71, Vitality 62, Dexterity 53, Agility 44, Intelligence 35, Willpower 26, Compassion 17, Charisma 88 |
| `$081E..$0825` | `47 3E 35 2C 23 1A 11 58` at load | stat mirror (may change after equipment recompute) |
| `$082A` | `22` | column 3 Light current 34 (stored=0), primary row |
| `$0834` | `4D` | column 3 Light max 77 |
| `$083E` | `03` | column 3 Light mask 0x03 (bits 0-1) |
| `$0847` | `82` | Body armor item 130 |
| `$0848` | `09` | Body armor auxiliary byte |
| `$0853` | `05` | Weapon 1 item 5 |
| `$0854` | `14` | Weapon 1 uses 20 |
| `$0863` | `22` | max WP 34 |
| `$0864` | `0C` | WP 12 |

**In-game display.** To exercise the live template record in menus, add template index 10
through the engine's own `$46` / `$C378` insert path using the measured direct-call recipe
(DBR `$00`, operand `$1C = 0x0A`, job slot `$129B`, with field state initialized). The
insert should copy `$7E:0800..$087F` into party record 1 (`$7E:0080..$00FF`), write the first
unused formation cell from `[0,3,6,1,4,7,2,5,8]` (expect `3` for the all-zero baseline
formation) at `$7E:1001`, and increment `$7E:119D` from 1 to 2. `$C378` itself does not
update the script-side `$10ED` high nibble; if the test continues into scripts, mirror the
count there (`$2A A0` behavior) before saving. Open the status/magic/equipment menus and
verify the second member shows HP 311/722 and WP 12/34; the Magic page opens Light at 34/77
with the first two Light spells; the equipment page shows Body 130 and weapon 5 uses 20. If
the template record's name span was not populated, record whether the inserted member's name
is blank or garbled and use the editor's `Copy template body` into an existing party record
as a display-only fallback, keeping the WRAM body check as the primary template-load
evidence.

**Save and reload round-trip.** Save the inserted-member scratch state through the game's
normal Save menu into an empty scratch slot (slot 3 for the EN fixture). Dump `snesSaveRam`
with `dump_memory` and verify with `parseSlot` / `checksumInfo` that the new slot has a valid
checksum and `CD CD` marker and that template 11's 0x44-byte body at its slot offset equals
the sentinel-edited body byte for byte; the sentinel column is a primary column, so the
`$8702` packer should round-trip it without loss. Reload the new slot from the title screen
and confirm the edited values load again and the inserted member still appears; optionally
enter a wild battle to confirm the member's HP and magic page survive battle entry.

**Evidence and pass criteria.** Record: scratch-copy SHA-256 before/after, CLI patch JSON,
breakpoint counts (`$8797` = 1, `$874D` = 29 per load), baseline and post-load WRAM dumps
around `$0300-$0E7F`, the `$0800` record bytes/diff, the read of `+$00..+$09` name/transient
bytes, menu screenshots where useful, the post-save SRAM dump and `parseSlot` result, and
the unchanged SHA-256 of every original `work/artifacts/` fixture. Pass requires all sentinel
bytes at the WRAM and in-game checks, exact 0x44-byte template body after re-save, and no
unexplained WRAM differences outside the listed fields. Any failure to load the slot, a
checksum/marker failure, missing sentinel bytes, or a re-saved body that differs is a failed
verification. Run the EN pass first, then repeat the same steps on JP; record any step that
cannot be completed as unverified rather than inferred.

### 5.29 Save-screen area-name table and selector

The save screen's displayed area name is the persisted byte at `slot+0x9A3` (`$7E:11A3`),
not a derivation of the field-map word or coordinates. A live EN test changed this byte in a
scratch save slot and switched the save-screen name between Crystal City (`0x2B`) and
Galessa Steppes (`0x29`) without touching the map word or X/Y. Static code shows the main
writer at `$01:BC13` (`LDA $8000,X; STA $11A3; INX`, a map-header/stream copy) and the
`$00:AB0C` script-command `$66` handler reading the byte. Other screens would need to run
that same command; a read callback on `$11A3` or breakpoint at `$00:AB0C` is still the
direct way to confirm any additional reader.

The name tables are fully located in both ROMs:

| Target | Table | Repeat | Notes |
|---|---|---:|---|
| JP | ROM `$1C:ED40` (file `0xE6D40`) | 8 bytes | 256 entries, `0xFF`-terminated, decoded with `rs1-kana-kanji`; `$00:AB0C` computes `$ED40 + id * 8`. Slots `0x00-0x6B` (108 slots, `0x0E6D40-0x0E70A0`) are the `jp-area-names` text family; `0x6C-0xFF` are non-text data |
| EN | ROM `$21:B400` (file `0x10B400`) | 16 bytes | 256 entries, decoded with `ddst-latin`; EN `$00:AB0C` calls `$20:8AC0` (`ASL A; CLC; ADC #$B400; RTL`) so `id * 8` becomes `id * 16` |

Place names occupy IDs `0x00..0x44` and `0x4D..0x4F` (72 names). IDs `0x45..0x4C` are
blank in both ROMs; `0x50+` hold shared class/gender and spell-description strings in the
same table and are not selectable as areas. Six JP entries end in a shared terminal tile
(`0xF7`), recorded in the canonical charset as the single-character truncation marker `…`;
`tools/save-editor/area-names.csv` stores their conventional full names
(Pirates' Coast, Eugenstadt, Old Castle, Water D. Temple, Silver's Cave, Taralian Village).

**Editor support.** `tools/save-editor/area-names.mjs` loads the static CSV (the editor still
never reads ROM data at runtime), exposes `areaNameEntry`, `areaNameEnglish`,
`areaNameJapanese`, `areaNameSummary`, and passes `areaNames` through `/api/config`.
`save-format.mjs` models the byte as `world.areaNameId` (validated 0-255 and written at
`slot+0x9A3`), and the Raw Bytes inspector annotates `0x9A3` with the current id and
JP/EN name. This byte is a **display-only label**: changing it affects the save-screen name
(and any script that invokes the `$66` text command), not the field-map word, X/Y
coordinates, events, or party location. The World & Flags tab labels the control
**Save-screen area label (display only)** and lists all 72 names
(`English / Japanese - 0xID`) plus an **Unlisted / raw id** option and a 0-255 numeric
input; its status text explicitly notes that the value does not change location. Blank IDs
and non-area IDs are still editable and reported as such. Each
loaded save-slot card also prints `Save-screen label: <English / Japanese> (0xID)` (or a
blank/non-area fallback) from `world.areaNameId`, and the editor summary bar
(`#slot-summary-area`) shows the same line and updates live as the selector changes. The
batch CLI prints `Save-screen area label (slot+0x9A3, display only): ...` in human `inspect`
output, accepts `--set world.areaNameId=0x29`, and includes the decoded area-name and field-map labels
in every active slot's JSON `labels` object. Tests cover the table, ROM-derived fixture ids
(`hawk-complete.srm` `0x2E` Isthmus, JP fixture `0x2B` Crystal City), encode/validation,
config serving, CLI output/patch validation, the Raw Bytes annotation, and UI
selection/raw-input/revert behavior.

### 5.30 Native WinForms save editor (.NET 10)

`tools/save-editor-winforms/` is a native Windows Forms port of the save editor on .NET 10
(`net10.0-windows`). It coexists with the Node web editor: the Core library ports the save
model and file mechanics, and the native shell covers world basics (including region and
area unlock bits), full party editing, magic editing, inventory editing, the template
roster with a template-body copy action, read-only Raw Bytes inspection, the display-only
save-screen area label, searchable item pickers, and a persisted light/dark theme. The
Node editor in `tools/save-editor/` remains the source of the full feature set.

| Path | Role |
|---|---|
| `Rs1SaveEditor.slnx` | Solution containing Core, WinForms, and Core.Tests |
| `src/Rs1SaveEditor.Core/SaveLayout.cs` | Packed layout constants: 3 x `0xA00` slots, `CD CD` marker at `+0x9FE`, 16-bit checksum at `+0x9FC`, 6 `0x4C` party records, 23 `0x44` template bodies, 62 inventory slots, global block offsets |
| `src/Rs1SaveEditor.Core/SaveModels.cs` | POCO save model matching `save-format.mjs`: `ParsedSaveFile`, `SaveSlot`, `SlotModel`, party/template member bodies, weapons, magic columns, inventory, vehicles, world data |
| `src/Rs1SaveEditor.Core/SaveFormat.cs` | Pure parser/encoder: `ChecksumSlot`, `SlotMarkerOk`, `ChecksumInfo`, `ParseSlotModel`, `ParseSlot`, `ParseSaveFile`, `ValidateModel`, `EncodeSlot`, `ReplaceSlot`, `CopyTemplateBodyToPartyMember`; preserves unmodelled bytes and recalculates the destination checksum |
| `src/Rs1SaveEditor.Core/SaveFileService.cs` | `.srm` path validation, SHA-256 stale-file check, `.bak`/`.bak.N` backups, atomic temp-file replace, open and slot-save results |
| `src/Rs1SaveEditor.Core/SaveEditorSession.cs` | UI-agnostic session state: open, first active slot default, slot selection, JSON-baseline dirty tracking, revert, reload, save |
| `src/Rs1SaveEditor.Core/SaveErrors.cs` | `SaveEditorException` and error codes (`Validation`, `NotFound`, `Conflict`, `IoError`, `InvalidOperation`) |
| `src/Rs1SaveEditor.Core/SaveCatalog.cs` | Embedded-catalog lookups: 60 character-table names/roles, 256 item labels/entries with categories and lowercased ID/EN/JP search text, 10 magic elements paired into five columns, 80 verified spell names, kana/kanji name decoding, and raw metadata (seven verified field-map words, 16 region-unlock bits, vehicle names, 16 region-unlock bits with preset values, ten area-condition bytes with 80 named/broken/empty bit flags, preset values, and warning helpers, vehicle names, 72-entry JP/EN area-name table with summary/option/status formatting, and raw item/map/region/area text formatting). Core embeds `data/jp/item-technique-names.json`, `data/common/characters/seed.json`, `data/jp/charset/rs1-kana-kanji.json`, and `tools/save-editor/area-names.csv` as manifest resources. |
| `src/Rs1SaveEditor.Core/SaveRawInspector.cs` | Pure read-only Raw Bytes annotation builder: ordered slot offsets, lengths, labels, and details for party records, all 23 template bodies, template padding, world/vehicle/inventory/area fields, checksum, and slot marker, matching the Node editor's `buildRawAnnotations` |
| `src/Rs1SaveEditor.WinForms/MainForm.cs`, `Program.cs` | Themed native shell with a left rail (Save file card, stacked save slots, World/Party/Magic/Inventory/Template Roster/Raw Bytes section navigation), a scrollable card workspace, and the toolbar Dark/Light mode toggle |
| `src/Rs1SaveEditor.WinForms/MagicColumnsEditor.cs` | Shared five-column magic/spell editor control (active element, current, max, mask, relabeling verified spell checkboxes, All/None) used by both the Magic section and the Template Roster editor |
| `src/Rs1SaveEditor.WinForms/ItemPickerControl.cs` | Reusable searchable item picker: ID/EN/JP search box, category filter, match count, and a pinned `(current)` entry when the selected item is outside the filtered result |
| `src/Rs1SaveEditor.WinForms/EditorTheme.cs` | Light/dark palettes, persisted preference (`%LOCALAPPDATA%\Rs1SaveEditor	heme.txt`), recursive control theming, and the DWM dark title-bar attribute |
| `src/Rs1SaveEditor.WinForms/ThemedControls.cs` | Owner-drawn dark-mode group box, combo box, Template Roster list, and section-page panel; the group box positions its single card child below the caption and fills the last list column to avoid a white header gap |
| `tests/Rs1SaveEditor.Core.Tests/` | xUnit tests for format, file service, session behavior, and catalog lookups |

**Shell scope.** The form opens a `.srm` through the native Open dialog or by dropping one
onto the window. A left rail holds the SAVE FILE card (ellipsized path, size, short
SHA-256, and drop/save hint), three stacked SAVE SLOTS buttons with active/empty state,
stored checksum, gold, party count, and a short `Label 0xID <English name>` area label,
and the SECTIONS navigation (World, Party, Magic, Inventory, Template Roster, Raw Bytes).
The selected slot and section are bold and marked with `> `. The workspace to the right
shows the selected section, or the no-file/inactive-slot message. The bottom status area
keeps the full decoded save-screen label, file size, SHA-256, unsaved indicator, and
message line. The 264px rail plus fixed-width item pickers and field tables set the
preferred minimum window size to 1140x700 and the default size to 1180x840; both are
clamped to the working area of the screen under the cursor (excluding the taskbar) minus
a 24px margin, and the window opens centered in that working area so it leaves a small
margin above the taskbar.
The editor has six sections:

- **World** - gold, jewels, active party members `0-6`, the hex field-map word
  `0x0500-0x08FF`, and the **Save-screen area label (display only)** field. The label id
  lives at slot+`0x9A3` (`$7E:11A3`); the named selector lists all 72 JP/EN entries
  (`English / Japanese - 0xID`) plus an **Unlisted / raw id** option, the raw field takes
  `0-255`, and the status line reports the decoded label or the blank (`0x45-0x4C`) /
  non-area fallback while stating that the id does not change location. Editing the id
  updates the model, dirty state, and bottom summary line live, and refreshes the slot
  card label on save, reload, revert, open, or slot switch; it does not alter the
  field-map word, coordinates, or party location. Slot cards show
  `Save-screen label: <English / Japanese> (0xID)` (or the blank/non-area fallback), and
  the bottom summary line includes the selected slot's label. The row's primary label is
  **Save-screen area label**, with the display-only/offset explanation kept as secondary
  captions. Below it, **Unlocked world maps** (caption `slot+0x89D | $7E:109D-$109E`)
  provides a raw word `0-65535`, **Safe maps** (`0xFB1F`), **All maps** (`0xFF1F`) and
  **None** presets, 16 named checkboxes (`0x0001`..`0x8000`, including the Ligau alias
  bits 5-7 and fake Ligau bit 10), a live `Unlocked: ...` summary, and a hint explaining
  the aliases and fake bit. **Location / area unlock bits** (caption `slot+0x89F..0x8A8 |
  $7E:109F-$10A8`) starts collapsed behind a **Show**/**Hide** toggle whose header shows
  the live broken-bit count (`No broken bits enabled` or `N broken bits enabled`). Its
  body provides **Safe areas** (`FF 37 EF 7F 1F FF 1F 1F 6F F0`), **All areas** (`FF` x
  10), and **None** presets plus ten per-byte cards titled by area name (caption `0x109F |
  slot+0x089F | country ids 4/5 | low nibble = odd id, high nibble = even id`), each with
  a raw byte `0-255` and eight named checkboxes with mask, broken/empty labels, and
  color cues. The raw byte and checkboxes stay synchronized, edits mark the slot dirty
  and survive section/member/template switches, and the three broken bits (Doradol at
  `0x10A0` bit `0x40`, Iron Rock at `0x10A6` bit `0x20`, Kant Isle at `0x10A7` bit
  `0x10`) show their specific warning text whenever enabled; the safe preset leaves
  those and the unused/empty bits clear.
- **Party** - a member selector for the six records, then the full party member editor
  grouped into tightly stacked cards: Character identity (record `+0x08`), Name codes
  (record `+0x00..+0x07`), Vitals, Stats, Armor, Weapons, and **Additional packed fields**
  (collapsed behind a **Show**/**Hide** toggle). Offsets and record ranges live in muted
  secondary captions under each card title. The cards expose character ID `0-59` with the
  character-table name/role, eight name code bytes with a decoded JP preview, HP/max
  HP/WP/max WP, all eight stats (Strength, Vitality, Dexterity, Agility, Intelligence,
  Willpower, Compassion, Charisma), seven armor item/auxiliary pairs, eight weapon ID/uses
  pairs, and the advanced packed fields (sex/hand byte, status word, reserved word, state
  gate word, armor lead byte). Armor and weapon items use the searchable item picker
  described below.
- **Magic** - a member selector and five vertically stacked column cards, titled
  `Column 1 - Fire / Water` through `Column 5 - Sorcery / Mirage` with the byte offsets as
  a secondary caption (for example `record +0x1C current, +0x21 max, +0x26 mask`). Each
  column has an active-element selector, current `0-127`, max `0-255`, raw mask `0-255`
  (label+input pairs wrap atomically), and eight spell checkboxes in the verified bit
  order, plus **All** and **None** buttons. Changing the active element
  keeps the mask byte and relabels the checkboxes for the paired element; editing the
  mask or checkboxes keeps the numeric field and check states in sync.
- **Inventory** - 62 two-byte slots at slot+`0x81D..0x898`, each row showing the slot
  number, slot offset, searchable item picker, and quantity `0-255`. Item ID 255
  (`0xFF`) is the empty marker; raw quantities are preserved until edited.
- **Template Roster** - the 23 saved character-template bodies at slot+`0x1C8..0x7E3`
  (`0x44` bytes each, packed record bytes `+0x08..+0x4B` without the name span). The
  roster list shows template number, character-table name, ID, role, HP/max HP, WP/max
  WP, and slot offset for all 23 bodies; selecting a row loads that body into the
  editor below, which patches the character ID `0-59` (with name/role info), sex/hand
  byte, status word, reserved word, state gate word, armor lead byte, HP/max HP/WP/max
  WP, all eight stats, five magic columns using the shared `MagicColumnsEditor` (same
  verified spell checkboxes and All/None as the Magic section), seven armor item/auxiliary
  pairs, and eight weapon ID/uses pairs. Template bodies store no name bytes; names are
  rebuilt from the 60-slot character table for the character ID. The editor card header
  shows `Template N - Name`, with its body range in a secondary caption (`body at
  slot+0x01C8..0x020B | 0x44 bytes | names are rebuilt from the character table`), and its
  sub-cards use the same short title plus offset-caption pattern as the Party section.
  Edits update the
  selected roster row, character info, and labels live and mark the slot dirty.
  The **Copy template body to a party member** block selects a source template and
  target party member and copies the modeled `0x44`-byte body (character ID, sex/hand,
  status words, HP/WP, stats, magic columns, armor, weapons) into the chosen party
  record without aliasing the source arrays. The target's 8-byte name codes, formation
  cell, and the active member count are kept; the source template and other party
  members are unchanged. The target becomes the selected Party section member, the copy
  target selector follows the selected party member, and the copy source selector resets
  to the selected roster template after a copy, matching the Node editor. Copying is an
  unsaved edit; Revert restores the previous record.
- **Raw Bytes** - read-only annotated hex view of the selected slot at
  slot+`0x0000..0x09FF`. Shows the slot title, base file offset, checksum summary
  (stored/computed and OK/MISMATCH), and a read-only grid with Slot offset, Len, Raw
  bytes (hex), and Annotation columns covering party records/names, all 23 template
  bodies, template padding, formation, gold/jewels, current field-map word, coordinates,
  vehicle records, inventory groups, region/area bits, flags, save-screen area label id,
  checksum, and slot marker. Annotations chunk into rows of at most 16 bytes with
  `(continued)` labels; the section has no editable controls. The grid shows the slot bytes
  as last loaded or saved; unsaved edits show a dirty notice and do not change the grid
  until Save writes them (Save, Reload, Revert, opening, and slot switches refresh the
  snapshot).

**Theme selection.** The toolbar's **Dark mode** / **Light mode** button switches the
window between light and dark palettes without changing the save model, selected slot,
or dirty state. The choice is persisted immediately to
`%LOCALAPPDATA%\Rs1SaveEditor	heme.txt` and restored on the next launch; without a
stored preference the editor follows the Windows color mode, and invalid or unreadable
preference files fall back the same way. Themed surfaces include the toolbar, rail file
card, slot and section buttons, section pages, card group boxes (including fold toggles
and secondary captions), labels, warnings, dirty note, buttons, text/numeric inputs,
owner-drawn combo boxes (which render each item's display label rather than its
index), the Template Roster list
(owner-drawn headers/rows in dark, with the last column widened to fill the header),
and the Raw Bytes grid; disabled buttons in dark mode draw muted text on the button
surface so Revert and Save changes stay readable; the DWM dark title-bar attribute is
applied when supported.

**Searchable item pickers.** Every item field (seven armor and eight weapon pickers in
the Party section, all 62 inventory slots, and seven armor and eight weapon pickers in the
Template Roster editor) uses the same picker as the Node editor: a
search box matching item ID, English name, and Japanese name (case-insensitive,
whitespace-separated tokens), a category filter with the Node catalog's seven ranges
(weapons `0-41`, armor `128-176`, items `64-89`, key items `224-239`, techniques
`42-63, 90-127`, locations/other `177-223, 240-254`, empty `255`, plus all categories),
a live match count (`N match(es)` or `No matches`), and an item dropdown. When the
selected item is not part of the filtered result it stays pinned as the first entry
with a `(current)` suffix so the model value is always visible. Selecting an item
updates the model through the same dirty-tracking path as other fields. Search and
category filters persist across member and template switches, Revert, Reload, and Save;
opening another save file or selecting another slot resets them.

**Reload**, **Revert**, and **Save changes** operate on the selected slot; unsaved
changes are confirmed before opening another file, selecting another slot, reloading,
dropping a file, or closing. Saving verifies the opened file hash (a stale file shows a
conflict message and keeps the edits for Reload), writes a `.bak`/`.bak.N` backup,
replaces the slot atomically, and reports the recalculated checksum. Switching the
Party or Magic member selector or the Template Roster selection preserves edits in the
model, and switching sections, members, or templates refreshes from the same model without
losing unsaved changes; opening another file or selecting another slot also resets the
Template Roster selection to template 1 and the copy selectors to member/template 1.
The World area-label selector, raw id field, status line, region word/checkboxes, and
ten area-condition byte cards reload from the selected model on open, slot selection,
Reload, Revert, and Save.
Core parses, validates, and re-encodes the full model (party, templates, inventory,
world), so unexposed fields survive a save.

**Not yet ported.** CLI commands remain a web-editor feature. The WinForms shell has
native light/dark theme selection.

**Build and verification.** Requires the .NET 10 SDK on Windows. `npm run
save-editor:winforms:test` runs the Core/session/catalog suite (30 tests). `npm run
save-editor:winforms:publish` publishes a self-contained single-file `win-x64` Release
build with `IncludeNativeLibrariesForSelfExtract`, single-file compression, and no PDB to
`work/build/winforms/Rs1SaveEditor.exe` (about 50 MB, unsigned). `.gitignore` covers `bin/`,
`obj/`, and `*.csproj.user`; the `work/build/` output stays ignored. The 30 Core/session/catalog
tests pass with no warnings, the existing Node save-editor suite remains at 50/50, and
the published exe was launched and closed cleanly with window title `RS1 Save Editor`
(exit 0). Temporary in-process harnesses used the real form controls to verify the
Template Roster and copy action (23 roster rows, every editor field, shared magic
control, pickers, copy body/name/formation/count, save reparse, reopen reset; 408
checks), slot-switch selector/filter resets (17 checks), the Raw Bytes section (1,984
checks: every grid row's offset, length, hex, and annotation matched the Node annotation
model across the full 0xA00 slot, read-only controls, fixture party/template/global
values, dirty-notice snapshot behavior, Save refresh/backup, and slot switch), and the
display-only save-screen area label (87 checks: fixture Isthmus/Last Dungeon slot-card
and summary labels, 72 named options plus unlisted, named/raw sync, blank/non-area
fallbacks, raw 0-255 bounds, live summary and dirty notice, Revert, Save
byte/backup/checksum/reparse, slot switching, fallback slot cards after save, and
slot-card text fit), and region/area unlock bits (437 checks: fixture `0xFB1F` word and
`0x109F`/`0x10A0` bytes, 16 region checkboxes, 80 area checkboxes in ten cards, all six
preset buttons, raw/checkbox synchronization, broken-bit warnings and empty/unused
labels, Raw Bytes dirty-notice/snapshot behavior, Revert, Save bytes at `0x89D` and
`0x89F..0x8A8` plus backup/checksum, slot switching, and World-tab/card width fit), and
theme selection (285 checks: light/dark palette values across the form, tabs, groups,
labels, warnings, dirty note, buttons, inputs, combos, grid, and Template Roster list;
toolbar toggle labels/accessibility; `theme.txt` persistence, fresh-launch reload,
case/whitespace normalization, and invalid-preference system fallback; dirty state and
gold retention across toggles; DWM title-bar handle safety; and dark ListView
last-column fill; 12 on-screen captures across all six tabs in both themes confirmed
the rendered layout), and the left-rail layout refactor (153 checks: rail file card,
slot/section buttons and selection markers, section switching, fold toggles and live
broken-bit summary, slot switching, theme surfaces, and horizontal-fit at 1180x840 and
the 1140x700 minimum, plus on-screen captures of World collapsed/expanded, Party, Magic,
Template Roster, and Raw Bytes in light and dark themes), and the combo/button legibility
fix (12 checks: World area selector name and non-index text, Party character/member
selectors and item picker label/category, Magic element selector, Template Roster copy
source/target labels, and disabled Revert/Save changes buttons as ThemedButton in dark
mode, plus light/dark captures of World, Party, and Magic), and the default-window-size
clamp (7 checks on a 1280x720 screen with a 680px working area: default size 1180x656,
minimum 1140x656, and shown bounds vertically centered within the working area with a
12px margin above the taskbar); the harnesses were removed.
Native file-dialog clicks were not automated. RUNBOOK 5.25 remains the reference for the
web editor, and `.github/workflows/release.yml` packages both editors on version tags.

### 5.31 Bank `$1C` text and name tables

The bank `$1C` cluster after the command pool now carries three decoded text families. All
three sit in the same `rs1-kana-kanji` codec and are registered in
`data/jp/tables/index.json`, `data/jp/text.json` and `data/jp/regions.json`.

| Table | CPU span (file) | Shape | Status | Data home |
|---|---|---|---|---|
| `technique-names-80` | `$1C:DE20-$1C:E140` (`0x0E5E20-0x0E6140`) | 80 slots, stride 10 | mapped, text family `jp-technique-names-80` | `data/jp/text.json` |
| `template-names` | `$1C:E140-$1C:E1F8` (`0x0E6140-0x0E61F8`) | 23 slots, stride 8 | mapped, text family `jp-template-names` | `data/jp/text.json` |
| `area-names` | `$1C:ED40-$1C:F09F` (`0x0E6D40-0x0E70A0`) | 108 slots, stride 8 | mapped, text family `jp-area-names`; slots `0x6C-0xFF` are non-text data | `data/jp/text.json` |

**`jp-technique-names-80`.** 80 slots of 10 bytes, 43 non-empty and 37 empty; 196 tokens and
zero unresolved glyphs after the canonical kanji addition below. Slot 61 is the only kanji
slot (`4` + `じゅう` + kanji `0x20` + `撃`, i.e. `4じゅう攻撃`), so this family carries two
kanji pairs in total. The decoded names are attack and technique names (for example `ほのお`,
`ふぶき`, `いなずま`, `どくぎり`, `マヒにらみ`, `のろいのめ`, `トリプルアタック`). The id stays
neutral (`technique-names-80`) because the exact game role is still provisional; the table
sits immediately after the mapped item-name table and immediately before the template names.

**`jp-template-names`.** 23 slots of 8 bytes, 22 non-empty (slot `0x16` is empty) and 88
tokens with zero unresolved glyphs. Slots `0x00-0x15` are Albert, Jamil, Gray, Hawk, Aisha,
Claudia, Barbara, Sif, Diana, Galahad, Myriam, Guella-Ha, Elman, Dowd, Sylvan, Brau, Theodore,
Neidhart, Schiele, Haoran, Jean and Raphael. This is the name source for `$C412`
(`$1C:E140 + id*8`), the 23 saved template records (5.24.8); `$C412` builds the rest of the
record from the character table at `$1E:A208 + id*64`.

**`jp-area-names`.** The table's text block is its first 108 slots (`$1C:ED40-$1C:F09F`, file
`0x0E6D40-0x0E70A0`), 8 bytes per slot: 100 non-empty, 8 empty (`0x45-0x4C`), 18 full, 542
tokens and zero unresolved glyphs. Slots `0x00-0x44` and `0x4D-0x4F` hold the 72 place names,
`0x45-0x4C` are blank, and `0x50-0x6B` hold 28 class/gender strings. Slots `0x6C-0xFF`
(`0x0E70A0-0x0E7540`) are non-text data and stay unmapped. Three kanji came from this block:
`0x37` = `湖` (slot 29 `マラル湖`, EN Lake Malar), `0x16` = `男` (slot `0x60`) and `0x17` = `女`
(slot `0x61`; slot `0x58` is `女戦士`). The six full 8-byte place slots (`0x07`, `0x22`,
`0x27`, `0x32`, `0x37`, `0x3A`) end in `0xF7`, the shared terminal tile; the canonical charset
maps it to the single-character truncation marker `…` so the family round-trips and reads as
truncated. The 72-entry save-screen table in 5.29 is a derived view of the place-name range.

**Canonical charset.** `data/jp/charset/rs1-kana-kanji.json` now has 160 kana, 10 digits and
105 kanji: kanji `0x20` = `攻`, from slot 61 and the Japanese wiki name `4じゅう攻撃`;
`0x16` = `男`, `0x17` = `女` and `0x37` = `湖` from the area-name block; and `0xF7` = `…` as
the area-name terminal marker. The five `rs1-kana-kanji` families' glyph maps
(`jp-monster-names`, `jp-item-technique-names`, `jp-technique-names-80`, `jp-template-names`,
`jp-area-names`) all equal the canonical map, and `check` requires zero unresolved tokens on
each; `jp-town-blocks` remains the separate `rs1-town` font-page family. `node src/cli.mjs
text verify --target=jp --write` records byte-identical round-trip proofs for all five families.

**Registry totals.** JP registers 28 tables (5 prior, the 4 bank-`$1C` tables
`technique-names-80`, `template-names`, `area-names` and `command-pool-boundary`, the 11
bank-`$1E` display-object tables in 5.33, and the 8 bank-`$1D` event-script tables in 5.34)
and 6 text families; EN stays at 5 tables and 3 families. JP declares 102 regions (41
mapped, 61 partial), which the builder merges with the bank partition into 113 pieces: 87,494
mapped bytes (8.34%), 823,372 partial bytes and 137,710 unmapped bytes. The 10 bytes
`$1C:A614-$A61D` between the last pool span and the split word are the separate partial
region `command_pool_gap_1c_a614`; slots `0x6C-0xFF` of `area-names` stay partial as
`area_names_tail_data`.

**Follow-on roadmap and Blue guardrails.** Bank `$1E` display-object and character data is now
mapped in 5.33: the `$1E:8000-$1E:8407` lookup tables, the `$1E:B208`/`$1E:B2E8`/`$1E:C678`
auxiliary views, the `$1E:BDE8` 32 x 4-byte records, the `$1E:D0F8` 256-word pointer table plus
the single extra word at `$1E:D2F8` (`$FE90`, id `$100`), and the 544-stream
`$1E:D2FA-$1E:FEF7` pool; the registered character table at `$1E:A208-$1E:B108` is its
neighbour. Bank `$1D` event/battle data and the dialogue pool are now mapped in 5.34 (the 13
scripts at `$1D:8000` and `$1D:B4C9-$1D:BE2E`, the 26-word secondary table at `$1D:801C`,
the five record tables at `$1D:D900-$1D:F33F`, the `$1D:F550` lead, and the dialogue pool
located inline in the bank-`$1A-$1C` streams). The `$09:AC00` (`0x4AC00`, 128 x 6 B)
event-battle conversation-table lead is checked in 5.32 (structure corroborated, no code
link found). The general `.asm` exporter over the rest of the code index is recorded in
5.35; the bank-`$00` command handlers are already exported as the appendix of
`jp-command-pool.asm` (5.24.10). For the
future all-10-schools Blue build, slot `0x16` is the natural low-risk unused slot: the
character table has populated records at `0x00-0x15`, enemy-data at `0x1C-0x1E`, and the name
table has slot `0x16` empty; the saved template roster covers ids `0x00-0x16` (higher ids are
rebuilt through `$C412(operand - $17)` with no saved template body). All ten schools already
have a layout (`+$26..+$2F` current, `+$30..+$39` max, `+$3A..+$43` masks in Fire, Water,
Earth, Wind, Light, Dark, Evil, Spirit, Sorcery, Mirage order). The critical constraint: the
vanilla save packer `$00:8702` and loader `$874D` persist only one element of each pair (the
primary triple when non-zero, otherwise the secondary triple), so an all-10 Blue loses the
five secondary schools across a vanilla save/reload; a durable build needs a deliberate
code/storage change (the smallest candidate is a Blue-specific load hook that restores the
five dropped schools from a ROM table, with a save-format extension as the more invasive
alternative). Roster edits use command-pool `$40 $46/$47` and `$C378/$C2CB`; character-record
fields `+$15..+$57` remain unmapped and must be mapped before writing Blue stats; graphics
are a separate later inventory.

### 5.32 The `$09:AC00` event-battle conversation-table lead

`data/references/offsets/leads.json` carries a reported table at file `0x4AC00-0x4AEFF` (CPU
`$09:AC00-$09:AEFF`, bank `$09` lower half, below the `bank09_code` region at `$C000`), from
https://w.atwiki.jp/romancing/pages/99.html: six bytes per event battle, first two bytes
pre-battle conversation, last two bytes post-battle conversation, middle two unknown.

What the JP v1.1 ROM shows:

- The 768 bytes decode cleanly as 128 records of three little-endian 16-bit words. `0x00FF`
  is "none" (194 words, no `0xFFFF`); the table is bounded by non-table bytes on both sides
  (`0x4ABF8-0x4ABFF` = `c5 85 89 10 40 a0 08 0a`, and `0x4AF00` starts `04 08 14 81 40 41 42 54`).
- Word-presence patterns `{first, middle, last}`: 39 records carry three values, 26 two, 12
  one, 3 `X-X`, 1 `--X`, 1 `-XX`, and 46 are all `0x00FF`. Active words: first 80 (55
  distinct, `0x00AC-0x03F1`), middle 66 (34 distinct, `0x000D-0x03FE`), last 44 (14 distinct,
  `0x00C3-0x03EF`); every value is `<= 0x03FE`. Frequent values: middle `0x012F` x28 and
  `0x01A0` x5; last `0x02BD` x12, `0x016E` x8 and `0x01A0` x8. Records 32-43 share first
  `0x0123` and last `0x02BD` with a running middle value `0x02B7-0x02C8`. Entry 123 at
  `0x4AEE2` is `01 CB 01 2F 00 FF` (`0x01CB, 0x012F, none`), the wiki's starting address.
- **No code link was found.** No static operand addresses `$AC00` (`AD/AE/AC/BC/BD/B9/BE 00 AC`;
  the one `BC 00 AC` byte match at `0xF1B07` sits in bank `$1E` data), no long operand or
  24-bit pointer names `$09:AC00-$09:AEFF`, no JSL/JMP target, and the only `#$AC00` immediate
  is `LDY #$AC00` at `$01:D1A6`, the loop counter of an unrelated `$01:D1A3` MVN copy routine.

The lead therefore stays `reported`: it is not a region, and its fields remain unproven until a
reader or a live breakpoint identifies them.

### 5.33 Bank `$1E` display-object scripts

Bank `$1E` (bank 30, file `0xF0000-0xFFFFF`) is the display-object data bank. Its script graph
now has a tracked decoder, index and ASCII `.asm` export alongside the already registered
character table (`character_table`, `$1E:A208-$1E:B108`, file `0x0F2208-0x0F3108`). The
`$1E:0000-$1E:7FFF` references in the bank-0/1/2/9 listings (`LDA !>$0x1e0000,X` and friends)
are LoROM work-RAM mirrors of `$7E:0000-$7E:000F`, not bank-`$1E` ROM data.

| Region | CPU span (file) | Shape | Status |
|---|---|---|---|
| `display_object_lookup` | `$1E:8000-$1E:8407` (`0x0F0000-0x0F0408`) | 8-byte class thresholds + 16 bucket words + 16 x 46-byte blocks + 128 words | mapped |
| `display_object_records` | `$1E:BDE8-$1E:BE67` (`0x0F3DE8-0x0F3E68`) | 32 x 4-byte tile records | mapped |
| `display_object_pointers` | `$1E:D0F8-$1E:D2F9` (`0x0F50F8-0x0F52FA`) | 256 pointer words + 1 extra word at `$1E:D2F8` | mapped |
| `display_object_scripts` | `$1E:D2FA-$1E:FEF6` (`0x0F52FA-0x0F7EF7`) | 11,261-byte stream pool, 544 streams | partial (14 unreferenced holes, 215 bytes) |

The **pointer table** at `$1E:D0F8` holds 256 little-endian words for ids `$00-$FF`
(`$02:874A`; 252 distinct pointers, five duplicate pairs: `$18/$F9` = `$D3D5`, `$19/$FA` =
`$D3E4`, `$AA/$FB` = `$F644`, `$D2/$D3` = `$FA3C`, `$00/$AF` = `$FB9A`). The extra word at
`$1E:D2F8` is `$FE90` (id `$100`); `$02:8712` computes `(id + $0100) * 2`, and its only
caller `$02:BA42` reaches it with A = 0, so exactly one extra word is read.
`$1E:D2FA` is already the first stream, not a second pointer table; the values run
`$D2FA-$FE9E` (the `$FD` root crosses `$FE9E` and ends at `$FEB8`; spawned children fill the
rest of the pool).

**Streams.** Roots are the 256 table words plus the extra word `$100` (257 roots). The decoder
follows `$F0` calls (push return `pc+3`, target label `sub_xxxx`), `$F1` returns, `$F9` tail
jumps (target keeps copies of the current call stack and repeat frames), `$44` class gates
(the `+3` fall-through plus a target with copies of the stack and frames), and the spawn
opcodes `$3B`, `$3F`, `$40`, `$41`, `$42`, `$43`, `$FE` and `$D0-$D3` (word at data+1 is a
child script pointer, empty stack). `$F4` repeat-start and `$F6` loop frame push a frame;
`$F5` repeat-end, `$F8` and `$FC` wait; `$F7` loop tail stops the walk; `$FF` ends free. `$FA`
and `$FB` never occur. Descriptor operands at `$10-$13` are data, not script pointers, and are
not followed. Each stream stops on a visited `pc|stack|loops` state.

The walk finds 287 targets (69 `call`, 32 `gate`, 165 `spawn`, 21 `jump`) for 544 streams,
11,809 tokens and 4,943 distinct instruction addresses (69 distinct opcodes; top counts `$7D`
1131, `$F0` 554, `$F4`/`$F5` 538 each, `$40` 533, `$11` 493, `$FF` 454). Stream ends: free 454,
return-top 69, loop-tail 21; all 257 roots end free. No instruction decodes two ways (0
conflicts, 0 overlapping bytes, 0 out-of-bank targets). The 544 streams cover 11,046 of the
11,261 pool bytes (`$1E:D2FA-$1E:FEF7`, exclusive end, 98.09%). The 14 unreferenced holes
(215 bytes) are `D380-D395`, `D3DE-D3E4`, `DBA7-DBB9`, `EB27-EB40`, `F02F-F040`, `F40C-F444`,
`F59C-F5B3`, `F8A1-F8A5`, `F8B2-F8B6`, `F921-F939`, `FA33-FA3C`, `FB09-FB0F`, `FBB9-FBBA` and
`FBC5-FBC6`; no pointer or operand word targets them. `$1E:FEF7-$1E:FFFF` stays unmapped.

**Lookup tables** (`$1E:8000-$1E:8407`, file `0x0F0000-0x0F0408`):

| Table | CPU span | Shape | Code |
|---|---|---|---|
| `display-object-lookup-thresholds` | `$1E:8000-$1E:8007` | 8 bytes `3B 85 C0 E4 F6 FD FF FF` | `$02:B801` binary search, class 0-7 |
| `display-object-lookup-buckets` | `$1E:8008-$1E:8027` | 16 words `0, $28, $54, $84, ..., $3FC` | `$02:B7E0`, bucket 0-15 |
| `display-object-lookup-blocks` | `$1E:8028-$1E:8307` | 16 x 46 bytes (23 words) | `$02:B86E`, stride `$2E` |
| `display-object-lookup-words` | `$1E:8308-$1E:8407` | 128 words | `$02:B880`, 2*(A & $FF) for A >= `$80` |

**Tile records** (`$1E:BDE8`, file `0x0F3DE8`): 32 records of 4 bytes read by
`Bank09_RecordDispatch` (`$09:C6CA`, callers `$09:C6EC`, `$09:C6F5`, `$09:C705`, `$09:C70C`),
which masks its `$D8` argument to 5 bits. Fields: `tileRow` = byte 0 (passed to `$C037`),
`flags` = `(byte 1 >> 3) & $1E` (stored to `$7F:81A2` and the local jump-table index), `arg`
= `byte 1 & $0F`, `word` = little-endian bytes 2-3 (loaded into Y for dispatch). Record 0 is
`29 19 00 00` (`tileRow $29, flags $02, arg $09, word $0000`), record 1 is `11 19 10 00`, and
record 31 is `2B 08 B8 C6` (`tileRow $2B, flags $00, arg $08, word $C6B8`).

**Auxiliary views.** `$09:E40A` (`Bank09_CreateDisplayObject`) reads two 256-byte indexed
views with an 8-bit X: `LDA $1E:B208,X` (`$09:E428`) and `LDA $1E:C678,X` (`$09:E42E`).
`$02:D738` reads `LDA $1E:B2E8,X` after `AND #$FF`, a third 256-byte map. The registered
ranges are the indexed views, and two of them overlap: the `attr` view `$1E:B208-$1E:B307`
has its structured data end at `$1E:B2E7`; the `byteMap` view `$1E:B2E8-$1E:B3E7` starts
there, so bytes `$1E:B2E8-$1E:B307` belong to both views (32-byte overlap; those bytes are
the `04/00` byteMap pattern). The `descriptor` view
`$1E:C678-$1E:C777` also continues past its 256-byte window (structured data from `$1E:C6B8`
onward, `5f 5b` words); only the indexed window is registered. Because the attr and byteMap
views overlap, these three are table-index entries, not regions.

**Tracked code and artifacts.**

| Path | Role |
|---|---|
| `src/lib/display-object-spec.mjs` | 256-entry opcode table with handler, width, name and control-flow class; a test cross-checks every row against `data/references/rs1-bank02-display-object-opcodes.md`. |
| `src/lib/display-object.mjs` | Pointer/table reader, stream walker, index builder, coverage/hole scanner, validator and ASCII `.asm` renderer. |
| `src/commands/objects.mjs` | `npm run objects` summary, `objects --write`, `objects --asm`, `objects --check`, `objects --id=XX`, `--json`; `--target=en` is refused. |
| `data/jp/code/display-objects.json` | Tracked index (257 KB): table, pool, summary, 257 entries, 544 streams, 14 holes, 32 tile records, aux views and lookup tables. |
| `work/artifacts/dump/jp-display-objects.asm` | Generated `.asm` (808 KB, 14,114 lines, gitignored, ASCII-only): roots `obj_00..obj_ff`/`obj_100`, targets `sub_*`/`gate_*`/`spawn_*`/`jump_*`, `pool_hole_*` bytes and `record_00..record_1f`. |
| `src/tests/display-object.test.mjs` | 7 tests: spec drift, tracked census, record/aux/lookup values, decode-vs-tracked equality and ASM determinism, validator tamper cases, CLI and `--id`. |

The index's `tokens` field is a space-separated `ADDR:OP:WIDTH` hex list per stream (for
example `obj_18`: `D3D5:F0:3 D3ED:3E:1 D3EE:44:3 D3F1:40:3 D3F4:F1:1 D3D8:40:3 D3DB:F8:1
D3DC:7D:1 D3DD:FF:1`). `npm run objects:check` validates the tracked index (schema, table,
entries, stream token widths, first/last token vs start/end, coverage/hole/tally/opCount
consistency, records, aux and lookup blocks), and `check` runs the same validator and prints
`JP display objects: 257 pointer entries, 544 streams, 11809 tokens, 11046 bytes decoded, 14
holes, 0 conflicts`. `npm run objects:write`/`objects:asm` regenerate the index and dump from
the JP ROM. The 11 new table-index entries are `display-object-lookup-thresholds`,
`display-object-lookup-buckets`, `display-object-lookup-blocks`, `display-object-lookup-words`,
`display-object-attr`, `display-object-descriptor`, `display-object-byte-map`,
`display-object-pointer-table`, `display-object-extra-pointer`, `display-object-script-pool`
and `display-object-tile-records`.

**Still unmapped in bank `$1E`:** `$1E:8408-$1E:A207` (dense data between the lookup tables and
the character table), the table/message bytes around the aux views (`$1E:B308-$1E:C677` outside
the registered views, `$1E:C778-$1E:D0F7`) and the pool tail `$1E:FEF7-$1E:FFFF`.

### 5.34 Bank `$1D` event/battle data and the dialogue pool

Bank `$1D` (bank 29, file `0x0E8000-0x0EFFFF`) holds the event-script tables, the script pool,
five fixed record tables, the tail data tables and the `$1D:F550` lead. It has a tracked
decoder, index and ASCII `.asm` export (`events`), and the dialogue pool is located: the
dialogue text is inline in the bank-`$1A-$1C` command streams (5.24.9), not in bank `$1D`.

| Region | CPU span (file) | Shape | Status |
|---|---|---|---|
| `event_script_table` | `$1D:8000-$1D:801B` (`0x0E8000-0x0E801C`) | 13 pointer words + `$0000` sentinel | mapped |
| `event_script_secondary_table` | `$1D:801C-$1D:804F` (`0x0E801C-0x0E8050`) | 26 pointer words | mapped |
| `event_script_pool` | `$1D:8050-$1D:D8FF` (`0x0E8050-0x0ED900`) | 22,704 script bytes | partial (tracked decoder 15,460 / 68.09%; `$97F5` table walk 22,322, 382 unknown) |
| `event_record_table` | `$1D:D900-$1D:DEFF` (`0x0ED900-0x0EDF00`) | 128 x 12 bytes | mapped |
| `event_aux_table` | `$1D:DF00-$1D:E17F` (`0x0EDF00-0x0EE180`) | 128 x 5 bytes | mapped |
| `spell_entry_table` | `$1D:E180-$1D:E53F` (`0x0EE180-0x0EE540`) | 80 x 12 bytes | mapped |
| `event_block_table` | `$1D:E540-$1D:F13F` (`0x0EE540-0x0EF140`) | 64 x 48 bytes | mapped |
| `event_word_table` | `$1D:F140-$1D:F33F` (`0x0EF140-0x0EF340`) | 256 x 2 bytes | mapped |

**Script table and entries.** The 13 words at `$1D:8000` (`B6B9 B4C9 B9E9 BD0A BD0E BD25 BD29
BE27 BE2E B5BB B61B BCEF BA05`) tile `$1D:B4C9-$1D:BE2E` with pool tail `$1D:BE42`; word 13 at
`$1D:801A` is `$0000`, and the loader at `$00:DD7C` reads the table (`$00:DD85`/`$00:DD8B` load
`$1D:8000`/`$1D:8001` indexed). The entries keep the 5.15 names (cave-overlay, dungeon-beast-
overlay, cape-rock-overlay, town-forwarder-a/b, plateau-town-overlay, field-overlay-stub,
city-overlay, and unreferenced-4/8/9/10/11). The 13 entry graphs decode 82 segments (50
within-entry), 1,432 entry commands and 2,370 all-segment commands with 0 truncated segments and
0 graph problems; their distinct targets are 63 goto, 26 `script-jsr` and 2 `call` (`01:8005`,
`01:800B`).

**Script-jsr walk.** The 13 entry graphs hold 106 distinct `$05` commands over 26 distinct
targets; the 25 valid secondary graphs add 21 commands and one new target (`$D6BE`), for 127
seed commands and 27 seed targets. From each seed the walk decodes to the pool end `$D900`
and follows both `$02` goto and `$05` script-jsr edges to a fixpoint. It reaches 99 distinct
`$05` targets in 368 segments (27 seed, 270 first reached through goto, 71 through jsr) and
191,902 commands: 214 segments end at `$06` script-return and 154 truncate at `$97F9`
(opcode `$16`, outside the 13-entry table). Together with the entries and secondary roots it
covers 15,460 of 22,704 pool bytes (68.09%); the 7,244 unwalked bytes form 47 holes, the
largest `$97F9-$B331` (6,969 bytes) up to the truncation boundary.

**Secondary table.** The 26 words at `$1D:801C` (`8050 BD05 BE2E BE42 BE47 BE4E BE55 BE94 C06A
C0AA C0C5 C0F5 C111 C14F 8C7C C15B C165 C16F C429 C4A5 C4B6 C177 C4D4 C4F6 C4FF C4E1`) point
into the same pool. 25 decode cleanly (72 segments, 1,126 commands); word 14 (`$8C7C`) is
recorded invalid because the walk truncates at `$97F9` on opcode `$16` and yields no clean
segments. No caller of this table is identified; it sits between the script table and the
first pool byte.

**Embedded `$1D:97F5` pointer table and table-assisted pool map.** A 172-byte, 86-word
little-endian pointer table sits at `$1D:97F5-$1D:98A0`. Every word is unique and points
into the script pool; every target starts on a valid script opcode (61 `$05` script-jsr, 17
`$00` store-address, 5 `$01` store-constant, 3 `$06` script-return). The table is
non-monotonic: word 0 is `$AE43`, word 7 is the minimum `$98A1`, word 78 is `$B31C`, and
word 85 is the maximum `$BCCD`; the last eight words (`$9891-$98A0`) are `$B31C $B33B $B35C
$B3AC $B3E3 $B44B $B466 $BCCD`. `$98A1` is table word 7, not fallthrough code after the
table, and begins `script-jsr $D7E6; $13:B2=1; goto $B1D5` (`$D7E6` tracks as `script-jsr
$D8BD`). Two targets (`$B3E3`, `$B44B`) were already segment starts in the tracked walk,
so the table supplies 84 new roots. Two decoded owners compute the table base in active
bank `$1D`: `$8B3A` computes `$13:9C = $13:D2*2 + $97F5`, `$8B44` dereferences it and
`$8B49` executes `jump-table index $9C`; `$B525` uses the same form with base `$9891`
(word 78). Both jump through the page-`$13` word slot `0x9C` (target word at `$7E:139C`,
read by `$00:DF52`). The strict CFG from entries, secondary graphs and table roots does not
reach either owner, and the live battle probe (below) confirms `$8B3A` executes while
`$B525` remains a static candidate. Adding the 86 roots with their `$02`/`$05` edges raises
the linear walk from 15,460 to 22,322 bytes (98.32%), a 6,862-byte increase, with no
conflicting command boundaries; it also raises the distinct command set from 3,089 to 4,718
(1,629 added by the table targets). The first 4 table bytes (`$97F5-$97F8`) are falsely
covered by the linear overread past `goto $836F`; the true table is the full 172 bytes and
its uncovered tail `$97F9-$98A0` (168 bytes) is the largest remaining gap.

**Record tables.** Each of the five tables ends exactly where the next begins. The 12-byte
table at `$1D:D900-$1D:DEFF` is 128 records (not the 149 implied by the earlier "first `$700`
bytes" count, which is corrected in 5.24.8): `$00:D00D` computes id*12; byte `+0` is read by
`$00:A81E`, `$00:A906`, `$00:AECB` and `$00:CEED` and only ids 64-86 carry its `$40` bit; byte
`+7` (bit `$0C`) is read by `$00:AF0A`/`$00:D328`. The 5-byte table at `$1D:DF00-$1D:E17F` is
indexed `(id & $7F)*5`; byte `+0` is read by `$00:A837`/`$00:A91F` and tested for bit `$08` and
`AND #$07`. The 80 x 12 spell-entry table at `$1D:E180-$1D:E53F` is the one in 5.11: `$00:D854`
draws entries and `$00:D7E3` builds a page from `+$3A` masks; it is indexed `(($51 & $0F)*8 +
$20)*12` and `($1F*8 + $20)*12`, with byte `+0` read by `$00:AE61`/`$00:D65E`/`$00:D80B`/
`$00:D88A` and byte `+7` by `$00:AE9A`/`$00:D35E`. The 64 x 48 table at `$1D:E540-$1D:F13F`
holds 256 x 12-byte records; `$00:D2E0` computes `X = $55*48 + ($56-1)*12`; byte `+0 & $3F` is
compared with `$41` (`$00:D11D`/`$00:D307`), byte `+4 & $FF` with `#$0A` (`$00:D0F2`) and byte
`+7` goes to `$D3A2` (`$00:D31A`). The 256-word table at `$1D:F140-$1D:F33F` is indexed
`($41 & $FF)*2` by `$00:D028`, which loads the word into `$1666` and branches to `$D0AF` when it
is zero; its values are `$0100` x162, `$FA63` x45, `$0300` x30 and ten other words (`$7654`,
`$F543`, `$FC84`, `$FF63`, `$FFA5`, `$FFD5`, `$FFF8`, `$FFFC`, `$FFFD`, `$FFFF`). No field name is
claimed beyond the bytes those readers touch.

**`$1D:F550` lead.** File `0xEF550-0xEF64F` (256 bytes) is 235 zero bytes and 21 bytes equal to
`0x01`, all at `$1D:F630-$1D:F64E`; the wiki claim of one populated byte per monster does not
match the dump. No direct reader targets `$1D:F550`: the only computed writer arm (`$8795` in
the statically unreachable `$877A` block) would land at `$F630+` and was not hit in the Phase 5
live probes. The range is the partial region `event_tail_lead_f550`, and
`data/references/offsets/leads.json` records `evidenceStatus: reported`,
`verification.romStructure: corroborated`, `verification.codeLink: not found`.

**Dialogue pool located.** The dialogue text is inline in the bank `$1A-$1C` command streams
(the 1024-entry pool of 5.24.9), in the `rs1-kana-kanji` codec with `0xFF` as the line break.
The interpreter at `$00:A0A5` reads a stream byte with `$A3C6`. With `$167F` clear, bytes
below `$10` jump to `$A172`, byte `$3F` or a byte `>= $4C` goes to `$A443`, and bytes
`$10-$4B` otherwise dispatch through the 60-word table at `$A1AB` (index `(byte - $10) * 2`).
`$A443` is not a stop: when it sees `$3F` with `$167F` clear it sets `$167F = 1` and returns,
and the next byte is drawn through `$A456`/`$A4B9` as the 2x2-tile kanji glyph (the `$A50F`
path clears `$167F` and builds `((byte << 2) + $0100) & $03FF | $95`); bytes `>= $4C` draw as
single tiles through `$A4B9` (`byte*2` -> word at `$00:9000`; `$FF` is special-cased at
`$A4C1` to copy `$98` to `$96`). The `$3F` table word at `$A223` is only `PLX; JMP $A0D2`
because the byte is intercepted at `$A0B6-$A0B8` before the dispatch; 5.24.2 carries the
correction note.

The tracked command-pool decoder (`src/lib/command-pool.mjs`) is text-aware: `$3F` plus its
index is a two-byte kanji token, bytes `>= $4C` are one-byte glyph tokens, and text runs are
collected per block. The primary census holds 4862 runs (1724 resolved, 3138 unresolved; 2207
in `$1A`, 2038 in `$1B`, 617 in `$1C`; 43440 tokens, 45227 bytes) and 4887 runs with the two
wrap spans. Each run is decoded through the canonical `rs1-kana-kanji` charset and recorded
in `data/jp/code/pool.json` `textRuns`; the `.asm` dump prints the decoded text as `; text`
comments. `data/jp/code/event-scripts.json` `dialoguePool` points at the pool and records the
interpreter. The earlier glyph-only probe (`work/artifacts/_textpool-probe.mjs`, runs of at least 6
glyphs ending at `0xFF`: 258/381/546 runs in banks `$1A`/`$1B`/`$1C`) is superseded by the
tracked decoder counts.

**Tracked code and artifacts.**

| Path | Role |
|---|---|
| `src/lib/event-scripts.mjs` | Script/secondary-table readers, script-jsr walk, record-table constants, lead scan, validator and ASCII renderer. |
| `src/commands/events.mjs` | `npm run events`, `events --write`, `events --asm`, `events --check`, `events --entry=N`, `--json`; `--target=en` is refused. |
| `data/jp/code/event-scripts.json` | Tracked index (100 KB): table, secondaryTable, pool, summary, 13 entries, 26 secondary entries, scriptJsr walk block, 5 record tables, lead block and dialoguePool. |
| `work/artifacts/dump/jp-event-scripts.asm` | Generated `.asm` (14 MB, 195,350 lines, gitignored, ASCII-only): `event_script_XX_*`, `secondary_XX`, `jsr_XXXX` and `seg_XXXX` labels. |
| `src/tests/event-scripts.test.mjs` | Decode-vs-tracked equality, script-jsr walk and ASM determinism, validator tamper cases, CLI and `--entry`. |

The 8 new table-index entries are `event-script-table`, `event-script-secondary-table`,
`event-script-pool`, `event-record-table`, `event-aux-table`, `spell-entry-table`,
`event-block-table` and `event-word-table`. `npm run events:check` validates the tracked index
and `check` runs the same validator (`JP event scripts: 13 entries, 1432 entry commands, 25/26
secondary pointers, 15460 pool bytes covered, 99 script-jsr targets / 368 segments, 5 record
tables, F550 lead 21 nonzero bytes`).

**Remaining bank-`$1D` bytes (mapped 2026-12-20).** After adding the 86 `$97F5` table
roots the script-pool walk covers 22,322 of 22,704 bytes (98.32%); 382 bytes remain
uncovered in 47 gaps:

- `$1D:97F9-$1D:98A0` (168 bytes): uncovered tail of the `$97F5` pointer table (its first
  4 bytes `$97F5-$97F8` are falsely covered by the linear overread).
- Padding (47 bytes): `$1D:C509-$1D:C52F` is 39 zero bytes before the `script-jsr $C8B7` at
  `$1D:C530`, and `$1D:D8F8-$1D:D8FF` is eight `$FF` bytes at the end of the pool tail.
- Unrooted valid script fragment (119 bytes in one gap): `$1D:BEB4-$1D:BF2A` decodes as 29
  commands (repeated `$13:F7` stores and `script-jsr $807C`/`$D7DA`/`$D390`/`$D720`/`$D719`
  chains with `call 01:800B`) and ends at the `$1F` terminator at `$1D:BF2B`; no tracked
  `$02`/`$05` reference enters it.
- The remaining 48 bytes are `$1F` terminator bytes (43 gaps are pure one- or two-byte `$1F`
  runs; `$BEB3`, `$BF2B` and `$C508` are the other three).

**Bank-`$1D` tail data and verified readers.** The remaining non-pool bytes are mapped by
content and their script readers are identified under active bank `$1D`; the record layouts
and field meanings are still open.

| Region | Verified script readers (active bank `$1D`; strict CFG unless noted) | Access and status |
|---|---|---|
| `event_tail_flags_f340` (`$F340-$F44F`) | `$D1FA` (`$F340+$13:BC`), `$D229` (`$F348+$13:BC`), `$84B4` (`$F350+$13:0C`) | byte flags/records; decoded, not reached by the strict CFG |
| `event_tail_ramp_f450` (`$F450-$F46F`) | `$84C1` (`$F450+$13:B1` byte), `$8451` (`$F460+$13:B1` word) | byte ramp; decoded, not reached by the strict CFG |
| `event_tail_rows_f470` (`$F470-$F4AF`) | `$8594` computes `$F470 + 8*$13:67`; `$859E` writes a row byte | writer verified, not reached by the strict CFG |
| `event_tail_zero_f4b0` (`$F4B0-$F54F`) | `$878A`/`$8795`/`$87A9` compute pointers from `$F4B0`; `$87B9`/`$87C1` write 0/1 | `$877A` block has no incoming `$02`/`$05` edge and no live hit; 160 zero bytes remain a zero-run region (mapped) |
| `event_tail_lead_f550` (`$F550-$F64F`) | no direct reader; `$8795` computed arm would land at `$F630+` | only candidate is the unreachable `$877A` block; lead stays `reported` |
| `event_tail_flags_f650` (`$F650-$F67F`) | no direct reader; same `$8795` computed-arm candidate only | 48-byte 0/1 area; no live hit |
| `event_tail_runs_f680` (`$F680-$F73F`) | `$9091` (`$F680`), `$CA52` (`$F680+$13:BB`), `$CA44` (`$F698+$13:BB`), `$92E4` (`$F6B0+$13:B4`), `$92B9` (`$F6F0+$13:B4`), `$9065`/`$9082`/`$90A8`/`$91E9`/`$920D`/`$92CE`/`$9457` (`$F730-$F737` bytes), `$C2B3`/`$BB89` (`$F700+0x20*...`) | byte runs; decoded, not reached by the strict CFG |
| `event_tail_arrays_f740` (`$F740-$FABF`) | `$9573` (`$F740 + var-7f *$13:96`, byte), `$BB01`/`$BC3D` (`$F840 + 2*(*ptr)` words), `$C233` (`$FA20 + 2*(...*$13:BB)` words) | indexed byte/word arrays; decoded, not reached by the strict CFG |
| `event_tail_records_fac0` (`$FAC0-$FF2F`) | core CFG reaches `$B6EF`/`$B728` (`$FBC0`/`$FBD8` 3-byte), `$B783` (`$FD25`), `$B8BA` (`$FBF0+...`), `$B8CB`/`$B905`/`$B930` (`$FC38`/`$FC54`/`$FCB6`), `$B97B`/`$B9C1` (`$FCBD`/`$FD15`), `$8103`/`$8113` (`$FD2D`/`$FD4D`); table graph adds `$CCA4` (`$FF2D`) and `$D30D` (`$FDDD`); dead sites are `$B948` (`$FC30`), `$B5CD`/`$B62D` (`$FAC0`), `$D2FE` (`$FE2C`), `$D31E` (`$FD5D`), `$D3C3`/`$D3D2`/`$D3E3` siblings | strict CFG and table sites above; `$D31E` (`$FD5D+$13:73`) was live-confirmed at frame 25801 reading `$FD95` with `$13:73=$38`; `$13:DD` writes at `$90F9`/`$94A8`/`$934A`/`$D273`/`$D280`/`$D293` and native read by `$00:B4BC` |
| `event_tail_status_text` (`$FF30-$FFEC`) | table graph reaches `$CB7A` (`$FF8D+6*$13:BC`), `$D1C7` (`$FF33`) and `$A114` (`$FF39+$13:CB`); dead sites are `$C987` (`$FF69`), `$CBE9` (`$FFBD+6*$13:BC`), `$A5D0` (`$FF39+6*$13:CB`) and `$AEBA` (`$FF6F`) | kana stat/status-name text; six-byte copies through `$13:B4` |
| `event_tail_zero_ffed` (`$FFED-$FFFF`) | none; `$BE94` and `$D87C` store the immediate `#$FFFF` | 19 zero bytes (mapped) |

`$9E66 and #$F5FF`, `$8319 and #$FF32` and `$C8F1 and #$FDED` are immediate masks, not
readers. The `$877A` block stays unreferenced and unhit, so its `$F4B0`/`$F630` arithmetic is
a static candidate only. The `$B525` owner of the `$9891` table base has no static caller
and zero live hits.

**Phase 5 live probes (2026-12-20).** Evidence:
`work/artifacts/ghidra/phase5-live-probe-evidence-20261220.json`. Mesen2 log breakpoints (no
halting) over saved JP states; the pre-probe snapshot was saved to
`work/artifacts/ghidra/phase5-pre-probe-20261220.mss` and restored after the runs.

- `rs1-battle-live-20261208`, 300 frames (25675 -> 25975): `$1D:8B3A-$8B4A` 25 reads, the
  `$97F5` table 2 reads, `$FAC0-$FF2F` 1 read and WRAM `$13:DD` 2 reads + 2 writes; all other
  tail regions, `$B525` and the `$877A` block zero. Frame 25801: `$8B3A` computes
  `$13:9C = $13:D2*2 + $97F5` with `$13:D2=7`, reads `$1D:9803/$9804 = $98A1` through
  `$00:E477/$00:E486`, then `$8B49` jumps through slot `$9C`. The live `$8B34`/`$8B37` calls
  precede `$8B3A`, while `$8B31` and the `$8B2E goto` precede the snapshot. Frame 25801 also
  reads `$1D:FD95` (`$FDDD` table; value `$18`) with `$13:73=$38` through the `$FD5D+$13:73`
  reader. Frame 25940 writes `$13:DD/$DE = $0C/$CF` (`$CF0C`) from `$D273`; frame 25947 reads
  it at native `$00:B4CB` via `$00:B4C7` (`LDA $00:1300,X`, `X=$DD`).
- Extended 2300-frame run: `$8B3A` 100 reads, `$97F5` 8, `$FAC0-$FF2F` 4, `$13:DD` 6+6;
  `$B525`, `$877A`, `$F550-$67F`, `$FF30` still zero. The record hits include `$FDDB` and
  `$FD91`.
- `rs1-castle-prologue-20261208` (300 frames): all 17 breakpoints zero; the saved state's
  `$7E:139C=$B31C` matches table word 78, supporting `$B525` statically but not proving the
  read.
- Negative probes: `dialogue-pirate-coast-729-20261219`, `dialogue-kanji-266-20261219` and
  `battle-status-pretest-20261213`: all 17 breakpoints zero.

Still undecoded: the record layouts and field meanings for the tail tables, the entry edge
into the `$8B31` chain that reaches `$8B3A`, the caller of `$B525`, and the reachability of
the `$877A` block. The tracked event-script index remains at 15,460 covered bytes (68.09%)
because the `$97F5` table walk and the tail-reader map are documented here, not added to the
index.

### 5.35 General code-index `.asm` export

The general exporter decodes every entry in the selected target's code index
(`data/jp/code/index.json` for JP, `data/en/code/index.json` for EN) to 65816 rows and
renders them in the repository instruction syntax used by the command-handler index
(5.24.10).

| Path | Role |
|---|---|
| `src/lib/code-asm.mjs` | Full 256-opcode 65816 decoder, target-aware entry-point mode lookup with default M=0 X=0, CFG body walk over the indexed span, row-index builder, validator and ASCII renderer for JP and EN. |
| `src/commands/code.mjs` | `npm run code`, `code --write`, `code --asm`, `code --check`, `code --entry=ID`, `--target=jp|en` (default `jp`), `--json`. |
| `tools/ghidra/entry-points-en.json` | EN entry-point table (1,774 records): 1,452 JP-seeded records (JP notes/evidence retained and `bodyRepair` overrides not copied), 255 independent EN records (69 bank-2 routines, 35 bank-2 JSL/RTS far-call wrappers, bank-0 `$8003` JMP slot, 42 bank-0x20 routines, nine bank-0 single-instruction JMP slots `$8006`, `$8009`, `$800C`, `$800F`, `$8018`, `$801E`, `$9803`, `$9806`, `$981B`, the bank-1 helper `$AE35`, and 98 independently decoded partial-bank records: 26 bank-0 dispatch slots, 34 bank-1 handler/table targets and 38 bank-3 branch/tail entries, including the six gap-closing records `$82E2`, `$BFF4`, `$C137`, `$821A`, `$8301` and `$8304`) with EN caller and ROM evidence, 46 reviewed differing-body records (each with `bodyRepair` and 159 decoded call sites), 21 continuation records (16 bank-0 and 5 bank-3 entries with 17 decoded call sites, each with `continuation: true`, including the three EN-only bank-0 wrappers `$FF00`, `$FF10`, `$FF20`), and an `identicalBodies` summary for the 775 byte-identical partial-bank entries (765 seeded and 10 independent), plus 15 `dataBanks` rows for banks 0x21-0x2F; all 1,774 EN code-index entries have a record. |
| `data/jp/code/code-asm.json` | Tracked JP index (1.9 MB): one entry per code-index entry with `id`, `bank`, `address`, `cpuAddress`, `name`, `kind`, `stub`, `evidenceStatus`, `sparse`, `body`, `mf`, `xf`, `modeSource`, `instructions`, `bytes` and `rows` as `ADDR:LENGTH:TEXT` tokens. |
| `data/en/code/code-asm.json` | Tracked EN index (2.1 MB): the same shape for the 1,774-entry EN code index (775 byte-identical partial-bank entries plus 999 other entries). |
| `work/artifacts/dump/jp-code.asm` | Generated JP dump (2.02 MB, 60,929 lines, gitignored, ASCII-only): 6 bank headers, 1,617 `code_bXX_XXXX:` labels, 2,582 `loc_bXX_xxxx:` local branch labels and 1,617 entry headers. |
| `work/artifacts/dump/en-code.asm` | Generated EN dump (2.3 MB, 65,580 lines, gitignored, ASCII-only): 7 bank headers, 1,774 `code_bXX_XXXX:` labels, 2,797 `loc_bXX_xxxx:` local branch labels and 1,774 entry headers. |
| `src/tests/code-asm.test.mjs` | JP and EN decode-vs-tracked equality, ASM determinism, validator tamper cases, CLI check and `--entry`, plus the EN JSR/JSL call-edge match and inside-entry target row-start invariants. |

**Modes and counts.** The code index has 1,617 entries: 1,502 match records in
`tools/ghidra/entry-points.json` (900 MF=0 XF=0 and 602 MF=1 XF=0), while the 115 observed
entries without an entry-point record decode to their indexed count at the default
M=0 X=0. Across all entries that is 1,015 MF=0 XF=0 and 602 MF=1 XF=0; no entry uses XF=1.
The index records 1,502 confirmed entries, 115 observed, 31 stubs and 19 sparse entries.
Across all entries the rows cover 48,566 instructions and 93,872 decoded bytes, matching
the code index instruction count for every entry (1,617 / 1,617). By bank: `$00` 519
entries / 11,788 instructions / 25,084 bytes; `$01` 223 / 9,470 / 19,773; `$02` 490 /
15,669 / 27,325; `$03` 88 / 3,069 / 6,888; `$04` 6 / 598 / 1,223; `$09` 291 / 7,972 / 13,579.

The EN index has 1,774 entries, all 1,774 matching records in `tools/ghidra/entry-points-en.json`
(1,052 MF=0 XF=0 and 722 MF=1 XF=0). Of these, 1,452 are seeded from the JP table: 687 for EN
entries that sit in byte-identical banks or byte-identical external target bodies, and 765
for the byte-identical partial-bank bodies; their notes and evidence retain JP provenance
and `bodyRepair` overrides are not copied. Another 255 are independent EN records confirmed
from direct EN callers and EN ROM decoding: 69 bank-2 routines (shared PHD/PHP/REP #$20
prologue), 35 five-byte JSL/RTS bank-2 far-call wrappers, the bank-0 `$8003` JMP slot, 42
bank-0x20 routines (36 direct caller targets and six internal helpers `$8100`, `$8690`,
`$87E0`, `$8DC0`, `$9330`, `$9480`) whose windows end at CFG boundaries, nine bank-0
single-instruction JMP slots (`$8006`, `$8009`, `$800C`, `$800F`, `$8018`, `$801E`, `$9803`,
`$9806`, `$981B`), the bank-1 helper `$AE35`, and 98 independently decoded partial-bank
records (26 bank-0 dispatch slots, 34 bank-1 handler/table targets and 38 bank-3 branch/tail
entries; 792 instructions / 1,675 bytes / 14 calls in the first 50-entry slice, 1,581
instructions / 3,425 bytes / 102 calls in the deeper 42-entry batch and 135 instructions /
315 bytes / 31 calls in the final 6-entry gap-closing batch). The 775 `bodySource: "byte-identical-body"`
entries (bank 0: 474, bank 1: 222, bank 3: 79) comprise those 765 seeded and 10 independent
records; each is a JP entry in the byte-different banks whose body span matches the EN ROM
byte for byte. The next 46 are JP entry points whose body bytes differ in EN, each carrying
a reviewed EN `bodyRepair` (40 keep the JP span, six trim it at a tail JMP/JML or hook, and
`a01a` keeps the JP span as the one sparse walk). The same review decodes 159 call sites
from the 46 EN bodies (147 entry, 7 inside-entry, 5 trampoline; 0 unresolved), recorded in
`transfer.reviewedEntryPoints`; five retarget to the EN-only wrappers `$FF00`, `$FF10` and
`$FF20`. The 21 continuation records (`continuation: true`) cover the bank-0x20 return
targets and bank-3 targets in partial banks 0 and 3: 16 in bank 0 (`$BEA8`, `$BEAD`,
`$BEC2`, `$BEC7`, `$C6E0`, `$C6F0`, `$CAC5`, `$ED92`, `$ED96`, `$EDBB`, `$EDC8`, `$EDE2`,
`$FF00`, `$FF10`, `$FF20`, `$FF30`) and five in bank 3 (`$8000`, `$8009`, `$8012`, `$BC2C`,
`$BC3C`). The transfer also decodes 17 JSR/JSL call sites from these continuation entries, all
resolved to entries (including the three cross-bank bank-$20 hooks), recorded in
`transfer.continuationEntryPoints`. The EN index records 1,774 confirmed entries, 0 observed, 61 stubs and 20 sparse
entries. Across all entries the rows cover 52,052 instructions and 101,429 decoded bytes,
matching the EN code index instruction count for every entry (1,774 / 1,774). By bank: `$00`
560 entries / 11,729 instructions / 24,976 bytes; `$01` 257 / 11,144 / 23,361; `$02` 490 /
15,669 / 27,325; `$03` 128 / 3,794 / 8,438; `$04` 6 / 598 / 1,223; `$09` 291 / 7,972 /
13,579; `$20` 42 / 1,146 / 2,527. The 15 banks `0x21-0x2F` are data-only rows, not code-ASM
entries.

**Walk rules.** From each entry address, the walk stays inside `[body[0], body[1])` and
follows conditional branches plus `BRA`/`BRL` targets and fallthrough; `JMP`/`JML` end the
entry as tail transfers, and `RTS`/`RTL`/`RTI`/`BRK`/`COP`/`WDM`/`STP`/`WAI` end a path.
`JSR`/`JSL` fall through. The worklist is LIFO depth-first and visits fallthrough before a
conditional branch target, so the `PLP` return path at `$CE17` wins over the earlier `MF=1`
branch join. Bytes inside another declared `function` window from the target's entry-point
table (`entry-points.json` or `entry-points-en.json`) are masked (`label` and `jumptable`
records do not mask), a row that crosses the body end is dropped, and the first mode
reached at a branch reconvergence wins deterministically. This reproduces the indexed
instruction count for all 1,617 JP and 1,774 EN entries.

Reviewed `bodyRepair` extents in `tools/ghidra/entry-points.json` keep three extents stable:
`jp-b09-cda2` at `[$CDA2, $CE24)` (69 instructions / 130 bytes, `RTS` at `$CE23`),
`jp-b01-866f` at `[0x866F, 0xAF0D)` (355 instructions, sparse, `RTS` at `$AF0C`), and
`jp-b01-88ec` at `[0x88EC, 0x8929)` (25 instructions / 61 bytes, `RTS` at `$8928`). The
first two repairs date from 2026-12-19; the 88EC extent and the refreshed 866F extent come
from the 2026-12-23 `$87ED-$8929` indexing pass (see the audit below and 5.15).
`tools/ghidra/entry-points-en.json` adds 46 EN `bodyRepair` records for the differing JP
entries (2026-12-24): 40 keep the JP body span with EN instruction counts, six trim the EN
end at a tail JMP/JML or bank-20 hook, and `en-b00-a01a` keeps its JP span as the one sparse
EN walk. The table also adds 21 continuation records for the bank-0x20 return targets in
partial banks 0 and 3 (including the three EN-only wrappers `$FF00`, `$FF10` and `$FF20`); the
transfer decodes them directly from the EN ROM rather than using `bodyRepair` and adds their
17 decoded call sites. On 2026-12-25 the remaining 775 byte-identical partial-bank bodies (bank 0:
474, bank 1: 222, bank 3: 79) were added as `partial` entries with `transferredFrom` and
`bodySource: "byte-identical-body"` (765 seeded and 10 independent records; 1,566 new call
sites). Ninety-eight independent partial-bank records (`bodySource: "independent-decode"`)
were decoded directly from the EN ROM: the first 50-entry slice (26 bank-0 dispatch-table JMP
slots, 16 bank-1 handler/table targets and 8 bank-3 branch/tail entries; 792 instructions /
1,675 bytes / 14 decoded call sites), the deeper 42-entry batch (15 bank-1 entries: `$800B`,
`$C2DF`, `$C367`, `$CC36`, `$CD8B`, `$D2BC`, `$D2D0`, `$D2D6` and the seven `$F607` handlers
`$F61B`, `$F68E`, `$F701`, `$F774`, `$F7E7`, `$F88E`, `$F937`; 27 bank-3 entries: `$80D4`,
`$820C`, `$8252`, `$8255`, `$850F`, `$8525`, `$856B`, `$85C5`, `$86A4`, `$876A`, `$8AFB`,
`$8B15`, `$8B35`, `$8B45`, `$8B61`, `$8B72`, `$8B8E`, `$8BAD`, `$8BBF`, `$8BD6`, `$8BE9`,
`$8C22`, `$8C70`, `$8C82`, `$99EE`, `$9A12`, `$9A3E`; 1,581 instructions / 3,425 bytes /
102 decoded call sites, 67 existing-entry, 34 new-entry and one inside-entry, 0 unresolved) and
the final 6-entry gap-closing batch (3 bank-1 entries `$82E2`, `$BFF4`, `$C137` and 3 bank-3
entries `$821A`, the `$8301` JMP slot, `$8304`; 135 instructions / 315 bytes / 31 decoded call
sites, 30 entry and one inside-entry, 0 unresolved). Across all three batches that is 2,508
instructions / 5,415 bytes / 147 call sites, 145 entry and two inside-entry. No entry in the current index contains a `BRK`, `COP` or `WDM` terminal row.

**Body-span audit and repair (2026-12-19): `jp-b01-866f` and `jp-b09-cda2`.** The two
terminal rows came from different failures and both are now repaired. The 866F probe also
corrected the bank-1 unowned-gap range to `$87ED-$8929`.

- `jp-b09-cda2` (`Bank09_ResolveTilemapAddress`, repaired 2026-12-19). Its entry-point record
  is MF=0 XF=0 with `window: 130` (`$CDA2-$CE23`), and its evidence already says that window
  was repaired from the earlier 41-byte stop. The prior tracked code-index body was only
  `[$CDA2, $CE20)` (126 bytes, 65 instructions), 4 bytes short of the window. The tail from
  `$CE17` is `PLB; STA $04,S; TSC; CLC; ADC #$0003; TCS; PLA; PLP; PLD; RTS`
  (`$CE17-$CE23`, 10 instructions, 13 bytes). The old FIFO walk reached `$CE17` first
  through the `BEQ $CE17` at `$CDC0` (after `SEP #$20` at `$CDB0`, so MF=1) and decoded
  `ADC #$03; BRK #$1B`; the real return path goes through `PLP` at `$CDF7`, which restores
  the MF=0 status pushed by `PHP` at `$CDDA` after `REP #$20` at `$CDCE`. The repair makes
  the walker LIFO depth-first with fallthrough visited before conditional targets and
  records a reviewed `bodyRepair` (`[$CDA2, $CE24)`, 69 instructions) in
  `tools/ghidra/entry-points.json`, which `tools/ghidra/inventory.mjs` applies so
  `ghidra:index` cannot regress it. The decoded body now has 69 instructions / 130 bytes
  ending `RTS` at `$CE23` (`CE1C:3:ADC #$03`, `CE1F:1:TCS`, `CE23:1:RTS`). The entry note,
  5.15 range table (`$09:CDA2-$09:CE23`), summary totals and tests are updated.

- `jp-b01-866f` (`Bank01_Routine_866F`, repaired 2026-12-19). Its entry-point record was
  MF=0 XF=0 with `window: 17` (`$866F-$867F`) and its note said `Body $866F-$867F`. The
  tracked code-index body was `[$866F, $8AE2)` (1,139-byte span, 21 instructions,
  `sparse: true`), 1,122 bytes past the window, and its last row was `COP #$A9` at `$8AE0`.
  The cause was mode: the opening 17 bytes decode the same in all four modes, so the record
  picked MF=0, while the callees in its opening block and its `$8798` decision tree
  (`86C4`, `8722`, `8764`, `8929`, `8970`, `89B7`, `89FE`, `8C6F`) are all declared MF=1
  entries, and `$8798`/`$8AD0` only decode coherently at MF=1 (MF=0 becomes
  `BIT #$F004 / ASL $7020 / BIT #$06B0` and stops at `$8AE0`). A scratch bank-1 probe at
  MF=1 (`work/artifacts/_probe-866f/`, a copy of the entry table with only `$01:866F` set to
  `mf: 1`, run with `ghidra:bank --bank=1 --work=work/artifacts/_probe-866f --entries=...`)
  found the function with five disjoint chunks owned exclusively by `Bank01_Routine_866F`:

  | Chunk | Bytes | Instructions | Flow |
  |---|---:|---:|---|
  | `$866F-$8680` | 17 | 7 | opens `JSR $86C4`, ends `BRL $8798` and `RTS` at `$867F` |
  | `$8798-$87ED` | 85 | 35 | starts `LDA $1201`, branches to `$8A45`/`$8AD0`/`$8B59`/`$8BE4`, ends `RTS` at `$87EC` |
  | `$8A45-$8C6F` | 554 | 267 | starts `LDA #$10`, branches to `$AE6B`/`$AED7`, ends `BRL $AED7` |
  | `$AE6B-$AEA1` | 54 | 23 | starts `PHK`, entered only from the `$AE6B` branches, ends `RTS` at `$AEA0` |
  | `$AED7-$AF0D` | 54 | 23 | starts `PHK`, entered only from the `$AED7` branches, ends `RTS` at `$AF0C` |

  Total: 355 instructions / 764 bytes, min/max span `$866F-$AF0C` (`[0x866F, 0xAF0D)`,
  10,398 bytes). An exact body-intersection check across all bank-1 functions shows no
  other function intersects any of the five chunks; the sparse neighbours (`$8060`, `$823B`,
  `$8E8C`, `$8FDC`) are disjoint and declared `AEA1`, `AF0D`, `ADC3` and `A943` keep their
  bodies. The four gap blocks were therefore exclusively 866F's at the time and needed no
  shared-block entry; the later 2026-12-23 indexing of `$88EC` branches into them, so both
  routines now carry reviewed `bodyRepair` extents (see the indexing paragraph below). The probe also found one separate unindexed callee, `$AE35-$AE6B` (`FUN_00ae35`,
  23 instructions / 54 bytes, `sources: ["jsr"]`): `JSR $AE35` at `$8ACA` and `$8B53`
  enters it, it calls `$A943` at `$AE49`, and it sits between declared `ADC3` (ends `$AE35`)
  and 866F's `$AE6B` chunk. The scratch report matches the canonical rerun exactly: 866F
  changes from 21 instructions / `[0x866F, 0x8AE2)` to 355 / `[0x866F, 0xAF0D)`, `AE35` is
  added as an observed routine, calls go 425 -> 453 (+28 `JSR`, 0 removed), and bank
  instructions go 8,998 -> 9,355 (+357 = +334 + +23). The corrected unowned gap between
  866F's `$8798-$87ED` chunk and the declared helpers is `$87ED-$8929` (316 bytes), not
  `$87ED-$8A44`: the four declared MF=1 helpers (`8929`, `8970`, `89B7`, `89FE`) tile
  `$8929-$8A45`. `$88E0` lay in that unowned gap and was not in any function at the time;
  it is now an instruction inside `jp-b01-8897` (see the indexing paragraph below). The stale
  `$89FE` evidence string `JSR $01:88E0 in Bank01_Routine_866F` was corrected to the real
  call site `JSR $01:87CB in Bank01_Routine_866F` (second caller `$01:8CC7` in `8C9B`).

**Unowned `$87ED-$8929` gap follow-up (mapped 2026-12-19; indexed 2026-12-23).** The corrected
bank-1 gap is four complete MF=1 XF=0 routines, all linear-clean and ending in `RTS`:
`$87ED-$8842` (35 instructions / 85 bytes, `RTS` at `$8841`), `$8842-$8897` (35 / 85,
`RTS` at `$8896`), `$8897-$88EC` (35 / 85, `RTS` at `$88EB`) and `$88EC-$8929` (25 / 61,
`RTS` at `$8928`), 130 instructions / 316 bytes in total. Each calls the declared helpers
`$8929`, `$8970`, `$89B7`, `$89FE` and `$8C6F`; the first three also branch to `$8A45`,
`$8AD0`, `$8B59` and `$8BE4`. The four are the continuation bodies of four unindexed
17-byte stubs in the `$8680-$86C4` block (7 instructions each): `$8680` ends `BRL $87ED`
at `$868D`, `$8691` ends `BRL $8842` at `$869E`, `$86A2` ends `BRL $8897` at `$86AF`, and
`$86B3` ends `BRL $88EC` at `$86C0` (that stub also calls `$877D` and has `BCS` targets to
`$867F`). `$866F` is the first sibling stub and is the indexed entry.

The dispatcher `$80AF` copies `$0E` to `$08` (`$80B4`/`$80B6`) and, when `$04` bit 7 is
set, runs `LDX $08` / `JSR ($809F,X)` at `$80E7`/`$80E9`. The `$809F-$80AE` table is
eight words: `[866F, 8680, 8691, 86A2, 86B3, 86B3, 86B3, 86B3]`. `$80AF` is reached from
the `$8002` thunk (`BRL $80AF`, `JML $01:8002` at `$00:932F`) and the `$8016` init path
(`BRL $80AF`, `JML $01:8000` at `$00:9333`).

`$88E0` is the `JSR $89FE` instruction inside the `$8897-$88EC` routine, not a routine
entry and not a direct branch or call target. It is statically reachable: table index 3
selects the `$86A2` stub (`BRL $8897`); with the bit 8/4/2 checks skipped as needed,
`BIT #$01` at `$88D8` falls through to `LDA $F6` at `$88DC` and `BNE $88EB` not taken
(so `$F6 = 0`) reaches `$88E0 JSR $89FE`; `$1201 = $01` and `$F6 = 0` is a simple path.
No tracked bank-1 call or code-ASM row targets the gap, and no direct absolute or long
`JSR`/`JMP` or bank-1 LE16 literal points at `$87ED`, `$8842`, `$8897`, `$88EC` or
`$88E0`; reachability is solely through the `$809F` table and the stubs. The gap was
missing code, not dead data, and was indexed on 2026-12-23 as four continuation routines
`jp-b01-87ed`, `jp-b01-8842`, `jp-b01-8897` and `jp-b01-88ec`, four dispatch stubs
`jp-b01-8680`, `jp-b01-8691`, `jp-b01-86a2` and `jp-b01-86b3`, plus their shared helper
`jp-b01-877d` (called by `$86B3`; 15 instructions / 27 bytes). The stubs `$8680`, `$8691`
and `$86A2` decode to 7 instructions / 17 bytes; `$86B3` decodes to 6 instructions / 16
bytes because its final `BRL $88EC` ends the body and the slot trailing `$86C3` byte is an
unreachable `RTS`. `$88E0` remains an instruction (`JSR $89FE`) inside `jp-b01-8897`, not
an entry, and is recorded as that call site. The bank-1 entry-point count rose from 214 to
223 and the JP index from 1,608 to 1,617 routines; the bank-1 report moved 866F's shared
`$8A45-$8C6F`, `$AE6B-$AEA1` and `$AED7-$AF0D` blocks to `Bank01_Routine_88EC`, so both
`jp-b01-866f` and `jp-b01-88ec` carry reviewed `bodyRepair` extents in
`tools/ghidra/entry-points.json` to preserve their bodies.

**Repair implementation and validation.** Both repairs are implemented in the tracked data
and remain reproducible from the Ghidra reports. Do not hand-edit `data/jp/code/code-asm.json`
(it is regenerated by `node src/cli.mjs code --write --asm`) and do not clip `jp-b01-866f`
to its 17-byte window: the `BRL $8798` at `$867C` is a real continuation.

1. `jp-b09-cda2` (implemented 2026-12-19). The walker in `src/lib/code-asm.mjs` runs LIFO
   depth-first with fallthrough visited before conditional targets. A comparison over all
   pre-866F entries keeps every instruction count equal to `data/jp/code/index.json` and
   changes rows only for `jp-b09-cda2` (at `$CE1C` the 3-byte `ADC #$03` with immediate
   `$0003` replaces the old 2-byte `ADC #$03` with immediate `$03`, and `TCS` at `$CE1F`
   replaces the `BRK #$1B` at `$CE1E`). Extending the body end from `$CE20` to `$CE24` gives
   69 rows / 130 bytes ending `RTS` at `$CE23`. The reviewed override is a `bodyRepair`
   block in `tools/ghidra/entry-points.json` (`[$CDA2, $CE24)`, 69 instructions), applied by
   `tools/ghidra/inventory.mjs`; the stale entry note/evidence, 5.15 range table
   (`$09:CDA2-$09:CE23`), 5.35 counts, tests and generated README/docs progress tables are
   updated.

2. `jp-b01-866f` (implemented 2026-12-19). `tools/ghidra/entry-points.json` sets `$01:866F`
   to `mf: 1`, `xf: 0`, keeps `window: 17` as the opening-block window, and refreshes its
   note/evidence with the five chunks, 355 instructions / 764 bytes, the observed `AE35`
   callee and the probe ownership result; the stale `$89FE` evidence site is corrected to
   `$87CB`. The canonical `node tools/ghidra/bank.mjs --target=jp --bank=1` report records
   `866F` at body `[0x866F, 0xAF0D)` / 355 instructions and adds observed `AE35` at
   `[0xAE35, 0xAE6B)` / 23 instructions; `node tools/ghidra/inventory.mjs` then regenerates
   `data/jp/code/index.json`, so `ghidra:index` reproduces the reviewed count.
   `node src/cli.mjs code --write --asm` regenerates `data/jp/code/code-asm.json` and
   `work/artifacts/dump/jp-code.asm`.
   Current totals (after the later index passes, including the 2026-12-23 `$87ED-$8929`
   gap): 1,617 entries (1,502 confirmed, 115 observed, 31 stubs, 19 sparse), 48,566
   instructions / 93,872 decoded bytes, 3,003 call sites, 289 cross-bank edges, 0
   unresolved; bank `$01` 223 entries / 9,470 instructions / 19,773 bytes; modes 1,015 MF=0
   / 602 MF=1 (900 entry-point MF=0 + 115 default MF=0, and 602 entry-point MF=1).
   `jp-b01-866f` has 355 rows / 764 bytes ending `AF0C:1:RTS`; `jp-b01-88ec` has 25 rows /
   61 bytes ending `8928:1:RTS`; `jp-b01-ae35` has 23 rows / 54 bytes ending `AE6A:1:RTS`;
   no entry has a `BRK`, `COP` or `WDM` terminal row. Tests, 5.35 counts, README/docs prose
   and the generated progress/site metrics are updated. The `$87ED-$8929` gap, its four
   dispatch stubs and helper `$877D` are indexed as described in the follow-up above;
   `$88E0` remains the `JSR $89FE` call site in `jp-b01-8897`.

**ASM shape and validation.** Each entry prints as `; id name 0xBB:START-0xBB:END ...`,
mode/source/kind/evidence/sparse/stub and block comments, then `code_bXX_XXXX:`, local
labels `loc_bXX_xxxx:` for in-entry branch targets, rows `0xXXXX  <bytes>  <text>` with
`; -> code_bXX_XXXX Name` comments for indexed targets and `; gap START-END (not part of
this entry)` comments between blocks. The renderer is deterministic and rejects non-ASCII
output. `npm run code:check` validates the JP index and `node src/cli.mjs code --check --target=en`
validates the EN index: schema, target-specific ids/addresses, sorting, row syntax, body
spans, instruction/byte totals and summary/bank totals, cross-checking the source code
index and target entry-point modes when present. `check` runs both validators and prints
`JP code asm: 1617 entries (1502 confirmed, 115 observed), 48566 instructions, 93872 bytes, 19 sparse`
and `EN code asm: 1774 entries (1774 confirmed, 0 observed), 52052 instructions, 101429 bytes, 20 sparse`.
`npm run code:write` regenerates the JP index, `node src/cli.mjs code --write --target=en`
regenerates the EN index, `npm run code:asm` regenerates the JP dump, `node src/cli.mjs code --asm --target=en`
regenerates the EN dump, and `code --entry=jp-b00-e612` or `code --target=en --entry=en-b00-8003`
prints one entry.

`src/tests/code-asm.test.mjs` also enforces two EN call invariants. Every decoded EN
`JSR`/`JSL` instruction must have a matching call edge in `data/en/code/index.json`
(the 13 indirect `JSR ($xxxx,X)` rows are reviewed separately). Every `inside-entry`
call edge must target a decoded code-ASM row start in its named entry; all 25 current
inside-entry edges pass.

### 5.36 JP range map: the 24 outer banks

The range map now partitions every byte of the 24 outer banks `$05-$08`, `$0A-$11`,
`$13-$18` and `$1A-$1F` (786,432 bytes, 75% of the ROM). Banks `$12` and `$19` keep their
existing data-bank rows, and the interior gaps in `$00-$04` and `$09` stay outside this
pass. The JP map declares 102 regions (41 mapped, 61 partial), which the builder merges
with the bank partition into 113 pieces: 87,494 mapped bytes (8.34%), 823,372 partial
bytes and 137,710 unmapped bytes left only in banks `$00-$04`, `$09`, `$12` and `$19`.
Named bytes (mapped + partial) are 910,866 (86.9% of the ROM). Statuses follow evidence,
not the metric: `mapped` requires a direct reader or copy loop that pins the whole span,
or a format round-trip; byte-shape census and unreferenced blocks stay `partial`.

**Per-bank partition.** M = mapped, P = partial; byte counts are file offsets.

| Bank (file range) | Declared regions (status) | Mapped / partial bytes | Basis |
|---|---|---:|---|
| `$05` (`0x28000-0x2FFFF`) | `bank05_audio` (P) | 0 / 32,768 | `$04:C800` entries 10-38 target `$05:81BD-$05:FF98`; no SPC block decode. |
| `$06` (`0x30000-0x37FFF`) | `bank06_audio` (P) | 0 / 32,768 | `$04:C800` 39-44 and `$04:C8C0` 0-7 target `$06:81DD-$06:FF78`. |
| `$07` (`0x38000-0x3FFFF`) | `bank07_audio` (P) | 0 / 32,768 | `$04:C8C0` 8-18 target `$07:8C97-$07:F9B9`. |
| `$08` (`0x40000-0x47FFF`) | `bank08_audio` (P) | 0 / 32,768 | `$04:C8C0` 19-26 target `$08:83A5-$08:DC66`. |
| `$0A` (`0x50000-0x57FFF`) | `bank0a_field_tile_atlas` (P) | 0 / 32,768 | `$01:AF5F` 32-word rows from `$0A:8000,X`, selected by `$19:A800` bit 9 clear. |
| `$0B` (`0x58000-0x5FFFF`) | `bank0b_field_tile_atlas` (P) | 0 / 32,768 | Same reader, `$0B:8000,X` when descriptor bit 9 is set. |
| `$0C` (`0x60000-0x67FFF`) | `bank0c_graphics_8000` (P), `bank0c_tiles_c000` (M) | 16,384 / 16,384 | `$00:E6E8` copies `$0C:C000,X` 0x4000 B to VRAM `$4000`; lower half census only. |
| `$0D` (`0x68000-0x6FFFF`) | `bank0d_tile_blocks` (P) | 0 / 32,768 | 512-byte block pool indexed from `$19:F800`/`$19:FE00` by `$01:D1A3`/`$01:D1EB`. |
| `$0E` (`0x70000-0x77FFF`) | `bank0e_tile_blocks_low` (P), `bank0e_tile_b400` (M), `bank0e_tile_blocks_high` (P) | 512 / 32,256 | `$03:8FE4` loop `$909F` copies `$0E:B400,X` 0x200 B to VRAM `$6000`; rest is block pool. |
| `$0F` (`0x78000-0x7FFFF`) | `bank0f_graphics` (P) | 0 / 32,768 | Tile-like census, entropy 5.6-5.9, no `$0F:` reader. |
| `$10` (`0x80000-0x87FFF`) | `bank10_graphics` (P) | 0 / 32,768 | Tile-like census, no `$10:` reader. |
| `$11` (`0x88000-0x8FFFF`) | `bank11_graphics` (P) | 0 / 32,768 | Tile-like census, no `$11:` reader. |
| `$13` (`0x98000-0x9FFFF`) | `bank13_graphics` (P) | 0 / 32,768 | Tile-like census, no `$13:` reader. |
| `$14` (`0xA0000-0xA7FFF`) | `bank14_graphics` (P) | 0 / 32,768 | Tile-like census, no `$14:` reader. |
| `$15` (`0xA8000-0xAFFFF`) | 15 regions: palette `bank15_palette_{8000,b180,ba40,ccc0}` (P), `{b160,b840,c840,c940,cbe0}` (M); tiles `bank15_tiles_{ca40,cdc0,f7c0}` (P), `{cfc0,d7c0,efc0}` (M) | 11,520 / 21,248 | Direct readers `$01:A899`, `$01:EE2B`, `$01:A8DF`, `$03:90D4`, `$03:8FE4`, `$03:8A64`, `$00:E655`, `$00:C9E9`, `$00:CA8C`, `$00:CAC5`, `$00:CAF7`; unreferenced palette-like blocks stay partial. |
| `$16` (`0xB0000-0xB7FFF`) | `bank16_tilemap_streams` (P) | 0 / 32,768 | `$01:9978` builds bank `$16`/`$17` pointer; `$01:99CB` walks via `$01:9950` handlers. |
| `$17` (`0xB8000-0xBFFFF`) | `bank17_tilemap_streams` (P) | 0 / 32,768 | Same tilemap/display-list walker, second bank. |
| `$18` (`0xC0000-0xC7FFF`) | `bank18_pointer_table` (M), `bank18_records` (P), `bank18_lookup_table` (M) | 1,064 / 31,704 | 276-word sorted pointer table `0xC0000-0xC0227`; 31,704 B records; 256-word LUT `0xC7E00-0xC7FFF`; readers `$01:9824`/`$01:987F`. |
| `$1A` (`0xD0000-0xD7FFF`) | `command_pool_1a` (P) | 0 / 32,768 | Existing 407 primary spans plus wrap span 408. |
| `$1B` (`0xD8000-0xDFFFF`) | `command_pool_1b` (P) | 0 / 32,768 | Existing 464 primary spans plus wrap spans 408 and 873. |
| `$1C` (`0xE0000-0xE7FFF`) | 15 regions: `command_pool_1c` (P), `command_pool_gap_1c_a614` (P), `command_pool_boundary` (M), `command_pool_graphics_1c` (P), `item_technique_names` (M), `command_pool_gap_1c_e5dd0` (M), `technique_names_80` (M), `template_names` (M), `bank1c_name_table_1` (P), `monster_names` (M), `bank1c_name_table_2` (P), `area_names` (M), `area_names_tail_data` (P), `bank1c_tail_7540` (P), `bank1c_tail_padding` (P) | 10,940 / 21,828 | Players/readers in 5.31 and 5.33; `$00:E655`, `$03:89E3`; new text tables decode but are unregistered. |
| `$1D` (`0xE8000-0xEFFFF`) | 19 regions: 8 existing event tables/pool; tail `event_tail_{flags_f340,ramp_f450,rows_f470,lead_f550,flags_f650,runs_f680,arrays_f740,records_fac0,status_text}` (P) and `event_tail_{zero_f4b0,zero_ffed}` (M) | 6,979 / 25,789 | Tail classified in 5.34 with verified script readers under active bank `$1D` and live `$8B3A`/`$FD5D`/`$13:DD` evidence; the `$877A` block and `$B525` remain static-only, and the F550 lead stays reported. |
| `$1E` (`0xF0000-0xF7FFF`) | 15 regions: `display_object_lookup` (M), `bank1e_8408_data` (P), `bank1e_20a3_zero` (M), `character_table` (M), `bank1e_b108_table` (P), `display_object_aux_views` (P), `bank1e_b3e8_data` (P), `display_object_records` (M), `bank1e_be68_data` (P), `bank1e_c668_zero` (M), `display_object_descriptor_table` (P), `display_object_pointers` (M), `display_object_scripts` (P), `display_object_pool_overhang` (P), `display_object_tail_pad` (P) | 5,887 / 26,881 | Existing 5.33 regions plus gaps; `$09:E428`/`$09:E42E`/`$00:961E`/`$02:D738`/`$02:E05E` readers; aux views overlap. |
| `$1F` (`0xF8000-0xFFFFF`) | `bank1f_tiles_8000` (M), `bank1f_tiles_c000` (M), `bank1f_tiles_f900` (M), `bank1f_tiles_fc80` (M), `bank1f_tail` (P) | 32,704 / 64 | `$03:892C` loop `$89CC`, `$03:9C2E` loops `$9C37`/`$9C4E`, `$03:8FE4` loop `$9053`, `$03:97FE` loop `$992A`. |

**Largest unknown or partial blocks in the 24 banks.** All entries below remain `partial`; confidence is in the classification, not in decoded semantics.

| Region | File range | Bytes | Classification | Evidence | Confidence |
|---|---|---:|---|---|---|
| `bank05_audio` .. `bank08_audio` | `0x28000-0x47FFF` (4 regions) | 131,072 | Audio, SPC700 data | Bank-4 `$04:C800`/`$04:C8C0` triples target the four banks; no block decode. | Low |
| `bank0a_field_tile_atlas`, `bank0b_field_tile_atlas` | `0x50000-0x5FFFF` (2) | 65,536 | Graphics, 16-bit tile atlas | `$01:AF5F` 32-word row copy; `$19:A800` descriptor bit 9 selects the bank. | Medium |
| `bank0d_tile_blocks` | `0x68000-0x6FFFF` | 32,768 | Graphics, 512-byte tile blocks | `$01:D1A3`/`$01:D1EB`/`$01:D24C` address `$8000 + (id & $3F)*0x200`; descriptors at `$19:F800`/`$19:FE00`. | Medium |
| `bank0f_graphics` .. `bank11_graphics`, `bank13_graphics`, `bank14_graphics` | `0x78000-0x8FFFF`, `0x98000-0xA7FFF` (5) | 163,840 | Graphics, tile-like tiles | Range census only (entropy 5.6-5.9, 29-34% zero); no direct long operand in indexed code. | Low |
| `bank16_tilemap_streams`, `bank17_tilemap_streams` | `0xB0000-0xBFFFF` (2) | 65,536 | Data, tilemap/display-list bytecode | `$01:9978` selects bank by `$15E6`/`$15E4` sign; `$01:99CB` walks through `$01:9950` handler table. | Medium |
| `bank18_records` | `0xC0228-0xC7DFF` | 31,704 | Data, pointer-targeted records | 276-word pointer table targets `$8228-$FD75`; final 138 B `$FD76-$FDFF` has 127 nonzero. | Medium |
| `bank0e_tile_blocks_high` | `0x73600-0x77FFF` | 18,944 | Graphics, 512-byte tile blocks | Same `$19` descriptor block pool; only `$0E:B400` (0x200 B) is direct-loaded. | Medium |
| `bank0c_graphics_8000` | `0x60000-0x63FFF` | 16,384 | Graphics, tile-like lower half | Entropy 6.16, 22.1% zero, no `$0C:` operand; paired with direct-loaded `$0C:C000`. | Low |
| `bank0e_tile_blocks_low` | `0x70000-0x733FF` | 13,312 | Graphics, 512-byte tile blocks | Same block pool; descriptor index formula only. | Medium |
| `bank15_palette_8000` | `0xA8000-0xAB15F` | 12,640 | Table, palette-data head | 94.5% palette-like words (5,974/6,320), 244 zero words; no direct reader. | Medium |
| `bank1e_8408_data` | `0xF0408-0xF20A2` | 7,323 | Data, dense tables | 5,894 nonzero; leading 1 KB entropy 7.48; no reader; bounded by lookup and zero pad. | Low |
| `command_pool_graphics_1c` | `0xE2E22-0xE4A1F` | 7,166 | Graphics, clipped gap | `$03:89E3` reads `$1C:AE20,X` 8 KB to VRAM `$2000`; source overlaps boundary word and item names (open boundary). | Medium-High |
| `bank15_palette_ba40` | `0xABA40-0xAC83F` | 3,584 | Table, palette-like block | 1,792/1,792 words palette-like, 18 zero words; no direct reader. | Medium |
| `display_object_descriptor_table` | `0xF4678-0xF50F7` | 2,688 | Table, indexed view plus extension | `$09:E42E` indexes `$1E:C678,X`; structured `5f 5b` words from `$1E:C6B8`; extension reader not separate. | Medium |
| `bank1c_tail_7540` | `0xE7540-0xE7F7F` | 2,624 | Data, mixed tail | 1,251 `$FF`, 2 zero; kana-like runs near `0xE7A00`/`0xE7D00`; no reader. | Low |
| `bank1e_b3e8_data` | `0xF33E8-0xF3DE7` | 2,560 | Data, bitplane/flag patterns | Chunk entropies 4.63/4.11/3.05, 1,083 zero, 44 `$FF`; no reader. | Low |
| `bank15_tiles_f7c0` | `0xAF7C0-0xAFFFF` | 2,112 | Graphics, tail tiles | 75.2% palette-like words, 461 zero words; no `$15:` operand at or above `$F7C0`. | Low |
| `bank1e_be68_data` | `0xF3E68-0xF4667` | 2,048 | Data, nonzero block | 1,741 nonzero, entropy 5.59, final 16 bytes zero; no reader. | Low |
| `bank15_palette_b180` | `0xAB180-0xAB83F` | 1,728 | Table, palette-like block | 86.9% palette-like words, 299 zero words; no reader. | Medium |

**Evidence boundaries and open overlaps.** No regions overlap; every boundary conflict is clipped and
recorded in the region note. The open items are:

- Bank `$1C`: the `$03:89E3` 8 KB source `$1C:AE20-$1C:CE1F` starts 2 bytes before
  `command_pool_graphics_1c` (in the final word of `command_pool_boundary`) and ends 0x400
  bytes inside `item_technique_names` (`0xE4A20-0xE5DD0`). The gap region covers only
  `0xE2E22-0xE4A20` and is marked partial; the loader source and destination loop are confirmed,
  the semantic boundary between graphics and item names is not.
- Bank `$1E`: the attr view (`$1E:B208-$1E:B307`) and byteMap (`$1E:B2E8-$1E:B3E7`) overlap by
  32 bytes, so `display_object_aux_views` is a single union region; the three auxiliary table
  entries remain in `data/jp/tables/index.json`, not separate overlapping regions. The
  `display_object_descriptor_table` region includes the 256-byte indexed view and its
  unseparated extension through `$1E:D0F7`.
- Bank `$1D`: the `event_tail_*` regions are classified in 5.34. The `$F4B0` zero run and
  `$FFED` zero tail are mapped; the other tail regions remain partial pending record layouts. No
  overlaps.
- Banks `$00-$04`, `$09`, `$12` and `$19` are outside the 24-bank gate. Their remaining
  unmapped bytes are still explicit bank debt; `$00-$04` and `$09` code interiors were
  partially named in earlier phases, and `$12`/`$19` keep their existing data-bank rows and
  town-block region.

### 5.37 Source-labeled EN/JP font atlas renderer (non-gating)

`node src/cli.mjs fonts` (or `npm run fonts`) renders a visual font atlas into
`work/artifacts/fonts/` by default; `--out=<path>` selects another directory. It is a
read-only proof generator: it reads the two ROMs (`--en-rom` / `--jp-rom` override the
configured paths) and, when provided, two 64 KiB VRAM captures. Generated output stays
under gitignored `work/` and is not committed. The tracked implementation is
`src/lib/font-atlas.mjs` (planar tile decoder, dependency-free PNG encoder, bitmap labels)
and `src/commands/fonts.mjs` (page definitions, labels, manifest, CLI reporting), with
mandatory test coverage in `src/tests/font-atlas.test.mjs`.

| Page | Source | Range | Layout |
|---|---|---|---|
| `en-map-font.png` | EN ROM file `0x67000` | tiles `0x180`-`0x19C` (29) | 4bpp, stride 32 |
| `jp-map-font.png` | JP ROM file `0x67000` | tiles `0x180`-`0x1BF` (64) | 4bpp, stride 32; `0x1BE`/`0x1BF` are the handakuten/dakuten marks |
| `en-item-font.png` | `--en-vram=<path>` capture | codes `0x80`-`0xDF` (96) | 2bpp, byte base `0x4000`, stride 16 |
| `jp-name-font.png` | `--jp-vram=<path>` capture | codes `0x80`-`0xF7` (120) | 4bpp, byte base `0x0000`, stride 32; logical OBJ tile = code + `0x100` |

Each page header prints the source, range and file SHA-256 short hash; every cell prints
the tile or code hex plus its known ASCII label (map kanji/kana labels and the JP
character identities live in `manifest.json` because the bitmap label font is ASCII-only).
`manifest.json` records per-page dimensions, image SHA-256, full source metadata,
address rules, notes and every tile's `code`, logical `tile`, `char`, `label` and exact
`sourceOffset`. The EN item page maps `0x80`-`0x89` and `0xBE`-`0xC7` digits, `0x8A`-`0xA3`
upper-case, `0xA4`-`0xBD` lower-case, punctuation and the `le`/`ll`/`in` ligatures. The JP name capture has no distinct tiles for the `rs1-kana-kanji` voiced-kana
identities `0x4D`-`0x7F`; those rows are omitted and the limitation is recorded in the
page notes, while `0xF3` remains blank because the identity map omits it as a duplicate of
ヴ. Typical invocation on this checkout:

```bash
cd projects/rs1-baserom
node src/cli.mjs fonts --en-vram=work/artifacts/rs1-en-itemmenu-vram-20261211.bin --jp-vram=work/artifacts/vram-nameentry.bin
```

Without the optional capture flags the command still renders both ROM-derived map pages
and reports the skipped capture pages. `--json` prints the manifest summary.

### 5.38 Dormant map slots, area bits and formation storage (assessment)

This note classifies the "empty" spots that look reusable for new locations. They fall
into four different cases: pointer aliases, absent records, broken content and
engine-managed placeholders. See 5.10 for the map-screen tables, 5.23 for the area and
region bits, 5.26 for the field-map word and vehicle records, and 5.28 for formation
state.

**Fake Ligau map IDs 5, 6, 7 and 10 are aliases, not free map data.** The map-screen
record table at `$19:8000` is 16 four-byte records, byte-identical in JP and EN. Real
Ligau (map 4) is `B7 A0 04 11` (layout pointer `$A0B7`, compass word `$1104`). Maps 5, 6,
7 and 10 hold `B7 A0 00 00`: they reuse map 4's layout pointer and have a zero compass.
Their `$198040` town-label pointers are `$85CC`, `$85CE`, `$85D0` and `$8205`; their
`$198060` country pointers are `$85CD`, `$85CF`, `$85D1` and `$8206`; every target starts
with `$FF` (empty chain). Region bits 5-7 are `$109D` bits 5-7, and map 10 is `$109E`
bit `$0400`; the safe PAR `$109D=$1F`, `$109E=$FB` excludes them, while the all-maps
form `$109E=$FF` includes map 10. The Select viewer skips the slots because their label
lists are empty, and no normal progression sets bits 5-7.

These four IDs are the cleanest **region-slot hooks**, but `$19:8000` is the world-map
screen record table (indexed by `$1681`), not the field-map table. Actual field maps use
the 16-bit word at `$7E:1009-$100A` and the 4-byte records at `$19:E800-$19:F7FF`
(indexed from word `$0500`; 5.26). Turning the four fake-Ligau slots into unique tier
locations requires rewriting each four-byte record and label chain, adding the new
world-map layout data, and supplying matching field-map/town-block/event records and
free ROM space; repurposing the slots does not create the map payload itself, and the
shared `$A0B7` layout pointer stays load-bearing for real Ligau.

**Field-map table against the four region IDs.** The field-map table at
`$19:E800-$19:F7FF` (file `0xCE800-0xCF7FF`) is 1,024 four-byte entries for words
`$0500-$08FF`, byte-identical in JP and EN. `FieldCmd_Map` reads word 0 at `$01:BB2E`
into `$15E0` and word 1 at `$01:BB53` into `$100B`: word 0 is
`(flags << 12) | record_index` and word 1 is the starting X/Y pair (low byte X, high
byte Y). The loader masks the low 12 bits (`$01:BBB4-$01:BBC0`), multiplies by two and
indexes the 276-word map-record pointer table at `$18:8000-$18:8227`. Of the 1,024
entries, 824 are nonzero: 812 appear in the Gaialabs `data/gaia/jp/groups.json` scene
map-id lists, while 12 entries at `$0854-$085F` are not scene-grouped and name record
indices `$114-$11F`
beyond the 276-entry table, so they are stale/dummy data. The remaining 200 entries are
`00 00 00 00` in four free runs: `$05F4-$05FF` (12), `$071C-$071F` (4), `$07CE-$07FF`
(50) and `$0876-$08FB` (134). Do not use `$08FE`/`$08FF` (handler sentinels: `$01:BAFA`
and `$01:BB02` restore the previous map; `$08FE` also sets bit 1 of `$04` and increments
Y) or `$0800`/`$08FC` (both resolve to Melvir record index `$112` at X=0, Y=0; `$0800`
is the unused-vehicle sentinel).

There is no existing field-map entry for region IDs 5, 6, 7 or 10. The region ID and the
field-map word are independent namespaces (`$1681` versus `$1009/$100A`): Crystal City
is `$0612` with `$1681 = 0F`, the Frontier states are `$0762/$080C` with `$1681 = 08`,
and Valhalland is `$07A3/$081D` with `$1681 = 0C`. Four new locations therefore need four
free field-map words chosen independently, then event/transition code to write each
word when entering and to set the matching region bit.

**Field-map record storage.** The 276-word pointer table at `$18:8000-$18:8227` is
nondecreasing, starts at `$8228` and ends at `$FD75`; it has 230 distinct targets and
all 276 slots are populated. Record data begins at `$18:8228`, the last pointer is
`$FD75`, and the bytes `$18:FD75-$18:FDFF` contain 128 nonzero of 139; the only zero runs
of at least 16 bytes in bank `$18` are 31 bytes at `$18:9001-$18:901F` and 16 bytes at
`$18:D1E0-$18:D1EF`.
Twenty-five pointer indices (`$60-$62`, `$79-$7A`, `$7C-$7D`, `$81-$83`, `$D2-$D5`,
`$D7-$DB`, `$106-$10B`) are unreferenced by any nonzero field-map entry, but every one
aliases a record also shared with a live index, so they are duplicate pointers rather
than spare records. Four distinct field-map records need new storage (for example in
expanded ROM banks) plus either a relocated/extended pointer table or overwrite of
existing data.

**World-map layout and label storage.** The 12 unique world-map layouts occupy
`$19:85D2-$19:A316` (7,493 bytes; each block is 409-773 bytes, and map 4's `$A0B7` block
is 608 bytes ending at `$19:A316`). Bank `$19` has an 80-byte zero gap at
`$19:8080-$19:80CF` before the town-label data (`$19:80D0-$19:85BF`, 65 label blocks plus
country/terminator data), and no contiguous free run of 608 bytes or more before the
field-map table. Four unique map screens therefore need roughly 2.4-3.1 KB of new
layout data relocated to expanded ROM
and reached through a loader patch (the layout pointers are 16-bit bank-$19 addresses),
or equivalent repacking. The town-label and country-symbol pointer tables are 16-word
tables at `$19:8040` and `$19:8060`; every fake-Ligau target is a single `$FF` byte.
New label and country-symbol chains must be supplied; the 80-byte gap can hold four
16-byte town blocks, but country-symbol data and longer labels need more room.

**Area-name slots.** Both ROMs leave eight save-screen area-name slots blank at IDs
`$45-$4C`: JP `$1C:ED40 + id * 8` (file `0xE6D40`, 8-byte rows) and EN
`$21:B400 + id * 16` (file `0x10B400`, 16-byte rows). Four new tier locations can take
four of these IDs; the chosen ID still has to be placed in each new map record's
area-name byte, which `$01:BC13` copies to `$11A3` for the `$66` save-screen label.

**Minimum package for four new tier locations.** A provisional allocation (not present
in the ROM) pairs the four region slots with the largest free field-map run and four
blank area-name IDs:

| Fake-Ligau world-map ID | Region bit | Field-map word candidate | Current field entry | Area-name ID candidate |
|---|---|---|---|---|
| 5 | `$109D` bit 5 (`$0020`) | `$0876` | `00 00 00 00` | `$45` |
| 6 | `$109D` bit 6 (`$0040`) | `$0877` | `00 00 00 00` | `$46` |
| 7 | `$109D` bit 7 (`$0080`) | `$0878` | `00 00 00 00` | `$47` |
| 10 | `$109E` bit 10 (`$0400`) | `$0879` | `00 00 00 00` | `$48` |

The actual work for each slot is: (1) rewrite its `$19:8000` four-byte record to a new
layout pointer and compass word; (2) repoint its `$19:8040`/`$19:8060` words to real
town and country label chains; (3) fill the chosen `$19:E800` field-map entry with
`(flags << 12) | record_index` and a start X/Y word, then add the corresponding map
record (streams A/B, tileset, palette, area-name byte, objects and triggers); (4) add
entry wiring through a kind-`$0D` town record or event script that sets the region bit
and field-map word; and (5) keep `$A0B7` intact for real map 4. The existing save-editor
labels and safe presets still treat bits 5-7 and map 10 as fake-Ligau aliases, so those
metadata notes would also need updating if the slots become real locations.

**Empty area bits are absent records.** Bits such as `$10A0` low `0x08`, `$10A8` low
`0x01`-`0x08`, and the unnamed high bits in `$10A2`/`$10A3`/`$10A5`/`$10A6`/`$10A7`
are read by the area-bit machinery but have no matching town-block record. The 2026-12-14
single-bit sweep (5.23) drew nothing for 15 bits for exactly that reason; they are not
blank-named records. Using one requires adding a town-block record with the matching
country id and condition mask (plus its label, map and script data). Setting an empty
bit alone does not create a location.

**Doradol, Iron Rock and Kant Isle are broken content, not blank slots.** They have real
records and scripts:

| Place | Area bit | Town-block record | Script result |
|---|---|---|---|
| Doradol | `$10A0` `0x40` | map 9 block 2 at `$19:819A`: `06 04 04 04 83 8E 91 80 83 8E 8B FF FF FF 80 06` (kind `$06`, parameter `$80`) | script 6; its page table is inert, so entering black-screens/softlocks |
| Iron Rock | `$10A6` `0x20` | map 1 block 5: `12 02 05 14 88 91 8E 8D 9C 91 8E 82 8A FF 77 02` (kind `$02`, parameter `$77`) | script 2 has no destination; external reports say entering starts Barbara's ending |
| Kant Isle | `$10A7` `0x10` | map 2 block 4: `14 01 04 12 8A 80 8D 93 9C 88 92 8B 84 FF 04 07` (kind `$07`, parameter `$04`) | script 7 is a literal ``$2100 = $13:07`` (INIDISP) screen-off stub |

Copper Pass is the contrast: it has real records (map 9 block 3 and map 11 block 0) and a
dedicated map per external sources, but no reachable access. Only town-record kind `$0D`
reads its parameter as a destination (`$1681 = param & 0x0F`, entry index `param >> 4`).
Converting any of these into a working location means deliberately changing or hooking
its record/script path and adding the map/event content; it is the reverse of using a
blank slot.

**Conversion hook points.** The clean insertion point for each place is its own town-block
record, not the shared kind handler. The dispatch word is the record's kind byte (`+$0F`)
and parameter byte (`+$0E`): Doradol `$80`/`$06` at `$19:81A8`/`$19:81A9`, Iron Rock
`$77`/`$02` at `$19:84AA`/`$19:84AB`, Kant Isle `$04`/`$07` at `$19:8510`/`$19:8511` (the
records sit at the same addresses with the same trailing parameter/kind bytes in JP and
EN; only the label tiles differ). Those are the same words the Gaia walkthrough's `Map
word` column lists (`$0680`, `$0277`, `$0704`): a map word is `(kind << 8) | parameter`,
not a `$1009/$100A` field-map word (`$0C7F`, Crystal City, is kind `$0C` and parameter
`$7F`). By comparison, scripts 2, 6 and 7 are the shared kind handlers for the 6, 13 and
10 town records of kinds `$02`, `$06` and `$07`, so editing them in place would change
every settlement of that kind. Redirect the record instead: edit its `+$0E`/`+$0F` bytes
in place, or repoint the map's word at `$19:8040 + map*2` to a replacement chain whose
matching 16-byte block carries new kind/parameter bytes (the three chains start at
`$19:817A` for map 9, `$19:844C` for map 1 and `$19:84C2` for map 2). Kind `$0D` is the
only kind whose parameter is read as a destination on the label-press path (`$1681 =
parameter & 0x0F`, `$36 = parameter >> 4` at `$00:E7F7`), which points the world-map label
at a map and entry index; a new kind-`$06`/`$02`/`$07` record needs a replacement handler
body as well. In either case the destination map/event content still has to be supplied:
kind `$0D` only writes `$1681` and `$36` on this path and does not write the
`$1009/$100A` field-map word or load a field map by itself.

**Formation slots are engine-managed placeholders.** `$7E:1000-$1005` (saved at
`slot+0x800..0x805`, the editor's `world.formation`) holds six formation-cell bytes, one
per active party member. `$C378` inserts using the first unused cell from
`[0,3,6,1,4,7,2,5,8]` at `$1000 + ($119D & 0x0F)`; `$C2CB` shifts and clears on remove.
With fewer than six members, trailing bytes are placeholders the roster code rewrites,
not spare flag storage. The three unused cells of the 3x3 grid are valid placement cells,
and the pending cells at `$7E:1687-$168C` (`0x50`-`0x58`) are unaudited runtime state;
neither is a safe home for persistent tier flags.

**Ship/Coral Sea finding.** The engine has both the ordinary ship (`$10FC = 03`) and the
scripted Lady Luck (`$10FC = 04`) with four vehicle records at `$100D-$101C` (active
record `(vehicle - 1) * 4`; 5.26); `$01:C056` clears the vehicle on `0F 90` and otherwise
writes `$10FB/$10FC` from the operand low nibble, and queue handler `$01:844A` does the
same for command `$94`. The saved Coral Sea states are not ordinary-ship states:
`rs1-en-map-coral-sea-20261208.mss` and `rs1-jp-map-coral-sea-20261208.mss` (and the
two Pirate Coast captures) hold `$10FB/$10FC = 00/04` (Lady Luck), with record 4 =
`$0806` at `(0x5F,0x0F)` in the Coral Sea states. The field-map entry for `$0806` is
`0D 91 45 34` (flags 9, record index `$10D` at `$18:FCBF`, the `coral_sea_01` map
record). Their area bytes are `$10A6 = 06` (Pirate Coast and Coral Sea bits only) and
`$10A7 = 00` (Kant Isle `$10`, To Melvir `$20` and To Ligau Isle `$40` all closed); the
two Coral Sea captures also show the `$11A4/$11A8 = 37/02` display pair (5.26). By
contrast `hawk-complete.srm` slot 3 stores the ordinary ship at record 3 = `$06E5` at
`(0x32,0x59)`, with record 4 = `$0800` sentinel at `(0x7F,0x7F)` and current vehicle 0;
`$06E5` is `F4 90 30 56` (flags 9, record index `$F4` at `$18:F3E5`, the `isle_of_evil_01`
map record). The Coral Sea ship captures therefore come from the Hawk opening's scripted
Lady Luck, not from an ordinary ship route: no record or captured state shows the ship
(`03`) reaching Coral Sea or Kant Isle in normal play. Opening those sea bits (`$10A7`
bit `$10` for Kant Isle) would still need an entry hook and map/event wiring; the
save-editor bit check alone does not create a route or a map. This is a static
record/capture conclusion, not a live trace of every script path.

## 6. Tier 2: Bugfix

### 6.1 Definition

A bug is objective brokenness: a crash, softlock, corrupted save, impossible progression, or a display fault that misrepresents state. Balance, drop rates, stat growth and encounter rates are not bugs.

The 9,999 gold cap is intentional and is explicitly out of scope. So is the sale-only jewel exchange; Tier 5 changes it by design, not by fix.

### 6.2 Candidate: Gray duplicate

The "two Grays" protagonist-flag collision is documented but not reproduced in this workspace. Reproduce it first. If it is a real state corruption, it belongs here; if it is an event-value interaction that a B-side would worsen, it belongs in the protagonist module's regression suite.

### 6.3 Per-fix record

Every fix needs:

- Symptom and exact reproduction.
- Expected and actual behavior.
- Root cause at the byte or routine level.
- ROM range and patch id.
- Regression cases, including at least one unrelated quest.
- Evidence and a save-state note.

### 6.4 Acceptance

- The bug is reproducible before and not after.
- No deliberate vanilla value changes without a design decision.
- The fixes preset rebuilds byte-perfectly before patches.
- Save compatibility is preserved or explicitly migrated.

## 7. Tier 3: QoL

### 7.1 Scope

- Dash on foot, with a decision on NPC catch-up.
- Encounter toggle.
- Text speed.
- Debug warp: the EN-only `debug-en` development preset implements the Magic-style debug menu (10.4); it is excluded from release presets.
- Inventory sorting and manual item moves (`qol.inventory-sort`).
- Optional inventory compaction after removals (`qol.inventory-compact`), separate from sorting because vanilla fills the first empty slot.
- Manual ordering of the eight weapon slots (`qol.weapon-sort`) for the battle-page loadout.

Each is a separate capability and can be selected independently. All default off in Restoration and Expansion.

### 7.1.1 Inventory and weapon ordering leads (design only)

The 2026-12-16 design notes recorded in `modules/qol/module.json` and
`data/references/patches/inventory.json` add three Tier 3 leads: inventory sorting plus manual item
moves, optional inventory compaction, and manual weapon-slot ordering. They are design-only
and have no patches.

The inventory array at `$7E:101D-$7E:1098` (5.20) and the eight weapon pairs at party-record
`+$53..+$62` (5.21) are already copied verbatim by the normal save path (`$00:8654` and the
`+$44` tail), so reordering existing pairs needs no save-format change and remains loadable by
vanilla. The open questions are tracked in the module's `mappingDebt`: item-menu list/cursor
handlers, a synthetic Sort row versus a real dummy slot (a dummy slot would cost one of the 62
positions and needs vanilla-safe behavior), the sort key, every first-`0xFF` insert/removal path
for compaction, and the battle-page order reader plus any equipped-index state. Trailing empty
pairs read `FF FF` in the observed fixtures.

### 7.2 Fated parity targets

Fated Respinner is a reference for behavior, not a code source:

- R encounter gate, enemy pass-through, faster walking, B-run.
- Not adopted: 30x stat gain, 100x weapon growth, 30x gold, automatic gold conversion, nullified Saruin healing.
- Fated's 16 KB SRAM is a Tier 5 systems reference, not a Tier 3 feature.

### 7.3 Acceptance

- Vanilla balance is unchanged.
- No QoL change alters event movement, encounter tables or reward rates.
- Each toggle is documented in the build report.
- Debug warp never ships in a release preset.
- Inventory and weapon ordering preserve vanilla save layout and slot contents; sorting, compaction and weapon ordering remain opt-in and off by default.

## 8. Tier 4: SFC Restoration

### 8.1 Principle

Restore only content with SFC evidence of an unfinished or unreachable state. WSC and JP patches are references for what was restored, not proof of what the SFC intended. Minstrel Song is a census of which threads Square considered worth completing, not a script source.

### 8.2 Work order

1. Diamond and Schirach.
2. Isle of Evil and Emerald.
3. Copper Pass.
4. Unused monsters.
5. Dark and Evil magic.
6. Galahad fight.

The first slice is the flagship because the assets exist, the WSC reference is clear and the JP patch lineage is documented.

### 8.3 Trigger design

WSC bolts the added events onto existing NPCs with inventory checks. The restoration must instead integrate with the SFC event system:

- Use event rank and the existing flag matrix.
- Respect completed, closed and time-expired quests.
- Do not resurrect a quest because the player happens to hold an item.
- Keep town states, rumors and NPC spawns consistent.
- Record every new flag and its ownership in the module contract.

### 8.4 Specific acceptance

Diamond and Schirach:

- Reachable in a normal playthrough, not only by memory corruption.
- Schiele's pub appearances and the ring are consistent.
- The fight has a balance target derived from SFC stats, not copied from WSC.
- Defeat awards the Diamond exactly once.

Isle of Evil and Emerald:

- The existing sleeping-crew and mage hooks are used.
- The Emerald is awarded on departure, once.
- No second completion path bypasses the quest state.

Nine-stone scaling:

- Saruin remains beatable.
- The extra stones do not softlock the endgame.
- The release note labels collect-all as a design choice.

Copper Pass, monsters, magic, Galahad:

- Copper Pass is enterable and exitable through normal transitions.
- Restored monsters appear only through declared encounter tables.
- Dark and Evil spells have player-facing sources, costs and menu behavior.
- The Galahad fight is an alternate branch, not a replacement of the vanilla choice.

### 8.5 Third-party patches

Decompose, do not stack. For each JP patch feature:

1. Record the patch version and source.
2. Identify its hook and the ROM bytes it assumes.
3. Reimplement against the extracted map.
4. Test without the original patch present.
5. Keep the patch out of the repository.

### 8.6 Labels

Everything in this tier is `Restoration`. If a piece is inferred rather than evidenced, say so in the release note and the module evidence. Do not promote a Minstrel Song scene to Restoration.

## 9. Tier 5: Expansion

### 9.1 Systems

Save and progression work:

- Vanilla: 8 KB SRAM, three slots.
- Intermediate gate: 16 KB SRAM. Fated proves this is possible, not that our implementation is correct.
- Target: 32 KB SRAM with header and save-check agreement.
- System File outside the three slots, surviving slot deletion.
- New Game+ with per-protagonist clear flags.
- Optional save syncing with no ROM checksum impact.

Acceptance: 16 KB boots, saves and reloads on hardware-accurate emulation before 32 KB is attempted. A System File survives power loss and slot deletion. New Game+ cannot corrupt a vanilla save.

### 9.2 B-side protagonists

Target: four, selected only after the character-table dump and free-slot audit.

Candidates, not assignments: Galahad, Myriam, Raphael, Neidhart, Schiele, Guella-Ha.

Preconditions:

- Every occupied, empty and generic-name slot is mapped with evidence.
- Each B-side has a unique slot or an explicit relocation.
- The protagonist does not spawn as a duplicate NPC.
- The opening jump table has a valid entry.
- Parent-class growth and handedness work.
- The clear flag does not overwrite the vanilla clear flag.

Implementation order:

1. Slot-swap one candidate into an existing select slot, keeping the replaced hero recruitable.
2. Prove the opening, one mid-game quest and the ending.
3. Add the second and third candidates.
4. Only then consider a paginated 9+ select screen.

Do not use the shared thread's `0x08-0x17` range. It overwrites real characters and empty slots indiscriminately.

### 9.3 Minstrel Song reimagining

Order:

1. Schiele's pub arc, reusing existing pub maps and NPC slots.
2. The Black Diamond and Marina, authored for the SFC event system.
3. Selected remake characters only after new sprites and events exist.

Minstrel Song scripts are remake-authored. Darque, Aldora, Capt. Silver, Frielei and the Dragon Knight are new, not restored. Every item in this tier is labeled `Reimagined` or `New`.

### 9.4 Economy

Preserve the 9,999 cap as an intentional constraint.

Stage 1, vanilla: 9,999 cap, sale-only jewel exchange.

Stage 2, purse: a permanent jewel-purchased upgrade that raises the cap and/or unlocks direct exchange. It is the jewel sink.

Stage 3, alchemy: a high-cost optional conversion of 9,999 gold into one jewel without selling a valuable item. It is cap relief, not a profit loop.

No automatic battle or chest gold conversion. No Fated-style overflow.

### 9.5 Randomizer

Optional mode only. It conflicts with B-side protagonists and Minstrel events and is excluded from `restoration`, `expansion` and `mastered`. It uses a documented deterministic PRNG and records the seed. No Fated bytes are copied.

### 9.6 Expansion release

All Tier 5 content is `Expansion`. The release note separates `Reimagined` from `New`. A player must be able to build `restoration` without any Tier 5 module.

## 10. Build and release procedure

### 10.1 Per-change loop

```bash
node src/cli.mjs check
node src/cli.mjs build --preset=<preset> --dry-run
npm test
```

With ROMs present:

```bash
node src/cli.mjs preflight
node src/cli.mjs extract
node src/cli.mjs rebuild
node src/cli.mjs verify
node src/cli.mjs build --preset=<preset>
```

### 10.2 Release checklist

- Tier gate passed.
- `npm test` passed.
- `check` passed; warnings reviewed.
- The build report lists every module and every changed byte.
- The release label matches the highest tier included.
- No debug warp, randomizer or Fated bytes in a Restoration or Expansion release.
- Data maps and offsets are published with the source CRC32 and scripts.
- The session log records the exact ROM hashes used.

### 10.3 Release order

1. Data map (Tier 1).
2. Bugfix (Tier 2).
3. QoL (Tier 3, optional).
4. Restoration (Tier 4).
5. Expansion (Tier 5).

Do not ship a later label while an earlier gate is open.

### 10.4 EN debug menu (development)

`debug-en` is an EN-only development preset (Tier 3, module `debug-en`, status `verifying`) that patches the expanded English-patched Rev 1 ROM with a Magic-style field debug menu, a three-digit Map Warp selector with rich area/scene/X-Y/Sub-Map preview, an 11-page editor for all 62 inventory slots with ROM item names, a seven-digit gold/jewel counter editor, and Field Cmds subpages for item/gold rewards, the 256-bit reward-flag overview, audio, the 0C city overlay, the 0C40-0C5F magic-shop stock preview, a guarded 0D world-map setup page with a named World Unlocks editor, battles and screen effects, Walk Thru Walls / Symbol Aggro (NORMAL/PASSIVE/HUNT/FRIENDLY, with sprite-class FRIENDLY contact talk quotes) toggles, and a Battle Rank editor with stage/tier readouts, a safe world check and a Y world-state reset. It is absent from every release preset, a JP target is rejected before any output, and the release workflow attaches it as the non-release `dist/en-debug-en.ips` development patch.

| Item | Detail |
|---|---|
| Module | `modules/debug-en/module.json` (raw patch records) |
| Generator | `tools/build-debug-menu-en.mjs` (`--write` / `--check` / `--verify-rom` / `--ips-out=<path>`) |
| Layout map | `data/references/rs1-debug-en-layout.md` (generated by `tools/build-debug-en-layout.mjs`; checked with `npm run debug-en-layout:check`) |
| Tests | `src/tests/debug-menu-en.test.mjs` |
| Plan / report | `work/build/en/debug-en.report.json` (gitignored local output) |
| Output | `work/build/en/en-debug-en.sfc` (gitignored local output) |
| IPS patch | `work/build/en/en-debug-en.ips` (gitignored local output; applies to the pinned EN expanded Rev 1 ROM, 1,572,864 bytes, CRC32 `BAAA8625`) |

```bash
npm run debug-en:check       # module JSON matches the generator
npm run debug-en:generate    # rewrite modules/debug-en/module.json
npm run debug-en-layout:check # layout map matches the module
npm run debug-en-layout:write # regenerate the layout map
npm run build:debug-en       # needs roms/romancing-saga-en.sfc; writes the ROM and IPS
```

#### Debug-en menu layout editing

Fixed menu labels, row/column positions and box widths live in `tools/debug-en-menu-layout.mjs` (`DEBUG_EN_MENU_LAYOUT`), imported by the generator and exercised by the focused tests. To change a static menu label or placement, edit the matching `streams` entry (title, subtitle, box width, top/Field Cmds row labels) or `screens` entry (`labels` cells and packed `strings`) in that table, keeping text to `A-Z`, `a-z`, `0-9`, space and `/` and inside the box width. Keys and ordering matter where the generator maps rows to actions or emits packed strings; do not reorder those entries without checking the generator. Dynamic runtime text (numbers, names and conditionally chosen labels) stays in `tools/build-debug-menu-en.mjs`. After an edit, run:

```bash
npm run debug-en:generate      # rebuild modules/debug-en/module.json from the table
npm run debug-en:check         # confirm the module matches the generator
npm run debug-en-layout:write  # refresh data/references/rs1-debug-en-layout.md
npm run debug-en-layout:check  # confirm the layout map matches the module
node --test src/tests/debug-menu-en.test.mjs
npm run build:debug-en         # needs roms/romancing-saga-en.sfc; rebuilds the ROM and IPS
```

If the build reports a width, glyph or stride error, fix the table entry rather than the generated module. The layout map and generator check must stay in sync before the change is ready for a live Mesen pass.

The module currently carries 26 raw write patches (53,202 patch bytes, 51,484 changed bytes on the pinned EN ROM): the field pad hook at `$01:86C4`, the `$27` extended stream table (`0x6B..0xA9`, 63 streams; 171 words `0x00-0xAA`) at `$27:8000` (file `0x138000`, 342 bytes), the Edit Money editor at `$27:8200` (file `0x138200`, 1,884 bytes, entry jump to `sys53`), the Edit Magic editor at `$27:895C` (file `0x13895C`, 1,681 bytes, entry jump at +0x000; SYS `0x09` mode `0x07`), trigger stub at `$27:9000` (file `0x139000`, 738 bytes), the Edit Magic string pool at `$27:92E2` (file `0x1392E2`, 238 bytes), the magic-shop preview at `$27:9400` (file `0x139400`, 783 bytes, entry jump to `sys5a`), the Edit Party editor at `$27:970F` (file `0x13970F`, 2,161 bytes, entry jump to its roster loop), the bank-`$27` Gaia preview data block at `$27:A000` (file `0x13A000`, 10,556 bytes), SYS handler relocated to `$27:CA00` (file `0x13CA00`, 10,241 bytes, 511 bytes left before the `$27:F400` preview), the field-command preview block at `$27:F400` (file `0x13F400`, 2,534 bytes), four boundary-reader bank bytes, the `TextSys_Nop` hook at `$00:A223` (now `JML $27:CA00`), the `PartyStepCheck` walk hook at `$01:8D71` (8 bytes: `JML $28:A950` + 4 `NOP`s), the `NpcPath_Random` symbol hook at `$01:C797` (4 bytes: `JML $28:A98A`), the `FieldEventStart` event hook at `$01:C1AD` (4 bytes: `JML $28:AA22`), the bank-`$28` stream blob at `0x140F87` (4,925 bytes), the Toggles block at `$28:A2C4` (file `0x1422C4`, 2,124 bytes), the World Unlocks code at `$28:AC00` (file `0x142C00`, 4,759 bytes, entry `JMP` to `worldMapStart` at +0x000; SYS `0x0E`), the World Unlocks data at `$28:C800` (file `0x144800`, 2,713 bytes), the Battle Rank block at `$28:D300` (file `0x145300`, 3,705 bytes, entry `JMP` to its screen at +0x000; SYS `0x09` mode `0x09`), and the Audio track metadata block at `$28:E200` (file `0x146200`, 1,082 bytes: 45 five-byte entries plus the interned glyph title pool), and the FRIENDLY talk-quote block at `$28:E63A` (file `0x14663A`, 2,707 bytes: 1,536-byte sprite-class lookup table indexed by `tilesetOffset + block*2 + alt` (32 object sets x 24 blocks x 2; byte = stream id `0x88 + class 0-32`, fallback `0xA9`) plus 34 two-line quote streams `0x88-0xA9` at `$28:EC3A`). Scratch state lives at `$7F:E800-$7F:E87B`, not the `$7E:2000` lower map-layer buffer. The top page forces roster slot 1 for its portrait, restores the saved `$12F2` on exit, and prints the current save-screen area name from `$7E:11A3` via SYS `0x66`; sub-pages clear OAM so the portrait is not drawn over page text.

The Map Warp preview block at `$27:A000` is 10,556 bytes and uses a compact interned layout: a 1,024 x 2-byte row table at `$0000` (byte 0 = area string index with bit 7 set for non-normal rows, byte 1 = Gaia scene string index), a 1,024-word return-hub table at `$0800`, 16-bit area and scene string offset tables at `$1000` (128 entries) and `$1100` (256 entries), a sorted sparse manual Sub Map table at `$1300` of 4-byte `(word LE16, string offset LE16)` entries terminated by `$FFFF` (127 entries max), fixed special strings `OUT OF RANGE` at `$1500`, `NONE` at `$1520` and `UNLABELED` at `$1540`, and the glyph string pool at `$1560` (74 area strings, 228 scene strings, 354 unique interned strings, 54 Sub Map labels today). Area strings carry the raw two-hex-digit Area ID prefix (for example `00 Melvir`), so AREA ID shows the record `+7` area byte and literal area name; scene strings keep the Gaia scene key from `data/gaia/jp/groups.json`, with SCENE digits rendered in the thin `$BE-$C7` glyphs while AREA digits use `$80-$89`. Because the debug menu font has no apostrophe, underscore or most punctuation glyphs, apostrophes are dropped and other unsupported punctuation becomes a space with runs collapsed (`assassins_guild_01` -> `assassins guild 01`, `Temple (Light)` -> `Temple Light`, `Monica's Room w/ Protags` -> `Monicas Room w/ Protags`); sidecar `*unused*` labels render as `VOID` and rows without a label render `UNLABELED`. The hub table points each non-`_01` scene word to the lowest same-Gaia-area `_01` scene word (preferring the same literal Area Map and high byte; e.g. `$0601/$0602 -> $0600`, `$0501/$054E -> $0500`, `$0686 -> $0681`, `$0778 -> $0777`); `_01` hubs, sentinels, unused and stale rows stay 0. SYS `0x08` fixes the thousands digit at `0`, starts on the 1s digit and cycles the hundreds/tens/ones digits with Left/Right; Up/Down wraps hundreds `5-8` and tens/ones `0-F`, clamping out-of-range entry words into `$0500-$08FF`. The active digit is redrawn in red with text attribute `$24` (palette 1 color 3) and the inherited `$7E:1296` attribute is saved/restored through `$7F:E824`. Each frame previews AREA ID, SCENE, X/Y read at runtime from `$19:E802 + index*4` (`X N/A  Y N/A` for non-normal rows) and the Sub Map line; the Map Warp box is 28 columns wide with `LEFT/RIGHT DIGIT`, `UP/DOWN VALUE` and `A APPLY  B BACK` below the preview. Before applying a changed word the stub invalidates `$7E:15E4/$15E5` (map record pointer), `$7E:18D8` (tileset) and `$7E:18DA` (BG palette set) to `$FF` so `FieldCmd_Map` cannot skip palette/tile/map rebuilds after the menu overwrote CGRAM/VRAM; afterward it writes `$7E:111D-$1120` and `$7E:11A1` from the target's hub entry at `$19:E800 + (hub-$0500)*4` when the hub word is nonzero, or restores the saved pre-warp previous-map record for hub, sentinel and unmapped targets. Live-checked in debug-en 2026-12-27: Map Warp opens on the 1s digit (nib 3), Up/Left/Down on `$0612` produce `$0613 -> $0623 -> $0523` with hundreds wrapping `05 <-> 08`, and `$0530`/`$0538` render `AREA ID 03 Loban`, `SCENE loban 03`, `X 049  Y 058`/`X 058  Y 060`, `SUB VOID` and a red active digit while `$0612` renders `AREA ID 2E Isthmus`, `SCENE isthmus 02`, `X 064  Y 036`, `SUB UNLABELED`; B returns to the top page and field with `$7E:1009-$100A` still `$0612`.

The field-command preview block at `$27:F400` is 2,534 bytes: 16 low bytes for the decoded `$0Fxx` screen effects, 16 one-byte name offsets (relative to `$27:F400`), the glyph-encoded effect names, 128 six-byte event-battle records (W0/W1/W2) at offset `$0100`, 32 three-byte city-overlay rows (sound byte + field word) at offset `$0400` (`$27:F800`), and the 80-row magic-shop spell tables at offset `$0460` (name-pointer words, prices at `$0500`, levels at `$05A0`, 10 school name pointers at `$05F0`, glyph string pool from `$0610`), all copied from the generated field-command table. The magic-shop preview block at `$27:9400` is 783 bytes and handles SYS `0x5A` (entry jump to `sys5a`): it opens on `0C40` (basic Fire) with `workHi=$0C` and `workLo=$40`, wraps the ten real school nibbles 0-9 with Up/Down (skipping the filler nibbles `0C4A-0C4F`/`0C5A-0C5F` and wrapping 9 <-> 0), toggles basic/advanced (`0C4x`/`0C5x`) with Left/Right, and draws `MAGIC word`, `BASIC` or `ADVANCED`, and the school name in the header. Each school shows slot, spell name (up to 18 glyphs), price and level for slots 1-7 (basic) or slots 1-8 (advanced, adding the ultimate). A confirms the selected word and B cancels; the stream then returns to Field Cmds on B or the clean kind-4 field reload plus dispatch on A. Live-checked in debug-en 2026-12-28: A confirmed `0C40` (basic Fire) and `0C50` (advanced Fire) through the clean kind-4 reload (`$15F0-$15F1` went `0004` -> `0C40`/`0C50`; `$1009-$100A` stayed `0612`), the native Fire shop intro appeared, the `I don't think so.` / `Yes, I will.` choice led to the stock list with 7 basic rows (`Hellfire` 150 through `Phoenix` 5800) or 8 advanced rows (adding `Incinerate` 9200), and B returned to a clean, walkable field (`$180A=00`, `$18F6=00`); Up/Down wrapped schools `9 <-> 0` with no filler pages (`work/artifacts/scratch/magic-shops-live.json`). SYS `0x0C` edits the low byte of `09xx`/`0Axx`/`0Bxx`/`0Exx` and reads reward bytes directly from `$1D:FAC0`, reward flag state from `$10FD-$111C`, and event-battle records from `$09:AC00`; the Item Rwd overlay prints that reward byte's ROM item name through the same `printItemName` lookup (`$21:8000`, `EMPTY` for `$FF` or an empty record) on a `NAME` row at row 14 col 3 (up to 16 glyphs, keeping the byte in scratch tmp5 across `printByte3`), with `FLAG NEW/SET` directly below it at row 16; the Gold Rwd overlay reads the same reward byte and prints `GOLD dddd` at row 12 col 3 (`printDec16`, byte * 20) when bit 7 is clear or `JEWELS ddd` (`printByte3`, byte & `$7F`) when bit 7 is set, with `FLAG NEW/SET` on row 14; Item Rwd and Gold Rwd add `X RESET FLAG` and `Y FLAGS` controls on row 20 (with `L/R DIGIT  U/D VALUE` on row 18): X calls `rewardFlagClear` to clear the bit at `$10FD + (low >> 3)`, bit `low & 7`, and the next redraw shows `FLAG NEW` so the reward can trigger again; Y calls `loadRewardFlagPos` to set `flagPage`/`flagRow`/`flagBit` from the reward low byte (`low >> 5`, `(low >> 3) & 3`, `low & 7`) and runs the shared `flagOverviewLoop`, then B returns to the same reward page while `workLo`/`workHi` are saved and restored through `origLo`/`origHi` (the SYS handler starts at `$27:CA00` / file `0x13CA00`, 10,241 bytes, ending 511 bytes before the `$27:F400` preview block); SYS `0x0D` selects the 16 `$0Fxx` screen-effect parameters; SYS `0x0F` edits the 0C city-overlay low byte (starts at `0C60`, Left/Right selects the nibble, Up/Down changes it), shows the `$09:BC00` sound/field word for `0C60-0C7F`, and classifies event script 12's special branches and the `$78` table gate (`0C60-0C77` fall back to `$0FF1`). SYS `0x20` (a free `TextSys_Nop` slot; `0x10` is the native battle `TechList` command, not a NOP) draws the 256-bit `$10FD-$111C` reward-flag overview as 8 pages of 4 byte rows (byte address + 8 bits, bit 0 on the left) at rows 10/12/14/16, keeps `flagPage`/`flagRow`/`flagBit` at `$7F:E825-$7F:E827`, draws the selected bit red through `$7E:1296=$24` (restoring `$7F:E824`), toggles it through `rewardFlagToggle`, reads its packed `$FF`-terminated glyph strings from bank `$27` with `printPackedString`, and wraps rows, bits and pages; its row-20 readout prints the selected low byte's reward byte (`$1D:FAC0 + low`) as `ITEM ddd` and either `GOLD dddd` (reward byte * 20 when bit 7 is clear) or `JEWELS ddd` (reward byte & `$7F` when bit 7 is set), with the navigation controls at rows 22/24; A toggles the selected bit in place and B returns from `flagOverviewLoop` (direct entry resets to page 1/row 0/bit 0 and returns to Field Cmds; the Item Rwd/Gold Rwd Y shortcut returns to the originating reward page) without dispatching a field command. SYS `0x09` mode `0x04` draws inline fixed-width `$FF`-terminated glyph bytes, so the top-page and Field Cmds values no longer leave the EN variable-width-font pixel cursor stale after mid-row column jumps. SYS `0x09` mode `0x05` reads the item ID byte at the operand `$7E` address and `printItemName` prints the EN name from the base-ROM 504-slot table at `$21:8000` (16-byte records walked until `$FF`, capped at 16 glyph bytes; `EMPTY` for ID `$FF` or an empty record), preserving Y for the text interpreter. Edit Items pages use a 29-column box (27 interior columns) with `SLOT ID QTY NAME` rows; fixed-width SYS `0x09` mode `0x04` spaces separate the custom-printed ID, quantity and name, and the slot editor shows a live `NAME` line. SYS `0x53` (a free `TextSys_Nop` slot) enters the `$27:8200` money editor: it reads the live 16-bit gold counter at `$7E:1006-$1007` and byte jewels at `$7E:1008`, shows `GOLD dddd`/`JEWELS ddd`, starts on the gold 1s digit with 7 editable digits at `$7F:E828-$7F:E82F`, wraps Left/Right across those digits, cycles the active digit with Up/Down (the active digit is red through `$7E:1296=$24`, saving/restoring the inherited attribute via `$7F:E824`), restricts jewel digits to 0-255 (clamping lower digits when hundreds enters 2 or tens enters 5 at 2xx), writes the recomputed counters on A, discards on B, and returns to the top page. Confirm reloads a clean field through kind 4 (`FieldCmd_Field4`) and then dispatches the confirmed word through `$01:8005`. The World Map page (SYS `0x0E`, `JML $28:AC00`) edits the `$0Dxx` region low nibble and starting-entry high nibble, shows the live region/entry labels and open safeguards, and opens the native `MapScreenSelect` picker through `$01:8005` only when ready; X opens the named World Unlocks bitfield editor for `$7E:109D-$109E` and `$7E:109F-$10A8` (see the World Unlocks paragraph below). The stub captures the picker's returned `$15F0-$15F1` word, validates it against the visible entries at `$7F:2B50` (`$7E:1234` count), accepts a returned `0Dxx` region-switch word as a clean reload, reloads the current field through kind 4, rejects unmatched/hidden/empty results without dispatching, routes valid map words `$0500-$08FF` through the Map Warp/hub path, and dispatches other valid selected word classes once from the clean field. In the native picker, A confirms the highlighted entry while B returns the highlighted starting entry saved at `$7F:5410` (native picker behavior); B on the World Map setup page returns to Field Cmds without opening the picker. The Edit Money page was live-checked in debug-en 2026-12-27: from seeded gold 1234/jewels 087 it read `1234`/`087` on the gold 1s digit (`digit 3`), edited gold ones to 1235 without writing WRAM, moved Right to jewel hundreds and edited 087 -> 178, saved with A (`$7E:1006-$1007=1235`, `$7E:1008=178`), re-entered with seeded 1234/199 and confirmed B cancelled gold tens 1244 without writing; jewel clamp passes took 199 -> 255 on hundreds up, 255 -> 245 on tens down, 246 on ones up, clamped back to 255 when tens returned to 5, stepped hundreds 2 -> 1 for 155 and tens 5 -> 6 for 165, and saved 165; re-entering seeded 9999/255 showed `9999`/`255`, gold ones wrapped 9 -> 0 to 9990, A saved 9990/255, and re-entry read 9990/255 (`work/artifacts/scratch/edit-money-live.json`, screenshots `money01-initial_17923.png`, `money06-jewel-ones-up_18038.png`, `money12-jewel-hundreds-clamp_18846.png`, `money19-max-initial_19378.png`). Live-checked in debug-en 2026-12-27: seeded `$10FD=$13`, `$10FE=$02`, `$111C=$01`; X cleared bits 0/1/4 at `$10FD` on Item Rwd `0900/0901/0904` and bit 1 at `$10FE` on Gold Rwd `0A09`, flipping the overlay to `FLAG NEW` with `$111C` untouched. The reward-flag overview was also live-checked in debug-en 2026-12-27: on seeded `$10FD=$10`, `$1105=$02`, `$111C=$81` the page opened at page 1/row 0/bit 0, toggled bits in `$10FD`/`$1100`/`$1101`/`$111C`, wrapped rows/bits/pages, and B returned to Field Cmds with the seeded bytes restored (`work/artifacts/scratch/reward-flags-live.json`, screenshots `flags02-page1_18027.png`, `flags16-page2-bit0-on_18593.png`, `flags20-page8-row3_18727.png`). The Y shortcut was live-checked the same day: from Item Rwd `0900`, `092C`, and `09FD` and Gold Rwd `0A0A`, Y opened the overview at page/row/bit `1/0/0`, `2/1/4`, `8/3/5`, and `1/1/2`; A set `$10FD` bit 0, `$1102` bit 4, `$111C` bit 5, and `$10FE` bit 2; and B returned to the originating reward page with the word, nibble cursor, and flags intact (`work/artifacts/scratch/reward-flag-shortcut-live.json`, screenshots `shortcut07-item-092C-overview_18237.png`, `shortcut09-item-092C-returned_18303.png`). The Reward Flags readout was live-checked the same day: Item Rwd `0900` (low byte `00`, reward byte `$05`) opened at page 1/row 0/bit 0 with `ITEM 005   GOLD 0100`, and `090D` (low byte `0D`, reward byte `$E1`) showed `ITEM 225   JEWELS 097` (`work/artifacts/scratch/reward-flag-readout-live.json`, screenshots `readout02-gold-0900_18032.png`, `readout04-jewel-090D_18139.png`). The Gold Rwd dynamic label was live-checked the same day: `0A00` and `0A01` rendered `GOLD 0100` and `GOLD 1500`, while `0A11` (reward byte `$A7`, bit 7 set) rendered `JEWELS 039` (`work/artifacts/scratch/gold-rwd-label-live.json`, screenshots `gold-rwd-0A00_18010.png`, `gold-rwd-0A01_18027.png`, `gold-rwd-0A11_18057.png`).

Edit Party was live-checked in debug-en on 2026-12-28: on roster slot 1 (`Albert`, ID 00, HP 0060/0060) Up/Down wrapped slots 0-5-0, A loaded the working copy, an ID increment changed only the working byte and B discarded it so re-entry restored ID 00. Left wrapped from ID to CHA (field 10) and Right back to ID; HP/max/STR/CHA edits with HP raised above max saved with A, which clamped HP to max (`0061/0061`), wrote `STR 06` and `CHA 05`, and refreshed the live stat mirror; B on the roster returned to the top page and B again returned to a clean field (`$7E:1009-$100A=0612`, `$180A=00`, `$18F6=00`) (`work/artifacts/scratch/edit-party-live.json`, screenshots `party01-roster_17867.png`, `party03-editor_18007.png`, `party08-editor-edited_18373.png`, `party09-roster-saved_18416.png`). Maximum wraparound was live-checked the same day with roster slot 1 seeded to ID 59, HP 999/999 and all eight stats 99: the editor loaded the maxima; Up/Down wrapped ID `59 -> 0 -> 59`, current HP `999 -> 0 -> 999`, max HP `999 -> 0 -> 999`, and every stat field `STR` through `CHA` `99 -> 0 -> 99`, B cancelled to the roster without writing the record, and exiting returned to a clean field (`work/artifacts/scratch/edit-party-max-live.json`, screenshots `party-max02-editor_17905.png`, `party-max05-max-wrap0_18030.png`, `party-max06-cha-zero_18394.png`).

Edit Magic was live-checked in debug-en on 2026-12-28 through SYS `0x09` mode `0x07` at `$27:895C` (file `0x13895C`, 1,681 bytes; string pool at `$27:92E2`, 238 bytes; entry jump at +0x000 to `$27:895F`). With roster slot 1 seeded to school 0 `CUR=255, MAX=255, MASK=A5` and school 9 `099/100/FF`, the roster wrapped slots `0-5-0`, the school list paged schools 01-05 and 06-10 (`PAGE 1/2`/`PAGE 2/2`), Up/Down wrapped schools `0 -> 9 -> 8 -> 9 -> 0` with per-row values read from each school's record byte, and the editor loaded school 0's `255/255` and `A5` mask. Up/Down wrapped CUR `255 -> 0 -> 255` and MAX `255 -> 0 -> 255`, toggled spell bit 0 `A5 <-> A4`, Left/Right wrapped fields `0 <-> 9` between the first four spells (Hellfire through Fireball) and the last four (Elemental through Incinerate), and B discarded working edits to the list and record. A save wrote school 0 `001/254/A4`, kept the other nine schools and the record's name/ID/HP/stats/live mirror unchanged, kept roster slot 2 unchanged, and school 9 loaded its own `099/100/FF`; B returns to the roster/top page and the field exited clean (`$7E:1009-$100A=0612`, `$180A=00`, `$18F6=00`) (`work/artifacts/scratch/edit-magic-live.json`, 34/34 checks; screenshots `magic03-school-list_18067.png`, `magic05-editor_18181.png`, `magic09-field9-page2_18366.png`, `magic11-editor-edited_18594.png`, `magic13-school9-editor_18694.png`).

A full all-screens audit was rerun and live-checked in debug-en on 2026-12-30 against the rebuilt sprite-class FRIENDLY talk-quote ROM `work/build/en/en-debug-en.sfc` (SHA-256 `8babe32c15df63556a13c29cf908b9d5e6d0be6a514c9cfc7ab4c3987dd4007a`; the preceding placement ROM `16aa51ee...`, union-mask talk-quote ROM `ef924ae5...` and Audio-only ROM `baa6cf91...` also passed 71/71): one Mesen run traversed all eight top-page rows (including Toggles with all four Symbol Aggro modes and Battle Rank) and all nine Field Cmds subpages, and 71/71 checks passed (`work/artifacts/scratch/all-screens-live.json`, 28 screenshots `audit00-top_17801.png` through `audit99-field-return_22266.png`, including `audit06d-audio_20250.png` with `ALBUM 29` and `Destined Fate`, and `audit07c-toggles-friendly_21848.png`). The Audio page now also asserts the rendered text-layer rows: `0B00` renders `ALBUM 29` / `Destined Fate` with no second title line, `0B01` renders `ALBUM 07` / `Theme of Aisha` / `Out in the Steppes`, and raw `0B80` leaves the album/title rows empty (the earlier 68/68 run on this ROM checked only `field_audio_entry_state`). The preceding FRIENDLY run was 68/68 on `8345b005...`, the earlier pre-FRIENDLY run was 67/67 on `abe50764...` (27 screenshots through `audit99-field-return_22070.png`), and the earlier 2026-12-28 six-row pass was 52/52 on the previous ROM (`cfc88ed7...`; 23 screenshots through `audit99-field-return_21479.png`). Top page saved the `$7E:1009-$100A` field word (`0612`) into scratch and cleared the confirm flags. Map Warp opened on the field word `0612` at the 1s digit (nib 3), Up changed only the ones nibble and did not write `$7E:1009-$100A`. Edit Party opened slot 0, wrapped `0 -> 1 -> 0`, and the editor loaded record 0 (ID 00, HP 0060/0060, stats `05 06 04 04 04 05 05 04`) on field 0 before B returned to the roster. Edit Items page 1 opened slot 1 (`ID 064 QTY 003`), and Next page opened page 2 slot 7 (`ID 255 QTY 255`). Edit Magic opened slot 0, the school list opened school 0, and the editor loaded school 0 `000/000` mask `00` before B returned through schools to the roster. Edit Money opened on the seeded gold 200/jewels 0 counters as digits `0200000` on the gold 1s digit (digit 3), Up edited only the scratch digit, and B cancelled without writing WRAM. Every Field Cmds subpage opened with its expected state (`09` Item Rwd low byte 00, `0A` Gold Rwd low byte 00, Reward Flags page 1/row 0/bit 0, `0B` Audio low byte 00, `0C` City Ovl low byte 60, Magic Shops low byte 40, `0D` World Map low byte 00, `0E` Battles low byte 00, `0F` Screen FX `0FE2` index 0). Navigation checks: Item Rwd Up `00 -> 01`, City Ovl Up `60 -> 61`, Magic Shops Left/Right `40 <-> 50` basic/advanced, Screen FX Up `0FE2 -> 0FE3`; every B cancelled without confirming. The extended run additionally opened Toggles (top row 6) with initialized state (`$7F:E850-$7F:E853` = `00/00/A5/00`): WALK THRU WALLS toggled `0 -> 1 -> 0` with Right/Left, SYMBOL AGGRO cycled `0 -> 1` (passive) with Right and `1 -> 2` (hunt) -> `3` (friendly) -> `0` (normal) with A, Up returned to the walk row, and B returned to the top page with the field unchanged. Battle Rank (top row 7) opened on live rank 0/stage 0 with working digits `0000`, active digit 3, check-ran 0 and tier 0; Up changed only the working ones digit to `0001` without writing `$7E:1125-$1126` or `$7E:10F5`, Left/Right moved the digit cursor `3 -> 2 -> 3`, and B cancelled to the top page with live state and field unchanged; the world-check and Y-reset behavior are covered by the dedicated 27/27 Battle Rank probe below. After returning to the field, party, inventory, money and reward-flag bytes matched baseline, and the field word `0612`, X/Y `064/036`, `$12F2` (5), `$180A=00` and `$18F6=00` were restored; no screen changes were needed.

The Audio (`0B`) album and title readout was live-checked in debug-en on 2026-12-29 against the rebuilt `work/build/en/en-debug-en.sfc` (1,572,864 bytes, SHA-256 `baa6cf911b8b4ba11af71c2949c6022f98cce2db372e1775a396f2ff96feb6bd`): 9/9 checks passed (`work/artifacts/scratch/audio-live.json`, screenshots `audio-live-field-cmds-menu_17934.png` through `audio-live-field-return_18777.png`). `0B00` showed `ALBUM 29` and `Destined Fate`; `0B01` showed `ALBUM 07` with the two-line `Theme of Aisha` / `Out in the Steppes`; `0B2A` showed `ALBUM 34` and `Ending Theme 1/3`; `0B21` showed `ALBUM 01` and `Opening Overture 1/2`; `0B0D` and `0B24` showed `ALBUM NONE` with `Inn` and `SFX`; raw `0B80` showed `TYPE RAW SOUND` with no album/title rows. The readout uses row 14 for the album, rows 16/18 for the title lines and rows 20/22 for the audio controls. Punctuation follows the debug-en glyph filter (`[Inn]`/`[SFX]` lose brackets; parentheses and the hyphen in `Opening - Overture (1/2)` are normalized). Navigation through the nibble editor reached all sampled low bytes; B cancelled without dispatch (`confirmed=0`), final party/inventory/money/flags/field bytes matched baseline, and the probe returned to the field cleanly. The full all-screens audit was subsequently rerun on the `baa6cf91...` Audio ROM and passed 71/71 checks with the rendered text-layer album/title assertions; the rebuilt FRIENDLY talk-quote ROM `ef924ae5...` passed the same 71/71 audit (see the all-screens audit paragraph above).

The seventh top-page row opens the Toggles screen (SYS `0x09` mode `0x08` at `$28:A2C4`, file `0x1422C4`, 2,124 bytes, entry `JMP $28:A2C7`). It shows `WALK THRU WALLS` OFF/ON and `SYMBOL AGGRO` NORMAL/PASSIVE/HUNT/FRIENDLY with the selected row red; Up/Down wraps the two rows, Left/Right or A changes the value, and B returns to the top page. State is `$7F:E850` (walk flag), `$7F:E851` (aggro mode 0 normal / 1 passive / 2 hunt / 3 friendly), `$7F:E852` (init marker `$A5`) and `$7F:E853` (selected row); the page initializes OFF/NORMAL when the marker is not `$A5`. Hook `$01:8D71` (8-byte `JML $28:A950` + four `NOP`s) replays `LDA $11A0; BIT #$0080; BNE $01:8DB3` when off; when on it blocks out-of-bounds destinations (`$AA`/`$AC` >= `$80`) through the blocked return at `$01:8E4E` and otherwise jumps to `$01:8DE8`, bypassing only the tile/layer gate while keeping `StepBlockFlagsCheck`, NPC touch/step events, doors and the 128x128 map-edge bound. Hook `$01:C797` (4-byte `JML $28:A98A`) replays `LDA $CA; CMP #$F0` and resumes at `$01:C79B` in normal mode, redirects `$F3`/`$F4` symbols whose event high byte is `$0E` or whose event word is `$035B` (dragon-quest talk symbols) to the random-wander body at `$01:C7CC` in passive and friendly modes, and redirects `$F0-$F3` symbols whose event high byte is `$0E` to the chase body at `$01:C81D` in hunt mode. Hook `$01:C1AD` (4-byte `JML $28:AA22`) handles `FieldEventStart`: in friendly mode it cancels a queued `$0Exx` contact event by clearing `$7E:18F6-$18F7` and `$7E:180A`, then tests `$7E:18F6` bit 6 (set by `NpcTouchEventCheck` as `$C1` for a player bump or A press, clear as `$81` from `NpcLeaderTileCheck` when a symbol walks into the party). When bit 6 is clear it returns silently with no quote or battle. When bit 6 is set it computes the vanilla talk-window style `$15FA` from the party position relative to `eventNpc` (`$7E:15F9` -> NPC word at `$7E:1127 + 2*slot` vs party `$7E:100B/$100C`, same comparisons as `FieldNpcEventStart`: party below 0, left 1, above 2, right 3), resolves the triggering symbol's visible sprite class at runtime from `eventNpc` (`$7E:15F9`): tileset offset `$7E:182C` (field direct page `D=$1800`, DP `$2C`) + graphics block (`$7E:145D + slot`, low 5 bits) * 2 + Alt bit (`$7E:143E + slot`, bit 7), reads the stream id from the `$28:E63A` 1,536-byte sprite-class table (entries `0x88 + class 0-32`, with `0xA9` fallback for blocks >= `$18`), and speaks the matching two-line quote stream `0x88-0xA9` at `$28:EC3A` through `RunTextStream_Far` (`$00:980C`, `X = $0400 | stream id`) with `$1880` bit 5 held while open; it restores the caller's saved `$15FA`, clears `$1880` bit 5, restores X/Y width, and returns through bank `$01`'s `FieldNoOp2` `RTS` at `$01:C2A3` (restoring PBR), leaving `$035B` talk and `$09/$0A/$0C` scripted events untouched; every other case replays `REP #$20; LDA $F0` and resumes at `$01:C1B1`. The Toggles screen and the walk/symbol hooks were live-checked in debug-en on 2026-12-29 against the then-current three-mode build `work/build/en/en-debug-en.sfc` (SHA-256 `136cbf94...`): 32/32 checks passed (`work/artifacts/scratch/toggles-live.json`, 15 screenshots `toggles-live-*` from `toggles-live-menu-open_17942.png` through `toggles-live-0600-door-vehicle_18495.png`). The earlier 2026-12-28 pass was 21/21 on the previous ROM (`63ac5abd...`). The UI initialized `$7F:E852=$A5` with OFF/NORMAL, wrapped WALK THRU WALLS ON/OFF, wrapped SYMBOL AGGRO NORMAL/PASSIVE/HUNT on both Left and Right, changed values with A, and returned to the field clean on B. On Mt. Tomae `078B`, the wall blocked OFF at `(59,28)`, Walk ON crossed it to `(55,28)`, holding left stopped at the map edge `(0,28)` instead of wrapping to x=255, the step event fired (`078B -> 0795`, `$15F0=0795`) and the static NPC touch fired (`$15F0=0CDE`). On Mt. Scurve `063D`, the wall blocked OFF at `(25,29)`, Walk ON crossed it to `(21,29)`, the step event fired (`063D -> 063C`, `$15F0=063C`) and the HUNT chase touch produced the `0E04` event after the `0FFE` preamble. On Mt. Tomae talk maps `078F` and `0794`, each with two `$035B` F3 symbols, the per-180-frame-window counts were: `078F` NORMAL `559/559/155/404`, PASSIVE `559/0/559/0` (talk-calm branch fired; `$180A=00`), HUNT `559/559/155/404`; `0794` NORMAL `164/164/36/128`, PASSIVE `558/0/558/0` (talk-calm branch fired; `$180A=00`), HUNT `164/164/36/128`. In the `0794` NORMAL and HUNT windows the chasers reached the party and raised the `0E08` battle (`$180A=04`, `$15F0=0E08`), while PASSIVE kept the window event-free. The Crystal City `0600` doorway at `(59,93)` has tile attribute `$2601`: with Walk ON on foot the party stepped into it and the door moved it to `0604` (`$180A=04`, `$15F0=0604`), while with `$10FB/$10FC=1` (`vehicle`) the same step was blocked at `(60,93)` on `0600`. Breakpoint counts per 180-frame window: `078B` one battle symbol had NORMAL `276/276/156/120` (hook/normal/wander/chase), PASSIVE `276/0/276/0`, HUNT `276/0/0/276`; `063D` two battle symbols had NORMAL `528/528/273/255`, PASSIVE `558/0/558/0`, HUNT `558/0/0/559`. The FRIENDLY fourth mode was live-checked in debug-en on 2026-12-29 against the earlier three-mode-plus-FRIENDLY build `work/build/en/en-debug-en.sfc` (SHA-256 `8345b005...`): 10/10 checks passed (`work/artifacts/scratch/friendly-live.json`). The UI initialized OFF/NORMAL, cycled SYMBOL AGGRO `0 -> 1 -> 2 -> 3 (FRIENDLY) -> 0` with Right, wrapped Left/A back to 3, and returned cleanly on B. On `078B` the `$0E0D` F3 symbol counts were hook/wander `276/276` with normal/chase 0; on `078F` the `$035B` F3 talks were hook/talk-calm/wander `559/302/559` with normal/chase 0. For the real Mt. Scurve `063D` `$0E04` contact (party at `(22,35)`, slot 6 stepped in with a `$F2` path), PASSIVE control hit `event_hook=1`/`event_resume=1` and queued `$180A=04`, `$18F6=$81`, `$18F0=0E04`, while FRIENDLY hit `event_hook=1`/`event_resume=0` with `$180A=00`, `$18F6=00` and stayed on map `063D`; the suppression return through `$01:C2A3` also keeps the caller in bank `$01`. The talk-quote rollout with vanilla window placement and player-contact gating was live-checked in debug-en on 2026-12-30 against the rebuilt sprite-class ROM `work/build/en/en-debug-en.sfc` (SHA-256 `8babe32c...`): 19/19 checks passed (`work/artifacts/scratch/friendly-live.json`, screenshots `friendly-live-menu-open_17942.png`, `friendly-live-menu-friendly_18018.png`, `friendly-live-field-return_18176.png`, and per-case `friendly-live-top_a-quote_18479.png` / `friendly-live-top_a-quote-closed_18540.png`, `top_bump`, `bottom_a`, `bottom_bump`). Player contacts (A and bump, `$F6=$C1`) on Mt. Scurve `063D` `$0E04` resolved the triggering slot-6 NPC's visible sprite at runtime (`tilesetOffset $00C0`, `gfx $47`, `facingMove $2A`, table index `206`), read the `$28:E63A` table entry (`stream id 0x9C`, selecting the `std:4E` Insect class, index 20), and breakpoint logging at `RunTextStream_Far` (`$00:980C`) recorded `X=0x049C` while read-logging captured all 33 bytes of stream `0x9C` in order at `$28:EEDF-$28:EEFF` (decoding to `THE SWARM MEANS PEACE` / `PASS ON BY`). With the party below the symbol the hook set vanilla style 0 (text row `0x02`, top bubble), and with the party above it set style 2 (text row `0x13`, bottom bubble); the native DDSTranslation VWF engine rendered the quote into VWF map-buffer rows 1-2 (12 cells each, tiles `0x00-0x17`, attribute `0x21`) while window 0 was open and `$1880=0032`, the saved pre-quote style was restored on close, window 0/1 closed, `$1880=0012`, `$180A=00`, `$18F6=00`, no `$0Exx` battle, and map `063D` intact. For a symbol walking into the party (`$F6=$81`) the hook fired (`event_hook=4`), did not resume (`event_resume=0`), ran no quote stream (`quote_run=0`, `quote_stream_read=0`), left window 0 closed, and the party walked away cleanly from `(22,35)` to `(20,35)` on `063D` (passive control on the same contact still queued `$180A=04`, `$18F6=$81`, `$18F0=0E04`). The same ROM also passed the full 71/71 all-screens audit above.

The World Map setup page and World Unlocks editor were live-checked in debug-en on 2026-12-29 against `work/build/en/en-debug-en.sfc` (SHA-256 `72726125...`): 40/40 checks passed (`work/artifacts/scratch/world-map-unlocks-live.json`, 27 screenshots `work/artifacts/scratch/mesen-results/screenshots/post-wm*.png`). Setup rendered `LOCKED` skip feedback, `OPEN 5/5 ENTRIES`, named entries and `CANNOT OPEN ...` reasons; A refused hidden start records, `0DF0`, all-locked bits, zero-visible-entry states and empty region C; the stub rejected injected hidden `069C`, `0000` and closing `1A00` returns, and accepted a valid `0569` entry. The editor started on the selected region bit, toggled live `$109D/$109E` and area bits including Doradol's `10A0` B6, warned `SAFE OMITS 3 BROKEN BITS`/`INCLUDES FAKE LIGAU`, applied SAFE/ALL/NO presets for both tabs, and setting NO MAPS left setup blocked at `CANNOT OPEN NO REGIONS` until SAFE MAPS restored `$109D-$109E=1FFB` and the picker opened with five entries. Setup shows readable region labels, visible/record entry counts, start-entry labels or `OUT OF RANGE`, and status lines `READY  A TO OPEN` or `CANNOT OPEN NO REGIONS`/`NO ENTRIES`/`BAD ENTRY`/`ENTRY HIDDEN`. World Unlocks has a region tab showing 16 named region bits in LOW/HIGH rows and an area tab showing ten named area bytes in a four-row bit grid across three pages (`PAGE n/3`); Left/Right selects the bit, Up/Down switches rows or wraps area bytes, A toggles the live bit, L/R switches tabs, X opens mode-filtered presets (`SAFE MAPS`/`ALL MAPS`/`NO MAPS` or `SAFE AREAS`/`ALL AREAS`/`NO AREAS`), and B returns to World Map setup. Region/area warnings name empty-town regions (including fake Ligau and Valhalland) and the three broken area bits (Doradol, Iron Rock, Kant Isle).

The eighth top-page row opens the Battle Rank screen (SYS `0x09` mode `0x09` at `$28:D300`, file `0x145300`, 3,705 bytes, entry `JMP` to its screen at +0x000). It shows `EVENT RANK nnnn` as four decimal digits (starting on the 1s digit, active digit red), `STAGE nn/32` (or `STAGE MAX` at 32 or above), `FORMATION TIER nn/15` from `formation_value_thresholds`, and a `WORLD CHECK`/`WORLD RESET` row. Left/Right selects a digit, Up/Down changes it, A writes `$7E:1125-$1126` and returns to the top page, B cancels without writing, and X saves the working rank then runs `JSL $00:8021` with A=0x16 (`event_script_2nd_08`) without reloading the field and reports `WORLD CHECK old TO new`. Y is the deliberate world-state reset: it saves the working rank, computes the target stage 0-32 from the `$09:BC60` threshold words, sets `$7E:10F5` directly, rebuilds all 96 rank nibbles at `$7E:10BD-$10EC` by replaying the 34 x 48-byte `$1C:F0A0` records from a zero base with the game rules (new `$F` skips, current >= `$D` skips, local nibbles 0-15 and 80-95 overwrite, `$E` increments, otherwise max), preserves any non-zero nibble that differs from the live stage canonical value (sticky markers and non-rank flags), sets `$10BC=1`, stays on the screen and reports `WORLD RESET old TO new`. State lives at `$7F:E865-$7F:E87A` (working digits, active digit, stage before/after, check-ran flag 0/1/2 and derived tier plus the Y-reset replay temps). The editor clamps to 0-9998 and keeps 9999 unreachable: at 999x the ones digit wraps 8 <-> 0. The rank model, threshold tables and `$02:BED8` correction are in 5.15; research log: [20261229-03 battle-rank research](../../library/sessions/current/20261229-03_rs1-baserom_battle-rank-modifier-research.md). The earlier world-check-only pass was 18/18 on the previous ROM (`abe5076400220fc95fa482726a1eea4a188800565ca8dd0c846fa14b7fcdd00f`; 10 screenshots `rank-live-open_17967.png` through `rank-live-top-after-save_19271.png`). Live-checked again with the Y reset on 2026-12-29 against `work/build/en/en-debug-en.sfc` (SHA-256 `c8a6e51d852d223d9ff75ccf2ccd81b27a7d020ed3053d64bddbfd7e76e41df8`): 27/27 checks passed (`work/artifacts/scratch/battle-rank-live.json`, 18 screenshots including `rank-live-reset-0000_19122.png` and `rank-live-reset-markers_18120.png`). Opening on seeded rank 0/stage 0 showed `0000`, stage 0 and tier 0; Up changed only the working ones digit and B returned to the field clean. Working `0064` showed tier 1 without touching `$7E:1125`; X saved rank 64 and advanced stage 0 -> 3 on thresholds `0x20/0x30/0x40`, set `$10BC=1`, changed the `$10BD-$10EC` nibbles, and kept the field word `0612`, X/Y, `$15F0`, `$12F2` and region bits `$109D-$10A8` unchanged. Working `1039` advanced stage 0 -> 31 (below the `$0410` = 1040 threshold); working `1040` then advanced 31 -> 32 (`$10F5=32`, `$10BC=1`) without running past the 34-entry record table, and a repeat check stayed at stage 32. Working `9998` wrapped the ones digit 8 -> 0 -> 8, X saved 9998 with stage 32, and A saved without advancing stage. Y reset was verified by lowering 1040/stage 32 -> 1039/stage 31 (exact stage-31 nibbles including the stage-31 `$D` at local 60), -> 0064/stage 3, and -> 0000/stage 0 (exact baseline nibbles `F`/`E`/`E`), returning a clean field on B; forward reset from stage 0 to 0064 built the same stage-3 nibbles and a follow-up X check stayed staged 3 -> 3; a seeded non-rank `$C` nibble survived the reset while baseline `F`/`E` markers were preserved.

**Controls.**

| Screen | Input and effect |
|---|---|
| Field | **L + R + Start** opens the menu. Start alone keeps the normal field PAUSE stream. |
| Top page | Up/Down selects a row; A confirms; B closes the menu and returns to the field. Rows: Map Warp, Edit Party, Edit Items, Edit Magic, Edit Money, Field Cmds, Toggles, Battle Rank. The subtitle shows the current save-screen area name and the portrait follows roster slot 1's character id. |
| Map Warp | The thousands digit is fixed at `0`; Left/Right cycles the hundreds, tens and ones digits (starting on the 1s digit, highlighted red via attribute `$24`), and Up/Down changes the active digit (hundreds wraps 5-8; tens/ones wrap 0-F), keeping the word in `$0500-$08FF`. The `AREA ID` row shows the raw area byte plus literal record `+7` area name (regular digits), `SCENE` shows the Gaia scene key (thin digits), `X`/`Y` show entry coordinates from `$19:E802 + index*4` (`N/A` for non-normal rows), and `SUB` shows the manual sidecar label (`UNLABELED` when absent; `VOID` for `*unused*` rooms). A confirms and returns to the field (the stub leaves `$7E:1009-$100A` for `FieldCmd_Map`, invalidates the `$7E:15E4/$7E:18D8/$7E:18DA` visual cache keys, then rewrites `$7E:111D-$1120/$7E:11A1` to the target's same-area `_01` hub or restores the pre-warp previous-map record); B cancels and returns to the top page without changing the word. |
| Edit Party | The roster lists the six `$7E:0000-$7E:02FF` party records with slot number, stored 8-byte name, two-digit character ID and current/max HP; Up/Down wraps the six slots with a red cursor, A opens the slot editor and B returns to the top page. The slot editor edits character ID (0-59), current HP (0-999), max HP (0-999) and the eight saved stats (`STR VIT DEX AGI INT WIL COM CHA`, 0-99) in a two-column grid with the active field red; Left/Right wraps fields, Up/Down wraps values, A clamps HP to max, writes the record plus the live stat mirror (`+$1E..+$25`) and returns to the roster, and B discards the working copy and returns to the roster. |
| Edit Items | Up/Down selects a slot or page row; A opens the selected slot; B returns to the top page. Pages 1-10 show six slots each and page 11 shows slots 61-62 in a 29-column box whose `SLOT ID QTY NAME` rows show the slot, three-digit decimal ID, three-digit quantity and the base-ROM item name (`EMPTY` for ID 255 or an empty slot). Prev page and Next page wrap 1 <-> 11; Back returns to the top page. |
| Item slot editor | Left/Right selects ID or QTY; Up/Down changes the value by 1; L decreases and R increases by 10; the overlay shows a live `NAME` line for the current ID; A saves `$7E:101D + 2*(slot-1)` (ID) and `+1` (QTY) and returns to the same page; B cancels the edit and returns to the same page. |
| Edit Money | Shows `GOLD dddd` and `JEWELS ddd` from `$7E:1006-$1007` and `$7E:1008`; the selector starts on the gold 1s digit (red). Left/Right wraps across the 4 gold digits and 3 jewel digits, Up/Down cycles the active digit (0-9 for gold; 0-2 for jewel hundreds; 0-5 for jewel tens/ones when clamped at 2xx), and jewel edits clamp into 0-255. A saves the recomputed counters and returns to the top page; B cancels without writing and returns to the top page. |
| Field Cmds | Up/Down selects Item Rwd (`09xx`), Gold Rwd (`0Axx`), Reward Flags, Audio (`0Bxx`), City Ovl (`0Cxx`), Magic Shops, World Map (`0Dxx`), Battles (`0Exx`) or Screen FX (`0Fxx`); A opens the selected page and B returns to the top page. |
| Field command hex pages | Left selects the low byte's high nibble and Right its low nibble (starts on the low nibble); Up/Down changes the nibble 0-F; A confirms, B returns to Field Cmds. Item Rwd shows ITEM ID, NAME (the base-ROM item name, or EMPTY) and FLAG NEW/SET; Gold Rwd shows `GOLD dddd` (reward byte * 20) when bit 7 is clear or `JEWELS ddd` (reward byte & `$7F`) when bit 7 is set, plus FLAG NEW/SET; Audio shows SEQUENCE, ZERO POINTER, OUT OF BOUNDS or RAW SOUND; Battles shows NORMAL BATTLE for `0E00-0E7F` or EVENT BATTLE with W0/W1/W2 for `0E80-0EFF`. On Item Rwd and Gold Rwd, X clears the selected entry bit in `$10FD-$111C` and immediately flips the page to `FLAG NEW` so the reward can trigger again, and Y opens the Reward Flags overview at that entry's flag bit; B returns to the same reward page with the edited word restored. Audio and Battles ignore X and Y. Confirm reloads the field through kind 4 and dispatches the chosen word. |
| Reward Flags | Up/Down wraps the 4 byte rows on the current page, Left/Right wraps the 8 bit columns, L/R shoulder buttons wrap the 8 pages, and A toggles the highlighted bit in place; B returns to Field Cmds (or to the originating Item Rwd/Gold Rwd page when entered with Y). Rows show `$10FD-$111C` byte addresses and their 8 bits (bit 0 left), the selected bit is red, and the readout shows `LOW xx BIT n NEW/SET` plus the selected low byte's `ITEM ddd` and `GOLD dddd` (reward byte * 20) or `JEWELS ddd` (reward byte & `$7F`) from `$1D:FAC0`. |
| City Ovl | Left/Right selects the low byte's high or low nibble (starts on the low nibble) and Up/Down changes it, beginning at `0C60`. For `0C60-0C7F` the page shows `SND`, `FIELD`, and the `$78` table-gate status (`BRANCH TABLE 78/7F` or `BRANCH FALLBACK 0FF1`); other values show the matching event-script-12 special branch (`BE9B` `$F8`, `BF2C` `$FD`, `C031` `$2C`, `C46D` `$F0`, `C4C0` `$F4`, `BA8D` low < `$40`, `C1C3` low < `$60`, `BD77` low >= `$80`) or `NO TABLE ROW`. A confirms, B returns to Field Cmds. |
| Magic Shops | Up/Down wraps the ten real school nibbles 0-9 (Fire, Water, Earth, Wind, Light, Dark, Evil, Spirit, Sorcery, Mirage; wrapping 9 <-> 0 and skipping the filler nibbles `0C4A-0C4F`/`0C5A-0C5F`); Left/Right toggles basic/advanced (`0C4x`/`0C5x`). The header shows `MAGIC word`, `BASIC` or `ADVANCED`, and the school name; slots 1-7 show spell name, price and level for basic shops, and advanced shops add slot 8 (the ultimate). A confirms the selected word (clean kind-4 reload then dispatch); B returns to Field Cmds. |
| World Map | Left/Right changes the region 0-F and Up/Down changes the starting entry 0-F of the `0Dxx` picker setup (`WORD`; low nibble region, high nibble entry). The setup page reads `$7E:109D-$109E` region bits and `$7E:109F-$10A8` area bits to show the region name, `LOCKED` effective skipped region, `OPEN n/n ENTRIES` or `OPEN NO TOWN ENTRIES`, `ENTRY n NAME` or `NO RECORD`/`OUT OF RANGE`, and `READY  A TO OPEN` or `CANNOT OPEN NO REGIONS`/`NO ENTRIES`/`BAD ENTRY`/`ENTRY HIDDEN`. A only opens the native map picker when ready; X opens World Unlocks; B returns to Field Cmds. The picker skips locked regions as usual; A selects the highlighted entry and B returns the region's saved default (highlighted start) entry. The selected word is validated against the visible entries at `$7F:2B50` (`$7E:1234` count), the current field reloads through kind 4, unmatched/hidden/empty results are rejected without dispatch, map words `$0500-$08FF` apply through the Map Warp/hub path, other valid word classes dispatch once, and a returned `0Dxx` region-switch word stops after the clean reload. |
| World Unlocks | X on the World Map setup page opens the live editor for `$7E:109D-$109E` (region tab: 16 named bits in LOW/HIGH rows) and `$7E:109F-$10A8` (area tab: ten named bytes in a four-row bit grid across `PAGE 1/3`-`PAGE 3/3`). Left/Right selects a bit, Up/Down switches the region row or wraps the area byte (including page changes), A toggles the live bit, L/R switches tabs, X opens mode-filtered presets (`SAFE MAPS`/`ALL MAPS`/`NO MAPS` or `SAFE AREAS`/`ALL AREAS`/`NO AREAS`, Up/Down chooses, A applies, B backs out), and B returns to World Map setup. The readout names the selected bit and shows ON/OFF; warnings cover zero unlocked regions, empty-town regions (fake Ligau, Valhalland, aliases) and the broken Doradol/Iron Rock/Kant Isle area bits. |
| Battle Rank | Shows `EVENT RANK nnnn` as four decimal digits (0-9998, starts on the 1s digit, active digit red), `STAGE nn/32` (or `STAGE MAX` at 32 or above), `FORMATION TIER nn/15` from the rank thresholds, `WORLD CHECK old TO new` after a check or `WORLD RESET old TO new` after a reset. Left/Right selects a digit, Up/Down changes it (ones wraps 8 <-> 0 at 999x so 9999 is unreachable), A writes `$7E:1125-$1126` and returns to the top page, B cancels without writing, X saves the working rank then runs event script `$16` through `$00:8021` without reloading the field and reports the stage before and after, and Y saves the working rank, sets `$7E:10F5` directly to the threshold-implied stage 0-32, rebuilds `$7E:10BD-$10EC` from the `$1C:F0A0` records while preserving non-rank sticky flags, sets `$10BC=1` and reports the reset stage. State lives at `$7F:E865-$7F:E87A`. |
| Screen FX | Up/Down cycles the 16 decoded `$0Fxx` parameters (TintOff through FlashWhite), showing `FX nn/16`, the current word and effect name; A confirms, B returns to Field Cmds. |
| Edit Magic | The roster lists the six `$7E:0000-$7E:02FF` party records with slot, stored 8-byte name and two-digit character ID; Up/Down wraps the six slots with a red cursor, A opens the school list and B returns to the top page. The school list pages five schools at a time (`PAGE 1/2`/`PAGE 2/2`, auto-flipping at school 4/5) and shows each school's current level (`+$26..+$2F`), max level (`+$30..+$39`) and learned-spell mask (`+$3A..+$43`) as `CUR/MAX MASK`; Up/Down wraps the ten schools with a red cursor and A opens the school editor. The editor edits current level and max level (0-255 wrapping) and the eight learned-spell bits (bit 0 = first spell through bit 7 = eighth spell) on a two-page field grid with the active field red; Left/Right wraps fields 0-9, Up/Down adjusts a level or toggles the selected spell bit (spells shown ascending, four per page), A writes current level, max level and mask to the record and returns to the school list, and B discards the working copy and returns to the school list. |

Known gaps: the top page wires all eight rows (Map Warp, Edit Party, Edit Items, Edit Magic, Edit Money, Field Cmds, Toggles, Battle Rank); the Field Cmds subpages cover 09/0A/0B/0C/0D/0E/0F plus Magic Shops and the Reward Flags overview. The current bank-`$27` layout leaves 1,610 bytes free across seven gaps (largest 538 bytes at `$27:FDE6-$27:FFFF` after the Field preview): 170 bytes at `$27:8156-$27:81FF` before the Edit Money editor, 19 bytes after the Edit Magic editor at `$27:8FED`, 48 bytes after the Edit Magic strings at `$27:93D0-$27:93FF`, 128 bytes after the Edit Party editor at `$27:9F80` before the `$27:A000` Gaia preview, 196 bytes before the SYS handler at `$27:C93C`, 511 bytes after the SYS handler at `$27:F201-$27:F3FF` before the `$27:F400` field preview, and 538 bytes after the field preview at `$27:FDE6`, plus 240 bytes at `$28:AB10-$28:ABFF`, 2,409 bytes at `$28:BE97-$28:C7FF`, 103 bytes at `$28:D299-$28:D2FF`, 135 bytes at `$28:E179-$28:E1FF` before the Audio track metadata, and 3,891 bytes at `$28:F0CD-$28:FFFF` after the FRIENDLY talk quotes in bank `$28` (8,388 bytes free total; bank `$28` free subtotal 6,778 bytes across five gaps); see [data/references/rs1-debug-en-layout.md](data/references/rs1-debug-en-layout.md) for the exact map. Further overlays should go in a new `$27` gap or the bank-`$28` tail rather than the main handler. The release workflow builds `dist/en-debug-en.ips` from the module patch records and attaches it to GitHub releases; `npm run build:debug-en` emits the local diff patch with `--ips` (`work/build/en/en-debug-en.ips`), and `node tools/build-debug-menu-en.mjs --ips-out=<path>` writes a standalone patch without a ROM. The module JSON remains the patchable source.

## 11. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| No ROM in the workspace | Tier 1 gate blocked | Place JP v1.1 and EN Rev 1; never download |
| Text encoding unknown | Tier 1 cannot close | Locate one family and prove a round-trip before scaling |
| Character fingerprint alias | Wrong record origin | Confirm with class/equipment fields; keep confidence visible |
| WSC treated as canon | Wrong restoration design | Inventory status and evidence rules |
| JP patch licensing | Redistribution risk | Decompose behavior; never commit patch bytes |
| SRAM expansion on hardware | Save loss | 16 KB gate, hardware-accurate emulation, backup saves |
| B-side slot collision | Duplicate NPCs, broken events | Full table dump and free-slot audit first |
| Minstrel scope creep | Unbounded new art and script | Schiele pub arc first; new characters deferred |
| EN relocation | JP offsets fail | Separate extraction and parity checks |
| Save compatibility | Player data loss | System File, migration note, no silent slot changes |

## 12. Open decisions

1. Exact JP v1.1 CRC32 and header values; recorded on first preflight. **Resolved:**
   CRC32 `9684526D` and SHA-256 pinned in `data/jp/config.json`.
2. Exact EN patch version and expanded size; recorded on first preflight. **Resolved:**
   DDSTranslation v1.2, 1,572,864 B, CRC32 `BAAA8625`, SHA-256 `e70f37fe...`,
   pinned and verified in `data/en/config.json`; the proof artifact is
   `work/artifacts/text-en.json`.
3. Character table offset, stride and record layout; resolved by discovery plus
   confirmation. **Resolved:** `0x0F2208`, stride 64, 60 slots, `layout-v1`,
   confidence 1.
4. Text codec for JP and EN; resolved by the first located family. **Resolved:**
   `rs1-kana-kanji`, `rs1-town`, `rs1-town-en` and `ddst-latin`; nine families
   round-trip (six JP, three EN).
5. The four B-side characters; resolved after the dump.
6. Purse upgrade cost and cap; resolved in the economy module.
7. SRAM target and whether the 16 KB gate uses Fated as a comparison or an independent implementation.
8. Release order within Tier 4 after the flagship slice.
9. Whether the six generic names become recruitable generics, B-side slots or remain unused.
10. How much of Minstrel Song's Black Diamond quest is authored before the first Expansion release.

## 13. First work sessions

Items 1-4 are complete as of 2026-12-07; items 5-10 remain in order.

1. Place both ROMs, run preflight, record CRC32 and SHA-256. **Done.**
2. Extract and rebuild both; close the byte-perfect half of the Tier 1 gate. **Done.**
3. Run `characters discover`, confirm the table with class and equipment fields, dump
   both targets. **Done:** `0x0F2208`, stride 64, 60 slots.
4. Locate one text family per target and prove a byte-identical round-trip. **Done:**
   nine families across both targets (six JP, three EN).
5. Deep-extract Tiger pages 81, 82, 126, 117 and 118 into validation fixtures.
6. Reproduce the Gray duplicate bug and decide Tier 2 versus protagonist regression.
7. Locate the QoL hooks: movement speed, encounter accumulator, text delay.
8. Implement the Diamond/Schirach slice against event rank, not inventory.
9. Add the 16 KB SRAM gate before any 32 KB work.
10. Only after 1-4, choose four B-side candidates and audit their slots.

## 14. Definition of done

Tier 1: both targets preflight, extract, rebuild byte-perfectly, dump the character table with confirmed layout, locate one text family per target with a round-trip, manifest all 98 Tiger pages, validate the inventory.

Tier 2: each fix has a reproduction, a cause, a patch, a regression and a release note; no balance changes.

Tier 3: each toggle is independent, off by default in later tiers, documented and balance-neutral.

Tier 4: each restoration has SFC evidence, an event-rank integration, a balance target, a regression pass and a `Restoration` label.

Tier 5: each module is independently selectable, labeled `New` or `Reimagined`, save-safe, and absent from a Restoration-only build.

## Appendix A: command reference

| Command | Reads ROM | Writes |
|---|---|---|
| `preflight` | Yes | `work/artifacts/preflight-<target>.json` |
| `extract` | Yes | `work/extracted/<target>/` |
| `rebuild` | No | `work/rebuilt/<target>/` |
| `verify` | No | Nothing |
| `build --dry-run` | No | `work/artifacts/plans/` |
| `build` | Yes | `work/build/<target>/`, `work/artifacts/plans/` |
| `parity` | Optional | `work/artifacts/parity.json` |
| `modules` | No | Nothing |
| `characters discover` | Yes | `work/artifacts/characters-discovery-<target>.json` |
| `characters dump` | Yes | `work/artifacts/characters-<target>.json` |
| `dump` | Yes | `work/artifacts/dump/` (JP and EN) |
| `fonts` | Yes (both ROMs; optional captures) | `work/artifacts/fonts/` |
| `index:tigers` | No | `data/references/tigers/index.json` |
| `inventory` | No | Nothing |
| `progress` | No | `README.md` (with `--write`) |
| `site` | No | `docs/index.html` (with `--write`) |
| `gate tier1` | Yes | `work/artifacts/gate-tier1.json` |
| `check` | No | `work/artifacts/check.json` |
| `ghidra:bank` | Yes | `work/artifacts/ghidra/` |
| `ghidra:index` | No | `data/<target>/code/index.json` |
| `ghidra:transfer` | No | `data/<target>/code/index.json` |
| `save-editor` (`tools/save-editor/server.mjs`) | No | Browser UI; writes one `.srm` slot in place with `.bak` backup |
| `save-editor:cli inspect` / `patch` / `copy` (`tools/save-editor/cli.mjs`) | No | Summary/JSON; `patch`/`copy` write one `.srm` slot in place with `.bak` backup |
| `save-editor:winforms:test` (`dotnet test`) | No | Nothing (builds and runs the Core/session tests) |
| `save-editor:winforms:publish` (`dotnet publish`) | No | `work/build/winforms/Rs1SaveEditor.exe` (self-contained single-file win-x64) |

## Appendix B: character ID summary

| IDs | Count | State |
|---|---|---|
| `0x00`-`0x07` | 8 | Protagonists |
| `0x08`-`0x11` | 10 | Subcharacters |
| `0x12`-`0x13` | 2 | Schiele and Haoran, full data, never join |
| `0x14`-`0x15` | 2 | Jean and Raphael |
| `0x16`-`0x19` | 4 | Empty |
| `0x1A`-`0x1E` | 5 | Schirach, Death, Red Mage, Soldier 1, Soldier 2 |

Generic names: six, IDs unmapped. Battle sprite IDs: Death `0x51`, male mage `0x57`, female warrior `0x5B`, male priest `0x5E`, female priest `0x5F`, mysterious man `0x61`, Schiele `0x6B`.

## Appendix C: module and preset map

`vanilla` -> none.
`fixes` -> `fixes`.
`qol` -> `fixes`, `qol`.
`restoration` -> `fixes`, `restoration-core`, `restoration-world`, `restoration-magic`.
`fated-parity` -> `fixes`, `qol`, `randomizer`.
`expansion` -> restoration plus `systems`, `protagonists`, `minstrel`, `economy`.
`mastered` -> all non-conflicting modules.
`debug-en` -> `debug-en` (EN only; development, not a release preset).

Dependency order is resolved from `requires`; the order above is the intended reading order.

## Appendix D: inventory decisions

`adopt`: preserve the 9,999 cap as intentional.
`decompose`: WSC dash, JP patches, Fated encounter gate.
`reimplement`: Diamond/Schirach, Isle of Evil/Emerald, Copper Pass, unused monsters, Dark/Evil magic, Galahad, Minstrel Schiele arc, Black Diamond.
`reference-only`: WSC four saves, Fated SRAM and randomizer behavior, Beloved Schiele, unused sprites.
`reject`: WSC inventory-check pattern, WSC "complete version" framing, the 24-entry table, the `0x00-0x17` protagonist range, Saruin/Elore attribution, Fated gold conversion and multipliers.
`defer`: Minstrel new recruits, Gray duplicate fix.

## Appendix E: GaiaLabs analysis migration assessment

Status: draft assessment, not adopted (2026-12-25). The project keeps its existing map layout and native pipeline. This assessment covers adding `@gaialabs/analysis` 0.1.0 as a development-only tool against the current `data/gaia/` tree, without moving to game folders (`games/rs1/game.json`) or adopting the GaiaLabs kit layout yet.

**Why consider it.** `@gaialabs/analysis` supplies four spec-driven commands:

- `audit`: read-only coverage, fan-in and cross-file references.
- `names`: add or rename labels and RAM names across names, notes and database files; `--check` validates.
- `merge`: write block notes, part notes and inline comments; `--check` finds stale notes.
- `blocks`: regroup, split, retype and rename blocks, verified by a scratch extract/rebuild and a byte-exact test.

It is a development tool, not a runtime dependency. `@gaialabs/core` stays the only runtime dependency and the native pipeline remains unchanged. Package terms: `@gaialabs/analysis` is GPL-3.0-or-later, Node >=22.18, peer `@gaialabs/core` ^1.0.16; core 1.0.17 requires Node >=24. Existing CI workflows run Node 20 except release (Node 24), so any analysis command must stay out of Node 20 CI or those jobs must move to Node 24.

**Current fit.**

- The existing `data/gaia/` tree already matches the legacy baserom shape the analysis package expects: `data/gaia/jp/config.json` (`memoryMode: "Lo"`, `pinnedLayout: true`) with `blocks.json`, `files.json`, `names/bankNN.json`, and notes under `data/gaia/notes/{blockNotes,partNotes}`.
- `npm run extract:gaia` already emits a tagged tree at `work/extracted/gaia/jp/` with `.extract-state.json` (`status: "complete"`, `mode: "tagged"`), which `merge --check` and `names` can read directly.
- `src/engines/gaia.mjs` already builds the `DbGameRomModule` shape from the flat files in `loadGaiaDb(core)`; the existing JP round-trip test proves that module extracts and rebuilds byte-identically.
- Legacy upstream config (local clone `data/references/local/gaia-rs1-baserom`) used `blocks.tolerantReferences: true` because its regroups compared references by address and required byte identity. That setting is needed for RS1 `blocks` work if an analysis migration is attempted.

**Gaps without a map-layout move.**

1. No `gaia.config.ts` / `gaia.config.mjs` project descriptor. `@gaialabs/analysis` resolves a baserom via `defineProject({ core, defaultRegion: 'jp', regions: { jp: { db: 'data/gaia/jp', notes: 'data/gaia/notes', extracted: 'work/extracted/gaia/jp', ... load: () => loadGaiaDb(core), rom: { env: 'RS1_ROM_JP', fallback: 'roms/romancing-saga-jp.sfc' } } }, ... }, blocks: { tolerantReferences: true } })`. A JavaScript config can avoid adding TypeScript just for the shim.
2. No names index file. In a baserom project, `names --check` reads `namesIndex` (default `src/names.ts`) and fails when it is missing. Keeping `data/gaia/jp/names/` in place would require a tiny compatibility file that imports the 16 bank JSON files and exports the merged names map (or an analysis-visible equivalent) for `names --check`. This is a new bridge file, not a map move.
3. No package script wiring or dependency. Adopting it means adding `@gaialabs/analysis` as a devDependency and `gaia:audit`, `gaia:names`, `gaia:merge`, `gaia:blocks` scripts (names not final), leaving `npm run gaia` and the native scripts untouched.
4. Verification differs from the game-folder workflow. Analysis expects `blocks` to run the core byte-exact test via `project.byteExact` / `testByteExact`; our verification is currently wrapped in `src/tests/gaia.test.mjs` (`npm test`) and `npm run gaia`. Before trusting `blocks` with RS1, either expose a reusable `byteExact` entry point or run an audit/check-only pilot and defer `blocks`.
5. Layout drift risk. Our `data/gaia/` is a flattened import with empty upstream files omitted; upstream `games/rs1` uses `regions/jp/` plus `notes/jp/`. `@gaialabs/analysis` can read the current layout through config, but future upstream syncs or game-folder features will still require an adapter or an eventual layout move.

**Recommended staged path (no layout move in this phase).**

1. Spike only: add the dependency and `gaia.config.mjs` in a scratch worktree/branch, point `db` at `data/gaia/jp`, `notes` at `data/gaia/notes`, `extracted` at `work/extracted/gaia/jp`, and `load` at `loadGaiaDb(core)`; run `audit` and `names --check` read-only against the existing extraction and record the output.
2. Add the names index bridge only if `names --check` and `names` are in scope; keep `data/gaia/` untouched and prove repeated `--dry-run` plus check output matches the current files.
3. Add `merge --check` using the tagged extraction. Expect existing notes/orphan findings; fix only what the check proves without changing map content. Add write scripts only after dry runs are clean.
4. Use `blocks` last, with `tolerantReferences: true` and a verified byte-exact path. Until then, keep block changes as manual, reviewed map edits with the existing Gaia test. Do not use `blocks` to re-cut RS1 blocks before a baseline `audit`, `names --check` and `merge --check` are recorded.
5. If the spike proves worthwhile, wire the four scripts and document the invocations in section 5.8 and Appendix A; otherwise leave only this assessment and remove the scratch config/dependency.

**Decision triggers.**

- Adopt the read-only commands now if coverage/fan-in audits and note checks are wanted without changing the data layout.
- Adopt `names`/`merge` writing commands once a dry run on a branch shows no unintended rewrites of `data/gaia/notes` or `docs/`; keep `--local-only` until `relatedDirs` is reviewed.
- Defer `blocks` until the byte-exact wrapper is explicit and the baseline checks pass.
- Defer a `games/rs1` game-folder layout, `aliases.json` rename tracking and upstream sync changes to a separate migration; this project keeps its native map and code indexes as the source of truth for EN work.

**Sources.** [gaia-kit analysis README](https://github.com/GaiaLabsDev/gaia-kit/blob/main/packages/analysis/README.md), [analysis AGENTS.md](https://github.com/GaiaLabsDev/gaia-kit/blob/main/packages/analysis/AGENTS.md), [migration guide](https://gaialabsdev.github.io/docs/mapping/migration/), [gaia-games RS1](https://github.com/GaiaLabsDev/gaia-games/tree/dd3a93b96fd36d5396f8a3250094fd95b816b2b6/games/rs1), [RS1 site](https://gaialabsdev.github.io/games/rs1/). Local reference: `data/references/local/gaia-rs1-baserom/gaia.config.ts` (legacy clone `0dc75f8`).

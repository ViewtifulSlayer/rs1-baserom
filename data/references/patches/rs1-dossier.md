# RS1 Dossier - 新バイナリ神ロダ補完

Detailed English notes on the RS1 items extracted from `新バイナリ神ロダ補完.zip`, prepared 2026-12-31; Copper Pass attribution updated 2027-01-01. This dossier is tracked research; the third-party archives and files it describes remain local reference material and are not tracked. Archive paths are shown as code text relative to the local `新バイナリ神ロダ補完/RS1/` folder.

## Scope and counts

The archive contains 129 files: the uploader manifest `一覧.txt` and 128 content files. Nine files target Romancing SaGa 1 (RS1): **eight unique items plus one exact duplicate**. The duplicate is `RS主人公グラ (1).zip`, byte-identical to `RS主人公グラ.zip`; it is kept and flagged rather than deleted.

These are third-party fan patches, documents and art. Nothing in this dossier was applied to a ROM or tested in an emulator while indexing. Findings come from the bundled readmes (Shift-JIS/UTF-8 text), the uploader manifest, direct IPS record parsing and byte comparisons against the local JP v1.0/v1.1 RS1 ROMs. The earlier session `20261231-01` had already applied and diffed the 6.5 patch in a scratch harness; those verified facts are summarized below and marked as coming from that session.

Policy reminder for rs1-baserom: this dossier is tracked research, but third-party patches, tools and art live under local references and are never committed or published (RUNBOOK 5.8). Patches are decomposed, not stacked onto the build (RUNBOOK 8.5). The archive, its `.zip`, and the standalone 6.5 folder/zip are listed in the nested repo's `.git/info/exclude`.

## Quick reference

| # | File | Target / format | What it is | rs1-baserom relationship |
|---|---|---|---|---|
| 1 | `いとしのシェリルパッチセット.zip` | RS1 v1.1, headered 1,049,088-byte ROM | Bundle: Galahad & Schirach 6.5 + Clean Death 2.1 + Beloved Sheryl patch + `rs1_death` docs + dot art | Highest-value item. Contains the same 6.5 IPS as the standalone patch and material for Copper Pass/6.5 attribution |
| 2 | `RS1用Bダッシュパッチ.zip` | RS1 v1.0 and v1.1; headered/headerless IPS | B-button dash for moving + v1.1 L+R+Select+Start pad reset | Reference for a fan dash implementation; relates to the WSC dash restoration (tier 3, decompose) |
| 3 | `RS1用術法変更・アイテム追加パッチ.zip` | RS1 v1.1; headered/headerless IPS sets | Spell replacements, unused item IDs, shop/starting-gear edits, optional FF5 Lenna sprite | Reference map of unused item IDs and BNE2-backed tables; content mod, not restoration |
| 4 | `SFC ロマサガ1 戦闘、宝箱でも9999を超えた際に1ジュエル加算(v1.0ヘッダ有用).ips` | RS1 v1.0-targeted; 2 MiB expansion | +1 jewel when a battle/chest value exceeds 9,999 | Small hook example and unverified gameplay mod; not a restoration target |
| 5 | `RS1_Ver1。0→←1。1.zip` | Clean RS1 v1.0 or v1.1 ROM | IPS converters v1.0 -> v1.1 and v1.1 -> v1.0 | Baseline/version handling; copy inside the Sheryl bundle is identical |
| 6 | `RS1 BNE2設定ファイル その他.zip` | Headerless 1,024 KB RS1 ROM; BNE2 | BNE2 .idn/.ini table definitions plus a `試作品パッチ集` of experimental IPS | Structural reference for RS1 data tables and offsets; supports rs1-baserom extraction checks |
| 7 | `ジャンとモニカ戦闘グラ変更.zip` | RS1 headerless addresses (+0x200 if headered) | PNG assets + readme for Jean/Monica battle graphics and palettes; no IPS | Art/palette offset reference only; manual insertion required |
| 8 | `RS主人公グラ.zip` (and `duplicate`) | RS1 reference art | Twelve GIFs of RS1 protagonists and supporting characters | Art reference only; duplicate flagged and retained |

## 1. `いとしのシェリルパッチセット.zip` - Beloved Sheryl Patch Set

Path after sorting: `Patches/いとしのシェリルパッチセット.zip` (347.6 KB in the manifest; SHA-256 `a90b298e183d9573...`).

This is the most important item in the RS1 group. It is not one patch but a small ecosystem assembled around the Galahad & Schirach detail patch 6.5.

### Bundle layout

Inside `いとしのシェリルパッチ/`:

- `rs1_garahado&sheraha_ver6.5/`
  - `ROMANCING_SAGA.ips` (3,149,974 bytes; SHA-256 `44115455dcf6ede3...`)
  - `readme.txt` (ver 6.5, for RS1 v1.1)
  - `OFFSET.txt` and `ROMアドレスと内容.txt` (3109 bytes each; address/content map)
  - `RS1文字コード.txt`
- `rs1_death/`
  - `rs1_death.ips` (20,479 bytes; SHA-256 `90ab3714b98ea723...`)
  - `readme.txt` (8,199 bytes; `きれいなデスパッチver2.1`, dated 2010-02-21)
  - `資料/` (reference materials): `イベントフラグ.txt` (26,134 bytes), `EFCC0-DBF 宝箱の中身.txt`, `マップシンボル番号.txt`, `術技研究.txt`, `CFA00シンボル画像パターン2.txt`, `わかりにくい分岐達.txt`, plus `拡張用rsdata.c` (37,551 bytes) and `拡張用rsdata.exe` (80,896 bytes)
- `nana/`
  - `いとしのシェリルパッチ.ips` (15,674 bytes; SHA-256 `1cbf9126af959fdb...`)
  - `れあどめ.txt`, `使用領域.txt`
  - `RS１どっと/` (GIF/BMP dot art and a dot readme)
- `RS1_Ver1。0→←1。1.zip` (108,701 bytes; SHA-256 `ff8ad3817bd94e40...`; byte-identical to the standalone converter item)

The inner 6.5 IPS is byte-identical to the standalone `data/references/patches/rs1_garahado&sheraha_ver6.5/ROMANCING_SAGA.ips` acquired in the previous session.

### Galahad & Schirach battle + detail patch 6.5

The readme targets **RS1 v1.1 only** and warns that applying it to v1.0 will not work properly. It was built for WinIPS and assumes a 512-byte copier header; headerless file offsets are IPS offsets minus `0x200`. The previous session verified this by applying it to the local headerless JP v1.1 ROM with a `0x200` shift: the patched harness was 4,194,304 bytes and matched all 1,428 changed bytes across 513 runs (in banks `$00`, `$01`, `$02`, `$09`, `$15`, `$18`, `$19`, `$1A`, `$1B`, `$1C`, `$1D`, `$1E`). A naive application without the shift produced the wrong output and length.

Main changes stated by the readme:

- Trying to take the Ice Sword from Galahad by force now starts a battle with him. He uses the Ice Sword (including Winter Storm etc.).
- Adds the **Light Diamond** event: meeting conditions lets the player fight Schirach.
- Adds/restores Copper Pass: it becomes reachable on the condition that Death has been defeated at least once in the underworld (`冥府で一度でもデスを倒す`). Dark and Evil spells (`闇と邪気の術法`) are sold at Copper Pass.
- A companion removed after 1,040+ battles reappears in Crystal City every 256 battles (after 55,000 battles, every 512 battles).
- Dialogue event area changed and expanded.
- Rare monsters (giant octopus, manticore, griffin, merman, Flockhen) and some unused monsters (Barbatos, Schwarzkatz) can be fought.
- Destiny Stones other than Aquamarine and Amethyst receive elemental/status resistances (same as the WSC version).
- Many smaller changes are documented in the long update history: enemy data format changed from variable-length to fixed 32-byte records starting at `0x138000`; enemy max HP cap 32,767 -> 65,535; spell damage cap fixes (e.g. Injury 511 -> 32,767); enemy table composition changes for top-tier groups; four-heaven-generals fights made non-escapable; Diana event added; fixes for Ishna's Storm bugs, water dragon dialogue, Aisha's opening, Coppers/Kjarat exit hang, etc. The 2004-12-27 entry specifically fixes a hang when exiting Copper Pass toward the Kjarat side (`コパー峠からクジャラート側に出ようとするとハングする問題`). The last listed update is 2005-06-02.

Copper Pass specifics mapped in sessions `20261231-01` and `20261231-03` (patched-vs-vanilla diff, command-pool decode, and event-script trace). The shop, Kjarat-side exit fix, and Death-in-Underworld entry gate are attributed; the area-bit write and read sides are confirmed.

- **Map record:** `$18:C570` (file `0xC4570`, index `$91`) header, streams and object positions/graphics are unchanged. The patch changes:
  - object-set byte at `+0x0B`: `00` -> `0F`;
  - object 0 event word: `$00FF` -> `$0C56`;
  - object 1 event word: `$00FF` -> `$0C55`;
  - `_args`: `73 01 D2 03` (`$0173`, `$03D2`) -> `19 04 73 01` (`$0419`, `$0173`).
- **Dark/Evil spell shop (attributed):** with object-set `0F` active, objects 0 and 1 at `(1C,21)` and `(13,21)` enter the class-C event-script path (`$1D:BA05`, script 12). Low values below `$60` use the existing magic-shop overlay at `$1D:C1C3` (`low & $0F` selects the school): `$0C56` -> school 6 (Evil), `$0C55` -> school 5 (Dark). The patch adds the two shop objects and reuses the existing overlay; no new stock, spell, or shop table bytes were added for this claim.
- **Kjarat-side exit fix (attributed):** `_args` changes from `73 01 D2 03` to `19 04 73 01` (word `$0419` at +`$0000`, word `$0173` at +`$0002`). The `$0419` argument is stream `$0419` (`$22:AE00-$22:AE0C`: `47 10 09 54`, `47 10 0A 08`, switch `$0173`): it writes field-map word `$0854` into `$7E:1009/$100A` (`54`/`08`) and switches to unchanged stream `$0173` (`$1A:FA47`, which runs event scripts `$14` and `$11`). Script `$14` (`$1D:BE55`) addresses `$19:F550` (word `$0114` from the otherwise stale field record `$114`), masks to `$114`, indexes the bank-`$09` table base `$BCE0` -> `$09:BDF4`, reads byte `$39`, sets `$15F0 = $0D39`; script `$11` (`$1D:BE42`) calls `$01:8005`. The `$0173` argument keeps the normal record `$91` -> `$0D0B` (Knights Dominion world-map page); `$0D39` is the Kjaraht page with Copper Pass available. No patch bytes were needed in the `$0854` field-map record or at `$09:BDF4`. This is the 2004-12-27 Copper Pass -> Kjarat exit hang fix.
- **Entry condition for defeating Death in the Underworld (confirmed):** Underworld map 6 record `$18:EE1C` (map `$0E6`) object 0 has event word `$0CFB`; script 12's class-C low `$FB >= $80` resolves event-battle record `$7B` at `$09:AC00 + ($FB-$80)*6 = $09:AEE2`. Vanilla record bytes are `CB 01 2F 01 FF 00`; patched bytes are `CB 01 2F 01 10 04`, adding word `$0410` alongside the `$01CB` chain. Stream `$01CB` (`$21:8626-$21:8677`, unchanged copy) ends `01 CD` -> stream `$01CD` (`$21:867B-$21:875C`, unchanged copy) -> `02 0B` at `$21:8683` -> stream `$020B` (`$21:8DB1-$21:8E09`). The only changed bytes in `$020B` are `$21:8E06-$21:8E07`: `49 6B` -> `03 FF`, switching to the newly repurposed stream `$03FF` at `$22:A614-$22:A620`. `$03FF` runs `3B 06 88` (sets bit `$80` in area-condition byte `$10A0`, the Kjaraht-side Copper Pass entry), `3B 08 81` (sets bit `$10` in `$10A1`, the Knights Dominion Copper Pass entry), `04 1A` (emits class-4 field word `$041A`), then `00 FF`; class-4 handling is redirected by the patch at `$01:BEF7` (`JML $01:C0C4`). Stream `$041A` (`$22:AE0C-$22:AE20`) runs `29 3F 00 1F F6 15 00 FF` (clears the low nibble of `$10BC`, stores `$13:F6 = $15`, then ends). The same event-battle record's added word `$0410` (`$22:AB50`: `3A 31 01 1E 0D 01 2F 00 FF`) is the Death-battle wipeout/story-progression guard from the 2005-02-23 changelog, not part of the Copper Pass unlock. `$0410` tests country `$31` mask `$01` (the low nibble of `$10B5`, set by the victory path); when bit 0 is clear it invokes new bank-`$1D` script entry 13 (`$1D:8C7C`), which runs the boot/soft-reset entry (`$1701=#$12`, jsr `$D390`, `$1990=#$0102`, jsr `$D720`, `$1700=#$F0`, `call 00:8100`). The victory path sets `$10B5=1`, so `$0410` skips entry 13 and runs `$012F` (`$10BC` low nibble = 2) before switching to `$00FF`. Entry 13 is created by `$1D:801A` (`$0000 -> $8C7C`), matching the readme fix for story progress advancing after a wipeout against Death. Vanilla's `$03FF` entry was empty; the relocated pool table is at `$40:8000` (file `0x200000`), with entries `$000-$3FE` copied into banks `$20-$22` (file `0x100000+`).
  - **Read side confirmed (2027-01-01):** `$00:ECC5` (`ProcessMapText`) builds the selectable town-entry list for the current map. At `$00:ECE2-$00:ECE9` it calls `$00:C7A4` with each town record's country id (`+$00`) and ANDs the returned nibble with the record's condition mask (`+$01`); a zero result branches to `$ED04`, skipping both the label draw and the entry append to `$7F:2B50` (count at `$34`). Map 9 block 3 at `$19:81AA` (country 6, mask `$08`, parameter `$9A`, kind `$06`) requires the high nibble of `$10A0` (bit `$80`; `$00:C7A4(6)`, `X=3`) and queues field word `$069A`. Map 11 block 0 at `$19:8207` (country 8, mask `$01`, parameter `$9B`, kind `$06`) requires the high nibble of `$10A1` (bit `$10`; `$00:C7A4(8)`, `X=4`) and queues `$069B`. Each bit unlocks only its own region's entry.
  - **Selection path and qualification:** selection adds no second area-bit check. `$E7F7` copies the entry parameter/kind into `$15F0/$15F1`, kind `$06` dispatches through `$01:BEAC`'s handler table to `$01:BAD6`, and `$BAD6` stores the full `$15F0` word in `$1009/$100A` and indexes the field-map table at `$19:E800 + (word-$0500)*4`. `$069A` at `$19:EE68` (`91 20 12 23`) and `$069B` at `$19:EE6C` (`91 30 1D 23`) both resolve to map record `$091` (`$18:C570`, `copper_pass_01`) with different starting coordinates. This is an entry-list/label gate, not a check inside the map loader: a debug-warp path that passes `$069A` or `$069B` directly to `$01:BAD6` bypasses it. Verified statically against the JP v1.1 ROM and the 6.5 patched harness; not separately emulator-tested in this pass.
- **Related hunks ruled unrelated to Copper Pass:** `$19:83C4-$83C5` is map 15 block 7 (Estamir) kind 6/param 44 -> kind 4/param 1B, the North Estamir BGM change; `$19:FB46/$FB54` are tileset 17 descriptor words (`$0B3C -> $0B0C`, `$0B41 -> $0680`).
- **Non-Copper-Pass 6.5 hunk classification (2027-01-01):** the diff against JP v1.1 in the original 1 MiB is 513 runs / 1,428 bytes across banks `$00,$01,$02,$09,$15,$18,$19,$1A,$1B,$1C,$1D,$1E`; the expanded image also carries the relocated command pool (banks `$20-$22`), new class-4 streams `$3FF-$41E` at `$22:A614-$22:AE57`, relocated time/battle-count tables at `$1F0000`/`$1F8000`, and fixed 32-byte enemy records at `$27:8000-$27:9FFF` (file `0x138000-0x139FFF`).
  - **`$00` (11 runs, 15 B):** battle RNG formula (`$00:8898`, `$00:88A2`); class-4 range checks and support (`$00:9F2C/9F31/9F39`, `$00:A173`); command-pool pointer table to `$40:8000` and base bank `$1A -> $20` (`$00:A031/A037/A03E`); name-table read moved to bank `$24` (`$00:ADBD`); 4 MiB header byte at `0x7FD7` `0A -> 0C` (`$00:FFD7`).
  - **`$01` (4 runs, 6 B):** class-4 range checks (`$01:81D2/822D/C1B3`) and `FieldCmd_Field4` redirect at `$01:BEF7` (`JML $01:C0C4`).
  - **`$02` (10 runs, 10 B):** ten long-address bank bytes `$1E -> $27` in the enemy-data accessors (`$02:D176/D17E/D2E6/D2F1/D2F7/DE91/DE99/DF78/DF83/DF89`), pointing at the fixed 32-byte enemy records.
  - **`$09` (22 runs, 60 B):** event-battle table records `$46,$50,$51,$77,$7B,$7D` at `$09:AC00` gain new class-4 field words (`$0414/$0415/$0400/$0407/$0410/$0403/$0405`; `$7B` is the Death record above); enemy-data bank bytes `$09:F0B2/F10A/F1A3/F1AE/F1BE` `$1E -> $27`; `$09:F237` NOPs an `SBC $01,S` in the object VRAM-address routine; lower-half data bytes `$09:BE40/BE56/BEFA/BF00/BF08/BF0A/BF13/BF18-BF29` (11 runs, 23 B) are shop-description lookup edits. `$09:BE00-$BEEF` is `item_record_numbers` (read by `event_shop_buy_confirm` at `$1D:BB6F` as `$13:73 + #$BE00`); `$09:BEF0-$BFFF` is `row_record_numbers` (34 x 8 bytes, read by `event_spell_shop_spell_info` at `$1D:C29F` as `$B6 * 8 + $73 + #$BEF0`). Both select a 32-byte record in the 64-entry `shop_descriptions` pool at `$1C:F700-$FEFF`, which the scripts copy to `$1300` for the shop text. The edits are item IDs `$40-$42` (the three Balms) `3F -> 08` and `$56` (Panacea) `2E -> 0B`; spell rows 1-7: Rain Call `0A -> 03`; Diamond Spear/Ice Javelin `0D -> 00`; Wind Barrier/Invisibility/Way of Vision `14`/`1A`/`1D -> 0E`; Dark row 5 `00 00 00 00 00 00 00 00 -> 0D 0A 14 00 05 1A 06 1D`; Evil row 6 `00 00 00 00 00 00 00 00 -> 2B 00 2C 2D 3F 2E 2D 00`. In vanilla rows 5 and 6 are all zero, so every Dark/Evil spell would show description 0; the patch fills them for the new Copper Pass Dark/Evil shop (`$0C55`/`$0C56` -> magic-shop overlay `$1D:C1C3` -> groups 5/6). Other pointer changes redirect spells and items displaced when description slots `#0A/#0D/#14/#1A/#1D/#2E/#3F` were repurposed for Dark/Evil text. These bytes only select shop text; they are not spell stats or combat logic.
  - **`$15` (7 runs, 87 B):** enemy/character palette data edits in `$15:9A42` and `$15:9C20-$9EBF` (file `0xA9A42-$A9EBF`), matching palette work for revised monsters/characters.
  - **`$18` (24 runs, 56 B):** map-record edits in 11 records. Copper Pass `$91` accounts for 4 runs (above); the other 20 runs are object/event-word/arg edits in ten records pointing at new class-C/class-4 event scripts: `$00` crystal_city_01, `$02` crystal_city_03, `$13` altours_01, `$16` yeoville_02, `$26` loban_01, `$2D` bruelle_01, `$2E` bruelle_02, `$75` jewel_beast_05, `$AA` northpoint_02, `$C0` oapu_02.
  - **`$19` (3 runs, 5 B):** North Estamir town block (`$19:83C4-$83C5`) and tileset 17 descriptors (`$19:FB46/$FB54`); both unrelated to Copper Pass.
  - **`$1A` + `$1B` (9 runs, 21 B):** edits in the original-bank command-pool/text copy. The live pool is the relocated copy in banks `$20-$22`; the original copy has the same `$0854` write at `$1A:A0C4` that survives as new stream `$0419` at `$22:AE00`, parallel edits at `$1A:D2EC/$EB63/$EB66`, and one glyph byte `$1B:E596` `8E -> 8C`. These original-bank hunks are not live unless the relocated copy carries them too.
  - **`$1C` (26 runs, 268 B):** text/name edits: monster-name slots 210 and 225 filled with Diana and slot 245 with Schirach (`$1C:EB74/$EC0A/$ECD2`); two time-progress flag bytes (`$1C:F314/$F6A4`, `FF -> 3F`); 16 of the 64 `shop_descriptions` entries at `$1C:F700-$FEFF` changed (`#0A/#0D/#0E/#14/#16/#18/#1A/#1D/#2B-#2E/#38/#39/#3B/#3F`). `#2B-#2D` were empty and are filled; `#0A/#0D/#14/#1A/#1D/#2E/#3F` are repurposed for Dark/Evil spell text (Darkness, Shadow Tether, Horror, Black Sphere, Dark Sword, Weakness, Life Drain); `#0E` carries generic evasion wording; `#16/#18/#38/#39/#3B` are orthographic fixes. These work with the `$09` pointer edits above.
  - **`$1D` (57 runs, 131 B):** 14 runs / 28 B script-table and script-logic edits (`$1D:801A`, `$1D:804C`, `$1D:852B`, `$1D:9A80/9A89/9A97/9A9E`, `$1D:9EC0`, `$1D:A2C9`, `$1D:AD3D`, `$1D:B307`, `$1D:BA1B`, `$1D:C097/C09B` repointing `$09:BC60` to `$3F:8000`); 9 runs / 63 B new script code and trampolines (`$1D:C509`, `$1D:F4C0-$F50C`; `$F4C0` computes with `#$32` = 50, matching the Galahad-revive max-HP <= 50 fix); 2 runs / 3 B pointer to the relocated time-progress table (`$1D:D464/D468` -> `$3E:8000`); 18 runs / 23 B item stats/aux data (`$1D:DAA4-$DDB1`, `$1D:DF37-$E108`, including Holy Grail attack 8 -> 18); 4 runs / 4 B spell stats (`$1D:E451/E455/E475/E529`: e.g. 破邪法 5 -> 24, 生気翔撃法 15 -> 42, 雷幻術 5 -> 9); 8 runs / 8 B skill stats (`$1D:EC61-$ECE5`, eight entries `09 -> 38`, e.g. 邪剣波 9 -> 56); 2 runs / 2 B monster spell-use chance bytes in `monster_spell_chances` at `$1D:F350-$F44F` (`$1D:F35B` monster `$0B` `80 -> 40`, `$1D:F445` monster `$F5` `00 -> D0`; this is the table the patch's `OFFSET.txt` calls monster spell-use rate). Named script owners mapped on 2027-01-01 (file offset = `0xE0000 + CPU address`): `$1D:852B` in `event_enemy_spell_take` (`$1D:850C`); `$1D:9A80/9A89/9A97/9A9E` in `event_effect_bow_attack` (`$1D:9A21`); `$1D:9EC0` is the tail goto of `event_unit_hp_restore` (`$1D:9E95`); `$1D:A2C9` in `event_effect_injury` (`$1D:A2B8`); `$1D:AD3D` is the tail goto of `event_effect_slayer` (`$1D:AD27`); `$1D:B307` in `event_magic_damage_apply` (`$1D:B2E6`); `$1D:BA1B` in `event_town_people` (script 12 `$1D:BA05`, changing the `$FD` branch from `$BF2C` to `$BD77`, the event-battle path that now includes record `$7D`); `$1D:C097/C09B` rewrite an address in `event_rank_stage_threshold_get` (`$1D:C08F`); `$1D:D464/D468` rewrite the table base in `event_rank_stage_nibble` (`$1D:D458`). Expression-level decode of each vanilla-vs-patched block (bow `+$20`, Injury, magic-damage trampoline, town `$FD`, rank-stage repoints, HP-restore/slayer trampolines) is still open.
  - **`$1E` (340 runs, 769 B):** enemy/display/character data: display-object lookup table edits (`$1E:8079-$8402`); enemy table edits (`$1E:843E-$8792`); the 256 x 16-byte enemy record table at `$1E:8A14-$9A04` whose first words are repointed to the fixed 32-byte records at bank `$27:$8000-$9FFF` and whose other bytes edit top-tier spawn groups/aux data; character-table records 0, 5, 8, 17 and 18 (`$1E:A23B-$A6B6`); and aux/display data at `$1E:A909`, `$1E:B3DD`, `$1E:B671` and `$1E:B8D8`. The remaining exact per-record semantics are not decoded here.

`OFFSET.txt` is also useful as a compact RS1 v1.1 table/address map. It lists, among others: music sequence tables around `0x24800`; shop stock at `0x4AF00`; enemy colour data `0xA8000-0xA9FFF`; map symbol tables `0xC0000-0xC7DFF`; dialogue data originally `0xD0000-0xE261F` and moved to `0x100000-0x117FFF` by the patch; dialogue offset table moved to `0x200000-0x2009FF`; item/spell/skill/character/monster names around `0xE4A20-0xE6D3F`; item/spell/skill stats `0xED900-0xEF13F`; chest contents `0xEFAC0-0xEFBBF`; and relocated time-progress regions `0x1F0000-0x1F30BF` and `0x1F8000-0x1F81FF`. The enemy equipment/spell data originally at `0xF1708-0xF1A07` becomes fixed 32-byte records at `0x138000-0x139FFF` and related tables move to `0x1F0000`/`0x1F8000`/`0x200000`. This explains why the patched ROM expands to 4 MiB and changes the header at `0x7FD7` from `0A` to `0C`.

### Clean Death patch v2.1 (`rs1_death`)

The readme is explicit that this is a patch for a ROM that already has 6.5 applied, and that the application order is:

1. RS1 v1.1 **with** 512-byte header (exactly 1,049,088 bytes)
2. Galahad & Schirach 6.5
3. Clean Death v2.1
4. (for the full set) Beloved Sheryl patch

What it adds, per the readme:

- Playable Death (きれいなデス) as a starting protagonist, with an ending; Salier (サルーイン) can join; Emerald can be obtained in a new way; new items and equipment changes (e.g. Sapphire, lake robe, power glove, rubber soul; modified Nightheart sword, Obsidian Sword, Death Sword, Salier Sword, amulet, Emerald); new/revised weapon skills; additional events and shops.
- Sub-character recruitment: characters such as Elman, Daud, Sheryl, Nightheart, Theodore, Raphael, Haolan, Monica, Jean, Sylvain, Blau, Death, soldiers 1/2, red mage and Salier appear at specific locations; some can be removed safely at the Blue-Ehre pub or the tavern, with flags and growth caveats documented.
- Vehicle acquisition, good-deed value reduction / bad-deed value increase events, tavern battle-count checks, a Rohne? (horse) acquisition at Uro, and Copper Pass hints at Milzabrul.
- Many bug fixes (Hawk join flag, northeast village dialogue, Jewel Beast sleep state, water dragon quest, water dragon temple event, harem events, Raphael dialogue, etc.).

Two reference points matter for rs1-baserom:

1. The bundled `rs1_death/資料/` folder is a genuinely useful RS1 reference set: a large event-flag list, chest contents table, map symbol IDs, spell/skill research notes and an extended `rsdata` source/executable (the readme for the Sheryl patch says you can strip the header from a patched ROM and run `拡張用rsdata.exe` to inspect regions/events). Those documents are independent evidence that can be cross-checked against rs1-baserom's extraction and claim inventory.
2. The patch is a content mod built on 6.5's new regions and flags; it is not self-contained restoration material. Its documented flags/regions are useful for understanding where fan authors found free space and how they encoded event data.

The readme also records known bugs: Death's scenario cannot see the Jeruton ship at first (fixed after boarding once), Gray's ending is odd, and riding a vehicle into certain dungeons/areas can trap the player. These are patch limitations, not vanilla RS1 claims.

### Beloved Sheryl patch (`nana`)

The `nana/れあどめ.txt` readme says:

- It requires **both** the Galahad patch and the Clean Death patch; it was built on those two patches and will break if either is missing. Apply in the order 6.5 -> Death -> Sheryl on a 1,049,088-byte headered v1.1 ROM.
- Adds Sheryl as a selectable protagonist with a dedicated opening and ending, Schirach temple events, Schirach's resurrection via the Light Diamond, a Sheryl cosplay, and Sheryl-specific dialogue.
- Adds events available to other protagonists too (harem "thumb" event, topaz/Nisa altar event, Frama dialogue, Jeff dialogue, Claudia the forest warden, killing all four generals, Moonstone event, Hallowed? battle, Tyrant event, Theodore event, Isle of Evil Emerald, etc.).
- Adds a new item, Sheryl's Ring: a Sheryl-only weapon that also teaches skills, and cannot be re-equipped once removed.
- Uses flag `C0` as a Sheryl-specific event flag and adds graphics for Schirach and Salier. Notes a workaround for a Jewel Beast (sleeping) bug in `使用領域.txt`.

The inner `いとしのシェリルパッチ.ips` is the Sheryl patch itself. It is not byte-identical to anything standalone in the archive; only the nested converter zip is duplicated.

### How this bundle relates to rs1-baserom

- It is the primary local reference for the **Copper Pass** and **6.5** claims already recorded in `data/references/patches/inventory.json` (`jp-galahad-schirach-65` and `jp-copper-pass`). The 6.5 readme confirms the Copper Pass entry condition (defeat Death once in the underworld), the Dark/Evil spell shop, and the Kjarat-side exit hang fix.
- Sessions `20261231-01` and `20261231-03` verified 6.5 against the local ROM. Copper Pass shop activation, the Kjarat-side exit fix, and the Death-in-Underworld entry gate are attributed. The Underworld Death event-battle record at `$09:AEE2` now carries `$03FF`, which sets the Kjaraht and Knights Copper Pass area-condition bits (`$10A0` `$80`, `$10A1` `$10`); `$00:ECC5` reads those bits through `$00:C7A4` and queues field words `$069A`/`$069B`, which `$01:BAD6` resolves to map record `$091` (`$18:C570`). The parallel `$0410` branch/new script 13 is attributed as the Death-battle wipeout guard (2005-02-23), and the remaining non-Copper-Pass hunks are classified by bank in the 6.5 section above (command-pool relocation/class-4 support in `$00/$01`, enemy-data bank redirects and fixed-record/table changes in `$02/$09/$1E`, palette edits in `$15`, map/event-object edits in `$18`, text/name edits in `$1C`, event-script/stat edits in `$1D`, and the two unrelated `$19` hunks). The `$09:BE40-$BF29` edits are resolved as shop-description lookup tables (`$09:BE00-$BEEF` `item_record_numbers`, `$09:BEF0-$BFFF` `row_record_numbers`) feeding `$1C:F700` `shop_descriptions`, with the Dark/Evil rows filled for the Copper Pass shop; some individual `$1D` script tweaks remain open. The bundle's readmes and docs can support that, but they do not replace live analysis.
- `OFFSET.txt` gives useful checks for rs1-baserom's extracted data tables and for the expanded-region layout introduced by 6.5 (notably dialogue relocation and fixed 32-byte enemy equipment/spell records at `0x138000`).
- Do not apply 6.5, Death, or Sheryl to project ROMs or copy patch bytes into the repo. They are local reference artifacts only, and the archive is now excluded from git. The standalone 6.5 folder from the previous session and this bundle duplicate the same 6.5 IPS; keep whichever one is convenient, but avoid treating them as two different versions.

## 2. `RS1用Bダッシュパッチ.zip` - B-dash and v1.1 pad reset

Path: `Patches/RS1用Bダッシュパッチ.zip` (SHA-256 `7afdd66013ff...`).

Contents (archive 1,591 bytes):

- `readme.txt`
- `RS1用Bダッシュ(ヘッダ有用).ips` (28 bytes) and `RS1用Bダッシュ(ヘッダ無し用).ips` (28 bytes)
- `RS1V1.1用パッドリセット(ヘッダ有用).ips` (15 bytes) and `RS1V1.1用パッドリセット(ヘッダ無し用).ips` (15 bytes)

Readme claims:

- Holding B while moving makes the character dash. Some events (for example Albert's escape) suppress automatic dashing.
- The B-dash patch works on both RS1 v1.1 and v1.0.
- The pad-reset patch enables L+R+Select+Start reset on a v1.1 ROM.
- Headered and headerless versions are provided for both.

Parsed IPS records:

- B-dash headerless: offset `0x876F`, size 2, data `01 12`; offset `0x8772`, size 8, data `80 F0 02 A9 01 1A EA EA`. Headered variants add `0x200` (`0x896F`, `0x8972`).
- Pad reset headerless: offset `0x02E8`, size 2, data `F0 01`. Headered variant offset `0x04E8`.

Relation to rs1-baserom: this is a small fan implementation of a dash feature that the WSC version has (see `wsc-dash` in `inventory.json`, tier 3, decision `decompose`). It is not evidence of vanilla behavior and must not be copied; it is only a possible pointer to the movement-speed write sites if the team decides to implement dash in the restoration. It was not emulator-tested here.

## 3. `RS1用術法変更・アイテム追加パッチ.zip` - spell changes and item additions

Path: `Patches/RS1用術法変更・アイテム追加パッチ.zip` (SHA-256 `d99887140e0e...`). Readme dated 2019-10-20, last updated 2019-10-27.

Contents:

- `readme.txt`
- `RS1アイテム追加.txt` (item IDs/changes and shop lists)
- `RS1術変更.txt` (spell changes)
- `ヘッダ有り用/` and `ヘッダ無し用/`, each with:
  - `RS1アイテム追加(...).ips` (1,125 bytes)
  - `RS1女戦士→FF5レナ(...).ips` (2,777 bytes)
  - `RS1術変更(...).ips` (1,090 bytes)
- `レナ.PNG`

Important readme statements:

- It is for RS1 v1.1 and is also usable on a ROM with Clean Death 2.1 and Galahad & Schirach 6.5 already applied (choose the matching header/headerless set and back up the ROM).
- It aims to add variety to normal play; it is not a story overhaul and adds no new characters or monsters beyond the listed graphic swap.
- It was created using the RS1 BNE2 settings from the 新バイナリ神 uploader (the same BNE2 settings bundle in this dossier), and its creator says they are a different person from the Death patch/6.5/BNE2 authors.
- Redistribution and partial reuse are permitted.

What the spell patch changes (examples from `RS1術変更.txt`):

- Fire: Self-Burning -> Soul Song (party strength up, MP 5, non-elemental, 900 gold).
- Water: Oil Hell -> Tar Wave (paralysis effect like Mind Wave, MP 5, water, 900 gold).
- Earth: Camouflage -> Earth Blaze (ranged single attack, MP 2, power 4, fire+earth, 400 gold); Earth Hand -> Earth Heal (ally heal, MP 4, power 5, earth, 600 gold); Earth Heal -> Earth Hand (all-target attack, MP 7, power 5, earth, 2300 gold).
- Wind: Wind Barrier -> Suction (ranged single attack, MP 4, power 6, cold, 600 gold, HP drain); Lightning -> Summon Lightning (ranged single-column attack, MP 7, power 6, thunder, 3700 gold).
- Light: Invisi -> Dispel (ranged single attack, MP 4, power 0, light, 1500 gold; critical against light-weak, instant-death-vulnerable enemies).
- Dark: Darkness -> Black Cloud (ranged front-column blind, MP 2, power 0, dark, 270 gold, blocked by illusion resistance); Horror -> Dark Heal (ally heal, MP 3, power 5, dark, 600 gold).
- The readme's update list also mentions Earth Hand power 4 -> 5, a water/illusion targeting fix, adding descriptions for dark/evil spells in shops, and replacing several later slots: Darkness -> Black Cloud, Weakness -> Devil Aura (single-target instant death), Death Hand -> Psycho Burn (all-target blind + paralysis), Slow -> Weakness (including spell order), etc.

What the item patch changes (examples from `RS1アイテム追加.txt`):

- Lists item IDs considered unused and not equipped by monsters: `2B`, `3D`, `3E`, `3F`, `57`, `5A`, `8C`, `97`, `99`, `A3`, `A4`, `A6`, `E7`, `FD`, `FE` (with notes that FD/FE cannot have prices set, and 3C is unused but perhaps held by summoned dragons). The Death patch's added IDs (`2A`, `95`, `A1`, `A2`) are listed separately.
- Changes sub-character initial equipment; renames Long Boots to Leather Boots; fixes Hand Bazooka leveling; makes Hand Bazooka an all-target attack instead of bow-type; item 60 -> Antique Dagger (short-range weapon with agility growth); Panacea -> Agni P1 (ranged magic attack); Vampire Killer -> Black Eagle (ranged magic attack); item 90 -> Lethal Dragoon (ranged magic attack); shop stock swaps at North Estamir, South Estamir, Tarmitta and Crystal City.
- The readme's optional hex tweaks: Albert skin colour fix at `$AAC46`; Jean battle graphic changed to unused male warrior via `$F321C:16` and `$F468C:16`; soldier 1 battle palette changed to Raphael colours at `$F4695:0D` (headerless; add `0x200` for headered ROMs). These are separate from the IPS files and conflict with the Jean/Monica art pack where they overlap on Jean.

Relation to rs1-baserom: it is a content mod, not a restoration reference. Its main value is the explicit mapping of unused item IDs and the working assumptions around spell slots/shops, which can be checked against the extracted item/spell tables and the BNE2 settings. It is also evidence that fan authors treated IDs like `2B`, `3D-3F`, `57`, `5A`, `8C`, `97`, `99`, `A3`, `A4`, `A6`, `E7`, `FD`, `FE` as unused; any rs1-baserom implementation should treat that as a claim to verify, not as authority. Do not stack; not tested in an emulator here.

## 4. `SFC ロマサガ1 戦闘、宝箱でも9999を超えた際に1ジュエル加算(v1.0ヘッダ有用).ips` - +1 jewel on values above 9,999

Path: `Patches/SFC ロマサガ1 戦闘、宝箱でも9999を超えた際に1ジュエル加算(v1.0ヘッダ有用).ips` (246 bytes; manifest 246 B). There is no bundled readme; the manifest blurb says only minimal testing was done and gameplay progression may be affected.

Parsed IPS records (headerless offsets):

1. `0x628E`, size 4, data `5C 00 80 20` - replaces the original `4C C1 DD 20` (`JMP $DDC1` + pad) with `JML $20:8000`.
2. `0x7FD7`, size 1, data `0E` - original is `0A` (ROM-size byte) in both local v1.0 and v1.1.
3. `0x7FDC`, size 4, data `56 53 A9 AC` - replaces checksum/complement bytes (`EB A7 14 58` in local v1.0, `6C 17 93 E8` in local v1.1).
4. `0x100000`, size 203 - new routine beginning `08 48 DA AD 4D 16 ...` and ending `... FA 68 28 5C C1 DD` (returns with `JML $00:DDC1`).
5. `0x1FFFFF`, size 1, data `00` - forces/extends the ROM to 2 MiB.

What it does by name and structure: the routine adds 1 jewel when a battle or treasure-chest amount exceeds 9,999. It installs a bank-`$20` routine in the extended 2 MiB ROM and hooks the bank-`$00` code at `0x628E`. Note two oddities: the header ROM-size byte is changed to `0x0E`, which conventionally advertises a much larger ROM than the 2 MiB produced, and the filename mentions v1.0/header usefulness even though the two relevant original bytes are identical in local v1.0 and v1.1. Those differences matter if a tool validates the header or checksum.

Relation to rs1-baserom: this is a minor gameplay/QoL fan patch, not a restoration source. It is a small reference example of a 2 MiB expansion and a long-call hook in bank `$00`, but it is unverified and should not be applied to the project ROM. If anyone wants the behavior, reimplement and test it cleanly rather than adopting this IPS.

## 5. `RS1_Ver1。0→←1。1.zip` - v1.0 <-> v1.1 converter

Path: `Tools/RS1_Ver1。0→←1。1.zip` (108,701 bytes; SHA-256 `ff8ad3817bd94e40...`).

Contents:

- `readme.txt` (dated 2023-05-11)
- `RS1_Ver1。0→1。1.ips` (78,580 bytes)
- `RS1_Ver1。1→1。0.ips` (73,046 bytes)

Readme summary: apply to a clean ROM; some dumping environments may already give a clean ROM, so verify with a tool; redistribution/modification is free with care to avoid trouble. There are no separate headered/headerless variants listed; the readme says to apply to a clean ROM. This zip is byte-identical to the copy inside the Sheryl bundle.

Relation to rs1-baserom: a small baseline tool for checking the differences between RS1 v1.0 and v1.1 and for producing a clean v1.1 baseline when only a v1.0 ROM is available. The local project already has JP v1.1 and EN DDSTranslation Rev 1 expanded files, so this is reference-only; do not run converters against project ROMs without approval and backups. Not emulator-tested in this pass.

## 6. `RS1 BNE2設定ファイル その他.zip` - BNE2 settings plus experimental patches

Path: `Settings/RS1 BNE2設定ファイル その他.zip` (136 entries; SHA-256 `5e1c1dab76fc...`).

Top-level layout:

- `readme.txt`
- `RS1（ヘッダなし用）/` - BNE2 `.idn` + `.ini` definitions for the headerless 1,024 KB RS1 ROM
- `RS1敵武器（ヘッダなし用）/` - enemy weapon definitions split into a separate folder because there are many files
- `試作品パッチ集/` - experimental IPS patches

The readme calls these settings "version-common, headerless ROM (1,024 KB)" and says they were written from structural definitions. Observed table definitions include (examples from the file names): shop stock (`04B100_店売りアイテム`), save place names (`0E6F40_セーブ地名`), jobs (`0E71C0_職業他`), description text 1/2 (`0E7900_説明文1`, `0E8100_説明文2`), items (`アイテム`, `アイテム1`, `アイテム2`), character stats (`RS1_キャラ`), time progression (`RS1時間経過`), enemy data (`RS1敵データ`), enemy formations/table (`RS1敵編成`, `RS1敵編成テーブル`), event battles (`イベント戦闘`), effects (`エフェクト`), starting equipment (`キャラ初期所持`), dialogue (`会話1`, `会話2`), skills (`技`), one-byte and two-byte character tables (`1byte文字`, `2byte文字`), etc.

`試作品パッチ集` experiments listed in the readme (not applied here):

- `XXX_時間短縮パッチ`: faster story progression via the poetic/bard's three-base talk (default 880 battles; smaller number = faster); not stackable with alternate values.
- `XXXX_敵成長速度変更パッチ`: changes battle count before top-rank enemies appear (default 1,020; smaller = harder); not stackable with alternate values.
- Item weight change; 'Wall' typo fix (`ウオール` -> `ウォール`); Mage Staff attack enabled; all Destiny Stone resistances enabled; 1/10 gold variants (shop/monster/chest prices; stackable); shield effective during one-handed specials; free ferry beta (known bugs: auto-board when talking, dialogue persists while sailing until arrival, screen glitches in Ishna's Storm); four Adventurer Support campaigns (starting items, improved sub-character initial state, easier Obsidian/Death swords, reduced costs for specials/spells).

Relation to rs1-baserom: this is the most directly useful structural reference in the RS1 group after the Sheryl bundle. The file offsets/table names can be compared with rs1-baserom's extracted data headers and used to verify table boundaries and record sizes. The experimental patch collection is a list of fan balance ideas; it is not tested restoration content and should not be stacked. The settings package has no dependencies beyond BNE2 and the headerless 1 MiB ROM layout.

## 7. `ジャンとモニカ戦闘グラ変更.zip` - Jean and Monica battle graphics

Path: `Art/ジャンとモニカ戦闘グラ変更.zip` (SHA-256 `d09f4a69b015...`).

Contents:

- `ジャンとモニカ戦闘グラ変更/ジャンとモニカのキャラグラ変更readme.txt` (531 bytes)
- `ジャン$A3000～.png` (Jean graphics)
- `モニカ$A1000～.png` (Monica graphics)
- `ジャンとモニカ変更.PNG` (reference preview)

There is no IPS. The readme provides manual hex/patch instructions and credits the author of the spell/item patch (from the binary thread) as inspiration:

- Jean: graphic at `$A3000`; palette/graphic selector `$F321C:16` and `$F468C:15` (Dowd colours).
- Monica: palette at `$AAE80`, with a 32-byte palette sequence listed; graphic at `$A1000`.
- Addresses are headerless; add `0x200` for headered ROMs.

Relation to rs1-baserom: art/palette offset reference only; there is no executable IPS, so it requires manual asset insertion and was not tested. It documents battle-graphic and palette locations that could help if the project examines original battle graphics, but it is not a restoration patch. Note the spell/item patch also proposes changing Jean's battle graphic to unused male warrior, so these two fan edits conflict on Jean's graphic/pointer values.

## 8. `RS主人公グラ.zip` and `RS主人公グラ (1).zip` - RS1 character graphics

Paths: `Art/RS主人公グラ.zip` and `Art/RS主人公グラ (1).zip`. Both are 119,268 bytes with SHA-256 `3e6d83a69aeb...`; `(1)` is an exact duplicate, flagged in `archive-index.json` and kept rather than deleted.

Contents of each archive (12 GIFs plus `Thumbs.db`):

- `RS主人公グラ/【B5】アルベルト.gif` (Albert)
- `【B6】ジャミル.gif` (Jamil)
- `【B7】グレイ.gif` (Gray)
- `【B8】ホ一ク.gif` (Hawke)
- `【B9】アイシャ.gif` (Aisha)
- `【BA】クロ一ディア.gif` (Claudia)
- `【BB】バ一バラ.gif` (Barbara)
- `【BC】シフ.gif` (Sif)
- `【BD】ガラハド.gif` (Galahad)
- `gif/【BD】ガラハド.gif` (Galahad, second copy with a slightly different sprite)
- `gif/A8_ディアナ.gif` (Diana)
- `gif/ゲラハ.gif` (Geraha)

There is no readme and no IPS; it is an art reference collection whose names include RS1 character-slot IDs (B5-BD) and an A8-like prefix for Diana. The manifest description calls it "RS1 protagonists (original version) character graphics".

Relation to rs1-baserom: reference art of original-character graphics (and a possible cross-check for extracted character/graphic slots), not a patch and not restoration content. Nothing to apply; the duplicate is historical only.

## Cross-cutting notes for rs1-baserom

- **No third-party patch, tool or art archive in the RS1 set should be stacked into the project or committed.** This dossier is the tracked research summary; the patches/tools/art themselves stay local third-party references. The project's policy is decompose, do not stack, keep patches out of the repo, and never publish third-party patches/tools. The patch archive and the standalone 6.5 archive are ignored via the nested repo's `.git/info/exclude`.
- **Highest-value research path:** `いとしのシェリルパッチセット.zip` -> 6.5 + Death + Sheryl readmes, `OFFSET.txt`, and `rs1_death/資料/`. That bundle already duplicates the standalone 6.5 IPS byte-for-byte and adds the Death/Sheryl ecosystem and reference docs. Use it for Copper Pass attribution and for checking table/region claims, but do not copy bytes.
- **Structural evidence:** the RS1 BNE2 settings and the item/spell patch documents give table names, offsets and lists of IDs that fan authors treated as unused; these should be cross-checked against rs1-baserom's own extraction before being used as evidence.
- **Gameplay patches:** the B-dash, jewel-overflow, Jean/Monica art, and spell/item mods are content/QoL fan works. They are not restoration sources; at most they show hook sites or implementations to study. None was applied or emulator-tested during this indexing pass.
- **Follow-up completed (2027-01-01):** `$0410`/new script 13 is the Death-battle wipeout guard; the remaining non-Copper-Pass 6.5 hunks are classified by bank in the 6.5 section above; and `$09:BE40-$BF29` is resolved as the `item_record_numbers`/`row_record_numbers` shop-description lookups, with its changed bytes tied to the Copper Pass Dark/Evil shop text. Bank-`$1D` script hunks have named script owners (2027-01-01), but their expression-level behavior still remains to be decoded against the 6.5 changelog.

# 新バイナリ神ロダ補完 - English Index

Source: `新バイナリ神ロダ補完.zip` (a local-only third-party uploader archive, extracted under `新バイナリ神ロダ補完/` but not tracked in this repository). The archive contains 129 files: the uploader manifest `一覧.txt` and **128 content files**, sorted here into the `RS1/`, `RS2/`, `RS3/` and `Shared/` folders with type subfolders.

This index is English-first because the original manifest and patch readmes are Japanese. Filenames are kept unchanged (mojibake names from the uploader are left as-is; look for prefix matches such as `RSaGa3.12 Plus...` and `20120312 ... wiki.zip`). Each row shows the original filename as plain text, type, target/base requirement, and an English summary; the archive files themselves are not included. `archive-index.json` carries the same metadata plus full SHA-256 hashes, sizes and duplicate flags.

Policy: this file is tracked metadata-only research about third-party fan patches/tools from an uploader archive. The archive files themselves are local references and are never committed or published (rs1-baserom RUNBOOK 5.8/8.5: do not publish or stack patches). The exact duplicate `RS主人公グラ (1).zip` is kept locally and flagged rather than deleted. Nothing was applied to a ROM while building this index.

## Summary

| Bucket | Files | Unique | Duplicates | Notes |
|---|---:|---:|---:|---|
| RS1 | 9 | 8 | 1 | All RS1-targeted items; see the [RS1 dossier](rs1-dossier.md) for detailed analysis. |
| RS2 | 5 | 5 | 0 | Romancing SaGa 2 tools/settings/patches/art. |
| RS3 | 106 | 106 | 0 | Bulk of the archive: ああβ / ぼくのProto ecosystems and RS3 art/tools/docs. |
| Shared | 8 | 8 | 0 | Cross-game tools/settings/art/docs and preservation bundles. |
| **Total** | **128** | **127** | **1** | `一覧.txt` is kept separately in the extracted folder. |

## Folder layout

```text
RS1/   Patches/ Tools/ Settings/ Art/
RS2/   Patches/ Settings/ Tools/ Art/
RS3/   Patches/ Art/ Tools/ Settings/ Docs/ Saves/
Shared/ Tools/ Settings/ Art/ Docs/ Archives/
```

Continuation of the previous session: [RS1 dossier](rs1-dossier.md) covers the eight unique RS1 items (and the duplicate) in detail, including the Galahad & Schirach 6.5 patch, the Clean Death 2.1 and Beloved Sheryl patches, and how they relate to rs1-baserom.

## RS1 (9 files, 8 unique, 1 duplicate)

Detailed English dossier for these items: [rs1-dossier.md](rs1-dossier.md).

### RS1/Patches (4 files)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `RS1用Bダッシュパッチ.zip` | patch (IPS, v1.0 & v1.1 variants) | RS1 v1.0 or v1.1; pick the headered or headerless IPS to match the ROM | **RS1 B-dash + v1.1 button-reset patches.** Adds B-button running while moving (some scripted events such as Albert's escape suppress auto-dash) for RS1 v1.0 and v1.1, plus a v1.1 soft-reset patch (L+R+Select+Start). Headered and headerless IPS files are provided for both: B-dash offsets 0x876F/0x8772 (headerless), pad-reset 0x02E8 (headerless); headered variants add 0x200. *Notes:* Readme explicitly says both ROM versions work. Small, self-contained IPS examples; no external dependencies. |
| `RS1用術法変更・アイテム追加パッチ.zip` | patch (IPS sets + docs + PNG) | RS1 v1.1; headered or headerless IPS sets; built with RS1 BNE2 settings | **RS1 spell replacement and item addition patch (with FF5 Lenna sprite).** RS1 v1.1 content mod: replaces spell slots with new spells (e.g. Self-Burning -> Soul Song, Darkness -> Black Cloud, Weakness -> Devil Aura, Death Hand -> Psycho Burn, Slow -> Weakness), adds/changes unused item IDs (2B, 3D-3F, 57, 5A, 8C, 97, 99, A3, A4, A6, E7, FD, FE), changes shop stock and sub-character starting gear, and optionally swaps unused female-warrior graphic ID $12 for FF5 Lenna. Includes headered and headerless IPS sets, item/spell text lists, and the Lenna PNG. *Notes:* Readme says it also works on a ROM with 6.5 + Clean Death 2.1 applied. Valuable map of unused item/spell IDs and fan conventions, but it is a content mod, not a restoration reference. Bonus hex tweaks in readme: Albert skin tone, Jean battle graphic to unused male warrior, soldier 1 palette to Raphael colours. |
| `SFC ロマサガ1 戦闘、宝箱でも9999を超えた際に1ジュエル加算(v1.0ヘッダ有用).ips` | patch (IPS, single file) | RS1 (filename targets v1.0; headerless offsets; expands ROM to 2 MiB) | **+1 jewel when battle/chest values exceed 9,999 (RS1 v1.0-targeted).** Single IPS that hooks bank $00 at 0x628E with `JML $20:8000`, adds a 203-byte routine at 0x100000 that checks saved/battle values and adds 1 jewel when a value exceeds 9,999, rewrites the header ROM-size byte at 0x7FD7 (0A -> 0E) and checksum at 0x7FDC, and pads the file to 0x1FFFFF (2 MiB). No readme in the archive; the filename says 'v1.0 header-useful'. *Notes:* Manifest blurb warns only minimal testing was done. The original bytes at 0x628E and 0x7FD7 are identical in the local v1.0 and v1.1 ROMs, but checksums differ and the ROM-size byte 0x0E is unusual for a 2 MiB file; treat as unverified until tested. |
| `いとしのシェリルパッチセット.zip` | patch bundle (IPS + docs + art + tools) | RS1 v1.1 (headered 1,049,088-byte ROM); apply order 6.5 -> Clean Death 2.1 -> Beloved Sheryl | **Beloved Sheryl Patch Set (Galahad & Schirach 6.5 + Clean Death 2.1 + Sheryl patch).** RS1 v1.1 bundle: the Galahad & Schirach battle/detail patch 6.5 (byte-identical to the standalone 6.5 IPS from the earlier session), the Clean Death v2.1 patch, the 'Beloved Sheryl' protagonist patch (apply in the order 6.5 -> Death -> Sheryl to a 512-byte-headered 1,049,088-byte v1.1 ROM), dot art, and rs1_death reference materials (event flags, map symbol IDs, chest contents, battle/magic notes, extended rsdata source and executable). *Notes:* Primary reference for the Copper Pass/6.5 work. 6.5 IPS SHA-256 44115455dcf6...; inner RS1_Ver1 converter zip is byte-identical to the standalone converter. 6.5 readme lists Galahad fight, Light Diamond/Schirach event, Copper Pass (after defeating Death), Dark/Evil spells sold there, unused monsters/rewards, Destiny Stone resistances and Copper Pass/Kjarat hang fix. Reference only; do not stack in rs1-baserom (RUNBOOK 8.5). |

### RS1/Art (3 files)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `RS主人公グラ (1).zip` | art (exact duplicate) | None (duplicate) | **RS1 protagonist graphics - exact duplicate copy.** Byte-for-byte duplicate of `RS主人公グラ.zip` (119,268 bytes; SHA-256 3e6d83a69aeb...). Kept because the archive includes both files; not a separate version. *Notes:* Exact duplicate of `RS主人公グラ.zip`; flagged, not deleted. *Duplicate of:* RS主人公グラ.zip (exact). |
| `RS主人公グラ.zip` | art (GIF sprite reference) | RS1 reference art only | **RS1 protagonist/supporting-character graphics (GIF collection).** Twelve GIFs: RS1 protagonist slots B5-BD (Albert, Jamil, Gray, Hawke, Aisha, Claudia, Barbara, Sif, Galahad) plus a `gif/` subfolder with Galahad, A8 Diana and Geraha; includes a Thumbs.db. No readme or patch. *Notes:* Art reference; no executable patch. Exact duplicate `RS主人公グラ (1).zip` kept alongside and flagged. |
| `ジャンとモニカ戦闘グラ変更.zip` | graphics mod (PNG assets + hex offsets) | RS1 (headerless offsets; add 0x200 for headered ROM) | **Jean and Monica battle graphics/palette changes.** Readme and PNG assets for changing Jean's battle graphic/palette (graphics at $A3000; pointers/palette selectors $F321C:16 and $F468C:15) and Monica's battle palette/graphics ($AAE80 palette data; $A1000 graphics). Addresses are headerless; add +0x200 for headered ROMs. No IPS; manual insertion required. *Notes:* Readme credits the author of the spell/item patch. No IPS bundled, so treat as art/offset reference only; note the spell/item patch also edits Jean's battle graphic. |

### RS1/Tools (1 file)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `RS1_Ver1。0→←1。1.zip` | tool (IPS converters) | Clean RS1 v1.0 or v1.1 ROM | **RS1 v1.0 <-> v1.1 ROM converter (two IPS files).** Converts a clean RS1 v1.0 ROM to v1.1 and back with two IPS files (78,580 and 73,046 bytes). The readme says to apply to a clean ROM, notes that some dump environments already produce a clean ROM, and permits redistribution/modification. The copy nested in the Sheryl bundle is byte-identical. *Notes:* Byte-identical duplicate inside `いとしのシェリルパッチセット.zip`. Useful for baseline/version checks, not part of the rs1-baserom build. |

### RS1/Settings (1 file)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `RS1 BNE2設定ファイル その他.zip` | settings (BNE2 .idn/.ini) + experimental IPS | BNE2 editor; headerless RS1 ROM (1,024 KB); readme says version-common | **RS1 BNE2 editor settings (headerless 1 MiB) + experimental patch collection.** BNE2 data definitions reverse-engineered for the headerless 1,024 KB RS1 ROM: shops, save place names, jobs, item/spell/skill/character/enemy tables, enemy equipment/weapons (separate folder), dialogue and more (136 entries incl. readme). Also bundles a `試作品パッチ集` of experimental IPS: time-shortening, enemy growth speed, item weights, 'Wall' typo fix, Mage Staff attack, Destiny Stone resistances, 1/10 gold, shield enable, free ship beta, and four Adventurer Support campaigns. *Notes:* Structural reference for rs1-baserom table layouts; not for stacking. Includes a separate `RS1敵武器（ヘッダなし用）` folder. |

## RS2 (5 files, 5 unique)

### RS2/Patches (2 files)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `rs2パッチ集.zip` | patch collection (21 IPS + docs) | Romancing SaGa 2 ROM; check individual readmes | **Romancing SaGa 2 patch collection.** Collection of 21 RS2 IPS patches plus documentation, reposted from uploader archives. Includes character/recruitment and item/event tweaks (e.g. Oaive join, Thomas join, Rocbouquet, soldier join, mermaid event, party removal, weapon/armour changes); consult the bundled readme for each patch. |
| `ロマサガ2術追加パッチ用220929.zip` | patch (2 IPS + docs) | Romancing SaGa 2 ROM; see bundled instructions | **Romancing SaGa 2 spell-addition patch package (2022-09-29).** Two IPS files (A and B) plus `最初に.txt` and `数値変更メモ.txt` for adding spells to Romancing SaGa 2; dated 2022-09-29 and described in the manifest as rebalanced. Read the bundled instructions for base and prerequisites. |

### RS2/Art (1 file)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `RS2ホーリーオーダー女 (1).gif` | art (GIF) | Art reference only | **Holy Order woman sprite reference (RS2).** Single GIF sprite reference of a Holy Order woman from Romancing SaGa 2. Manifest/actual filename carries a `(1)` suffix; art only. |

### RS2/Tools (1 file)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `RS2Extool.7z` | tool (7z archive) | 7-Zip/extractor to open; Windows tool | **RS2Extool (Romancing SaGa 2 extraction/editing tool).** Legacy Romancing SaGa 2 editing/extraction utility packaged as a 7z archive. Kept for reference; unsupported. |

### RS2/Settings (1 file)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `rs2 bne2設定ファイル.zip` | settings (BNE2 .idn/.ini) | BNE2 editor; Romancing SaGa 2 ROM | **Romancing SaGa 2 BNE2 editor settings.** BNE2 settings files for Romancing SaGa 2, reposted from preservation upload up1968.zip; 105 entries. No support; use with the generic BNE2 editor. |

## RS3 (106 files, 106 unique)

### RS3/Patches (63 files)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `158.zip` | mixed snapshot (wiki pages + 69 IPS + assets) | RS3 expanded ROM / ああβ-era patches; mixed contents, inspect before use | **158 uploader snapshot: ああβ port WIP + bug fixes + wiki pages.** 9.7 MB mixed snapshot (930 PNG, 342 JS, 192 CSS, 69 IPS): ああβ port-in-progress/bug-fix work, bundled ああβ patch set (ああβ＋改変.ips and many add-ons), ああβ wiki pages and related assets. Manifest blurb: '158: ああβ用移植途中(バグ修正等)＋別パッチとしてウルピ...'. |
| `2回目のエフェクトの前後にくるギュオーン、ギュオーンって影が(ry.ips` | IPS (2 records) | RS3-derived ROM; base not stated | **Shadow effect tweak around the second Gyuoon effect.** Tiny 21-byte IPS with two edits (0x101F7: 80 0A; 0x1020C: 4C) for the 'Gyuoon' shadow that appears before/after the second effect. Likely RS3; no readme or base note. |
| `BGM改変パッチ(β用).ZIP` | patch bundle (IPS + docs) | ああβ; WIP submap port is explicitly unstable | **BGM replacement patch for ああβ (+ extras and WIP submap port).** For ああβ: changes town themes (Zweig, Farce, Stanley, Yearmos, Kdrant, Sinon, Vanguard, Mousses, Eusterium) and includes extras (drop restoration, Edessa persistence fix, Blue/Rouge battle BGM correction) plus a WIP submap port from ぼくの to ああβ (readme says not usable for normal play; conflicts with mml追加2). |
| `Bジャンプパッチ.zip` | patch (IPS set) | Expanded RS3 ROM (writes code at 0x55D8EA; base not stated) | **B-button jump patch.** Adds B-button jumping while moving (same jump used between Ice Galaxy islands); can cross obstacles, NPCs and enemy symbols, with warnings about skipping events and edge-scroll glitches. Includes a separate 'show enemies while dashing' IPS. Writes a routine at 0x55D8EA, so it targets an expanded RS3 ROM. |
| `Bジャンプパッチv1.1.zip` | patch (IPS set) | Expanded RS3 ROM (writes code at 0x55D8EA; base not stated) | **B-button jump patch v1.1.** Same as B-jump v1.0 but fixes the stuck-in-place state when the landing tile is blocked; includes the 'show enemies while dashing' IPS. Readme says v1.1 can be applied whether or not the previous version was applied. |
| `LO.ips` | IPS (standalone) | RS3 ROM (base not stated; vanilla-size offsets) | **LO.ips - Marquis recruits Tatiana.** Standalone 42.5 KB IPS with 1,555 records in the 0x3C01C8-0x3CDFDD range of an RS3 ROM; the manifest blurb says it simply lets the Marquis (侯爵) recruit Tatiana. No bundled readme. |
| `RS3主人公追加パッチ.zip` | large patch bundle (IPS/MML/art/docs) | RS3; read 更新履歴.txt / README for version/base requirements | **RS3 additional-protagonist patch (v0.3.x).** Large multi-part project adding new protagonists/characters to RS3: patch folder, character dots, MML music, tools/ini, CSV/analysis notes and 48 text documents (123 entries). MML README requires RS3主人公追加パッチ Ver0.3.6+ and RS3ExTool3. Read change history/README for the applicable base. |
| `RSaGa3.12 Plus ver7.00��.7z` | patch archive (7z, IPS set) | RS3 3.12-based ROM; follow included upgrade instructions | **RSaGa3.12 Plus ver7.00 patch set.** 7z archive of the 'RSaGa3.12 Plus' patch line up to ver 7.00 (includes base/upgrade IPS files; inspect archive contents/readme for the from-version and order). Actual filename is mojibake in the extracted archive; matched by prefix. |
| `SF2キャラ用地術使用隠し天術.zip` | patch (IPS + text) | RS3 with SF2 characters / ああβ-era mod; base not stated | **Enable hidden celestial spells via earth spells for SaGa Frontier 2 characters.** Small IPS allowing SaGa Frontier 2 characters (and combined Blue/Rouge) to use hidden celestial spells by selecting one earth spell each (e.g. 幻日/幻霧結界/シャドウサーバント/モーニングムーン combinations); text lists the four spell groups. |
| `up1122（macの人氏）.zip` | patch/effect package (IPS + docs + art) | RS3 7.1-era expanded ROM; read Package for 7.1 readmes | **up1122 technique-effect extension package ('Package for 7.1').** Collection of custom technique/effect extensions for RS3 (Elixir, Holy Light, secret arts, effect-bank expansion, SEE technique-effect command patch and more) packaged as 'Package for 7.1' with readmes and GIF assets (474 GIF, 4 IPS, 7 TXT). |
| `【永遠の】俺得自己満パッチ【任意】.zip` | patch collection (31 IPS + settings + docs) | RS3 ああβ＋改変.ips prerequisite; check individual readmes | **Self-indulgent personal patch collection (optional).** 62-entry bundle of 31 IPS plus 12 IDN/7 INI settings and docs; readme lists prerequisite ああβ＋改変.ips and patches such as Minstrel Song -> RS1 graphics, Knights named/not named, etc. Inspect readme/update history for the full list. |
| `ああβ.zip` | base patch package | RS3 expanded ROM; base for many ああβ-series patches | **ああβ core patch.** Core ああβ RS3 patch package; many other patches in this archive name ああβ (or ああβ＋改変) as their prerequisite. Extract/read its own readme before applying add-ons. |
| `ああβ用.zip` | patch bundle (BP system + settings) | ああβ | **BP system port/fix for ああβ plus older setting patches.** For ああβ: BP (Battle Points) system port/fix and related setting patches (6 IPS, 3 text files). Readme explains WP/JP-related BP behavior and recovery changes; includes a BP summary document. |
| `ああβ用鉄壁爺さん右上固定.ips` | IPS (single, 14 bytes) | ああβ expanded RS3 ROM | **Fix Iron Wall old man pinned top-right (ああβ).** 14-byte IPS with one edit at 0x481B08 (expanded RS3 range) that fixes the ああβ 'Iron Wall old man' (鉄壁爺さん) staying stuck in the upper-right. |
| `ああ・β用パッチ.zip` | patch collection (68 IPS + docs) | ああβ | **ああβ patch bundle (68 patches).** 68 IPS patches plus two description texts for ああβ, including a damage-formula extension weapon fix and many system/QoL tweaks. Read `ああ・β用パッチ.txt` for the patch list. |
| `どこでも倉庫.zip` | patch (2-byte IPS + text) | RS3 ROM (base not stated; 0xB0CF edit) | **Open storage from the status screen ('Storage anywhere').** Two-file package: a 2-byte IPS at 0xB0CF and a text note (`ステータス画面 → 倉庫`). Manifest blurb says it lets you use storage anywhere. Base/version is not stated in the archive. |
| `ぬるパッチパーティーバーレル.zip` | patch collection (44 IPS + docs) | RS3; each subpatch may have its own base/requirements | **Nuru patch party barrel (assorted RS3 patches).** 49-entry bundle of 44 RS3 IPS patches plus notes, grouping assorted convenience/QoL and gameplay patches (with rough descriptions copied from patch authors). Inspect the bundled patch description text for individual requirements. |
| `ぼくのProto1.0g1　一部見切り技追加.zip` | IPS patch (single file) | ぼくのProto1.0g1 | **Add some insight techniques (ぼくのProto1.0g1).** Small IPS patch adding certain insight (見切り) techniques for ぼくのProto1.0g1 (753-byte zip; one IPS + text). |
| `ぼくのお彼岸(9月24日)パッチ.zip` | patch collection (13 IPS + docs) | ぼくの～ 1.02+ (see readmes) | **ぼくのお彼岸 (Sept 24) patch collection.** 25-entry bundle of 13 IPS and 12 text files for ぼくの～ 1.02+: includes companions learning skills/spells based on HP, initial JP fixes, etc. Check individual readmes for the exact base version. |
| `ぼくのバグ修正パッチ.zip` | bug-fix patch collection (80 IPS + docs) | ぼくの(略) base (read readme for version) | **ぼくの(略) bug-fix patch collection.** 80 IPS plus 77 text files fixing bugs in ぼくの(略): cosplay setting fix, field palette corruption fix, Light Wing fix, confusion fix, etc., with reference notes and extras. Check `read me.txt` and update history for the matching version. |
| `ぼくの用 自分用調整版.zip` | IPS patch + text | ぼくの用 base per bundled text | **Personal adjustments for ぼくの用.** One IPS patch and a text note tweaked for personal use in the ぼくの用 line. |
| `ぼくの用主人公変更.zip` | patch set (3 IPS + docs) | ぼくのProto1.0h2 (per はじめに.txt) | **Protagonist change patches for ぼくの用.** Protagonist-change patches (3 IPS, 3 text files) for ぼくの用/ぼくのProto1.0h2: choosing Harid gives a slightly different opening and protagonist, plus alternative starting party combinations. Read `はじめに.txt` for base/version details. |
| `ぼくの略用OP変更.zip` | patch set (9 IPS + docs) | ぼくの略用 base; see update history | **Opening change patches for ぼくの略用.** Opening-sequence changes (9 IPS, 10 text files) for ぼくの略用, including self-indulgent Rocbouquet 1.2 updates, music changes, and extras (e.g. extra Rocbouquet scene at Thomas's relatives' house). |
| `ぼくの練習パッチ.zip` | practice patch set (3 IPS + docs) | ぼくの～ line base; check readmes | **ぼくの practice patches.** Practice patches made while learning to create ぼくの-line patches (3 IPS, 3 text files), with documentation crediting community event-code references. |
| `ぼくの（略更新.rar` | update package (RAR, IPS + docs) | ぼくの(略)/ぼくのProto 1.123-era base; inspect archive | **ぼくの(略) update package.** RAR update package for ぼくの(略) (manifest blurb: 赤魔道士→陰陽師); includes the large Proto1.123 IPS and many text documents (per earlier listing/contents). Inspect README inside for update order/requirements. |
| `イベントＩＤ整理.zip` | IPS + notes | ああβ | **Event ID cleanup (ああβ).** IPS (43 records) and text explaining an event-ID cleanup for ああβ: uses a code technique credited to 2-658 to turn per-character event IDs assigned to 'Destroyer front' dialogue slots into free event IDs. Includes 765-byte IPS and notes. |
| `ギュオーンが出てくる→技実行→ギュオーンで終わる.ips` | IPS (tiny, 49 bytes) | RS3-derived ROM; base not stated | **Gyuoon effect tweak (technique ends on Gyuoon).** Tiny 49-byte IPS described as 'Gyuoon appears -> technique executes -> ends at Gyuoon'; likely an RS3 effect tweak, no readme or base note. |
| `コスプレ適用範囲拡張for3.zip` | large patch collection (228 IPS + docs + art) | RS3 3.12 + 8 MB expansion + character expansion 2 + class expansion + combo patches | **Cosplay applicability expansion for 3.12.** 414-entry collection (228 IPS, 152 TXT, BMP) expanding cosplay applicability for RS3 3.12, including technique-type additions and link/combination damage systems. Readme lists mandatory prerequisites: 8 MB expansion, character expansion 2, class expansion, and combo patch group. |
| `コマンダー支援.zip` | patch set (5 IPS + docs) | ぼくの(略) 1.08x (1.081 fix included) | **Commander support patches (ぼくの(略)).** Commander-mode support patches (5 IPS, 2 text files) for ぼくの(略) 1.08x; includes a fix for versions before 1.081 and files for 1.08 and earlier. Examples: Spell Deflect flag, etc. |
| `コマンド選択スクロール削除パッチ.zip` | patch (2 IPS + text) | RS3; base/version per text (ぼくの/ああβ-era) | **Remove command-selection scrolling.** Two IPS patches and a text note: one removes left/right scrolling in battle command selection and the other removes the command-selection frame display (パッチ説明.txt explains both). |
| `サガストレージ追加.rar` | patch archive (RAR, IPS + readme) | ああβ (per earlier check; verify readme) | **Saga Storage addition (open storage anywhere).** Small RAR (909 bytes) containing an IPS and readme that add Saga Storage access anywhere with Select. Prior session note: tested through Katarina and Aljernon and works on ああβ. Manifest blurb calls it a 'storage anywhere addition patch'. |
| `トーデセンゲル.zip` | patch/MML bundle (IPS + docs) | ああβ＋改変.ips (apply after it) | **Tōde Sengel patch/MML bundle.** Bundle for ああβ＋改変: main patch, MML music additions (DS SaGa 2/3 and other tracks), bonus patches (Chaos Ruler battle BGM change, etc.) and memo. Apply after ああβ＋改変.ips. |
| `ベアをレディにする.zip` | patch set (2 IPS + docs + JPG) | ぼくのProto1.111 | **Replace Bear with Vampire Lady (Proto 1.111).** For ぼくのProto1.111: sends the Loanne heavy infantry Bear away to Ludon and places Vampire Lady in the Loanne palace warehouse. Two IPS variants (shadowless and red-eyed Monica colours), dialogue-change notes, and a work-in-progress JPG. Readme notes shared messages still show Bear's salute during Monica's opening. |
| `ベアをロックブーケに.zip` | patch set (7 IPS + docs) | ぼくのProto1.111 | **Replace Bear with Rocbouquet (Proto 1.111).** For ぼくのProto1.111: replaces Bear with Rocbouquet in the Loanne palace warehouse, plus dialogue notes and bonus patches (e.g. Royal Ring strengthening with elemental resistances and hidden ability display). Do not stack with the Emerald->Rocbouquet patch or two Rocbouquets result. |
| `ミンサガ→RS1他 (3).zip` | patch collection (ああβ/ぼくの + art) | RS3 ああβ or ぼくの bases (separate folders) | **Minstrel Song -> RS1 graphics and related patches (RS3).** 34-entry RS3 patch collection for ああβ and ぼくの: makes eight protagonists plus Myriam, Galahad, Geraha and Diana look like RS1-style graphics; adds modes to Schirach, Final Emperor, Esper and others; includes many optional balance/uncapping patches. (This is RS3 content despite 'RS1' in the name.) |
| `リユニセルマ風ステ再調整＋おまけ小剣変更.zip` | patch set (4 entries) | RS3; base/version per bundled text | **Selma-in-Re;universe-style stat readjustment + bonus small-sword changes.** Small RS3 patch bundle (4 entries) that re-adjusts Selma's stats to feel like Re;universe Selma and includes a bonus small-sword change. Check bundled text for base/version. |
| `ロアーヌの民：パッチ等.zip` | large patch/MML collection (62 IPS + 197 MML + docs) | RS3; multiple subprojects with their own requirements | **People of Loanne: patches, MML, docs and art.** Large 282-entry collection (62 IPS, 197 MML, 21 text, 2 GIF): patches for the Loanne storyline and characters (e.g. 'Mikael is also evil' v1.1), a large MML music pack (RS2 tracks ported etc.), readme-first and update notes. Inspect `readme first.txt` and sub-readmes. |
| `ロアーヌ内政改善パッチ.zip` | patch (IPS + readme) | ぼくのProto1.111 | **Loanne domestic-affairs improvement patch (Proto 1.111).** For ぼくのProto1.111: improves domestic-affairs efficiency in Mikhail's throne/statecraft events. One IPS plus readme. |
| `ロックブーケと詰め合わせ.zip` | patch set (6 IPS + GIFs + readme) | ぼくのProto1.111 | **Rocbouquet & Vampire Lady assortment (Proto 1.111).** For ぼくのProto1.111: replaces Emerald with Rocbouquet and James with Vampire Lady, with multiple versions including a 'soul' variant, GIF art and readme. Readme warns that saves where the replaced character was already recruited may not reflect unique skills. |
| `ロックブーケ色々.zip` | patch set (9 IPS + GIFs + readme) | ぼくのProto1.123 | **Rocbouquet assortment (Proto 1.123).** For ぼくのProto1.123: 17 entries incl. 9 IPS and 7 GIFs - Rocbouquet/Vampire Lady replacements for Bear (using corrected dots), Aldora and Sheryl image swaps, green-haired Ginny original-art version, Monica cosplay change, second-play patch and more. Readme warns about already-recruited saves and says only one Bear replacement can be active. |
| `ヴォーテクス防止.zip` | patch/settings collection (12 IPS + 17 IDN + docs) | RS3; multiple subpatches; see readmes | **Vortex prevention plus assorted additions (Hughes, Dream Bow, etc.).** 46-entry bundle of 12 IPS, BNE2 settings (17 IDN, 10 INI) and docs: prevents/suppresses Vortex (ヴォーテクス) and includes additions/rebalances such as a Hughes power-up skill, Dream Bow changes, a new 'meditation' status, etc. Check sub-readmes for prerequisites. |
| `修正なのか改悪なのか.zip` | patch set (9 IPS + docs + GIFs) | RS3; check bundled readme for base | **Fix or deterioration? - miscellaneous character/event edits.** 26 entries (9 IPS, 13 text, 2 GIF): assorted RS3 edits such as a Fatima-removal add-on, barrel-Robin sprite swap, 'Barbara is a mistake-prone person', etc. Check the readme and per-patch text for version/base. |
| `四方山3.12.zip` | patch set (6 IPS + settings + readme) | RS3 3.12 | **Miscellany 3.12.** 13-entry package for RS3 3.12: subpatches and settings including RS1 characters -> Minstrel Song characters (e.g. Schirach), with readme under `サブパッチ`. |
| `夜叉刀追加.zip` | patch (IPS + readme) | ぼくの(略) | **Add Yaksha blade (ぼくの(略)).** For ぼくの(略): adds the Yaksha blade (夜叉刀), with a bug fix updating drop sources such as Butcher ghost/Garland; one IPS + readme. |
| `女神の羽根強化.ips` | IPS (single, 33 bytes) | Expanded RS3 ROM (writes near 0x5B36B0; base not stated) | **Goddess's Feather enhancement.** 33-byte IPS with three records (first offset 0x5B1D71; expanded 8 MB range) that strengthens the Goddess's Feather. No readme or base note in archive. |
| `得意武器による補正ほか(見直し・修正版）.zip` | patch set (7 IPS + docs) | RS3; read bundled readmes for each subpatch | **Favored-weapon bonuses and related fixes (revised).** 23-entry revised patch set (7 IPS, 14 text) for favored-weapon (得意武器) bonuses and related growth/insight systems, with history and acknowledgements to analysis sites. Check bundled texts for individual prerequisites. |
| `微調整パッチ505.zip` | patch collection (40 IPS + docs) | RS3; check each subpatch/version note | **Fine-tuning patch 505.** 44-entry collection of 40 IPS and 4 text files for fine-tuning RS3: cleanup NPCs, capacity-saving/removal patches, etc. The `領域メモ` and `容量確保系` texts document used space and trade-offs. |
| `戦闘時間短縮パッチ.zip` | patch set (9 IPS + readme) | ぼくのProto1.0g (verified only) | **Battle time reduction patches (Proto 1.0g).** Nine selectable IPS patches plus readme to shorten battles: remove commander-mode intro motion, shorten skill/spell name display, reduce or remove general battle waits and end-of-battle fades, remove turn/stat-up rotation animations, remove spell activation effects and more. Readme verified only on ぼくのProto1.0g. |
| `敵技追加試作v2.zip` | prototype patch set (2 IPS + 18 GIF + docs) | RS3; readme says no prerequisite patch (verify base) | **Enemy technique addition prototype v2.** 28-entry prototype adding enemy skills (2 IPS, 18 GIF, 8 text); readme says no prerequisite patch and tests Orlouge second-form special effects/double action. Includes test instructions (e.g. carriage/amulet and shield-off scenarios). |
| `文字追加パッチ.zip` | IPS (single, 193 KB) | RS3 with character-expansion setup; base not stated | **Character/glyph addition patch.** Single 193,589-byte IPS that adds extra characters/glyphs to RS3 text (extended character table). No readme or base note in archive; check against the intended RS3 text-expansion setup. |
| `斜め移動パッチ.zip` | patch (IPS + docs) | ぼくのProto1.0g1 (verified only) | **Diagonal movement patch (Proto 1.0g1).** Allows diagonal movement with D-pad diagonals. Readme verified only on ぼくのProto1.0g1 and lists known quirks: jitter near obstacles, corner clipping (e.g. Yuusterum lower-right), and wrong-map warps when leaving maps diagonally (e.g. Great Fake Show -> Pidona; press X to escape). |
| `新しいフォルダー.zip` | patch/art set (11 IPS + GIF/R3P + text) | RS3 ああβ-era expanded ROM (inspect text) | **Add Silver, Holy King and Selma (work-in-progress).** 18 entries (11 IPS, 3 GIF, 3 R3P, 1 text) with the note '白銀、聖王、セルマ追加' (add Silver, Holy King, Selma); text says fine adjustment will come later. Patch/art bundle for an ああβ-derived setup. |
| `新しいフォルダー氏へ(2).zip` | split patch bundle (4 parts + explanation) | ああβ＋改変.ips and add-ons; see 解説.txt | **Patch bundle addressed to 'New Folder' creator (2).** 389 KB bundle (split `.000-.003` parts + `解説.txt`): explains patch composition around ああβ＋改変.ips and add-ons (restore Seven Heroes/True Four Demons images + Noel 1 fix, Silver/Holy King/Selma additions, Rebecca addition, Joker fix, slot #1, and a bug note for the Silver/Holy King/Selma patch). |
| `新固有技追加＋α.zip` | patch set (3 IPS + readme) | ぼくの(略) | **New unique techniques + alpha (ぼくの(略)).** For ぼくの(略): three IPS patches adding unique techniques (e.g. Grand Noir for a father's gun, gun-version Mumyo-ken, etc.) with readme. |
| `武器・術レベル上げサポートパッチv1.1.zip` | patch set (5 IPS + docs) | RS3; check readme/usage text for base | **Weapon/spell level-up support patch v1.1.** Five IPS patches plus usage notes to support weapon and spell leveling: among other effects, sets weapon/spell usage flags for the equipped techniques/spells. Check `使用領域.txt` for addresses covered. |
| `毎ターンWPJP自動回復パッチ.zip` | patch (IPS + docs) | Expanded RS3 ROM (code at 0x55D92C; readme does not name base) | **Per-turn WP/JP auto-recovery.** Makes WP and JP recover during battle: at battle start, each below 1/8 of max is raised to 1/8 (rounded down); each following turn adds an amount based on max (0-8 points, capped at max). Readme includes a recovery table and a Zweig tournament reset note. Writes code at 0x55D92C, so it requires an expanded RS3 ROM (not RS1). |
| `物置.zip` | patch archive (RAR misnamed .zip) | RS3-expanded/SF2 character setup; extract as RAR | **Storage / 'HP recovery addition' (misnamed RAR).** 493-byte file with a `.zip` extension but RAR signature (`Rar!`). Prior session note: contains an `HP回復追加` patch adding HP recovery for an SF2 character using spell ID 07/amplification. RS3; inspect with 7-Zip. |
| `移動速度変更パッチv1.2.zip` | patch set (6 IPS + readme) | RS3; check readme for base/version | **Movement speed change patch v1.2.** Six IPS options and readme to change walk/dash speeds (walk 2x/4x, dash 1x/4x), 'always dash (Y to walk)', and 'formation not disrupted while dashing' (the last edits 0x3EC61B in RS3). |
| `簡単にするパッチ.zip` | patch collection (18 IPS + readme) | RS3; check readme for base/version | **Make it easy patch collection (debug/playtest).** 19 entries (18 IPS + description text) of debug/playtest patches: LP break cancel, LP recovery, super barrier stone, item overflow, increased drops, super punch, easy Master Command(?), etc. Readme says most work alongside 2-658's expansion patches but were made for testing. |
| `細かすぎて伝わらない改造パッチ集.zip` | patch collection (17 IPS + docs) | RS3; readme says works with ぼくの patches (verify base) | **Too-minor-to-notice modification patch collection.** 21 entries (17 IPS, 4 text): small RS3 tweaks that do not change the big picture (e.g. removing the speed-order compensation so agility directly determines turn order, and other minor modifications). Readme lists each. |
| `能力値ボーナス改変パッチ.zip` | patch + settings (1 IPS + 11 IDN + 9 INI + text) | RS3; BNE2 settings + IPS; check readme | **Equipment stat bonus modification patch.** Changes how armour equipment stat bonuses work: each stat bonus can be set individually up to +255 (with overflow caveats). Includes one IPS, BNE2 .idn/.ini settings (22 files total) and description text. |
| `起き上がりパッチ他.zip` | patch set (2 IPS + docs) | RS3; check readmes for base | **Get-up patch and others.** Four entries (2 IPS, 2 text): a 'get-up' patch giving Charm (魅力) a gameplay effect, plus a bug-fix patch for Sara commander / formation recovery (e.g. Genbu formation). Read readme for details. |
| `追加効果耐性個別判定.zip` | patch (IPS + docs) | RS3; check readme for base | **Independent resistance checks for added effects.** Changes added-effect activation checks so that each status resistance is evaluated individually instead of any one resistance blocking the whole effect. One IPS plus detailed change notes (with disassembler comments). |

### RS3/Art (23 files)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `#14：キャラドット.zip` | art pack (GIF/R3P/DB/PNG, 624 files) | Art source only; R3P/GIF/DB tools as needed | **#14 character dots (multi-series dot collection).** 624-entry character/enemy dot collection (387 GIF, 184 R3P, 44 DB, 8 TXT, 1 PNG) organized by series and containing before/after fixed palettes, enemy graphics and project files. Large RSRS/community art reference for RS3 mods; check bundled readmes for notes and restrictions. |
| `58-130,131.zip` | art pack (GIF/R3P/DB) | Art source only | **Uploader 58-130-131 dot art collection.** 83-entry dot art pack (58 GIF, 12 R3P, 11 DB, 2 TXT) associated with uploader numbers 58/130/131; RS3/Rocbouquet-era character dots. Art reference only. |
| `GB2エスパーガール・ヴァンパイアレディ.zip` | art pack (GIF set + text) | Art source only | **GB2 Esper Girl and Vampire Lady graphics.** Five files: four GIFs (Esper Girl, Vampire Lady, plus two recoloured variants including a black-eyed one) and a text description. Character-replacement art source for RS3 mods; art only. |
| `RS3_ハリード原画風_完成版 (1).zip` | art patch (IPS + R3P + GIF/BMP) | RS3 art replacement; base per readme, inspect assets | **Harid in original-art style - completed version.** Fan completion of an unfinished 'Harid in original-art style' sprite posted on the art board: fixes palette layout, hair gradient and unfinished poses. Contains readme, R3P, GIF/BMP assets and an IPS. Actual filename has a `(1)` suffix relative to manifest. |
| `RSドット.zip` | art pack (PNG/GIF + notes) | Art source for RS3 mods; no patch | **Romancing SaGa Re;universe dots reduced for RS3.** 366 files: 329 PNG and 36 GIF organized by series (ES, SS, RSR, GB, RS1/MS, RS2, RS3, SF1, SF2) plus a reduction notes text. Manifest blurb: 'Romancing SaGa RS reduced-colour dots (updated 2021-04-11)'. |
| `RSドット減色 (1).rar` | art archive (RAR, reduced dots) | Art source archive; 7-Zip/RAR extractor | **RSドット減色 - partial revision (newer, larger).** Larger/newer 216,989-byte RAR (211.9 KB in manifest; 'RSドット減色一部修正版') versus the older 201,796-byte archive. RSRS reduced-colour dot collection. Requires RAR extraction (not on default PATH; use 7-Zip). |
| `RSドット減色.rar` | art archive (RAR, reduced dots) | Art source archive; 7-Zip/RAR extractor | **RSドット減色 - original collection (older, smaller).** Older 201,796-byte RAR (197.1 KB in manifest; blurb 'RSRS減色まとめ'), not identical to `RSドット減色 (1).rar`. RSRS reduced-colour dot collection. Requires RAR extraction. |
| `mob氏ドット[転載、最終版じゃないかも].zip` | art pack (GIF/R3P/DB) | Art source only | **mob's dot art collection (repost; may not be final).** 68-entry dot collection by mob (53 GIF, 11 DB, 2 R3P, 2 TXT). Filename flags it as a repost and possibly not the final version. |
| `ぼくのProto1.0d_000.bmp` | art (BMP image) | Image reference only | **ぼくのProto 1.0d image asset.** 512 x 448, 8-bpp BMP named `ぼくのProto1.0d_000` (230,454 bytes). No readme; likely a preview/reference image associated with ぼくのProto1.0d rather than a patch. |
| `ぼくのキャラグラ更新パッチ.zip` | graphics patch (IPS + readme) | ぼくの用/ぼくのProto-line base per readme | **Character graphics update patch (ぼくの用).** Small personal character-graphics update for ぼくの用 (one IPS + readme), shared by its author for the ぼくの patch line. Graphic replacement, not gameplay logic. |
| `ゆきだるま_ボストン_エル・ヌール_グラ修正.zip` | art (GIF set) | RS3 art assets | **Yukidaruma / Boston / El Nur graphics fixes.** Four GIFs with corrected graphics: Boston (standard face version), Yukidaruma (colour fix and permanent attachment version), and El Nur (corrected to ぼくの Harid face). Art reference only. |
| `アグリアスの人のアセルス改造.zip` | art source (R3P/BMP/GIF) | RS3 art assets (R3P editor) | **Agrias-style Asellus modification.** Four art source files for an Asellus (human/maiden) modification: one GIF, two R3P projects, one bonus BMP. Art reference only. |
| `アセルス(妖魔).zip` | art (GIF set) | RS3 art assets | **Asellus (fiend form) graphics.** Two GIFs: Asellus (human) and Asellus (fiend). Art reference only. |
| `アセルス.zip` | art (BMP) | RS3 art assets | **Asellus half-fiend BMP.** Single BMP `アセルス2半妖.bmp` (Asellus half-fiend). Art reference only. |
| `ジョ一_3.gif` | art (GIF) | Art reference only | **Single character dot GIF ('Jo' / Jyo 3).** Single GIF sprite reference (`ジョ一_3.gif`, 4.9 KB). Art reference only. |
| `スライム.gif` | art (GIF) | Art reference only | **Slime sprite GIF.** Single GIF sprite of a Slime (5.8 KB). Art reference only. |
| `バートランド.gif` | art (GIF) | Art reference only | **Bartland character sprite GIF.** Single GIF sprite (`バートランド.gif`, 4.8 KB). Art reference only. |
| `ブーケ詰めgif.zip` | art (GIF set) | Art reference only | **Bouquet gif set (Ginny / Rocbouquet / Vampire Lady).** Three GIFs: Ginny (green), Rocbouquet (soul), Vampire Lady. Art reference for character replacement patches. |
| `ミンサガ原画版詩人.zip` | art patch (R3P/BMP/IPS + readme) | RS3 art replacement; base per readme | **Minstrel Song original-art bard.** Replaces the bard with a silver-haired Minstrel Song original-art version; ability data reuses Kani's 'Bard (Roman Missou)' patch. Includes BMP for tweaks, R3P, IPS and readme. |
| `モニカ(幼女).gif` | art (GIF) | Art reference only | **Young Monica sprite GIF.** Single GIF sprite of young Monica (5.2 KB; manifest blurb references 'リユニのお兄様と遊びたい' as basis). Art reference only. |
| `ロマサガRS減色キャラグラ.zip` | art (GIF set) | RS3 art source (RS3ExTool2) | **Romancing SaGa RS reduced-colour character graphics.** 14 GIFs in a `りゆにドット減色` folder, reduced for RS3 and importable in RS3ExTool2; manifest blurb says Apollo and Apollo (transformed) were fixed. Art source only. |
| `供養.zip` | art pack (GIF + DB) | Art reference only | **Memorial art pack (recoloured costume edits).** 5 entries: 4 GIFs and one DB. Manifest blurb says 'バレ衣装減色改変' (recoloured/reworked Valentine/bare costume dots); kept as a memorial art pack. RSRS/RS3 art reference. |
| `神.zip` | art pack (PNG/GIF + readme) | Art source only | **Re;universe 'God' art converted for SFC RS3.** Four files: source PNG (`神元画像.png`), 48->16-colour reduced PNG (`神減色.png`), a resized GIF usable in SFC RS3 (`神サイズ調整.gif`), and a readme. RSRS art reference. |

### RS3/Tools (5 files)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `RS3CombatStringEditor.zip` | tool (Windows EXE + ini) | Windows; RS3 ROM/ini matching the game version | **RS3 Combat String Editor.** Windows tool (`RS3CombatStringEditor.exe`) with RS3Tools .ini variants for 3.12 / 20xx-23xx / SBxx to edit RS3 combat strings. Readme notes the space-to-□ conversion feature was removed because it could misidentify extended characters. |
| `RS3ExTool3.zip` | tool (Windows EXE/archive) | Windows; RS3 ROM; unsupported legacy tool | **RS3ExTool3 graphics/data extraction and insertion utility.** Legacy RS3ExTool3 utility for extracting/inserting RS3 graphics and data; one of the main tools referenced by character-dot and MML patches in this archive. |
| `RS3改造支援ツールバグ修正・仕様変更パッチ.zip` | tool patch (EXE + ini + readme) | Windows; 'RS3改造支援ツール' editor and RS3 3.12-era ROMs | **RS3改造支援ツール bug-fix / behavior-change patch.** Fixes/extends the 'RS3改造支援ツール' editor: fixes failure to output extended characters (e.g. 汗), updates RS3Tools.ini and adds version-specific ini files mirroring RS3 3.12 mappings (一 -> ー, 汗 -> 一). Contains three executables plus text notes. |
| `rs312saveediter.zip` | tool (save editor) | Windows; RS3 save file | **rs312 save editor.** Save editor for Romancing SaGa 3 (3.12 line). Legacy Windows utility; use on copies of save files. |
| `ツール・テキスト.zip` | tool/text bundle (336 files) | Windows; RS3 ROM; legacy tools | **RS3 tools and text bundle (RS3ExTool2, MML, converters, docs).** 336-entry bundle containing RS3ExTool2 (EXE + ini + 15 KB README), MML-related notes and RS2->RS3 music port guide, RS3 text-code converters/ini variants (20xx-23xx/SBxx), and documentation. Tools reference only. |

### RS3/Settings (5 files)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `sfc_RS3改造関連 (1).zip` | settings/reference pack (BNE2 + art + docs) | Reference/settings for RS3 modding; mixed contents | **RS3 modding resources (BNE2 settings, offsets, map-placement dots, docs).** Mixed 1.24 MB RS3 modification resource pack: BNE2 settings from ぼくの(略, character graphic and submap offset definitions, map-placement dot sprites and notes, and HTML/text references. Actual filename has a `(1)` suffix relative to manifest. |
| `ぼくの(略用.zip` | settings (BNE2 .idn/.ini) | BNE2 editor; ぼくの(略) ROM | **BNE2 settings for ぼくの(略).** BNE2 settings (.idn/.ini) for ぼくの(略) (reposted 2017); manifest blurb calls it 'ぼくの用BNE2設定ファイル'. Use with BNE2 against the matching ぼくの base. |
| `新ああ用4.zip` | settings (BNE2 .idn/.ini) | BNE2 editor; matching ああβ-derived RS3 ROM | **New ああ用 4 BNE2 settings.** BNE2 settings for the 'new ああβ v4' line (repost dated 2014; 209 files: 141 .idn, 68 .ini). Use with BNE2 against the matching ああβ-derived ROM. |
| `新ああ用4改変.zip` | settings (BNE2 .idn/.ini) + readme | BNE2 editor; ぼくの 1.071 base (per manifest/readme) | **New ああ用 4 modified settings (ぼくの 1.071).** Modified version of `新ああ用4` BNE2 settings for ぼくの 1.071 (2014; 206 entries incl. readme with corrected IDN files). Use with BNE2 against the matching ROM. |
| `防具体術補正修正対応.zip` | settings (BNE2 .idn/.ini) | BNE2 editor; matching RS3 mod base | **Armor/spell correction fix settings.** Four BNE2 settings files (2 .idn, 2 .ini) updated to match armor/spell correction fixes. Use with BNE2; no readme in archive. |

### RS3/Docs (9 files)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `20120312 ã__ã__Î² wiki.zip` | docs (HTML wiki dump) | Reference only (HTML browser) | **Early ああβ wiki text dump (2012-03-12 snapshot).** HTML dump of early ああβ-wiki topic pages (49 pages covering characters, protagonist making, cosplay, robot/transform, growth rates, join conditions, RS3 and SaGa/RS2 characters, etc.). File name is mojibake in the extracted archive; matched by prefix. |
| `【初心者向け】ロマサガ３イベント作成講座.txt` | docs (tutorial text) | Reference only | **Beginner's guide to making Romancing SaGa 3 events.** Text tutorial for beginners on creating RS3 event scripts. |
| `ああβwiki(仮).zip` | docs (wiki archive) | Reference only (browser/archive extractor) | **ああβwiki (provisional) - early copy.** Early saved copy of the ああβ wiki (1.4 MB). Superseded by the v2 and v2補完&修正 archives; kept as an earlier version. |
| `ああβwiki(仮)v2.zip` | docs (wiki archive) | Reference only | **ああβwiki (provisional) v2.** Larger v2 archive of the ああβ wiki (6.2 MB). See also the supplemented/corrected v2 file. |
| `ああβwiki(仮)v2補完&修正.zip` | docs (wiki archive) | Reference only | **ああβwiki (provisional) v2 - supplemented & corrected.** Supplemented/corrected edition of the v2 ああβ wiki (5.7 MB); latest of the three wiki archives in this folder and the one to consult first. |
| `ぼくの(略_1.03_聖王様お迎え最速攻略チャートb2.txt` | docs (route chart) | ぼくの(略) 1.03 reference | **Fastest Sacred King recruitment route chart b2 (ぼくの(略 1.03).** Route chart b2 for recruiting the Sacred King (聖王様) as fast as possible in ぼくの(略) 1.03. Text guide only. |
| `ぼくの(略　1.03　詰み防止簡易早見表.txt` | docs (quick reference) | ぼくの(略) 1.03 reference | **Soft-lock prevention quick sheet (ぼくの(略 1.03).** Quick reference sheet to avoid soft-locks in ぼくの(略) 1.03. Text only. |
| `ぼくの技術派生1.061.xls` | data reference (Excel .xls) | Spreadsheet viewer; ぼくのProto 1.061 reference | **Technique derivation table for ぼくのProto 1.061.** Excel spreadsheet of technique derivations (技術派生) for ぼくのProto 1.061. Reference data, not a patch. |
| `原作イベントオフセット構造体定義.txt` | reference (TXT) | Reference only | **Original event offset/structure definitions (RS3).** Text reference defining RS3 original-event offsets and structures for event-script work. |

### RS3/Saves (1 file)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `romasaga3.srm` | save file (SRAM) | RS3 emulator/hardware SRAM save | **Romancing SaGa 3 save file.** 64 KiB SRAM save file (romasaga3.srm) kept as a reference save. Not a patch; do not overwrite real saves without backing up. |

## Shared (8 files, 8 unique)

### Shared/Art (3 files)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `RSRS.zip` | art archive (623 PNG) | Art source only | **Romancing SaGa Re;universe dot art preservation.** 623 PNG files under `Characters/` (manifest blurb: リユニドット 保全) preserving Re;universe character dot art; shared source material for RS3 replacement graphics. |
| `りゆにドット.zip` | art archive (589 PNG) | Art source only | **Riyuni dot art collection.** 589 PNG dot art files collected from りゆに (manifest blurb: 拾い集めたキャラドット); includes duplicated mojibake top-level folder names. Shared source art used by RS3 reduced-colour packs. |
| `七英雄スービエ (3).png` | art (single PNG) | Art reference only | **Subier (Seven Heroes) dot PNG.** Single PNG of Subier (七英雄スービエ) in Re;universe/りゆに dot style (manifest blurb: りゆにドット). Filename carries a `(3)` suffix; art reference shared across RS3 art packs. |

### Shared/Tools (2 files)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `BNE2.zip` | tool (Windows editor) | Windows; use with matching game BNE2 settings | **BNE2 binary/text editor (generic tool).** Generic BNE2 editor utility used together with the RS1/RS2/WSC SaGa 1 .idn/.ini setting files in this archive. Shared tool; not game-specific. |
| `ロマサガRSドットデコーダ.zip` | tool (Python script + samples + readme) | Python 3.6 + opencv-python (per readme) | **Romancing SaGa RS dot decoder.** Python 3.6 script set converting Romancing SaGa Re;universe indexed-colour textures (`w.png` + `clut.png`) into full-colour PNG; readme covers Windows/opencv-python setup and sample PNGs are included. Shared art-extraction tool. |

### Shared/Settings (1 file)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `WSC_Saga1_BNE2.zip` | settings (BNE2 .idn/.ini) | BNE2 editor; WonderSwan Color SaGa 1 ROM | **WonderSwan Color SaGa 1 BNE2 settings.** BNE2 settings for WonderSwan Color SaGa 1 (not Romancing SaGa 1); the manifest says it is unsupported. Shared settings reference. |

### Shared/Docs (1 file)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `職人板過去ログ.zip` | docs archive (688 entries) | Reference only (archive extractor) | **Craftsman board past logs.** Large archive of past '職人板' BBS logs (688 entries, manifest blurb: 転載). Shared community documentation; not individually triaged in this pass. |

### Shared/Archives (1 file)

| File | Type | Target / base | English summary |
|---|---|---|---|
| `ろだ保全用.rar` | preservation archive (RAR, 71 entries) | RAR extractor (7-Zip); not triaged | **Uploader preservation bundle.** 14.5 MB RAR preservation bundle of 71 old uploader items (prior listing; manifest blurb: ろだ2にあったものの保全用). Contents not triaged in this pass; requires a RAR extractor (7-Zip). |

## Notes and caveats

- **Game classification** uses bundled readmes, base-patch names, manifest blurbs and IPS offset ranges. A few tiny IPS files have no readme and their base patch is unknown; these are marked 'base not stated' in the table.
- **RS3 base families:** many RS3 patches explicitly require `ああβ＋改変.ips` or `ぼくのProto1.0g/h1/h2/1.111/1.123/1.31` (or `3.12`). Check each row's Target/base column and the bundled readme before applying anything.
- **RS1 relevance:** the eight unique RS1 items are references for rs1-baserom analysis, not patches to stack into the build. `いとしのシェリルパッチセット.zip` contains the same 6.5 IPS as the standalone patch from session 20261231-01 and is the primary Copper Pass/6.5 reference; `RS1 BNE2設定ファイル その他.zip` and `RS1用術法変更・アイテム追加パッチ.zip` document data tables and unused IDs.
- **Duplicate:** `RS主人公グラ (1).zip` is byte-identical to `RS主人公グラ.zip` (SHA-256 `3e6d83a69aeb...`); `RSドット減色.rar` and `RSドット減色 (1).rar` are different files, not duplicates. Internal duplicates: the Sheryl bundle's 6.5 IPS and v1.0<->v1.1 converter zip are byte-identical to the standalone copies.
- **Local archive preservation:** `一覧.txt` and the original `新バイナリ神ロダ補完.zip` remain untouched locally; files were moved, not deleted, and hashes were verified after sorting. The archive files are not tracked in this repository; this file and `archive-index.json` are the tracked metadata.


# Rights and Source Notice

## Tiger's Nest (Romancing虎の巣)

This project uses locally captured pages from Romancing虎の巣 as a research index
and validation reference. The site is not affiliated with this project.

- Source: https://alice4.ie-t.net/
- Copyright: Copyright (C) 1999-2026 Romancing虎の巣 All Rights Reserved.

The site's rights statement:

> このサイトに掲載した情報･画像等の無断転載、盗用･剽窃、動画化を禁止します。必要な場合は本サイト名及びアドレスを明記した上で適切な範疇で引用してください。違反に対しては厳しく対応します。

> Unauthorized reproduction, plagiarism, or video adaptation of the
> information, images, etc. posted on this site is prohibited. If necessary,
> cite within an appropriate scope with the site name and address clearly
> stated. Violations will be dealt with strictly.

## What the manifest contains

`data/references/tigers/index.json` is a factual manifest for the 98 locally
captured pages. For each page it records only:

- A stable manifest id, page number, our own English label and category.
- The source URL.
- SHA-256, byte size, text length, numeric density, table and row counts.
- `dataBearing`, `deepExtract`, `textCached` and `localCapture` flags.

It does not contain article text, tables, formulas, images, section headings,
navigation labels or Japanese page titles from the source site.

## What this repository does not distribute

- Raw Tiger's Nest HTML, text caches or images.
- Copied Tiger's Nest tables, formulas or prose.
- ROM images, extracted graphics, scripts or third-party patches.

Local captures may exist outside this repository for research. They are not
part of the published tree.

## Data capture policy

Game data is captured independently from the ROM. Tiger's Nest pages are used
to locate fields and to cross-check results, not as the source of published
tables. Every published table records the ROM hash, the script that produced it
and its evidence status.

Character records that predate the ROM dump are working research leads. They
must be replaced by ROM-derived records before they are presented as a
published data map.

## GaiaLabs mapping data

`data/gaia/jp/` and `data/gaia/notes/` were imported from [Azarem/gaia-rs1-baserom](https://github.com/Azarem/gaia-rs1-baserom) at commit `0dc75f84835246ca683710b90ab12a1226b0b678`. Upstream added a GPLv3 `LICENSE` in commit `a53fba1adcfbce114988ae1c3984fda7dd26a3f6`; a verbatim copy is stored at [`data/gaia/LICENSE`](data/gaia/LICENSE) and applies to the imported GaiaLabs mapping data. Upstream's NOTICE.md records that its region names, part notes, routine names, register modes, RAM names, table layouts and text codecs were imported from this project under the MIT License. The project's own code and original data remain under the MIT License in [LICENSE](LICENSE) unless a file says otherwise.

## Square Enix

Romancing SaGa is (C) SQUARE ENIX. The site's rights section reproduces Square
Enix's notice that reproduction and distribution of the work are prohibited.
This project does not distribute ROM images or extracted game assets.

## Removal requests

If you are a rights holder and want a manifest entry or derived record removed,
open an issue in this repository or contact the maintainer. The affected entry
will be removed promptly. The manifest is metadata, so removal does not affect
the toolchain.

This notice is not legal advice.

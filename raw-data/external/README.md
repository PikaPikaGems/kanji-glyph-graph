# external

Data from outside sources, converted to JSON and never edited. KH parts
(`build/kh-parts.mjs`, see `../kh-parts/README.md`) and the glyph graph
(`build/glyph-graph.mjs`) read the KanjiVG and Unihan files. The four parts
lists (`hlorenzi`, `kanjium`, `scott`, `yagays`) are no longer read by KH parts
or the graph (user, 2026-12-15); only the import scripts and the demo page's
"C" badge (`scott.json`) still read them, until kanji-glyph-graph has its own
list of characters to import.

| File                  | What it is                                                                                                                                                                  | Source                                                                                                                                                                                                                                          | License                           |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| `hlorenzi.json`       | Meaning part and sound part per kanji                                                                                                                                       | [hlorenzi/jisho-open](https://github.com/hlorenzi/jisho-open/blob/main/backend/src/data/kanji_structural_category.ts)                                                                                                                           | Used with the author's permission |
| `kanjium.json`        | [meaning part, radical form, sound part, IDS, structure type]                                                                                                               | [mifunetoshiro/kanjium](https://github.com/mifunetoshiro/kanjium/blob/master/data/source_files/kanjidict.txt)                                                                                                                                   | CC BY-SA 4.0                      |
| `scott.json`          | Parts list per kanji                                                                                                                                                        | [ScottOglesby/kanji-bakuhatsu](https://github.com/ScottOglesby/kanji-bakuhatsu/blob/master/raw/kanji-composition-map.txt)                                                                                                                       | GPL-3.0                           |
| `yagays.json`         | Parts list per kanji, built from KanjiVG                                                                                                                                    | [yagays/kanjivg-radical](https://github.com/yagays/kanjivg-radical/blob/master/data/kanji2radical.json)                                                                                                                                         | CC BY-SA 4.0                      |
| `kanjivg.json`        | KanjiVG's part tree and stroke types per character (format below)                                                                                                           | [KanjiVG](https://github.com/KanjiVG/kanjivg) commit `9b39713`, by Ulrich Apel, via `build/import-kanjivg.mjs`                                                                                                                                  | CC BY-SA 3.0                      |
| `kanjivg-paths.json`  | KanjiVG's stroke drawings per character: one SVG path per stroke, in stroke order, in its 109×109 box. The glyph graph compares shapes with them, and its viewer draws them | [KanjiVG](https://github.com/KanjiVG/kanjivg) commit `9b39713`, by Ulrich Apel, via `build/import-kanjivg.mjs`                                                                                                                                  | CC BY-SA 3.0                      |
| `unihan-strokes.json` | Total stroke count per part (`kTotalStrokes`)                                                                                                                               | [Unihan](https://www.unicode.org/charts/unihan.html), from [unicode-org/unicodetools](https://github.com/unicode-org/unicodetools) `unicodetools/data/ucd/dev/Unihan/kTotalStrokes.txt` commit `dab2709`, via `build/import-unihan-strokes.mjs` | Unicode License v3                |

## `kanjivg.json`

`{ char: node }`, kept for every kanji, every part a source names, and every
element inside their trees.

- `node` is `[element, part, position, ...children]`: the element KanjiVG
  names the group after (`""` when none), `part` 1 when the group is one piece
  of an element split around another (`kvg:part`), where the group sits
  (`kvg:position`: `"left"`, `"top"`, `"nyo"`…, `""` when not given), and the
  children.
- A child is a node, or a stroke written as its KanjiVG stroke type (`㇐`,
  `㇕`…), without KanjiVG's sub-variant letters.

```json
"場": ["場", 0, "", ["土", 0, "left", "㇐", "㇑", "㇀"], ["昜", 0, "right", ["旦", 0, "", …], ["勿", 0, "", …]]]
```

KanjiVG is licensed under
[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). How this
repo's data is licensed, with credit to each source: the root `README.md`.

# external

Data from outside sources, converted to JSON (or copied as is) and never
edited. KH parts (`build/kh-parts.mjs`, see `../kh-parts/README.md`) and the
glyph graph (`build/glyph-graph.mjs`) read these files. The four outside parts
lists (hlorenzi, kanjium, Scott, yagays) were deleted (user, 2026-12-15):
they are not a source of truth, and nothing read them any more.

The imports keep only the characters our data names (`build/our-chars.mjs`:
the kanji, `../kh-parts/known-parts.json`, the characters in `../kh-parts/`
and `../glyph-graph/ours.json`) and every element inside their KanjiVG trees.

| File                     | What it is                                                                                                                                                                                                                                                                                                                   | Source                                                                                                                                                                                                                                                                                                    | License               |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `filtered_kanji.json`    | The kanji to build, in the release's order. Copied unchanged: a new release is copied in again. jp-misc-data keeps the same file, and the two must match                                                                                                                                                                     | [Kanji Heatmap Data](https://github.com/PikaPikaGems/kanji-heatmap-data) release                                                                                                                                                                                                                          | See the release       |
| `kanjivg.json`           | KanjiVG's part tree and stroke types per character (format below)                                                                                                                                                                                                                                                            | [KanjiVG](https://github.com/KanjiVG/kanjivg) commit `9b39713`, by Ulrich Apel, via `build/import-kanjivg.mjs`                                                                                                                                                                                            | CC BY-SA 3.0          |
| `kanjivg-paths.json`     | KanjiVG's stroke drawings per character: one SVG path per stroke, in stroke order, in its 109×109 box. The glyph graph compares shapes with them, and its viewer draws them                                                                                                                                                  | [KanjiVG](https://github.com/KanjiVG/kanjivg) commit `9b39713`, by Ulrich Apel, via `build/import-kanjivg.mjs`                                                                                                                                                                                            | CC BY-SA 3.0          |
| `unihan-strokes.json`    | Total stroke count per part (`kTotalStrokes`)                                                                                                                                                                                                                                                                                | [Unihan](https://www.unicode.org/charts/unihan.html), from [unicode-org/unicodetools](https://github.com/unicode-org/unicodetools) `unicodetools/data/ucd/dev/Unihan/kTotalStrokes.txt` commit `dab2709`, via `build/import-unihan-strokes.mjs`                                                           | Unicode License v3    |
| `unicode-radicals.json`  | The standard radicals: the 214 Kangxi radicals and their forms in the CJK Radicals Supplement, each with the ideograph of the same shape and its Kangxi radical number. `build/parts-stats.mjs` reads it                                                                                                                     | [Unicode](https://www.unicode.org/reports/tr44/) `EquivalentUnifiedIdeograph.txt` and Unihan `kRSUnicode.txt`, from [unicode-org/unicodetools](https://github.com/unicode-org/unicodetools) commit `dab2709`, via `build/import-unicode-radicals.mjs`                                                     | Unicode License v3    |
| `wanikani-radicals.json` | The characters of WaniKani's radicals (no names, mnemonics or pictures), and how many are a picture only. Used only to compare, by `build/parts-stats.mjs`                                                                                                                                                                   | [wanikani.com/radicals](https://www.wanikani.com/radicals), downloaded 2026-12-20, via `build/import-wanikani-radicals.mjs`                                                                                                                                                                               | WaniKani's            |
| `sound-parts.json`       | Each kanji's sound part (語 → 五), 657 kanji. `build/check-pieces.mjs` reads it (a sound hint is free as a piece) and so does `build/parts-stats.mjs`; it never picks a part. Chosen in jp-misc-data from the Kanji Heatmap Data release, an Anki deck of sound families and our own picks. Import it again when they change | [Kanji Heatmap](https://github.com/PikaPikaGems/kanji-heatmap) `public/json/v2/kanji_parts.json`, at the commit in the file, via `build/import-sound-parts.mjs`. How they are chosen: [jp-misc-data](https://github.com/PikaPikaGems/jp-misc-data) `kanji-heatmap-build-2/raw-data/sound-parts/README.md` | See the sources there |

## `kanjivg.json`

`{ char: node }`, kept for every character our data names and every element
inside their trees.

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

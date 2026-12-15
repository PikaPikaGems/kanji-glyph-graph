# kanjivg-svg

Each kanji's stroke-order SVG from [KanjiVG](https://kanjivg.tagaini.net/) by
Ulrich Apel, commit `9b39713`, copied unchanged by `build/import-kanjivg.mjs`.
One file per kanji in `../raw-data/external/filtered_kanji.json`, named by its
code point in 5 hex digits (国 → `056fd.svg`), the same as `../data/`.

They are the drawings the data is built from: `kanjivg-paths.json` holds the
same strokes, and `stroke-counts.json` counts them. Apps serve these files to
show stroke order, and pass them to `strokesFromSvg`.

KanjiVG is licensed under
[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/); each file
keeps its copyright notice.

# kanji-glyph-graph

Each kanji as a tree of its parts, in the order you write it: the data build,
the data, and a small component that draws it (plain JavaScript, plus a React
wrapper, `<KanjiGlyphGraph />`).

Being set up: the data build and the data are here; the component moves here
next, from a prototype.

## The data

- `data/<code>.json`: one kanji per file, named by its code point in 5 hex
  digits (国 → `056fd.json`). The format is at the top of
  `build/build-data.mjs`.
- `pnpm run build:data` rebuilds it from `raw-data/`.
- `pnpm run import:kanji-heatmap path/to/jp-misc-data` refreshes
  `raw-data/kanji-heatmap/` (the kanji, keywords and aliases) from Kanji
  Heatmap's data.

## License

[GPL-3.0](LICENSE), code and data.

The data is adapted from these sources (parts chosen, checked against the
strokes and combined into trees), with credit to each:

- [KanjiVG](https://kanjivg.tagaini.net/) by Ulrich Apel: stroke order,
  drawings and parts. CC BY-SA 3.0.
- [kanjivg-radical](https://github.com/yagays/kanjivg-radical) by yagays:
  parts per kanji. CC BY-SA 4.0.
- [Kanjium](https://github.com/mifunetoshiro/kanjium) by Uros O.: parts per
  kanji. CC BY-SA 4.0.
- [TopoKanji](https://github.com/scriptin/topokanji) by scriptin: parts per
  kanji. Used under CC BY 4.0.
- [kanji-bakuhatsu](https://github.com/ScottOglesby/kanji-bakuhatsu) by Scott
  Oglesby: parts per kanji. GPL-3.0.
- [jisho-open](https://github.com/hlorenzi/jisho-open) by hlorenzi: meaning
  and sound parts per kanji. Used with the author's permission.
- [Unihan](https://www.unicode.org/charts/unihan.html): stroke counts. Unicode
  License v3.

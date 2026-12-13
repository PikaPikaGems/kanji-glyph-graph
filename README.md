# kanji-glyph-graph

Each kanji as a tree of its parts, in the order you write it: the data build,
the data, and a small component that draws it (plain JavaScript, plus a React
wrapper, `<KanjiGlyphGraph />`).

Being set up: the build, data and component move here from a prototype.

## License

[GPL-3.0](LICENSE), code and data.

The data is adapted from these sources (parts chosen, checked against the
strokes and combined into trees). Each one's license allows that under
GPL-3.0, with credit:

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
- [Unihan](https://www.unicode.org/charts/unihan.html): stroke counts. Unicode
  License v3.

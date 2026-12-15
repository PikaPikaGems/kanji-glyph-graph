# kanji-glyph-graph

Each kanji as a tree of its parts, in the order you write it: the data build,
the data, and a small component that draws it (plain JavaScript, plus a React
wrapper, `<KanjiGlyphGraph />`).

Demo: https://pikapikagems.github.io/kanji-glyph-graph/ (to try it locally:
`pnpm run build:site`, then serve `site/`).

## Use it

Install it from GitHub: `pnpm add github:PikaPikaGems/kanji-glyph-graph`.

Your app loads two files per kanji: its data file (from `data/`) and its
KanjiVG SVG. The component never fetches anything.

```js
import { codeOf, graphFromData, strokesFromSvg } from "kanji-glyph-graph/core";

const data = await (await fetch(`/glyph-graph/${codeOf(kanji)}.json`)).json();
const svg = await (await fetch(`/svg/${codeOf(kanji)}.svg`)).text();
```

React:

```jsx
import { KanjiGlyphGraph } from "kanji-glyph-graph/react";
import "kanji-glyph-graph/style.css";

<KanjiGlyphGraph
  graph={graphFromData(kanji, data)}
  strokes={strokesFromSvg(svg)}
  layout="bubbles"
  getKanjiPartLabel={(part) => keywords[part]}
  getSingleStrokeLabel={(type) => strokeNames[type]}
  style={{ "--gg-root-size": "112px" }}
/>;
```

Leave out `selected` and `open` and it keeps them itself; pass them, with
`onChange`, to control them from your app. Types are included.

Plain JavaScript, no framework: the same props.

```js
import { render } from "kanji-glyph-graph/dom";
import "kanji-glyph-graph/style.css";

const state = { selected: null, open: new Set() };
const draw = () =>
  render(element, {
    graph: graphFromData(kanji, data),
    strokes: strokesFromSvg(svg),
    layout: "list",
    ...state,
    getKanjiPartLabel: (part) => keywords[part],
    getSingleStrokeLabel: (type) => strokeNames[type],
    onChange: (change) => {
      Object.assign(state, change);
      draw();
    },
  });
draw();
```

| Prop                    | What it is                                                                                                                                                                                                                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `graph`                 | The kanji's Type I and Type II trees: `graphFromData(kanji, data)`                                                                                                                                                                     |
| `strokes`               | One SVG path per stroke, in stroke order (KanjiVG): `strokesFromSvg(svg)`                                                                                                                                                              |
| `layout`                | `"list"`, `"tree"` or `"bubbles"`                                                                                                                                                                                                      |
| `getKanjiPartLabel`     | A part's character (e.g. 木) → its label ("tree"). Also called for the kanji itself. Your labels; none ship in the package                                                                                                             |
| `getSingleStrokeLabel`  | A single stroke's type (KanjiVG's code) → its label ("horizontal"). Yours too; none ship                                                                                                                                               |
| `showPartTypeIconLabel` | Optional: part → the label floating under its badge, e.g. "K R C". `null` shows none. Tapping it calls `onClick`, so your app can open its own popover                                                                                 |
| `getKanjiPartClassName` | Optional: (part, kanji) → a class for that part, e.g. its sound part. Also called for the kanji itself. The class can set `--gg-tile-border-color` and `--gg-tile-border-width`, or style anything else                                |
| `show`                  | What to show, each `true` or `false`, all on by default: `partKeyword`, `partCharacter`, `svgStrokeOrder`, `strokeOrderRange`, `wrapIndicator`                                                                                         |
| `breakdownType`         | `"I"` or `"II"`. Your app draws the tabs                                                                                                                                                                                               |
| `level`                 | 1–4 or `"all"`. Your app draws the buttons                                                                                                                                                                                             |
| `selected`              | The tapped part's path (`""` is the kanji); its strokes light up in the kanji                                                                                                                                                          |
| `open`                  | Optional: a `Set` of the paths of parts opened past `level`                                                                                                                                                                            |
| `onChange`              | Called with the new `selected` or `open`                                                                                                                                                                                               |
| `onClick`               | Optional: called on every tap with what was tapped: `path`, `part`, `kind`, `strokes`, `action` (`"select"`, `"unselect"`, `"open"`, `"close"` or `"types"`) and `anchor` (the tapped element)                                         |
| `labels`                | Optional: `group`, `wraps`, `types`, for other languages                                                                                                                                                                               |
| `cssVarSizes`           | Not a prop: CSS variables, set in `style` or your CSS: `--gg-root-size` (the kanji), `--gg-part-size`, `--gg-stroke-size`                                                                                                              |
| `className`             | Optional: a class on the component's outer element. Colours are CSS variables: `--gg-ink`, `--gg-muted`, `--gg-accent`, `--gg-accent-ink`, `--gg-line`, `--gg-dim`, `--gg-well`, `--gg-surface` (all listed at the top of `style.css`) |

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
strokes and combined into trees), with credit to each. KH parts are picked
from KanjiVG; the parts lists below took part in the reviewed KH parts kept in
`raw-data/kh-parts/kept-parts.json`:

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

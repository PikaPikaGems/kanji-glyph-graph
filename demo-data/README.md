# demo-data

`user-example-inputs.json` is an **example** of what an app passes to the
component: the demo page (`build/build-site.mjs`) reads it for its labels, and
the KH parts review page (`output/kh-parts-review.html`) for part names.
Nothing in `data/`, `reports/` or `stroke-counts.json` depends on it.

It is a snapshot of Kanji Heatmap's data (jp-misc-data, 2026-12-15), and may
be out of date. Replace it with your own:

```jsonc
{
  "keywords": { "木": "tree", "氵": "water" }, // a part's English name
  "radicals": ["一", "丨"], // shown with an "R" badge
  "components": ["丁", "七"], // shown with a "C" badge (Scott Oglesby's list)
  "soundParts": { "語": "吾" }, // a kanji's sound part, shown with a lime border
}
```

/**
 * Copies what the build needs from Kanji Heatmap's data, which jp-misc-data
 * builds (https://github.com/PikaPikaGems/jp-misc-data). Run it when that
 * data changes, after `pnpm run generate` in its kanji-heatmap-build-2/:
 *
 *   node build/import-kanji-heatmap.mjs path/to/jp-misc-data
 *
 * Writes raw-data/kanji-heatmap/inputs.json:
 *
 *   kanji           { kanji: [strokes, TopoKanji's parts] }, the kanji to build
 *   aliases         { glyph: the glyph that holds its facts } (氵 → ⺡)
 *   radicalStrokes  { radical: strokes }, the radical drawer's counts
 *   keywords        { glyph: keyword }, aliases already followed
 *   soundParts      { kanji: its sound part }, for the demo's lime border
 *   strokeNames     { stroke type: label }, the demo's single-stroke labels
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "raw-data", "kanji-heatmap", "inputs.json");

const jpMiscData = process.argv[2];
if (jpMiscData == null) {
  console.error(
    "usage: node build/import-kanji-heatmap.mjs path/to/jp-misc-data"
  );
  process.exit(1);
}

const BUILD = path.join(jpMiscData, "kanji-heatmap-build-2");
const read = (...parts) =>
  JSON.parse(fs.readFileSync(path.join(BUILD, ...parts), "utf8"));

// The Kanji Heatmap Data release: the kanji, their keywords, stroke counts
// and TopoKanji's parts (kanji_extended fields 1 and 0).
const main = read("raw-data", "kanji-heatmap-data", "kanji_main.json");
const extended = read("raw-data", "kanji-heatmap-data", "kanji_extended.json");
// What jp-misc-data built from it: aliases, the radical drawer, keywords.
const radicals = read("output", "public", "json", "v2", "radicals.json");
const components = read("output", "public", "json", "v2", "components.json");
const kanjiParts = read("output", "public", "json", "v2", "kanji_parts.json");
const strokeNames = read("output", "public", "json", "v2", "stroke_names.json");

const kanji = {};
for (const char of Object.keys(main)) {
  kanji[char] = [Number(extended[char][1]), extended[char][0] ?? []];
}

const radicalStrokes = {};
for (const [strokes, list] of Object.entries(radicals.groupedByStrokeCount)) {
  for (const char of list) radicalStrokes[char] = Number(strokes);
}

// A glyph's keyword: its own, or the first one found following its aliases
// (an alias that reaches a kanji gets the kanji's keyword).
const keywordAt = (glyph) => components[glyph]?.k ?? main[glyph]?.[0];
const keywordOf = (char) => {
  const seen = new Set();
  let current = char;
  while (current != null && !seen.has(current)) {
    if (keywordAt(current) != null) return keywordAt(current);
    seen.add(current);
    current = radicals.aliases[current];
  }
  return undefined;
};
const soundParts = {};
for (const [kanji, [, sound]] of Object.entries(kanjiParts)) {
  if (sound) soundParts[kanji] = sound;
}

const keywords = {};
for (const char of new Set([
  ...Object.keys(main),
  ...Object.keys(components),
  ...Object.keys(radicals.aliases),
])) {
  const keyword = keywordOf(char);
  if (keyword != null) keywords[char] = keyword;
}

// One line per entry, so an update reads as a diff. The kanji keep the
// release's order (the build's results depend on it); the rest are sorted by
// code point.
const byCode = ([a], [b]) => a.codePointAt(0) - b.codePointAt(0);
const section = (name, data, sorted = true) => {
  const entries = Object.entries(data);
  const lines = (sorted ? entries.sort(byCode) : entries).map(
    ([key, value]) => `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`
  );
  return `  ${JSON.stringify(name)}: {\n${lines.join(",\n")}\n  }`;
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(
  OUT,
  `{\n${[
    section("kanji", kanji, false),
    section("aliases", radicals.aliases),
    section("radicalStrokes", radicalStrokes),
    section("keywords", keywords),
    section("soundParts", soundParts),
    section("strokeNames", strokeNames, false),
  ].join(",\n")}\n}\n`
);
console.log(
  `inputs.json: ${Object.keys(kanji).length} kanji, ${Object.keys(radicals.aliases).length} aliases, ${Object.keys(radicalStrokes).length} radicals, ${Object.keys(keywords).length} keywords, ${Object.keys(soundParts).length} sound parts, ${Object.keys(strokeNames).length} stroke names`
);

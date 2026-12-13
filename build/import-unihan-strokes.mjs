/**
 * Copies Unihan's total stroke counts (kTotalStrokes) for the parts our
 * structure sources name, so build/kh-parts.mjs can check lists that use
 * parts with no KanjiVG drawing (䒑, 亍, 壴). Run it only when updating Unihan:
 *
 *   git clone --depth 1 --filter=blob:none --sparse https://github.com/unicode-org/unicodetools
 *   cd unicodetools && git sparse-checkout set --no-cone /unicodetools/data/ucd/dev/Unihan/kTotalStrokes.txt
 *   node build/import-unihan-strokes.mjs path/to/kTotalStrokes.txt
 *
 * Writes raw-data/external/unihan-strokes.json: { char: strokes }.
 * Unihan is under the Unicode License v3 (see raw-data/external/README.md).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RAW_DIR = path.join(ROOT, "raw-data");
const OUT = path.join(RAW_DIR, "external", "unihan-strokes.json");

const file = process.argv[2];
if (file == null) {
  console.error(
    "usage: node build/import-unihan-strokes.mjs path/to/kTotalStrokes.txt"
  );
  process.exit(1);
}

const readRaw = (name) =>
  JSON.parse(fs.readFileSync(path.join(RAW_DIR, name), "utf8"));

// "4E8D\t3" or "3401..3402\t6"; when a line gives two counts, the
// first (the mainland form) is kept, as for every other line.
const strokesOf = new Map();
for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
  if (line.startsWith("#") || line.trim() === "") continue;
  const [range, value] = line.split("\t");
  const [from, to = from] = range
    .split("..")
    .map((u) => parseInt(u.replace("U+", ""), 16));
  const strokes = Number(value.split(" ")[0]);
  for (let code = from; code <= to; code += 1) {
    strokesOf.set(String.fromCodePoint(code), strokes);
  }
}

// Every part a source names, and every element of a KanjiVG tree.
const wanted = new Set();
const addChars = (value) => {
  if (typeof value === "string") {
    for (const ch of value) wanted.add(ch);
  } else if (value != null && typeof value === "object") {
    Object.values(value).forEach(addChars);
  }
};
const inputs = readRaw("kanji-heatmap/inputs.json");
for (const [, topoKanji] of Object.values(inputs.kanji)) addChars(topoKanji);
for (const name of ["hlorenzi", "kanjium", "scott", "yagays", "kanjivg"]) {
  addChars(readRaw(`external/${name}.json`));
}
const kanji = new Set(Object.keys(inputs.kanji));

const out = {};
for (const char of [...wanted].sort(
  (a, b) => a.codePointAt(0) - b.codePointAt(0)
)) {
  // Kanji take their stroke count from Kanji Heatmap's data.
  if (kanji.has(char) || !strokesOf.has(char)) continue;
  out[char] = strokesOf.get(char);
}
const lines = Object.entries(out).map(
  ([char, n]) => `${JSON.stringify(char)}:${n}`
);
fs.writeFileSync(OUT, `{\n${lines.join(",\n")}\n}\n`);
console.log(`unihan-strokes.json: ${lines.length} characters`);

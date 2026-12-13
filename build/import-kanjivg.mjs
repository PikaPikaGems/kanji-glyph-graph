/**
 * Converts KanjiVG's stroke-order SVGs into the compact part trees that
 * build/kh-parts.mjs reads. Run it only when updating KanjiVG:
 *
 *   git clone --depth 1 https://github.com/KanjiVG/kanjivg
 *   node build/import-kanjivg.mjs path/to/kanjivg
 *
 * Writes raw-data/external/kanjivg.json:
 *
 *   { char: node }
 *   node     = [element, part, position, ...children]
 *   element  = KanjiVG's kvg:element, "" when the group has none
 *   part     = 1 when the group is one piece of an element split around
 *              another (KanjiVG's kvg:part), else 0
 *   position = KanjiVG's kvg:position ("left", "top", "nyo"…), else ""
 *   child  = a node, or a stroke: KanjiVG's stroke type ("㇐", "㇕"…)
 *
 * and kanjivg-paths.json, each stroke's drawing (its SVG path, in a 109×109
 * box) in writing order, which build/glyph-graph.mjs reads:
 *
 *   { char: [path, ...] }
 *
 * Only the characters the app can show are kept: every kanji, every part a
 * source names, and every element inside their trees. KanjiVG is CC BY-SA 3.0
 * (see raw-data/external/README.md).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RAW_DIR = path.join(ROOT, "raw-data");
const OUT = path.join(RAW_DIR, "external", "kanjivg.json");
const PATHS_OUT = path.join(RAW_DIR, "external", "kanjivg-paths.json");

const kanjivgDir = process.argv[2];
if (kanjivgDir == null) {
  console.error("usage: node build/import-kanjivg.mjs path/to/kanjivg");
  process.exit(1);
}

const readRaw = (name) =>
  JSON.parse(fs.readFileSync(path.join(RAW_DIR, name), "utf8"));

const fileOf = (char) =>
  path.join(
    kanjivgDir,
    "kanji",
    `${char.codePointAt(0).toString(16).padStart(5, "0")}.svg`
  );

// "㇑a" and "㇀/㇐" (KanjiVG's sub-variants and alternatives) → "㇑", "㇀".
const strokeType = (type) => [...type.split("/")[0]][0] ?? "";

// The attribute itself, not one ending in its name ("d" is not "id").
const attr = (text, name) =>
  text.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1] ?? null;

/**
 * The character's own group as a node, and its strokes' SVG paths in writing
 * order, or null without a KanjiVG file.
 */
const parse = (char) => {
  const file = fileOf(char);
  if (!fs.existsSync(file)) return null;
  const svg = fs.readFileSync(file, "utf8").split("kvg:StrokeNumbers")[0];
  const paths = [];
  const root = ["", 0, ""];
  const stack = [root];
  for (const match of svg.matchAll(/<g ([^>]*)>|<\/g>|<path ([^>]*)\/?>/g)) {
    if (match[0] === "</g>") {
      if (stack.length > 1) stack.pop();
    } else if (match[1] != null) {
      const node = [
        attr(match[1], "kvg:element") ?? "",
        attr(match[1], "kvg:part") == null ? 0 : 1,
        attr(match[1], "kvg:position") ?? "",
      ];
      stack.at(-1).push(node);
      stack.push(node);
    } else {
      stack.at(-1).push(strokeType(attr(match[2], "kvg:type") ?? ""));
      paths.push(attr(match[2], "d") ?? "");
    }
  }
  // Down from the StrokePaths wrapper to the group named after the character.
  let node = root;
  while (
    node.length === 4 &&
    Array.isArray(node[3]) &&
    (node[3][0] === "" || node[3][0] === char)
  ) {
    node = node[3];
  }
  return { node, paths };
};

// Every kanji and every part a source names, then every element in their
// trees, until nothing new turns up.
const { kanji } = readRaw("kanji-heatmap/inputs.json");
const queue = new Set(Object.keys(kanji));
const addChars = (value) => {
  if (typeof value === "string") {
    for (const ch of value) queue.add(ch);
  } else if (value != null && typeof value === "object") {
    Object.values(value).forEach(addChars);
  }
};
for (const [, topoKanji] of Object.values(kanji)) addChars(topoKanji);
for (const name of ["hlorenzi", "kanjium", "scott", "yagays"]) {
  addChars(readRaw(`external/${name}.json`));
}

const out = {};
const pathsOut = {};
const elementsOf = (node) =>
  node
    .slice(3)
    .filter(Array.isArray)
    .flatMap((child) => [child[0], ...elementsOf(child)]);
for (const char of queue) {
  if (char in out) continue;
  const parsed = parse(char);
  if (parsed == null) continue;
  const { node } = parsed;
  out[char] = node;
  pathsOut[char] = parsed.paths;
  for (const element of elementsOf(node)) {
    if (element !== "") queue.add(element);
  }
}

// One line per character, sorted by code point, so an update reads as a diff.
const write = (file, data) => {
  const lines = Object.entries(data)
    .sort(([a], [b]) => a.codePointAt(0) - b.codePointAt(0))
    .map(([char, value]) => `${JSON.stringify(char)}:${JSON.stringify(value)}`);
  fs.writeFileSync(file, `{\n${lines.join(",\n")}\n}\n`);
  console.log(`${path.basename(file)}: ${lines.length} characters`);
};
write(OUT, out);
write(PATHS_OUT, pathsOut);

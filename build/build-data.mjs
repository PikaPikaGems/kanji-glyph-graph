/**
 * Builds the data: every kanji's glyph graph, one file per kanji in data/,
 * plus the KH parts report and its review page.
 *
 *   node build/build-data.mjs
 *
 * Reads raw-data/ (see raw-data/external/README.md and
 * raw-data/kh-parts/README.md). Writes:
 *
 *   data/<code>.json           one kanji's graph, <code> its 5-digit hex
 *                              code point (国 → 056fd.json)
 *   reports/kh-parts.json      KH parts per kanji, one line each
 *   output/kh-parts-review.html  the review page (not committed)
 *
 * A data file is { t, a, b? }:
 *
 *   t  the kanji's stroke types in stroke order, one character per stroke
 *   a  Type I: a part may wrap around other parts (国 = 囗 + 玉)
 *   b  Type II: only strokes written in a row (国 = 冂 + 玉 + 一); left out
 *      when it is the same as a
 *
 * A part is [character, wraps, kids]: character 0 when the part has no name,
 * wraps 1 when it wraps around the part after it (KanjiVG draws it in two
 * pieces). A kid is a part, or a single stroke as its index (0 is the first
 * stroke).
 *
 * Checks printed at the end: the gold set (raw-data/glyph-graph/ours.json
 * "gold", kanji whose top parts we picked by hand) and how often the graph
 * holds the KH parts of kanji whose sources agree.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildKhParts, readKhPartsSources } from "./kh-parts.mjs";
import { renderKhPartsReview } from "./kh-parts-review.mjs";
import { buildGlyphGraph, readGlyphGraphSources } from "./glyph-graph.mjs";
import { makeWritingOrder } from "./kh-order.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RAW_DIR = path.join(ROOT, "raw-data");
const DATA_DIR = path.join(ROOT, "data");
const REPORT_PATH = path.join(ROOT, "reports", "kh-parts.json");
const REVIEW_PATH = path.join(ROOT, "output", "kh-parts-review.html");

const readRaw = (...parts) =>
  JSON.parse(fs.readFileSync(path.join(RAW_DIR, ...parts), "utf8"));

const inputs = readRaw("kanji-heatmap", "inputs.json");
const kanjiList = Object.keys(inputs.kanji);
const strokesOfKanji = (kanji) => inputs.kanji[kanji][0];
const topoKanjiOf = (kanji) => inputs.kanji[kanji]?.[1] ?? [];
const keywordOf = (char) => inputs.keywords[char];

const problems = [];

// ---------------------------------------------------------------------------
// KH parts
// ---------------------------------------------------------------------------

const khSources = readKhPartsSources(RAW_DIR);
const khParts = buildKhParts({
  kanjiList,
  strokesOfKanji,
  topoKanjiOf,
  structureSources: {
    hl: readRaw("external", "hlorenzi.json"),
    ka: readRaw("external", "kanjium.json"),
    sc: readRaw("external", "scott.json"),
    ya: readRaw("external", "yagays.json"),
  },
  aliases: inputs.aliases,
  radicalStrokes: inputs.radicalStrokes,
  keywordOf,
  ...khSources,
});
problems.push(...khParts.problems);
if (khParts.report.needsOverride.length > 0) {
  console.warn(
    `kh-parts: ${khParts.report.needsOverride.length} kanji with 7+ strokes need an override: ${khParts.report.needsOverride.join(" ")}`
  );
}
const failingOverrides = Object.keys(khParts.report.overridesFailingCheck);
if (failingOverrides.length > 0) {
  console.warn(
    `kh-parts: overrides whose strokes don't add up: ${failingOverrides.join(" ")}`
  );
}

// ---------------------------------------------------------------------------
// Glyph graph
// ---------------------------------------------------------------------------

const graphOurs = readRaw("glyph-graph", "ours.json");
const glyphGraph = buildGlyphGraph({
  kanjiList,
  kanjivg: khSources.kanjivg,
  ...readGlyphGraphSources(RAW_DIR),
  kh: khParts.helpers,
  ours: graphOurs,
  keywordOf,
});
glyphGraph.problems.forEach((problem) => console.warn(problem));

const fileOf = (kanji) =>
  `${kanji.codePointAt(0).toString(16).padStart(5, "0")}.json`;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** A graph in the data file's shape (see the top of this file). */
const compact = (kanji, { a, b }) => {
  const types = [];
  const walk = (node) => {
    if (node.k == null) types[node.s[0]] = node.t;
    else node.k.forEach(walk);
  };
  walk(a);
  if ([...types.join("")].length !== types.length) {
    problems.push(`glyph-graph: ${kanji} is missing a stroke or its type`);
  }
  if (types.length !== strokesOfKanji(kanji)) otherCount.push(kanji);
  const encode = (node) =>
    node.k == null
      ? node.s[0]
      : [node.n ?? 0, node.w ? 1 : 0, node.k.map(encode)];
  const out = { t: types.join(""), a: encode(a) };
  if (b != null && !same(a, b)) out.b = encode(b);
  return out;
};

// Kanji KanjiVG draws with another stroke count than Kanji Heatmap's (辻:
// 辶 in 3 strokes, not 4). The graph follows KanjiVG's drawing.
const otherCount = [];

fs.mkdirSync(DATA_DIR, { recursive: true });
const written = new Set();
const dataFiles = {};
for (const [kanji, graph] of Object.entries(glyphGraph.graphs)) {
  const file = fileOf(kanji);
  written.add(file);
  dataFiles[kanji] = compact(kanji, graph);
  fs.writeFileSync(
    path.join(DATA_DIR, file),
    `${JSON.stringify(dataFiles[kanji])}\n`
  );
}
// A kanji no longer built loses its file.
for (const file of fs.readdirSync(DATA_DIR)) {
  if (file.endsWith(".json") && !written.has(file)) {
    fs.rmSync(path.join(DATA_DIR, file));
  }
}
console.log(`data/: ${written.size} kanji`);
if (otherCount.length > 0) {
  console.warn(
    `glyph-graph: ${otherCount.length} kanji drawn with another stroke count than Kanji Heatmap's: ${otherCount.join(" ")}`
  );
}

// ---------------------------------------------------------------------------
// KH parts in writing order, proved on the graph (build/kh-order.mjs)
// ---------------------------------------------------------------------------

{
  const writingOrder = makeWritingOrder({
    graphs: dataFiles,
    kanjivg: khSources.kanjivg,
    ours: khSources.ours,
    canon: khParts.helpers.canon,
    strokes: khParts.helpers.strokes,
  });
  const notProved = [];
  const byStrokeKinds = [];
  const partial = [];
  for (const [kanji, entry] of Object.entries(khParts.report.kanji)) {
    if (entry.parts.length < 2) continue;
    const found = writingOrder(kanji, entry.parts);
    if (found == null) {
      notProved.push(kanji);
      continue;
    }
    if (found.sure === "kinds") byStrokeKinds.push(kanji);
    if (found.sure === "partial") partial.push(kanji);
    entry.parts = found.parts;
  }
  Object.assign(khParts.report, {
    orderNotProved: notProved,
    orderByStrokeKinds: byStrokeKinds,
    orderPartsLeaveStrokesOut: partial,
  });
  console.log(
    `KH parts order: ${notProved.length} kanji the graph can't place, ${byStrokeKinds.length} placed by stroke kinds, ${partial.length} whose parts leave strokes out`
  );
}

// One line per kanji, so a change to the rules shows as a readable diff:
// "場": ["agreement", ["土", "旦", "勿"], "kv"].
{
  const { kanji: perKanji, ...head } = khParts.report;
  const lines = Object.entries(perKanji).map(
    ([kanji, { how, parts, from }]) =>
      `    ${JSON.stringify(kanji)}: ${JSON.stringify([how, parts, from])}`
  );
  const headJson = JSON.stringify(head, null, 2).slice(0, -2);
  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(
    REPORT_PATH,
    `${headJson},\n  "kanji": {\n${lines.join(",\n")}\n  }\n}\n`
  );
}
fs.mkdirSync(path.dirname(REVIEW_PATH), { recursive: true });
fs.writeFileSync(
  REVIEW_PATH,
  renderKhPartsReview({
    report: khParts.report,
    todayOf: topoKanjiOf,
    strokesOf: strokesOfKanji,
    keywordOf,
    notes: readRaw("kh-parts", "review-notes.json").notes,
  })
);

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

// A top part as the gold set writes it: its character, 一 for a horizontal
// stroke, · for any other single stroke, □ for a part with no name.
const topName = (node) =>
  node.k != null ? (node.n ?? "□") : node.t === "㇐" ? "一" : "·";
const gold = Object.entries(graphOurs.gold ?? {}).map(([kanji, want]) => {
  const got = glyphGraph.graphs[kanji]?.a.k?.map(topName) ?? [];
  return same(got, want) ? `${kanji} ✓` : `${kanji} ✗ ${got.join(" ")}`;
});
console.log(`gold: ${gold.join(" | ")}`);

// Kanji whose sources agree on their KH parts: are those parts the graph's
// top parts, or some level of it? Parts KH parts counts as the same
// (raw-data/kh-parts/ours.json "sameParts") match.
{
  const sameParts = khSources.ours.sameParts ?? {};
  const key = (list) =>
    [...new Set(list.map((part) => sameParts[part] ?? part))].sort().join(" ");
  // Every way to read the tree as a list of parts, capped so big trees stay
  // quick. A single stroke is "·"; a part with no name can't stand for itself.
  const readings = (node, depth = 0) => {
    if (node.k == null) return [["·"]];
    let combos = [[]];
    for (const kid of node.k) {
      const options = readings(kid, depth + 1).slice(0, 40);
      const next = [];
      for (const combo of combos) {
        for (const option of options) next.push([...combo, ...option]);
        if (next.length > 400) break;
      }
      combos = next;
    }
    if (depth === 0) return combos;
    return node.n == null ? combos : [[node.n], ...combos];
  };
  let agree = 0;
  let top = 0;
  let anyLevel = 0;
  for (const [kanji, { how, parts }] of Object.entries(khParts.report.kanji)) {
    const graph = glyphGraph.graphs[kanji];
    if (how !== "agreement" || graph == null) continue;
    agree += 1;
    const want = key(parts);
    if (key(graph.a.k.map((kid) => (kid.k ? (kid.n ?? "□") : "·"))) === want)
      top += 1;
    if (readings(graph.a).some((list) => key(list) === want)) anyLevel += 1;
  }
  console.log(
    `KH parts where sources agree: ${agree} kanji | the graph's top parts: ${top} | some level: ${anyLevel} (${((100 * anyLevel) / agree).toFixed(1)}%)`
  );
}

if (problems.length > 0) {
  problems.forEach((problem) => console.error(problem));
  process.exit(1);
}

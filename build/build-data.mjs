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
 *   stroke-counts.json         each kanji's stroke count: KanjiVG's drawing
 *   reports/kh-parts.json      KH parts per kanji, one line each
 *   output/kh-parts-review.html  the review page (not committed)
 *
 * The kanji are the Kanji Heatmap Data release's list
 * (raw-data/external/filtered_kanji.json). Only the review page reads part
 * names, from the demo's example file (demo-data/user-example-inputs.json):
 * no data file depends on them.
 *
 * A data file is { t, a, b? }:
 *
 *   t  the kanji's stroke types in stroke order, one character per stroke
 *   a  Type I: a part may wrap around other parts (国 = 囗 + 玉), fitted
 *      to the KH parts (build/kh-type-i.mjs)
 *   b  Type II: only strokes written in a row (国 = 冂 + 玉 + 一), with the
 *      KH parts written that way; left out when it is the same as a
 *
 * A part is [character, wraps, kids]: character 0 when the part has no name
 * (also a group only one kanji has: build/unname-groups.mjs),
 * wraps 1 when it wraps around the part after it (KanjiVG draws it in two
 * pieces). A kid is a part, or a single stroke as its index (0 is the first
 * stroke).
 *
 * The build fails when a check finds a problem: the strokes of every kanji
 * are each in one part, every part is drawn like its name
 * (build/check-shapes.mjs), every piece earns its place
 * (build/check-pieces.mjs), what the user decided holds
 * (build/check-rulings.mjs), every override is needed
 * (build/check-overrides.mjs), and the gold set (raw-data/glyph-graph/ours.json
 * "gold", kanji whose top parts we picked by hand) is right.
 *
 * With --score it also compares the parts with the ones a scoring would pick
 * (build/score-report.mjs). That changes no file above.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildKhParts, readKhPartsSources } from "./kh-parts.mjs";
import { renderKhPartsReview } from "./kh-parts-review.mjs";
import { mergeInside } from "./merge-inside.mjs";
import { buildGlyphGraph, readGlyphGraphSources } from "./glyph-graph.mjs";
import { makeWritingOrder } from "./kh-order.mjs";
import { fitTypeI, fitTypeII } from "./kh-type-i.mjs";
import { namePartsInside } from "./name-parts-inside.mjs";
import { nameByStrokes } from "./name-by-strokes.mjs";
import { checkShapes, makeShapeFinder } from "./check-shapes.mjs";
import { checkPieces, makePieceJudge } from "./check-pieces.mjs";
import { checkOverrides } from "./check-overrides.mjs";
import { checkRulings } from "./check-rulings.mjs";
import { scoreReport } from "./score-report.mjs";
import { unnameSingleUseGroups } from "./unname-groups.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RAW_DIR = path.join(ROOT, "raw-data");
const DATA_DIR = path.join(ROOT, "data");
const REPORT_PATH = path.join(ROOT, "reports", "kh-parts.json");
const COUNTS_PATH = path.join(ROOT, "stroke-counts.json");
const REVIEW_PATH = path.join(ROOT, "output", "kh-parts-review.html");
const EXAMPLE_INPUTS_PATH = path.join(
  ROOT,
  "demo-data",
  "user-example-inputs.json"
);

const readRaw = (...parts) =>
  JSON.parse(fs.readFileSync(path.join(RAW_DIR, ...parts), "utf8"));

const kanjiList = readRaw("external", "filtered_kanji.json");
const graphSources = readGlyphGraphSources(RAW_DIR);
// The stroke count is KanjiVG's: the drawing the app shows (user,
// 2026-12-15). Every kanji in the list has a KanjiVG drawing.
const strokesOfKanji = (kanji) => graphSources.paths[kanji].length;

const problems = [];

// ---------------------------------------------------------------------------
// KH parts
// ---------------------------------------------------------------------------

const khSources = readKhPartsSources(RAW_DIR);
const khParts = buildKhParts({
  kanjiList,
  strokesOfKanji,
  ...khSources,
});
problems.push(...khParts.problems);
// Every list must add up, unless ours.json says why it can't
// (overrideStrokeExceptions).
const failingOverrides = Object.keys(khParts.report.overridesFailingCheck);
if (failingOverrides.length > 0) {
  problems.push(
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
  ...graphSources,
  kh: khParts.helpers,
  ours: graphOurs,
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
  if (
    [...types.join("")].length !== types.length ||
    types.length !== strokesOfKanji(kanji)
  ) {
    problems.push(`glyph-graph: ${kanji} is missing a stroke or its type`);
  }
  const encode = (node) =>
    node.k == null
      ? node.s[0]
      : [node.n ?? 0, node.w ? 1 : 0, node.k.map(encode)];
  const out = { t: types.join(""), a: encode(a) };
  if (b != null && !same(a, b)) out.b = encode(b);
  return out;
};

// The graph as KanjiVG and the gap filler build it: what the writing order
// below is proved on, before Type I is fitted to the KH parts.
const dataFiles = {};
for (const [kanji, graph] of Object.entries(glyphGraph.graphs)) {
  dataFiles[kanji] = compact(kanji, graph);
}
// ---------------------------------------------------------------------------
// KH parts in writing order, proved on the graph (build/kh-order.mjs)
// ---------------------------------------------------------------------------

{
  const writingOrderWith = (ours) =>
    makeWritingOrder({
      graphs: dataFiles,
      kanjivg: khSources.kanjivg,
      ours,
      canon: khParts.helpers.canon,
      strokes: khParts.helpers.strokes,
    });
  const writingOrder = writingOrderWith(khSources.ours);
  const notProved = [];
  const byStrokeKinds = [];
  const wrongStrokes = [];
  const exceptions = khSources.ours.overrideStrokeExceptions ?? {};
  // Overrides in ours.json's overrideOrder keep the order they are written in.
  const asWritten = new Set([...(khSources.ours.overrideOrder?.kanji ?? "")]);
  // Type I fitted to the KH parts (build/kh-type-i.mjs).
  const typeIOpened = [];
  const typeIIOpened = [];
  const copiesAdded = [];
  const partStrokes = {};
  /** The parts the rules give, with each copy KanjiVG's names don't show. */
  const withCopies = (order, kanji, parts) => {
    const copies = order.withCopies(kanji, parts);
    // 散's top is 一 丨 丨 一 only now, and that run is 龷.
    return copies == null ? parts : khParts.helpers.joinNeighbours(copies);
  };
  /** The parts that have another number of strokes here (立 is 5, never 4). */
  const wrongCounts = (found) =>
    found.parts.filter(
      (part, i) => found.strokes[i].length !== khParts.helpers.strokes(part)
    );
  for (const [kanji, entry] of Object.entries(khParts.report.kanji)) {
    if (entry.parts.length < 2) continue;
    // An override lists its copies itself.
    if (entry.how !== "override") {
      const parts = withCopies(writingOrder, kanji, entry.parts);
      if (parts !== entry.parts) copiesAdded.push(kanji);
      entry.parts = parts;
    }
    const found = writingOrder(kanji, entry.parts);
    if (found == null) {
      notProved.push(kanji);
      continue;
    }
    if (!asWritten.has(kanji)) {
      if (found.sure === "kinds") byStrokeKinds.push(kanji);
      entry.parts = found.parts;
    }
    // Each part has its own number of strokes, unless
    // overrideStrokeExceptions says why not.
    const wrong = wrongCounts(found);
    if (wrong.length > 0 && exceptions[kanji] == null) {
      wrongStrokes.push([kanji, wrong]);
    }
    partStrokes[kanji] = found.strokes;
    const graph = glyphGraph.graphs[kanji];
    const before = structuredClone(graph.a);
    const fitted = fitTypeI(
      graph.a,
      found.parts.map((part, i) => [part, found.strokes[i]])
    );
    // Type II starts from the graph as built, then takes the KH parts that
    // are written in a row.
    graph.b ??= before;
    if (fitted.opened) typeIOpened.push(kanji);
    const fittedII = fitTypeII(
      graph.b,
      found.parts.map((part, i) => [part, found.strokes[i]]),
      graph.a
    );
    if (fittedII.opened) typeIIOpened.push(kanji);
  }
  // Every kanji, not only the overrides: each stroke is in exactly one part,
  // and Type I shows every part (not strictly: a bigger group may be above).
  for (const kanji of notProved) {
    const parts = khParts.report.kanji[kanji].parts.join(" ");
    problems.push(
      `kh-parts: ${kanji}'s strokes can't be given to its parts (${parts}), each stroke to exactly one part: fix the parts, or add partDrawings or partStrokes in raw-data/kh-parts/ours.json`
    );
  }
  for (const [kanji, parts] of wrongStrokes) {
    problems.push(
      `kh-parts: ${kanji} has ${parts.join(" ")} with another number of strokes: fix the parts in raw-data/kh-parts/ours.json`
    );
  }
  const partsOfKanji = Object.fromEntries(
    Object.entries(khParts.report.kanji).map(([k, { parts }]) => [k, parts])
  );
  // 言 is 丶 三 口 where it is inside another kanji (記) too, in both trees.
  const mergedInside = mergeInside({
    graphs: glyphGraph.graphs,
    khParts: partsOfKanji,
    partStrokes,
    names: [...khSources.ours.mergeInside.kanji],
  });
  // 然's 夕* is also 夕* where 然 is inside another kanji (燃), and in Type II.
  const namedInside = namePartsInside({
    graphs: glyphGraph.graphs,
    khParts: partsOfKanji,
    partStrokes,
    names: khSources.ours.namesInside.parts,
  });
  // Two dots are ⺀, not 冫, at every depth and in both trees.
  const redrawn = nameByStrokes({
    graphs: glyphGraph.graphs,
    forms: khSources.ours.formsByStrokes["冫"],
    part: "冫",
  });
  // Two lines in a group with no name are 二 (金 職).
  const namedByStrokes = nameByStrokes({
    graphs: glyphGraph.graphs,
    forms: khSources.ours.unnamedGroupForms.forms,
    part: null,
  });
  const shapesIn = makeShapeFinder({
    khParts: partsOfKanji,
    partStrokes,
    paths: graphSources.paths,
    typesOf: (kanji) => dataFiles[kanji] && [...dataFiles[kanji].t],
    strokeKind: khParts.helpers.strokeKind,
    displayAs: khSources.ours.displayAs,
    kanjivg: khSources.kanjivg,
  });
  const judgePieces = makePieceJudge({
    kanjiList,
    soundPartOf: readRaw("external", "sound-parts.json").soundPartOf,
    graphs: glyphGraph.graphs,
    shownAs: khParts.helpers.shownAs,
    strokesOf: khParts.helpers.strokes,
  });
  const shapeExceptions = readRaw("kh-parts", "shape-exceptions.json");
  problems.push(
    ...checkShapes({
      khParts: partsOfKanji,
      partStrokes,
      shapesIn,
      exceptions: shapeExceptions,
    }),
    ...checkPieces({
      khParts: partsOfKanji,
      judgePieces,
      exceptions: khSources.ours.pieceExceptions.parts,
    })
  );
  const { rulings } = readRaw("kh-parts", "rulings.json");
  const ruled = checkRulings({ rulings, khParts: partsOfKanji });
  problems.push(...ruled.problems);
  console.log(
    `rulings: ${rulings.length}, on ${ruled.ruled.size} kanji, checked`
  );
  const { ours } = khSources;
  const isRule = ([kanji]) => ours.overrides[kanji] == null;
  const rulesOnly = {
    ...ours,
    overrides: {},
    overrideOrder: {},
    partStrokes: {
      kanji: Object.fromEntries(
        Object.entries(ours.partStrokes.kanji).filter(isRule)
      ),
    },
  };
  const withoutOverrides = buildKhParts({
    kanjiList,
    strokesOfKanji,
    ...khSources,
    ours: rulesOnly,
  });
  const orderByRules = writingOrderWith(rulesOnly);
  const overridden = checkOverrides({
    kanjiList: Object.keys(ours.overrides),
    ruled: ruled.ruled,
    khParts: partsOfKanji,
    partStrokes,
    rulesGive: (kanji) => {
      const parts = withCopies(
        orderByRules,
        kanji,
        withoutOverrides.partsOf[kanji]
      );
      const found = parts.length < 2 ? null : orderByRules(kanji, parts);
      return found == null || wrongCounts(found).length > 0
        ? { parts, strokes: null }
        : found;
    },
    shapesIn,
    shapeExceptions,
    judgePieces,
  });
  problems.push(...overridden.problems);
  for (const [why, kanji] of Object.entries(overridden.reasons)) {
    console.log(`overrides kept, ${why}: ${[...kanji].length} ${kanji}`);
  }
  // Beside the rules, and only when asked: it changes no kanji.
  if (process.argv.includes("--score")) {
    scoreReport({
      root: ROOT,
      learn: process.argv.includes("--learn"),
      khParts: partsOfKanji,
      partStrokes,
      how: Object.fromEntries(
        Object.entries(khParts.report.kanji).map(([k, { how }]) => [k, how])
      ),
      ruled: ruled.ruled,
      rulings,
      types: Object.fromEntries(
        Object.entries(dataFiles).map(([kanji, { t }]) => [kanji, t])
      ),
      paths: graphSources.paths,
      kanjivg: khSources.kanjivg,
      helpers: khParts.helpers,
      ours,
      keptApart: shapeExceptions.apart,
      soundPartOf: readRaw("external", "sound-parts.json").soundPartOf,
    });
  }
  // A group only one kanji has keeps its place, not its name.
  const unnamedGroups = unnameSingleUseGroups({
    graphs: glyphGraph.graphs,
    kanjiList,
    khParts: partsOfKanji,
    partStrokes,
  });
  Object.assign(khParts.report, {
    orderNotProved: notProved,
    orderByStrokeKinds: byStrokeKinds,
    typeIOpenedGroups: typeIOpened,
    typeIIOpenedGroups: typeIIOpened,
    overridesKept: overridden.reasons,
    unnamedGroups,
  });
  console.log(`Copies added: ${copiesAdded.join(" ")}`);
  console.log(`Type I: ${typeIOpened.length} kanji with a graph group opened`);
  console.log(
    `Merged wherever they are drawn: ${Object.entries(mergedInside)
      .map(([name, list]) => `${name} ${list.length}`)
      .join(", ")}`
  );
  console.log(`Parts named inside another kanji: ${namedInside.join(", ")}`);
  console.log(`Parts named by how they are drawn: ${redrawn.join(", ")}`);
  console.log(`Groups given a name: ${namedByStrokes.join(", ")}`);
  console.log(
    `Groups left without a name (only one kanji has them): ${unnamedGroups.length}`
  );
  console.log(
    `KH parts order: ${notProved.length} kanji whose strokes don't fit their parts, ${byStrokeKinds.length} placed by stroke kinds`
  );
}

// ---------------------------------------------------------------------------
// Data files: the graph, with Type I fitted to the KH parts
// ---------------------------------------------------------------------------

fs.mkdirSync(DATA_DIR, { recursive: true });
const written = new Set();
for (const [kanji, graph] of Object.entries(glyphGraph.graphs)) {
  const file = fileOf(kanji);
  written.add(file);
  fs.writeFileSync(
    path.join(DATA_DIR, file),
    `${JSON.stringify(compact(kanji, graph))}\n`
  );
}
// A kanji no longer built loses its file.
for (const file of fs.readdirSync(DATA_DIR)) {
  if (file.endsWith(".json") && !written.has(file)) {
    fs.rmSync(path.join(DATA_DIR, file));
  }
}
console.log(`data/: ${written.size} kanji`);

// { kanji: strokes }, in the list's order, one line per kanji.
fs.writeFileSync(
  COUNTS_PATH,
  `{\n${kanjiList
    .map((kanji) => `  ${JSON.stringify(kanji)}: ${strokesOfKanji(kanji)}`)
    .join(",\n")}\n}\n`
);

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

{
  const { keywords } = JSON.parse(fs.readFileSync(EXAMPLE_INPUTS_PATH, "utf8"));
  fs.mkdirSync(path.dirname(REVIEW_PATH), { recursive: true });
  fs.writeFileSync(
    REVIEW_PATH,
    renderKhPartsReview({
      report: khParts.report,
      strokesOf: strokesOfKanji,
      keywordOf: (char) => keywords[char],
      notes: readRaw("kh-parts", "review-notes.json").notes,
    })
  );
}

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

// A top part as the gold set writes it: its character, 一 for a horizontal
// stroke, · for any other single stroke, □ for a part with no name.
const topName = (node) =>
  node.k != null ? (node.n ?? "□") : node.t === "㇐" ? "一" : "·";
const gold = Object.entries(graphOurs.gold ?? {});
for (const [kanji, want] of gold) {
  const got = glyphGraph.graphs[kanji]?.a.k?.map(topName) ?? [];
  if (same(got, want)) continue;
  problems.push(
    `glyph-graph: ${kanji} should be ${want.join(" ")} ("gold" in raw-data/glyph-graph/ours.json), but it is ${got.join(" ")}`
  );
}
console.log(`gold: ${gold.length} kanji checked`);

if (problems.length > 0) {
  problems.forEach((problem) => console.error(problem));
  process.exit(1);
}

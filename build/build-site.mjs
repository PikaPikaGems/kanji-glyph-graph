/**
 * Builds the demo site in site/ (not committed), which GitHub Pages serves
 * (.github/workflows/pages.yml):
 *
 *   node build/build-site.mjs
 *
 * The page (demo/) uses the package the way an app would: it loads a kanji's
 * data file and its KanjiVG SVG, then calls graphFromData, strokesFromSvg
 * and render. Writes:
 *
 *   index.html, demo.css, demo.js   the page (demo/)
 *   core/, dom/, style.css          the package
 *   data/<code>.json                the data, as built
 *   svg/<code>.svg                  each kanji's strokes, from KanjiVG
 *   demo.json                       the page's own labels and lists (below)
 *
 * The labels come from demo-data/user-example-inputs.json, an example of
 * what an app passes in (see demo-data/README.md).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { codeOf, graphFromData } from "../core/index.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = path.join(ROOT, "site");
const readRaw = (...parts) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, "raw-data", ...parts), "utf8"));

fs.rmSync(SITE, { recursive: true, force: true });
fs.mkdirSync(path.join(SITE, "svg"), { recursive: true });
for (const file of fs.readdirSync(path.join(ROOT, "demo"))) {
  fs.copyFileSync(path.join(ROOT, "demo", file), path.join(SITE, file));
}
for (const dir of ["core", "dom", "data"]) {
  fs.cpSync(path.join(ROOT, dir), path.join(SITE, dir), { recursive: true });
}
fs.copyFileSync(path.join(ROOT, "style.css"), path.join(SITE, "style.css"));

const example = JSON.parse(
  fs.readFileSync(
    path.join(ROOT, "demo-data", "user-example-inputs.json"),
    "utf8"
  )
);
const paths = readRaw("external", "kanjivg-paths.json");

// The kanji in data/, in the Kanji Heatmap Data release's order.
const kanjiList = readRaw("external", "filtered_kanji.json").filter((kanji) =>
  fs.existsSync(path.join(ROOT, "data", `${codeOf(kanji)}.json`))
);
const isKanji = new Set(kanjiList);

// Only the strokes are kept from KanjiVG's file, with its credit.
for (const kanji of kanjiList) {
  const strokes = paths[kanji].map((d) => `<path d="${d}"/>`).join("\n");
  fs.writeFileSync(
    path.join(SITE, "svg", `${codeOf(kanji)}.svg`),
    `<?xml version="1.0" encoding="UTF-8"?>
<!-- ${kanji}: KanjiVG (https://kanjivg.tagaini.net) by Ulrich Apel, CC BY-SA 3.0. Only the strokes are kept. -->
<svg xmlns="http://www.w3.org/2000/svg" width="109" height="109" viewBox="0 0 109 109">
<g style="fill:none;stroke:#000;stroke-width:3;stroke-linecap:round;stroke-linejoin:round">
${strokes}
</g>
</svg>
`
  );
}

// Every character the page names (the kanji, their named parts and stroke
// types), and the first kanji that has each part that is not a kanji
// (冏 → 商), so the page can show it there.
const names = new Set(kanjiList);
const hostOf = {};
for (const kanji of kanjiList) {
  const data = JSON.parse(
    fs.readFileSync(path.join(ROOT, "data", `${codeOf(kanji)}.json`), "utf8")
  );
  const { typeI, typeII } = graphFromData(kanji, data);
  const walk = (node, inTypeI) => {
    if (node == null) return;
    if (node.t != null) names.add(node.t);
    if (node.n != null) {
      names.add(node.n);
      if (inTypeI && node.n !== kanji && !isKanji.has(node.n))
        hostOf[node.n] ??= kanji;
    }
    node.k?.forEach((kid) => walk(kid, inTypeI));
  };
  walk(typeI, true);
  walk(typeII, false);
}

// "krc": a kanji, a radical, a component (the example's lists). The page
// shows them as "K R C" under a part's badge.
const radicals = new Set(example.radicals);
const components = new Set(example.components);
const keywords = {};
const partTypes = {};
for (const name of names) {
  if (example.keywords[name]) keywords[name] = example.keywords[name];
  const types = `${isKanji.has(name) ? "k" : ""}${
    radicals.has(name) ? "r" : ""
  }${components.has(name) ? "c" : ""}`;
  if (types) partTypes[name] = types;
}
const soundParts = Object.fromEntries(
  kanjiList
    .filter((kanji) => example.soundParts[kanji])
    .map((kanji) => [kanji, example.soundParts[kanji]])
);

fs.writeFileSync(
  path.join(SITE, "demo.json"),
  `${JSON.stringify({ kanji: kanjiList, hostOf, keywords, partTypes, soundParts })}\n`
);
console.log(`site/: ${kanjiList.length} kanji`);

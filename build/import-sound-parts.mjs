/**
 * Copies each kanji's sound part (語 → 五), so build/parts-stats.mjs can count
 * them. Sound parts are chosen in jp-misc-data
 * (kanji-heatmap-build-2/raw-data/sound-parts/README.md), which reads this
 * repo's KH parts; Kanji Heatmap ships the result. Run it again when they
 * change, with the kanji-heatmap commit to copy from:
 *
 *   node build/import-sound-parts.mjs <commit>
 *
 * Writes raw-data/external/sound-parts.json: { kanji: sound part }, only the
 * kanji that have one. A kanji at the head of its family is its own sound
 * part (五 → 五).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "raw-data", "external", "sound-parts.json");

const commit = process.argv[2];
if (!/^[0-9a-f]{40}$/.test(commit ?? "")) {
  console.error(
    "usage: node build/import-sound-parts.mjs <full kanji-heatmap commit>"
  );
  process.exit(1);
}

const source = `https://raw.githubusercontent.com/PikaPikaGems/kanji-heatmap/${commit}/public/json/v2/kanji_parts.json`;
const response = await fetch(source);
if (!response.ok) {
  console.error(`${source}: HTTP ${response.status}`);
  process.exit(1);
}
// { kanji: [KH parts, sound part or ""] }
const kanjiParts = await response.json();
const soundPartOf = Object.fromEntries(
  Object.entries(kanjiParts)
    .filter(([, [, soundPart]]) => soundPart)
    .map(([kanji, [, soundPart]]) => [kanji, soundPart])
);

fs.writeFileSync(OUT, `${JSON.stringify({ source, soundPartOf }, null, 2)}\n`);
console.log(
  `sound-parts.json: ${Object.keys(soundPartOf).length} kanji, ${new Set(Object.values(soundPartOf)).size} sound parts`
);

/**
 * Dry run: what would change if some parts were listed wherever they are
 * drawn? Changes nothing; prints a report.
 *
 *   node build/parts-dry-run.mjs 屮 㐄 冋 夌 釆 屰
 *
 * For each kanji whose glyph graph draws the part (a node with that name,
 * Type I or II) without listing it, the KH parts' strokes come from the
 * writing-order matcher (build/kh-order.mjs), and the kanji is:
 *
 * - "inside one part": the part is drawn inside one listed part (純 lists
 *   屯, which has 屮): nothing changes, the part already shows one level down.
 * - "swap": the listed parts inside the part's strokes cover them exactly:
 *   they are replaced by the part (逆's ⺍ 二 ... → 屰).
 * - "cut": a listed part is only partly inside the part: it needs a hand
 *   decision, so it is only shown.
 * - "can't place": the matcher can't find the parts' strokes.
 *
 * Then the stats before and after the swaps: parts per kanji, each part's
 * uses, and parts that would be used by 0 or 1 kanji.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildKhParts, readKhPartsSources } from "./kh-parts.mjs";
import { readGlyphGraphSources } from "./glyph-graph.mjs";
import { makeWritingOrder } from "./kh-order.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RAW_DIR = path.join(ROOT, "raw-data");
const readJson = (...parts) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, ...parts), "utf8"));

const candidates = process.argv.slice(2);
if (candidates.length === 0) {
  console.error("Name the parts: node build/parts-dry-run.mjs 屮 㐄");
  process.exit(1);
}

const kanjiList = readJson("raw-data", "external", "filtered_kanji.json");
const shipped = new Set(kanjiList);
const graphSources = readGlyphGraphSources(RAW_DIR);
const khSources = readKhPartsSources(RAW_DIR);
const { helpers } = buildKhParts({
  kanjiList,
  strokesOfKanji: (kanji) => graphSources.paths[kanji].length,
  ...khSources,
});
const lists = Object.fromEntries(
  Object.entries(readJson("reports", "kh-parts.json").kanji).map(
    ([kanji, [, parts]]) => [kanji, parts]
  )
);
const codeOf = (kanji) => kanji.codePointAt(0).toString(16).padStart(5, "0");
const graphs = Object.fromEntries(
  kanjiList.map((kanji) => [kanji, readJson("data", `${codeOf(kanji)}.json`)])
);
const writingOrder = makeWritingOrder({
  graphs,
  kanjivg: khSources.kanjivg,
  ours: khSources.ours,
  canon: helpers.canon,
  strokes: helpers.strokes,
});

/** Data file node → its strokes. */
const strokesOf = (node) =>
  typeof node === "number"
    ? [node]
    : node[2].flatMap(strokesOf).sort((a, b) => a - b);
/** The strokes of the first node named `part` in Type I or II, or null. */
const drawnAt = (kanji, part) => {
  let found = null;
  const walk = (node) => {
    if (found != null || typeof node === "number") return;
    if (node[0] === part) found = strokesOf(node);
    else node[2].forEach(walk);
  };
  walk(graphs[kanji].a);
  if (graphs[kanji].b != null) walk(graphs[kanji].b);
  return found;
};

// ---- The swaps --------------------------------------------------------
const after = structuredClone(lists);
const outcomes = {};
for (const part of candidates) {
  const rows = { swap: [], inside: [], cut: [], unplaced: [] };
  outcomes[part] = rows;
  for (const kanji of kanjiList) {
    const parts = lists[kanji];
    if (kanji === part || parts.includes(part)) continue;
    const at = drawnAt(kanji, part);
    if (at == null) continue;
    const mine = new Set(at);
    const found = parts.length < 2 ? null : writingOrder(kanji, parts);
    if (found == null) {
      rows.unplaced.push({ kanji, parts });
      continue;
    }
    const sets = found.strokes;
    const inside = sets.map((set) => set.every((s) => mine.has(s)));
    const partly = sets.map(
      (set, i) => !inside[i] && set.some((s) => mine.has(s))
    );
    const holder = sets.findIndex((set) => at.every((s) => set.includes(s)));
    if (holder !== -1 && !inside[holder]) {
      rows.inside.push({
        kanji,
        parts: found.parts,
        holder: found.parts[holder],
      });
      continue;
    }
    if (partly.some(Boolean)) {
      rows.cut.push({
        kanji,
        parts: found.parts,
        cut: found.parts.filter((_, i) => partly[i]),
      });
      continue;
    }
    const covered = new Set(sets.filter((_, i) => inside[i]).flat());
    if (at.some((s) => !covered.has(s))) {
      rows.cut.push({
        kanji,
        parts: found.parts,
        cut: ["(strokes left over)"],
      });
      continue;
    }
    const first = inside.indexOf(true);
    const next = found.parts.flatMap((p, i) =>
      i === first ? [part] : inside[i] ? [] : [p]
    );
    rows.swap.push({ kanji, parts: found.parts, next });
    after[kanji] = next;
  }
}

// ---- Stats ------------------------------------------------------------
const uses = (all) => {
  const count = new Map();
  for (const parts of Object.values(all)) {
    for (const p of new Set(parts)) count.set(p, (count.get(p) ?? 0) + 1);
  }
  return count;
};
const bins = (all) => {
  const out = { 1: 0, 2: 0, 3: 0, 4: 0, "5+": 0 };
  for (const kanji of kanjiList) {
    const n = new Set(all[kanji]).size;
    out[n >= 5 ? "5+" : n] += 1;
  }
  return out;
};
const usesBefore = uses(lists);
const usesAfter = uses(after);
const nonKanji = (count) => [...count.keys()].filter((p) => !shipped.has(p));
const singleUse = (count) => nonKanji(count).filter((p) => count.get(p) === 1);

const out = [];
const line = (text = "") => out.push(text);
line(`# Dry run: listing ${candidates.join(" ")} where they are drawn`);
line();
line("Nothing is changed. Kanji the graph draws the part in, by outcome:");
line();
line(
  "| Part | Uses now | Swap | Inside one part | Cut | Can't place | Uses after |"
);
line("| --- | --- | --- | --- | --- | --- | --- |");
for (const part of candidates) {
  const r = outcomes[part];
  line(
    `| ${part} | ${usesBefore.get(part) ?? 0} | ${r.swap.length} | ${r.inside.length} | ${r.cut.length} | ${r.unplaced.length} | ${usesAfter.get(part) ?? 0} |`
  );
}
line();
for (const part of candidates) {
  const r = outcomes[part];
  line(`## ${part}`);
  line();
  r.swap.forEach(({ kanji, parts, next }) =>
    line(`- swap ${kanji}: ${parts.join(" ")} → ${next.join(" ")}`)
  );
  r.inside.forEach(({ kanji, parts, holder }) =>
    line(`- no change ${kanji}: ${parts.join(" ")} (inside ${holder})`)
  );
  r.cut.forEach(({ kanji, parts, cut }) =>
    line(
      `- cut ${kanji}: ${parts.join(" ")} (${cut.join(" ")} only partly inside)`
    )
  );
  r.unplaced.forEach(({ kanji, parts }) =>
    line(`- can't place ${kanji}: ${parts.join(" ")}`)
  );
  line();
}
line("## Stats before → after the swaps");
line();
const b = bins(lists);
const a = bins(after);
line("| Distinct parts | Kanji before | Kanji after |");
line("| --- | --- | --- |");
for (const key of Object.keys(b)) line(`| ${key} | ${b[key]} | ${a[key]} |`);
line();
const changed = new Set(
  Object.values(outcomes).flatMap((r) => r.swap.flatMap((s) => s.parts))
);
const lost = [...changed].filter(
  (p) => (usesAfter.get(p) ?? 0) < (usesBefore.get(p) ?? 0)
);
line(`- KH parts in use: ${usesBefore.size} → ${usesAfter.size}`);
line(
  `- Non-kanji parts used by 1 kanji: ${singleUse(usesBefore).length} → ${singleUse(usesAfter).length}`
);
line(
  `- Parts that lose uses: ${lost.map((p) => `${p} ${usesBefore.get(p)}→${usesAfter.get(p) ?? 0}`).join(" · ") || "none"}`
);
console.log(out.join("\n"));

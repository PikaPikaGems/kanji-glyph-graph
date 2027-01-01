/**
 * `pnpm run score`: splits every kanji by score (build/score-parts.mjs) and
 * compares the result with today's parts. It changes no kanji. It writes, both
 * not committed:
 *
 * - output/score.json: each kanji the scoring would split another way, with
 *   how much cheaper that is;
 * - output/score-review.html: the same, drawn: today's parts beside the
 *   scoring's, each part in its own colour.
 *
 * `pnpm run score:learn` also learns the weights again
 * (raw-data/kh-parts/score-weights.json) and tests them: the kanji are dealt
 * into FOLDS groups, and each group is split with weights learned from the
 * others, so no kanji is judged by weights that saw it.
 */

import fs from "node:fs";
import path from "node:path";
import { makeCandidates } from "./score-candidates.mjs";
import { learnWeights, makeScorer, sameParts } from "./score-parts.mjs";

const FOLDS = 5;

const words = (text) => (text ?? "").split(" ").filter(Boolean);

/**
 * { kept, banned }: the pieces that may be a part, because they are one today
 * (build/check-pieces.mjs passed them) or the user said so, and the ones that
 * may not. The newest ruling wins.
 */
const decidedPieces = ({ rulings, ours, shownAs, khParts }) => {
  const kept = new Set(Object.values(khParts).flat());
  const banned = new Set(Object.keys(ours.splitPieces.pieces).map(shownAs));
  for (const { areParts, notParts } of rulings) {
    for (const part of words(areParts)) {
      kept.add(part);
      banned.delete(part);
    }
    for (const part of words(notParts)) {
      kept.delete(part);
      banned.add(part);
    }
  }
  return { kept, banned };
};

const inWritingOrder = (parts) =>
  [...parts].sort((a, b) => a.strokes[0] - b.strokes[0]);

const COLOURS = [
  "#d62728",
  "#1f77b4",
  "#2ca02c",
  "#ff7f0e",
  "#9467bd",
  "#8c564b",
  "#e377c2",
  "#17becf",
  "#bcbd22",
  "#555",
];
const colour = (i) => COLOURS[i % COLOURS.length];

const drawn = (paths, parts, sets) => {
  const lines = (sets ?? [paths.map((_, s) => s)]).flatMap((set, i) =>
    set.map((s) => `<path d="${paths[s]}" stroke="${colour(i)}"/>`)
  );
  const names = parts.map(
    (part, i) => `<b style="color:${colour(i)}">${part}</b>`
  );
  return `<figure><svg viewBox="0 0 109 109">${lines.join("")}</svg><figcaption>${names.join(" ")}</figcaption></figure>`;
};

const page = (groups, paths) => `<!doctype html>
<html lang="en">
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width" />
<title>Parts by score</title>
<style>
  body { font: 16px system-ui, sans-serif; margin: 16px; }
  section { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
  article { border: 1px solid #ccc; border-radius: 8px; padding: 8px; }
  article > div { display: flex; }
  figure { flex: 1; margin: 0; text-align: center; }
  figcaption { font-size: 20px; }
  svg { width: 120px; fill: none; stroke-width: 4; stroke-linecap: round; }
  small { color: #666; }
</style>
<h1>Parts by score</h1>
<p>Left: today's parts. Right: the scoring's. Nothing here has changed a kanji.</p>
${groups
  .map(
    ([title, list]) => `<h2>${title}: ${list.length}</h2>
<section>
${list
  .map(
    ({ kanji, now, sets, score, strokes, cheaper }) =>
      `<article><small>${kanji} · ${cheaper == null ? "today's parts can't be scored" : `cheaper by ${cheaper}`}</small><div>${drawn(paths[kanji], now, sets)}${drawn(paths[kanji], score, strokes)}</div></article>`
  )
  .join("\n")}
</section>`
  )
  .join("\n")}
</html>
`;

/**
 * @param {object} input  what build/build-data.mjs has once its checks are done
 */
export const scoreReport = ({
  root,
  learn,
  khParts,
  partStrokes,
  how,
  ruled,
  rulings,
  types,
  paths,
  kanjivg,
  helpers,
  ours,
  keptApart,
  soundPartOf,
}) => {
  const weightsPath = path.join(
    root,
    "raw-data",
    "kh-parts",
    "score-weights.json"
  );
  const { kept, banned } = decidedPieces({
    rulings,
    ours,
    shownAs: helpers.shownAs,
    khParts,
  });
  const scorer = makeScorer({
    khParts,
    partStrokes,
    types,
    candidatesOf: makeCandidates({
      khParts,
      partStrokes,
      paths,
      types,
      kanjivg,
      helpers,
      banned,
    }),
    shownAs: helpers.shownAs,
    soundParts: new Set(Object.values(soundPartOf)),
    keptPieces: kept,
    keptApart,
  });

  const kanjiList = Object.keys(khParts);
  const groups = {
    "The rules decide": kanjiList.filter(
      (kanji) => how[kanji] !== "override" && !ruled.has(kanji)
    ),
    "The user decided": kanjiList.filter((kanji) => ruled.has(kanji)),
    "Written by hand, nobody decided": kanjiList.filter(
      (kanji) => how[kanji] === "override" && !ruled.has(kanji)
    ),
  };
  const agrees = (kanji, [{ parts }]) =>
    sameParts(
      parts.map(({ part }) => part),
      khParts[kanji]
    );
  const matches = (title, right) => {
    const all = groups[title].length;
    return `${title}: ${right} of ${all} the same (${((100 * right) / all).toFixed(1)}%)`;
  };

  if (learn) {
    const known = [...groups["The rules decide"], ...ruled];
    const fold = new Map(known.map((kanji, i) => [kanji, i % FOLDS]));
    const right = new Set();
    for (let f = 0; f < FOLDS; f++) {
      const weights = learnWeights(
        scorer,
        known.filter((kanji) => fold.get(kanji) !== f),
        khParts
      );
      for (const kanji of known) {
        if (fold.get(kanji) !== f) continue;
        if (agrees(kanji, scorer.split(kanji, weights))) right.add(kanji);
      }
    }
    console.log("score, by weights that never saw the kanji:");
    for (const title of ["The rules decide", "The user decided"]) {
      const count = groups[title].filter((kanji) => right.has(kanji)).length;
      console.log(`  ${matches(title, count)}`);
    }
    fs.writeFileSync(
      weightsPath,
      `${JSON.stringify(
        {
          why: "How much each reason counts in build/score-parts.mjs (COSTS says what each one is). Learned by `pnpm run score:learn`, never set by hand.",
          weights: learnWeights(scorer, known, khParts),
        },
        null,
        2
      )}\n`
    );
  }

  const { weights } = JSON.parse(fs.readFileSync(weightsPath, "utf8"));
  const shown = [];
  const report = {};
  console.log("score, with the weights in score-weights.json:");
  for (const [title, list] of Object.entries(groups)) {
    const other = [];
    for (const kanji of list) {
      const best = scorer.split(kanji, weights);
      if (agrees(kanji, best)) continue;
      const now = scorer.today(kanji);
      const cost =
        now &&
        now.reduce((sum, one) => sum + scorer.costOf(one, weights), 0) +
          Math.max(0, now.length - 3) * weights.overThree;
      const parts = inWritingOrder(best[0].parts);
      other.push({
        kanji,
        now: khParts[kanji],
        sets: partStrokes[kanji],
        score: parts.map(({ part }) => part),
        strokes: parts.map(({ strokes }) => strokes),
        cheaper: now && Number((cost - best[0].cost).toFixed(2)),
      });
    }
    console.log(`  ${matches(title, list.length - other.length)}`);
    other.sort((a, b) => (b.cheaper ?? -1) - (a.cheaper ?? -1));
    shown.push([title, other]);
    report[title] = Object.fromEntries(
      other.map(({ kanji, now, score, cheaper }) => [
        kanji,
        { now: now.join(" "), score: score.join(" "), cheaper },
      ])
    );
  }
  const output = path.join(root, "output");
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(
    path.join(output, "score.json"),
    `${JSON.stringify(report, null, 2)}\n`
  );
  fs.writeFileSync(path.join(output, "score-review.html"), page(shown, paths));
};

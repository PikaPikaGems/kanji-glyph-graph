/**
 * Merges a kanji's loose strokes into its KH parts wherever it is drawn: 言 is
 * 丶 三 口, so 言 in 記 is too, not 丶 一 一 一 口.
 *
 * build/kh-type-i.mjs fits a kanji's Type I to its own parts only (記 to 言
 * 己). This fits each group named after a kanji in ours.json's `mergeInside`
 * to that kanji's parts, the same way, in both trees. Type II only has groups
 * whose strokes are written in a row, so there only such parts are merged
 * (三 is strokes 2-4 of 言); the kanji's own Type II is fitted too.
 */

import { fitTypeI } from "./kh-type-i.mjs";

const inARow = (strokes) =>
  strokes.every((s, i) => i === 0 || s === strokes[i - 1] + 1);

/**
 * @param {Record<string, { a: object, b?: object }>} graphs  each kanji's
 *        Type I and Type II trees (changed)
 * @param {Record<string, string[]>} khParts  each kanji's KH parts
 * @param {Record<string, number[][]>} partStrokes  the strokes of each of them
 * @param {string[]} names  the kanji whose parts are merged
 * @returns {Record<string, string[]>} { 言: [言, 記, 話, …] }, the kanji fitted
 */
export const mergeInside = ({ graphs, khParts, partStrokes, names }) => {
  const merged = Object.fromEntries(names.map((name) => [name, new Set()]));
  for (const [kanji, { a, b }] of Object.entries(graphs)) {
    const visit = (node, name, keep) => {
      if (node.k == null) return;
      if (names.includes(name)) {
        const own = partStrokes[name];
        const strokes = [...node.s].sort((x, y) => x - y);
        // Drawn with another number of strokes here: its parts don't match.
        if (own.flat().length === strokes.length) {
          const parts = khParts[name].map((part, i) => [
            part,
            own[i].map((stroke) => strokes[stroke]),
          ]);
          fitTypeI(
            node,
            parts.filter(([, here]) => keep(here))
          );
          merged[name].add(kanji);
        }
      }
      for (const kid of node.k) visit(kid, kid.n, keep);
    };
    visit(a, kanji, () => true);
    if (b != null) visit(b, kanji, inARow);
  }
  return Object.fromEntries(
    Object.entries(merged).map(([name, set]) => [name, [...set]])
  );
};

/**
 * Merges the loose strokes of a kanji inside another one the way its own KH
 * parts do: 言 is 丶 三 口, so 言 in 記 is too, not 丶 一 一 一 口.
 *
 * build/kh-type-i.mjs fits a kanji's Type I to its own parts only (記 to 言
 * 己). This fits each group named after a kanji in ours.json's `mergeInside`
 * to that kanji's parts, the same way. Type II is not changed: it stays in
 * stroke order.
 */

import { fitTypeI } from "./kh-type-i.mjs";

/**
 * @param {Record<string, { a: object }>} graphs  each kanji's trees (Type I,
 *        `a`, is changed)
 * @param {Record<string, string[]>} khParts  each kanji's KH parts
 * @param {Record<string, number[][]>} partStrokes  the strokes of each of them
 * @param {string[]} names  the kanji whose parts are merged inside others
 * @returns {Record<string, string[]>} { 言: [記, 話, …] }, the kanji fitted
 */
export const mergeInside = ({ graphs, khParts, partStrokes, names }) => {
  const merged = Object.fromEntries(names.map((name) => [name, []]));
  for (const [kanji, { a }] of Object.entries(graphs)) {
    const visit = (node) => {
      for (const kid of node.k ?? []) {
        if (kid.k != null && names.includes(kid.n)) {
          const own = partStrokes[kid.n];
          const strokes = [...kid.s].sort((x, y) => x - y);
          // Drawn with another number of strokes here: its parts don't match.
          if (own.flat().length === strokes.length) {
            fitTypeI(
              kid,
              khParts[kid.n].map((part, i) => [
                part,
                own[i].map((stroke) => strokes[stroke]),
              ])
            );
            merged[kid.n].push(kanji);
          }
        }
        visit(kid);
      }
    };
    visit(a);
  }
  return merged;
};

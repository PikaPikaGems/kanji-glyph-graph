/**
 * Gives a part its KH name wherever its kanji is drawn: 夕* is a part of 然,
 * so the same strokes are 夕* where 然 is inside 燃 too, not 月 as KanjiVG
 * names them.
 *
 * Type I is fitted to each kanji's own parts (build/kh-type-i.mjs), so the
 * parts of a kanji inside it keep the names the graph gives. Type II keeps
 * the graph's names everywhere. This changes names only, in both trees: a
 * group must already have exactly the part's strokes, so no group is added,
 * opened or moved.
 *
 * Only the parts in ours.json's `namesInside` are named this way.
 */

const strokesKey = (strokes) => [...strokes].sort((a, b) => a - b).join();

/**
 * @param {Record<string, { a: object, b?: object }>} graphs  each kanji's
 *        Type I and Type II trees (changed)
 * @param {Record<string, string[]>} khParts  each kanji's KH parts
 * @param {Record<string, number[][]>} partStrokes  the strokes of each of them
 * @param {string[]} names  the parts to name
 * @returns {string[]} "燃 夕*" for each kanji where a name changed
 */
export const namePartsInside = ({ graphs, khParts, partStrokes, names }) => {
  const renamed = new Set();
  for (const [kanji, { a, b }] of Object.entries(graphs)) {
    /** Names the groups under `node` that have exactly these strokes. */
    const rename = (node, key, name) => {
      for (const kid of node.k ?? []) {
        if (kid.k != null && strokesKey(kid.s) === key && kid.n !== name) {
          kid.n = name;
          renamed.add(`${kanji} ${name}`);
        }
        rename(kid, key, name);
      }
    };
    /** `node` is the kanji itself, or a group that may be a kanji inside it. */
    const visit = (node, inner) => {
      const own = inner == null ? [] : (partStrokes[inner] ?? []);
      const strokes = [...node.s].sort((x, y) => x - y);
      // Drawn with another number of strokes here, so its strokes don't match.
      const sameCount = own.flat().length === strokes.length;
      if (sameCount) {
        khParts[inner].forEach((part, i) => {
          if (!names.includes(part)) return;
          const here = own[i].map((stroke) => strokes[stroke]);
          rename(node, strokesKey(here), part);
        });
      }
      for (const kid of node.k ?? []) visit(kid, kid.n);
    };
    visit(a, kanji);
    if (b != null) visit(b, kanji);
  }
  return [...renamed];
};

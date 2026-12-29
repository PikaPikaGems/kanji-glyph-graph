/**
 * Takes the name off a group that only one kanji has (#48): the group stays
 * in the tree, but a name is one more thing to learn, so other kanji must
 * reuse it (騰: 月, then 駦 → 龹 馬 becomes 月, then a group → 龹 馬).
 *
 * A group keeps its name when any of these is true:
 *
 *   - it is a kanji the app ships;
 *   - it is a KH part of some kanji;
 *   - its strokes are one of its own kanji's KH parts (a name Type II
 *     spells another way);
 *   - 2 or more kanji have it, in either tree (昜 in 場 湯).
 *
 * It runs last, on the finished trees: the names help the build find the KH
 * parts' strokes.
 */

const strokesKey = (strokes) => [...strokes].sort((a, b) => a - b).join();

/**
 * @param {Record<string, { a: object, b?: object }>} graphs  each kanji's
 *        finished Type I and Type II trees (changed)
 * @param {string[]} kanjiList  the kanji the app ships
 * @param {Record<string, string[]>} khParts  each kanji's KH parts
 * @param {Record<string, number[][]>} partStrokes  the strokes of each of them
 * @returns {string[]} "騰 駦" for each name taken off, in the list's order
 */
export const unnameSingleUseGroups = ({
  graphs,
  kanjiList,
  khParts,
  partStrokes,
}) => {
  const keepsName = new Set([...kanjiList, ...Object.values(khParts).flat()]);

  // Name → the one kanji and the groups in it, or null once a 2nd kanji has it.
  const usedBy = new Map();
  for (const [kanji, { a, b }] of Object.entries(graphs)) {
    const ownParts = new Set((partStrokes[kanji] ?? []).map(strokesKey));
    const walk = (node) => {
      for (const kid of node.k ?? []) {
        walk(kid);
        if (kid.k == null || kid.n == null || keepsName.has(kid.n)) continue;
        const use = usedBy.get(kid.n);
        if (use === undefined) {
          usedBy.set(kid.n, { kanji, groups: [kid], ownParts });
        } else if (use?.kanji === kanji) {
          use.groups.push(kid);
        } else {
          usedBy.set(kid.n, null);
        }
      }
    };
    walk(a);
    if (b != null) walk(b);
  }

  const unnamed = [];
  for (const [name, use] of usedBy) {
    if (use == null) continue;
    if (use.groups.some(({ s }) => use.ownParts.has(strokesKey(s)))) continue;
    for (const group of use.groups) delete group.n;
    unnamed.push(`${use.kanji} ${name}`);
  }
  return unnamed;
};

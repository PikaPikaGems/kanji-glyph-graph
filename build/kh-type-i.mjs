/**
 * Fits a kanji's Type I tree to its KH parts, not strictly (#30):
 *
 *   - every KH part of 2+ strokes becomes a node of the tree, named as the
 *     KH part (合's 人 in the graph is 𠆢, as KH parts write it);
 *   - a bigger group of the graph stays above the parts inside it (場: 土,
 *     then 昜 → 旦 勿);
 *   - strokes the graph leaves loose are grouped into the part (身: strokes
 *     2–5 become 月);
 *   - a group that the part cuts across is opened, and its pieces go to
 *     the parts they belong to ("opened" in the result).
 *
 * The strokes of each part come from build/kh-order.mjs: every stroke is in
 * exactly one part.
 *
 * Type II is not changed: it stays in stroke order.
 */

const isSubset = (small, big) => small.every((s) => big.has(s));
const consecutive = (strokes) =>
  strokes.every((s, k) => k === 0 || s === strokes[k - 1] + 1);
const firstStroke = (node) => Math.min(...node.s);

/**
 * @param {object} tree  a Type I tree from build/glyph-graph.mjs (changed)
 * @param {[string, number[]][]} parts  KH parts and their strokes, in
 *        writing order
 * @returns {{ opened: boolean }}
 */
export const fitTypeI = (tree, parts) => {
  const result = { opened: false };
  const fitting = parts.filter(
    ([, strokes]) => strokes.length >= 2 && strokes.length < tree.s.length
  );
  const fit = (node, strokes, name) => {
    const wanted = new Set(strokes);
    if (node.s.length === strokes.length) {
      node.n = name;
      return;
    }
    const inside = node.k.find((kid) => isSubset(strokes, new Set(kid.s)));
    if (inside != null && inside.k != null) {
      fit(inside, strokes, name);
      return;
    }
    // The part spans some of this node's kids: open the ones it cuts across.
    for (;;) {
      const cut = node.k.findIndex(
        (kid) =>
          kid.s.some((s) => wanted.has(s)) && !kid.s.every((s) => wanted.has(s))
      );
      if (cut === -1) break;
      result.opened = true;
      node.k.splice(cut, 1, ...node.k[cut].k);
    }
    const kids = node.k.filter((kid) => kid.s.every((s) => wanted.has(s)));
    if (kids.length === 1) {
      kids[0].n = name;
      return;
    }
    const part = { n: name, s: [...strokes], f: ["KH parts"], k: kids };
    if (!consecutive(part.s)) part.w = 1;
    node.k = [...node.k.filter((kid) => !kids.includes(kid)), part].sort(
      (a, b) => firstStroke(a) - firstStroke(b)
    );
  };
  fitting.forEach(([name, strokes]) => fit(tree, strokes, name));
  return result;
};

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
 * fitTypeII does the same for Type II, as far as the stroke order allows.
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

/** The parts of a Type I tree written around another: their strokes aren't in a row. */
const wrapsIn = (node) => {
  if (node.k == null) return [];
  const strokes = [...node.s].sort((x, y) => x - y);
  const inner = node.k.flatMap(wrapsIn);
  return node.n == null || consecutive(strokes) ? inner : [strokes, ...inner];
};

/**
 * Opens the groups under `node`, at every depth, that borrow a stroke from a
 * wrap: they have some of its strokes, not all, and others besides. A group
 * of two strokes stays: 二 in 年 is just two lines.
 */
const openBorrowing = (node, wraps) => {
  if (node.k == null) return false;
  let opened = false;
  const borrows = (kid) =>
    kid.k != null &&
    kid.s.length > 2 &&
    wraps.some(
      (wrap) =>
        wrap.some((s) => kid.s.includes(s)) &&
        !wrap.every((s) => kid.s.includes(s)) &&
        !kid.s.every((s) => wrap.includes(s))
    );
  for (let i = 0; i < node.k.length; ) {
    if (borrows(node.k[i])) {
      node.k.splice(i, 1, ...node.k[i].k);
      opened = true;
    } else {
      opened = openBorrowing(node.k[i], wraps) || opened;
      i += 1;
    }
  }
  return opened;
};

/**
 * The same for Type II, which is strictly in stroke order: a group's strokes
 * are written in a row (user, 2026-12-31). So only the parts written in a row
 * become nodes; a part written around another stays split (重's 千 is
 * ノ 一 … 丨), and a group that borrows one of its strokes is opened (重's 里,
 * with 千's vertical).
 *
 * @param {object} tree  a Type II tree (changed)
 * @param {[string, number[]][]} parts  as for fitTypeI
 * @param {object} typeI  the same kanji's Type I tree, already fitted
 * @returns {{ opened: boolean }}
 */
export const fitTypeII = (tree, parts, typeI) => {
  const inARow = parts
    .map(([name, strokes]) => [name, [...strokes].sort((x, y) => x - y)])
    .filter(([, strokes]) => consecutive(strokes));
  const borrowed = openBorrowing(tree, wrapsIn(typeI));
  const { opened } = fitTypeI(tree, inARow);
  return { opened: borrowed || opened };
};

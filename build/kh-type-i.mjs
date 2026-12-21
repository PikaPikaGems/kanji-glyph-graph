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
 * The strokes of each part come from build/kh-order.mjs. Two parts may
 * share a stroke there (職: 音 and 戈 share the long 一): a tree can't, so
 * the part written first keeps it ("shared" in the result). A part whose
 * strokes are then all taken is left out.
 *
 * Strokes that are shared, or that leave some of the kanji's strokes out,
 * are a less sure match (衷's 十 is found as its first two strokes, which
 * cut 口). Then the tree is only renamed: every part must already be a
 * group of the graph with no name or the same part's name (亀's 𠂊 is
 * ク), or the tree is left as it is ("fitted" false). 巨's 匚 is not found
 * on its 二.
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
 * @param {boolean} sure  false when the strokes leave some out
 * @param {(a: string, b: string) => boolean} samePart  are two names one
 *        part (ナ and 𠂇)?
 * @returns {{ fitted: boolean, opened: boolean, shared: string[] }}
 */
export const fitTypeI = (tree, parts, sure, samePart) => {
  const result = { fitted: true, opened: false, shared: [] };
  const taken = new Set();
  const own = parts.map(([name, strokes]) => {
    const mine = strokes.filter((s) => !taken.has(s)).sort((a, b) => a - b);
    if (mine.length < strokes.length) result.shared.push(name);
    mine.forEach((s) => taken.add(s));
    return [name, mine];
  });
  const fitting = own.filter(
    ([, strokes]) => strokes.length >= 2 && strokes.length < tree.s.length
  );
  if (!sure || result.shared.length > 0) {
    const groups = new Map();
    const walk = (node) => {
      if (node.k == null) return;
      groups.set(node.s.join(), node.n ?? null);
      node.k.forEach(walk);
    };
    walk(tree);
    const renames = ([name, strokes]) => {
      const key = strokes.join();
      if (!groups.has(key)) return false;
      const was = groups.get(key);
      return was == null || samePart(was, name);
    };
    if (!fitting.every(renames)) {
      return { ...result, fitted: false };
    }
  }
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

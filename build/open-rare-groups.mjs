/**
 * Opens the groups that only one kanji has (user, 2026-12-24): a piece used
 * once is one more thing to learn and helps with no other kanji, so the trees
 * don't name it. Its smaller parts join the group around it (港: 氵 巷 → 共 己
 * becomes 氵 共 己, its KH parts).
 *
 * Kept: our kanji (learners meet them anyway), every KH part (Type I shows
 * them all), and anything 2+ kanji have, at any depth, in Type I or II.
 */

const forEachNamed = (node, visit) => {
  if (node.k == null) return;
  if (node.n != null) visit(node.n);
  node.k.forEach((kid) => forEachNamed(kid, visit));
};

const firstStroke = (node) => Math.min(...node.s);

/** The node's kids, with each kid `isRare` names replaced by its own kids. */
const openIn = (node, isRare) => {
  if (node.k == null) return;
  const kids = node.k.flatMap((kid) => {
    openIn(kid, isRare);
    if (kid.k == null || kid.n == null || !isRare(kid.n)) return [kid];
    // A group with no name only held the opened group's pieces together.
    return kid.k.flatMap((inner) =>
      inner.k != null && inner.n == null ? inner.k : [inner]
    );
  });
  node.k = kids.sort((a, b) => firstStroke(a) - firstStroke(b));
};

/**
 * @param {Record<string, { a: object, b: object | null }>} graphs  Type I (a)
 *        and Type II (b) trees by kanji (changed)
 * @param {Set<string>} keep  our kanji and the KH parts
 * @returns {Map<string, string>} each opened group → the one kanji that had it
 */
export const openRareGroups = (graphs, keep) => {
  const kanjiOf = new Map();
  for (const [kanji, { a, b }] of Object.entries(graphs)) {
    for (const tree of [a, b]) {
      if (tree == null) continue;
      forEachNamed(tree, (name) => {
        if (!kanjiOf.has(name)) kanjiOf.set(name, new Set());
        kanjiOf.get(name).add(kanji);
      });
    }
  }
  const opened = new Map(
    [...kanjiOf]
      .filter(([name, kanji]) => kanji.size === 1 && !keep.has(name))
      .map(([name, kanji]) => [name, [...kanji][0]])
  );
  for (const kanji of new Set(opened.values())) {
    const { a, b } = graphs[kanji];
    const isRare = (name) => opened.has(name);
    openIn(a, isRare);
    if (b != null) openIn(b, isRare);
  }
  return opened;
};

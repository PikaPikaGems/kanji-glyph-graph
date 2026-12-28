/**
 * Names a group by how its strokes are drawn (ours.json "formsByStrokes"):
 * KanjiVG calls two dots 冫, but 冫 is a dot and a rising tick, and two dots
 * are ⺀ (冬 寒).
 *
 * The graph takes its names from KanjiVG, so this goes over every group of
 * both trees, at every depth. It changes names only.
 */

const leaves = (node) => (node.k == null ? [node] : node.k.flatMap(leaves));

/**
 * @param {Record<string, { a: object, b?: object }>} graphs  each kanji's
 *        Type I and Type II trees (changed)
 * @param {string} part  the name KanjiVG gives the group
 * @param {Record<string, string>} forms  the name by stroke types in order
 * @returns {string[]} "冬 ⺀" for each kanji where a name changed
 */
export const nameByStrokes = ({ graphs, part, forms }) => {
  const renamed = new Set();
  for (const [kanji, { a, b }] of Object.entries(graphs)) {
    const walk = (node) => {
      if (node.k == null) return;
      if (node.n === part) {
        const drawn = leaves(node)
          .sort((x, y) => x.s[0] - y.s[0])
          .map((leaf) => leaf.t)
          .join("");
        const name = forms[drawn];
        if (name != null && name !== part) {
          node.n = name;
          renamed.add(`${kanji} ${name}`);
        }
      }
      node.k.forEach(walk);
    };
    walk(a);
    if (b != null) walk(b);
  }
  return [...renamed];
};

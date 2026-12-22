/**
 * Puts each kanji's KH parts in writing order, proved on its glyph graph.
 *
 * The graph knows every stroke's number, so a part's first stroke is known
 * once its strokes are found. A part's strokes are, in this order of trust:
 *
 *   1. a part of the graph (Type I or Type II) or of KanjiVG with its name,
 *      or a single stroke of its type (丷: ㇔ then ㇒, ours.json
 *      "strokePairs")
 *   2. a part of the graph with another name, or none, but the same strokes
 *      (右's top is 丆 in the graph, ナ in KH parts), or strokes in a row drawn the
 *      way the part is drawn (its own drawing, how the graph draws it in
 *      another kanji, or ours.json "partDrawings": 冫* is ㇒㇔)
 *   3. strokes in a row of the same kinds (ours.json "strokeKinds")
 *
 * The parts must cover every stroke. A part may be listed once per copy
 * (林 木 木), each copy with its own strokes; one listed once covers its
 * strokes once. Two parts may share up to two strokes (哉: 土 and 戈 share
 * the long 一); the cover that shares the fewest wins. The first level that
 * covers the kanji decides. When covers give different orders (三 = 一 二
 * or 二 一), the list's own order stands if it is one of them.
 */

const MAX_SHARED = 2;
const MAX_COVERS = 50;
/** How many copies withCopies may add of one part (雨 has four 丶). */
const MAX_EXTRA_COPIES = 3;

/** "1-2,5" (numbered from 1, as in ours.json) → [0, 1, 4]. */
const strokeList = (text) =>
  text.split(",").flatMap((range) => {
    const [from, to = from] = range.split("-").map(Number);
    return Array.from({ length: to - from + 1 }, (_, i) => from - 1 + i);
  });

/** Data file part ([name, wraps, kids] or a stroke index) → its strokes. */
const strokesOf = (node) =>
  typeof node === "number"
    ? [node]
    : node[2].flatMap(strokesOf).sort((a, b) => a - b);

/** Every part in a data file's trees: [[name or 0, strokes], …]. */
const graphParts = ({ a, b }) => {
  const found = [];
  const walk = (node) => {
    if (typeof node === "number") return;
    found.push([node[0], strokesOf(node)]);
    node[2].forEach(walk);
  };
  walk(a);
  if (b != null) walk(b);
  return found;
};

/**
 * @param {object} input
 * @param {Record<string, {t: string, a: any[], b?: any[]}>} input.graphs
 *        data files by kanji
 * @param {object} input.kanjivg  raw-data/external/kanjivg.json
 * @param {object} input.ours     raw-data/kh-parts/ours.json
 * @param {(char: string) => string} input.canon  KH parts' canon
 * @param {(char: string) => number | null} input.strokes  a part's strokes
 */
export const makeWritingOrder = ({ graphs, kanjivg, ours, canon, strokes }) => {
  const displayAs = ours.displayAs ?? {};
  /** The characters shown as each form (ク: 𠂊 and ⺈). */
  const shownFrom = {};
  for (const [from, to] of Object.entries(displayAs)) {
    (shownFrom[to] ??= []).push(from);
  }
  /**
   * A part's canon, through the form it is shown as: characters shown the
   * same way are one part here (ナ is 𠂇; 𠂊 and ⺈ are both ク).
   */
  const key = (char) => {
    const from = shownFrom[displayAs[char] ?? char];
    return canon(from?.[0] ?? char);
  };
  const sameStrokes = ours.sameStrokes ?? {};
  const kindOf = {};
  for (const [kind, types] of Object.entries(ours.strokeKinds ?? {})) {
    for (const type of types) kindOf[type] = kind;
  }
  const loose = (type) => sameStrokes[type] ?? type;
  const kind = (type) => kindOf[loose(type)] ?? "turning";
  const strokeChars = ours.strokeChars ?? {};
  /** Is a stroke of this type the part (㇕ is 𠃍; ㇏ is 丶, ours.json "sameStrokes")? */
  const isStroke = (type, part) =>
    type === part ||
    key(strokeChars[type] ?? type) === key(part) ||
    key(strokeChars[loose(type)] ?? loose(type)) === key(part);
  const pairOf = Object.fromEntries(
    Object.entries(ours.strokePairs?.pairs ?? {}).map(([types, char]) => [
      key(char),
      [...types],
    ])
  );

  // How the graph draws each named part inside every kanji.
  const drawnInGraph = new Map();
  for (const graph of Object.values(graphs)) {
    const types = [...graph.t];
    const walk = (node) => {
      if (typeof node === "number") return;
      if (node[0] !== 0) {
        const strokes = strokesOf(node);
        const drawing = strokes.map((i) => types[i]).join("");
        const part = key(node[0]);
        if (!drawnInGraph.has(part)) drawnInGraph.set(part, new Set());
        drawnInGraph.get(part).add(drawing);
      }
      node[2].forEach(walk);
    };
    walk(graph.a);
  }
  const leaves = (node) =>
    Array.isArray(node) ? node.slice(3).flatMap(leaves) : [node];
  /**
   * Every way the part is drawn: KanjiVG's, its graph file's, the graph's,
   * and ours.json "partDrawings" (a starred part, 冫*: ㇒㇔).
   */
  const drawingsOf = (part) => {
    const found = new Set([
      ...(drawnInGraph.get(key(part)) ?? []),
      ...(ours.partDrawings?.parts?.[part] ?? []),
    ]);
    for (const char of new Set([part, ...(shownFrom[part] ?? []), key(part)])) {
      if (char == null) continue;
      if (kanjivg[char] != null) found.add(leaves(kanjivg[char]).join(""));
      if (graphs[char] != null) found.add(graphs[char].t);
    }
    return [...found].map((drawing) => [...drawing]);
  };

  /** KanjiVG's named parts of the kanji (not the pieces of a split one). */
  const kanjivgParts = (kanji) => {
    const found = [];
    let at = 0;
    const walk = (node) => {
      if (!Array.isArray(node)) return [at++];
      const strokes = node.slice(3).flatMap(walk);
      if (node[0] !== "" && !node[1] && strokes.length > 1) {
        found.push([node[0], strokes]);
      }
      return strokes;
    };
    if (kanjivg[kanji] != null) walk(kanjivg[kanji]);
    return found;
  };

  /** Each part's possible stroke sets at one level of trust. */
  const candidates = (kanji, parts, level) => {
    const types = [...graphs[kanji].t];
    const named = [...graphParts(graphs[kanji]), ...kanjivgParts(kanji)];
    const same = level === 3 ? kind : loose;
    return parts.map((part) => {
      // A name counts only with the part's stroke count: KanjiVG names 5 of
      // 粛's strokes 米 (its long vertical is in 聿).
      const sets = named
        .filter(
          ([name, set]) =>
            name !== 0 &&
            key(name) === key(part) &&
            (strokes(part) == null || set.length === strokes(part))
        )
        .map(([, set]) => set);
      const pair = pairOf[key(part)];
      types.forEach((type, i) => {
        if (isStroke(type, part)) sets.push([i]);
        if (pair && type === pair[0] && types[i + 1] === pair[1]) {
          sets.push([i, i + 1]);
        }
      });
      if (level >= 2) {
        const drawings = drawingsOf(part);
        const shapeOf = (drawing) => drawing.map(loose).sort().join("");
        const shapes = new Set(drawings.map(shapeOf));
        for (const [, set] of named) {
          if (shapes.has(shapeOf(set.map((i) => types[i])))) sets.push(set);
        }
        // A part with no known drawing (𦰩): a part of the graph with as
        // many strokes, at level 3 only.
        if (level === 3 && drawings.length === 0) {
          for (const [, set] of named) {
            if (set.length === strokes(part)) sets.push(set);
          }
        }
        for (const drawing of drawings) {
          for (let i = 0; i + drawing.length <= types.length; i++) {
            const run = types.slice(i, i + drawing.length);
            if (drawing.every((type, j) => same(type) === same(run[j]))) {
              sets.push(run.map((_, j) => i + j));
            }
          }
        }
      }
      return [...new Map(sets.map((set) => [set.join(), set])).values()];
    });
  };

  /** Covers of every stroke that share the fewest strokes, or []. */
  const covers = (strokeCount, sets) => {
    const chosen = sets.map(() => null);
    const count = new Array(strokeCount).fill(0);
    let found = [];
    let fewest = MAX_SHARED;
    const search = (shared) => {
      if (found.length > MAX_COVERS) return;
      const next = count.findIndex((n) => n === 0);
      if (next === -1) {
        if (chosen.some((set) => set == null)) return;
        if (shared < fewest) found = [];
        fewest = shared;
        found.push([...chosen]);
        return;
      }
      sets.forEach((options, part) => {
        for (const set of options) {
          if (!set.includes(next)) continue;
          const extra = set.filter((i) => count[i] > 0).length;
          if (shared + extra > fewest) continue;
          set.forEach((i) => (count[i] += 1));
          const before = chosen[part];
          chosen[part] ??= set;
          search(shared + extra);
          chosen[part] = before;
          set.forEach((i) => (count[i] -= 1));
        }
      });
    };
    search(0);
    return found;
  };

  /**
   * Ways to place every part when they don't cover the kanji (龍 立 月
   * leaves the right side out): parts may share up to two strokes.
   */
  const placements = (sets) => {
    const found = [];
    const place = (part, chosen, taken, shared) => {
      if (found.length > MAX_COVERS) return;
      if (part === sets.length) {
        found.push([...chosen]);
        return;
      }
      for (const set of sets[part]) {
        const extra = set.filter((i) => taken.has(i)).length;
        if (shared + extra > MAX_SHARED) continue;
        place(
          part + 1,
          [...chosen, set],
          new Set([...taken, ...set]),
          shared + extra
        );
      }
    };
    place(0, [], new Set(), 0);
    return found;
  };

  /** Why a kanji's ours.json "partStrokes" can't be right, or null. */
  const givenProblem = (kanji, given, parts) => {
    const listed = [...parts].sort().join(" ");
    const named = given.map(([part]) => part);
    if ([...named].sort().join(" ") !== listed) {
      return `lists ${named.join(" ")}, but the KH parts are ${parts.join(" ")}`;
    }
    const all = given.flatMap(([, strokes]) => strokeList(strokes));
    const total = [...graphs[kanji].t].length;
    const inOnePart =
      all.length === total &&
      new Set(all).size === total &&
      all.every((stroke) => stroke >= 0 && stroke < total);
    if (!inOnePart) return `the ${total} strokes are not each in one part`;
    const firsts = given.map(([, strokes]) => strokeList(strokes)[0]);
    if (firsts.some((first, i) => i > 0 && first < firsts[i - 1])) {
      return "the parts are not in writing order";
    }
    return null;
  };

  /**
   * The parts in writing order, each part's strokes (0-based, in the same
   * order) and how sure that is: "graph" (levels 1-2), "kinds" (level 3),
   * "given" (ours.json "partStrokes"), "partial" (every part found, but they leave strokes out or overlap
   * more), or null when the graph can't place them.
   */
  const writingOrder = (kanji, parts) => {
    if (parts.length < 2 || graphs[kanji] == null) return null;
    const given = ours.partStrokes?.kanji?.[kanji];
    if (given != null) {
      const problem = givenProblem(kanji, given, parts);
      if (problem != null) {
        throw new Error(`kh-parts: partStrokes ${kanji}: ${problem}`);
      }
      return {
        parts: given.map(([part]) => part),
        strokes: given.map(([, strokes]) => strokeList(strokes)),
        sure: "given",
      };
    }
    const strokeCount = [...graphs[kanji].t].length;
    for (const level of [1, 2, 3, 4]) {
      const sets = candidates(kanji, parts, level === 4 ? 2 : level);
      if (sets.some((options) => options.length === 0)) continue;
      const found = level < 4 ? covers(strokeCount, sets) : placements(sets);
      if (found.length === 0) continue;
      // Each cover in writing order: [[part, its strokes], …].
      const placed = found.map((cover) =>
        parts
          .map((part, i) => [part, cover[i]])
          .sort((a, b) => Math.min(...a[1]) - Math.min(...b[1]))
      );
      const orders = placed.map((cover) => cover.map(([part]) => part));
      const asIs = orders.findIndex((order) => order.join() === parts.join());
      const agree = orders.every((order) => order.join() === orders[0].join());
      if (asIs === -1 && !agree) return null;
      // Partial placements can find a part in the wrong place (鹿's コ):
      // they only confirm the list's own order, never change it.
      if (level === 4 && asIs === -1) return null;
      const sure = ["graph", "graph", "kinds", "partial"][level - 1];
      const chosen = placed[asIs === -1 ? 0 : asIs];
      return {
        parts: chosen.map(([part]) => part),
        strokes: chosen.map(([, set]) => set),
        sure,
      };
    }
    return null;
  };

  /**
   * The parts with every copy of a part the graph draws more than once (協 十
   * 力 is 十 力 力 力), or null when nothing is missing. Copies are added only
   * when the strokes then add up exactly and the graph proves each copy's
   * own strokes. The fewest copies win.
   */
  writingOrder.withCopies = (kanji, parts) => {
    if (graphs[kanji] == null) return null;
    const counts = parts.map(strokes);
    if (counts.includes(null)) return null;
    const missing =
      [...graphs[kanji].t].length - counts.reduce((a, b) => a + b, 0);
    if (missing <= 0) return null;
    const distinct = [...new Set(parts)];
    const options = [];
    const add = (index, left, extra) => {
      if (left === 0) options.push(extra);
      if (left <= 0 || index === distinct.length) return;
      const size = strokes(distinct[index]);
      for (let n = 0; n <= MAX_EXTRA_COPIES && n * size <= left; n++) {
        add(index + 1, left - n * size, [
          ...extra,
          ...new Array(n).fill(distinct[index]),
        ]);
      }
    };
    add(0, missing, []);
    options.sort((a, b) => a.length - b.length);
    for (const extra of options) {
      const found = writingOrder(kanji, [...parts, ...extra]);
      if (found?.sure === "graph") return found.parts;
    }
    return null;
  };
  return writingOrder;
};

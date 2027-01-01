/**
 * How different two drawings of a part are, from KanjiVG's strokes: 0 is the
 * same drawing, and most parts differ from their own drawing by less than 0.1.
 *
 * Both drawings are fitted to the same box, so a part squeezed to one side of
 * a kanji still looks like itself. Then three things count: how far apart the
 * strokes are, how far off the worst stroke is, and which strokes cross (the
 * vertical of 牛 crosses its lower bar; the one at the top of 告 doesn't).
 */

import { strokeGeometry, strokesCross } from "./glyph-graph.mjs";

/** Points per stroke. */
const POINTS = 8;
/** A flat or narrow part isn't stretched to more than about 3 times its size. */
const MIN_SIDE = 0.35;
/** One stroke may be this far off before it counts extra. */
const STROKE_SLACK = 0.2;
const WORST_STROKE_COST = 0.5;
const CROSSING_COST = 0.08;
/** Above this, the strokes may be the same in another order (ナ in 右 and 左). */
const TRY_OTHER_ORDER = 0.2;
const OTHER_ORDER_COST = 0.03;

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mean = (list) => list.reduce((sum, v) => sum + v, 0) / list.length;

/** POINTS points at even steps along a stroke. */
const evenPoints = ({ points, cum, length }) =>
  Array.from({ length: POINTS }, (_, i) => {
    const at = (length * i) / (POINTS - 1);
    let k = 1;
    while (k < cum.length - 1 && cum[k] < at) k++;
    const t = (at - cum[k - 1]) / (cum[k] - cum[k - 1] || 1);
    return [0, 1].map(
      (axis) =>
        points[k - 1][axis] + t * (points[k][axis] - points[k - 1][axis])
    );
  });

/**
 * Reads drawings, each kanji's strokes once.
 *
 * @param {Record<string, string[]>} paths  raw-data/external/kanjivg-paths.json
 * @returns {(char: string, strokes?: number[]) => object} the drawing of a
 *          character, or of some of its strokes (0 is the first)
 */
export const makeDrawings = (paths) => {
  const cache = new Map();
  const read = (char) => {
    if (!cache.has(char)) {
      const strokes = paths[char].map(strokeGeometry);
      cache.set(char, {
        points: strokes.map(evenPoints),
        cross: strokes.map((a) =>
          strokes.map((b) => a !== b && strokesCross(a, b))
        ),
      });
    }
    return cache.get(char);
  };
  return (char, strokes = paths[char].map((_, i) => i)) => {
    const { points, cross } = read(char);
    const all = strokes.flatMap((i) => points[i]);
    const [x, y] = [0, 1].map((axis) => {
      const values = all.map((p) => p[axis]);
      const from = Math.min(...values);
      const to = Math.max(...values);
      return { middle: (from + to) / 2, size: to - from };
    });
    const longest = Math.max(x.size, y.size);
    const fit = (value, { middle, size }) =>
      (value - middle) / Math.max(size, MIN_SIDE * longest);
    return {
      points: strokes.map((i) =>
        points[i].map((p) => [fit(p[0], x), fit(p[1], y)])
      ),
      cross: strokes.map((i) => strokes.map((j) => cross[i][j])),
    };
  };
};

/** The cheapest way to pair rows with columns (Hungarian algorithm). */
const pairUp = (cost) => {
  const n = cost.length;
  const rowCost = new Array(n + 1).fill(0);
  const colCost = new Array(n + 1).fill(0);
  const rowOf = new Array(n + 1).fill(0);
  const cameFrom = new Array(n + 1).fill(0);
  for (let row = 1; row <= n; row++) {
    rowOf[0] = row;
    let col = 0;
    const least = new Array(n + 1).fill(Infinity);
    const used = new Array(n + 1).fill(false);
    while (rowOf[col] !== 0) {
      used[col] = true;
      const r = rowOf[col];
      let delta = Infinity;
      let next = 0;
      for (let c = 1; c <= n; c++) {
        if (used[c]) continue;
        const left = cost[r - 1][c - 1] - rowCost[r] - colCost[c];
        if (left < least[c]) {
          least[c] = left;
          cameFrom[c] = col;
        }
        if (least[c] < delta) {
          delta = least[c];
          next = c;
        }
      }
      for (let c = 0; c <= n; c++) {
        if (used[c]) {
          rowCost[rowOf[c]] += delta;
          colCost[c] -= delta;
        } else {
          least[c] -= delta;
        }
      }
      col = next;
    }
    while (col !== 0) {
      rowOf[col] = rowOf[cameFrom[col]];
      col = cameFrom[col];
    }
  }
  const colOf = new Array(n);
  for (let c = 1; c <= n; c++) colOf[rowOf[c] - 1] = c - 1;
  return colOf;
};

/**
 * How different two drawings with the same number of strokes are. `inOrder`
 * compares them in writing order only, which is much faster.
 */
export const difference = (a, b, { inOrder: orderOnly = false } = {}) => {
  const n = a.points.length;
  const apart = (i, j) =>
    mean(a.points[i].map((p, k) => distance(p, b.points[j][k])));
  const total = (order) => {
    const strokes = order.map((j, i) => apart(i, j));
    let crossings = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < i; j++) {
        if (a.cross[i][j] !== b.cross[order[i]][order[j]]) crossings++;
      }
    }
    return (
      mean(strokes) +
      WORST_STROKE_COST * Math.max(0, Math.max(...strokes) - STROKE_SLACK) +
      CROSSING_COST * crossings
    );
  };
  const inOrder = total(a.points.map((_, i) => i));
  if (orderOnly || inOrder <= TRY_OTHER_ORDER || n === 1) return inOrder;
  const paired = pairUp(
    a.points.map((_, i) => b.points.map((_, j) => apart(i, j)))
  );
  return Math.min(inOrder, total(paired) + OTHER_ORDER_COST);
};

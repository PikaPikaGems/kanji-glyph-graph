/**
 * Glyph graph: every kanji as a tree of stroke groups, built on KanjiVG's
 * stroke order and drawings. It is the foundation the shown parts (KH parts)
 * will later be read from.
 *
 * A node is strokes written one after another, and its children add up to it
 * exactly. The leaves are single strokes. Two versions:
 *   A  a part may wrap around another, as KanjiVG draws it (国 = 囗 + 玉)
 *   B  only strokes written in a row (国 = 冂 + 玉 + 一)
 *
 * At each node, the candidate splits come from:
 *   - KanjiVG's own groups (in this kanji, or in the part's own drawing)
 *   - the gap filler: cuts the strokes into runs that look like known parts
 * The outside part lists (TopoKanji, yagays, Scott, hlorenzi, kanjium) are
 * not used: they are often wrong, and the graph is built to replace them.
 * A split must give each child strokes written in a row (or a KanjiVG wrap,
 * in A) and match each named child's stroke count. The best one, in order:
 *   1. cuts the fewest pairs of crossing strokes (田: 冂 土 cuts none, 巾 二
 *      cuts one, where the middle vertical crosses the middle line)
 *   2. leaves the fewest children of 2+ strokes without a name
 *   3. is backed by more sources
 *   4. has the fewest children (biggest parts first)
 *   5. uses the most common parts
 *
 * "Looks like a part" compares the strokes with the part's own KanjiVG
 * drawing (or another way it is written: raw-data/glyph-graph/ours.json
 * "moreDrawings", 了 in 子): the same number of strokes, of the same types
 * (or types ours.json "sameStrokes" counts as the same: a corner with or
 * without its hook), crossing the same way, each stroke in about the same
 * place within the group. A dot ours.json "floatingDots" lists (亠's) must
 * touch nothing at its top. A name KanjiVG gives a group is kept when it has
 * the part's stroke count, unless ours.json "notDrawnAs" lists it (罒 in 網).
 *
 * A part written around another is one wrap in version A (東: 木 around 日)
 * and its pieces in version B. KanjiVG marks the pieces; when one piece is
 * drawn inside a sibling group, only the groups ours.json "nestedWraps"
 * lists join them (重: 千 around 日, then 二; version B 丿 一 里).
 */

import fs from "node:fs";
import path from "node:path";

/** Reads KanjiVG's stroke drawings. */
export const readGlyphGraphSources = (rawDir) => ({
  paths: JSON.parse(
    fs.readFileSync(path.join(rawDir, "external", "kanjivg-paths.json"), "utf8")
  ),
});

// ---------------------------------------------------------------------------
// Geometry: KanjiVG's SVG paths (109×109 box) as polylines.
// ---------------------------------------------------------------------------

const parsePath = (d) => {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  const points = [];
  let i = 0;
  let command = "";
  let x = 0;
  let y = 0;
  let control = null;
  const num = () => Number(tokens[i++]);
  const curve = (p0, p1, p2, p3) => {
    for (let t = 0.2; t <= 1.0001; t += 0.2) {
      const u = 1 - t;
      points.push([
        u * u * u * p0[0] +
          3 * u * u * t * p1[0] +
          3 * u * t * t * p2[0] +
          t * t * t * p3[0],
        u * u * u * p0[1] +
          3 * u * u * t * p1[1] +
          3 * u * t * t * p2[1] +
          t * t * t * p3[1],
      ]);
    }
  };
  while (i < tokens.length) {
    const before = i;
    if (/[a-zA-Z]/.test(tokens[i])) command = tokens[i++];
    const relative = command === command.toLowerCase();
    const kind = command.toUpperCase();
    const ox = relative ? x : 0;
    const oy = relative ? y : 0;
    if (kind === "M" || kind === "L") {
      x = ox + num();
      y = oy + num();
      points.push([x, y]);
      if (kind === "M") command = relative ? "l" : "L";
      control = null;
    } else if (kind === "H") {
      x = ox + num();
      points.push([x, y]);
      control = null;
    } else if (kind === "V") {
      y = oy + num();
      points.push([x, y]);
      control = null;
    } else if (kind === "C") {
      const p1 = [ox + num(), oy + num()];
      const p2 = [ox + num(), oy + num()];
      const p3 = [ox + num(), oy + num()];
      curve([x, y], p1, p2, p3);
      control = p2;
      [x, y] = p3;
    } else if (kind === "S") {
      const p1 = control ? [2 * x - control[0], 2 * y - control[1]] : [x, y];
      const p2 = [ox + num(), oy + num()];
      const p3 = [ox + num(), oy + num()];
      curve([x, y], p1, p2, p3);
      control = p2;
      [x, y] = p3;
    }
    if (i === before) i++;
  }
  return points;
};

const strokeGeometry = (d) => {
  const points = parsePath(d);
  const cum = [0];
  for (let k = 1; k < points.length; k++) {
    cum.push(
      cum[k - 1] +
        Math.hypot(
          points[k][0] - points[k - 1][0],
          points[k][1] - points[k - 1][1]
        )
    );
  }
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return {
    points,
    cum,
    length: cum.at(-1),
    box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
  };
};

// Closer than this to a stroke's end (of 109) is touching, not crossing.
const END = 4;
const segmentHit = (a, b, c, d) => {
  const r = [b[0] - a[0], b[1] - a[1]];
  const s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
  const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
};
/** Both strokes go on past the point where they meet (十), not 丄 or 口. */
const strokesCross = (a, b) => {
  if (
    a.box[2] < b.box[0] ||
    b.box[2] < a.box[0] ||
    a.box[3] < b.box[1] ||
    b.box[3] < a.box[1]
  ) {
    return false;
  }
  for (let p = 1; p < a.points.length; p++) {
    for (let q = 1; q < b.points.length; q++) {
      const hit = segmentHit(
        a.points[p - 1],
        a.points[p],
        b.points[q - 1],
        b.points[q]
      );
      if (hit == null) continue;
      const atA = a.cum[p - 1] + hit[0] * (a.cum[p] - a.cum[p - 1]);
      const atB = b.cum[q - 1] + hit[1] * (b.cum[q] - b.cum[q - 1]);
      if (
        atA > END &&
        atA < a.length - END &&
        atB > END &&
        atB < b.length - END
      ) {
        return true;
      }
    }
  }
  return false;
};

// One stroke ends on the other (口's corners, 丄), within this many units.
const TOUCH = 6;
const pointToSegment = (p, a, b) => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t =
    len === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)
        );
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
/** The point of a stroke nearest to a point: how far, and how far along. */
const nearest = (point, stroke) => {
  let best = { dist: Infinity, at: 0 };
  for (let q = 1; q < stroke.points.length; q++) {
    const a = stroke.points[q - 1];
    const b = stroke.points[q];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = dx * dx + dy * dy;
    const t =
      len === 0
        ? 0
        : Math.max(
            0,
            Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / len)
          );
    const dist = Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dy);
    if (dist < best.dist) {
      best = {
        dist,
        at:
          (stroke.cum[q - 1] + t * (stroke.cum[q] - stroke.cum[q - 1])) /
          stroke.length,
      };
    }
  }
  return best;
};
// Where on a stroke a join is: near an end ("e") or along it ("m"). Near
// means within this many units and this share of the stroke: a bent stroke
// (㇕) is long, so a share alone would call 車's 日 middle line a corner.
const END_UNITS = 6;
const END_SHARE = 0.2;
const whereOn = (at, length) =>
  Math.min(at, 1 - at) * length <= Math.min(END_UNITS, END_SHARE * length)
    ? "e"
    : "m";
/**
 * How one stroke ends on the other, or null: "ee" a corner (口's corners),
 * "em" a's end on b's middle (日's middle line), "me" the other way round.
 */
const strokesTouch = (a, b) => {
  let best = null;
  const tryEnd = (point, other, aIsEnd) => {
    const hit = nearest(point, other);
    if (hit.dist > TOUCH || (best != null && hit.dist >= best.dist)) return;
    best = {
      dist: hit.dist,
      label: aIsEnd
        ? `e${whereOn(hit.at, other.length)}`
        : `${whereOn(hit.at, other.length)}e`,
    };
  };
  tryEnd(a.points[0], b, true);
  tryEnd(a.points.at(-1), b, true);
  tryEnd(b.points[0], a, false);
  tryEnd(b.points.at(-1), a, false);
  return best?.label ?? null;
};
/** A join seen from the other stroke: "em" becomes "me". */
const flipJoin = (label) => (label == null ? null : label[1] + label[0]);

const pairKey = (i, j) => (i < j ? `${i},${j}` : `${j},${i}`);
const setKey = (strokes) => strokes.join(".");

// Within a group, each stroke's box as fractions of the group's box. A thin
// group (二 is wide and short) is measured in at least MIN_SIZE units.
const MIN_SIZE = 20;
/** Each stroke's length against the size of the strokes' box. */
const relativeLengths = (strokes) => {
  const w =
    Math.max(...strokes.map((s) => s.box[2])) -
    Math.min(...strokes.map((s) => s.box[0]));
  const h =
    Math.max(...strokes.map((s) => s.box[3])) -
    Math.min(...strokes.map((s) => s.box[1]));
  const size = Math.max(w, h, MIN_SIZE);
  return strokes.map((s) => s.length / size);
};
// A stroke may be this many times longer or shorter than in the part's
// drawing: 亠's dot is not 以's vertical, 冖's dot is not 口's side.
const LENGTH_RATIO = 2.2;
const relativeBoxes = (strokes) => {
  let x0 = Math.min(...strokes.map((s) => s.box[0]));
  let y0 = Math.min(...strokes.map((s) => s.box[1]));
  let x1 = Math.max(...strokes.map((s) => s.box[2]));
  let y1 = Math.max(...strokes.map((s) => s.box[3]));
  if (x1 - x0 < MIN_SIZE)
    [x0, x1] = [(x0 + x1 - MIN_SIZE) / 2, (x0 + x1 + MIN_SIZE) / 2];
  if (y1 - y0 < MIN_SIZE)
    [y0, y1] = [(y0 + y1 - MIN_SIZE) / 2, (y0 + y1 + MIN_SIZE) / 2];
  const w = x1 - x0;
  const h = y1 - y0;
  return strokes.map((s) => [
    (s.box[0] - x0) / w,
    (s.box[1] - y0) / h,
    (s.box[2] - x0) / w,
    (s.box[3] - y0) / h,
  ]);
};
// How far a stroke may sit from where the part's drawing has it. A stroke
// that crosses another is held in place by the crossing and may move more
// (十's bar sits low in 車); one that doesn't must sit closer (冖's hook is
// not 口's side).
const BOX_TOLERANCE = 0.3;
const CROSSED_BOX_TOLERANCE = 0.45;
const boxDiff = (a, b) => Math.max(...a.map((v, k) => Math.abs(v - b[k])));
// Two strokes sit the same way round (束's top line is above its box, 日's
// middle line is inside): no edge may swap sides by more than this.
const SIDE_TOLERANCE = 0.12;
const EDGE_PAIRS = [
  [0, 0],
  [1, 1],
  [2, 2],
  [3, 3],
  [0, 2],
  [2, 0],
  [1, 3],
  [3, 1],
];
const sameSides = (a, b, c, d) =>
  EDGE_PAIRS.every(([p, q]) => {
    const inPart = a[p] - b[q];
    const inRun = c[p] - d[q];
    return !(
      (inPart > SIDE_TOLERANCE && inRun < -SIDE_TOLERANCE) ||
      (inPart < -SIDE_TOLERANCE && inRun > SIDE_TOLERANCE)
    );
  });

// ---------------------------------------------------------------------------
// The graph
// ---------------------------------------------------------------------------

const SOURCE_LABELS = { kv: "KanjiVG", fill: "shape match" };
const SOURCE_ORDER = ["kv", "fill"];
// Cutting between crossing strokes is worse than between touching ones
// (Wubi: 能散不连, 能连不交).
const CROSS_COST = 1.5;
// A corner (both strokes end there, 口) closes a shape: as strong as a
// crossing. A T (one stroke ends on the other's middle, 日's middle line) is
// weaker.
const CORNER_COST = 1.5;
const TOUCH_COST = 1;
const linkCost = (g, key) => {
  if (g.cross.has(key)) return CROSS_COST;
  const join = g.touch.get(key);
  if (join == null) return 0;
  return join === "ee" ? CORNER_COST : TOUCH_COST;
};
const MAX_MAPPED_STROKES = 8;

/**
 * @param {object} input
 * @param {string[]} input.kanjiList
 * @param {Record<string, any[]>} input.kanjivg     KanjiVG's part trees
 * @param {Record<string, string[]>} input.paths    KanjiVG's stroke paths
 * @param {object} input.kh                         helpers from buildKhParts
 * @param {object} input.ours  raw-data/glyph-graph/ours.json
 */
export const buildGlyphGraph = ({ kanjiList, kanjivg, paths, kh, ours }) => {
  const {
    strokes: strokesOf,
    canon,
    rendersEverywhere,
    strokeKind,
    displayAs,
    isNamed,
  } = kh;
  const kindOf = (type) => strokeKind(type);
  // Stroke types that count as the same in a part (ours.json "sameStrokes").
  const sameAs = ours.sameStrokes?.pairs ?? {};
  const typeKey = (type) => sameAs[type] ?? type;
  const sameType = (a, b) => typeKey(a) === typeKey(b);

  // A glyph's strokes (type, kind, geometry) and its crossing pairs.
  const glyphCache = new Map();
  const glyph = (char) => {
    if (glyphCache.has(char)) return glyphCache.get(char);
    let result = null;
    const tree = kanjivg[char];
    if (tree != null && paths[char] != null) {
      const types = [];
      const walk = (node) =>
        node
          .slice(3)
          .forEach((child) =>
            Array.isArray(child) ? walk(child) : types.push(child)
          );
      walk(tree);
      if (types.length === paths[char].length) {
        const strokes = paths[char].map((d, k) => ({
          type: types[k],
          kind: kindOf(types[k]),
          ...strokeGeometry(d),
        }));
        const cross = new Set();
        // pairKey(i, j) → the join seen from stroke i (i < j).
        const touch = new Map();
        for (let i = 0; i < strokes.length; i++) {
          for (let j = i + 1; j < strokes.length; j++) {
            if (strokesCross(strokes[i], strokes[j])) {
              cross.add(pairKey(i, j));
              continue;
            }
            const join = strokesTouch(strokes[i], strokes[j]);
            if (join != null) touch.set(pairKey(i, j), join);
          }
        }
        result = { strokes, cross, touch };
      }
    }
    glyphCache.set(char, result);
    return result;
  };

  /** KanjiVG's tree with each node's stroke numbers (0-based, in order). */
  const annotate = (node, counter, map = (i) => i) => {
    if (!Array.isArray(node)) {
      const stroke = map(counter.next++);
      return { stroke, strokes: [stroke] };
    }
    const kids = node.slice(3).map((child) => annotate(child, counter, map));
    return {
      el: node[0] || null,
      part: node[1] === 1,
      kids,
      strokes: kids.flatMap((kid) => kid.strokes),
    };
  };

  // Groups KanjiVG names after a part they are not drawn like (ours.json
  // "notDrawnAs": 罒 in 網). Each is opened: its kids join the group around it.
  const notDrawnAs = ours.notDrawnAs?.kanji ?? {};
  const openGroups = (node, names) => {
    if (names.size === 0 || !node.kids) return;
    node.kids = node.kids.flatMap((kid) => {
      openGroups(kid, names);
      return kid.kids && names.has(kid.el) ? kid.kids : [kid];
    });
  };

  /** The join between strokes a and b of a glyph, seen from a. */
  const joinOf = (g, a, b) => {
    const join = g.touch.get(pairKey(a, b)) ?? null;
    return a < b ? join : flipJoin(join);
  };

  // ---- Part shapes: a part's own drawing, else its first whole instance --
  /** Is this end of a stroke (0 its start, 1 its end) on one of `others`? */
  const endOnAny = (stroke, end, others) => {
    const point = end === 0 ? stroke.points[0] : stroke.points.at(-1);
    return others.some((other) => nearest(point, other).dist <= TOUCH);
  };
  // Dots that touch nothing at their start (ours.json "floatingDots").
  const floatingDots = ours.floatingDots?.parts ?? {};
  // Groups whose wrap has a piece inside a sibling group (ours.json
  // "nestedWraps").
  const nestedWraps = new Set(ours.nestedWraps?.groups ?? []);
  const shapeOfStrokes = (strokes, cross, touch) => ({
    n: strokes.length,
    kinds: strokes.map((s) => s.kind),
    types: strokes.map((s) => s.type),
    boxes: relativeBoxes(strokes),
    lengths: relativeLengths(strokes),
    cross,
    touch,
  });
  const shapeCache = new Map();
  const instanceShapes = new Map();
  const shapeOf = (part) => {
    if (shapeCache.has(part)) return shapeCache.get(part);
    let shape = null;
    const own = glyph(part);
    if (own != null) shape = shapeOfStrokes(own.strokes, own.cross, own.touch);
    else shape = instanceShapes.get(part) ?? null;
    shapeCache.set(part, shape);
    return shape;
  };
  const isPartName = (name) =>
    name != null && [...name].length === 1 && rendersEverywhere(name);

  // How many kanji use each part, by KanjiVG's groups.
  const usage = new Map();
  for (const kanji of kanjiList) {
    const names = new Set();
    const walk = (node) => {
      if (!node.kids) return;
      if (node.el != null && node.el !== kanji) names.add(node.el);
      node.kids.forEach(walk);
    };
    if (kanjivg[kanji] != null) walk(annotate(kanjivg[kanji], { next: 0 }));
    names.forEach((name) => usage.set(name, (usage.get(name) ?? 0) + 1));
  }

  // A part KanjiVG has no drawing of (丷 䒑 𠂉) takes its shape from its
  // first whole instance in any KanjiVG character, the app's kanji first,
  // or from the kanji ours.json "shapeFrom" names for it (𠔉 from 券).
  // Every way KanjiVG draws each part is counted too (林's left 木 ends in a
  // dot, 冖 in 帝 ends in a hook).
  const drawingCounts = new Map();
  const shapeFrom = ours.shapeFrom?.parts ?? {};
  const inList = new Set(kanjiList);
  for (const char of [
    ...kanjiList,
    ...Object.keys(kanjivg).filter((c) => !inList.has(c)),
  ]) {
    const g = glyph(char);
    if (g == null) continue;
    const walk = (node) => {
      if (!node.kids) return;
      if (node.el != null && node.el !== char && !node.part) {
        const drawing = node.strokes.map((i) => g.strokes[i].type).join("");
        if (!drawingCounts.has(node.el)) drawingCounts.set(node.el, new Map());
        const counts = drawingCounts.get(node.el);
        counts.set(drawing, (counts.get(drawing) ?? 0) + 1);
      }
      if (
        node.el != null &&
        node.el !== char &&
        !node.part &&
        kanjivg[node.el] == null &&
        !instanceShapes.has(node.el) &&
        (shapeFrom[node.el] ?? char) === char &&
        strokesOf(node.el) === node.strokes.length
      ) {
        const strokes = node.strokes.map((i) => g.strokes[i]);
        const cross = new Set();
        const touch = new Map();
        node.strokes.forEach((a, i) =>
          node.strokes.forEach((b, j) => {
            if (i >= j) return;
            if (g.cross.has(pairKey(a, b))) cross.add(pairKey(i, j));
            const join = joinOf(g, a, b);
            if (join != null) touch.set(pairKey(i, j), join);
          })
        );
        instanceShapes.set(node.el, shapeOfStrokes(strokes, cross, touch));
      }
      node.kids.forEach(walk);
    };
    walk(annotate(kanjivg[char], { next: 0 }));
  }

  /**
   * The stroke types a part may be drawn with: its own drawing, the ones in
   * ours.json "moreDrawings", and each drawing KanjiVG uses for it in 2+
   * characters (only its most common one when it has no drawing of its own).
   * In writing order.
   */
  const drawingsCache = new Map();
  const drawingsOf = (part) => {
    if (drawingsCache.has(part)) return drawingsCache.get(part);
    const found = new Set();
    const own = glyph(part);
    if (own != null) found.add(own.strokes.map((s) => s.type).join(""));
    (ours.moreDrawings?.parts?.[part] ?? []).forEach((d) => found.add(d));
    const counts = [...(drawingCounts.get(part) ?? new Map())].sort(
      (a, b) => b[1] - a[1]
    );
    counts.forEach(([drawing, count], k) => {
      if (count >= 2 || (own == null && k === 0)) found.add(drawing);
    });
    const drawings = [...found].map((drawing) => [...drawing]);
    drawingsCache.set(part, drawings);
    return drawings;
  };
  /** Do these stroke types, in order, draw the part? */
  const drawsPart = (part, types) =>
    drawingsOf(part).some(
      (drawing) =>
        drawing.length === types.length &&
        drawing.every((type, k) => sameType(type, types[k]))
    );

  // The parts the gap filler may use, most used first, by stroke types: parts
  // Kanji Heatmap names (a kanji, or raw-data/kh-parts/known-parts.json) or
  // KanjiVG uses in 2+ kanji.
  // A named part KanjiVG never groups (the roof 𠆢 in 食) still counts.
  const typesKey = (types) =>
    `${types.length}:${types.map(typeKey).sort().join(",")}`;
  const inventory = new Map();
  const known = new Set([
    ...usage.keys(),
    ...drawingCounts.keys(),
    ...Object.keys(kanjivg).filter(isNamed),
  ]);
  const byUse = [...known].map((part) => [part, usage.get(part) ?? 0]);
  for (const [part, count] of byUse.sort((a, b) => b[1] - a[1])) {
    if ((count < 2 && !isNamed(part)) || !isPartName(part)) continue;
    const shape = shapeOf(part);
    if (shape == null || shape.n < 2 || strokesOf(part) !== shape.n) continue;
    const keys = new Set(
      drawingsOf(part)
        .filter((drawing) => drawing.length === shape.n)
        .map(typesKey)
    );
    for (const key of keys) {
      if (!inventory.has(key)) inventory.set(key, []);
      inventory.get(key).push(part);
    }
  }

  /** Do these strokes of the kanji look like the part's drawing? */
  const looksLike = (g, run, part) => {
    const shape = shapeOf(part);
    if (shape == null || shape.n !== run.length) return false;
    const strokes = run.map((i) => g.strokes[i]);
    if (
      !drawsPart(
        part,
        strokes.map((s) => s.type)
      )
    )
      return false;
    const boxes = relativeBoxes(strokes);
    const lengths = relativeLengths(strokes);
    const n = run.length;
    const used = new Array(n).fill(false);
    const map = [];
    // A floating dot (亠's first stroke) starts on no other stroke of the
    // kanji and crosses none: a vertical hanging from 工's or 罒's top line,
    // or through 土's, is not 亠's dot.
    const outside = [...g.strokes.keys()].filter((i) => !run.includes(i));
    const dotsFloat = () =>
      (floatingDots[part] ?? []).every((j) => {
        const r = map[j];
        return (
          !endOnAny(
            strokes[r],
            0,
            outside.map((i) => g.strokes[i])
          ) && !outside.some((i) => g.cross.has(pairKey(run[r], i)))
        );
      });
    const assign = (j) => {
      if (j === n) return dotsFloat();
      const options = n > MAX_MAPPED_STROKES ? [j] : [...Array(n).keys()];
      for (const r of options) {
        if (used[r] || strokes[r].kind !== shape.kinds[j]) continue;
        const crossed = [...shape.cross].some((key) =>
          key.split(",").includes(String(j))
        );
        const tolerance = crossed ? CROSSED_BOX_TOLERANCE : BOX_TOLERANCE;
        if (boxDiff(shape.boxes[j], boxes[r]) > tolerance) continue;
        const ratio = lengths[r] / shape.lengths[j];
        if (ratio > LENGTH_RATIO || ratio < 1 / LENGTH_RATIO) continue;
        let ok = true;
        for (let k = 0; k < j && ok; k++) {
          const there = pairKey(run[map[k]], run[r]);
          ok =
            shape.cross.has(pairKey(k, j)) === g.cross.has(there) &&
            (shape.touch.get(pairKey(k, j)) ?? null) ===
              joinOf(g, run[map[k]], run[r]) &&
            sameSides(shape.boxes[j], shape.boxes[k], boxes[r], boxes[map[k]]);
        }
        if (!ok) continue;
        used[r] = true;
        map[j] = r;
        if (assign(j + 1)) return true;
        used[r] = false;
      }
      return false;
    };
    return assign(0);
  };
  /** The most used known part these strokes look like, or null. */
  const partFor = (g, run) => {
    if (run.length < 2) return null;
    const key = typesKey(run.map((i) => g.strokes[i].type));
    return (
      (inventory.get(key) ?? []).find((part) => looksLike(g, run, part)) ?? null
    );
  };

  // ---- Building one kanji ------------------------------------------------
  const graphOf = (kanji) => {
    const g = glyph(kanji);
    if (g == null) return null;
    const root = annotate(kanjivg[kanji], { next: 0 });
    openGroups(root, new Set(notDrawnAs[kanji]));
    // KanjiVG's groups in this kanji by their strokes.
    const kvGroups = new Map();
    const index = (node) => {
      if (!node.kids) return;
      if (node !== root && !node.part) kvGroups.set(setKey(node.strokes), node);
      node.kids.forEach(index);
    };
    index(root);

    // The strokes a split separates that cross (worse) or touch.
    const cutOf = (strokes, kids) => {
      const owner = new Map();
      kids.forEach((kid, k) => kid.strokes.forEach((s) => owner.set(s, k)));
      let cut = 0;
      for (let a = 0; a < strokes.length; a++) {
        for (let b = a + 1; b < strokes.length; b++) {
          if (owner.get(strokes[a]) === owner.get(strokes[b])) continue;
          const key = pairKey(strokes[a], strokes[b]);
          cut += linkCost(g, key);
        }
      }
      return cut;
    };
    // A name KanjiVG gives a group: KanjiVG is what the graph is built on,
    // so its names need only the right stroke count (its hook and dot types
    // vary between kanji: 乎's last stroke in 呼).
    const named = (name, strokes) =>
      isPartName(name) && strokesOf(name) === strokes.length ? name : null;

    /** KanjiVG's split of a node: its groups and loose strokes. */
    const kvSplit = (kvNode) => {
      let node = kvNode;
      while (node.kids.length === 1 && node.kids[0].kids) node = node.kids[0];
      if (node.kids.length < 2) return null;
      const pieces = new Map();
      node.kids.forEach((kid) => {
        if (kid.kids && kid.part && kid.el) {
          pieces.set(kid.el, [...(pieces.get(kid.el) ?? []), kid]);
        }
      });
      // A lone piece whose other piece KanjiVG drew inside a sibling group
      // (ours.json "nestedWraps": 重's 千, its vertical inside 里).
      const hosts = new Map();
      const hosted = new Map();
      const findPiece = (group, el) => {
        for (const kid of group.kids ?? []) {
          if (kid.kids && kid.part && kid.el === el) return kid;
          const deeper = kid.kids && !kid.part ? findPiece(kid, el) : null;
          if (deeper) return deeper;
        }
        return null;
      };
      for (const [el, list] of pieces) {
        if (list.length !== 1 || !nestedWraps.has(node.el)) continue;
        for (const host of node.kids) {
          if (!host.kids || host.part) continue;
          const inner = findPiece(host, el);
          if (inner == null) continue;
          hosts.set(list[0], { inner, host });
          hosted.set(host, inner);
          break;
        }
      }
      const kids = [];
      for (const kid of node.kids) {
        if (!kid.kids) {
          kids.push({ strokes: kid.strokes });
        } else if (kid.part && kid.el && pieces.get(kid.el).length === 2) {
          // The two pieces of a part written around another: one wrap.
          const [first, second] = pieces.get(kid.el);
          if (kid !== first) continue;
          const strokes = [...first.strokes, ...second.strokes];
          kids.push({
            strokes,
            name: named(kid.el, strokes),
            wrap: true,
            pieces: [first, second],
          });
        } else if (kid.part && hosts.has(kid)) {
          // The other piece is drawn inside a sibling group (重: 千's 丿一,
          // and its vertical inside 里): one wrap, and the group's other
          // strokes split where the piece cuts them (日 and 二).
          const { inner, host } = hosts.get(kid);
          const strokes = [...kid.strokes, ...inner.strokes];
          kids.push({
            strokes,
            name: named(kid.el, strokes),
            wrap: true,
            pieces: [kid, inner],
            host,
          });
        } else if (kid.part) {
          // A piece on its own: the rest of the part is not in this group.
          kids.push({ strokes: kid.strokes, name: partFor(g, kid.strokes) });
        } else if (hosted.has(kid)) {
          const inner = new Set(hosted.get(kid).strokes);
          const runs = [];
          let previous = null;
          for (const s of kid.strokes) {
            if (inner.has(s)) {
              previous = null;
              continue;
            }
            if (previous == null) runs.push((previous = []));
            previous.push(s);
          }
          // A run keeps the name the group's own split gives it (日 in 薫's
          // squeezed 重); a run with no name is loose strokes, as KanjiVG
          // draws them (動's last two).
          const whole = build(kid.strokes, named(kid.el, kid.strokes), kid);
          const nameIn = (node, key) =>
            setKey(node.s) === key
              ? node.n
              : (node.k ?? []).reduce(
                  (found, child) => found ?? nameIn(child, key),
                  null
                );
          for (const run of runs) {
            const name =
              run.length === 1
                ? null
                : (named(kvGroups.get(setKey(run))?.el, run) ??
                  partFor(g, run) ??
                  nameIn(whole, setKey(run)));
            if (run.length > 1 && name == null) {
              run.forEach((s) => kids.push({ strokes: [s] }));
            } else {
              kids.push({ strokes: run, name });
            }
          }
        } else {
          kids.push({
            strokes: kid.strokes,
            name: named(kid.el, kid.strokes),
            kv: kid,
          });
        }
      }
      return kids;
    };

    /** The gap filler: runs that look like known parts, or single strokes. */
    const filled = (strokes) => {
      const n = strokes.length;
      // best[b]: the best split of the first b strokes.
      const best = [{ inside: 0, count: 0, common: 0, kids: [] }];
      for (let b = 1; b <= n; b++) {
        best[b] = null;
        for (let a = 0; a < b; a++) {
          if (best[a] == null || (a === 0 && b === n)) continue;
          const run = strokes.slice(a, b);
          // A run KanjiVG groups keeps KanjiVG's name (売's 士, not 土).
          const name =
            run.length === 1
              ? null
              : (named(kvGroups.get(setKey(run))?.el, run) ?? partFor(g, run));
          if (run.length > 1 && name == null) continue;
          let inside = 0;
          for (let x = 0; x < run.length; x++) {
            for (let y = x + 1; y < run.length; y++) {
              const key = pairKey(run[x], run[y]);
              inside += linkCost(g, key);
            }
          }
          const option = {
            inside: best[a].inside + inside,
            count: best[a].count + 1,
            common:
              best[a].common + (name ? Math.log1p(usage.get(name) ?? 0) : 0),
            kids: [
              ...best[a].kids,
              name ? { strokes: run, name } : { strokes: run },
            ],
          };
          const current = best[b];
          if (
            current == null ||
            option.inside > current.inside ||
            (option.inside === current.inside &&
              (option.count < current.count ||
                (option.count === current.count &&
                  option.common > current.common)))
          ) {
            best[b] = option;
          }
        }
      }
      return best[n]?.kids ?? null;
    };

    const build = (strokes, name, kvNode, wrap = false) => {
      if (strokes.length === 1) {
        return { s: strokes, t: g.strokes[strokes[0]].type };
      }
      const candidates = [];
      const add = (kids, from) => {
        if (kids == null || kids.length < 2) return;
        const signature = kids.map((kid) => setKey(kid.strokes)).join("|");
        const same = candidates.find((c) => c.signature === signature);
        if (same) {
          same.from.add(from);
          same.kids.forEach((kid, k) => {
            if (kid.name == null && kids[k].name != null)
              kid.name = kids[k].name;
          });
          return;
        }
        candidates.push({ signature, kids, from: new Set([from]) });
      };

      // KanjiVG's split counts only when it groups something: a flat list of
      // strokes (田, 車) says nothing.
      const addKv = (kids) => {
        if (kids != null && kids.some((kid) => kid.strokes.length > 1)) {
          add(kids, "kv");
        }
      };
      const kvNodeHere = kvNode ?? kvGroups.get(setKey(strokes)) ?? null;
      if (kvNodeHere != null) {
        addKv(kvSplit(kvNodeHere));
      } else if (name != null && kanjivg[name] != null) {
        // The part's own drawing, when its strokes match these in order.
        const own = glyph(name);
        if (
          own != null &&
          own.strokes.length === strokes.length &&
          own.strokes.every((s, k) =>
            sameType(s.type, g.strokes[strokes[k]].type)
          )
        ) {
          addKv(
            kvSplit(annotate(kanjivg[name], { next: 0 }, (i) => strokes[i]))
          );
        }
      }
      add(filled(strokes), "fill");
      // Nothing fits: the strokes themselves.
      if (candidates.length === 0) {
        add(
          strokes.map((s) => ({ strokes: [s] })),
          "fill"
        );
      }

      // A split that only names the pieces of KanjiVG's unnamed groups
      // (商: KanjiVG's □ + 冏 → 亠 丷 冏) agrees with KanjiVG.
      const kvCandidate = candidates.find((c) => c.from.has("kv"));
      const refinesKv = (c) => {
        let p = 0;
        for (const kid of kvCandidate.kids) {
          const want = setKey(kid.strokes);
          if (kid.name != null || kid.strokes.length === 1) {
            if (setKey(c.kids[p]?.strokes ?? []) !== want) return false;
            p++;
            continue;
          }
          const got = [];
          while (p < c.kids.length && got.length < kid.strokes.length) {
            const piece = c.kids[p];
            if (piece.name == null || piece.strokes.length === 1) return false;
            got.push(...piece.strokes);
            p++;
          }
          if (setKey(got) !== want) return false;
        }
        return p === c.kids.length;
      };
      if (kvCandidate != null) {
        for (const c of candidates) {
          if (c !== kvCandidate && refinesKv(c)) c.from.add("kv");
        }
      }
      const unnamed = (c) =>
        c.kids.filter((kid) => kid.strokes.length > 1 && kid.name == null)
          .length;
      const common = (c) =>
        c.kids.reduce(
          (sum, kid) =>
            sum + (kid.name ? Math.log1p(usage.get(kid.name) ?? 0) : 0),
          0
        );
      const backers = (c) => [...c.from].filter((f) => f !== "fill").length;
      const score = (c) => [
        -backers(c),
        unnamed(c),
        cutOf(strokes, c.kids),
        c.kids.length,
        -common(c),
      ];
      const scored = candidates.map((c) => ({ c, score: score(c) }));
      scored.sort((x, y) => {
        for (let k = 0; k < x.score.length; k++) {
          if (x.score[k] !== y.score[k]) return x.score[k] - y.score[k];
        }
        return 0;
      });
      const chosen = scored[0].c;
      const node = {
        n: name,
        s: strokes,
        f: SOURCE_ORDER.filter((f) => chosen.from.has(f)).map(
          (f) => SOURCE_LABELS[f]
        ),
        k: chosen.kids.map((kid) => {
          const child = build(
            kid.strokes,
            kid.name ?? null,
            kid.kv ?? null,
            kid.wrap
          );
          if (kid.wrap) child.pieces = kid.pieces.map((p) => p.strokes);
          if (kid.host) child.host = kid.host;
          return child;
        }),
      };
      if (wrap) node.w = 1;
      return node;
    };

    // Version B: each wrap is cut into its pieces; a piece with no name shows
    // as its own smaller pieces.
    const cutWraps = (node) => {
      if (node.k == null) return node;
      // A wrap with a piece inside a KanjiVG group (重's 里): in version B
      // that group is whole again, around the piece.
      const hostStrokes = new Set(
        node.k.flatMap((kid) => (kid.w && kid.host ? kid.host.strokes : []))
      );
      const inHost = (strokes) => strokes.every((s) => hostStrokes.has(s));
      const kids = [];
      for (const kid of node.k) {
        if (!kid.w) {
          if (!inHost(kid.s)) kids.push(cutWraps(kid));
          continue;
        }
        if (kid.host) {
          const host = kid.host;
          kids.push(
            cutWraps(build(host.strokes, named(host.el, host.strokes), host))
          );
        }
        for (const piece of kid.pieces) {
          if (inHost(piece)) continue;
          if (piece.length === 1) {
            kids.push(build(piece, null, null));
            continue;
          }
          const name = kvGroups.get(setKey(piece))?.el ?? partFor(g, piece);
          const built = cutWraps(build(piece, named(name, piece), null));
          if (built.n != null) kids.push(built);
          else kids.push(...built.k);
        }
      }
      kids.sort((a, b) => a.s[0] - b.s[0]);
      const { pieces, host, ...rest } = node;
      return { ...rest, k: kids };
    };
    const strip = (node) => {
      if (node.k == null) return node;
      const { pieces, host, ...rest } = node;
      return { ...rest, k: node.k.map(strip) };
    };
    const hasWrap = (node) =>
      node.k != null && node.k.some((kid) => kid.w || hasWrap(kid));

    const a = build([...g.strokes.keys()], kanji, root);
    return { a: strip(a), b: hasWrap(a) ? strip(cutWraps(a)) : null };
  };

  const graphs = {};
  const problems = [];
  for (const kanji of kanjiList) {
    const graph = graphOf(kanji);
    if (graph == null)
      problems.push(`glyph-graph: no KanjiVG drawing for ${kanji}`);
    else graphs[kanji] = graph;
  }
  return {
    graphs,
    problems,
    canon,
  };
};

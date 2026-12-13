/**
 * kanji-glyph-graph core: plain JavaScript, no DOM, no framework.
 *
 * - Reading the data: codeOf, graphFromData, strokesFromSvg.
 * - What to show: depth, kindOf, visible, rows, find.
 * - Where to put it: radial (the bubbles layout), viewBox.
 * - Text: rangeText, strokeText.
 *
 * A graph is { kanji, typeI, typeII }. A node is a part,
 * { n: its character (none for an unnamed group), s: its strokes, k: its
 * kids, w: 1 if it wraps around the part after it }, or a single stroke,
 * { s: [its index], t: its KanjiVG stroke type }.
 */

/** The kanji's code point as 5 hex digits (国 → "056fd"): data/<code>.json. */
export const codeOf = (kanji) =>
  kanji.codePointAt(0).toString(16).padStart(5, "0");

/**
 * A graph from a data file ({ t, a, b? }, see build/build-data.mjs). typeII
 * is null when it is the same as typeI.
 */
export const graphFromData = (kanji, data) => {
  const types = [...data.t];
  const node = (item) => {
    if (typeof item === "number") return { s: [item], t: types[item] };
    const [n, w, items] = item;
    const k = items.map(node);
    const out = { s: k.flatMap((kid) => kid.s).sort((a, b) => a - b), k };
    if (n !== 0) out.n = n;
    if (w === 1) out.w = 1;
    return out;
  };
  return {
    kanji,
    typeI: node(data.a),
    typeII: data.b == null ? null : node(data.b),
  };
};

/**
 * A KanjiVG SVG's strokes: each one's path (`d`), in stroke order. The
 * stroke numbers at the end of the file are not strokes.
 */
export const strokesFromSvg = (svg) =>
  [
    ...svg
      .split("kvg:StrokeNumbers")[0]
      .matchAll(/<path\b[^>]*?\sd="([^"]*)"/g),
  ].map((match) => match[1]);

export const depth = (node) =>
  node.k ? 1 + Math.max(...node.k.map(depth)) : 0;

export const kindOf = (node) =>
  node.k == null ? "stroke" : node.n == null ? "group" : "part";

/**
 * The part of the tree to show. A node's children show when it
 * sits above `level`, or when its path is in `open`. Paths: "" is
 * the root, "1.0" the first child of its second child.
 */
export const visible = (root, level, open) => {
  const walk = (node, depth, path) => {
    const kids = node.k ?? [];
    const byLevel = depth < level;
    const shown = byLevel || open.has(path);
    return {
      node,
      depth,
      path,
      toggle: kids.length === 0 || byLevel ? null : shown ? "close" : "open",
      hidden: shown ? 0 : kids.length,
      kids: shown
        ? kids.map((kid, i) =>
            walk(kid, depth + 1, path === "" ? String(i) : `${path}.${i}`)
          )
        : [],
    };
  };
  return walk(root, 0, "");
};

/** The visible tree as rows, with the tree lines left of each. */
export const rows = (tree) => {
  const out = [];
  const walk = (v, lasts) => {
    out.push({
      ...v,
      guides: lasts.map((last, i) =>
        i === lasts.length - 1
          ? last
            ? "elbow"
            : "tee"
          : last
            ? "blank"
            : "pipe"
      ),
    });
    v.kids.forEach((kid, i) => walk(kid, [...lasts, i === v.kids.length - 1]));
  };
  tree.kids.forEach((kid, i) => walk(kid, [i === tree.kids.length - 1]));
  return out;
};

/**
 * Places the visible tree radially: the root in the middle, each
 * level on a ring further out, each part's children fanned out
 * next to it. Each ring sits as close in as it can without any
 * circle or label touching another. `size(v)` gives a node's
 * radius, the width of its label, and the height of what sits
 * below it. Gives each node x, y and r; returns the size and rings.
 */
export const radial = (tree, size, gap = 14) => {
  const byDepth = [];
  const measure = (v) => {
    const { r, label, below = 0 } = size(v);
    v.r = r;
    v.below = below;
    v.half = Math.max(r, label / 2);
    (byDepth[v.depth] ??= []).push(v);
    for (const kid of v.kids) kid.parent = v;
    const kidsW = v.kids.reduce((sum, kid) => sum + measure(kid), 0);
    v.span = Math.max(2 * v.half + gap, kidsW);
    return v.span;
  };
  measure(tree);
  // The first ring shares the circle by how much each part holds,
  // clockwise from the left: with two parts, the first sits above
  // the kanji and the second below, which suits a phone.
  const START = Math.PI;
  const total = tree.kids.reduce((sum, kid) => sum + kid.span, 0);
  let at = START;
  for (const kid of tree.kids) {
    kid.angle = at + (kid.span / total) * Math.PI;
    at += (kid.span / total) * 2 * Math.PI;
  }
  // Room a node needs along its ring at angle a: its width at the
  // top and bottom, its height at the sides.
  const along = (v, a) =>
    (v.half + gap / 2) * Math.abs(Math.sin(a)) +
    ((2 * v.r + v.below + gap) / 2) * Math.abs(Math.cos(a));
  const fan = (ring, R, slack) => {
    const want = new Map();
    for (const p of new Set(ring.map((v) => v.parent))) {
      if (p.depth === 0) {
        for (const kid of p.kids) want.set(kid, kid.angle);
        continue;
      }
      const room = p.kids.map((kid) => 2 * along(kid, p.angle) * slack);
      let from = -room.reduce((sum, w) => sum + w, 0) / 2;
      p.kids.forEach((kid, i) => {
        want.set(kid, p.angle + (from + room[i] / 2) / R);
        from += room[i];
      });
    }
    const n = ring.length;
    const a = ring.map((v) => want.get(v));
    const sep = (i, j) =>
      ((along(ring[i], a[i]) + along(ring[j], a[j])) * slack) / R;
    const first = START + (along(ring[0], START) * slack) / R;
    const last = START + 2 * Math.PI - (along(ring[n - 1], START) * slack) / R;
    // As close to where each node wants to be as the gaps allow,
    // in order: pool-adjacent-violators on the shifted targets.
    const shift = [0];
    for (let i = 1; i < n; i++) shift[i] = shift[i - 1] + sep(i - 1, i);
    const pools = [];
    for (let i = 0; i < n; i++) {
      pools.push({ sum: want.get(ring[i]) - shift[i], count: 1 });
      while (pools.length > 1) {
        const top = pools.at(-1);
        const below = pools.at(-2);
        if (below.sum / below.count <= top.sum / top.count) break;
        below.sum += top.sum;
        below.count += top.count;
        pools.pop();
      }
    }
    let i = 0;
    for (const pool of pools) {
      const value = Math.min(
        Math.max(pool.sum / pool.count, first),
        Math.max(first, last - shift[n - 1])
      );
      for (let k = 0; k < pool.count; k++, i++) a[i] = value + shift[i];
    }
    ring.forEach((v, i) => {
      v.angle = a[i];
      v.x = R * Math.cos(a[i]);
      v.y = R * Math.sin(a[i]);
    });
  };
  const box = (v) => [
    v.x - v.half,
    v.y - v.r,
    v.x + v.half,
    v.y + v.r + v.below,
  ];
  const touch = (p, q) =>
    p[0] < q[2] + gap &&
    q[0] < p[2] + gap &&
    p[1] < q[3] + gap &&
    q[1] < p[3] + gap;
  tree.x = 0;
  tree.y = 0;
  const rings = [0];
  const placed = [box(tree)];
  for (let d = 1; d < byDepth.length; d++) {
    const ring = byDepth[d];
    const most = (list) => Math.max(...list.map((v) => v.r));
    let R = rings[d - 1] + most(byDepth[d - 1]) + most(ring) + gap;
    for (let tries = 0; tries < 300; tries++) {
      // Arcs are a little longer than the straight gaps between
      // neighbours: leave some slack, more if it still clashes.
      fan(ring, R, 1.08 + tries * 0.02);
      const boxes = ring.map(box);
      const clash = boxes.some(
        (p, i) =>
          placed.some((q) => touch(p, q)) ||
          boxes.some((q, j) => j > i && touch(p, q))
      );
      if (!clash) break;
      R += 4;
    }
    rings[d] = R;
    placed.push(...ring.map(box));
  }
  const all = byDepth.flat();
  const x0 = Math.min(...all.map((v) => v.x - v.half));
  const y0 = Math.min(...all.map((v) => v.y - v.r));
  const x1 = Math.max(...all.map((v) => v.x + v.half));
  const y1 = Math.max(...all.map((v) => v.y + v.r + v.below));
  for (const v of all) {
    v.x -= x0;
    v.y -= y0;
  }
  return { width: x1 - x0, height: y1 - y0, rings };
};

export const find = (root, path) =>
  path === "" ? root : path.split(".").reduce((node, i) => node?.k?.[i], root);

/** "#1–2,8": the stroke numbers, short. */
export const rangeText = (s) => {
  const runs = [];
  for (const i of s) {
    const last = runs.at(-1);
    if (last && i === last[1] + 1) last[1] = i;
    else runs.push([i, i]);
  }
  return `#${runs
    .map(([a, b]) => (a === b ? `${a + 1}` : `${a + 1}–${b + 1}`))
    .join(",")}`;
};

export const strokeText = (s) => {
  const runs = [];
  for (const i of s) {
    const last = runs.at(-1);
    if (last && i === last[1] + 1) last[1] = i;
    else runs.push([i, i]);
  }
  const text = runs
    .map(([a, b]) => (a === b ? `${a + 1}` : `${a + 1}–${b + 1}`))
    .join(", ");
  return `${s.length === 1 ? "stroke" : "strokes"} ${text}`;
};

/** A square viewBox around these strokes' boxes. */
export const viewBox = (s, boxes) => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const i of s) {
    x0 = Math.min(x0, boxes[i][0]);
    y0 = Math.min(y0, boxes[i][1]);
    x1 = Math.max(x1, boxes[i][2]);
    y1 = Math.max(y1, boxes[i][3]);
  }
  const side = Math.max(x1 - x0, y1 - y0, s.length === 1 ? 34 : 22) + 8;
  const x = (x0 + x1) / 2 - side / 2;
  const y = (y0 + y1) / 2 - side / 2;
  return [x, y, side, side].map((v) => v.toFixed(1)).join(" ");
};

/**
 * kanji-glyph-graph for the DOM: render(element, props) draws a kanji's graph
 * into the element, and draws it again whenever it is called with new props.
 * The props are in README.md. Pair it with style.css.
 */

import * as core from "../core/index.js";

const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c]
  );

const LABELS = {
  group: "group",
  wraps: "wraps around other parts",
  types: "Part types",
};

// Each stroke's box ([x0, y0, x1, y1]), measured once per strokes array.
const boxesCache = new WeakMap();
const boxesOf = (strokes) => {
  if (boxesCache.has(strokes)) return boxesCache.get(strokes);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.style.cssText =
    "position:absolute;width:0;height:0;visibility:hidden;pointer-events:none";
  svg.innerHTML = strokes.map((d) => `<path d="${esc(d)}"/>`).join("");
  document.body.append(svg);
  const boxes = [...svg.children].map((path) => {
    const b = path.getBBox();
    return [b.x, b.y, b.x + b.width, b.y + b.height];
  });
  svg.remove();
  boxesCache.set(strokes, boxes);
  return boxes;
};

export const render = (el, given) => {
  const props = { ...given, open: given.open ?? new Set() };
  const labels = { ...LABELS, ...props.labels };
  const { graph, strokes } = props;
  const boxes = props.boxes ?? boxesOf(strokes);
  const show = {
    partKeyword: true,
    partCharacter: true,
    svgStrokeOrder: true,
    strokeOrderRange: true,
    wrapIndicator: true,
    ...props.show,
  };
  // Sizes are CSS variables, like the colours.
  const style = getComputedStyle(el);
  const sizeOf = (name, fallback) =>
    parseFloat(style.getPropertyValue(name)) || fallback;
  const sizes = {
    root: sizeOf("--gg-root-size", 136),
    part: sizeOf("--gg-part-size", 72),
    stroke: sizeOf("--gg-stroke-size", 44),
  };
  const root =
    props.breakdownType === "II" ? (graph.typeII ?? graph.typeI) : graph.typeI;
  const max = core.depth(root);
  const level = Math.min(
    props.level === "all" ? Infinity : (props.level ?? Infinity),
    max
  );
  const tree = core.visible(root, level, props.open);
  const lit =
    props.selected == null
      ? null
      : new Set(core.find(root, props.selected)?.s ?? []);
  const nameOf = (part) =>
    show.partKeyword ? (props.getKanjiPartLabel?.(part) ?? "") : "";
  const labelOf = (node) => {
    if (!show.partKeyword) return "";
    const kind = core.kindOf(node);
    if (kind === "stroke") return props.getSingleStrokeLabel?.(node.t) ?? "";
    if (kind === "group") return labels.group;
    return nameOf(node.n);
  };
  // Everything about a node in one badge: "冂 border enclosure
  // #1–2,8*". Each piece can be turned off with `show`.
  const badgeOf = (node, top) => {
    const kind = top ? "part" : core.kindOf(node);
    return {
      kind,
      char:
        kind === "part" && show.partCharacter
          ? top
            ? graph.kanji
            : node.n
          : "",
      name: top ? nameOf(graph.kanji) : labelOf(node),
      range: show.strokeOrderRange ? core.rangeText(node.s) : "",
      star: node.w && show.wrapIndicator ? "*" : "",
    };
  };
  // The badge: what the part is, then "+2" or "−" at its end to
  // show or hide the part's own parts. Tapping the text selects the
  // part, like tapping its tile.
  // The part's types, floating under its badge ("K R C"): the app's
  // showPartTypeIconLabel gives the label, or is null for none.
  const typesOf = (v) => {
    const part = v.depth === 0 ? graph.kanji : v.node.n;
    if (part == null) return "";
    return props.showPartTypeIconLabel?.(part) ?? "";
  };
  const badge = (b, v) => {
    const types = typesOf(v);
    const tags = types
      ? `<button type="button" class="gg-types" data-types="${v.path}" aria-label="${esc(labels.types)}: ${esc(types)}">${esc(types)}</button>`
      : "";
    const info =
      b.char || b.name || b.range || b.star
        ? `<span class="gg-info" data-path="${v.path}">${b.char ? `<b lang="ja">${esc(b.char)}</b>` : ""}${
            b.name ? `<span>${esc(b.name)}</span>` : ""
          }${
            b.range || b.star
              ? `<small>${esc(b.range)}${b.star ? `<i title="${esc(labels.wraps)}">*</i>` : ""}</small>`
              : ""
          }</span>`
        : "";
    const more = v.toggle
      ? `<button type="button" class="gg-more" data-toggle="${v.path}" aria-label="${
          v.toggle === "open" ? "Show" : "Hide"
        } the parts of this part">${v.toggle === "open" ? `+${v.hidden}` : "−"}</button>`
      : "";
    return info || more || tags
      ? `<span class="gg-badge">${info}${more}${tags}</span>`
      : "";
  };

  // Only the selection changed: light up strokes in place, so the
  // colours ease instead of the whole graph being drawn again.
  const scene = JSON.stringify([
    graph.kanji,
    props.host,
    props.breakdownType,
    props.layout,
  ]);
  const key = JSON.stringify([
    scene,
    level,
    [...props.open].sort(),
    show,
    sizes,
    props.getKanjiPartLabel != null,
    props.getSingleStrokeLabel != null,
    props.showPartTypeIconLabel != null,
    props.getKanjiPartClassName != null,
  ]);
  el.ggProps = props;
  el.ggRoot = root;
  if (el.ggKey === key) {
    el.querySelectorAll("svg[data-whole]").forEach((svg) => {
      svg.toggleAttribute("data-lit", lit != null);
      svg
        .querySelectorAll("[data-i]")
        .forEach((n) =>
          n.classList.toggle("on", lit != null && lit.has(Number(n.dataset.i)))
        );
    });
    el.querySelectorAll("[data-path][aria-pressed]").forEach((n) =>
      n.setAttribute("aria-pressed", String(n.dataset.path === props.selected))
    );
    return;
  }
  // Same kanji and layout as before: only parts that just opened
  // fade in. Anything else fades in whole.
  const before = el.ggScene === scene ? el.ggShown : null;
  // Dragging a size slider redraws without any motion.
  const resized = before != null && el.ggSizes !== JSON.stringify(sizes);
  const shown = new Set();
  const fresh = (path) => {
    shown.add(path);
    return before != null && !resized && !before.has(path) ? " gg-new" : "";
  };

  // The whole kanji (or the part shown), numbered and lit up.
  const whole = () => {
    const numbers = show.svgStrokeOrder
      ? root.s
          .map((i) => {
            const m = /^\s*[Mm]\s*([-\d.]+)[\s,]*([-\d.]+)/.exec(strokes[i]);
            return m
              ? `<text data-i="${i}" class="${lit?.has(i) ? "on" : ""}" x="${(Number(m[1]) - 6.5).toFixed(1)}" y="${(Number(m[2]) + 2.5).toFixed(1)}">${i + 1}</text>`
              : "";
          })
          .join("")
      : "";
    const box =
      graph.kanji === (props.host ?? graph.kanji)
        ? "0 0 109 109"
        : core.viewBox(root.s, boxes);
    return `<svg class="gg-glyph" data-whole viewBox="${box}" ${lit ? "data-lit" : ""} role="img" aria-label="${esc(graph.kanji)}${
      show.svgStrokeOrder ? ", strokes numbered in order" : ""
    }">${root.s
      .map(
        (i) =>
          `<path data-i="${i}" class="${lit?.has(i) ? "on" : ""}" d="${esc(strokes[i])}"/>`
      )
      .join("")}${numbers}</svg>`;
  };
  const part = (node) =>
    `<svg class="gg-glyph" viewBox="${core.viewBox(node.s, boxes)}" aria-hidden="true">${node.s
      .map((i) => `<path d="${esc(strokes[i])}"/>`)
      .join("")}</svg>`;
  // The tile: the part's strokes. It is the part's button.
  const tile = (v, b) => {
    const top = v.depth === 0;
    const label = `${top ? graph.kanji : (v.node.n ?? "")} ${b.name} ${core.strokeText(v.node.s)}`;
    return `<button type="button" class="gg-tile" data-path="${v.path}" aria-pressed="${props.selected === v.path}" aria-label="${esc(label.replace(/\s+/g, " ").trim())}">${top ? whole() : part(v.node)}</button>`;
  };
  // The app's class for a part, e.g. its sound part in this kanji.
  // Single strokes and unnamed groups have no character, so none.
  const classOf = (v) => {
    const part = v.depth === 0 ? graph.kanji : v.node.n;
    const cls =
      part == null ? null : props.getKanjiPartClassName?.(part, graph.kanji);
    return cls ? ` ${esc(cls)}` : "";
  };
  // One node, the same in every layout: its tile, then its badge.
  // The kanji (the root) has its badge as a bar under its tile.
  const node = (v, cls = "") => {
    const top = v.depth === 0;
    const b = badgeOf(v.node, top);
    return `<div class="gg-node${top ? " gg-top" : ""}${cls}${classOf(v)}" data-move="${v.path}" data-kind="${b.kind}">${tile(v, b)}${badge(b, v)}</div>`;
  };

  // ---- list: the kanji on top, then an indented tree ----
  const list = () => {
    const rows = core.rows(tree).map((row) => {
      const b = badgeOf(row.node);
      return `<li class="gg-row${fresh(row.path)}" data-move="${row.path}" data-kind="${b.kind}">${row.guides
        .map((g) => `<span class="gg-guide" data-g="${g}"></span>`)
        .join("")}
        <div class="gg-item${classOf(row)}" data-path="${row.path}">${tile(row, b)}${badge(b, row)}</div></li>`;
    });
    return `<div class="gg-head">${node(tree)}</div><ul class="gg-tree">${rows.join("")}</ul>`;
  };

  // ---- tree: top-down, nodes joined by square lines ----
  const org = () => {
    const item = (v) =>
      `<li class="${fresh(v.path).trim()}">${node(v)}${v.kids.length ? `<ul>${v.kids.map(item).join("")}</ul>` : ""}</li>`;
    return `<div class="gg-scroll gg-org"><ul>${item(tree)}</ul></div>`;
  };

  // ---- bubbles: the kanji in the middle, its parts around it ----
  // The same nodes as the tree. They are drawn first, then measured
  // and placed in rings (see `place` below).
  let place = null;
  const bubbles = () => {
    const all = [];
    const flat = (v) => {
      all.push(v);
      v.kids.forEach(flat);
    };
    flat(tree);
    place = (box) => {
      const PAD = 12;
      const nodes = new Map(
        [...box.querySelectorAll(".gg-node")].map((n) => [n.dataset.move, n])
      );
      const { width, height, rings } = core.radial(tree, (v) => {
        const n = nodes.get(v.path);
        const t = n.querySelector(".gg-tile");
        const b = n.querySelector(".gg-badge");
        const side =
          t.offsetWidth ||
          (v.depth === 0
            ? sizes.root
            : core.kindOf(v.node) === "stroke"
              ? sizes.stroke
              : sizes.part);
        const end = t.offsetTop + t.offsetHeight;
        // The types hang under the badge: count them too.
        const tags = b?.querySelector(".gg-types");
        const bottom = b
          ? b.offsetTop +
            Math.max(
              b.offsetHeight,
              tags ? tags.offsetTop + tags.offsetHeight : 0
            )
          : end;
        // Where the badge starts, from the tile's centre: the lines
        // stop there too (see `clear` below).
        v.top = b ? b.offsetTop - t.offsetTop - t.offsetHeight / 2 : side / 2;
        return {
          r: side / 2,
          label: b ? b.offsetWidth : 0,
          below: Math.max(0, bottom - end),
        };
      });
      for (const v of all) {
        const n = nodes.get(v.path);
        const t = n.querySelector(".gg-tile");
        n.style.left = `${(PAD + v.x - n.offsetWidth / 2).toFixed(1)}px`;
        n.style.top = `${(PAD + v.y - v.r - t.offsetTop).toFixed(1)}px`;
      }
      box.style.width = `${Math.ceil(width) + 2 * PAD}px`;
      box.style.height = `${Math.ceil(height) + 2 * PAD}px`;
      const f = (n) => n.toFixed(1);
      // Faint orbits, one per ring.
      const orbits = rings
        .slice(1)
        .map(
          (ring) =>
            `<circle class="gg-orbit" cx="${f(PAD + tree.x)}" cy="${f(PAD + tree.y)}" r="${f(ring)}"/>`
        )
        .join("");
      // How far along (ux, uy) a line from node n's centre is clear
      // of it, as a share of (ux, uy): past its tile (the kanji's is
      // square, a part's round) and, going down, past its badge and
      // the part types under it, 4px out.
      const clear = (n, ux, uy) => {
        const tile =
          n.depth === 0
            ? Math.min((n.r + 4) / Math.abs(ux), (n.r + 4) / Math.abs(uy))
            : (n.r + 4) / Math.hypot(ux, uy);
        if (uy <= 0 || Math.abs((ux * n.top) / uy) > n.half + 4) return tile;
        return Math.max(
          tile,
          Math.min((n.r + n.below + 4) / uy, (n.half + 4) / Math.abs(ux))
        );
      };
      // A line from each part to its own parts, dashed like the
      // tree's, between the two nodes' edges.
      const edges = all
        .flatMap((v) =>
          v.kids.map((kid) => {
            const dx = kid.x - v.x;
            const dy = kid.y - v.y;
            const d = Math.hypot(dx, dy) || 1;
            const a = clear(v, dx, dy);
            const b = clear(kid, -dx, -dy);
            const length = d * (1 - a - b);
            if (length <= 0) return "";
            return `<i class="gg-edge" data-a="${v.path}" data-b="${kid.path}" style="left:${f(PAD + v.x + dx * a)}px;top:${f(PAD + v.y + dy * a)}px;width:${f(length)}px;transform:rotate(${Math.atan2(dy, dx).toFixed(4)}rad)"></i>`;
          })
        )
        .join("");
      box.insertAdjacentHTML(
        "afterbegin",
        `<svg class="gg-orbits" aria-hidden="true">${orbits}</svg>${edges}`
      );
    };
    return `<div class="gg-scroll"><div class="gg-bub">${all
      .map((v) => node(v, fresh(v.path)))
      .join("")}</div></div>`;
  };

  const body =
    props.layout === "tree"
      ? org()
      : props.layout === "bubbles"
        ? bubbles()
        : list();
  // Where things were on screen, to slide them from there.
  const at = (n) => {
    const r = (n.querySelector(".gg-tile") ?? n).getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  const was = new Map();
  const old = [];
  let anchor = null;
  if (before != null) {
    el.querySelectorAll("[data-move]").forEach((n) => {
      was.set(n.dataset.move, at(n));
      old.push({ n, rect: n.getBoundingClientRect() });
    });
    const oldRoot = el.querySelector(".gg-scroll .gg-top");
    if (oldRoot) anchor = at(oldRoot)[0];
  }
  el.innerHTML = `<div class="gg ${esc(props.className ?? "")}"><div class="gg-body${
    before == null ? " gg-fade" : ""
  }">${body}</div></div>`;
  el.ggKey = key;
  el.ggScene = scene;
  el.ggShown = shown;
  el.ggSizes = JSON.stringify(sizes);
  const bub = el.querySelector(".gg-bub");
  if (bub) place(bub);

  // A wide graph scrolls: keep the kanji where it was, or centre it.
  const scroller = el.querySelector(".gg-scroll");
  const rootNow = scroller?.querySelector(".gg-top");
  if (rootNow) {
    const box = scroller.getBoundingClientRect();
    scroller.scrollLeft +=
      at(rootNow)[0] - (anchor ?? box.left + box.width / 2);
  }
  if (before != null && !resized) {
    const moved = new Set();
    el.querySelectorAll("[data-move]").forEach((n) => {
      const from = was.get(n.dataset.move);
      if (!from) {
        moved.add(n.dataset.move);
        n.classList.add("gg-new");
        return;
      }
      const [x, y] = at(n);
      const dx = from[0] - x;
      const dy = from[1] - y;
      if (Math.abs(dx) + Math.abs(dy) < 0.5) return;
      moved.add(n.dataset.move);
      n.style.setProperty("--dx", `${dx.toFixed(1)}px`);
      n.style.setProperty("--dy", `${dy.toFixed(1)}px`);
      n.classList.add("gg-moved");
    });
    el.querySelectorAll(".gg-edge").forEach((e) => {
      if (moved.has(e.dataset.a) || moved.has(e.dataset.b)) {
        e.classList.add("gg-new");
      }
    });
    if (moved.size) {
      el.querySelectorAll(".gg-orbit").forEach((o) =>
        o.classList.add("gg-new")
      );
      // Tree lines are drawn by CSS: fade them in once parts move.
      el.querySelector(".gg-org")?.classList.add("gg-relined");
    }
    // Parts that just closed: a copy fades out where each one was.
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const now = new Set(
        [...el.querySelectorAll("[data-move]")].map((n) => n.dataset.move)
      );
      // In bubbles the copy goes among the other nodes, so it keeps
      // their look.
      const host = bub ?? el.querySelector(".gg");
      const hostBox = host.getBoundingClientRect();
      for (const { n, rect } of old) {
        if (now.has(n.dataset.move)) continue;
        const ghost = n.cloneNode(true);
        ghost.classList.remove("gg-new", "gg-moved");
        ghost.classList.add("gg-gone");
        ghost.removeAttribute("data-move");
        ghost.setAttribute("aria-hidden", "true");
        ghost.inert = true;
        Object.assign(ghost.style, {
          position: "absolute",
          left: `${rect.left - hostBox.left}px`,
          top: `${rect.top - hostBox.top}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          margin: "0",
          listStyle: "none",
        });
        host.append(ghost);
        ghost.addEventListener("animationend", () => ghost.remove(), {
          once: true,
        });
      }
    }
  }

  // One set of listeners per element; they read the latest props.
  if (el.ggBound) return;
  el.ggBound = true;
  const act = (t) => {
    const p = el.ggProps;
    // Tell the app what was tapped, and what it does.
    const path = t.dataset.toggle ?? t.dataset.types ?? t.dataset.path;
    const node = core.find(el.ggRoot, path);
    p.onClick?.({
      path,
      part: node?.n ?? null,
      kind: node ? core.kindOf(node) : null,
      strokes: node?.s ?? [],
      action:
        t.dataset.toggle != null
          ? p.open.has(path)
            ? "close"
            : "open"
          : t.dataset.types != null
            ? "types"
            : path === p.selected
              ? "unselect"
              : "select",
      // What was tapped, to place a popover by.
      anchor: t,
    });
    // The types only tell the app; they change nothing here.
    if (t.dataset.types != null) return;
    if (t.dataset.toggle != null) {
      const open = new Set(p.open);
      const path = t.dataset.toggle;
      if (open.has(path)) {
        for (const o of [...open]) {
          if (o === path || o.startsWith(`${path}.`)) open.delete(o);
        }
      } else open.add(path);
      p.onChange?.({ open });
    } else if (t.dataset.path != null) {
      const path = t.dataset.path;
      p.onChange?.({
        selected: path === p.selected ? null : path,
      });
    }
  };
  el.addEventListener("click", (e) => {
    const t = e.target.closest("[data-toggle], [data-types], [data-path]");
    if (t && el.contains(t)) act(t);
  });
};

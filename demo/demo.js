/**
 * The demo page (GitHub Pages): uses the package the way an app would. The
 * bar above the graph, the settings and the part types popover are the
 * page's own, as they would be an app's.
 */

import { codeOf, depth, graphFromData, strokesFromSvg } from "./core/index.js";
import { render } from "./dom/index.js";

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

const $ = (s) => document.querySelector(s);
const EXAMPLES = [..."国冏田車商帝東門以語"];
// demo.json (build/build-site.mjs): the kanji, the first kanji that has
// each part that is not a kanji, and the page's own labels.
let data = null;
let kanjiSet = null;
const state = {
  char: null,
  type: "I",
  level: 2,
  selected: null,
  open: new Set(),
  layout: "list",
  look: "dark",
  show: {
    partKeyword: true,
    partCharacter: true,
    svgStrokeOrder: true,
    strokeOrderRange: true,
    wrapIndicator: true,
    types: true,
    sound: true,
  },
  sizes: { root: 136, part: 72 },
  panel: false,
};
const SIZES = [
  ["root", "Kanji size", "--gg-root-size", 80, 220],
  ["part", "Part size", "--gg-part-size", 48, 120],
];
const LEVELS = [1, 2, 3, Infinity];
const HINTS = {
  I: "Type I: parts may wrap around others (国 = 囗 + 玉)",
  II: "Type II: only strokes written in a row (国 = 冂 + 玉 + 一)",
};
const icon = (body) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
const COG = icon(
  '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>'
);
const LAYOUTS = [
  [
    "list",
    "List",
    icon(
      '<path d="M4 4v16M4 8h4M4 16h4M11 8h9M11 16h9"/><circle cx="4" cy="4" r=".5"/>'
    ),
  ],
  [
    "tree",
    "Tree",
    icon(
      '<rect x="9" y="3" width="6" height="5" rx="1.5"/><rect x="3" y="16" width="6" height="5" rx="1.5"/><rect x="15" y="16" width="6" height="5" rx="1.5"/><path d="M12 8v4M6 16v-4h12v4"/>'
    ),
  ],
  [
    "bubbles",
    "Bubbles",
    icon(
      '<circle cx="12" cy="12" r="3.5"/><circle cx="4.5" cy="5.5" r="2"/><circle cx="19.5" cy="5.5" r="2"/><circle cx="12" cy="20.5" r="2"/><path d="M9.4 9.6 6 7M14.6 9.6 18 7M12 15.5v3"/>'
    ),
  ],
];
const SETTINGS = [
  [
    "Look",
    "look",
    [
      ["dark", "Dark"],
      ["plain", "Plain"],
    ],
  ],
];
const SHOW = [
  ["partKeyword", "Names"],
  ["partCharacter", "Characters"],
  ["svgStrokeOrder", "Stroke numbers"],
  ["strokeOrderRange", "Stroke ranges"],
  ["wrapIndicator", "Wraps"],
  ["types", "Part types"],
  ["sound", "Sound parts"],
];
try {
  const saved = JSON.parse(
    localStorage.getItem("kanji-glyph-graph-demo") ?? "{}"
  );
  if (LAYOUTS.some(([value]) => value === saved.layout)) {
    state.layout = saved.layout;
  }
  if (saved.level === "all" || LEVELS.includes(saved.level)) {
    state.level = saved.level === "all" ? Infinity : saved.level;
  }
  for (const [, key, choices] of SETTINGS) {
    if (choices.some(([value]) => value === saved[key])) {
      state[key] = saved[key];
    }
  }
  for (const [key] of SHOW) {
    if (typeof saved.show?.[key] === "boolean") {
      state.show[key] = saved.show[key];
    }
  }
  for (const [key, , , min, max] of SIZES) {
    const n = saved.sizes?.[key];
    if (Number.isFinite(n) && n >= min && n <= max) state.sizes[key] = n;
  }
} catch {}
const save = () => {
  try {
    localStorage.setItem(
      "kanji-glyph-graph-demo",
      JSON.stringify({
        level: state.level === Infinity ? "all" : state.level,
        layout: state.layout,
        look: state.look,
        show: state.show,
        sizes: state.sizes,
      })
    );
  } catch {}
};

const load = async () => {
  data = await (await fetch("demo.json")).json();
  kanjiSet = new Set(data.kanji);
  $("#count").textContent =
    `${data.kanji.length.toLocaleString()} kanji. The bar is the app's; the component below it only draws the graph.`;
};
const findByName = (node, name) => {
  if (node == null) return null;
  if (node.n === name) return node;
  for (const kid of node.k ?? []) {
    const hit = findByName(kid, name);
    if (hit) return hit;
  }
  return null;
};
// A part that is not a kanji (冏) shows as it is inside a kanji. The page
// loads what an app would: the kanji's data file and its KanjiVG SVG.
let view = null;
let opening = null;
const open = async (char) => {
  const host = kanjiSet.has(char) ? char : data.hostOf[char];
  if (host == null) {
    $("#hits").innerHTML =
      `<p class="note">${esc(char)}: not a kanji here, and no kanji has it as a part.</p>`;
    return;
  }
  opening = char;
  const [file, svg] = await Promise.all([
    fetch(`data/${codeOf(host)}.json`).then((res) => res.json()),
    fetch(`svg/${codeOf(host)}.svg`).then((res) => res.text()),
  ]);
  // A kanji asked for later wins.
  if (opening !== char) return;
  const graph = graphFromData(host, file);
  const typeI = host === char ? graph.typeI : findByName(graph.typeI, char);
  const typeII = host === char ? graph.typeII : findByName(graph.typeII, char);
  $("#hits").innerHTML =
    host === char
      ? ""
      : `<p class="note">Not one of the kanji: shown as the part of ${esc(host)}.</p>`;
  view = {
    graph: { kanji: char, typeI, typeII },
    host,
    strokes: strokesFromSvg(svg),
  };
  state.char = char;
  state.selected = null;
  state.open = new Set();
  draw();
  const id = `u${char.codePointAt(0).toString(16)}`;
  if (location.hash.slice(1) !== id) location.hash = id;
};
const draw = () => {
  document.body.className = `look-${state.look}`;
  $("#opts").innerHTML = SETTINGS.map(
    ([title, key, choices]) =>
      `<span>${title}</span><div class="seg" role="group" aria-label="${title}">${choices
        .map(
          ([value, text]) =>
            `<button type="button" data-setting="${key}" data-value="${String(value)}" aria-pressed="${state[key] === value}">${text}</button>`
        )
        .join("")}</div>`
  ).join("");
  for (const [key, , name] of SIZES) {
    $("#gg").style.setProperty(name, `${state.sizes[key]}px`);
  }
  if (!view) return;
  const { typeI, typeII } = view.graph;
  const max = depth(state.type === "II" ? (typeII ?? typeI) : typeI);
  const level = Math.min(state.level, max);
  // The app's toolbar: settings · type · layout · levels. The
  // cog opens everything else.
  const dot = '<span class="dot" aria-hidden="true"></span>';
  $("#controls").innerHTML = `<div class="bar">
    <button type="button" class="cog" data-panel aria-expanded="${state.panel}" aria-controls="gg-panel" aria-label="Settings" title="Settings">${COG}</button>
    ${dot}
    <div class="seg" role="group" aria-label="Type">${["I", "II"]
      .map(
        (t) =>
          `<button type="button" data-type="${t}" aria-pressed="${state.type === t}" title="${esc(
            t === "II" && typeII == null
              ? "Type II: the same as Type I here"
              : HINTS[t]
          )}">${t}</button>`
      )
      .join("")}</div>
    ${dot}
    <div class="seg" role="group" aria-label="Layout">${LAYOUTS.map(
      ([value, text, svg]) =>
        `<button type="button" data-layout="${value}" aria-pressed="${state.layout === value}" aria-label="${text}" title="${text}">${svg}</button>`
    ).join("")}</div>
    ${dot}
    <div class="seg levels" role="group" aria-label="Levels">${LEVELS.map(
      (n) =>
        `<button type="button" data-level="${n}" aria-pressed="${
          n === Infinity ? level === max : n === level && n < max
        }" ${n !== Infinity && n >= max ? "disabled" : ""}>${
          n === Infinity ? "All" : n
        }</button>`
    ).join("")}</div>
  </div>${
    state.panel
      ? `<div class="panel gg-fade" id="gg-panel">
      <span>Show</span><div class="seg" role="group" aria-label="Show">${SHOW.map(
        ([key, text]) =>
          `<button type="button" data-show="${key}" aria-pressed="${state.show[key]}">${text}</button>`
      ).join("")}</div>${SIZES.map(
        ([key, text, , min, max]) =>
          `<label for="size-${key}">${text}</label><div class="size"><input id="size-${key}" type="range" min="${min}" max="${max}" step="4" value="${state.sizes[key]}" data-size="${key}"><output for="size-${key}">${state.sizes[key]}px</output></div>`
      ).join("")}
    </div>`
      : ""
  }`;
  render($("#gg"), {
    ...view,
    layout: state.layout,
    breakdownType: state.type,
    level: state.level,
    selected: state.selected,
    open: state.open,
    show: { ...state.show, types: undefined, sound: undefined },
    getSingleStrokeLabel: (type) => data.strokeNames[type],
    getKanjiPartLabel: (part) => data.keywords[part],
    showPartTypeIconLabel: state.show.types
      ? (part) =>
          [...(data.partTypes?.[part] ?? "")]
            .map((c) => c.toUpperCase())
            .join(" ")
      : null,
    getKanjiPartClassName: state.show.sound
      ? (part, kanji) => (data.soundParts?.[kanji] === part ? "kh-sound" : null)
      : null,
    onChange: (change) => {
      Object.assign(state, change);
      draw();
    },
    onClick: ({ anchor, ...hit }) => {
      lastClick = hit;
      if (hit.action === "types") {
        openTypes(hit, anchor);
        updateCode();
      }
    },
  });
  updateCode();
};
let lastClick = null;
// The app's popover for a part's types: placed under the tags.
const TYPE_TEXT = {
  k: ["K", "Kanji", "It is a kanji of its own."],
  r: ["R", "Radical", "It is one of the traditional radicals."],
  c: ["C", "Component", "It is in Scott Oglesby's list of components."],
};
const closeTypes = () => document.querySelector(".pop")?.remove();
const openTypes = (hit, anchor) => {
  closeTypes();
  const part = hit.part ?? view.graph.kanji;
  const pop = document.createElement("div");
  pop.className = "pop gg-fade";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", `${part}: part types`);
  pop.innerHTML = `<h4><span lang="ja">${esc(part)}</span> ${esc(data.keywords[part] ?? "")}</h4>${[
    ...(data.partTypes?.[part] ?? ""),
  ]
    .map((c) => {
      const [letter, name, text] = TYPE_TEXT[c];
      return `<p><b>${letter} · ${name}</b>: ${text}</p>`;
    })
    .join("")}`;
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  const w = pop.offsetWidth;
  pop.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + scrollX}px`;
  pop.style.top = `${r.bottom + 8 + scrollY}px`;
};
addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeTypes();
});
document.addEventListener("click", (e) => {
  if (!e.target.closest(".pop, .gg-types")) closeTypes();
});
const updateCode = () => {
  if (!view) return;
  const lv = state.level === Infinity ? `"all"` : `{${state.level}}`;
  $("#code").textContent = [
    ...(view.host === state.char
      ? []
      : [`// ${state.char} is not a kanji: shown as the part of ${view.host}`]),
    "<KanjiGlyphGraph",
    `  graph={graphFromData("${view.host}", data)}`,
    "  strokes={strokesFromSvg(svg)}",
    `  layout="${state.layout}"`,
    `  breakdownType="${state.type}"`,
    `  level=${lv}`,
    `  selected=${state.selected == null ? "{null}" : `"${state.selected}"`}`,
    ...(() => {
      const off = SHOW.filter(
        ([key]) => key !== "types" && key !== "sound" && !state.show[key]
      ).map(([key]) => `${key}: false`);
      return off.length ? [`  show={{ ${off.join(", ")} }}`] : [];
    })(),
    "  getKanjiPartLabel={(part) => partLabels[part]}",
    "  getSingleStrokeLabel={(strokeType) => strokeLabels[strokeType]}",
    state.show.types
      ? '  showPartTypeIconLabel={(part) => typeLabels[part]} // "K R C"'
      : "  showPartTypeIconLabel={null}",
    ...(state.show.sound
      ? [
          "  getKanjiPartClassName={(part, kanji) =>",
          '    soundParts[kanji] === part ? "kh-sound" : null} // lime border',
        ]
      : ["  getKanjiPartClassName={null}"]),
    "  onChange={setState}",
    "  onClick={(hit) => console.log(hit)}",
    `  style={{ "--gg-root-size": "${state.sizes.root}px", "--gg-part-size": "${state.sizes.part}px" }}`,
    "/>",
    ...(lastClick
      ? ["", `// The last onClick: ${JSON.stringify(lastClick)}`]
      : []),
  ].join("\n");
};

const kanjiChip = (k) =>
  `<button type="button" data-k="${esc(k)}"><span lang="ja">${esc(k)}</span><small>${esc(data.keywords[k] ?? "")}</small></button>`;
const search = (value, go) => {
  const text = value.trim();
  if (!text || !data) return;
  for (const c of text) {
    if (kanjiSet.has(c) || data.hostOf[c] != null) {
      open(c);
      return;
    }
  }
  if (/^[\p{L}\s'-]+$/u.test(text) && !/\p{Script=Han}/u.test(text)) {
    const word = text.toLowerCase();
    const hits = data.kanji.filter((k) =>
      (data.keywords[k] ?? "").toLowerCase().includes(word)
    );
    $("#hits").innerHTML = hits.length
      ? hits.slice(0, 24).map(kanjiChip).join("")
      : `<p class="note">No kanji has that keyword.</p>`;
    if (go && hits.length) open(hits[0]);
    return;
  }
  $("#hits").innerHTML = `<p class="note">${esc(text)}: not found.</p>`;
};

$("#find").addEventListener("submit", (e) => {
  e.preventDefault();
  search($("#q").value, true);
});
$("#q").addEventListener("input", (e) => search(e.target.value, false));
document.addEventListener("click", (e) => {
  const chip = e.target.closest("button[data-k]");
  if (chip && data) {
    open(chip.dataset.k);
    return;
  }
  const refocus = (selector) => $(selector)?.focus();
  if (e.target.closest("#controls button[data-panel]")) {
    state.panel = !state.panel;
    draw();
    refocus("#controls button[data-panel]");
    return;
  }
  const layout = e.target.closest("#controls button[data-layout]");
  if (layout) {
    state.layout = layout.dataset.layout;
    save();
    draw();
    refocus(`#controls button[data-layout="${state.layout}"]`);
    return;
  }
  const type = e.target.closest("#controls button[data-type]");
  if (type) {
    Object.assign(state, {
      type: type.dataset.type,
      selected: null,
      open: new Set(),
    });
    draw();
    return;
  }
  const levelButton = e.target.closest("#controls button[data-level]");
  if (levelButton) {
    Object.assign(state, {
      level: Number(levelButton.dataset.level),
      open: new Set(),
    });
    save();
    draw();
    return;
  }
  const toggle = e.target.closest("button[data-show]");
  if (toggle) {
    const key = toggle.dataset.show;
    state.show = { ...state.show, [key]: !state.show[key] };
    save();
    draw();
    refocus(`#controls button[data-show="${key}"]`);
    return;
  }
  const setting = e.target.closest("button[data-setting]");
  if (setting) {
    const key = setting.dataset.setting;
    const raw = setting.dataset.value;
    state[key] = raw === "true" ? true : raw === "false" ? false : raw;
    save();
    draw();
  }
});
// Sliders: redraw while dragging, but keep focus on the slider.
$("#controls").addEventListener("input", (e) => {
  const key = e.target.dataset.size;
  if (!key) return;
  state.sizes = { ...state.sizes, [key]: Number(e.target.value) };
  e.target.nextElementSibling.textContent = `${e.target.value}px`;
  for (const [k, , name] of SIZES) {
    $("#gg").style.setProperty(name, `${state.sizes[k]}px`);
  }
  save();
  if (view) render($("#gg"), { ...$("#gg").ggProps });
  updateCode();
});
addEventListener("hashchange", () => {
  const m = /^#u([0-9a-f]+)$/.exec(location.hash);
  const char = m ? String.fromCodePoint(parseInt(m[1], 16)) : null;
  if (char && char !== state.char && data) open(char);
});

$("#chips").innerHTML = EXAMPLES.map(
  (k) =>
    `<button type="button" data-k="${k}" lang="ja" aria-label="Show ${k}">${k}</button>`
).join("");
draw();
load()
  .then(() => {
    const m = /^#u([0-9a-f]+)$/.exec(location.hash);
    open(m ? String.fromCodePoint(parseInt(m[1], 16)) : "国");
  })
  .catch((error) => {
    $("#loading").textContent = `Could not load the data: ${error.message}`;
  });

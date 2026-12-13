/**
 * output/kh-parts-review.html: one card per kanji with its KH parts, today's
 * parts (TopoKanji) and every source's list, built for reviewing on a phone.
 * Filters by how each kanji was decided, changed only, review notes
 * (raw-data/kh-parts/review-notes.json) and search; a Flag button keeps a
 * list in the browser that can be copied out. Written by build-data.mjs.
 */

const ORDER = [
  "needs an override",
  "one source, with small pieces",
  "completed missing strokes",
  "sources name the same parts",
  "KanjiVG coarsest cut",
  "one source",
  "override",
  "no parts",
  "no parts (ours)",
  "agreement (KanjiVG level)",
  "agreement",
];

const SOURCE_NAMES = {
  tk: "TopoKanji",
  ya: "yagays",
  sc: "Scott",
  hl: "hlorenzi",
  ka: "kanjium",
  kv: "KanjiVG",
};

const escape = (text) =>
  String(text).replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        ch
      ]
  );

export const renderKhPartsReview = ({
  report: fullReport,
  todayOf,
  strokesOf,
  keywordOf,
  notes = {},
}) => {
  const report = fullReport.kanji;
  const sameSet = (a, b) =>
    [...new Set(a)].sort().join(" ") === [...new Set(b)].sort().join(" ");

  const keywords = {};
  const remember = (part) => {
    if (!(part in keywords)) keywords[part] = keywordOf(part) ?? null;
  };
  const rows = Object.entries(report).map(([kanji, entry]) => {
    const today = todayOf(kanji);
    [...today, ...entry.parts].forEach(remember);
    return {
      k: kanji,
      n: Number(strokesOf(kanji)),
      how: entry.how,
      from: entry.from ? (SOURCE_NAMES[entry.from] ?? entry.from) : "",
      kh: entry.parts,
      today,
      changed: !sameSet(today, entry.parts),
      src: Object.entries(entry.sources).map(([name, s]) => [
        SOURCE_NAMES[name],
        s.list.map((part, i) => `${part}${s.strokes[i] ?? "?"}`).join(" "),
        s.check,
      ]),
      kv: entry.kv.map((cut) => cut.join(" ")),
      kvNone: entry.inKanjivg
        ? "no level with 6 or fewer named pieces"
        : "not in KanjiVG",
      note: notes[kanji] ?? "",
    };
  });
  // Doubtful decisions first; within each, changed kanji first.
  rows.sort(
    (a, b) =>
      ORDER.indexOf(a.how) - ORDER.indexOf(b.how) ||
      Number(b.changed) - Number(a.changed)
  );
  const hows = ORDER.filter((how) => rows.some((row) => row.how === how));
  const count = (test) => rows.filter(test).length;
  const filters = [
    ["notes", "Notes and flags", count((r) => r.note)],
    ["changed", "Changed", count((r) => r.changed)],
    ...hows.map((how) => [how, how, count((r) => r.how === how)]),
    ["all", "All", rows.length],
  ];
  const warnings = [
    fullReport.needsOverride.length > 0 &&
      `Need an override (7+ strokes, no parts): ${fullReport.needsOverride.join(" ")}`,
    Object.keys(fullReport.overridesFailingCheck ?? {}).length > 0 &&
      `Overrides whose strokes don't add up: ${Object.keys(fullReport.overridesFailingCheck).join(" ")}`,
  ].filter(Boolean);
  // JSON inside <script>: an escaped "<" can't end the element early.
  const data = JSON.stringify({ rows, keywords }).replace(/</g, "\\u003c");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>KH parts review</title>
<meta name="claude:search" content="A phone-friendly review of a kanji parts breakdown. Each card shows a kanji, its new KH parts with English keywords, the parts shown today, review notes and every source's list. Filter chips pick how the parts were chosen, changed kanji or kanji with notes; a Flag button builds a list to copy.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&display=swap" rel="stylesheet">
<style>
:root{color-scheme:light dark;--bg:light-dark(#e9eaec,#141517);--card:light-dark(#fff,#1d1f22);--ink:light-dark(#111,#eceef0);--mute:light-dark(#5c6068,#9aa0a8);--line:light-dark(#d4d6da,#2c2f34);--acc:#ff4f00;--accbg:light-dark(#fff0e8,#33190d);--ok:light-dark(#1d7a3a,#5fd08a);--jp:"Hiragino Sans","Noto Sans JP","Noto Sans CJK JP","Yu Gothic",sans-serif}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
html{scroll-padding-top:140px}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 Geist,system-ui,sans-serif;overflow-x:clip}
header,main,.bar{padding-left:max(16px,4vw,env(safe-area-inset-left,0px));padding-right:max(16px,4vw,env(safe-area-inset-right,0px))}
header{padding-top:28px;padding-bottom:12px;max-width:880px;margin:auto}
h1{font-size:clamp(32px,7vw,44px);line-height:1.05;font-weight:600;margin:0 0 8px}
.sum{color:var(--mute);margin:0}
.sum b{color:var(--ink);font-weight:600}
.warn{margin:10px 0 0;padding:8px 12px;border-left:4px solid var(--acc);background:var(--accbg);font-weight:500}
.bar{position:sticky;top:0;z-index:2;background:var(--bg);padding-top:10px;padding-bottom:10px;border-bottom:1px solid var(--line)}
.bar>div{max-width:880px;margin:auto;display:grid;gap:8px}
.row{display:flex;gap:8px;align-items:center}
input[type=search]{flex:1;font:inherit;font-size:16px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--ink);min-height:44px}
.scroll{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px;scrollbar-width:none}
.scroll button{flex:none}
button{font:inherit;font-size:14px;min-height:44px;padding:0 14px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--ink);cursor:pointer;white-space:nowrap}
button[aria-pressed=true]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
button:focus-visible,input:focus-visible,summary:focus-visible{outline:3px solid var(--acc);outline-offset:2px}
button small{opacity:.7;margin-left:6px;font-size:13px}
main{max-width:880px;margin:auto;padding-top:12px;padding-bottom:120px;display:grid;gap:10px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px 14px;display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 14px}
.card.flag{border-color:var(--acc);box-shadow:0 0 0 1px var(--acc)}
.k{font:56px/1 var(--jp);text-align:center}
.card>:not(.k,.kh){grid-column:1/-1}
.k small{display:block;font:500 13px Geist,system-ui,sans-serif;color:var(--mute);margin-top:6px}
.line{display:grid;grid-template-columns:44px minmax(0,1fr);align-items:center;gap:6px}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.lab{font-size:13px;color:var(--mute)}
.chip{display:inline-flex;flex-direction:column;align-items:center;border:1px solid var(--line);border-radius:8px;padding:2px 8px;min-width:40px}
.chip b{font:400 24px/1.2 var(--jp)}
.chip i{font-size:13px;font-style:normal;color:var(--mute);line-height:1.2;max-width:9em;text-align:center}
.kh .chip{border-color:var(--ink)}
.chip.nokw{border-style:dashed;border-color:var(--acc)}
.none{color:var(--mute);font-size:14px}
.same,.how{font-size:13px;color:var(--mute)}
.how b{color:var(--ink);font-weight:500}
.note{grid-column:1/-1;background:var(--accbg);border-left:4px solid var(--acc);padding:6px 10px;border-radius:4px;font-size:15px}
.acts{grid-column:1/-1;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
details{grid-column:1/-1;font-size:14px}
summary{cursor:pointer;color:var(--mute);min-height:36px;display:flex;align-items:center}
.src{display:grid;grid-template-columns:5.5em minmax(0,1fr) auto;gap:2px 8px;padding:4px 0;border-top:1px solid var(--line)}
.src span:nth-child(2){font-family:var(--jp);overflow-wrap:anywhere}
.ck{font-size:13px;color:var(--mute)}
.ck.ok{color:var(--ok)}
.more{justify-self:center;margin-top:6px}
.dock{position:fixed;left:0;right:0;bottom:0;z-index:3;background:var(--ink);color:var(--bg);padding:10px max(16px,4vw) calc(10px + env(safe-area-inset-bottom,0px));display:flex;gap:10px;align-items:center;justify-content:space-between}
.dock[hidden]{display:none}
.dock button{background:var(--acc);border-color:var(--acc);color:#fff}
.dock .ghost{background:transparent;color:var(--bg);border-color:var(--bg)}
</style>
</head>
<body>
<header>
<h1>KH parts review</h1>
<p class="sum"><b>${rows.length}</b> kanji · <b>${count((r) => r.changed)}</b> differ from today · <b>${count((r) => r.note)}</b> with Claude's notes. Dashed chips have no keyword yet. Flags and notes stay in this browser; Copy list sends them on.</p>
${warnings.map((w) => `<p class="warn">${escape(w)}</p>`).join("\n")}
</header>
<div class="bar"><div>
<div class="row"><input type="search" id="q" placeholder="Find a kanji or part" aria-label="Find a kanji or part"></div>
<div class="scroll" id="filters">${filters
    .map(
      ([id, label, n], i) =>
        `<button type="button" data-f="${escape(id)}" aria-pressed="${i === 0}">${escape(label)}<small>${n}</small></button>`
    )
    .join("")}</div>
</div></div>
<main id="list"></main>
<div class="dock" id="dock" hidden><span id="dockText"></span><span class="row"><button type="button" class="ghost" id="clear">Clear</button><button type="button" id="copy">Copy list</button></span></div>
<script type="application/json" id="data">${data}</script>
<script>
{
  const { rows, keywords } = JSON.parse(document.getElementById("data").textContent);
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const KEY = "kh-review-flags";
  let flags = {};
  try { flags = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) {}
  const list = document.getElementById("list");
  let filter = "notes";
  let query = "";
  let shown = 40;

  const chip = (p) => {
    const kw = keywords[p];
    return '<span class="chip' + (kw ? "" : " nokw") + '"><b>' + esc(p) + "</b>" + (kw ? "<i>" + esc(kw) + "</i>" : "") + "</span>";
  };
  const chips = (parts) => '<span class="chips">' + (parts.length ? parts.map(chip).join("") : '<span class="none">no parts</span>') + "</span>";
  const card = (r) => {
    const flagged = r.k in flags;
    return '<article class="card' + (flagged ? " flag" : "") + '" data-k="' + esc(r.k) + '">' +
      '<div class="k">' + esc(r.k) + "<small>" + r.n + " strokes</small></div>" +
      '<div class="line kh"><span class="lab">KH</span>' + chips(r.kh) + "</div>" +
      (r.changed
        ? '<div class="line"><span class="lab">Today</span>' + chips(r.today) + "</div>"
        : '<div class="same">Same as today</div>') +
      '<div class="how"><b>' + esc(r.how) + "</b>" + (r.from ? " · from " + esc(r.from) : "") + "</div>" +
      (r.note ? '<div class="note">Claude: ' + esc(r.note) + "</div>" : "") +
      (flags[r.k] ? '<div class="note">You: ' + esc(flags[r.k]) + "</div>" : "") +
      '<div class="acts"><button type="button" data-act="flag" aria-pressed="' + flagged + '">' + (flagged ? "Flagged" : "Flag") + "</button>" +
      '<button type="button" data-act="note">' + (flags[r.k] ? "Edit note" : "Add note") + "</button></div>" +
      "<details><summary>Sources and KanjiVG levels</summary>" +
      (r.src.length
        ? r.src.map((s) => '<div class="src"><span>' + esc(s[0]) + "</span><span>" + esc(s[1]) + '</span><span class="ck' + (s[2] === "ok" ? " ok" : "") + '">' + esc(s[2]) + "</span></div>").join("")
        : '<div class="src"><span>Sources</span><span class="none">none</span><span></span></div>') +
      (r.kv.length
        ? r.kv.map((c) => '<div class="src"><span>KanjiVG</span><span>' + esc(c) + "</span><span></span></div>").join("")
        : '<div class="src"><span>KanjiVG</span><span class="none">' + esc(r.kvNone) + "</span><span></span></div>") +
      "</details></article>";
  };
  const matches = (r) => {
    if (query) return r.k.includes(query) || r.kh.includes(query) || r.today.includes(query);
    if (filter === "all") return true;
    if (filter === "notes") return !!r.note || r.k in flags;
    if (filter === "changed") return r.changed;
    return r.how === filter;
  };
  const render = () => {
    const hits = rows.filter(matches);
    list.innerHTML = hits.length
      ? hits.slice(0, shown).map(card).join("") +
        (hits.length > shown ? '<button type="button" class="more" id="more">Show more (' + (hits.length - shown) + " left)</button>" : "")
      : '<p class="none">Nothing here.</p>';
  };
  const dock = () => {
    const n = Object.keys(flags).length;
    document.getElementById("dock").hidden = n === 0;
    document.getElementById("dockText").textContent = n + " flagged";
  };
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(flags)); } catch (e) {}
    dock();
  };

  document.getElementById("filters").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    filter = b.dataset.f;
    shown = 40;
    for (const o of document.querySelectorAll("#filters button")) o.setAttribute("aria-pressed", String(o === b));
    render();
    window.scrollTo({ top: Math.max(0, list.offsetTop - 140) });
  });
  document.getElementById("q").addEventListener("input", (e) => {
    query = e.target.value.trim();
    shown = 40;
    render();
  });
  list.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.id === "more") { shown += 40; render(); return; }
    const k = b.closest(".card").dataset.k;
    if (b.dataset.act === "flag") {
      if (k in flags) delete flags[k]; else flags[k] = "";
    }
    if (b.dataset.act === "note") {
      const text = prompt("Note for " + k, flags[k] || "");
      if (text === null) return;
      flags[k] = text.trim();
    }
    save();
    render();
  });
  document.getElementById("copy").addEventListener("click", async (e) => {
    const text = Object.entries(flags).map(([k, n]) => {
      const r = rows.find((x) => x.k === k);
      return k + " (KH: " + (r ? r.kh.join(" ") || "no parts" : "?") + ")" + (n ? " — " + n : "");
    }).join("\\n");
    try { await navigator.clipboard.writeText(text); e.target.textContent = "Copied"; }
    catch (err) { prompt("Copy this list", text); }
    setTimeout(() => (e.target.textContent = "Copy list"), 1500);
  });
  document.getElementById("clear").addEventListener("click", () => {
    if (confirm("Clear all flags and notes?")) { flags = {}; save(); render(); }
  });
  render();
  dock();
}
</script>
</body>
</html>
`;
};

/**
 * Statistics on KH parts, to rerun every time the parts change:
 *
 *   node build/parts-stats.mjs        (also run by pnpm run build:data)
 *
 * Reads reports/kh-parts.json (KH parts), data/ (the glyph graphs), and the
 * radical lists in raw-data/external/ (Unicode's, WaniKani's). Writes
 * reports/parts-stats.json and reports/parts-stats.md, and prints the
 * Markdown.
 *
 * Every count comes from our own breakdowns, never WaniKani's:
 *
 * - "used by N kanji" for a KH part: the kanji whose KH parts list it.
 * - "in the glyph graph of N kanji": the kanji whose glyph graph (Type I,
 *   any depth) has a part with that character. This is how WaniKani parts
 *   that are not KH parts are counted.
 * - A kanji's number of parts is its distinct parts: 品 has 1 (口).
 * - Exceptions: a kanji that had no parts before the #32 audit and now has
 *   5+ (瓦: one stroke each) is listed apart and left out of the
 *   parts-per-kanji counts (noPartsBefore in raw-data/parts-stats/ours.json).
 *
 * Each part is one of five kinds, the first that applies:
 *
 * - starred: a shape we name ourselves, a character drawn with a stroke
 *   more or less (戈* 𧘇** 臣*).
 * - single stroke: one stroke (一 丨 丶 ノ 亅 乚 ㇆ 𠃍 レ).
 * - kanji: one of our kanji (raw-data/external/filtered_kanji.json).
 * - radical: one of the 214 Kangxi radicals or one of their forms in the
 *   CJK Radicals Supplement, or the ideograph Unicode calls the same shape
 *   (raw-data/external/unicode-radicals.json: 氵 亻 ⻌ ⺍), or a form
 *   Unicode leaves out (radicalForms in raw-data/parts-stats/ours.json: 釒).
 * - piece: anything else (𠂉 丷 メ 䒑).
 *
 * Two characters are the same part when our displayAs
 * (raw-data/kh-parts/ours.json: 丿 → ノ) or wanikaniSameAs
 * (raw-data/parts-stats/ours.json: ｲ → 亻) says so; a part is a kanji or a
 * radical when any character it is the same as is one.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (...parts) =>
  JSON.parse(fs.readFileSync(path.join(ROOT, ...parts), "utf8"));

const kanjiList = readJson("raw-data", "external", "filtered_kanji.json");
const ourKanji = new Set(kanjiList);
const report = readJson("reports", "kh-parts.json");
const khParts = report.kanji;
const unicodeRadicals = readJson(
  "raw-data",
  "external",
  "unicode-radicals.json"
);
const wanikani = readJson("raw-data", "external", "wanikani-radicals.json");
const {
  displayAs,
  strokeChars,
  strokes: ourStrokes,
} = readJson("raw-data", "kh-parts", "ours.json");
const kanjiStrokes = readJson("stroke-counts.json");
const unihanStrokes = readJson("raw-data", "external", "unihan-strokes.json");
const { wanikaniSameAs, radicalForms, noPartsBefore } = readJson(
  "raw-data",
  "parts-stats",
  "ours.json"
);

// ---------------------------------------------------------------------------
// The same part: characters joined by displayAs and wanikaniSameAs
// ---------------------------------------------------------------------------

const sameGroup = new Map();
const groupOf = (char) => sameGroup.get(char) ?? new Set([char]);
const join = (a, b) => {
  const group = new Set([...groupOf(a), ...groupOf(b)]);
  for (const char of group) sameGroup.set(char, group);
};
for (const [from, to] of Object.entries(displayAs)) join(from, to);
for (const [from, to] of Object.entries(wanikaniSameAs)) join(from, to);

// The character a part is compared by: the one we show (丿 → ノ).
const keyOf = (char) => {
  const shown = displayAs[char] ?? wanikaniSameAs[char] ?? char;
  return displayAs[shown] ?? shown;
};

// Every radical character, and the ideograph of the same shape, with the
// number of the Kangxi radical it is a form of (氵 → 85).
const radicalNumber = new Map(Object.entries(radicalForms));
for (const [radical, [ideograph, number]] of Object.entries(unicodeRadicals)) {
  radicalNumber.set(radical, number);
  if (ideograph != null && !radicalNumber.has(ideograph))
    radicalNumber.set(ideograph, number);
}
const radicalChars = new Set(radicalNumber.keys());

// Single-stroke parts: a part that is one stroke (一 丨 丶 ノ 亅 乚 ㇆ 𠃍 レ).
// One stroke when it is a stroke character (strokeChars, the CJK Strokes
// block), or, shown as another character, its source is (丿 → ノ); else by
// its stroke count: KanjiVG's for a kanji, ours, then Unihan's.
const strokeCharSet = new Set(Object.values(strokeChars));
const isSingleStroke = (char) =>
  [...groupOf(char)].some((c) => {
    const code = c.codePointAt(0);
    if (strokeCharSet.has(c)) return true;
    if (code >= 0x31c0 && code <= 0x31ef) return true;
    const count = kanjiStrokes[c] ?? ourStrokes[c] ?? unihanStrokes[c];
    return count === 1;
  });
const kindOf = (char) => {
  if (char.endsWith("*")) return "starred";
  if (isSingleStroke(char)) return "single stroke";
  const group = [...groupOf(char)];
  if (group.some((c) => ourKanji.has(c))) return "kanji";
  if (group.some((c) => radicalChars.has(c))) return "radical";
  return "piece";
};

// ---------------------------------------------------------------------------
// Counts from our breakdowns
// ---------------------------------------------------------------------------

// KH parts: key → the kanji that list it.
const khUsers = new Map();
const khShown = new Map(); // key → the character KH parts show
for (const kanji of kanjiList) {
  for (const part of new Set(khParts[kanji]?.[1] ?? [])) {
    const key = keyOf(part);
    if (!khUsers.has(key)) khUsers.set(key, new Set());
    khUsers.get(key).add(kanji);
    khShown.set(key, part);
  }
}

// Glyph graphs: key → the kanji whose graph has a part with that character.
const graphUsers = new Map();
const codeOf = (char) => char.codePointAt(0).toString(16).padStart(5, "0");
for (const kanji of kanjiList) {
  const file = path.join(ROOT, "data", `${codeOf(kanji)}.json`);
  if (!fs.existsSync(file)) continue;
  const { a } = JSON.parse(fs.readFileSync(file, "utf8"));
  const visit = (node, isRoot) => {
    if (typeof node === "number") return;
    const [char, , kids] = node;
    if (!isRoot && char !== 0) {
      const key = keyOf(char);
      if (!graphUsers.has(key)) graphUsers.set(key, new Set());
      graphUsers.get(key).add(kanji);
    }
    kids.forEach((kid) => visit(kid, false));
  };
  visit(a, true);
}

const khUse = (key) => khUsers.get(key)?.size ?? 0;
const graphUse = (key) => graphUsers.get(key)?.size ?? 0;

// ---------------------------------------------------------------------------
// The sets
// ---------------------------------------------------------------------------

const khKeys = [...khUsers.keys()];
const wkKeys = [...new Set(wanikani.chars.map(keyOf))];
const khKeySet = new Set(khKeys);
const wkKeySet = new Set(wkKeys);

const byUse = (use) => (a, b) =>
  use(b) - use(a) || a.codePointAt(0) - b.codePointAt(0);

const khPieces = khKeys.filter((key) => kindOf(key) === "piece");
const wkPieces = wkKeys.filter((key) => kindOf(key) === "piece");
const uniqueKhParts = khPieces
  .filter((k) => !wkKeySet.has(k))
  .sort(byUse(khUse));
const wkOnlyPieces = wkPieces
  .filter((k) => !khKeySet.has(k))
  .sort(byUse(graphUse));
const sharedPieces = khPieces.filter((k) => wkKeySet.has(k)).sort(byUse(khUse));

// ---------------------------------------------------------------------------
// Histograms
// ---------------------------------------------------------------------------

const BINS = [
  [0, 0],
  [1, 1],
  [2, 2],
  [3, 3],
  [4, 4],
  [5, 9],
  [10, 19],
  [20, 49],
  [50, 99],
  [100, Infinity],
];
const binName = ([lo, hi]) => {
  if (lo === hi) return String(lo);
  if (hi === Infinity) return `${lo}+`;
  return `${lo}–${hi}`;
};
const histogram = (keys, use) =>
  Object.fromEntries(
    BINS.map((bin) => [
      binName(bin),
      keys.filter((k) => use(k) >= bin[0] && use(k) <= bin[1]).length,
    ])
  );

const khKinds = ["kanji", "radical", "piece", "single stroke", "starred"];
const khOfKind = (kind) => khKeys.filter((k) => kindOf(k) === kind);

// ---------------------------------------------------------------------------
// Other numbers
// ---------------------------------------------------------------------------

// Exceptions: no parts before the #32 audit, 5+ parts now (see the top).
const partCount = (kanji) => new Set(khParts[kanji]?.[1] ?? []).size;
const exceptions = [...noPartsBefore].filter(
  (kanji) => ourKanji.has(kanji) && partCount(kanji) >= 5
);
const exceptionSet = new Set(exceptions);
const analysed = kanjiList.filter((kanji) => !exceptionSet.has(kanji));

const partsPerKanji = {};
for (const kanji of analysed) {
  const n = partCount(kanji);
  partsPerKanji[n] = (partsPerKanji[n] ?? 0) + 1;
}
const kanjiWith = (test) =>
  Object.entries(partsPerKanji)
    .filter(([n]) => test(Number(n)))
    .reduce((sum, [, count]) => sum + count, 0);
const percent = (n, of) => `${((100 * n) / of).toFixed(1)}%`;
const fivePlus = analysed.filter((kanji) => partCount(kanji) >= 5);

// Where a piece's character is in Unicode, which says whether phones draw it.
const blockOf = (char) => {
  if (char.endsWith("*")) return "starred variant";
  const code = char.codePointAt(0);
  if (code >= 0x4e00 && code <= 0x9fff) return "CJK main block";
  if (code >= 0x3400 && code <= 0x4dbf) return "CJK Ext A";
  if (code >= 0x20000) return "CJK Ext B or later";
  if (code >= 0x31c0 && code <= 0x31ef) return "CJK Strokes";
  if (code >= 0x3040 && code <= 0x30ff) return "kana";
  if (code >= 0xff00 && code <= 0xffef) return "half/full width";
  if (code >= 0x2e80 && code <= 0x2fdf) return "radicals blocks";
  return "other";
};
const countBy = (keys, f) => {
  const out = {};
  for (const key of keys) out[f(key)] = (out[f(key)] ?? 0) + 1;
  return out;
};

// The 214 Kangxi radicals that some KH part is, or is a form of (氵 is 85).
const kangxi = Object.entries(unicodeRadicals)
  .filter(([radical]) => radical.codePointAt(0) >= 0x2f00)
  .map(([, [ideograph, number]]) => ({ ideograph, number }));
const numbersUsed = new Set();
for (const key of khKeys) {
  for (const char of groupOf(key)) {
    if (radicalNumber.get(char) != null)
      numbersUsed.add(radicalNumber.get(char));
  }
}
const kangxiUsed = kangxi.filter(({ number }) => numbersUsed.has(number));

const wkKinds = countBy(wkKeys, kindOf);

const singleStroke = khKeys.filter(isSingleStroke).sort(byUse(khUse));
const singleStrokesPerKanji = {};
for (const kanji of kanjiList) {
  const n = [...new Set(khParts[kanji]?.[1] ?? [])].filter((part) =>
    isSingleStroke(keyOf(part))
  ).length;
  singleStrokesPerKanji[n] = (singleStrokesPerKanji[n] ?? 0) + 1;
}
const kanjiWithSingleStroke =
  kanjiList.length - (singleStrokesPerKanji[0] ?? 0);

// Starred parts: a character drawn with a stroke more or less (臣* in 熙),
// accepted exceptions for shapes with no character of their own.
const starred = khKeys.filter((k) => k.endsWith("*")).sort(byUse(khUse));
const starredKanji = kanjiList.filter((kanji) =>
  (khParts[kanji]?.[1] ?? []).some((part) => part.endsWith("*"))
);
const orderLists = [
  "orderNotProved",
  "orderByStrokeKinds",
  "orderPartsLeaveStrokesOut",
];

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

const list = (keys, use) =>
  keys.map((k) => ({ part: khShown.get(k) ?? k, kanji: use(k) }));

const stats = {
  definitions:
    "See build/parts-stats.mjs. Counts are from our KH parts and glyph graphs, never WaniKani's breakdowns. A kanji's parts are its distinct parts.",
  kanji: kanjiList.length,
  exceptions,
  partsPerKanji,
  khParts: {
    distinct: khKeys.length,
    byKind: countBy(khKeys, kindOf),
    histogram: {
      all: histogram(khKeys, khUse),
      ...Object.fromEntries(
        khKinds.map((kind) => [kind, histogram(khOfKind(kind), khUse)])
      ),
    },
  },
  uniqueKhParts: {
    count: uniqueKhParts.length,
    histogram: histogram(uniqueKhParts, khUse),
    byUnicodeBlock: countBy(uniqueKhParts, (k) => blockOf(khShown.get(k))),
    parts: list(uniqueKhParts, khUse),
  },
  wanikaniOnlyPieces: {
    count: wkOnlyPieces.length,
    histogramInGlyphGraphs: histogram(wkOnlyPieces, graphUse),
    parts: list(wkOnlyPieces, graphUse),
  },
  sharedPieces: {
    count: sharedPieces.length,
    histogram: histogram(sharedPieces, khUse),
    parts: list(sharedPieces, khUse),
  },
  singleStroke: {
    parts: singleStroke.length,
    kanji: kanjiWithSingleStroke,
    perKanji: singleStrokesPerKanji,
    histogram: histogram(singleStroke, khUse),
    list: singleStroke.map((k) => ({
      part: khShown.get(k) ?? k,
      kanji: khUse(k),
      usedBy: [...khUsers.get(k)].join(""),
    })),
  },
  starred: {
    parts: starred.length,
    kanji: starredKanji.length,
    list: starred.map((k) => ({
      part: k,
      kanji: [...khUsers.get(k)].join(""),
    })),
  },
  wanikani: {
    radicals: wanikani.radicals,
    pictureOnly: wanikani.pictureOnly,
    withCharacter: wanikani.chars.length,
    byKind: wkKinds,
    downloaded: wanikani.downloaded,
  },
  kangxi: {
    radicals: kangxi.length,
    aKhPart: kangxiUsed.length,
    notAKhPart: kangxi
      .filter(({ number }) => !numbersUsed.has(number))
      .map(({ ideograph }) => ideograph),
  },
  strokeOrder: Object.fromEntries(
    orderLists.map((name) => [name, report[name]?.length ?? 0])
  ),
  decidedBy: report.summary,
};

const table = (columns, rows) =>
  [
    `| ${columns.join(" | ")} |`,
    `| ${columns.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.join(" | ")} |`),
  ].join("\n");
const inline = (items) =>
  items.map(({ part, kanji }) => `${part} ${kanji}`).join(" · ") || "none";

const binNames = BINS.map(binName);
const md = `# KH parts statistics

Generated by \`build/parts-stats.mjs\` from \`reports/kh-parts.json\` and \`data/\`. Counts come from our own breakdowns. A kanji's parts are its distinct parts (品 has 1).

- **Kinds:** starred = a shape we name ourselves (戈* 𧘇**); single stroke = one stroke (一 丨 丶 ノ ㇆); kanji = one of our ${kanjiList.length} kanji; radical = a Kangxi radical or one of its forms in Unicode's radical blocks (氵 亻 ⻌, and also ク ⺀ 乛 㔾); piece = anything else (𠂉 丷 メ).
- **Pieces** are compared with WaniKani's radicals by character (ｲ is 亻: \`raw-data/parts-stats/ours.json\`).

## The three piece sets

| Set | Pieces |
| --- | --- |
| 1. Unique KH parts (not in WaniKani, not a kanji, radical, single stroke or starred part) | ${uniqueKhParts.length} |
| 2. WaniKani-only pieces (not radicals, not KH parts) | ${wkOnlyPieces.length} |
| 3. Shared pieces (not radicals, in both) | ${sharedPieces.length} |

## Histograms

How many parts are used by how many kanji. Sets 1 and 3 count the kanji whose KH parts list the part. Set 2 is never a KH part, so it counts the kanji whose glyph graph has it at any depth.

${table(
  ["Used by N kanji", ...binNames],
  [
    ["All KH parts", ...binNames.map((b) => stats.khParts.histogram.all[b])],
    ...khKinds.map((kind) => [
      `KH parts: ${kind}`,
      ...binNames.map((b) => stats.khParts.histogram[kind][b]),
    ]),
    [
      "1. Unique KH parts",
      ...binNames.map((b) => stats.uniqueKhParts.histogram[b]),
    ],
    [
      "2. WaniKani-only pieces (glyph graph)",
      ...binNames.map(
        (b) => stats.wanikaniOnlyPieces.histogramInGlyphGraphs[b]
      ),
    ],
    [
      "3. Shared pieces",
      ...binNames.map((b) => stats.sharedPieces.histogram[b]),
    ],
  ]
)}

## KH parts

- **Unique KH parts:** ${uniqueKhParts.length} (set 1 below).
- **Distinct parts:** ${khKeys.length}: ${khKinds.map((kind) => `${stats.khParts.byKind[kind] ?? 0} ${kind}`).join(", ")}.
- **Exceptions:** ${exceptions.join(" ") || "none"}: no parts before the #32 audit, 5+ parts now (mostly single strokes). Left out of the counts below.
- **Parts per kanji** (${analysed.length} kanji): ${Object.entries(
  partsPerKanji
)
  .map(([n, count]) => `${n}: ${count}`)
  .join(", ")}.
- **3 or fewer parts:** ${kanjiWith((n) => n <= 3)} kanji (${percent(
  kanjiWith((n) => n <= 3),
  analysed.length
)}), of which ${kanjiWith((n) => n === 0)} have none. **4:** ${kanjiWith((n) => n === 4)}. **5+:** ${fivePlus.length}: ${fivePlus.join(" ")}.
- **Stroke order:** ${orderLists.map((name) => `${name} ${stats.strokeOrder[name]}`).join(", ")} (see \`reports/kh-parts.json\`).
- **Single-stroke parts:** ${singleStroke.length} distinct parts, in ${kanjiWithSingleStroke} kanji (${percent(kanjiWithSingleStroke, kanjiList.length)}). Single-stroke parts per kanji: ${Object.entries(
  singleStrokesPerKanji
)
  .map(([n, count]) => `${n}: ${count}`)
  .join(", ")}. Each one: see "Single-stroke parts" below.
- **Starred parts** (a character drawn with a stroke more or less): ${starred.length} parts in ${starredKanji.length} kanji: ${stats.starred.list.map(({ part, kanji }) => `${part} (${kanji})`).join(", ") || "none"}.
- **Kangxi radicals:** ${kangxiUsed.length} of ${kangxi.length} are a KH part, themselves or in one of their forms (氵 for 水). Not a KH part: ${stats.kangxi.notAKhPart.join(" ")}.

## Single-stroke parts (${singleStroke.length})

Each single-stroke part, the number of kanji whose KH parts list it, and those kanji:

${table(
  ["Part", "Kanji", "Used by"],
  stats.singleStroke.list.map(({ part, kanji, usedBy }) => [
    part,
    kanji,
    usedBy,
  ])
)}

## 1. Unique KH parts (${uniqueKhParts.length})

KH parts that are not in WaniKani and not a kanji, a radical, a single stroke or a starred part.

By Unicode block: ${Object.entries(stats.uniqueKhParts.byUnicodeBlock)
  .map(([block, n]) => `${block} ${n}`)
  .join(", ")}.

Part, then the number of kanji whose KH parts list it:

${inline(stats.uniqueKhParts.parts)}

## 2. WaniKani-only pieces (${wkOnlyPieces.length})

Part, then the number of kanji whose glyph graph has it (0: our breakdowns never name it):

${inline(stats.wanikaniOnlyPieces.parts)}

## 3. Shared pieces (${sharedPieces.length})

Part, then the number of kanji whose KH parts list it:

${inline(stats.sharedPieces.parts)}

## WaniKani

- ${wanikani.radicals} radicals (downloaded ${wanikani.downloaded}): ${wanikani.chars.length} with a character, ${wanikani.pictureOnly} pictures only.
- By kind: ${Object.entries(wkKinds)
  .map(([kind, n]) => `${n} ${kind}`)
  .join(", ")}.
`;

fs.writeFileSync(
  path.join(ROOT, "reports", "parts-stats.json"),
  `${JSON.stringify(stats, null, 2)}\n`
);
fs.writeFileSync(path.join(ROOT, "reports", "parts-stats.md"), md);
console.log(md);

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
 * To compare with an older version, name a commit of this repo; it prints
 * the parts to learn then and now, and writes nothing more:
 *
 *   node build/parts-stats.mjs --since e03887c
 *
 * Parts to learn (user, 2026-12-22): the KH parts that are not a shipped
 * kanji, in six groups, the first that applies: the categories below, with
 * "unique" split into sound parts (raw-data/external/sound-parts.json) and
 * others.
 *
 * Each KH part is in one of six categories, the first that applies
 * (user, 2026-12-21):
 *
 * - shipped kanji: one of the kanji the app ships
 *   (raw-data/external/filtered_kanji.json). A kanji the app doesn't ship
 *   (丽 步) is counted like any other part (user, 2026-12-21).
 * - radical: a traditional (Kangxi) radical: one of the 214, one of their
 *   forms in the CJK Radicals Supplement, or the ideograph Unicode calls the
 *   same shape (raw-data/external/unicode-radicals.json: 氵 亻 ⻌ ⺍), or a
 *   form Unicode leaves out (radicalForms in raw-data/parts-stats/ours.json:
 *   釒).
 * - starred: a variant we name ourselves, a character drawn with a stroke
 *   more or less (戈* 𧘇** 臣*).
 * - single stroke: one stroke that is not a shipped kanji or a radical
 *   (ノ ㇆ 𠃍 レ).
 * - shared with WaniKani: any other part that is one of WaniKani's
 *   radicals (𠂉 丷 メ).
 * - unique: everything else (䒑 龶 𢦏).
 *
 * Unique WaniKani parts: WaniKani radicals that are not a KH part, a kanji
 * or a radical.
 *
 * Two characters are the same part when our displayAs
 * (raw-data/kh-parts/ours.json: 丿 → ノ) or wanikaniSameAs
 * (raw-data/parts-stats/ours.json: ｲ → 亻) says so; a part is a kanji or a
 * radical when any character it is the same as is one.
 */

import { execFileSync } from "node:child_process";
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
const { soundPartOf } = readJson("raw-data", "external", "sound-parts.json");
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
// A part's kind; the KH part categories split "piece" by WaniKani (below).
const kindOf = (char) => {
  const group = [...groupOf(char)];
  if (group.some((c) => ourKanji.has(c))) return "shipped kanji";
  if (group.some((c) => radicalChars.has(c))) return "radical";
  if (char.endsWith("*")) return "starred";
  if (isSingleStroke(char)) return "single stroke";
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
// The same, leaving out kanji where the part is only drawn inside one of the
// kanji's own KH parts (屮 inside 屯 in 純, inside 屰 in 逆): learners meet it
// there as part of the bigger part, not on its own.
const graphUsersOutsideParts = new Map();
const addUser = (users, key, kanji) => {
  if (!users.has(key)) users.set(key, new Set());
  users.get(key).add(kanji);
};
const codeOf = (char) => char.codePointAt(0).toString(16).padStart(5, "0");
for (const kanji of kanjiList) {
  const file = path.join(ROOT, "data", `${codeOf(kanji)}.json`);
  if (!fs.existsSync(file)) continue;
  const { a } = JSON.parse(fs.readFileSync(file, "utf8"));
  const listed = new Set((khParts[kanji]?.[1] ?? []).map(keyOf));
  const visit = (node, isRoot, insidePart) => {
    if (typeof node === "number") return;
    const [char, , kids] = node;
    const key = char === 0 ? null : keyOf(char);
    if (!isRoot && key) {
      addUser(graphUsers, key, kanji);
      if (!insidePart) addUser(graphUsersOutsideParts, key, kanji);
    }
    const inside = insidePart || (!isRoot && listed.has(key));
    kids.forEach((kid) => visit(kid, false, inside));
  };
  visit(a, true, false);
}

const khUse = (key) => khUsers.get(key)?.size ?? 0;
const graphUse = (key) => graphUsers.get(key)?.size ?? 0;
const graphUseOutsideParts = (key) =>
  graphUsersOutsideParts.get(key)?.size ?? 0;

// ---------------------------------------------------------------------------
// The sets
// ---------------------------------------------------------------------------

const khKeys = [...khUsers.keys()];
const wkKeys = [...new Set(wanikani.chars.map(keyOf))];
const khKeySet = new Set(khKeys);
const wkKeySet = new Set(wkKeys);

const byUse = (use) => (a, b) =>
  use(b) - use(a) || a.codePointAt(0) - b.codePointAt(0);

const SHARED = "shared with WaniKani";
const categoryOf = (key) => {
  const kind = kindOf(key);
  if (kind !== "piece") return kind;
  return wkKeySet.has(key) ? SHARED : "unique";
};
const uniqueKhParts = khKeys
  .filter((k) => categoryOf(k) === "unique")
  .sort(byUse(khUse));
const sharedPieces = khKeys
  .filter((k) => categoryOf(k) === SHARED)
  .sort(byUse(khUse));
const wkOnlyPieces = wkKeys
  .filter(
    (k) => !khKeySet.has(k) && !["shipped kanji", "radical"].includes(kindOf(k))
  )
  .sort(byUse(graphUse));

// ---------------------------------------------------------------------------
// Sound parts, and the parts to learn (not a shipped kanji) in six groups
// ---------------------------------------------------------------------------

// Sound part → the kanji it gives a hint for, not counting itself (五 → 五).
const soundUsers = new Map();
for (const kanji of kanjiList) {
  const soundPart = soundPartOf[kanji];
  if (soundPart == null) continue;
  const key = keyOf(soundPart);
  if (!soundUsers.has(key)) soundUsers.set(key, []);
  if (key !== keyOf(kanji)) soundUsers.get(key).push(kanji);
}
const soundUse = (key) => soundUsers.get(key)?.length ?? 0;
const soundKeys = [...soundUsers.keys()].sort(byUse(soundUse));
const kanjiWithSoundPart = soundKeys.flatMap((key) => soundUsers.get(key));
const soundPartListed = kanjiWithSoundPart.filter((kanji) =>
  (khParts[kanji]?.[1] ?? []).map(keyOf).includes(keyOf(soundPartOf[kanji]))
);

const LEARN_GROUPS = [
  ["traditional radicals", (key, kind) => kind === "radical"],
  ["with an asterisk", (key, kind) => kind === "starred"],
  ["single strokes", (key, kind) => kind === "single stroke"],
  ["WaniKani parts", (key, kind) => kind === SHARED],
  ["sound parts not above", (key) => soundUsers.has(key)],
  ["others", () => true],
];
/** The parts to learn of a kanji → KH parts map, by group: part → its kanji. */
const partsToLearn = (parts) => {
  const users = new Map();
  for (const kanji of kanjiList) {
    for (const key of new Set((parts[kanji]?.[1] ?? []).map(keyOf))) {
      if (!users.has(key)) users.set(key, []);
      users.get(key).push(kanji);
    }
  }
  const groups = Object.fromEntries(
    LEARN_GROUPS.map(([name]) => [name, new Map()])
  );
  for (const [key, kanji] of users) {
    const kind = categoryOf(key);
    if (kind === "shipped kanji") continue;
    const [name] = LEARN_GROUPS.find(([, test]) => test(key, kind));
    groups[name].set(key, kanji);
  }
  return groups;
};
const learnGroups = partsToLearn(khParts);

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

// How many unique and WaniKani-shared parts are used by 1, 2, 3 or 4+ kanji.
const REUSE_BINS = [
  ["1", 1, 1],
  ["2", 2, 2],
  ["3", 3, 3],
  ["4+", 4, Infinity],
];
const reuse = (keys) =>
  Object.fromEntries(
    REUSE_BINS.map(([name, lo, hi]) => [
      name,
      keys.filter((k) => khUse(k) >= lo && khUse(k) <= hi).length,
    ])
  );
const reuseRows = [
  ["unique", uniqueKhParts],
  [SHARED, sharedPieces],
  ["unique + shared with WaniKani", [...uniqueKhParts, ...sharedPieces]],
];

const khKinds = [
  "shipped kanji",
  "radical",
  "starred",
  "single stroke",
  SHARED,
  "unique",
];
const khOfKind = (kind) => khKeys.filter((k) => categoryOf(k) === kind);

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

// All shipped kanji (exceptions included) by their number of distinct parts.
const PER_KANJI_BINS = [
  ["1", 1, 1],
  ["2", 2, 2],
  ["3", 3, 3],
  ["4", 4, 4],
  ["5+", 5, Infinity],
];
const kanjiByPartCount = Object.fromEntries(
  PER_KANJI_BINS.map(([name, lo, hi]) => [
    name,
    kanjiList.filter((k) => partCount(k) >= lo && partCount(k) <= hi),
  ])
);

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
const orderLists = ["orderNotProved", "orderByStrokeKinds"];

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
  allKanjiByPartCount: Object.fromEntries(
    Object.entries(kanjiByPartCount).map(([name, list]) => [name, list.length])
  ),
  khParts: {
    distinct: khKeys.length,
    byKind: countBy(khKeys, categoryOf),
    histogram: {
      all: histogram(khKeys, khUse),
      ...Object.fromEntries(
        khKinds.map((kind) => [kind, histogram(khOfKind(kind), khUse)])
      ),
    },
  },
  partsToLearn: Object.fromEntries(
    Object.entries(learnGroups).map(([name, users]) => [
      name,
      {
        parts: users.size,
        kanji: new Set([...users.values()].flat()).size,
        usedBy1: [...users.values()].filter((l) => l.length === 1).length,
        usedBy2: [...users.values()].filter((l) => l.length === 2).length,
        list: [...users]
          .sort(([, a], [, b]) => b.length - a.length)
          .map(([key, kanji]) => ({
            part: khShown.get(key) ?? key,
            kanji: kanji.length,
          })),
      },
    ])
  ),
  soundParts: {
    parts: soundKeys.length,
    shippedKanji: soundKeys.filter((k) => categoryOf(k) === "shipped kanji")
      .length,
    aKhPart: soundKeys.filter((k) => khKeySet.has(k)).length,
    kanji: kanjiWithSoundPart.length,
    kanjiThatListIt: soundPartListed.length,
    list: soundKeys.map((k) => ({
      part: khShown.get(k) ?? k,
      kanji: soundUsers.get(k).join(""),
    })),
  },
  reuse: Object.fromEntries(
    reuseRows.map(([name, keys]) => [name, reuse(keys)])
  ),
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
// Parts grouped by how many kanji use them: "10: 䒑 龶", most used first.
const byCount = (keys) => {
  const groups = new Map();
  for (const key of [...keys].sort(byUse(khUse))) {
    const n = khUse(key);
    if (!groups.has(n)) groups.set(n, []);
    groups.get(n).push(khShown.get(key) ?? key);
  }
  return (
    [...groups].map(([n, parts]) => `- ${n}: ${parts.join(" ")}`).join("\n") ||
    "none"
  );
};
const notShippedKanji = khKeys.filter((k) => categoryOf(k) !== "shipped kanji");
const notKanjiOrRadical = notShippedKanji.filter(
  (k) => categoryOf(k) !== "radical"
);

// Non-kanji parts by how many kanji use them, in bins that add up.
const NON_KANJI_BINS = [
  ["1", 1, 1],
  ["2", 2, 2],
  ["3", 3, 3],
  ["4", 4, 4],
  ["5–9", 5, 9],
  ["10–19", 10, 19],
  ["20+", 20, Infinity],
];
const nonKanjiColumns = [
  ["All non-kanji parts", notShippedKanji],
  ["Radicals", notShippedKanji.filter((k) => categoryOf(k) === "radical")],
  ["Not a radical", notKanjiOrRadical],
];
const inBin = (keys, lo, hi) =>
  keys.filter((k) => khUse(k) >= lo && khUse(k) <= hi).length;

const inline = (items) =>
  items.map(({ part, kanji }) => `${part} ${kanji}`).join(" · ") || "none";

const binNames = BINS.map(binName);
const CATEGORY_NOTES = {
  "shipped kanji": `one of the ${kanjiList.length} kanji the app ships; other kanji (丽 步) are counted with the other parts`,
  radical: "a traditional (Kangxi) radical or one of its forms (氵 亻 ⻌)",
  starred: "a variant we name ourselves (戈* 𧘇**)",
  "single stroke": "one stroke, not a shipped kanji or radical (ノ ㇆ 𠃍)",
  [SHARED]: "any other part WaniKani also has (𠂉 丷 メ)",
  unique: "everything else (䒑 龶 𢦏)",
};
const learnTotal = (field) =>
  Object.values(stats.partsToLearn).reduce((sum, g) => sum + g[field], 0);
const soundRow = (name, keys) => [
  name,
  keys.length,
  keys.reduce((sum, k) => sum + soundUse(k), 0),
];
const fewSound = soundKeys.filter((k) => soundUse(k) <= 2);
const fewSoundToLearn = fewSound.filter(
  (k) => categoryOf(k) !== "shipped kanji"
);
const md = `# KH parts statistics

Generated by \`build/parts-stats.mjs\` from \`reports/kh-parts.json\` and \`data/\`. Counts come from our own breakdowns. A kanji's parts are its distinct parts (品 has 1).

- **Pieces** are compared with WaniKani's radicals by character (ｲ is 亻: \`raw-data/parts-stats/ours.json\`).

## Parts to learn (${learnTotal("parts")})

KH parts that are not a shipped kanji. Each part is counted once, in the first group it fits.

${table(
  ["Group", "Parts", "Kanji using them", "Used by only 1", "Used by only 2"],
  [
    ...Object.entries(stats.partsToLearn).map(([name, g]) => [
      name,
      g.parts,
      g.kanji,
      g.usedBy1,
      g.usedBy2,
    ]),
    [
      "**total**",
      learnTotal("parts"),
      "",
      learnTotal("usedBy1"),
      learnTotal("usedBy2"),
    ],
  ]
)}

Part, then the number of kanji whose KH parts list it:

${Object.entries(stats.partsToLearn)
  .map(([name, g]) => `- **${name} (${g.parts}):** ${inline(g.list)}`)
  .join("\n")}

## Sound parts (${soundKeys.length})

They give a sound hint to ${kanjiWithSoundPart.length} kanji (${percent(kanjiWithSoundPart.length, kanjiList.length)}). A kanji that is its own sound part (五) is not counted. Chosen in jp-misc-data, not here: see \`raw-data/external/README.md\`.

${table(
  ["Helps", "Sound parts", "Kanji helped"],
  [
    soundRow(
      "only 1 kanji",
      soundKeys.filter((k) => soundUse(k) === 1)
    ),
    soundRow(
      "only 2 kanji",
      soundKeys.filter((k) => soundUse(k) === 2)
    ),
    soundRow(
      "3 or more kanji",
      soundKeys.filter((k) => soundUse(k) >= 3)
    ),
    soundRow("**total**", soundKeys),
  ]
)}

- **Shipped kanji:** ${stats.soundParts.shippedKanji}. The other ${soundKeys.length - stats.soundParts.shippedKanji} are not.
- **KH parts:** ${stats.soundParts.aKhPart} are a KH part of some kanji. Not a KH part: ${
  soundKeys
    .filter((k) => !khKeySet.has(k))
    .map((k) => `${k} (${soundUsers.get(k).join("")})`)
    .join(", ") || "none"
}.
- **Listed in the kanji itself:** ${soundPartListed.length} of the ${kanjiWithSoundPart.length} kanji list their sound part among their KH parts. In the others it is usually inside a listed part (五 in 語's 吾).
- **Help only 1 or 2 kanji:** ${fewSound.length}, of which ${fewSoundToLearn.length} are not a shipped kanji: ${fewSoundToLearn.map((k) => `${k} (${soundUsers.get(k).join("")})`).join(", ")}.

## KH parts by category

Each KH part is in the first category that applies.

${table(
  ["Category", "Parts", "Used by 1 kanji", "What it is"],
  [
    ...khKinds.map((kind) => [
      kind,
      stats.khParts.byKind[kind] ?? 0,
      stats.khParts.histogram[kind]["1"],
      CATEGORY_NOTES[kind],
    ]),
    ["**All**", khKeys.length, stats.khParts.histogram.all["1"], ""],
  ]
)}

**Unique WaniKani parts:** ${wkOnlyPieces.length}: WaniKani radicals that are not a KH part, a shipped kanji or a radical (list below).

### Reuse of unique and WaniKani-shared parts

How many of these parts are used by 1, 2, 3 or 4+ kanji (the kanji whose KH parts list them).

${table(
  ["Parts", "Total", ...REUSE_BINS.map(([name]) => `${name} kanji`)],
  reuseRows.map(([name, keys]) => [
    name,
    keys.length,
    ...REUSE_BINS.map(([bin]) => stats.reuse[name][bin]),
  ])
)}

## Histograms

How many parts are used by how many kanji: the kanji whose KH parts list the part. Unique WaniKani parts are never KH parts, so they count the kanji whose glyph graph has them at any depth.

${table(
  ["Used by N kanji", ...binNames],
  [
    ["All KH parts", ...binNames.map((b) => stats.khParts.histogram.all[b])],
    ...khKinds.map((kind) => [
      `KH parts: ${kind}`,
      ...binNames.map((b) => stats.khParts.histogram[kind][b]),
    ]),
    [
      "Unique WaniKani parts (glyph graph)",
      ...binNames.map(
        (b) => stats.wanikaniOnlyPieces.histogramInGlyphGraphs[b]
      ),
    ],
  ]
)}

## Shipped kanji by number of distinct parts

All ${kanjiList.length} shipped kanji, exceptions included. A part listed more than once counts once (品 has 1).

${table(
  ["Distinct parts", "Kanji", "Share"],
  PER_KANJI_BINS.map(([name]) => [
    name,
    kanjiByPartCount[name].length,
    percent(kanjiByPartCount[name].length, kanjiList.length),
  ])
)}

The ${kanjiByPartCount["5+"].length} kanji with 5+ distinct parts:

${table(
  ["Kanji", "Parts"],
  kanjiByPartCount["5+"].map((k) => [k, khParts[k][1].join(" ")])
)}

## KH parts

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
- **One-stroke parts** (any category, 一 丨 丶 included): ${singleStroke.length} distinct parts, in ${kanjiWithSingleStroke} kanji (${percent(kanjiWithSingleStroke, kanjiList.length)}). Single-stroke parts per kanji: ${Object.entries(
  singleStrokesPerKanji
)
  .map(([n, count]) => `${n}: ${count}`)
  .join(", ")}. Each one: see "One-stroke parts" below.
- **Starred parts** (a character drawn with a stroke more or less): ${starred.length} parts in ${starredKanji.length} kanji: ${stats.starred.list.map(({ part, kanji }) => `${part} (${kanji})`).join(", ") || "none"}.
- **Kangxi radicals:** ${kangxiUsed.length} of ${kangxi.length} are a KH part, themselves or in one of their forms (氵 for 水). Not a KH part: ${stats.kangxi.notAKhPart.join(" ")}.

## One-stroke parts (${singleStroke.length})

Each part drawn in one stroke, of any category, the number of kanji whose KH parts list it, and those kanji:

${table(
  ["Part", "Kanji", "Used by"],
  stats.singleStroke.list.map(({ part, kanji, usedBy }) => [
    part,
    kanji,
    usedBy,
  ])
)}

## Unique KH parts (${uniqueKhParts.length})

KH parts that are not a kanji, a radical, a starred part or a single stroke, and that WaniKani doesn't have.

By Unicode block: ${Object.entries(stats.uniqueKhParts.byUnicodeBlock)
  .map(([block, n]) => `${block} ${n}`)
  .join(", ")}.

Part, then the number of kanji whose KH parts list it:

${inline(stats.uniqueKhParts.parts)}

## Unique WaniKani parts (${wkOnlyPieces.length})

WaniKani radicals that are not a KH part, a shipped kanji or a radical. Part, then the number of kanji whose glyph graph has it (0: our breakdowns never name it):

${inline(stats.wanikaniOnlyPieces.parts)}

## Parts shared with WaniKani (${sharedPieces.length})

Part, then the number of kanji whose KH parts list it:

${inline(stats.sharedPieces.parts)}

## Non-kanji parts by how many kanji use them

Every part that is not a shipped kanji: ${notShippedKanji.length}. Each column adds up to its total.

${table(
  ["Used by", ...nonKanjiColumns.map(([name]) => name)],
  [
    ...NON_KANJI_BINS.map(([name, lo, hi]) => [
      `${name} kanji`,
      ...nonKanjiColumns.map(([, keys]) => inBin(keys, lo, hi)),
    ]),
    ["**Total**", ...nonKanjiColumns.map(([, keys]) => `**${keys.length}**`)],
  ]
)}

## Parts that are not a shipped kanji or a radical (${notKanjiOrRadical.length})

Starred, single-stroke, WaniKani-shared and unique parts, grouped by how many kanji use each (the kanji whose KH parts list them).

${byCount(notKanjiOrRadical)}

## Parts that are not a shipped kanji (${notShippedKanji.length})

The parts above plus the radicals, grouped by how many kanji use each.

${byCount(notShippedKanji)}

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

// ---------------------------------------------------------------------------
// Review: the kanji and parts that may not help learners, each with a
// copyable string of kanji (reports/parts-review.md, or --review to print it)
// ---------------------------------------------------------------------------

const partsOf = (kanji) => khParts[kanji]?.[1] ?? [];
const strokesIn = (kanji) =>
  [...new Set(partsOf(kanji))].filter((p) => isSingleStroke(keyOf(p)));
const nonKanjiUse = (part) => {
  const key = keyOf(part);
  return categoryOf(key) === "shipped kanji" ? Infinity : khUse(key);
};
const rows = (kanjiList_) => kanjiList_.map((k) => [k, partsOf(k).join(" ")]);
const check = (title, why, list, detail = rows) =>
  [
    `## ${title} (${list.length})`,
    "",
    why,
    "",
    list.length > 0 ? "```\n" + list.join("") + "\n```" : "None.",
    ...(list.length > 0 && detail != null
      ? ["", table(["Kanji", "Parts"], detail(list))]
      : []),
  ].join("\n");

const reviewChecks = [];
// 1. Many parts.
reviewChecks.push(
  check(
    "Kanji with 5+ distinct parts",
    "Hard to remember as a list. Could two of the parts be one known part?",
    kanjiList.filter((k) => partCount(k) >= 5)
  ),
  check(
    "Kanji with 4 distinct parts",
    "The goal is 3 or fewer for most kanji.",
    kanjiList.filter((k) => partCount(k) === 4)
  )
);
// 2. Strokes instead of parts.
reviewChecks.push(
  check(
    "Kanji made only of single strokes",
    "No part with a meaning to hang a mnemonic on (fine for the simplest kanji).",
    kanjiList.filter(
      (k) => partsOf(k).length > 0 && strokesIn(k).length === partCount(k)
    )
  ),
  check(
    "Kanji with 2+ single-stroke parts",
    "Loose strokes are harder to remember than a named part.",
    kanjiList.filter(
      (k) => strokesIn(k).length >= 2 && strokesIn(k).length < partCount(k)
    )
  )
);
// 3. Parts few kanji use.
for (const n of [1, 2]) {
  const list = kanjiList.filter((k) =>
    partsOf(k).some((p) => nonKanjiUse(p) === n)
  );
  reviewChecks.push(
    check(
      `Kanji with a non-kanji part that only ${n} kanji use${n === 1 ? "s" : ""}`,
      "A part learners meet this rarely is little help. The part in question is in brackets.",
      list,
      (l) =>
        l.map((k) => [
          k,
          partsOf(k)
            .map((p) => (nonKanjiUse(p) === n ? `[${p}]` : p))
            .join(" "),
        ])
    )
  );
}
// 4. Starred parts.
reviewChecks.push(
  check(
    "Kanji with a starred part",
    "Shapes we named ourselves: are they worth learning?",
    kanjiList.filter((k) => partsOf(k).some((p) => p.endsWith("*")))
  )
);
// 5. One radical shown in more than one form (卩 and 㔾).
const formsByRadical = new Map();
for (const key of khKeys) {
  if (categoryOf(key) !== "radical") continue;
  const number = [...groupOf(key)]
    .map((c) => radicalNumber.get(c))
    .find((n) => n != null);
  if (number == null) continue;
  if (!formsByRadical.has(number)) formsByRadical.set(number, []);
  formsByRadical.get(number).push(key);
}
const splitRadicals = [...formsByRadical].filter(([, keys]) => keys.length > 1);
reviewChecks.push(
  [
    `## Radicals shown in more than one form (${splitRadicals.length})`,
    "",
    "The same radical listed as different characters (卩 in 氾, 㔾 in 犯). Learners may see them as two parts; check that each form matches how it is drawn.",
    "",
    table(
      ["Radical no.", "Form", "Kanji"],
      splitRadicals.flatMap(([number, keys]) =>
        keys.map((key) => [
          number,
          khShown.get(key) ?? key,
          [...khUsers.get(key)].join(""),
        ])
      )
    ),
  ].join("\n")
);
// 6. Parts that are rare as KH parts but common inside kanji.
const hidden = khKeys
  .filter(
    (k) =>
      categoryOf(k) !== "shipped kanji" &&
      khUse(k) <= 2 &&
      graphUseOutsideParts(k) >= 4
  )
  .sort(byUse(graphUseOutsideParts));
reviewChecks.push(
  [
    `## Parts rare in KH parts but common inside kanji (${hidden.length})`,
    "",
    "Listed by 1–2 kanji, but drawn in many more, where the kanji's KH parts cut across it or leave it out. Kanji where it sits inside one listed part (屮 inside 屯 in 純) are not counted: learners meet it there as part of that part.",
    "",
    table(
      ["Part", "Listed by", "Drawn in (glyph graph)"],
      hidden.map((k) => [
        khShown.get(k) ?? k,
        [...khUsers.get(k)].join(""),
        `${graphUseOutsideParts(k)}: ${[...graphUsersOutsideParts.get(k)].join("")}`,
      ])
    ),
  ].join("\n")
);

const review = `# KH parts review

Generated by \`build/parts-stats.mjs\` (\`npm run stats:review\`). Each check lists kanji whose KH parts may not help learners, with a string to copy. Totals and counts are in \`reports/parts-stats.md\`.

${reviewChecks.join("\n\n")}
`;
fs.writeFileSync(path.join(ROOT, "reports", "parts-review.md"), review);

// --since <commit>: the parts to learn then and now, sorted by today's rules.
const sinceAt = process.argv.indexOf("--since");
const since = sinceAt === -1 ? null : (process.argv[sinceAt + 1] ?? "");
const sinceTable = () => {
  const old = JSON.parse(
    execFileSync("git", ["show", `${since}:reports/kh-parts.json`], {
      cwd: ROOT,
      encoding: "utf8",
      maxBuffer: 1e9,
    })
  );
  const before = partsToLearn(old.kanji);
  const all = (groups) =>
    new Set(Object.values(groups).flatMap((g) => [...g.keys()]));
  const [was, is] = [all(before), all(learnGroups)];
  const only = (a, b) => [...a].filter((k) => !b.has(k)).join(" ") || "none";
  return [
    `## Parts to learn since ${since}`,
    "",
    table(
      ["Group", since, "Now"],
      [
        ...LEARN_GROUPS.map(([name]) => [
          name,
          before[name].size,
          learnGroups[name].size,
        ]),
        ["**total**", was.size, is.size],
      ]
    ),
    "",
    `- **Added:** ${only(is, was)}`,
    `- **Dropped:** ${only(was, is)}`,
  ].join("\n");
};

if (since != null) console.log(sinceTable());
else console.log(process.argv.includes("--review") ? review : md);

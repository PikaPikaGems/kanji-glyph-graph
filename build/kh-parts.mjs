/**
 * KH parts: our own parts breakdown per kanji, picked from KanjiVG's
 * drawings. The reference card and the game popovers show it.
 *
 *   KanjiVG part trees                         ─┐
 *   raw-data/kh-parts/ours.json                ├─▶ buildKhParts → { partsOf, report, problems }
 *   raw-data/kh-parts/known-parts, aliases     ─┘
 *
 * The rules, in order (details in raw-data/kh-parts/README.md):
 *
 * 1. An override wins. It must pass the stroke check, or ours.json says
 *    why it can't.
 * 2. Candidates: every depth of KanjiVG's tree, a part drawn in two pieces
 *    around another joined into one.
 * 3. Stroke check, for overrides: the parts add up to the kanji's strokes.
 *    Stroke counts are KanjiVG's (and ours.json's), Unihan for the rest.
 * 4. The best cut: at most 4 parts and at most one small piece, then the
 *    fewest single strokes, then every part known, then the fewest parts.
 * 5. Each part shows once, in the form drawn in the kanji, then as ours.json
 *    says (乂 → メ, two dots by where they are drawn).
 * 6. Parts learners know: no rare piece of 2+ strokes unless khRareParts
 *    lists it (𠂉). A kanji that has one is decided again without it.
 * 7. Last, from ours.json: a part's form in the kanji it lists (人 drawn as
 *    a roof in 金 shows as 𠆢), then the pieces we split for learners.
 */

import fs from "node:fs";
import path from "node:path";

/** Reads raw-data/kh-parts/ and KanjiVG's part trees. */
const readJson = (...parts) =>
  JSON.parse(fs.readFileSync(path.join(...parts), "utf8"));

/**
 * KanjiVG's trees with the parts it names after a character of another shape
 * renamed (ours.json "kanjivgRenames"): always ("renames": 巻's top is 龹, not
 * 𠔉), or only where it is drawn with these strokes ("byStrokes": 卩 drawn ㇆㇟
 * is 㔾). Renamed to "", a part has no name, and the rules split it.
 */
const renameElements = (node, { renames, byStrokes }) => {
  if (!Array.isArray(node)) return node;
  const [name, ...rest] = node;
  const drawn = byStrokes[name] && strokeTypes(node).join("");
  return [
    renames[name] ?? byStrokes[name]?.[drawn] ?? name,
    ...rest.slice(0, 2),
    ...rest
      .slice(2)
      .map((child) => renameElements(child, { renames, byStrokes })),
  ];
};

/** The stroke types under a KanjiVG element, in writing order. */
const strokeTypes = (node) =>
  Array.isArray(node) ? node.slice(3).flatMap(strokeTypes) : [node];

const readKanjivg = (rawDir) => {
  const ours = readJson(rawDir, "kh-parts", "ours.json").kanjivgRenames;
  return Object.fromEntries(
    Object.entries(readJson(rawDir, "external", "kanjivg.json")).map(
      // A character's own drawing keeps its name.
      ([char, node]) => [char, [char, ...renameElements(node, ours).slice(1)]]
    )
  );
};

export const readKhPartsSources = (rawDir) => ({
  aliases: JSON.parse(
    fs.readFileSync(path.join(rawDir, "kh-parts", "aliases.json"), "utf8")
  ).aliases,
  knownParts: JSON.parse(
    fs.readFileSync(path.join(rawDir, "kh-parts", "known-parts.json"), "utf8")
  ).parts,
  ours: JSON.parse(
    fs.readFileSync(path.join(rawDir, "kh-parts", "ours.json"), "utf8")
  ),
  kanjivg: readKanjivg(rawDir),
  unihanStrokes: JSON.parse(
    fs.readFileSync(
      path.join(rawDir, "external", "unihan-strokes.json"),
      "utf8"
    )
  ),
});

// ---------------------------------------------------------------------------
// Counters: a list of parts as { part: count }.
// ---------------------------------------------------------------------------

const counter = (list) => {
  const out = new Map();
  for (const item of list) out.set(item, (out.get(item) ?? 0) + 1);
  return out;
};
const total = (count) => [...count.values()].reduce((a, b) => a + b, 0);
const contains = (a, b) => [...b].every(([key, n]) => (a.get(key) ?? 0) >= n);
const countKey = (count) =>
  [...count]
    .map(([key, n]) => `${key}×${n}`)
    .sort()
    .join(" ");
const unique = (list) => [...new Set(list)];

// The CJK Strokes block (㇀–㇣): every character there is one stroke.
const isStrokeCode = (char) => {
  const code = char.codePointAt(0);
  return code >= 0x31c0 && code <= 0x31ef;
};

const MAX_REPEAT = 4;
const MAX_PARTS = 4;
const MAX_CUT_PIECES = 6;
const MAX_CUTS = 300;
/** Marks a piece of a part KanjiVG draws split around another. */
const PIECE = "\u0001";
const OVERRIDE_FROM_STROKES = 7;

// CJK Extension B and later (U+20000 and up: 𥝢 in 黎, 𮥶 in 観) show as a
// box on many phones, so only the ones ours.json lists as seen are used.
const FIRST_RARE_CHAR = 0x20000;

/**
 * @param {object} input
 * @param {string[]} input.kanjiList
 * @param {(kanji: string) => number} input.strokesOfKanji  KanjiVG's count
 * @param {Record<string, string>} input.aliases  raw-data/kh-parts/aliases.json
 * @param {string[]} input.knownParts  raw-data/kh-parts/known-parts.json
 * @param {object} input.ours     raw-data/kh-parts/ours.json
 * @param {object} input.kanjivg  raw-data/external/kanjivg.json
 * @param {Record<string, number>} input.unihanStrokes  Unihan kTotalStrokes
 */
export const buildKhParts = ({
  kanjiList,
  strokesOfKanji,
  aliases,
  knownParts,
  ours,
  kanjivg,
  unihanStrokes,
}) => {
  const problems = [];
  const isKanji = new Set(kanjiList);
  // A part Kanji Heatmap names: a kanji, or one in known-parts.json.
  const knownSet = new Set(knownParts);
  const isNamed = (char) => isKanji.has(char) || knownSet.has(char);
  const strokeFixes = ours.strokes ?? {};
  const strokeChars = ours.strokeChars ?? {};
  const overrides = ours.overrides ?? {};
  const overrideExceptions = ours.overrideStrokeExceptions ?? {};
  // Overrides shown in the order they are written in ours.json: the
  // writing-order search can't see a part drawn around another one there.
  const overrideOrder = new Set([...(ours.overrideOrder?.kanji ?? "")]);
  const sameStrokes = ours.sameStrokes ?? {};
  const displayAs = ours.displayAs ?? {};
  const formsByStrokes = ours.formsByStrokes ?? {};
  const formsInKanji = ours.formsInKanji?.forms ?? {};
  const splitPieces = ours.splitPieces?.pieces ?? {};
  // A stroke's character and the form it shows as (丿 as ノ) are both strokes.
  const strokeCharValues = new Set(
    Object.values(strokeChars).flatMap((char) => [
      char,
      displayAs[char] ?? char,
    ])
  );
  const rareCharsSeen = new Set([...(ours.rareCharsSeen?.chars ?? "")]);
  const khRareParts = new Set([...(ours.khRareParts?.chars ?? "")]);
  const seenOnPhones = (char) =>
    [...char].every(
      (c) => c.codePointAt(0) < FIRST_RARE_CHAR || rareCharsSeen.has(c)
    );
  // A part shown as another character (𠂇 as ナ, 𧾷 as 足) is drawn as that
  // one. Checked again on the final parts (problems).
  const rendersEverywhere = (char) =>
    seenOnPhones(displayAs[char] ?? char) || seenOnPhones(canon(char));
  // KH parts are what learners make mnemonics from: familiar parts, and
  // single strokes named by their stroke names (㇆ "hooked corner"). A rare
  // piece of 2+ strokes is one only if khRareParts lists it (𠂉). The graph
  // does not use this: it names what phones draw.
  const learnerKnows = (char) =>
    isSingleStroke(char) ||
    [...char].every(
      (c) => c.codePointAt(0) < FIRST_RARE_CHAR || khRareParts.has(c)
    );
  const knownPart = (char) =>
    learnerKnows(displayAs[char] ?? char) || learnerKnows(canon(char));
  // Stroke kind for the stroke-order match: ㇕ in 田 and ㇆ in 冂 are both
  // "turning", so 冂 still fits 田.
  const kindOf = new Map(
    Object.entries(ours.strokeKinds ?? {}).flatMap(([kind, types]) =>
      [...types].map((type) => [type, kind])
    )
  );
  const strokeKind = (type) => kindOf.get(type) ?? "turning";

  // -------------------------------------------------------------------------
  // Glyph facts
  // -------------------------------------------------------------------------

  /** The one spelling a part is compared by: 氵 = 水, 俞 = 兪, ⻏ = 阝. */
  const canonCache = new Map();
  const canon = (char) => {
    if (canonCache.has(char)) return canonCache.get(char);
    const path_ = [];
    let current = char;
    let result = null;
    while (!path_.includes(current)) {
      path_.push(current);
      const next = aliases[current];
      if (next == null) {
        result = current;
        break;
      }
      current = next;
    }
    // Alias tables can cycle (艹 ↔ ⺾): every member reads as the smallest.
    if (result == null) {
      result = path_.slice(path_.indexOf(current)).sort()[0];
    }
    canonCache.set(char, result);
    return result;
  };

  /** KanjiVG's tree for a glyph, following aliases (⺡ → 氵). */
  const treeOf = (char) => {
    const seen = new Set();
    let current = char;
    while (current != null && !seen.has(current)) {
      if (kanjivg[current] != null) return kanjivg[current];
      seen.add(current);
      current = aliases[current];
    }
    return null;
  };
  // node = [element, part, position, ...children]; a child is a node or a
  // stroke type (build/import-kanjivg.mjs).
  const leaves = (node) =>
    node
      .slice(3)
      .flatMap((child) => (Array.isArray(child) ? leaves(child) : [child]));
  const nodeStrokes = (node) => (Array.isArray(node) ? leaves(node).length : 1);

  /**
   * A glyph's stroke count from data that counts the Japanese form: ours,
   * then KanjiVG's drawing. null when neither has it.
   */
  const sureCache = new Map();
  const sureStrokes = (char) => {
    if (sureCache.has(char)) return sureCache.get(char);
    let result = null;
    if (
      [...char].length === 1 &&
      (isStrokeCode(char) || strokeCharValues.has(char))
    ) {
      result = 1;
    }
    const seen = new Set();
    let current = char;
    while (result == null && current != null && !seen.has(current)) {
      seen.add(current);
      if (strokeFixes[current] != null) result = strokeFixes[current];
      else if (isKanji.has(current)) result = strokesOfKanji(current);
      else if (kanjivg[current] != null) result = nodeStrokes(kanjivg[current]);
      current = aliases[current];
    }
    sureCache.set(char, result);
    return result;
  };
  /**
   * The same, falling back on Unihan. Unihan counts the mainland form, which
   * can differ from the Japanese one (戋: 5 there, drawn with 6 in 残), so a
   * list that only fails because of a Unihan count is "unknown", not wrong.
   */
  const strokes = (char) => {
    const sure = sureStrokes(char);
    if (sure != null) return sure;
    const seen = new Set();
    let current = char;
    while (current != null && !seen.has(current)) {
      if (unihanStrokes[current] != null) return unihanStrokes[current];
      seen.add(current);
      current = aliases[current];
    }
    return null;
  };
  const isSingleStroke = (char) => strokes(char) === 1;
  const isSmall = (char) => {
    const n = strokes(char);
    return n != null && n <= 2;
  };

  /** A bare stroke (一 丿 ㇆), not a part with a meaning (乙). */
  const isBareStroke = (char) =>
    [...char].length === 1 &&
    (isStrokeCode(char) || strokeCharValues.has(char));

  const shownFrom = Object.fromEntries(
    Object.entries(displayAs).map(([from, to]) => [to, from])
  );
  // A stroke's type by its character, or by the form it shows as (ノ).
  const strokeTypeOf = Object.fromEntries(
    Object.entries(strokeChars).flatMap(([type, char]) =>
      displayAs[char] != null
        ? [
            [char, type],
            [displayAs[char], type],
          ]
        : [[char, type]]
    )
  );
  /**
   * Stroke types drawn in a glyph ({ ㇐: 2, ㇑: 1 }), or null. `loose` reads
   * the strokes ours.json calls the same as one (㇏ in 乂, ㇔ in 図's 乂).
   */
  const typesOf = (char, loose = false) => {
    if ([...char].length !== 1) return null;
    // A part shown as kana (丿 as ノ) has the strokes of the character it
    // stands for: KanjiVG's kana have no stroke types.
    const source = shownFrom[char];
    if (source != null) {
      const types = typesOf(source, loose);
      if (types != null) return types;
    }
    const tree = treeOf(char);
    const types =
      tree != null
        ? leaves(tree)
        : isStrokeCode(char)
          ? [char]
          : strokeTypeOf[char] != null
            ? [strokeTypeOf[char]]
            : null;
    if (types == null) return null;
    return counter(loose ? types.map((t) => sameStrokes[t] ?? t) : types);
  };
  const strokeChar = (type) => strokeChars[type] ?? type;

  // -------------------------------------------------------------------------
  // KanjiVG cuts: a tree read at every depth (場: 土 昜, 土 旦 勿, …)
  // -------------------------------------------------------------------------

  /**
   * [[name, strokes], …] for each way to read `node` as pieces. A piece of a
   * part KanjiVG draws split around another (囗 in 国: 丨 𠃍 first, 一 last)
   * is read as PIECE + its name; `joinPieces` puts the pieces back together.
   */
  const cutsOf = (node, top) => {
    if (!Array.isArray(node)) return [[[strokeChar(node), 1]]];
    const [element, isPiece, , ...children] = node;
    const options = [];
    if (!top && element !== "") {
      options.push([[(isPiece ? PIECE : "") + element, nodeStrokes(node)]]);
    }
    const perChild = children.map((child) => cutsOf(child, false));
    if (perChild.length === 0) return options;
    // Every combination of the children's readings, coarsest first.
    const combine = (index, sofar) => {
      if (options.length > MAX_CUTS) return;
      if (index === perChild.length) {
        if (sofar.length <= MAX_CUT_PIECES) options.push(sofar);
        return;
      }
      for (const option of perChild[index]) {
        if (sofar.length + option.length > MAX_CUT_PIECES) continue;
        combine(index + 1, [...sofar, ...option]);
      }
    };
    combine(0, []);
    return options;
  };

  /**
   * A cut with its split pieces joined into one part (国: 囗 玉), placed where
   * the first piece is. Null when a part's pieces don't add up to the whole
   * part (only one of 囗's pieces is in this cut).
   */
  const joinPieces = (cut) => {
    const out = [];
    const at = new Map();
    for (const [name, n] of cut) {
      if (!name.startsWith(PIECE)) {
        out.push([name, n]);
        continue;
      }
      const element = name.slice(PIECE.length);
      if (at.has(element)) out[at.get(element)][1] += n;
      else {
        at.set(element, out.length);
        out.push([element, n]);
      }
    }
    for (const [element, index] of at) {
      if (out[index][1] !== sureStrokes(element)) return null;
    }
    return out;
  };

  const kvCutsCache = new Map();
  /**
   * Every depth of a glyph's KanjiVG tree as a list of parts. A piece only
   * counts if it has as many strokes as the character it is named after:
   * 研's two halves are named 干 but have 2 strokes each.
   */
  const kvCuts = (char) => {
    if (kvCutsCache.has(char)) return kvCutsCache.get(char);
    const tree = [...char].length === 1 ? kanjivg[char] : null;
    const out = [];
    if (tree != null) {
      const seen = new Set();
      for (const pieces of cutsOf(tree, true)) {
        const cut = joinPieces(pieces);
        if (cut == null) continue;
        if (
          cut.some(
            ([name, n]) => sureStrokes(name) != null && sureStrokes(name) !== n
          )
        )
          continue;
        const names = cut.map(([name]) => name);
        if (names.includes(char)) continue;
        const key = names.join(" ");
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(names);
      }
    }
    kvCutsCache.set(char, out);
    return out;
  };

  // -------------------------------------------------------------------------
  // The stroke check
  // -------------------------------------------------------------------------

  /**
   * How often KanjiVG names each element in a kanji (canon → count). An
   * element split around another (kvg:part) counts once for its pieces.
   */
  const namedCounts = (kanji) => {
    const whole = new Map();
    const pieces = new Map();
    const walk = (node) => {
      if (!Array.isArray(node)) return;
      if (node[0] !== "") {
        const into = node[1] ? pieces : whole;
        into.set(canon(node[0]), (into.get(canon(node[0])) ?? 0) + 1);
      }
      node.slice(3).forEach(walk);
    };
    if (kanjivg[kanji] != null) kanjivg[kanji].slice(3).forEach(walk);
    for (const [key, n] of pieces) {
      whole.set(key, (whole.get(key) ?? 0) + Math.ceil(n / 2));
    }
    return whole;
  };

  /**
   * 'ok' with the list as counted (repeats added), 'unknown' when a part has
   * no stroke count, else 'short' or 'over'. A part named once counts up to
   * 4 times, but only when the kanji's drawing has the strokes for every
   * copy (雨 一 巾 丶 → 丶 ×4; 身 丶 月 is not 3 dots and a moon).
   */
  const strokeCheck = (kanji, list, totalStrokes) => {
    const counts = list.map(strokes);
    if (counts.includes(null)) return { status: "unknown", list };
    const sum = counts.reduce((a, b) => a + b, 0);
    if (sum === totalStrokes) return { status: "ok", list };
    if (list.some((part) => sureStrokes(part) == null)) {
      return { status: "unknown", list };
    }
    if (sum > totalStrokes) return { status: "over", list };
    const drawn = typesOf(kanji, true);
    const parts = unique(list);
    const partTypes = parts.map((part) => typesOf(part, true));
    if (drawn == null || partTypes.includes(null)) {
      return { status: "short", list };
    }
    const partStrokes = parts.map(strokes);
    const base = parts.map((part) => list.filter((x) => x === part).length);
    // A part of 2+ strokes KanjiVG names in this kanji repeats only as often
    // as it is named there (卒 has two 人 but one 十). Single strokes are
    // rarely named, so they may repeat (華 丨 ×3).
    const named = namedCounts(kanji);
    const maxCopies = parts.map((part) =>
      isSingleStroke(part) ? MAX_REPEAT : (named.get(canon(part)) ?? MAX_REPEAT)
    );
    let best = null;
    const search = (index, extra, sumSoFar) => {
      if (index === parts.length) {
        if (sumSoFar !== totalStrokes) return;
        const need = new Map();
        extra.forEach((times, i) => {
          for (const [type, n] of partTypes[i])
            need.set(type, (need.get(type) ?? 0) + n * (base[i] + times));
        });
        if (!contains(drawn, need)) return;
        const added = extra.reduce((a, b) => a + b, 0);
        if (best == null || added < best.added) best = { added, extra };
        return;
      }
      const most = Math.max(
        base[index],
        Math.min(MAX_REPEAT, maxCopies[index])
      );
      for (let times = 0; base[index] + times <= most; times += 1) {
        const next = sumSoFar + times * partStrokes[index];
        if (next > totalStrokes) break;
        search(index + 1, [...extra, times], next);
      }
    };
    search(0, [], sum);
    if (best == null) return { status: "short", list };
    const counted = [...list];
    best.extra.forEach((times, i) => {
      for (let t = 0; t < times; t += 1) counted.push(parts[i]);
    });
    return { status: "ok", list: counted };
  };

  // -------------------------------------------------------------------------
  // Stroke order: a part is written in one go
  // -------------------------------------------------------------------------

  const layoutCache = new Map();
  /**
   * A kanji's strokes in writing order (their kinds: ours.json's
   * strokeKinds), and the strokes each element KanjiVG names there covers. An
   * element split around another (囗 in 図) covers both pieces.
   * `byStrokes` (for the writing order only): an element's pieces go
   * together until they add up to its strokes (川 in 州 is three pieces),
   * not two by two.
   */
  const strokeLayout = (kanji, byStrokes = false) => {
    const key = `${kanji} ${byStrokes}`;
    if (layoutCache.has(key)) return layoutCache.get(key);
    const tree = kanjivg[kanji];
    let layout = null;
    if (tree != null) {
      const types = [];
      const drawn = [];
      const named = new Map();
      const pieces = new Map();
      const addNamed = (char, strokeSet) => {
        if (!named.has(canon(char))) named.set(canon(char), []);
        named.get(canon(char)).push(strokeSet);
      };
      const walk = (node) => {
        if (!Array.isArray(node)) {
          types.push(strokeKind(node));
          drawn.push(node);
          return [types.length - 1];
        }
        const covered = node.slice(3).flatMap(walk);
        if (node[0] !== "" && node[1]) {
          if (!pieces.has(node[0])) pieces.set(node[0], []);
          pieces.get(node[0]).push(covered);
        } else if (node[0] !== "") {
          addNamed(node[0], covered);
        }
        return covered;
      };
      tree.slice(3).forEach(walk);
      // KanjiVG numbers an element's pieces; ours come in drawing order, so
      // each two in a row are one element (or, byStrokes, as many as add up
      // to its strokes).
      for (const [char, list] of pieces) {
        const size = byStrokes ? strokes(char) : null;
        let group = [];
        let count = 0;
        for (const piece of list) {
          group.push(...piece);
          count += 1;
          if (size == null ? count === 2 : group.length >= size) {
            addNamed(char, group);
            group = [];
            count = 0;
          }
        }
        if (group.length > 0) addNamed(char, group);
      }
      layout = { types, drawn, named };
    }
    layoutCache.set(key, layout);
    return layout;
  };

  /** Whether a drawn stroke is this single-stroke part (㇔ is 丶, ㇏ too). */
  const isStroke = (type, part) =>
    type === part ||
    strokeChar(type) === part ||
    strokeChar(sameStrokes[type] ?? type) === part;

  /**
   * "ok" when the kanji's strokes, in writing order, can be dealt out to the
   * list's parts so that each part gets a run of strokes written one after
   * another, of its own stroke kinds — or an element KanjiVG names there,
   * which may be split (囗 in 図). 年 午 厂 fails: 年 is written
   * 丿 一 一 丨 一 丨, so 午 and 厂 interleave. "unknown" without a KanjiVG
   * drawing or a stroke count, else "out of order". Given a Map, `firsts`
   * gets the stroke each part is first written at, and a `placed` array
   * gets [part, stroke] for every copy. `strict`: a part of 2+ strokes that
   * KanjiVG names in the kanji only goes where it names it.
   */
  const orderFit = (
    kanji,
    list,
    firsts = null,
    strict = false,
    placed = null
  ) => {
    const layout = strokeLayout(kanji, firsts != null);
    if (layout == null || list.some((part) => strokes(part) == null)) {
      return "unknown";
    }
    const n = layout.types.length;
    const remaining = counter(list);
    if (list.reduce((sum, part) => sum + strokes(part), 0) !== n) {
      return "unknown";
    }
    const covered = Array(n).fill(false);
    const chosen = [];
    const runFits = (part, start, length) => {
      if (start + length > n) return false;
      for (let i = start; i < start + length; i += 1) {
        if (covered[i]) return false;
      }
      if (strict && length === 1) return isStroke(layout.drawn[start], part);
      const types = typesOf(part);
      if (types == null) return true;
      const kinds = new Map();
      for (const [type, k] of types) {
        kinds.set(strokeKind(type), (kinds.get(strokeKind(type)) ?? 0) + k);
      }
      const run = counter(layout.types.slice(start, start + length));
      return countKey(run) === countKey(kinds);
    };
    const search = () => {
      const first = covered.indexOf(false);
      if (first === -1) return total(remaining) === 0;
      // A part of 2+ strokes KanjiVG names here first, then runs of the
      // right stroke kinds (両: 冂 is strokes 2–3, though 山's kinds fit them
      // too).
      const namedHere = (part) =>
        strokes(part) > 1 &&
        (layout.named.get(canon(part)) ?? []).some(
          (set) => set.length === strokes(part)
        );
      const tries = [];
      for (const [part, left] of remaining) {
        if (left === 0 || strokes(part) < 2) continue;
        for (const set of layout.named.get(canon(part)) ?? []) {
          if (
            set.length === strokes(part) &&
            Math.min(...set) === first &&
            set.every((i) => !covered[i])
          ) {
            tries.push([part, set]);
          }
        }
      }
      for (const [part, left] of remaining) {
        if (left === 0 || (strict && namedHere(part))) continue;
        const length = strokes(part);
        if (runFits(part, first, length)) {
          tries.push([part, Array.from({ length }, (_, i) => first + i)]);
        }
      }
      for (const [part, set] of tries) {
        const left = remaining.get(part);
        if (left === 0 || set.some((i) => covered[i])) continue;
        set.forEach((i) => (covered[i] = true));
        remaining.set(part, left - 1);
        chosen.push([part, first]);
        if (search()) return true;
        chosen.pop();
        remaining.set(part, left);
        set.forEach((i) => (covered[i] = false));
      }
      return false;
    };
    if (!search()) return "out of order";
    for (const [part, at] of chosen) {
      if (firsts != null && !firsts.has(part)) firsts.set(part, at);
    }
    placed?.push(...chosen);
    return "ok";
  };

  /**
   * The list in writing order: each part where it is written (週: 周 ⻌,
   * since ⻌ is written last), or null when the stroke check can't place it.
   * A part written more than once is there once per copy (林 木 木, 品 口 口
   * 口), when the stroke check counts the copies and finds each one's
   * strokes; else once.
   */
  const inWritingOrder = (kanji, list) => {
    if (list.length === 0) return list;
    const result = strokeCheck(kanji, list, strokesOfKanji(kanji));
    if (result.status === "ok") {
      for (const strict of [true, false]) {
        const placed = [];
        if (orderFit(kanji, result.list, new Map(), strict, placed) === "ok") {
          return placed.sort((a, b) => a[1] - b[1]).map(([part]) => part);
        }
      }
    }
    if (list.length < 2) return list;
    const firsts = locate(kanji, list);
    if (firsts == null) return null;
    const at = (part) => firsts.get(part) ?? Infinity;
    return [...list].sort((a, b) => at(a) - at(b));
  };

  /**
   * Where each part is first written, from the strokes KanjiVG names for it
   * and the single strokes left over, for a list the stroke check can't
   * deal out (乗 千 木 一 丨: 千 and 木 share a stroke). Null when a part
   * can't be found.
   */
  const locate = (kanji, list) => {
    const tree = kanjivg[kanji];
    const layout = strokeLayout(kanji, true);
    if (tree == null || layout == null) return null;
    const drawn = [];
    const walk = (node) => {
      if (Array.isArray(node)) node.slice(3).forEach(walk);
      else drawn.push(node);
    };
    tree.slice(3).forEach(walk);
    const claimed = new Set();
    const firsts = new Map();
    const single = (part) => strokes(part) === 1;
    for (const part of list.filter((part) => !single(part))) {
      const free = (layout.named.get(canon(part)) ?? [])
        .filter((set) => set.some((i) => !claimed.has(i)))
        .map((set) => [Math.min(...set), set])
        .sort((a, b) => a[0] - b[0]);
      if (free.length === 0) return null;
      free[0][1].forEach((i) => claimed.add(i));
      firsts.set(part, free[0][0]);
    }
    for (const part of list.filter(single)) {
      const at = drawn.findIndex(
        (type, i) => !claimed.has(i) && isStroke(type, part)
      );
      if (at === -1) return null;
      claimed.add(at);
      firsts.set(part, at);
    }
    return firsts;
  };

  // -------------------------------------------------------------------------
  // Picking
  // -------------------------------------------------------------------------

  /**
   * At most 4 parts and one small piece (no crumbs). A kanji under 7 strokes
   * may have two (九 丿 乙, 及 丿 又): it has little else to be made of.
   */
  const shapeOk = (list, totalStrokes) => {
    const parts = unique(list);
    const smallAllowed = totalStrokes < OVERRIDE_FROM_STROKES ? 2 : 1;
    return (
      new Set(parts.map(canon)).size <= MAX_PARTS &&
      parts.filter(isSmall).length <= smallAllowed
    );
  };
  const singleStrokes = (list) => unique(list).filter(isSingleStroke).length;
  const allNamed = (list) =>
    list.every((part) => isSingleStroke(part) || isNamed(part));
  /** Higher is better, compared left to right. */
  const preference = (list, totalStrokes) => [
    shapeOk(list, totalStrokes) ? 1 : 0,
    -singleStrokes(list),
    allNamed(list) ? 1 : 0,
    -new Set(list.map(canon)).size,
  ];
  const compare = (a, b) => {
    for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
      if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0);
    }
    return 0;
  };
  const maxBy = (items, score) =>
    items.reduce((best, item) =>
      compare(score(item), score(best)) > 0 ? item : best
    );

  /**
   * The form a part takes by how KanjiVG draws it (formsByStrokes in
   * ours.json): two dots are 冫 when drawn as a dot and a rising tick (冷 弱),
   * ⺀ when drawn as two dots (冬 寒), and 丶 when KanjiVG draws them apart.
   */
  const placedForm = (kanji, part) => {
    const forms = formsByStrokes[canon(part)];
    const tree = kanjivg[kanji];
    if (forms == null || tree == null) return part;
    let drawn = null;
    const walk = (node) => {
      if (!Array.isArray(node) || drawn != null) return;
      if (node[0] !== "" && canon(node[0]) === canon(part)) {
        drawn = leaves(node).join("");
        return;
      }
      node.slice(3).forEach(walk);
    };
    tree.slice(3).forEach(walk);
    return forms[drawn ?? "apart"] ?? part;
  };

  const decide = (kanji, onlyKnownParts = false) => {
    const totalStrokes = strokesOfKanji(kanji);
    // An override lists each copy of a repeated part (華 艹 一 艹 干), so
    // its copies stay even where KanjiVG names the part once. It is taken as
    // written: formsByStrokes doesn't apply, because it looks at the first
    // node with that name (兼's top 八 is drawn 丷, its bottom 八 is not).
    if (overrides[kanji] != null) {
      return {
        how: "override",
        parts: overrides[kanji].map((part) => displayAs[part] ?? part),
        from: "ours",
      };
    }
    // A cut with a part a phone may not draw is left out, and on the second
    // try (decideKh) a cut with a part learners wouldn't know. A one-piece
    // cut is a lookalike (巳 drawn as 己, 才 as 扌).
    const fits = (part) =>
      rendersEverywhere(part) && (!onlyKnownParts || knownPart(part));
    const cuts = kvCuts(kanji).filter(
      (list) => list.length >= 2 && list.every(fits)
    );
    // Cuts made only of bare strokes show no parts (口 丨 𠃍 一).
    const usable = cuts.filter((list) => !list.every(isBareStroke));
    const display = (list) =>
      unique(
        list
          .map((part) => placedForm(kanji, part))
          .map((part) => displayAs[part] ?? part)
      );
    const pick = (pool) =>
      maxBy(pool, (list) => preference(list, totalStrokes));

    // The best cut with no crumbs, then the best with at most 4 parts.
    const clean = usable.filter((list) => shapeOk(list, totalStrokes));
    if (clean.length > 0) {
      return { how: "KanjiVG", parts: display(pick(clean)), from: "kv" };
    }
    const fewParts = usable.filter(
      (list) => new Set(list.map(canon)).size <= MAX_PARTS
    );
    if (fewParts.length > 0) {
      return {
        how: "KanjiVG, with small pieces",
        parts: display(pick(fewParts)),
        from: "kv",
      };
    }

    // KanjiVG's coarsest cut, if it has 2+ named parts and 2 strokes at most.
    const named = (list) =>
      unique(list).filter((part) => !isSingleStroke(part));
    const coarsest = cuts[0];
    if (
      coarsest != null &&
      named(coarsest).length >= 2 &&
      coarsest.filter(isSingleStroke).length <= 2
    ) {
      return {
        how: "KanjiVG coarsest cut",
        parts: display(coarsest),
        from: "kv",
      };
    }

    if (totalStrokes >= OVERRIDE_FROM_STROKES) {
      return { how: "needs an override", parts: [], from: null };
    }
    return { how: "no parts", parts: [], from: null };
  };

  // A kanji whose parts are all ones learners know keeps them. Otherwise
  // it is decided again without the others. That list is kept if every part
  // is one learners know and at most one is a bare stroke; else the kanji
  // shows no parts (派: 氵 𠂢 would be 氵 丿 亻 ㇏; 衣: 亠 𧘇).
  const decideKh = (kanji) => {
    const first = decide(kanji);
    if (first.parts.every(learnerKnows)) return first;
    const second = decide(kanji, true);
    if (
      second.parts.length > 0 &&
      second.parts.every(learnerKnows) &&
      second.parts.filter(isBareStroke).length <= 1
    ) {
      return second;
    }
    return { how: "no parts (rare pieces)", parts: [], from: null };
  };

  // Last, on the picked list: the form a part takes in the kanji ours.json
  // lists (人 drawn as a roof in 金 is 𠆢), then the pieces we split for
  // learners (亼 → 𠆢 一). Each part still shows once.
  const formIn = (kanji, part) => {
    const form = Object.entries(formsInKanji[part] ?? {}).find(([, list]) =>
      [...list].includes(kanji)
    );
    return form?.[0] ?? part;
  };
  // Two loose single strokes written one right after the other show as the
  // part they make together (ours.json strokePairs: 丶 then 丿 is 丷 in 立).
  // A stroke is loose when no element KanjiVG names around it is one of the
  // kanji's other parts.
  const strokePairs = Object.entries(ours.strokePairs?.pairs ?? {});
  const strokesWithChain = (node, chain, out) => {
    if (!Array.isArray(node)) {
      out.push({ type: node, chain });
      return out;
    }
    const next = node[0] ? [...chain, node[0]] : chain;
    for (const child of node.slice(3)) strokesWithChain(child, next, out);
    return out;
  };
  const joinPairs = (kanji, parts) => {
    const tree = kanjivg[kanji];
    if (tree == null) return parts;
    let result = parts;
    for (const [types, shape] of strokePairs) {
      const [first, second] = [...types];
      // The parts are already in the form they show as (丿 as ノ).
      const [a, b] = [first, second].map(
        (type) => displayAs[strokeChar(type)] ?? strokeChar(type)
      );
      if (!result.includes(a) || !result.includes(b)) continue;
      const others = new Set(result.filter((part) => part !== a && part !== b));
      const strokes = tree
        .slice(3)
        .flatMap((child) => strokesWithChain(child, [], []));
      const loose = (stroke) => !stroke.chain.some((el) => others.has(el));
      const paired = strokes.some(
        (stroke, i) =>
          stroke.type === first &&
          strokes[i + 1]?.type === second &&
          loose(stroke) &&
          loose(strokes[i + 1])
      );
      if (paired) {
        result = result
          .map((part) => (part === a ? shape : part))
          .filter((part) => part !== b);
      }
    }
    return result;
  };
  // Neighbours in the list that show as the part they make together
  // (ours.json joinParts: 尸 口 辛 is 辟 in 壁 避), in the order the runs are
  // written there. build/kh-order.mjs then checks the strokes. A run never
  // makes a kanji its own part: 方 攵 is 放 in 激, but 放 is 方 攵.
  const joinRuns = (ours.joinParts?.runs ?? []).map(([run, into]) => ({
    run: run.split(" "),
    into: into.split(" "),
  }));
  const joinNeighbours = (kanji, parts) =>
    joinRuns.reduce((list, { run, into }) => {
      if (into.includes(kanji)) return list;
      const out = [];
      for (let i = 0; i < list.length;) {
        if (run.every((part, k) => list[i + k] === part)) {
          out.push(...into);
          i += run.length;
        } else {
          out.push(list[i]);
          i += 1;
        }
      }
      return out;
    }, parts);
  /** One part of the list as it shows: its form here, split, displayed. */
  const shown = (kanji, part) =>
    (splitPieces[formIn(kanji, part)] ?? [formIn(kanji, part)]).map(
      (piece) => displayAs[piece] ?? piece
    );
  /**
   * The list as it shows. A part shows once, unless the list has it once per
   * copy (林 木 木): a part shows as often as the copies of one listed part
   * give it, so two parts that show the same way (𠂊 ⺈ → ク), or a split
   * piece that is also a part, don't make copies.
   */
  const finish = (kanji, parts) => {
    const copies = new Map();
    for (const part of unique(parts)) {
      const pieces = parts
        .filter((x) => x === part)
        .flatMap((x) => shown(kanji, x));
      for (const piece of unique(pieces)) {
        const n = pieces.filter((x) => x === piece).length;
        copies.set(piece, Math.max(copies.get(piece) ?? 1, n));
      }
    }
    const seen = new Map();
    const list = joinPairs(
      kanji,
      parts.flatMap((part) => shown(kanji, part))
    ).filter((part) => {
      seen.set(part, (seen.get(part) ?? 0) + 1);
      return seen.get(part) <= (copies.get(part) ?? 1);
    });
    // An override is already the list to show.
    return overrides[kanji] != null ? list : joinNeighbours(kanji, list);
  };

  const partsOf = {};
  const kanjiReport = {};
  const needsOverride = [];
  for (const kanji of kanjiList) {
    const decided = decideKh(kanji);
    // A first guess from KanjiVG; build/kh-order.mjs then proves the order
    // on the glyph graph.
    const ordered =
      overrides[kanji] != null && overrideOrder.has(kanji)
        ? decided.parts
        : inWritingOrder(kanji, decided.parts);
    const result = {
      ...decided,
      parts: finish(kanji, ordered ?? decided.parts),
    };
    partsOf[kanji] = result.parts;
    kanjiReport[kanji] = {
      ...result,
      kv: kvCuts(kanji).slice(0, 4),
      inKanjivg: kanjivg[kanji] != null,
    };
    if (result.how === "needs an override") needsOverride.push(kanji);
    // Every kanji has parts. Only a kanji that is a single basic shape
    // (一 乙 人 入 八) lists itself as its one part.
    if (result.parts.length === 0) {
      problems.push(
        `kh-parts: ${kanji} has no parts (${result.how}): add an override`
      );
    } else if (
      result.parts.length === 1 &&
      (result.parts[0] !== kanji || overrides[kanji] == null)
    ) {
      problems.push(
        `kh-parts: ${kanji} has one part, ${result.parts[0]}: list at least two, or the kanji itself in an override`
      );
    }
    const unseen = result.parts.filter((part) => !seenOnPhones(part));
    if (unseen.length > 0) {
      problems.push(
        `kh-parts: ${kanji} shows ${unseen.join(" ")}, not in rareCharsSeen`
      );
    }
  }

  // A kanji listed in formsInKanji must still have that part.
  for (const [part, forms] of Object.entries(formsInKanji)) {
    for (const list of Object.values(forms)) {
      for (const kanji of list) {
        if (!(kanjiReport[kanji]?.parts ?? []).length) {
          problems.push(
            `kh-parts: formsInKanji lists ${kanji}, not a kanji with parts`
          );
          continue;
        }
        const form = formIn(kanji, part);
        if (!partsOf[kanji].includes(displayAs[form] ?? form)) {
          problems.push(
            `kh-parts: formsInKanji lists ${kanji}, which has no ${part}`
          );
        }
      }
    }
  }

  // An override must add up like any other list, unless ours.json says why
  // it can't (果: 田 and 木 share the middle stroke).
  const overridesFailingCheck = {};
  for (const [kanji, list] of Object.entries(overrides)) {
    if (!isKanji.has(kanji)) continue;
    const status = strokeCheck(kanji, list, strokesOfKanji(kanji)).status;
    if (status !== "ok" && overrideExceptions[kanji] == null) {
      overridesFailingCheck[kanji] = status;
    }
  }
  for (const kanji of Object.keys(overrideExceptions)) {
    if (overrides[kanji] == null)
      problems.push(
        `kh-parts: stroke exception for ${kanji}, which has no override`
      );
  }

  const report = {
    summary: Object.fromEntries(
      [
        ...Object.values(kanjiReport).reduce(
          (counts, { how }) => counts.set(how, (counts.get(how) ?? 0) + 1),
          new Map()
        ),
      ].sort((a, b) => b[1] - a[1])
    ),
    needsOverride,
    overridesFailingCheck,
    kanji: kanjiReport,
  };
  for (const kanji of Object.keys(overrides)) {
    if (!isKanji.has(kanji))
      problems.push(`kh-parts: override for ${kanji}, which is not a kanji`);
  }
  // Shared with the glyph graph (build/glyph-graph.mjs).
  const helpers = {
    joinNeighbours,
    /** A name or a stroke type, as a parts list shows it. */
    shownAs: (name) => displayAs[strokeChar(name)] ?? strokeChar(name),
    strokes,
    canon,
    rendersEverywhere,
    strokeKind,
    displayAs,
    isNamed,
  };
  return { partsOf, report, problems, helpers };
};

/**
 * KH parts: our own parts breakdown per kanji, picked from five sources and
 * KanjiVG's drawings. The reference card and the game popovers show it.
 *
 *   TopoKanji (raw-data/kanji-heatmap)         ─┐
 *   yagays, Scott, hlorenzi, kanjium           ├─▶ buildKhParts → { partsOf, report, problems }
 *   KanjiVG part trees                          │
 *   raw-data/kh-parts/ours.json                ─┘
 *
 * The rules, in order (details in raw-data/kh-parts/README.md):
 *
 * 1. An override in ours.json wins. It must pass the stroke check too, or
 *    ours.json says why it can't (parts that share a stroke).
 * 2. Candidates: TopoKanji's, yagays' and Scott's lists, hlorenzi's and
 *    kanjium's [meaning part, sound part], and every depth of KanjiVG's tree.
 * 3. A list must add up to the kanji's strokes exactly. A part a source names
 *    once may count up to 4 times, when the drawing shows those strokes.
 * 4. It must follow the stroke order: each part's strokes are written one
 *    after another (or KanjiVG names it there, split around another part).
 * 5. Lists that are the same breakdown at different depths form a family.
 * 6. The family most sources back wins; yagays and KanjiVG are one source.
 * 7. Within it: at most 4 parts and at most one small piece (no crumbs; two
 *    under 7 strokes), then
 *    the fewest single strokes, then every part with a keyword, then the
 *    fewest parts.
 * 8. Backed by one source only (no source preferred): the best clean list, a
 *    list completed with 1–2 missing strokes, the best list with crumbs,
 *    sources naming the same parts, KanjiVG's coarsest cut. A kanji with 7+
 *    strokes left with nothing needs an override, or a reason in noParts.
 * 9. Each part shows once, in the form drawn in the kanji, then as ours.json
 *    says: a shape with no meaning as katakana (乂 → メ), two dots by where
 *    they are drawn (冫 a dot and a rising tick, ⺀ two dots, 丶 apart).
 * 10. Parts learners know: no rare piece of 2+ strokes unless khRareParts
 *    lists it (𠂉). A kanji that has one is decided again without it, and
 *    shows no parts if that leaves 2+ bare strokes (派: 氵 丿 亻 ㇏). The
 *    graph doesn't use this rule.
 * 11. Last, from ours.json: a part's form in the kanji it lists (人 drawn as
 *    a roof in 金 shows as 𠆢), then the pieces we split for learners
 *    (亼 → 𠆢 一). Each part still shows once.
 */

import fs from "node:fs";
import path from "node:path";

/** Reads raw-data/kh-parts/ours.json and KanjiVG's part trees. */
export const readKhPartsSources = (rawDir) => ({
  ours: JSON.parse(
    fs.readFileSync(path.join(rawDir, "kh-parts", "ours.json"), "utf8")
  ),
  kanjivg: JSON.parse(
    fs.readFileSync(path.join(rawDir, "external", "kanjivg.json"), "utf8")
  ),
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
const minus = (a, b) => {
  const out = new Map();
  for (const [key, n] of a) {
    const left = n - (b.get(key) ?? 0);
    if (left > 0) out.set(key, left);
  }
  return out;
};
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
const OVERRIDE_FROM_STROKES = 7;

// CJK Extension B and later (U+20000 and up: 𥝢 in 黎, 𮥶 in 観) show as a
// box on many phones, so only the ones ours.json lists as seen are used.
const FIRST_RARE_CHAR = 0x20000;

/**
 * @param {object} input
 * @param {string[]} input.kanjiList
 * @param {(kanji: string) => number} input.strokesOfKanji
 * @param {(kanji: string) => string[]} input.topoKanjiOf  TopoKanji's list
 * @param {Record<string, object>} input.structureSources  { hl, ka, sc, ya }
 * @param {Record<string, string>} input.aliases
 * @param {Record<string, number>} input.radicalStrokes
 * @param {(char: string) => string | undefined} input.keywordOf
 * @param {object} input.ours     raw-data/kh-parts/ours.json
 * @param {object} input.kanjivg  raw-data/external/kanjivg.json
 * @param {Record<string, number>} input.unihanStrokes  Unihan kTotalStrokes
 */
export const buildKhParts = ({
  kanjiList,
  strokesOfKanji,
  topoKanjiOf,
  structureSources,
  aliases,
  radicalStrokes,
  keywordOf,
  ours,
  kanjivg,
  unihanStrokes,
}) => {
  const problems = [];
  const isKanji = new Set(kanjiList);
  const sameParts = ours.sameParts ?? {};
  const strokeFixes = ours.strokes ?? {};
  const strokeChars = ours.strokeChars ?? {};
  const overrides = ours.overrides ?? {};
  const overrideExceptions = ours.overrideStrokeExceptions ?? {};
  const noParts = ours.noParts ?? {};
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
      const next = sameParts[current] ?? aliases[current];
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
  const canonCount = (list) => counter(list.map(canon));
  const setKey = (list) => unique(list.map(canon)).sort().join(" ");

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
   * Kanji Heatmap, the radical drawer, KanjiVG. null when none has it.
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
      else if (radicalStrokes[current] != null)
        result = radicalStrokes[current];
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

  /** [[name, strokes], …] for each way to read `node` as pieces. */
  const cutsOf = (node, top) => {
    if (!Array.isArray(node)) return [[[strokeChar(node), 1]]];
    const [element, isPiece, , ...children] = node;
    const options = [];
    if (!top && element !== "" && !isPiece) {
      options.push([[element, nodeStrokes(node)]]);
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
      for (const cut of cutsOf(tree, true)) {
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

  /**
   * A part of 4+ strokes broken into bare strokes is not a breakdown: it
   * would link every list to every other. A small part's strokes are (囗 is
   * 丨 𠃍 一, so 廾 囗 禾 and 艹 丨 𠃍 禾 一 are one breakdown of 菌).
   */
  const isStrokeSplit = (list, partStrokes) =>
    list.every(isSingleStroke) && (partStrokes == null || partStrokes > 3);

  /** Pieces groups of a kanji's tree break into, by their stroke count. */
  const treeGroups = (kanji) => {
    const out = new Map();
    const walk = (node, top) => {
      if (!Array.isArray(node)) return;
      if (!top) {
        for (const cut of cutsOf(node, true)) {
          const names = cut.map(([name]) => name);
          const n = nodeStrokes(node);
          if (names.length > 1 && !names.every(isSingleStroke)) {
            if (!out.has(n)) out.set(n, new Map());
            const count = canonCount(names);
            out.get(n).set(countKey(count), count);
          }
        }
      }
      for (const child of node.slice(3)) walk(child, false);
    };
    const tree = kanjivg[kanji];
    if (tree != null) walk(tree, true);
    return out;
  };

  // -------------------------------------------------------------------------
  // Families: the same breakdown at different depths (亲 見 = 立 木 見)
  // -------------------------------------------------------------------------

  const listsOf = (char) => {
    const lists = [];
    if (isKanji.has(char)) lists.push(topoKanjiOf(char));
    lists.push(structureSources.ya[char], structureSources.sc[char]);
    return lists.filter(
      (list) => Array.isArray(list) && list.length > 0 && !list.includes(char)
    );
  };

  const decompsCache = new Map();
  /** Ways a part breaks into smaller parts: its tree, and sources' lists. */
  const decomps = (part) => {
    if ([...part].length !== 1) return [];
    if (decompsCache.has(part)) return decompsCache.get(part);
    const out = new Map();
    for (const list of [...kvCuts(part), ...listsOf(part)]) {
      if (isStrokeSplit(list, strokes(part))) continue;
      const count = canonCount(list);
      out.set(countKey(count), count);
    }
    const result = [...out.values()];
    decompsCache.set(part, result);
    return result;
  };

  /** fine is coarse with some of its parts broken into smaller ones. */
  const refines = (fine, coarse, context) => {
    const f = canonCount(fine);
    const c = canonCount(coarse);
    const fineLeft = minus(f, c);
    const coarseLeft = minus(c, f);
    if (total(coarseLeft) === 0 || total(fineLeft) === 0) return false;
    if (total(fineLeft) <= total(coarseLeft)) return false;
    const parts = [...coarseLeft].flatMap(([key, n]) => Array(n).fill(key));
    const go = (index, rest) => {
      if (index === parts.length) return total(rest) === 0;
      const original =
        coarse.find((x) => canon(x) === parts[index]) ?? parts[index];
      let n = strokes(original);
      if (n == null) {
        const others = coarse.filter((x) => x !== original).map(strokes);
        if (!others.includes(null)) {
          n = context.total - others.reduce((a, b) => a + b, 0);
        }
      }
      const options = [
        ...decomps(parts[index]),
        ...decomps(original),
        ...(context.groups.get(n ?? -1)?.values() ?? []),
      ];
      for (const option of options) {
        if (contains(rest, option) && go(index + 1, minus(rest, option)))
          return true;
      }
      return false;
    };
    return go(0, fineLeft);
  };
  const compatible = (a, b, context) =>
    setKey(a) === setKey(b) || refines(a, b, context) || refines(b, a, context);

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

  /**
   * A list 1–2 strokes short, completed with the strokes the drawing has
   * left over (牛 二 丨 → 二 丨 丿).
   */
  const complete = (kanji, lists, totalStrokes) => {
    const drawn = typesOf(kanji);
    if (drawn == null) return null;
    for (const list of [...lists].sort((a, b) => a.length - b.length)) {
      const counts = list.map(strokes);
      if (counts.includes(null)) continue;
      const missing = totalStrokes - counts.reduce((a, b) => a + b, 0);
      if (missing < 1 || missing > 2) continue;
      const partTypes = list.map((part) => typesOf(part));
      if (partTypes.includes(null)) continue;
      let rest = drawn;
      for (const types of partTypes) {
        if (!contains(rest, types)) {
          rest = null;
          break;
        }
        rest = minus(rest, types);
      }
      if (rest == null || total(rest) !== missing) continue;
      return [
        ...list,
        ...[...rest].flatMap(([type, n]) => Array(n).fill(strokeChar(type))),
      ];
    }
    return null;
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
   * gets the stroke each part is first written at. `strict`: a part of 2+
   * strokes that KanjiVG names in the kanji only goes where it names it.
   */
  const orderFit = (kanji, list, firsts = null, strict = false) => {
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
    return "ok";
  };

  /**
   * The list in writing order: each part where it is first written (週:
   * 周 ⻌, since ⻌ is written last), or null when the stroke check can't
   * place it.
   */
  const inWritingOrder = (kanji, list) => {
    if (list.length < 2) return list;
    const result = strokeCheck(kanji, list, strokesOfKanji(kanji));
    let firsts = null;
    if (result.status === "ok") {
      for (const strict of [true, false]) {
        const found = new Map();
        if (orderFit(kanji, result.list, found, strict) === "ok") {
          firsts = found;
          break;
        }
      }
    }
    firsts ??= locate(kanji, list);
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

  // yagays is built from KanjiVG, so the two count as one source.
  const SOURCE_GROUP = {
    tk: "tk",
    ya: "kvg",
    kv: "kvg",
    sc: "sc",
    hl: "hl",
    ka: "ka",
  };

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
  const allKeywords = (list) =>
    list.every((part) => isSingleStroke(part) || keywordOf(part) != null);
  /** Higher is better, compared left to right. */
  const preference = (list, totalStrokes) => [
    shapeOk(list, totalStrokes) ? 1 : 0,
    -singleStrokes(list),
    allKeywords(list) ? 1 : 0,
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

  /** Every element KanjiVG names in a kanji's tree → strokes it takes there. */
  const drawnElements = (kanji) => {
    const out = new Map();
    const walk = (node) => {
      if (!Array.isArray(node)) return;
      if (node[0] !== "" && !node[1]) out.set(node[0], nodeStrokes(node));
      node.slice(3).forEach(walk);
    };
    if (kanjivg[kanji] != null) kanjivg[kanji].slice(3).forEach(walk);
    return out;
  };
  /**
   * The form KanjiVG draws for a source's part, when the part as the source
   * spells it doesn't fit the strokes drawn there (辶 4 where ⻌ takes 3; 肉
   * 6 where 月 takes 4). Spellings that fit (巳 for 己, 水 for a 4-stroke
   * 氺) are left to the display vote: KanjiVG often names the base form.
   */
  const drawnForm = (part, drawn) => {
    if (drawn.has(part)) return part;
    const drawnStrokes = (char) =>
      kanjivg[char] != null ? nodeStrokes(kanjivg[char]) : sureStrokes(char);
    const forms = [...drawn].filter(
      ([form, n]) => canon(form) === canon(part) && drawnStrokes(part) !== n
    );
    return forms.length === 1 ? forms[0][0] : part;
  };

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

  const sourceLists = (kanji) => {
    const lists = {};
    const tk = topoKanjiOf(kanji);
    if (tk.length > 0) lists.tk = tk;
    for (const name of ["ya", "sc"]) {
      const list = structureSources[name][kanji];
      if (Array.isArray(list) && list.length > 0) lists[name] = list;
    }
    const hl = structureSources.hl[kanji] ?? {};
    if (hl.semantic && hl.phonetic) lists.hl = [hl.semantic, hl.phonetic];
    const ka = structureSources.ka[kanji];
    if (
      ka?.[2] &&
      ka[4] === "Phono-semantic compound" &&
      canon(ka[1] ?? ka[0]) !== canon(ka[2])
    ) {
      lists.ka = [ka[1] ?? ka[0], ka[2]];
    }
    const drawn = drawnElements(kanji);
    for (const [name, list] of Object.entries(lists)) {
      // A list naming the kanji itself breaks nothing down.
      if (list.includes(kanji)) delete lists[name];
      // Read each part as the form drawn in this kanji: a source's 辶 in 近
      // is the 3-stroke ⻌ KanjiVG draws there.
      else lists[name] = list.map((part) => drawnForm(part, drawn));
    }
    return lists;
  };

  const decide = (kanji, onlyKnownParts = false) => {
    const totalStrokes = strokesOfKanji(kanji);
    if (overrides[kanji] != null) {
      return {
        how: "override",
        parts: unique(
          overrides[kanji]
            .map((part) => placedForm(kanji, part))
            .map((part) => displayAs[part] ?? part)
        ),
        from: "ours",
      };
    }
    // A basic shape we chose to show without parts (門), with its reason.
    if (noParts[kanji] != null) {
      return { how: "no parts (ours)", parts: [], from: "ours" };
    }
    const context = { total: totalStrokes, groups: treeGroups(kanji) };
    // A list with a part a phone may not draw is left out, and on the
    // second try (decideKh) a list with a part learners wouldn't know.
    const fits = (part) =>
      rendersEverywhere(part) && (!onlyKnownParts || knownPart(part));
    const allLists = Object.fromEntries(
      Object.entries(sourceLists(kanji)).filter(([, list]) => list.every(fits))
    );
    // A one-piece cut is a lookalike (巳 drawn as 己, 才 as 扌).
    const cuts = kvCuts(kanji).filter(
      (list) => list.length >= 2 && list.every(fits)
    );
    // A one-part list is never shown as it is: it is a lookalike (巳 己) or
    // short (千 十). It can still be completed (千 十 丿).
    const lists = Object.fromEntries(
      Object.entries(allLists).filter(([, list]) => list.length >= 2)
    );
    const checked = {};
    for (const [name, list] of Object.entries(lists)) {
      checked[name] = strokeCheck(kanji, list, totalStrokes);
    }

    // A list that adds up must also follow the stroke order.
    const candidates = [];
    for (const [name, result] of Object.entries(checked)) {
      if (result.status === "unknown") {
        candidates.push({ from: name, list: result.list });
      }
      if (
        result.status === "ok" &&
        orderFit(kanji, result.list) !== "out of order"
      ) {
        candidates.push({ from: name, list: result.list });
      }
    }
    for (const list of cuts) candidates.push({ from: "kv", list });
    // Lists made only of bare strokes show no parts (口 丨 𠃍 一).
    const usable = candidates.filter(({ list }) => !list.every(isBareStroke));

    // Spell each part the way most lists in the family do; KanjiVG, which
    // follows the drawing, breaks ties (説 兑, 輸 俞).
    const display = (list, family) => {
      // Two spellings in one list are two parts (漆 氵 and 氺): keep both.
      const spellings = new Map();
      for (const part of list) {
        if (!spellings.has(canon(part))) spellings.set(canon(part), new Set());
        spellings.get(canon(part)).add(part);
      }
      const spell = (part) => {
        if (spellings.get(canon(part)).size > 1) return part;
        // One vote per source for each form, however many lists it has.
        const voters = new Map();
        let drawnForm = null;
        for (const { from, list: other } of family) {
          for (const form of other) {
            if (canon(form) !== canon(part)) continue;
            if (!voters.has(form)) voters.set(form, new Set());
            voters.get(form).add(from);
            if (from === "kv") drawnForm = form;
          }
        }
        const votes = new Map(
          [...voters].map(([form, sources]) => [form, sources.size])
        );
        if (votes.size === 0) return part;
        const top = Math.max(...votes.values());
        const best = [...votes].filter(([, n]) => n === top).map(([f]) => f);
        return best.includes(drawnForm) ? drawnForm : best[0];
      };
      return unique(
        list
          .map(spell)
          .map((part) => placedForm(kanji, part))
          .map((part) => displayAs[part] ?? part)
      );
    };

    let family = [];
    let support = 0;
    if (usable.length > 0) {
      const parent = usable.map((_, i) => i);
      const find = (i) => {
        while (parent[i] !== i) {
          parent[i] = parent[parent[i]];
          i = parent[i];
        }
        return i;
      };
      for (let i = 0; i < usable.length; i += 1) {
        for (let j = i + 1; j < usable.length; j += 1) {
          if (
            find(i) !== find(j) &&
            compatible(usable[i].list, usable[j].list, context)
          ) {
            parent[find(i)] = find(j);
          }
        }
      }
      const families = new Map();
      usable.forEach((candidate, i) => {
        const root = find(i);
        if (!families.has(root)) families.set(root, []);
        families.get(root).push(candidate);
      });
      const groupsOf = (members) =>
        new Set(members.map(({ from }) => SOURCE_GROUP[from])).size;
      const bestMember = (members) =>
        maxBy(members, ({ from, list }) => [
          ...preference(list, totalStrokes),
          from === "kv" ? 0 : 1,
        ]);
      // Ties between families go to the one KanjiVG draws (飾 𠂉, not 人).
      family = maxBy([...families.values()], (members) => {
        const [shape, strokesScore, ...rest] = preference(
          bestMember(members).list,
          totalStrokes
        );
        return [
          groupsOf(members),
          shape,
          strokesScore,
          members.some(({ from }) => from === "kv") ? 1 : 0,
          ...rest,
        ];
      });
      support = groupsOf(family);
      const pick = bestMember(family);
      if (support >= 2) {
        const kvOnly =
          pick.from === "kv" &&
          !usable.some(
            ({ from, list }) =>
              from !== "kv" && setKey(list) === setKey(pick.list)
          );
        return {
          how: kvOnly ? "agreement (KanjiVG level)" : "agreement",
          parts: display(pick.list, family),
          from: pick.from,
        };
      }
    }

    // Backed by one source only: the best list that adds up and follows the
    // stroke order, whichever source it comes from.
    const added = usable.filter(
      ({ from }) => from === "kv" || checked[from]?.status === "ok"
    );
    const pickOne = (pool) =>
      maxBy(pool, ({ from, list }) => [
        ...preference(list, totalStrokes),
        from === "kv" ? 0 : 1,
      ]);
    const clean = added.filter(({ list }) => shapeOk(list, totalStrokes));
    if (clean.length > 0) {
      const pick = pickOne(clean);
      return {
        how: "one source",
        parts: display(pick.list, family),
        from: pick.from,
      };
    }
    const completed = complete(kanji, Object.values(allLists), totalStrokes);
    // Completing can leave only bare strokes (口 丨 一 𠃍): no parts.
    if (completed != null && !completed.every(isBareStroke)) {
      return {
        how: "completed missing strokes",
        parts: display(completed, family),
        from: "completed",
      };
    }
    // Crumbs, but at most 4 parts (状 before 丬 counted 3: 丨 丶 犬).
    const fewParts = added.filter(
      ({ list }) => new Set(list.map(canon)).size <= MAX_PARTS
    );
    if (fewParts.length > 0) {
      const pick = pickOne(fewParts);
      return {
        how: "one source, with small pieces",
        parts: display(pick.list, family),
        from: pick.from,
      };
    }

    const everything = [
      ...Object.entries(lists).map(([from, list]) => ({ from, list })),
      ...cuts.map((list) => ({ from: "kv", list })),
    ];
    // Two sources name the same parts even though the strokes don't add up
    // (郎 良 ⻏: this 良 is drawn with 6 strokes, not 7).
    const named = (list) =>
      unique(list).filter((part) => !isSingleStroke(part));
    const bySet = new Map();
    for (const [name, list] of Object.entries(lists)) {
      const parts = named(list);
      if (parts.length < 2) continue;
      const key = setKey(parts);
      if (!bySet.has(key)) bySet.set(key, { parts, groups: new Set() });
      bySet.get(key).groups.add(SOURCE_GROUP[name]);
    }
    const agreed = [...bySet.values()].filter(({ groups }) => groups.size >= 2);
    if (agreed.length > 0) {
      const best = maxBy(agreed, ({ groups, parts }) => [
        groups.size,
        ...preference(parts, totalStrokes),
      ]);
      return {
        how: "sources name the same parts",
        parts: display(best.parts, everything),
        from: "agree",
      };
    }

    // KanjiVG's coarsest cut, if it has 2+ named parts and 2 strokes at most.
    const coarsest = cuts[0];
    if (
      coarsest != null &&
      named(coarsest).length >= 2 &&
      coarsest.filter(isSingleStroke).length <= 2
    ) {
      return {
        how: "KanjiVG coarsest cut",
        parts: display(coarsest, everything),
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

  /** ok, out of order, unknown, short, over or one part, for the report. */
  const checkStatus = (kanji, list) => {
    if (list.length < 2) return "one part";
    const result = strokeCheck(kanji, list, strokesOfKanji(kanji));
    if (result.status !== "ok") return result.status;
    return orderFit(kanji, result.list) === "out of order"
      ? "out of order"
      : "ok";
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
  const finish = (kanji, parts) =>
    unique(
      joinPairs(
        kanji,
        parts
          .map((part) => formIn(kanji, part))
          .flatMap((part) => splitPieces[part] ?? [part])
          .map((part) => displayAs[part] ?? part)
      )
    );

  const partsOf = {};
  const kanjiReport = {};
  const needsOverride = [];
  for (const kanji of kanjiList) {
    const decided = decideKh(kanji);
    // A first guess from KanjiVG; build/kh-order.mjs then proves the order
    // on the glyph graph.
    const ordered = inWritingOrder(kanji, decided.parts);
    const result = {
      ...decided,
      parts: finish(kanji, ordered ?? decided.parts),
    };
    partsOf[kanji] = result.parts;
    kanjiReport[kanji] = {
      ...result,
      sources: Object.fromEntries(
        Object.entries(sourceLists(kanji)).map(([name, list]) => [
          name,
          {
            list,
            check: checkStatus(kanji, list),
            strokes: list.map(strokes),
          },
        ])
      ),
      kv: kvCuts(kanji).slice(0, 4),
      inKanjivg: kanjivg[kanji] != null,
    };
    if (result.how === "needs an override") needsOverride.push(kanji);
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
  for (const kanji of Object.keys(noParts)) {
    if (!isKanji.has(kanji)) {
      problems.push(
        `kh-parts: noParts entry for ${kanji}, which is not a kanji`
      );
    }
    if (overrides[kanji] != null) {
      problems.push(`kh-parts: ${kanji} has both an override and noParts`);
    }
  }
  for (const kanji of Object.keys(overrideExceptions)) {
    if (overrides[kanji] == null)
      problems.push(
        `kh-parts: stroke exception for ${kanji}, which has no override`
      );
  }

  // Parts no data gives a stroke count, so lists using them can't be checked.
  const noStrokeCount = {};
  for (const kanji of kanjiList) {
    for (const list of Object.values(sourceLists(kanji))) {
      for (const part of list) {
        if (strokes(part) == null) (noStrokeCount[part] ??= []).push(kanji);
      }
    }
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
    noStrokeCount,
    kanji: kanjiReport,
  };
  for (const kanji of Object.keys(overrides)) {
    if (!isKanji.has(kanji))
      problems.push(`kh-parts: override for ${kanji}, which is not a kanji`);
  }
  // Shared with the glyph graph (build/glyph-graph.mjs).
  const helpers = {
    sourceLists,
    strokes,
    canon,
    rendersEverywhere,
    strokeKind,
    displayAs,
  };
  return { partsOf, report, problems, helpers };
};

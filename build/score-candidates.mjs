/**
 * Every part a kanji's strokes could be, for the scoring
 * (build/score-parts.mjs): each run of strokes, each pair of runs around other
 * strokes and each KanjiVG group is compared with a library of drawings, and
 * the names it looks like are its candidates. Each stroke on its own is one
 * too, so every kanji can be split somehow.
 *
 * A kanji never compares with itself: its own parts as they are today are left
 * out, so the scoring can't just repeat them.
 */

import { difference, makeDrawings } from "./shapes.mjs";

/** Strokes drawn more differently than this aren't the part. */
const MAX_DIFFERENCE = 0.25;
/** The same for a part written in two runs: many pairs look like something. */
const MAX_DIFFERENCE_SPLIT = 0.14;
/** A part written in two runs has at most this many strokes, */
const MAX_SPLIT_STROKES = 9;
/** and its second run at most this many (囗's last line, 衣's bottom). */
const MAX_SECOND_RUN = 4;
/** Names kept for the same strokes, the closest first. */
const MAX_NAMES = 8;
/** Drawings of a name that are compared, spread over all it has. */
const MAX_DRAWINGS = 14;
/** A stroke type a name has less often than this at that place is odd. */
const RARE_TYPE = 0.04;

/** A dot and a right sweep, or a left sweep and a bent one, are one type. */
const LOOSE_TYPES = { "㇏": "㇔", "㇓": "㇒" };
const loose = (type) => LOOSE_TYPES[type] ?? type;

const range = (from, to) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);
const ascending = (strokes) => [...strokes].sort((a, b) => a - b);
const inARow = (strokes) =>
  strokes.every((s, i) => i === 0 || s === strokes[i - 1] + 1);
const push = (map, key, value) => {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
};

/** KanjiVG's named groups in a tree: { name, strokes, far }. */
const namedGroups = (tree) => {
  let at = 0;
  const groups = new Map();
  const walk = (node, parent) => {
    if (!Array.isArray(node)) return [at++];
    const strokes = node.slice(3).flatMap((kid) => walk(kid, node));
    if (node[0] && parent != null) {
      // A group drawn in several pieces (node[1]) is one part.
      const key = node[1] ? node[0] : `${node[0]} ${strokes.join()}`;
      if (!groups.has(key)) {
        groups.set(key, { name: node[0], strokes: [], parents: new Set() });
      }
      groups.get(key).strokes.push(...strokes);
      groups.get(key).parents.add(parent);
    }
    return strokes;
  };
  if (tree != null) walk(tree, null);
  return [...groups.values()].map(({ name, strokes, parents }) => ({
    name,
    strokes: ascending(new Set(strokes)),
    far: parents.size > 1,
  }));
};

const typesOfTree = (node) =>
  Array.isArray(node) ? node.slice(3).flatMap(typesOfTree) : [node];

/**
 * @typedef {object} Candidate
 * @property {string} part
 * @property {number[]} strokes  0 is the first
 * @property {number} difference  from the closest drawing of the part
 * @property {boolean} named  KanjiVG names these strokes so
 * @property {boolean} far  pieces that sit apart: KanjiVG draws them in
 *           different groups (放 in 激)
 * @property {number} oddTypes  strokes of a type the part never has there
 */

/**
 * @param {object} input
 * @param {Record<string, string[]>} input.khParts  each kanji's parts today
 * @param {Record<string, number[][]>} input.partStrokes  and their strokes
 * @param {Record<string, string[]>} input.paths  KanjiVG's drawings
 * @param {Record<string, string>} input.types  each kanji's stroke types
 * @param {Record<string, Array>} input.kanjivg  KanjiVG's trees
 * @param {object} input.helpers  build/kh-parts.mjs's
 * @param {Set<string>} input.banned  names that are never a part
 * @returns {(kanji: string) => Candidate[]}
 */
export const makeCandidates = ({
  khParts,
  partStrokes,
  paths,
  types,
  kanjivg,
  helpers,
  banned,
}) => {
  const { shownAs, strokes: strokesOf, strokeKind, knownPart } = helpers;
  const used = new Set(Object.values(khParts).flat());
  const allTypes = Object.fromEntries(
    Object.entries(kanjivg).map(([char, tree]) => [char, typesOfTree(tree)])
  );
  for (const [kanji, t] of Object.entries(types)) allTypes[kanji] = [...t];

  const drawing = makeDrawings(paths);
  const drawn = new Map();
  const drawingOf = ({ char, strokes }) => {
    const key = char + strokes.join();
    if (!drawn.has(key)) drawn.set(key, drawing(char, strokes));
    return drawn.get(key);
  };
  const kinds = (char, strokes) =>
    strokes.map((s) => strokeKind(allTypes[char][s])).join(" ");

  const mayBePart = (name) =>
    !banned.has(name) &&
    (khParts[name] != null ||
      used.has(name) ||
      ([...name].length === 1 && knownPart(name)));
  const rightCount = (name, count) => {
    const known = [strokesOf(name), khParts[name] && paths[name].length];
    return known.every((n) => n == null) || known.includes(count);
  };

  // The library: every name's drawings, as a character of its own, as a part
  // today and as a KanjiVG group.
  const library = new Map();
  const add = (name, char, strokes) => {
    if (strokes.length < 2 || !mayBePart(name)) return;
    push(library, name, { char, strokes });
  };
  for (const [char, drawnStrokes] of Object.entries(paths)) {
    if (allTypes[char]?.length !== drawnStrokes.length) continue;
    add(shownAs(char), char, range(0, drawnStrokes.length - 1));
  }
  for (const [kanji, sets] of Object.entries(partStrokes)) {
    sets.forEach((set, i) => add(khParts[kanji][i], kanji, ascending(set)));
  }
  const groupsOf = {};
  for (const kanji of Object.keys(khParts)) {
    groupsOf[kanji] = namedGroups(kanjivg[kanji]).filter(
      ({ name, strokes }) =>
        strokes.length > 1 &&
        strokes.length < paths[kanji].length &&
        [null, undefined, strokes.length].includes(strokesOf(name))
    );
    for (const { name, strokes } of groupsOf[kanji]) {
      const shown = shownAs(name);
      if (!used.has(shown) && khParts[shown] == null)
        add(shown, kanji, strokes);
    }
  }

  // Found by the kinds of their strokes, so few are compared.
  const sample = (list, most) => {
    const step = Math.max(1, Math.floor(list.length / most));
    return list.filter((_, i) => i % step === 0).slice(0, most);
  };
  const byKinds = new Map();
  const splitByKinds = new Map();
  /** How often a name has each stroke type at each place. */
  const typesAt = new Map();
  for (const [name, all] of library) {
    const groups = new Map();
    for (const one of all) push(groups, kinds(one.char, one.strokes), one);
    for (const [key, list] of groups) {
      push(byKinds, key, [name, sample(list, MAX_DRAWINGS)]);
      // Parts written in two runs compare with whole characters and with
      // others written so, not with the many written in a row.
      const split = list.filter(
        ({ char, strokes }) =>
          strokes.length === paths[char].length || !inARow(strokes)
      );
      if (split.length > 0) {
        push(splitByKinds, key, [name, split.slice(0, MAX_NAMES)]);
      }
    }
    const places = new Map();
    for (const { char, strokes } of all) {
      strokes.forEach((s, i) =>
        push(places, `${strokes.length} ${i}`, [char, loose(allTypes[char][s])])
      );
    }
    typesAt.set(name, places);
  }

  const closest = (kanji, strokes, list) => {
    let least = Infinity;
    for (const one of list) {
      if (one.char === kanji) continue;
      least = Math.min(
        least,
        difference(drawingOf({ char: kanji, strokes }), drawingOf(one), {
          inOrder: true,
        })
      );
    }
    return least;
  };
  const oddTypes = (kanji, name, strokes) =>
    strokes.filter((s, i) => {
      const seen = (typesAt.get(name)?.get(`${strokes.length} ${i}`) ?? [])
        .filter(([char]) => char !== kanji)
        .map(([, type]) => type);
      const same = seen.filter((type) => type === loose(allTypes[kanji][s]));
      return seen.length > 0 && same.length / seen.length < RARE_TYPE;
    }).length;

  return (kanji) => {
    const count = paths[kanji].length;
    const found = new Map();
    const put = (part, strokes, diff, named = false) => {
      if (!mayBePart(part) || part === kanji) return;
      if (!rightCount(part, strokes.length)) return;
      const key = `${part} ${strokes.join()}`;
      const known = found.get(key);
      found.set(key, {
        part,
        strokes,
        difference: Math.min(diff, known?.difference ?? Infinity),
        named: named || (known?.named ?? false),
      });
    };
    const putClosest = (strokes) =>
      (byKinds.get(kinds(kanji, strokes)) ?? [])
        .map(([name, list]) => [closest(kanji, strokes, list), name])
        .filter(([diff]) => diff <= MAX_DIFFERENCE)
        .sort((a, b) => a[0] - b[0])
        .slice(0, MAX_NAMES)
        .forEach(([diff, name]) => put(name, strokes, diff));

    for (let from = 0; from < count; from++) {
      for (let to = from + 1; to < count; to++) {
        if (to - from + 1 < count) putClosest(range(from, to));
      }
    }
    // Two runs around other strokes (衣 around 里 in 裏).
    for (let a = 0; a < count - 2; a++) {
      for (let b = a; b < count - 2; b++) {
        for (let c = b + 2; c < count; c++) {
          for (let d = c; d < Math.min(count, c + MAX_SECOND_RUN); d++) {
            const strokes = [...range(a, b), ...range(c, d)];
            if (strokes.length > MAX_SPLIT_STROKES) continue;
            const names = splitByKinds.get(kinds(kanji, strokes)) ?? [];
            for (const [name, list] of names) {
              const diff = closest(kanji, strokes, list);
              if (diff <= MAX_DIFFERENCE_SPLIT) put(name, strokes, diff);
            }
          }
        }
      }
    }
    const far = new Set();
    for (const { name, strokes, far: apart } of groupsOf[kanji]) {
      if (apart) far.add(strokes.join());
      putClosest(strokes);
      const shown = shownAs(name);
      const like = (library.get(shown) ?? []).filter(
        (one) => one.strokes.length === strokes.length && one.char !== kanji
      );
      put(
        shown,
        strokes,
        like.length === 0
          ? 0
          : closest(kanji, strokes, sample(like, MAX_DRAWINGS)),
        true
      );
    }

    const candidates = [...found.values()].map((candidate) => ({
      ...candidate,
      far: far.has(candidate.strokes.join()),
      oddTypes: oddTypes(kanji, candidate.part, candidate.strokes),
    }));
    for (let s = 0; s < count; s++) {
      const single = { difference: 0, named: false, far: false, oddTypes: 0 };
      const part = shownAs(allTypes[kanji][s]);
      candidates.push({ part, strokes: [s], ...single });
    }
    return candidates;
  };
};

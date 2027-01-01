/**
 * Two checks that compare how every kanji's KH parts are drawn, the
 * hand-written lists included (#36, "named by shape"):
 *
 * 1. **The name fits.** A part's strokes are compared with how the part is
 *    drawn: KanjiVG's own drawing of it, and the most typical drawings in the
 *    kanji that list it. A name doesn't fit when the strokes are far from all
 *    of them (MAX_DIFFERENCE), or when another part with as many strokes is
 *    clearly closer (CLEARLY_CLOSER): 厄 said 卩, but it is drawn like 㔾.
 * 2. **One shape, one split.** Parts next to each other that are drawn like
 *    one part of another kanji should be that part (SAME_SHAPE): 昂 said
 *    日 ノ レ 卩, but its bottom is the 卬 of 迎.
 *
 * Each finding fails the build, unless raw-data/kh-parts/shape-exceptions.json
 * lists its kanji with the reason. An exception changes no parts: it only says
 * that someone looked. One that finds nothing any more is a problem too.
 *
 * Single strokes are left out: the writing order checks their stroke type
 * (build/kh-order.mjs).
 */

import { difference, makeDrawings } from "./shapes.mjs";

const MAX_DIFFERENCE = 0.3;
const CLEARLY_CLOSER = 0.08;
const SAME_SHAPE = 0.1;
/** A typical drawing needs this many kanji, and is picked from at most so many. */
const MIN_TYPICAL = 3;
const MAX_TYPICAL = 14;

const round = (value) => Math.round(value * 100) / 100;

/**
 * @param {object} input
 * @param {Record<string, string[]>} input.khParts  each kanji's KH parts
 * @param {Record<string, number[][]>} input.partStrokes  each part's strokes,
 *        in the same order (0 is the first)
 * @param {Record<string, string[]>} input.paths  KanjiVG's drawings
 * @param {(kanji: string) => string[]} input.typesOf  a kanji's stroke types
 * @param {Record<string, string>} input.displayAs  ours.json "displayAs"
 * @returns {{ names: object[], splits: object[] }} what each check finds
 */
const findShapes = ({ khParts, partStrokes, paths, typesOf, displayAs }) => {
  const drawingOf = makeDrawings(paths);

  // Where each part of 2+ strokes is drawn: part → [{ kanji, strokes }].
  const drawnIn = new Map();
  for (const [kanji, sets] of Object.entries(partStrokes)) {
    sets.forEach((strokes, i) => {
      if (strokes.length < 2) return;
      const part = khParts[kanji][i];
      if (!drawnIn.has(part)) drawnIn.set(part, []);
      drawnIn.get(part).push({ kanji, part, strokes });
    });
  }

  /** The characters whose own drawing is this part (ク: 𠂊). */
  const ownDrawings = (part) =>
    [
      part,
      ...Object.keys(displayAs).filter((char) => displayAs[char] === part),
    ].filter((char) => paths[char] != null);

  /** The two drawings closest to all the others (the first is checked too). */
  const typical = (drawn) => {
    const drawings = drawn
      .slice(0, MAX_TYPICAL)
      .map(({ kanji, strokes }) => ({ kanji, d: drawingOf(kanji, strokes) }));
    const sums = drawings.map(({ d }) =>
      drawings.reduce((sum, other) => sum + difference(d, other.d), 0)
    );
    return drawings
      .map((drawing, i) => [sums[i], drawing])
      .sort((a, b) => a[0] - b[0])
      .slice(0, 2)
      .map(([, drawing]) => drawing);
  };

  // What each part should look like: by stroke count, part → drawings.
  const models = new Map();
  for (const [part, drawn] of drawnIn) {
    for (const size of new Set(drawn.map(({ strokes }) => strokes.length))) {
      const same = drawn.filter(({ strokes }) => strokes.length === size);
      const own = ownDrawings(part)
        .filter((char) => paths[char].length === size)
        .map((char) => ({ kanji: char, d: drawingOf(char) }));
      if (same.length >= MIN_TYPICAL || own.length === 0) {
        own.push(...typical(same));
      }
      if (!models.has(size)) models.set(size, new Map());
      models.get(size).set(part, own);
    }
  }

  /** How far strokes of a kanji are from a part, its drawing there aside. */
  const differenceFrom = (part, kanji, drawing) => {
    const others = (models.get(drawing.points.length).get(part) ?? []).filter(
      (model) => model.kanji !== kanji
    );
    return others.length === 0
      ? null
      : Math.min(...others.map(({ d }) => difference(drawing, d)));
  };

  const names = [];
  for (const { kanji, part, strokes } of [...drawnIn.values()].flat()) {
    const drawing = drawingOf(kanji, strokes);
    const own = differenceFrom(part, kanji, drawing);
    // Nothing else draws it, or nothing can be clearly closer.
    if (own == null || own <= CLEARLY_CLOSER) continue;
    let closest = [part, own];
    for (const other of models.get(strokes.length).keys()) {
      const d = differenceFrom(other, kanji, drawing);
      if (d != null && d < closest[1]) closest = [other, d];
    }
    if (own <= MAX_DIFFERENCE && own - closest[1] <= CLEARLY_CLOSER) continue;
    names.push({
      kanji,
      shape: part,
      found: `${part} is drawn unlike ${part} (${round(own)})${
        closest[0] === part
          ? ""
          : `, more like ${closest[0]} (${round(closest[1])})`
      }`,
    });
  }

  // Parts of 3+ strokes by the strokes they are drawn with.
  const typesIn = (kanji, strokes) => {
    const types = typesOf(kanji);
    return strokes.map((i) => types[i]).join("");
  };
  const byTypes = new Map();
  for (const { kanji, part, strokes } of [...drawnIn.values()].flat()) {
    if (strokes.length < 3) continue;
    const types = typesIn(kanji, strokes);
    if (!byTypes.has(types)) byTypes.set(types, new Set());
    byTypes.get(types).add(part);
  }
  const splits = [];
  for (const [kanji, sets] of Object.entries(partStrokes)) {
    for (let from = 0; from < sets.length; from++) {
      for (let to = from + 2; to <= sets.length; to++) {
        if (to - from === sets.length) continue;
        const strokes = sets
          .slice(from, to)
          .flat()
          .sort((a, b) => a - b);
        const parts = byTypes.get(typesIn(kanji, strokes));
        if (parts == null) continue;
        const drawing = drawingOf(kanji, strokes);
        const pieces = khParts[kanji].slice(from, to).join(" ");
        for (const part of parts) {
          const d = differenceFrom(part, kanji, drawing);
          if (d == null || d > SAME_SHAPE) continue;
          splits.push({
            kanji,
            shape: `${part} = ${pieces}`,
            found: `${pieces} is drawn like the ${part} of ${drawnIn
              .get(part)
              .slice(0, 4)
              .map((drawn) => drawn.kanji)
              .join(" ")} (${round(d)})`,
          });
        }
      }
    }
  }
  return { names, splits };
};

/**
 * @param {object} input  what findShapes takes, and:
 * @param {Record<"names" | "splits", Record<string, { kanji: string, why: string }>>}
 *        input.exceptions  raw-data/kh-parts/shape-exceptions.json
 * @returns {string[]} problems, empty when every shape fits or is an exception
 */
export const checkShapes = ({ exceptions, ...input }) => {
  const where = "raw-data/kh-parts/shape-exceptions.json";
  const problems = [];
  for (const [check, found] of Object.entries(findShapes(input))) {
    const listed = exceptions[check];
    for (const { kanji, shape, found: text } of found) {
      if (listed[shape]?.kanji.includes(kanji)) continue;
      problems.push(
        `kh-parts: ${kanji} (${input.khParts[kanji].join(" ")}): ${text}. Fix the parts, or add ${kanji} under "${shape}" in "${check}" in ${where} with the reason`
      );
    }
    for (const [shape, { kanji, why }] of Object.entries(listed)) {
      if (!why)
        problems.push(`kh-parts: "${shape}" needs a reason in ${where}`);
      const gone = [...kanji].filter(
        (k) => !found.some((f) => f.kanji === k && f.shape === shape)
      );
      if (gone.length > 0) {
        problems.push(
          `kh-parts: "${shape}" is no longer found in ${gone.join(" ")}: take it out of "${check}" in ${where}`
        );
      }
    }
  }
  return problems;
};

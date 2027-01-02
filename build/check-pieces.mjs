/**
 * Checks that every piece earns its place (#36; user, 2027-01-01). A KH part
 * that is a kanji the app ships is free, and a sound hint helps with reading.
 * Any other piece is one more thing to learn, so one of these must hold:
 *
 * - MIN_KANJI or more kanji have it as a KH part, and it brings one of them
 *   from FEW_PARTS or more parts to fewer: 帚 makes 帰 刂 帚, not 刂 ヨ 冖 巾;
 * - MANY_KANJI or more kanji have it (歹);
 * - MIN_KANJI_SIMPLE or more kanji have it, and its shape is very simple, at
 *   most SIMPLE_STROKES strokes (丂 丩).
 *
 * A single stroke can't be split, so it only has to be in 2 or more kanji.
 *
 * The pieces we keep anyway are in raw-data/kh-parts/ours.json
 * "pieceExceptions", each with its kanji and the reason; an entry that no
 * longer holds is a problem too.
 *
 * Only the KH parts count: 旡 is a part of 既 alone, though 概 and 慨 have it
 * inside 既.
 */

const MIN_KANJI = 3;
const MIN_KANJI_STROKE = 2;
const FEW_PARTS = 4;
const MANY_KANJI = 6;
const MIN_KANJI_SIMPLE = 4;
const SIMPLE_STROKES = 3;

/**
 * Judges pieces: makePieceJudge(input)(khParts) gives the pieces those lists
 * use, { piece: { kanji, problem } }, problem null when it earns its place.
 *
 * @param {object} input
 * @param {string[]} input.kanjiList  the kanji the app ships
 * @param {Record<string, string>} input.soundPartOf  each kanji's sound part
 * @param {Record<string, { a: object }>} input.graphs  Type I trees, with the
 *        KH parts as nodes: what is inside a piece
 * @param {(name: string) => string} input.shownAs  a name or stroke type as a
 *        parts list shows it
 * @param {(part: string) => number} input.strokesOf  a part's stroke count
 */
export const makePieceJudge = ({
  kanjiList,
  soundPartOf,
  graphs,
  shownAs,
  strokesOf,
}) => {
  const free = new Set([...kanjiList, ...Object.values(soundPartOf)]);

  /** What is inside a node, one level down; a group with no name is open. */
  const inside = (node) =>
    node.k.flatMap((kid) =>
      kid.k == null ? [kid.t] : kid.n == null ? inside(kid) : [kid.n]
    );
  /** The parts a piece would split into, the fewest of all its drawings. */
  const splits = new Map();
  const walk = (node) => {
    if (node.k == null) return;
    if (node.n != null && !free.has(node.n)) {
      const split = inside(node).map(shownAs);
      const now = splits.get(node.n);
      if (now == null || split.length < now.length) splits.set(node.n, split);
    }
    node.k.forEach(walk);
  };
  for (const { a } of Object.values(graphs)) walk(a);

  /** Why a piece doesn't earn its place, or null. */
  const problemOf = (piece, kanji, khParts) => {
    const split = splits.get(piece);
    const min = split == null ? MIN_KANJI_STROKE : MIN_KANJI;
    if (kanji.length < min) {
      return `is a part of only ${kanji.join(" ")}, not of ${min} or more kanji`;
    }
    if (split == null || kanji.length >= MANY_KANJI) return null;
    if (
      kanji.length >= MIN_KANJI_SIMPLE &&
      strokesOf(piece) <= SIMPLE_STROKES
    ) {
      return null;
    }
    const saves = kanji.some((k) => {
      const now = khParts[k].length;
      const copies = khParts[k].filter((part) => part === piece).length;
      return now < FEW_PARTS && now + copies * (split.length - 1) >= FEW_PARTS;
    });
    return saves
      ? null
      : `saves no kanji from ${FEW_PARTS} or more parts: it can be ${split.join(" ")} in ${kanji.join(" ")}`;
  };

  return (khParts) => {
    const usedBy = new Map();
    for (const [kanji, parts] of Object.entries(khParts)) {
      for (const part of new Set(parts)) {
        if (free.has(part)) continue;
        usedBy.set(part, [...(usedBy.get(part) ?? []), kanji]);
      }
    }
    return new Map(
      [...usedBy].map(([piece, kanji]) => [
        piece,
        { kanji, problem: problemOf(piece, kanji, khParts) },
      ])
    );
  };
};

/**
 * @param {object} input
 * @param {Record<string, string[]>} input.khParts  each kanji's KH parts
 * @param {ReturnType<typeof makePieceJudge>} input.judgePieces
 * @param {Record<string, [kanji: string, why: string]>} input.exceptions
 * @returns {string[]} problems, empty when every piece earns its place
 */
export const checkPieces = ({ khParts, judgePieces, exceptions }) => {
  const where = "pieceExceptions in raw-data/kh-parts/ours.json";
  const problems = [];
  const pieces = judgePieces(khParts);
  for (const [piece, { problem }] of pieces) {
    if (problem == null || piece in exceptions) continue;
    problems.push(
      `kh-parts: ${piece} ${problem}. Ask the user: use parts other kanji reuse, or keep it in ${where} with the reason`
    );
  }
  for (const [piece, [listed, why]] of Object.entries(exceptions)) {
    const { kanji, problem } = pieces.get(piece) ?? { kanji: [] };
    if (
      problem == null ||
      [...kanji].sort().join("") !== [...listed].sort().join("")
    ) {
      problems.push(
        `kh-parts: ${piece} is listed for ${listed} in ${where}, but now it is a part of ${kanji.join(" ") || "no kanji"}${
          kanji.length > 0 && problem == null ? " and earns its place" : ""
        }: remove or correct the entry`
      );
    } else if (!why) {
      problems.push(`kh-parts: ${piece} needs a reason in ${where}`);
    }
  }
  return problems;
};

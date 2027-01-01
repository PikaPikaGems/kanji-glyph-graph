/**
 * Checks that every override is needed (#94). An override is a parts list
 * written by hand that wins over the rules, and most don't say who chose them
 * or why, so none is trusted as it is. One stays only if:
 *
 * - the user decided it (raw-data/kh-parts/rulings.json), or
 * - the rules do worse without it: they find no parts, or parts that don't
 *   have the kanji's strokes, aren't drawn or written like their name or join
 *   far pieces (build/check-shapes.mjs), leave a piece that doesn't earn its place, here
 *   or in other kanji (build/check-pieces.mjs), are more, or more single
 *   strokes, or use a single stroke that isn't a kanji for one that is.
 *
 * Any other fails the build: the rules do as well, so the kanji follows them.
 */

const WHY = {
  ruled: "the user decided it",
  none: "the rules find no parts",
  strokes: "the rules' parts don't have the kanji's strokes",
  shape:
    "the rules' parts are drawn unlike their name, split a part, or join far pieces",
  piece: "the rules leave a piece that doesn't earn its place",
  more: "the rules give more parts, or more single strokes",
  stroke:
    "the rules use a single stroke that isn't a kanji, the override one that is",
};

/**
 * @param {object} input
 * @param {string[]} input.kanjiList  the kanji with an override
 * @param {Set<string>} input.ruled  the kanji whose parts the user decided
 * @param {Record<string, string[]>} input.khParts  each kanji's KH parts
 * @param {Record<string, number[][]>} input.partStrokes  each part's strokes
 * @param {(kanji: string) => { parts: string[], strokes: number[][] | null }}
 *        input.rulesGive  what the rules give without the override; strokes is
 *        null when they don't fit the kanji
 * @param {ReturnType<typeof import("./check-shapes.mjs").makeShapeFinder>}
 *        input.shapesIn
 * @param {object} input.shapeExceptions  shape-exceptions.json
 * @param {ReturnType<typeof import("./check-pieces.mjs").makePieceJudge>}
 *        input.judgePieces
 * @returns {{ problems: string[], reasons: Record<string, string> }} why the
 *          overrides are needed: { reason: the kanji }
 */
export const checkOverrides = ({
  kanjiList,
  ruled,
  khParts,
  partStrokes,
  rulesGive,
  shapesIn,
  shapeExceptions,
  judgePieces,
}) => {
  /** What is wrong with a list's shapes, without what we keep anyway. */
  const shapes = (kanji, parts, sets) =>
    Object.entries(shapesIn(kanji, parts, sets)).flatMap(([check, found]) =>
      found.filter(
        ({ shape }) => !shapeExceptions[check]?.[shape]?.kanji.includes(kanji)
      )
    );
  const loose = (sets) => sets.filter((strokes) => strokes.length === 1).length;
  const strange = (parts, sets) =>
    parts.filter((part, i) => sets[i].length === 1 && khParts[part] == null)
      .length;

  const piecesNow = judgePieces(khParts);

  /** Why the rules do worse than the override, or null. */
  const whyWorse = (kanji) => {
    const { parts, strokes } = rulesGive(kanji);
    if (parts.length < 2) return "none";
    if (strokes == null) return "strokes";
    const now = partStrokes[kanji];
    // The override's own strokes don't fit: the build reports that already.
    if (now == null) return null;
    const known = new Set(
      Object.values(shapesIn(kanji, khParts[kanji], now))
        .flat()
        .map(({ shape }) => shape)
    );
    if (shapes(kanji, parts, strokes).some(({ shape }) => !known.has(shape))) {
      return "shape";
    }
    // The piece may be one the rules use here, or one other kanji keep: 従
    // without its 龰 would leave too few kanji for the 龰 of 足 and 走.
    const pieces = judgePieces({ ...khParts, [kanji]: parts });
    for (const [piece, { problem }] of pieces) {
      if (problem != null && piecesNow.get(piece)?.problem == null) {
        return "piece";
      }
    }
    if (strokes.length !== now.length) {
      return strokes.length > now.length ? "more" : null;
    }
    if (loose(strokes) !== loose(now)) {
      return loose(strokes) > loose(now) ? "more" : null;
    }
    // 虐: the 一 of 虍 一 匚 is a kanji, the 𠃊 of 虍 二 𠃊 isn't.
    return strange(parts, strokes) > strange(khParts[kanji], now)
      ? "stroke"
      : null;
  };

  const problems = [];
  const reasons = Object.fromEntries(
    Object.values(WHY).map((text) => [text, ""])
  );
  for (const kanji of kanjiList) {
    const why = ruled.has(kanji) ? "ruled" : whyWorse(kanji);
    if (why != null) {
      reasons[WHY[why]] += kanji;
      continue;
    }
    problems.push(
      `kh-parts: the rules do as well as the override of ${kanji} (${khParts[kanji].join(" ")}): ${rulesGive(kanji).parts.join(" ")}. Take it out of "overrides" in raw-data/kh-parts/ours.json, or add the user's decision to raw-data/kh-parts/rulings.json`
    );
  }
  return { problems, reasons };
};

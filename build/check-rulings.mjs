/**
 * Checks that the KH parts still match what the user decided, kanji by kanji
 * and piece by piece (raw-data/kh-parts/rulings.json). A rule, an override or
 * a new KanjiVG can't undo a decision without the build failing.
 *
 * The newest ruling on a kanji or a piece is the one that counts: 粦 stayed a
 * part on 2026-12-14, and was split on 2026-12-26.
 */

/** The parts in any order: build/kh-order.mjs proves the writing order. */
const anyOrder = (parts) => [...parts].sort().join(" ");

/**
 * @param {object} input
 * @param {object[]} input.rulings  rulings.json "rulings", oldest first
 * @param {Record<string, string[]>} input.khParts  each kanji's KH parts
 * @returns {{ problems: string[], ruled: Set<string> }} problems is empty when
 *          every ruling holds; ruled is the kanji whose parts are a ruling
 */
export const checkRulings = ({ rulings, khParts }) => {
  const where = "raw-data/kh-parts/rulings.json";
  const problems = [];
  const partsOf = new Map();
  const pieces = new Map();
  let last = "";
  for (const ruling of rulings) {
    if (!/^\d{4}-\d\d-\d\d$/.test(ruling.date) || ruling.date < last) {
      problems.push(
        `kh-parts: the rulings in ${where} need a date each, oldest first (${ruling.date}, after ${last})`
      );
    }
    last = ruling.date;
    if (!ruling.where) {
      problems.push(
        `kh-parts: a ruling of ${ruling.date} in ${where} doesn't say where it was made`
      );
    }
    for (const [kanji, parts] of Object.entries(ruling.parts ?? {})) {
      partsOf.set(kanji, { ruling, parts });
    }
    for (const piece of (ruling.notParts ?? "").split(" ").filter(Boolean)) {
      pieces.set(piece, { ruling, isPart: false });
    }
    for (const piece of (ruling.areParts ?? "").split(" ").filter(Boolean)) {
      pieces.set(piece, { ruling, isPart: true });
    }
  }

  const usedBy = new Map();
  for (const [kanji, parts] of Object.entries(khParts)) {
    for (const part of new Set(parts)) {
      usedBy.set(part, [...(usedBy.get(part) ?? []), kanji]);
    }
  }
  const change = `Fix the parts. If the user has changed their mind, add the new ruling at the end of ${where}`;
  for (const [kanji, { ruling, parts }] of partsOf) {
    const now = khParts[kanji];
    if (now == null) {
      problems.push(`kh-parts: ${where} has ${kanji}, which is not a kanji`);
    } else if (anyOrder(now) !== anyOrder(parts.split(" "))) {
      problems.push(
        `kh-parts: ${kanji} is ${now.join(" ")}, but the user decided ${parts} (${ruling.date}, ${ruling.where}). ${change}`
      );
    }
  }
  for (const [piece, { ruling, isPart }] of pieces) {
    const kanji = usedBy.get(piece) ?? [];
    if (isPart === kanji.length > 0) continue;
    problems.push(
      `kh-parts: ${piece} is ${isPart ? "no longer a part" : `a part of ${kanji.join(" ")}`}, but the user decided it ${isPart ? "stays one" : "is not one"} (${ruling.date}, ${ruling.where}). ${change}`
    );
  }
  return { problems, ruled: new Set(partsOf.keys()) };
};

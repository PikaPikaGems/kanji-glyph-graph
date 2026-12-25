/**
 * Checks that every KH part earns its place (#36, #48): a part that is not a
 * kanji the app ships must be a KH part of 2 or more kanji. The ones we keep
 * anyway are in raw-data/kh-parts/ours.json "singleUseParts", each with its
 * one kanji and the reason; an entry that no longer holds is a problem too.
 *
 * Only the KH parts count: 旡 is a part of 既 alone, though 概 and 慨 have it
 * inside 既.
 *
 * @param {string[]} kanjiList  the kanji the app ships
 * @param {Record<string, string[]>} khParts  each kanji's KH parts
 * @param {Record<string, [kanji: string, why: string]>} allowed
 * @returns {string[]} problems, empty when every part is reused or allowed
 */
export const checkSingleUseParts = ({ kanjiList, khParts, allowed }) => {
  const shipped = new Set(kanjiList);
  const usedBy = new Map();
  for (const [kanji, parts] of Object.entries(khParts)) {
    for (const part of new Set(parts)) {
      if (shipped.has(part)) continue;
      usedBy.set(part, [...(usedBy.get(part) ?? []), kanji]);
    }
  }

  const where = "singleUseParts in raw-data/kh-parts/ours.json";
  const problems = [];
  for (const [part, kanji] of usedBy) {
    if (kanji.length > 1 || part in allowed) continue;
    problems.push(
      `kh-parts: ${part} is a part of only one kanji, ${kanji[0]} (${khParts[kanji[0]].join(" ")}): use parts other kanji reuse, or add it to ${where} with the reason`
    );
  }
  for (const [part, [kanji, why]] of Object.entries(allowed)) {
    const now = usedBy.get(part) ?? [];
    if (now.length !== 1 || now[0] !== kanji) {
      problems.push(
        `kh-parts: ${part} is no longer a part of only ${kanji} (now: ${now.join(" ") || "none"}): remove or correct it in ${where}`
      );
    } else if (!why) {
      problems.push(`kh-parts: ${part} needs a reason in ${where}`);
    }
  }
  return problems;
};

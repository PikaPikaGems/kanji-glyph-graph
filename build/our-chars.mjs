/**
 * The characters our own data names: the kanji, the known parts, both sides
 * of the aliases, and every character in raw-data/kh-parts/ and
 * raw-data/glyph-graph/ours.json. The KanjiVG and Unihan imports keep these
 * and every element inside their KanjiVG trees.
 */

import fs from "node:fs";
import path from "node:path";

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

/** @returns {Set<string>} */
export const ourChars = (rawDir) => {
  const chars = new Set();
  const add = (value) => {
    if (typeof value === "string") {
      // Kana and CJK only: the notes in our files are English.
      for (const ch of value) if (ch.codePointAt(0) >= 0x2e80) chars.add(ch);
    } else if (value != null && typeof value === "object") {
      Object.entries(value).forEach(([key, inner]) => {
        add(key);
        add(inner);
      });
    }
  };
  add(readJson(path.join(rawDir, "external", "filtered_kanji.json")));
  for (const file of fs.readdirSync(path.join(rawDir, "kh-parts"))) {
    if (file.endsWith(".json"))
      add(readJson(path.join(rawDir, "kh-parts", file)));
  }
  add(readJson(path.join(rawDir, "glyph-graph", "ours.json")));
  return chars;
};

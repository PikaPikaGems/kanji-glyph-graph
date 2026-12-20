/**
 * Copies Unicode's list of the standard radicals, so build/parts-stats.mjs
 * can tell a radical from other parts. Run it only when updating Unicode:
 *
 *   git clone --depth 1 --filter=blob:none --sparse https://github.com/unicode-org/unicodetools
 *   cd unicodetools && git sparse-checkout set --no-cone /unicodetools/data/ucd/dev/EquivalentUnifiedIdeograph.txt /unicodetools/data/ucd/dev/Unihan/kRSUnicode.txt
 *   node build/import-unicode-radicals.mjs path/to/EquivalentUnifiedIdeograph.txt path/to/kRSUnicode.txt
 *
 * The radicals are the 214 Kangxi radicals (U+2F00–U+2FD5) and their forms
 * in the CJK Radicals Supplement (U+2E80–U+2EFF: 氵 is ⺡, 亻 is ⺅).
 * Writes raw-data/external/unicode-radicals.json:
 * { radical: [ideograph, number] }: the CJK ideograph Unicode calls the same
 * shape (⺡ → 氵), and the number of the Kangxi radical it is a form of (85,
 * from the ideograph's kRSUnicode); null when Unicode gives none (⺀).
 * Unicode License v3 (see raw-data/external/README.md).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "raw-data", "external", "unicode-radicals.json");

const [file, rsFile] = process.argv.slice(2);
if (rsFile == null) {
  console.error(
    "usage: node build/import-unicode-radicals.mjs path/to/EquivalentUnifiedIdeograph.txt path/to/kRSUnicode.txt"
  );
  process.exit(1);
}

// "6C35\t85.0" or "3401..3402\t1.5": the radical number, without the
// primes that mark a simplified form (90'.0). When there are two values
// (歯: "77.8 211''.0"), the one with no strokes added: the radical it is.
const radicalNumberOf = new Map();
for (const line of fs.readFileSync(rsFile, "utf8").split(/\r?\n/)) {
  if (line.startsWith("#") || line.trim() === "") continue;
  const [range, value] = line.split("\t");
  const [from, to = from] = range
    .split("..")
    .map((u) => parseInt(u.replace("U+", ""), 16));
  const values = value.split(" ");
  const number = parseInt(
    values.find((v) => v.endsWith(".0")) ?? values[0],
    10
  );
  for (let code = from; code <= to; code += 1)
    radicalNumberOf.set(String.fromCodePoint(code), number);
}

const isRadicalCode = (code) =>
  (code >= 0x2e80 && code <= 0x2eff) || (code >= 0x2f00 && code <= 0x2fdf);

// "2E85 ; 4EBB # CJK RADICAL PERSON", "2E8C..2E8D ; 5C0F # …", and the
// radicals with no ideograph, listed as comments: "# 2E80; CJK RADICAL REPEAT".
const out = new Map();
for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
  const none = line.match(/^#\s*([0-9A-F]{4,6});\s*CJK RADICAL/);
  if (none != null) {
    const code = parseInt(none[1], 16);
    if (isRadicalCode(code)) out.set(code, null);
    continue;
  }
  const mapping = line.match(
    /^([0-9A-F]{4,6})(?:\.\.([0-9A-F]{4,6}))?\s*;\s*([0-9A-F]{4,6})/
  );
  if (mapping == null) continue;
  const from = parseInt(mapping[1], 16);
  const to = parseInt(mapping[2] ?? mapping[1], 16);
  for (let code = from; code <= to; code += 1) {
    if (isRadicalCode(code))
      out.set(code, String.fromCodePoint(parseInt(mapping[3], 16)));
  }
}

// A Kangxi radical's number is its place in the block (⼀ is 1).
const numberOf = (code, ideograph) => {
  if (code >= 0x2f00) return code - 0x2f00 + 1;
  return radicalNumberOf.get(ideograph) ?? null;
};
const lines = [...out.entries()]
  .sort(([a], [b]) => a - b)
  .map(
    ([code, ideograph]) =>
      `${JSON.stringify(String.fromCodePoint(code))}:${JSON.stringify([ideograph, numberOf(code, ideograph)])}`
  );
fs.writeFileSync(OUT, `{\n${lines.join(",\n")}\n}\n`);
console.log(`unicode-radicals.json: ${lines.length} radicals`);

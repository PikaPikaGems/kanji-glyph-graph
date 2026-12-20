/**
 * Copies the characters of WaniKani's radicals, so build/parts-stats.mjs can
 * compare KH parts with them. Run it only when updating the list: save the
 * six pages of https://www.wanikani.com/radicals, then pass them in.
 *
 *   for d in pleasant painful death hell paradise reality; do
 *     curl -sL -o "$d.html" "https://www.wanikani.com/radicals?difficulty=$d"
 *   done
 *   node build/import-wanikani-radicals.mjs *.html
 *
 * Writes raw-data/external/wanikani-radicals.json: the characters only, in
 * code point order, and how many radicals are a picture with no character.
 * WaniKani's names, mnemonics and pictures are not copied: they are
 * WaniKani's, and the list is used only to compare.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "raw-data", "external", "wanikani-radicals.json");

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("usage: node build/import-wanikani-radicals.mjs page.html …");
  process.exit(1);
}

// One link per radical, keyed by its page so a radical on two pages counts
// once. Its character is in "subject-character__characters-text"; a picture
// radical has an empty one.
const radicals = new Map();
for (const file of files) {
  const page = fs.readFileSync(file, "utf8");
  const links = page.matchAll(
    /<a class="subject-character subject-character--radical[^"]*"[^>]*href="https:\/\/www\.wanikani\.com\/radicals\/([^"]+)">([\s\S]*?)<\/a>/g
  );
  for (const [, slug, body] of links) {
    const text = body.match(
      /subject-character__characters-text"[^>]*>\s*([^<\s]*)/
    );
    radicals.set(slug, text?.[1] ?? "");
  }
}

const chars = [...new Set([...radicals.values()].filter((c) => c !== ""))];
chars.sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
const pictures = [...radicals.values()].filter((c) => c === "").length;
if (radicals.size === 0) {
  console.error("No radicals found: has WaniKani's page changed?");
  process.exit(1);
}

fs.writeFileSync(
  OUT,
  `${JSON.stringify(
    {
      source: "https://www.wanikani.com/radicals",
      downloaded: new Date().toISOString().slice(0, 10),
      radicals: radicals.size,
      pictureOnly: pictures,
      chars,
    },
    null,
    2
  )}\n`
);
console.log(
  `wanikani-radicals.json: ${radicals.size} radicals, ${chars.length} with a character, ${pictures} pictures`
);

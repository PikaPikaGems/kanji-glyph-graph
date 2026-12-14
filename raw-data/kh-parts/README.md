# kh-parts

**KH parts**: our own parts breakdown per kanji, picked by
`build/kh-parts.mjs` from five sources and KanjiVG's drawings.
`pnpm run build:data` writes:

- `reports/kh-parts.json`: how each kanji was decided, its KH parts and
  which list they came from, one line per kanji; plus the kanji that still need
  an override, the overrides that fail the stroke check with no reason given,
  and the parts no data gives a stroke count.
- `output/kh-parts-review.html` (not committed): one card per kanji with its
  KH parts, today's parts, keywords and every source's list, built for a
  phone. It shows the comments in `review-notes.json` (`{"notes": {"那":
"…"}}`, one per kanji, from a review pass) and lets the reader flag kanji and
  copy the list.

Kanji Heatmap still shows TopoKanji's parts.

## Inputs

| File                                        | What we use it for                                                 |
| ------------------------------------------- | ------------------------------------------------------------------ |
| `../kanji-heatmap/inputs.json` (`kanji`)    | TopoKanji's list                                                   |
| `../external/yagays.json`, `scott.json`     | Full lists                                                         |
| `../external/hlorenzi.json`, `kanjium.json` | [meaning part, sound part] pairs                                   |
| `../external/kanjivg.json`                  | KanjiVG's part trees: every depth of a kanji, and its stroke types |
| `../external/unihan-strokes.json`           | Stroke counts for parts nothing else counts                        |
| `ours.json`                                 | Our choices (below)                                                |

## The rules

1. **Overrides win** (`overrides`). They must pass the stroke check like any
   other list, or say why not in `overrideStrokeExceptions` (果: 田 and 木
   share the middle stroke). Until KH parts ship, a failing one is a warning.
2. **Candidates:** TopoKanji's, yagays' and Scott's lists, hlorenzi's and
   kanjium's [meaning part, sound part], and every depth of KanjiVG's tree
   (場: `土 昜`, `土 旦 勿`, `土 日 一 勿`). A KanjiVG piece only counts if it
   has as many strokes as the character it is named after (研's two "干"
   halves have 2 strokes each, so they don't). A list that names the kanji
   itself is skipped, and so is a list with a part a phone may not draw: CJK
   Extension B or later (𥝢 in 黎, 𮥶 in 観), unless `rareCharsSeen` in
   ours.json lists it as checked on a phone, or it is shown as another
   character (𠂇 as ナ). The build warns if a shown part isn't on that list.
   - A source's part is read as the form KanjiVG draws in that kanji when the
     source's spelling doesn't fit the strokes drawn there: 辶 in 近 is the
     3-stroke ⻌, 肉 in 肖 is 月. Spellings that fit are left to the display
     vote (rule 8).
3. **Stroke check, exact.** A list's strokes add up to the kanji's.
   - A part a source names once may count up to 4 times, when the kanji's
     drawing has the strokes for every copy (雨 `一 巾 丶` is 一 + 巾 + 4 dots).
     A part of 2+ strokes that KanjiVG names in the kanji repeats only as often
     as it is named there (卒 has two 人 but one 十). Strokes in `sameStrokes`
     count as one type here (図's 乂 ends in a dot, 乂 itself in a sweep).
   - Stroke counts come from `ours.json`, Kanji Heatmap, the radical drawer and
     KanjiVG. Unihan fills the rest, but it counts the mainland form (戋: 5,
     drawn with 6 in 残), so a list that only fails on a Unihan count is
     "unknown" rather than wrong.
4. **Stroke order.** A list that adds up must also follow the kanji's stroke
   order (KanjiVG's): the strokes, in writing order, can be dealt out so each
   part gets strokes written one after another, of its own stroke kinds
   (`strokeKinds`: horizontal, left sweep, down or dot, else turning). A part
   KanjiVG names in the kanji may be split around another (囗 in 図).
   - 年 `午 厂` fails: 年 is written 丿 一 一 丨 一 丨, so 午 and 厂
     interleave. 左 `十 工` fails: its top is written 一 丿, which is ナ.
   - The report marks such a list "out of order". Overrides are not checked
     for order (威 `戌 女`: 女 is written inside 戌).
5. **Families:** lists that are the same breakdown at different depths
   (`亲 見`, `立 木 見`). A bigger part only matches smaller pieces when
   something says it splits that way: its own KanjiVG tree, this kanji's
   tree, or a source's list for that part. Splitting a part of 4+ strokes
   into bare strokes doesn't count (it would link everything); a smaller one
   does (囗 = 丨 𠃍 一). Variant forms count as the same
   part (`sameParts`, plus the radical aliases).
6. **The family most sources back wins.** yagays is built from KanjiVG, so the
   two count as one source.
7. **The depth within the family:** at most 4 parts and at most one piece of
   1–2 strokes (no crumbs; two in a kanji under 7 strokes: 九 `丿 乙`), then the fewest single strokes, then every part
   with a keyword, then the fewest parts. A tie between families goes to the
   one KanjiVG draws (飾 `𠂉`, not `人`).
8. **Backed by one source only**, first that applies. No source is preferred:
   TopoKanji's list competes like the others.
   1. The best list, by rule 7, that passes the stroke check and the stroke
      order and has no crumbs ("one source").
   2. A list 1–2 strokes short, completed with the strokes the drawing has
      left (直 `十 目 𠃊`). One-part lists are only used here (千 `十 丿`).
   3. The best list that passes both checks with at most 4 parts, crumbs and
      all ("one source, with small pieces").
   - A one-part list or a one-piece KanjiVG cut is never shown (巳 `己`, 才
     `扌`: lookalikes).
   4. Two sources naming the same parts, even if the strokes are off (郎 `良 ⻏`:
      this 良 is drawn with 6 strokes).
   5. KanjiVG's coarsest cut with 2+ named parts and at most 2 single strokes.
   6. Otherwise no parts. A kanji with 7+ strokes needs an override, or a
      reason in `noParts` to show none (門: a basic shape whose halves have
      no character of their own).
   - Lists made only of bare strokes (`strokeChars` and the CJK Strokes
     block) show no parts (口, 二, 川). 乙 is a part, so 九 `丿 乙` shows.
9. **Display:** each part once, spelled the way most sources in the family
   spell it, one vote per source, with KanjiVG breaking ties (輸 `俞`, 都 `⻏`).
   Two spellings in one list stay two parts (漆 `氵` and `氺`). Then:
   - Strokes show as a stroke shape (`strokeChars`: ㇗ → 𠃊, ㇙ → レ,
     ㇓ → 丿, ㇜ → く, ㇞ → ㇉). Each must be a character phones draw: the
     newer half of the CJK Strokes block (U+31D0 on) is missing from many
     fonts.
   - `formsByStrokes`: the form a part takes by how KanjiVG draws it. Two
     dots are 冫 when drawn as a dot and a rising tick (冷 弱 兆), ⺀ when
     drawn as two dots (冬 寒), and 丶 when KanjiVG draws them apart.
   - `displayAs`: a shape with no meaning of its own shows as the kana it
     looks like (乂 → メ, 𠂊 → ク, 𠂇 → ナ). Learners already know kana.
     It also holds the user's same-shape calls: 龹 → 𠔉 (券 巻 拳 騰 勝 藤
     share these strokes, and 𠔉 is what they look like in Japanese fonts),
     卄 → 艹 (垂), 𠃌 → ㇆ (幻: the same stroke as in 鳥 馬), ⺦ → 丬 (寝:
     the same shape as in 状 将; 丬 is in the app's font, ⺦ isn't), 丿 → ノ
     and ⺕ → ヨ (粛 `ヨ 米 ノ 丨`, user, 2026-12-14). A part shown as kana
     keeps the strokes of the character it stands for.
10. **Parts learners know.** KH parts are what learners make mnemonics
    from, so they stay few and familiar: parts in the main CJK block, kana,
    single strokes (named by their stroke names: ㇆ "hooked corner"), and
    the rare pieces of 2+ strokes in `khRareParts` (𠂉 𦰩 𠔉 𠆢, 𠦝: 朝's
    sound part, and 𠂢: the right of 派 脈, shown anyway). A kanji whose
    parts include another rare piece (𢦏 in 哉) is decided again
    without lists that have one. That list is kept if at most one of its
    parts is a bare stroke (哉 `土 戈 口`, 報 `幸 卩 又`); otherwise the kanji
    shows no parts (衣). The graph doesn't use this rule: it names every
    part a phone draws (`rareCharsSeen`).
    - No new piece unless other kanji reuse it (user, 2026-12-14): a
      piece used in only one kanji is shown as its smaller parts, even when
      that makes 5+ parts (喩 叡 極 葛 燦 黎).
11. **Last, our choices on the picked list:**
    - `formsInKanji`: the form a part takes in the kanji listed. 人 drawn
      as a roof (金 会 全) shows as 𠆢 "person roof". 勹 whose second
      stroke is ク's (色 角 危) shows as ク.
    - `splitPieces`: pieces we show as smaller parts learners know
      (亼 → 𠆢 一, so 合 is `𠆢 一 口`). Each part still shows once. The
      middle of 鹿 慶 薦 is `𠃍 丨 一`: its strokes are written corner, two
      verticals, bottom line, so コ's two strokes are not in a row.
    - `strokePairs`: two loose single strokes written one right after the
      other show as the part they make together. A drop then a left sweep
      side by side is 丷 (立 半 米 平 幸 商 南 帝 益 金 釜). A stroke is
      loose when no element KanjiVG names around it is one of the kanji's
      other parts. A left sweep then a drop stays two strokes: stacked in
      率 塁 渋 摂 兆, far apart in 亦 赤.
12. **Writing order, proved on the glyph graph** (user, 2026-12-14). Parts
    show in the order they are first written (週 `周 ⻌`, 米 `丷 木`). The
    graph has every stroke's number, so `build/kh-order.mjs` finds each
    part's strokes there: a part of the graph with that name, a single
    stroke of that type, a part of the graph with the same strokes under
    another name (右's 丆 is ナ), or strokes in a row drawn the way the part
    is drawn elsewhere. A name counts only with the part's stroke count
    (KanjiVG names 5 of 粛's strokes 米). The parts must cover every stroke (two may share up
    to two: 哉's 土 and 戈 share the long 一). Overrides are written in this
    order too. The report lists what the graph can't prove:
    - `orderNotProved`: a part the graph doesn't have (西 `囗 兀`: the graph
      cuts 西 as 一 冂 儿 一). These keep KanjiVG's order and need a look.
    - `orderByStrokeKinds`: placed only by stroke kinds (良 `丶 艮`).
    - `orderPartsLeaveStrokesOut`: every part found, but they leave strokes
      out (亀's 电). The order is only
      checked, never changed, and the parts need a look.

## `ours.json`

```jsonc
{
  "sameParts": { "俞": "兪", "⻏": "阝" }, // compared as the same part
  "strokes": { "辶": 3, "丬": 3 }, // stroke counts other data lacks or gets wrong
  "strokeChars": { "㇗": "𠃊", "㇙": "レ" }, // KanjiVG stroke type → the character shown
  "sameStrokes": { "㇏": "㇔" }, // stroke types the repeat check reads as one
  "strokeKinds": { "horizontal": "㇐㇀" }, // stroke kinds for the order check; the rest are "turning"
  "displayAs": { "乂": "メ" }, // shown as this
  "formsByStrokes": { "冫": { "㇔㇀": "冫", "㇔㇔": "⺀", "apart": "丶" } },
  "formsInKanji": { "forms": { "人": { "𠆢": "金食会…" } } }, // rule 11
  "splitPieces": { "pieces": { "亼": ["𠆢", "一"] } }, // rule 11
  "strokePairs": { "pairs": { "㇔㇒": "丷" } }, // rule 11
  "overrides": { "果": ["田", "木"] }, // the parts to show
  "overrideStrokeExceptions": { "果": "田 and 木 share the middle stroke" },
  "noParts": {
    "門": "a basic shape: its two halves have no character of their own",
  },
  "rareCharsSeen": { "chars": "𠂉𢦏…" }, // rare characters checked on a phone (rule 2)
  "khRareParts": { "chars": "𠂉𦰩𠔉𠦝𠂢" }, // rare pieces that may be KH parts (rule 10)
}
```

`sameParts` is for comparing only: each part is still shown in its own
spelling. An override replaces the algorithm for that kanji; use it for parts
that share a stroke (果 `田 木`) or kanji no source breaks down well.

`辶` counts 3 strokes: Kanji Heatmap counts it that way even where KanjiVG draws
the two-dot form (遜 13). The keywords for these shapes (メ "katakana me", 丶
"drop", ⻌ "movement wrap I", 辶 "movement wrap II") are in
jp-misc-data's `kanji-heatmap-build-2/raw-data/components/ours.json`.

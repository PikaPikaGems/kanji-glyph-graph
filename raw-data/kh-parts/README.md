# kh-parts

**KH parts**: our own parts breakdown per kanji, picked by
`build/kh-parts.mjs` from KanjiVG's drawings. `pnpm run build:data` writes:

- `reports/kh-parts.json`: how each kanji was decided and its KH parts, one
  line per kanji; plus the kanji that still need an override and the
  overrides that fail the stroke check with no reason given (the build
  fails on both).
- `output/kh-parts-review.html` (not committed): one card per kanji with its
  KH parts, keywords and KanjiVG's cuts, built for a phone. It shows the
  comments in `review-notes.json` (`{"notes": {"那": "…"}}`, one per kanji,
  from a review pass) and lets the reader flag kanji and copy the list.

The outside part lists (TopoKanji, yagays, Scott, hlorenzi, kanjium) are not
used (user, 2026-12-15): they are not a source of truth. The parts reviewed
while they still took part (Rounds 1–3, 2026-12) were audited one by one in
#32 (2026-12-21) and are now overrides in `ours.json`.

## Inputs

| File                              | What we use it for                                                   |
| --------------------------------- | -------------------------------------------------------------------- |
| `../external/kanjivg.json`        | KanjiVG's part trees: every depth of a kanji, and its stroke types   |
| `../external/unihan-strokes.json` | Stroke counts for parts nothing else counts                          |
| `../external/filtered_kanji.json` | The kanji (the Kanji Heatmap Data release's list)                    |
| `../external/kanjivg-paths.json`  | A kanji's stroke count: its KanjiVG drawing's                        |
| `known-parts.json`                | The parts Kanji Heatmap names, besides the kanji (below)             |
| `aliases.json`                    | The same part at another code point (below)                          |
| `ours.json`                       | Our choices (below)                                                  |
| `rulings.json`                    | What the user decided, by kanji and piece (below)                    |
| `score-weights.json`              | How much each reason counts in the scoring (below); changes no kanji |
| `shape-exceptions.json`           | Parts drawn unlike their name that we keep, with the reason (rule 7) |
| `../external/sound-parts.json`    | The sound hints, which are free as pieces (rule 6)                   |

## The rules

1. **Overrides win** (`overrides`). An override lists each copy of a repeated part (華 `艹 一 艹 干`), in the
   form it shows (冬 `夂 ⺀`, 兼 `… 八`): `formsByStrokes` doesn't apply to
   it. It must pass the stroke check (rule 3), or say why not in
   `overrideStrokeExceptions` (巨: its 匚 is written in 3 strokes); else
   the build fails.
   - **No override is trusted as it is** (#94). One stays only if the user
     decided it (`rulings.json`), or if the rules do worse without it: they
     find no parts, or parts that don't have the kanji's strokes, are drawn
     or written unlike their name, join far pieces (rule 7), leave a piece
     that doesn't earn its place (rule 6), are more parts or more single
     strokes, or use a single stroke that isn't a kanji for one that is
     (𠃊 for 一 in 虐). On a tie, the rules win. `build/check-overrides.mjs` fails the build on any other, and the
     report's `overridesKept` lists the reason for each.
   - "The rules find no parts" only says that the kanji needs an override,
     not that this one is the best.
2. **Candidates: every depth of KanjiVG's tree** (場: `土 昜`, `土 旦 勿`,
   `土 日 一 勿`). A KanjiVG piece only counts if it has as many strokes as
   the character it is named after (研's two "干" halves have 2 strokes
   each, so they don't), and only if it is drawn like it: 卩 drawn with a
   bend is 㔾 (厄 範, as in 犯), and 牛 whose vertical stops at the lower bar
   (告) has no name, like the same shape in 先: both are `ノ 土`
   (`kanjivgRenames`; user, 2027-01-01). A part KanjiVG draws in two pieces around another
   is one part (国: 囗's first two strokes, then 玉, then 囗's last line is
   `囗 玉`). A cut that names the kanji itself is skipped, and so is a cut
   with a part a phone may not draw: CJK Extension B or later (𥝢 in 黎, 𮥶
   in 観), unless `rareCharsSeen` in ours.json lists it as checked on a
   phone, or it is shown as another character (𠂇 as ナ). The build warns if
   a shown part isn't on that list.
3. **Stroke check, for overrides.** An override's strokes add up to the
   kanji's. A part named once may count up to 4 times, when the kanji's
   drawing has the strokes for every copy (雨 `一 巾 丶` is 一 + 巾 + 4
   dots). Stroke counts come from `ours.json` and KanjiVG (a kanji's count is
   its KanjiVG drawing's, user 2026-12-15). Unihan fills the rest, but it counts the mainland
   form (戋: 5, drawn with 6 in 残), so an override that only fails on a
   Unihan count is "unknown" rather than wrong.
4. **The best cut:** at most 4 parts and at most one piece of 1–2 strokes
   (no crumbs; two in a kanji under 7 strokes: 九 `丿 乙`), then the fewest
   single strokes, then every part known (a kanji or in `known-parts.json`),
   then the fewest parts.
   First that applies:
   1. The best cut with no crumbs ("KanjiVG").
   2. The best cut with at most 4 parts, crumbs and all ("KanjiVG, with
      small pieces").
   3. KanjiVG's coarsest cut with 2+ named parts and at most 2 single
      strokes ("KanjiVG coarsest cut").
   4. Otherwise no parts, and the build fails: every kanji has parts
      (user, 2026-12-21), so it needs an override. 門 is `冂 二 冂 二`, as
      月 is `冂 二` (#85), and 羽 is `㇆ 冫 ㇆ 冫` (existing parts, not a new 习).
   - A one-piece cut is never used (巳 `己`, 才 `扌`: lookalikes), nor a
     cut made only of bare strokes (`strokeChars` and the CJK Strokes
     block). Those kanji have overrides instead: 口 `丨 𠃍 一`, 十 `一 丨`,
     川 `ノ 丨 丨` (#49; the less sure ones are in #61).
     Only 一 乙 人 入 八 list themselves as their one part; any other
     one-part list fails the build. 乙 is a part, so 九 `丿 乙` shows.
5. **Display:** each part as KanjiVG names it, in writing order. A part
   written more than once is listed once per copy, where each copy is
   written (林 `木 木`, 器 `口 口 大 口 口`, 雨 `一 巾 丶 丶 丶 丶`; user,
   2026-12-20, #21). When KanjiVG's names don't show the copies, the graph
   does: copies are added when the strokes then add up and each copy has
   its own strokes (琴 `王 王 今`; `withCopies` in `build/kh-order.mjs`; user,
   2026-12-22). Overrides and `splitPieces` list each copy themselves (劦 is
   `力 力 力`, so 協 is `十 力 力 力`). Apps show the copies as one part with a count,
   and search and stats count a part once. Then:
   - Strokes show as a stroke shape (`strokeChars`: ㇗ → 𠃊, ㇙ → レ,
     ㇓ → 丿, ㇜ → く, ㇞ → ㇉). Each must be a character phones draw: the
     newer half of the CJK Strokes block (U+31D0 on) is missing from many
     fonts.
   - `formsByStrokes`: the form a part takes by how KanjiVG draws it. Two
     dots are 冫 when drawn as a dot and a rising tick (冷 弱 兆), ⺀ when
     drawn as two dots (冬 寒), and 丶 when KanjiVG draws them apart. A
     part KanjiVG names 八 but draws as a drop then a left sweep is 丷 (税
     説 脱 鋭 閲 悦 尊 曽 猶 兼; user, 2026-12-20). A part KanjiVG names
     乙 but draws as a vertical bend (㇟, or ㇄ in 七) is 乚 (也 七; 巴's
     kept list says 乚 too), and 乙 stays where it is drawn ㇈ (九 乞 迅
     訊; issue #33, user, 2026-12-20).
   - `displayAs`: a shape with no meaning of its own shows as the kana it
     looks like (乂 → メ, 𠂊 → ク, 𠂇 → ナ). Learners already know kana.
     It also holds the user's same-shape calls: 卄 → 艹 (垂), 𠃌 → ㇆ (幻: the same stroke as in 鳥 馬), ⺦ → 丬 (寝:
     the same shape as in 状 将; 丬 is in the app's font, ⺦ isn't), 丿 → ノ
     and ⺕ → ヨ (粛 `ヨ 米 ノ 丨`, user, 2026-12-14). A radical form of a kanji learners
     know shows as that kanji: 釒 → 金 (銭), 飠 𩙿 ⻞ → 食 (餌 餅)
     (user, 2026-12-20, #27); written with 8 strokes, not 9, it is 食\* (飲 館
     飯 …; `formsInKanji`; user, 2026-12-22). Other radical forms (氵 扌 忄) stay. A part shown as kana
     keeps the strokes of the character it stands for.
   - A `*` after a character is that character drawn with a stroke more
     or less, for a shape that has no character of its own (user,
     2026-12-15): `𧘇*` is 𧘇 without its left sweep, the bottom of 長 辰 畏
     展 喪; `戈*` is 戈 without its bar, which is 手's in 我; `臣*` is 臣
     drawn with 8 strokes, in 熙. Each is listed in `known-parts.json` and
     its stroke count is in `strokes`.
6. **Parts learners know.** KH parts are what learners make mnemonics
   from, so they stay few and familiar: parts in the main CJK block, kana,
   single strokes (named by their stroke names: ㇆ "hooked corner"), and
   the rare pieces of 2+ strokes in `khRareParts` (𠂉 𦰩 𠆢, 𠦝: 朝's
   sound part, 𠂢: the right of 派 脈, shown anyway, and 𧘇 only as
   `𧘇*`, below). A kanji whose
   parts include another rare piece (𢦏 in 哉) is decided again
   without cuts that have one. That cut is kept if at most one of its
   parts is a bare stroke (哉 `土 戈 口`, 報 `幸 卩 又`); otherwise the kanji
   shows no parts (衣). The graph doesn't use this rule: it names every
   part a phone draws (`rareCharsSeen`), unless only one kanji has it
   (rule 10).
   - **A piece has to earn its place** (user, 2027-01-01). Kanji the app
     ships are free, and so are sound hints (`../external/sound-parts.json`):
     they help with reading. Any other piece is one more thing to learn, so
     we would rather not have it. We take it only if one of these holds:
     - 3 or more kanji have it as a KH part, **and** it brings one of them
       from 4 or more parts to fewer: 帚 makes 帰 `刂 帚`, not `刂 ヨ 冖 巾`,
       while 夋 would only make 俊 `亻 允 夂` two parts instead of three;
     - 6 or more kanji have it (歹: 残 死 列 殊 殖 殉);
     - 4 or more kanji have it and it is a very simple shape, at most 3
       strokes (丂 丩).

     So 耂 (者 考 老 孝) is `土 ノ`, and 釆 (番 釈) is `ノ 米`. A single
     stroke can't be split, so 2 or more kanji is enough.

   - The build fails on a piece that doesn't (`build/check-pieces.mjs`),
     unless `pieceExceptions` in `ours.json` keeps it, with its kanji and the
     reason. Otherwise it is shown as its smaller parts, even when that makes
     5+ parts (喩 鬱 叡 極 葛 燦 黎; user, 2026-12-14).
7. **Last, our choices on the picked list:**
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
     other parts. A left sweep then a drop is not paired here: stacked
     (楽 率 塁 渋 摂 兆 飛) it is the part 冫\* "flipped 冫" (user,
     2026-12-21, #71; `joinParts`); far apart (亦 赤) it is not.
   - `joinParts`: neighbours in the list that show as the part they make
     together, in every kanji where they meet: 一 一 一 is 三 (言 `丶 三 口`),
     日 丨 一 一 is 日 土 (里), ノ 一 丨 一 is ノ 土 (先 告), 一 一 is 二, 尸 口 辛 is 辟 (user, 2026-12-31). The runs apply in the
     order written. It doesn't apply to an override, so an override keeps
     an exception (堅 `臣 又 土`). Use a run, not an override
     per kanji, when 2 or more kanji need the same fix.
   - **Same shape, same split** (2027-01-01): `build/check-shapes.mjs`
     fails the build when a part is drawn unlike its name (厄 said 卩, but it
     is drawn like the 㔾 of 犯), or when parts next to each other are drawn
     like one part of another kanji (昂 said `日 ノ レ 卩`; its bottom is the
     卬 of 迎). It reads every kanji, overrides included. What we keep anyway
     is in `shape-exceptions.json`, with its kanji and the reason: that file
     changes no parts. Two characters that look nearly the same can slip
     through: 人 for 𠆢 is caught in 漆, but not in 膝 or 黎.
   - **Far pieces are not one part** (user, 2027-01-01): 激 is `氵 白 方 攵`,
     not `氵 白 放`, because its 方 sits under 白 and its 攵 beside both. In
     the same way 憩 is `舌 自 心`, 準 `氵 隹 十` and 黙 `里 犬 灬`, not `舌 息`, `氵 隼` and `黒 犬`. KanjiVG shows it: it draws the
     pieces in different groups. The same check fails the build on a part
     joined like that, unless `apart` in `shape-exceptions.json` lists it: a
     part may still wrap around another (裏 `衣 里`).
8. **Writing order, proved on the glyph graph** (user, 2026-12-14). Parts
   show in the order they are first written (週 `周 ⻌`, 米 `丷 木`). The
   graph has every stroke's number, so `build/kh-order.mjs` finds each
   part's strokes there: a part of the graph with that name, a single
   stroke of that type, a part of the graph with the same strokes under
   another name (右's 丆 is ナ), or strokes in a row drawn the way the part
   is drawn elsewhere, or as `partDrawings` in `ours.json` says (侵*, 冫*,
   亲: parts the graph never draws on their own). A name counts
   only with the part's stroke count (KanjiVG names 5 of 粛's strokes 米).
   **Every stroke is in exactly one part** (user, 2026-12-22): no two parts
   share a stroke, and none is left out. Each part also has its own number of
   strokes (傍 can't have a 4-stroke 立), except in `overrideStrokeExceptions` (食 with
   8 strokes, on the left of 飲, is its own part 食\*). The build
   checks every kanji, not only the overrides, and fails otherwise. Where the search can't find a part, `partStrokes` in
   `ours.json` says which strokes it has: a part written around another one
   (衣 around 里 in 裏), or drawn another way (手 in 我). Overrides are written in this
   order too, except those in `overrideOrder`, which keep the order they
   are written in: the search can't see a part drawn around another (倉
   `𠆢 戸 一 口`: 戸 is drawn around the extra bar). The report lists:
   - `orderByStrokeKinds`: placed only by stroke kinds (方 `丶 万`).
   - `orderNotProved`: the strokes can't be given to the parts. Must be
     empty, or the build fails.
9. **Type I follows KH parts, not strictly** (user, 2026-12-20, #30), in
   every kanji (user, 2026-12-22): the build fails when a kanji's Type I
   can't show its parts. Fix the parts, or add `partDrawings` or
   `partStrokes`.
   `build/kh-type-i.mjs` fits each kanji's Type I tree to the part strokes
   that rule 8 finds. Type II is strictly in stroke order: a group's strokes
   are written in a row (user, 2026-12-31). `fitTypeII` gives it every part
   written in a row; a part written around another stays split there (重 is
   `千 日 二` in Type I, `丿 一 日 丨 二` in Type II).
   - Every part of 2+ strokes becomes a node, named as KH parts names it
     (合's 人 becomes 𠆢).
   - A bigger group of the graph stays above it (場: 土, then 昜 → 旦 勿).
   - Loose strokes are grouped into the part (身's strokes 2–5 become 月),
     and a group the part cuts across is opened (様's 羊 gives way to
     丷 三).
     The report lists:
   - `typeIOpenedGroups` and `typeIIOpenedGroups`: a group of the graph was opened. Worth a look.
     The tree is fitted to the kanji's own parts only, so a kanji inside it
     shows the names KanjiVG gives. The parts in `namesInside` (`夕*`) keep
     their name there too, and in Type II: 燃's 然 has `夕*`, not `月`
     (`build/name-parts-inside.mjs`; user, 2026-12-26, #84).
     So do the loose strokes of the kanji in `mergeInside` (言 里 重), in both trees:
     記's 言 is `丶 三 口` like 言 itself, and 理's 里 is `日 土`
     (`build/merge-inside.mjs`; a merged part is written in a row, so it
     belongs in Type II too; user, 2026-12-31). In Type II, a group that
     borrows a stroke from a part written around it is opened: 重 is
     `丿 一 日 丨 二`, not `丿 一 里`, whose vertical is 千's.
   - A group of two lines that the graph left without a name is 二 (金 残 職),
     at every depth and in both trees (`unnamedGroupForms`; user, 2026-12-31).
10. **A bigger group stays, but only a reused one is named** (user,
    2026-12-25). A group only one kanji has keeps its place in both trees
    without a name: 騰 is 月, then a group → 龹 馬, not 駦. It keeps its name
    if it is a kanji the app ships, a KH part of any kanji (龹 in 騰), or in 2 or more kanji (昜 in 場 湯).
    `build/unname-groups.mjs` does it last. The report lists the names taken
    off in `unnamedGroups`.

## `ours.json`

```jsonc
{
  "strokes": { "辶": 4, "牙": 5 }, // stroke counts KanjiVG lacks or draws otherwise
  "strokeChars": { "㇗": "𠃊", "㇙": "レ" }, // KanjiVG stroke type → the character shown
  "sameStrokes": { "㇏": "㇔" }, // stroke types the repeat check reads as one
  "strokeKinds": { "horizontal": "㇐㇀" }, // stroke kinds for the order check; the rest are "turning"
  "kanjivgRenames": {
    "renames": { "𠔉": "龹" }, // parts KanjiVG names after another shape, renamed as its trees are read
    "byStrokes": { "卩": { "㇆㇟": "㔾" } }, // the same, only where the part is drawn with these strokes; "" takes the name off (rule 2)
  },
  "displayAs": { "乂": "メ" }, // shown as this
  "formsByStrokes": { "冫": { "㇔㇀": "冫", "㇔㇔": "⺀", "apart": "丶" } },
  "formsInKanji": { "forms": { "人": { "𠆢": "金食会…" } } }, // rule 7
  "splitPieces": { "pieces": { "亼": ["𠆢", "一"] } }, // rule 7
  "strokePairs": { "pairs": { "㇔㇒": "丷" } }, // rule 7
  "joinParts": { "runs": [["尸 口 辛", "辟"]] }, // rule 7
  "overrides": { "果": ["日", "木"] }, // the parts to show
  "overrideStrokeExceptions": { "巨": "its 匚 is written in 3 strokes" },
  "partDrawings": { "parts": { "冫*": ["㇒㇔"] } }, // stroke types of a part the graph never draws (rule 8)
  "partStrokes": {
    "kanji": {
      "裏": [
        ["衣", "1-2,10-13"],
        ["里", "3-9"],
      ],
    },
  }, // each part's strokes, where the search can't find them (rule 8)
  "unnamedGroupForms": { "forms": { "㇐㇐": "二" } }, // names for groups the graph left without one (rule 9)
  "mergeInside": { "kanji": "言里重" }, // kanji whose loose strokes merge inside others too (rule 9)
  "namesInside": { "parts": ["夕*"] }, // parts also named where their kanji is inside another (rule 9)
  "overrideOrder": { "kanji": "倉" }, // overrides kept in the order written (rule 8)
  "rareCharsSeen": { "chars": "𠂉𢦏…" }, // rare characters checked on a phone (rule 2)
  "khRareParts": { "chars": "𠂉𦰩𠦝𠂢" }, // rare pieces that may be KH parts (rule 6)
  "pieceExceptions": { "parts": { "臣*": ["熙", "why it is kept"] } }, // pieces that don't earn their place, kept anyway (rule 6)
}
```

An override replaces the algorithm for that kanji; use it for kanji
KanjiVG doesn't break down well. Every stroke is in exactly one part (果
`日 木`: 木's vertical runs up through 日, so the top looks like 田). A part
may wrap around another (制 `牛 冂 刂`: 牛 around 冂, like 千 around 日 in
重). A part drawn more than once is listed once per copy (兼 `䒑 ⺕ 丨 丨
八`) and shows once.

`strokes` (user, 2026-12-15, with the switch to KanjiVG's counts):

- `辶` 4: the two-dot form, as KanjiVG draws it in 遜 遡 逢 這 辻 (`⻌` is the
  one-dot form, 3).
- `牙` 5 and `舛` 7: their count inside a kanji. KanjiVG draws 牙 alone with 4
  strokes but with 5 in 芽 雅 邪 冴, and 舛 alone with 6 but with 7 in 傑 舜
  舞 隣 麟.
- `粦` 13, `㐄` 4, `丩` 3, `堇` 10: KanjiVG has no drawing of these alone, so
  without an entry their count is Unihan's (12, 3, 2, 11: the mainland
  forms). These are their counts inside the kanji, as KanjiVG draws them:
  粦 in 隣 麟, 㐄 in 降, 丩 in 叫 糾, 堇 in 勤 謹. 僅 (堇 with 11) and 収 (丩
  with 2) draw them otherwise (issue #8).
- `𧘇*` 3: 𧘇 (4) without its left sweep.
- `戈*` 3: 戈 (4) without its bar (我).
- `臣*` 8: 臣 (7) drawn with 8 strokes (熙). No other kanji draws 臣 this
  way: the 14 others that have 臣 draw it with 7.
- `夕*` 4: 夕 (3) with one more dot, as on the left of 然 and 祭 (and so in 燃
  察 際 擦). KanjiVG names it 月 (user, 2026-12-20).
- `罒*` 4: 罒 (5) without its left vertical: 广's sweep is its left side.
  The deer head of 鹿 慶 薦 (and so 麓 麗) (user, 2026-12-20, #7).
- `良*` 6 and `艮*` 5: 良 and 艮 as drawn on the left of 朗 郎 (良 with a
  dot tail) and in 即 郷 爵 既 (艮 without its last sweep) (user,
  2026-12-21, #32).
- `長*` 7: 長 (8) as drawn at the top left of 髪, with a shorter bottom (user,
  2026-12-26, #82).
- `卯*` 5: 卯 as drawn at the top of 留 貿: its right side is 刀, not 卩, and
  its left side ends in a dot (user, 2026-12-29). It has 卯's 5 strokes, in
  other shapes.
- `𠂢*` 4: 亻 then ノ ㇏, the bottom right of 旅 and the bottom of 衆
  (with two short ノ inside it). It is 𠂢 (派 脈) without its first two
  strokes, 厂. It was named `𧘇**` before, but 𧘇 has a hook where this shape
  has a straight vertical (user, 2026-12-26, #60 #84).
- `㦮` 6, `𦰩` 10, `旡` 5: as drawn in 銭 践 浅 残 桟, in 漢 難 嘆, and on the
  right of 既 (Unihan: 5, 11, 4).
- `冎` 6: its count in 骨 (10 strokes, less 月's 4). KanjiVG has no drawing
  of it alone, and Unihan's 5 is the mainland form.

The keywords for these shapes (メ "katakana me", 丶 "drop", ⻌ "movement wrap
I", 辶 "movement wrap II") are in jp-misc-data's
`kanji-heatmap-build-2/raw-data/components/ours.json`.

## `rulings.json`

What the user decided, oldest first, each with its date and where it was
decided. `build/check-rulings.mjs` fails the build when the data stops matching
one, so no rule, override or KanjiVG update can undo a decision unnoticed.

```jsonc
{
  "date": "2026-12-26",
  "where": "#82",
  "parts": { "髪": "長* 彡 友" }, // this kanji has these parts (in any order)
  "notParts": "巜 髟 鬯 禹", // no kanji shows these
  "areParts": "ユ 㐄 旡 長*", // these stay parts
}
```

- The newest ruling on a kanji or a piece counts. When the user changes their
  mind, add a ruling at the end; don't edit the old one.
- Only what the user decided goes in. What a rule or a check gives doesn't.

## Parts by score (`score-weights.json`)

`pnpm run score` splits every kanji a second way, beside the rules (#94). It
**changes no kanji and can't fail the build**: it shows where the two
disagree, in `output/score.json` and, drawn, in `output/score-review.html`
(neither is committed).

- `build/score-candidates.mjs` finds every part a kanji's strokes could be, by
  comparing them with the drawings of all parts. A kanji's own parts of today
  are left out, so it can't just repeat them.
- `build/score-parts.mjs` picks the cheapest split. Each part costs 1, and more
  when it is a loose stroke, a piece, drawn unlike its name, or not a group in
  KanjiVG (`COSTS` lists all the reasons). Two things are never allowed: far
  pieces as one part (rule 7) and a piece that doesn't earn its place (rule 6).
- `score-weights.json` says how much each reason counts.
  `pnpm run score:learn` learns it from the kanji the rules decide and the
  user's decisions; never set it by hand. No kanji or part has a weight of its
  own.

How good it is (2027-01-01), on kanji its weights never saw:

| Kanji                           | Same parts as today |
| ------------------------------- | ------------------- |
| The rules decide them           | 2081 of 2118, 98.3% |
| The user decided them           | 113 of 172, 65.7%   |
| Written by hand, nobody decided | 78 of 136, 57.4%    |

- It can find mistakes the checks miss: 頬 was `夫 丷 頁`, while 狭 挟 峡 have
  `夹`. The user took its split for 頬 瓦 肉 革 (after the table was made).
- It can't decide alone. Many of its other splits are no better or worse (升
  `ノ ノ 十`, 餅 with `龹`), so each one still has to be judged.
- It doesn't replace `rulings.json`: a third of the user's decisions are
  choices that no general cost gives.
- The costs were chosen while looking at the kanji it got wrong, so expect a
  little less than 98.3% on new kanji.

## `known-parts.json` and `aliases.json`

Both are copied from Kanji Heatmap's data (2026-12-15), characters only: the
names stay in jp-misc-data.

- `known-parts.json`: the parts Kanji Heatmap names that are not one of the
  kanji. KH parts prefer cuts whose parts are all known (rule 4), and the
  glyph graph may name a known part even when KanjiVG uses it in only one
  kanji. When Kanji Heatmap names a new part, add it here.
- `aliases.json`: `{ part: the part it is read as }` (氵 → ⺡, 𠂊 → ク), for
  comparing parts and finding a part's drawing or stroke count.

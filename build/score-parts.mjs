/**
 * Scores every way to split a kanji into parts and picks the cheapest (#94).
 * It runs beside the rules (build/kh-parts.mjs) and changes no kanji: it says
 * where it would choose something else (build/score-report.mjs).
 *
 * Two things are never allowed, whatever they cost:
 * - pieces that sit apart as one part (放 in 激), unless shape-exceptions.json
 *   says someone looked and kept it;
 * - a piece that doesn't earn its place (rule 6 in raw-data/kh-parts/README.md).
 *
 * Everything else is a cost, in the order of #36: each part costs 1, and COSTS
 * says what makes a part cost more. The weights are learned from the kanji the
 * rules decide and the user's decisions (raw-data/kh-parts/score-weights.json,
 * `learn` below). They only say how much each reason counts: no kanji or part
 * has a weight of its own.
 */

/** What a cost is for, and its weight before learning. */
export const COSTS = {
  strokeKanji: ["a single stroke that is a kanji (一 乙)", 0.45],
  strokeOther: ["any other single stroke (丨 ノ)", 0.9],
  strokeAlias: ["a single stroke under a name its type rarely has", 0.4],
  pieceMany: ["a piece in many kanji (亻 丷)", 1.15],
  pieceFew: ["a piece in few kanji that saves one from 4+ parts", 1.3],
  pieceSplits: ["a piece made of whole parts (昜 is 旦 勿)", 0.5],
  shape: ["how far it is drawn from the part", 4],
  closer: ["how much closer another name is drawn", 5],
  oddTypes: ["each stroke of a type the part never has there", 0.6],
  misnamed: ["KanjiVG calls these strokes something else", 0.6],
  ungrouped: ["KanjiVG doesn't group these strokes", 0.25],
  ungroupedSure: ["the same, but drawn just like the part", 0.15],
  ungroupedPiece: ["the same, and the part is a piece", 0.5],
  wraps: ["written around other strokes, where KanjiVG has no group", 1],
  overThree: ["each part after the third", 0.8],
};

/** Closer than this is as good as the same drawing. */
const SAME_DRAWING = 0.08;
/** Another name has to be this much closer to count. */
const CLOSER_SLACK = 0.02;
const MOST_ODD_TYPES = 3;
/** Drawn close enough to stand for the part when pieces are judged. */
const CLEAR_DRAWING = 0.15;
/** The best splits kept for each set of strokes. */
const KEEP = 8;
// A piece earns its place as in build/check-pieces.mjs.
const MIN_KANJI = 3;
const FEW_PARTS = 4;
const MANY_KANJI = 6;
const MIN_KANJI_SIMPLE = 4;
const SIMPLE_STROKES = 3;

const push = (map, key, value) => {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
};
const lowest = (mask) => 31 - Math.clz32(mask & -mask);
export const sameParts = (a, b) =>
  [...a].sort().join(" ") === [...b].sort().join(" ");

/**
 * @param {object} input
 * @param {Record<string, string[]>} input.khParts  each kanji's parts today
 * @param {Record<string, number[][]>} input.partStrokes  and their strokes
 * @param {Record<string, string>} input.types  each kanji's stroke types
 * @param {ReturnType<typeof import("./score-candidates.mjs").makeCandidates>}
 *        input.candidatesOf
 * @param {(name: string) => string} input.shownAs
 * @param {Set<string>} input.soundParts  the sound hints
 * @param {Set<string>} input.keptPieces  pieces that may be a part anyway
 * @param {Record<string, { kanji: string }>} input.keptApart  the "apart"
 *        entries of shape-exceptions.json
 */
export const makeScorer = ({
  khParts,
  partStrokes,
  types,
  candidatesOf,
  shownAs,
  soundParts,
  keptPieces,
  keptApart,
}) => {
  const kanjiList = Object.keys(khParts);
  const free = new Set([...kanjiList, ...soundParts]);

  // What today's parts call a stroke type (㇈ is 乙), and which form a part
  // takes inside a kanji (人 is 𠆢 as a roof, 食 is 食*). Each is counted in
  // kanji, and a kanji never counts for itself.
  const strokeNames = new Map();
  const forms = new Map();
  const count = (map, key, kanji) => {
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(kanji);
  };
  const others = (map, key, kanji) => {
    const seen = map.get(key);
    return seen == null ? 0 : seen.size - (seen.has(kanji) ? 1 : 0);
  };
  const raw = new Map(kanjiList.map((kanji) => [kanji, candidatesOf(kanji)]));
  const namesIn = new Map();
  for (const kanji of kanjiList) {
    const names = new Map();
    for (const { part, strokes, named } of raw.get(kanji)) {
      if (named) push(names, strokes.join(), part);
    }
    namesIn.set(kanji, names);
    (partStrokes[kanji] ?? []).forEach((set, i) => {
      const part = khParts[kanji][i];
      if (set.length === 1) {
        return count(strokeNames, `${types[kanji][set[0]]} ${part}`, kanji);
      }
      const name = names.get([...set].sort((a, b) => a - b).join())?.at(-1);
      if (name != null && name !== part) count(forms, `${name} ${part}`, kanji);
    });
  }
  const usualName = new Map();
  for (const [key, { size }] of strokeNames) {
    const [type, part] = key.split(" ");
    if (size > (usualName.get(type)?.size ?? 0)) {
      usualName.set(type, { part, size });
    }
  }
  const formsOfKanji = new Set();
  for (const [key, { size }] of forms) {
    const [name, form] = key.split(" ");
    if (size >= MIN_KANJI && free.has(name)) formsOfKanji.add(form);
  }

  const splits = new Map();
  for (const kanji of kanjiList) {
    const all = raw.get(kanji);
    const least = new Map();
    for (const { strokes, difference } of all) {
      const key = strokes.join();
      least.set(key, Math.min(difference, least.get(key) ?? Infinity));
    }
    const list = all.map((candidate) => {
      const { part, strokes, far } = candidate;
      const names = namesIn.get(kanji).get(strokes.join()) ?? [];
      const isForm = names.some(
        (name) => others(forms, `${name} ${part}`, kanji) >= 2
      );
      return {
        ...candidate,
        mask: strokes.reduce((mask, s) => mask | (1 << s), 0) >>> 0,
        free: free.has(part) || formsOfKanji.has(part),
        closer: candidate.difference - least.get(strokes.join()),
        grouped: candidate.named || isForm,
        misnamed: names.length > 0 && !names.includes(part) && !isForm,
        far: far && !keptApart[part]?.kanji.includes(kanji),
        inARow: strokes.every((s, i) => i === 0 || s === strokes[i - 1] + 1),
      };
    });
    // A single stroke can have any name its type has in another kanji.
    [...types[kanji]].forEach((type, s) => {
      const known = list.find(({ strokes }) => strokes.join() === `${s}`);
      for (const key of strokeNames.keys()) {
        const [of, part] = key.split(" ");
        if (of !== type || part === shownAs(type)) continue;
        if (others(strokeNames, key, kanji) === 0) continue;
        list.push({ ...known, part, free: free.has(part) });
      }
    });
    for (const one of list) {
      if (one.strokes.length > 1) continue;
      const usual = usualName.get(types[kanji][one.strokes[0]])?.part;
      one.alias = usual != null && usual !== one.part;
    }
    const at = [...types[kanji]].map(() => []);
    for (const one of list) at[one.strokes[0]].push(one);
    splits.set(kanji, at);
  }
  const clear = (one) =>
    one.difference < CLEAR_DRAWING && !one.misnamed && !one.far;

  /** The fewest parts that cover these strokes, Infinity when none do. */
  const fewest = (kanji, strokes, allowed) => {
    const seen = new Map();
    const cover = (mask) => {
      if (mask === 0) return 0;
      if (seen.has(mask)) return seen.get(mask);
      let least = Infinity;
      for (const one of splits.get(kanji)[lowest(mask)]) {
        if ((one.mask & mask) >>> 0 !== one.mask || !allowed(one)) continue;
        least = Math.min(least, 1 + cover((mask ^ one.mask) >>> 0));
      }
      seen.set(mask, least);
      return least;
    };
    return cover(strokes);
  };

  // The kanji that could use each piece: it is drawn there, and not inside a
  // bigger kanji (旡 in 概 is inside 既).
  const placesOf = new Map();
  for (const [kanji, at] of splits) {
    const all = at.flat().filter(({ strokes }) => strokes.length > 1);
    const bigger = all.filter((one) => one.named && one.free && !one.far);
    const seen = new Set();
    for (const one of all) {
      if (one.free || !clear(one) || seen.has(one.part)) continue;
      const inside = bigger.some(
        ({ mask }) => mask !== one.mask && (mask & one.mask) >>> 0 === one.mask
      );
      if (inside) continue;
      seen.add(one.part);
      push(placesOf, one.part, { kanji, one });
    }
  }
  const once = (find) => {
    const known = new Map();
    return (part) => {
      if (!known.has(part)) known.set(part, find(part));
      return known.get(part);
    };
  };
  const inMany = (part) => {
    const places = placesOf.get(part) ?? [];
    return (
      places.length >= MANY_KANJI ||
      (places.length >= MIN_KANJI_SIMPLE &&
        places[0].one.strokes.length <= SIMPLE_STROKES)
    );
  };
  const brings = once((piece) => {
    const places = placesOf.get(piece) ?? [];
    if (places.length < MIN_KANJI) return false;
    const inside = Math.min(
      ...places
        .slice(0, 5)
        .map(({ kanji, one }) =>
          fewest(
            kanji,
            one.mask,
            (other) =>
              other.mask !== one.mask &&
              (other.strokes.length === 1 ||
                ((other.free || keptPieces.has(other.part)) && clear(other)))
          )
        )
    );
    return places.some(({ kanji, one }) => {
      const full = (2 ** types[kanji].length - 1) >>> 0;
      const rest = fewest(
        kanji,
        (full ^ one.mask) >>> 0,
        (other) =>
          other.part !== piece && (other.strokes.length === 1 || clear(other))
      );
      return 1 + rest < FEW_PARTS && rest + inside >= FEW_PARTS;
    });
  });
  /** "pieceMany", "pieceFew", or null when a piece doesn't earn its place. */
  const placeOf = once((piece) => {
    if (inMany(piece)) return "pieceMany";
    return keptPieces.has(piece) || brings(piece) ? "pieceFew" : null;
  });
  const splitsWhole = once((piece) =>
    (placesOf.get(piece) ?? [])
      .slice(0, 3)
      .some(
        ({ kanji, one }) =>
          fewest(
            kanji,
            one.mask,
            (other) =>
              other.mask !== one.mask &&
              other.strokes.length > 1 &&
              clear(other) &&
              other.difference < SAME_DRAWING &&
              other.oddTypes === 0 &&
              (other.free || placeOf(other.part) != null)
          ) < Infinity
      )
  );

  /** What makes a part cost more: { cost: how much }. */
  const costsOf = (one) => {
    const costs = {};
    if (one.strokes.length === 1) {
      costs[one.free ? "strokeKanji" : "strokeOther"] = 1;
      if (one.alias) costs.strokeAlias = 1;
      return costs;
    }
    if (!one.free) {
      costs[placeOf(one.part)] = 1;
      if (splitsWhole(one.part)) costs.pieceSplits = 1;
    }
    costs.shape = Math.max(0, one.difference - SAME_DRAWING);
    costs.closer = Math.max(0, one.closer - CLOSER_SLACK);
    costs.oddTypes = Math.min(MOST_ODD_TYPES, one.oddTypes);
    if (one.misnamed) costs.misnamed = 1;
    else if (!one.grouped) {
      const sure =
        one.difference < SAME_DRAWING &&
        one.closer < CLOSER_SLACK &&
        one.oddTypes === 0;
      if (!one.free) costs.ungroupedPiece = 1;
      else costs[sure ? "ungroupedSure" : "ungrouped"] = 1;
    }
    if (!one.inARow && !one.grouped) costs.wraps = 1;
    return costs;
  };
  // Every piece is judged before any is taken out, so the order of the kanji
  // doesn't matter.
  for (const at of splits.values()) {
    for (const one of at.flat()) {
      if (one.strokes.length > 1 && !one.free) placeOf(one.part);
    }
  }
  for (const at of splits.values()) {
    at.forEach((list, s) => {
      at[s] = list.filter(
        (one) =>
          one.strokes.length === 1 ||
          (!one.far && (one.free || placeOf(one.part) != null))
      );
    });
  }
  for (const at of splits.values()) {
    for (const one of at.flat()) one.costs = Object.entries(costsOf(one));
  }

  const costOf = (one, weights) =>
    one.costs.reduce((sum, [cost, much]) => sum + much * weights[cost], 1);

  /** The cheapest splits, cheapest first: [{ cost, parts: candidates }]. */
  const split = (kanji, weights) => {
    const at = splits
      .get(kanji)
      .map((list) => list.map((one) => [costOf(one, weights), one]));
    const full = (2 ** at.length - 1) >>> 0;
    const seen = new Map();
    const best = (left) => {
      if (left === 0) return [{ cost: 0, one: null, rest: null }];
      if (seen.has(left)) return seen.get(left);
      const all = [];
      for (const [cost, one] of at[lowest(left)]) {
        if ((one.mask & left) >>> 0 !== one.mask) continue;
        for (const rest of best((left ^ one.mask) >>> 0)) {
          all.push({ cost: cost + rest.cost, one, rest });
        }
      }
      const kept = all.sort((a, b) => a.cost - b.cost).slice(0, KEEP);
      seen.set(left, kept);
      return kept;
    };
    return best(full)
      .map(({ cost, one, rest }) => {
        const parts = [];
        for (let at_ = { one, rest }; at_.one != null; at_ = at_.rest) {
          parts.push(at_.one);
        }
        const over = Math.max(0, parts.length - 3);
        return { cost: cost + over * weights.overThree, parts };
      })
      .sort((a, b) => a.cost - b.cost);
  };

  /** Today's parts as candidates, or null when the scoring can't give them. */
  const today = (kanji) => {
    const all = splits.get(kanji).flat();
    const parts = (partStrokes[kanji] ?? []).map((set, i) => {
      const key = [...set].sort((a, b) => a - b).join();
      return all.find(
        ({ part, strokes }) =>
          part === khParts[kanji][i] && strokes.join() === key
      );
    });
    return parts.length === 0 || parts.includes(undefined) ? null : parts;
  };

  return { split, today, costOf };
};

// ---------------------------------------------------------------------------
// Learning the weights
// ---------------------------------------------------------------------------

const ROUNDS = 3;
const STEPS = 120;
const STEP_SIZE = 0.6;
/** How sharply a cheaper split is preferred while learning. */
const SHARPNESS = 2.5;
/** Pull towards the weights in COSTS, so a rare cost doesn't run away. */
const PULL = 0.0002;
const LEAST_WEIGHT = 0.02;

const startWeights = () =>
  Object.fromEntries(Object.entries(COSTS).map(([cost, [, w]]) => [cost, w]));

/**
 * The weights that make today's parts the cheapest split of most of these
 * kanji: each round splits them, then moves the weights so today's parts cost
 * less than the other splits found so far. The same kanji always give the same
 * weights.
 */
export const learnWeights = (scorer, kanjiList, khParts) => {
  const weights = startWeights();
  const start = startWeights();
  const pool = new Map(kanjiList.map((kanji) => [kanji, new Map()]));
  const add = (kanji, parts) =>
    pool
      .get(kanji)
      .set(parts.map((one) => `${one.part}${one.strokes}`).join(" "), parts);
  for (let round = 0; round < ROUNDS; round++) {
    const data = [];
    for (const kanji of kanjiList) {
      const now = scorer.today(kanji);
      if (now == null) continue;
      add(kanji, now);
      for (const { parts } of scorer.split(kanji, weights)) add(kanji, parts);
      data.push(
        [...pool.get(kanji).values()].map((parts) => {
          const costs = { overThree: Math.max(0, parts.length - 3) };
          for (const one of parts) {
            for (const [cost, much] of one.costs) {
              costs[cost] = (costs[cost] ?? 0) + much;
            }
          }
          const right = sameParts(
            parts.map(({ part }) => part),
            khParts[kanji]
          );
          return { count: parts.length, costs: Object.entries(costs), right };
        })
      );
    }
    const seen = Object.fromEntries(Object.keys(COSTS).map((c) => [c, 1e-8]));
    for (let step = 0; step < STEPS; step++) {
      const slope = {};
      for (const cost of Object.keys(COSTS)) {
        slope[cost] = PULL * data.length * (weights[cost] - start[cost]);
      }
      for (const options of data) {
        const total = options.map(({ count, costs }) =>
          costs.reduce((sum, [c, much]) => sum + much * weights[c], count)
        );
        const least = Math.min(...total);
        const odds = total.map((t) => Math.exp(-SHARPNESS * (t - least)));
        const all = odds.reduce((a, b) => a + b, 0);
        const right = odds.reduce(
          (sum, o, i) => sum + (options[i].right ? o : 0),
          0
        );
        options.forEach((option, i) => {
          const off = odds[i] / all - (option.right ? odds[i] / right : 0);
          if (Math.abs(off) < 1e-6) return;
          for (const [cost, much] of option.costs) slope[cost] -= off * much;
        });
      }
      for (const cost of Object.keys(COSTS)) {
        seen[cost] += slope[cost] ** 2;
        weights[cost] = Math.max(
          LEAST_WEIGHT,
          weights[cost] -
            (STEP_SIZE * Math.max(0.3, start[cost]) * slope[cost]) /
              Math.sqrt(seen[cost])
        );
      }
    }
  }
  return Object.fromEntries(
    Object.entries(weights).map(([cost, w]) => [cost, Number(w.toFixed(3))])
  );
};

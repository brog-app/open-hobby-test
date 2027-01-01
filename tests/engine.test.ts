import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  HOBBY_CATEGORIES,
  SUPPORTED_LOCALES,
  TRAIT_AXES,
  buildBrogLinks,
  computeAxisBounds,
  decodeResultParams,
  distanceToMatchScore,
  encodeResultParams,
  evaluateFromQuery,
  evaluateFromTraits,
  evaluateQuiz,
  fromNormalized100,
  getCategoryCounts,
  getHobbiesByCategory,
  getLocale,
  getLocalizedText,
  getSupportedLocales,
  hobbies,
  hydrateBrogRecommendations,
  matchHobbies,
  matchPersona,
  maxEuclideanDistance,
  personas,
  questions,
  resolveSupportedLocale,
  scoreAnswers,
  toNormalized100,
  weightedEuclideanDistance,
  type QuizAnswers,
  type TraitScores,
} from "../dist/esm/index.js";

const require = createRequire(import.meta.url);
const cjsPkg = require("../dist/cjs/index.js");
const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");

describe("open-hobby-test datasets & packaging", () => {
  it("exports matching datasets and dual declaration files in both ESM and CJS bundles", () => {
    assert.ok(hobbies.length >= 96, `expected >= 96 hobbies, got ${hobbies.length}`);
    assert.equal(questions.length, 12);
    assert.ok(personas.length >= 8 && personas.length <= 12);
    assert.equal(cjsPkg.hobbies.length, hobbies.length);
    assert.equal(cjsPkg.questions.length, questions.length);
    assert.equal(cjsPkg.personas.length, personas.length);
    assert.equal(existsSync(resolve(rootDir, "dist/esm/index.d.ts")), true);
    assert.equal(existsSync(resolve(rootDir, "dist/cjs/index.d.ts")), true);
  });

  it("assigns every hobby to a canonical category with balanced coverage and 8-locale labels", () => {
    const counts = getCategoryCounts();
    let total = 0;
    for (const cat of HOBBY_CATEGORIES) {
      const list = getHobbiesByCategory(cat);
      assert.equal(list.length, counts[cat]);
      assert.ok(list.length >= 5, `category "${cat}" should have >= 5 hobbies (got ${list.length})`);
      total += list.length;
      for (const lang of SUPPORTED_LOCALES) {
        assert.ok(getLocale(lang).categories[cat], `locale "${lang}" missing category "${cat}"`);
      }
    }
    assert.equal(total, hobbies.length);
  });

  it("includes the canonical disc-golf hobby from the specification", () => {
    const discGolf = hobbies.find((h) => h.id === "disc-golf");
    assert.ok(discGolf);
    assert.equal(discGolf.name.en, "Disc Golf");
    assert.equal(discGolf.name.ko, "디스크골프");
    assert.deepEqual(discGolf.traits, {
      activity: 4.5,
      output: 2.0,
      mastery: 3.5,
      social: 3.5,
      novelty: 4.0,
    });
    assert.deepEqual(discGolf.constraints, {
      budgetTier: 1,
      timePerSession: 2,
      space: "outdoor",
    });
    assert.equal(discGolf.brog.tag, "disc-golf");
  });

  it("resolves all 8 global locales and regional BCP-47 tags with fallback", () => {
    const supported = getSupportedLocales();
    assert.deepEqual(
      supported.map((l) => l.code),
      [...SUPPORTED_LOCALES]
    );

    assert.equal(getLocale("en").meta.language, "en");
    assert.equal(getLocale("ko").meta.language, "ko");
    assert.equal(getLocale("ko-KR").meta.language, "ko");
    assert.equal(getLocale("ja-JP").meta.language, "ja");
    assert.equal(getLocale("zh-CN").meta.language, "zh");
    assert.equal(getLocale("es-MX").meta.language, "es");
    assert.equal(getLocale("fr-CA").meta.language, "fr");
    assert.equal(getLocale("de-AT").meta.language, "de");
    assert.equal(getLocale("pt-BR").meta.language, "pt");
    assert.equal(resolveSupportedLocale("und"), "en");
    assert.equal(getLocale("und").meta.language, "en");
    for (const lang of ["constructor", "constructor-US", "__proto__", " "]) {
      assert.equal(getLocale(lang).meta.language, "en");
    }
  });

  it("provides 100% translation coverage across all 8 languages in core datasets", () => {
    for (const lang of SUPPORTED_LOCALES) {
      for (const hobby of hobbies) {
        assert.ok(hobby.name[lang], `hobby "${hobby.id}" missing name.${lang}`);
        assert.ok(hobby.summary[lang], `hobby "${hobby.id}" missing summary.${lang}`);
        for (const gear of hobby.brog.starterGear ?? []) {
          assert.ok(gear.name[lang], `hobby "${hobby.id}" starterGear missing name.${lang}`);
        }
      }
      for (const q of questions) {
        assert.ok(q.text[lang], `question "${q.id}" missing text.${lang}`);
        for (const opt of q.options) {
          assert.ok(opt.label[lang], `question "${q.id}" option "${opt.id}" missing label.${lang}`);
        }
      }
      for (const p of personas) {
        assert.ok(p.title[lang], `persona "${p.id}" missing title.${lang}`);
        assert.ok(p.tagline[lang], `persona "${p.id}" missing tagline.${lang}`);
        assert.ok(p.description[lang], `persona "${p.id}" missing description.${lang}`);
      }
    }
  });
});

describe("scorer engine", () => {
  it("computes symmetric, non-degenerate bounds across all 5 trait axes", () => {
    const bounds = computeAxisBounds(questions);
    for (const axis of TRAIT_AXES) {
      assert.ok(bounds[axis].min < 0, `${axis} min should be < 0`);
      assert.ok(bounds[axis].max > 0, `${axis} max should be > 0`);
    }
  });

  it("normalizes trait vectors cleanly between 1-5 and 0-100 scales", () => {
    const sample: TraitScores = {
      activity: 1,
      output: 2,
      mastery: 3,
      social: 4,
      novelty: 5,
    };
    const norm = toNormalized100(sample);
    assert.deepEqual(norm, {
      activity: 0,
      output: 25,
      mastery: 50,
      social: 75,
      novelty: 100,
    });
    assert.deepEqual(fromNormalized100(norm), sample);
  });

  it("handles non-finite trait inputs safely without producing NaN", () => {
    const dirty: TraitScores = {
      activity: Number.NaN,
      output: Number.POSITIVE_INFINITY,
      mastery: Number.NEGATIVE_INFINITY,
      social: 3,
      novelty: 5,
    };
    const norm = toNormalized100(dirty);
    assert.deepEqual(norm, {
      activity: 50,
      output: 50,
      mastery: 50,
      social: 50,
      novelty: 100,
    });
    const encoded = encodeResultParams(
      { activity: Number.NaN, output: 85, mastery: 70, social: 30, novelty: 65 },
      { budgetTier: 1, timePerSession: 2 }
    );
    assert.equal(encoded, "v=50,85,70,30,65&b=1&t=2");
    assert.ok(decodeResultParams(encoded));
  });

  it("maps extreme single-axis answers toward 5.0 and extracts reality filters", () => {
    const activeAnswers: QuizAnswers = {
      q1: "a",
      q2: "b",
      q3: "b",
      q4: "b",
      q5: "a",
      q6: "a",
      q7: "d",
      q8: "b",
      q9: "d",
      q10: "b",
      q11: "tier1",
      q12: "time1",
    };

    const result = scoreAnswers(activeAnswers, questions);
    assert.equal(result.answeredCount, 12);
    assert.equal(result.constraints.budgetTier, 1);
    assert.equal(result.constraints.timePerSession, 1);
    assert.ok(result.traits.activity >= 4.5, `expected high activity, got ${result.traits.activity}`);
    assert.ok(result.traits.novelty >= 4.0, `expected high novelty, got ${result.traits.novelty}`);
    for (const axis of TRAIT_AXES) {
      assert.ok(result.traits[axis] >= 1 && result.traits[axis] <= 5);
      assert.ok(result.normalized[axis] >= 0 && result.normalized[axis] <= 100);
    }
  });

  it("falls back safely when answers are empty or partially provided", () => {
    const empty = scoreAnswers({}, questions);
    assert.equal(empty.answeredCount, 0);
    assert.deepEqual(empty.constraints, { budgetTier: 2, timePerSession: 2 });
    for (const axis of TRAIT_AXES) {
      assert.ok(empty.traits[axis] >= 2.5 && empty.traits[axis] <= 3.5);
    }
  });
});

describe("matcher engine", () => {
  it("can recommend each bundled hobby first for its own profile", () => {
    for (const hobby of hobbies) {
      const { bestMatch } = matchHobbies(hobby.traits, hobby.constraints, hobbies);
      assert.equal(bestMatch.hobby.id, hobby.id, `Indistinguishable profile for ${hobby.id}`);
    }
  });

  it("computes exact Euclidean distance and 0-100 match percentage", () => {
    const a: TraitScores = { activity: 1, output: 1, mastery: 1, social: 1, novelty: 1 };
    const b: TraitScores = { activity: 5, output: 5, mastery: 5, social: 5, novelty: 5 };
    const dMax = maxEuclideanDistance();

    assert.equal(weightedEuclideanDistance(a, a), 0);
    assert.equal(distanceToMatchScore(0, dMax), 100);
    assert.ok(Math.abs(weightedEuclideanDistance(a, b) - Math.sqrt(80)) < 1e-9);
    assert.equal(distanceToMatchScore(dMax, dMax), 0);
  });

  it("rejects negative or non-finite matcher weights and options", () => {
    const neutral: TraitScores = { activity: 3, output: 3, mastery: 3, social: 3, novelty: 3 };
    assert.throws(
      () => weightedEuclideanDistance(neutral, neutral, { activity: -1 }),
      RangeError
    );
    assert.throws(
      () => maxEuclideanDistance({ novelty: Number.NaN }),
      RangeError
    );
    assert.throws(
      () => matchHobbies(neutral, { budgetTier: 2, timePerSession: 2 }, hobbies, { budgetPenaltyPerTier: -0.5 }),
      RangeError
    );
    assert.throws(
      () => matchHobbies(neutral, { budgetTier: 2, timePerSession: 2 }, hobbies, { hiddenGemTopFraction: 0 }),
      RangeError
    );
  });

  it("rejects unusable weights, non-finite traits and duplicate IDs before ranking", () => {
    const traits = { activity: 3, output: 3, mastery: 3, social: 3, novelty: 3 };
    const constraints = { budgetTier: 2, timePerSession: 2 } as const;
    const zero = { activity: 0, output: 0, mastery: 0, social: 0, novelty: 0 };
    const dirty = { ...traits, novelty: Number.NaN };
    assert.throws(() => matchHobbies(traits, constraints, hobbies, { axisWeights: zero }), RangeError);
    assert.throws(() => weightedEuclideanDistance(traits, traits, zero), RangeError);
    assert.throws(() => maxEuclideanDistance({ activity: Number.MAX_VALUE }), RangeError);
    assert.throws(() => distanceToMatchScore(0, 0), RangeError);
    assert.equal(maxEuclideanDistance({ ...zero, social: 1 }), 4);
    assert.throws(() => matchHobbies(dirty, constraints, hobbies), /novelty/);
    assert.throws(() => evaluateFromTraits(dirty, constraints), /novelty/);
    assert.throws(() => matchPersona(dirty, personas), /novelty/);
    assert.throws(() => matchHobbies(traits, constraints,
      [hobbies[0]!, hobbies[0]!, hobbies[1]!]), /unique/);
    assert.throws(() => matchHobbies(traits, constraints,
      [{ ...hobbies[0]!, traits: dirty }, hobbies[1]!, hobbies[2]!]), /novelty/);
  });

  it("rejects out-of-range constraint tiers across matcher, evaluator, and URL encoder", () => {
    const traits = { activity: 3, output: 3, mastery: 3, social: 3, novelty: 3 };
    const norm = { activity: 50, output: 50, mastery: 50, social: 50, novelty: 50 };
    const badBudget = { budgetTier: 9 as unknown as 1, timePerSession: 2 as const };
    const badTime = { budgetTier: 1 as const, timePerSession: 0 as unknown as 1 };
    assert.throws(() => matchHobbies(traits, badBudget, hobbies), RangeError);
    assert.throws(() => matchHobbies(traits, badTime, hobbies), RangeError);
    assert.throws(() => evaluateFromTraits(traits, badBudget), RangeError);
    assert.throws(() => evaluateFromTraits(traits, badTime), RangeError);
    assert.throws(() => encodeResultParams(norm, badBudget), RangeError);
    assert.throws(() => encodeResultParams(norm, badTime), RangeError);
    const badHobby = { ...hobbies[0]!, constraints: { ...hobbies[0]!.constraints, budgetTier: 4 as unknown as 1 } };
    assert.throws(() => matchHobbies(traits, { budgetTier: 2, timePerSession: 2 }, [badHobby, hobbies[1]!, hobbies[2]!]), RangeError);
  });

  it("prefers constraint-passing Hidden Gems by default and differs from legacy unconstrained mode", () => {
    const query = "v=88,25,63,63,75&b=1&t=1";
    const constrained = evaluateFromQuery(query)!;
    const legacy = evaluateFromQuery(query, { constrainHiddenGem: false })!;

    assert.equal(constrained.recommendations.hiddenGem.passesConstraints, true);
    assert.equal(legacy.recommendations.hiddenGem.passesConstraints, false);
    assert.notEqual(
      constrained.recommendations.hiddenGem.hobby.id,
      legacy.recommendations.hiddenGem.hobby.id
    );
    assert.equal(
      new Set([
        legacy.recommendations.bestMatch.hobby.id,
        legacy.recommendations.hiddenGem.hobby.id,
        legacy.recommendations.lowBarrier.hobby.id,
      ]).size,
      3
    );
  });

  it("supports excludeHobbyIds, preferredSpace across bestMatch & lowBarrier, and categories top-20% invariant", () => {
    const profile: TraitScores = { activity: 4.0, output: 4.0, mastery: 3.0, social: 2.5, novelty: 3.5 };
    const constraints = { budgetTier: 2 as const, timePerSession: 2 as const };
    const first = matchHobbies(profile, constraints, hobbies);
    const second = matchHobbies(profile, constraints, hobbies, {
      excludeHobbyIds: [first.bestMatch.hobby.id, first.hiddenGem.hobby.id, first.lowBarrier.hobby.id],
    });
    assert.notEqual(second.bestMatch.hobby.id, first.bestMatch.hobby.id);
    assert.notEqual(second.hiddenGem.hobby.id, first.hiddenGem.hobby.id);
    assert.throws(
      () => matchHobbies(profile, constraints, hobbies.slice(0, 2)),
      RangeError
    );
    assert.throws(
      () => matchHobbies(profile, constraints, hobbies, { excludeHobbyIds: hobbies.slice(0, hobbies.length - 2).map((h) => h.id) }),
      RangeError
    );

    const neutral: TraitScores = { activity: 3.0, output: 3.0, mastery: 3.0, social: 3.0, novelty: 3.0 };
    const indoorBiased = matchHobbies(neutral, constraints, hobbies, {
      preferredSpace: "indoor",
      spacePenalty: 2,
    });
    assert.notEqual(indoorBiased.bestMatch.hobby.constraints.space, "outdoor");
    assert.notEqual(indoorBiased.lowBarrier.hobby.constraints.space, "outdoor");

    // Ensure no double-rounding drift between bestMatch and allMatches[0] when all hobbies pass constraints.
    const boundarySpace = evaluateFromQuery("v=100,23,50,59,91&b=3&t=3", {
      preferredSpace: "indoor",
      spacePenalty: 0.74844,
    })!;
    assert.equal(
      boundarySpace.recommendations.bestMatch.hobby.id,
      boundarySpace.recommendations.allMatches[0]!.hobby.id
    );
    assert.equal(boundarySpace.recommendations.bestMatch.hobby.id, "bouldering");
    assert.throws(
      () => matchHobbies(profile, constraints, hobbies, { preferredSpace: "space" as unknown as "indoor" }),
      RangeError
    );
    assert.throws(
      () => matchHobbies(profile, constraints, hobbies, { spacePenalty: -1 }),
      RangeError
    );

    const gamesOnly = matchHobbies(neutral, { budgetTier: 3, timePerSession: 3 }, hobbies, {
      categories: ["games-puzzles"],
    });
    for (const pick of [gamesOnly.bestMatch, gamesOnly.hiddenGem, gamesOnly.lowBarrier]) {
      assert.equal(pick.hobby.category, "games-puzzles");
    }
    const remainingGames = [...gamesOnly.allMatches]
      .filter((m) => m.hobby.id !== gamesOnly.bestMatch.hobby.id)
      .sort((a, b) => a.distance - b.distance);
    const top20GamesCount = Math.max(1, Math.ceil(gamesOnly.allMatches.length * 0.2));
    assert.ok(
      remainingGames.slice(0, top20GamesCount).some((m) => m.hobby.id === gamesOnly.hiddenGem.hobby.id),
      "small-category hiddenGem must stay within top 20% closest trait matches"
    );

    assert.throws(
      () => matchHobbies(profile, constraints, hobbies, { categories: ["unknown-cat" as unknown as "tech-diy"] }),
      RangeError
    );
  });

  it("respects a short session even when the next closest cheap hobby takes longer", () => {
    const { recommendations } = evaluateFromQuery("v=48,50,45,56,44&b=2&t=1")!;
    const { bestMatch, hiddenGem, lowBarrier, allMatches } = recommendations;
    const eligible = allMatches.filter(m => m !== bestMatch && m !== hiddenGem &&
      m.isLowBarrier && m.passesConstraints);
    assert.ok(eligible.length > 0);
    assert.equal(lowBarrier.distance, eligible[0]!.distance);
    assert.equal(lowBarrier.hobby.constraints.timePerSession, 1);
  });

  it("still returns distinct picks when a custom dataset lacks short sessions", () => {
    const longer = hobbies.filter(h => h.constraints.timePerSession === 2);
    const { bestMatch, hiddenGem, lowBarrier } = matchHobbies(longer[0]!.traits,
      { budgetTier: 1, timePerSession: 1 }, longer);
    assert.equal(new Set([bestMatch, hiddenGem, lowBarrier].map(m => m.hobby.id)).size, 3);
    assert.equal(lowBarrier.passesTime, false);
    assert.equal(lowBarrier.isLowBarrier, true);
  });

  it("orders equal matches by raw ID across all tiers regardless of input order", () => {
    // These pairs are distinct IDs even when a locale collator treats them as equal.
    const ids = ["cafe\u0301", "caf\u00e9", "the\u0301", "th\u00e9"];
    const base = hobbies.find(h => h.id === "disc-golf")!;
    const tied = ids.map(id => ({ ...base, id }));
    for (const list of [tied, [...tied].reverse()]) {
      const result = matchHobbies(base.traits, base.constraints, list);
      assert.deepEqual(result.allMatches.map(m => m.hobby.id), ids);
      assert.equal(result.bestMatch.hobby.id, ids[0]);
      assert.equal(result.hiddenGem.hobby.id, ids[1]);
      assert.equal(result.lowBarrier.hobby.id, ids[2]);
    }
  });

  it("breaks ties deterministically by id in the lowBarrier final fallback", () => {
    const base = hobbies[0]!;
    const sharedTraits = { activity: 3, output: 3, mastery: 3, social: 3, novelty: 3 };
    const expensive = { budgetTier: 3 as const, timePerSession: 3 as const, space: "indoor" as const };
    const subset = [
      { ...base, id: "alpha-pick", traits: { activity: 1, output: 1, mastery: 1, social: 1, novelty: 1 }, constraints: expensive, niche: false },
      { ...base, id: "beta-gem", traits: { activity: 1, output: 1, mastery: 1, social: 1, novelty: 5 }, constraints: expensive, niche: true },
      { ...base, id: "zeta-tie", traits: sharedTraits, constraints: expensive, niche: false },
      { ...base, id: "gamma-tie", traits: sharedTraits, constraints: expensive, niche: false },
    ];
    const forward = matchHobbies(subset[0]!.traits, { budgetTier: 1, timePerSession: 1 }, subset);
    const reversed = matchHobbies(subset[0]!.traits, { budgetTier: 1, timePerSession: 1 }, [...subset].reverse());
    assert.equal(forward.lowBarrier.hobby.id, "gamma-tie");
    assert.equal(reversed.lowBarrier.hobby.id, "gamma-tie");
  });

  it("applies soft penalties for over-budget hobbies without dropping them", () => {
    const artisanProfile: TraitScores = {
      activity: 1.0,
      output: 4.5,
      mastery: 5.0,
      social: 2.5,
      novelty: 4.0,
    };
    // Exact match to mechanical-keyboards (budgetTier 3), but user chose budgetTier 1
    const recs = matchHobbies(artisanProfile, { budgetTier: 1, timePerSession: 2 }, hobbies);

    // Best Match must still pass the user's reality filter (budgetTier 1, time <= 2)
    assert.equal(recs.bestMatch.passesConstraints, true);
    assert.equal(recs.bestMatch.hobby.constraints.budgetTier, 1);

    // mechanical-keyboards is NOT excluded — it stays in allMatches with a penalty
    const kb = recs.allMatches.find((m) => m.hobby.id === "mechanical-keyboards");
    assert.ok(kb);
    assert.equal(kb.distance, 0);
    assert.equal(kb.matchScore, 100);
    assert.equal(kb.passesBudget, false);
    assert.ok(kb.penalizedDistance > kb.distance);
  });

  it("always returns 3 distinct tiers honoring Best Match / Hidden Gem / Low Barrier invariants", () => {
    const testProfiles: Array<{ traits: TraitScores; budget: 1 | 2 | 3; time: 1 | 2 | 3 }> = [
      { traits: { activity: 1.2, output: 4.8, mastery: 4.6, social: 1.5, novelty: 3.0 }, budget: 2, time: 2 },
      { traits: { activity: 4.8, output: 1.5, mastery: 3.2, social: 4.5, novelty: 3.8 }, budget: 1, time: 2 },
      { traits: { activity: 1.5, output: 2.0, mastery: 1.5, social: 1.2, novelty: 1.5 }, budget: 1, time: 1 },
      { traits: { activity: 3.0, output: 3.0, mastery: 3.0, social: 3.0, novelty: 3.0 }, budget: 3, time: 3 },
      { traits: { activity: 4.9, output: 1.1, mastery: 4.2, social: 2.2, novelty: 4.7 }, budget: 3, time: 3 },
      { traits: { activity: 1.5, output: 4.5, mastery: 3.5, social: 4.8, novelty: 3.8 }, budget: 2, time: 3 },
    ];

    for (const profile of testProfiles) {
      const recs = matchHobbies(
        profile.traits,
        { budgetTier: profile.budget, timePerSession: profile.time },
        hobbies
      );

      const ids = new Set([
        recs.bestMatch.hobby.id,
        recs.hiddenGem.hobby.id,
        recs.lowBarrier.hobby.id,
      ]);
      assert.equal(ids.size, 3, "3 recommendation tiers must be distinct hobbies");
      assert.equal(recs.bestMatch.passesConstraints, true);
      assert.equal(recs.lowBarrier.hobby.constraints.budgetTier, 1);
      assert.equal(recs.lowBarrier.passesConstraints, true);
      assert.ok(recs.lowBarrier.hobby.constraints.timePerSession <= 2);

      // Verify Hidden Gem comes from the top 20% closest trait matches (excluding bestMatch)
      const remainingByDist = [...recs.allMatches]
        .filter((m) => m.hobby.id !== recs.bestMatch.hobby.id)
        .sort((a, b) => a.distance - b.distance);
      const top20Size = Math.max(1, Math.ceil(hobbies.length * 0.2));
      const top20Ids = new Set(remainingByDist.slice(0, top20Size).map((m) => m.hobby.id));
      assert.ok(
        top20Ids.has(recs.hiddenGem.hobby.id),
        `hiddenGem "${recs.hiddenGem.hobby.id}" should be within top 20% closest matches`
      );
    }
  });
});

describe("persona engine", () => {
  it("breaks persona ties by raw ID even for equivalent Unicode spellings", () => {
    const base = personas[0]!;
    const tied = ["caf\u00e9", "cafe\u0301"].map(id => ({ ...base, id }));
    assert.equal(matchPersona(base.prototype, tied).persona.id, "cafe\u0301");
  });

  it("matches every persona's exact prototype back to itself with 100% similarity", () => {
    for (const p of personas) {
      const match = matchPersona(p.prototype, personas);
      assert.equal(match.persona.id, p.id);
      assert.equal(match.distance, 0);
      assert.equal(match.similarity, 100);
      assert.equal(match.topTraits.length, 5);
    }
  });

  it("reaches all 10 personas across valid quiz answer combinations", () => {
    const traitQuestions = questions.filter((q) => q.type === "trait");
    const reached = new Set<string>();

    // Greedy coordinate search: for each persona, pick per-question option best aligned with its prototype
    for (const target of personas) {
      const answers: Record<string, string> = { q11: "tier2", q12: "time2" };
      for (const q of traitQuestions) {
        let bestOpt = q.options[0]!;
        let bestAlignment = -Infinity;
        for (const opt of q.options) {
          let alignment = 0;
          for (const axis of TRAIT_AXES) {
            const w = opt.weights[axis] ?? 0;
            alignment += w * (target.prototype[axis] - 3);
          }
          if (alignment > bestAlignment) {
            bestAlignment = alignment;
            bestOpt = opt;
          }
        }
        answers[q.id] = bestOpt.id;
      }
      const evaluation = evaluateQuiz(answers);
      reached.add(evaluation.persona.persona.id);
    }

    // Also sample deterministic pseudo-random quiz completions
    let seed = 42;
    const nextRand = (): number => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = 0; i < 400; i += 1) {
      const answers: Record<string, string> = {};
      for (const q of questions) {
        const pick = q.options[Math.floor(nextRand() * q.options.length)]!;
        answers[q.id] = pick.id;
      }
      const evaluation = evaluateQuiz(answers);
      reached.add(evaluation.persona.persona.id);
    }

    assert.equal(
      reached.size,
      personas.length,
      `expected all ${personas.length} personas to be reachable; reached ${reached.size}: ${[...reached].join(", ")}`
    );
  });
});

describe("URL share codec & brog.app integration", () => {
  it("matches the restored persona, ranking and percentages at rounding boundaries", () => {
    const answers = {
      q1: "a", q2: "d", q3: "a", q4: "b", q5: "d",
      q6: "a", q7: "b", q8: "a", q9: "d", q10: "d",
      q11: "tier2", q12: "time1",
    };
    const score = scoreAnswers(answers, questions);
    const first = evaluateQuiz(answers, { lang: "ko-KR" });
    assert.equal(first.score.answeredCount, questions.length);
    assert.deepEqual(first.score.raw, score.raw);
    assert.deepEqual(score.traits, first.score.traits);
    assert.deepEqual(matchPersona(score.traits, personas), first.persona);
    assert.deepEqual(matchHobbies(score.traits, score.constraints, hobbies), first.recommendations);
    assert.equal(first.shareParams, "v=57,62,50,67,59&b=2&t=1&lang=ko");
    for (const result of [first, evaluateFromTraits(score.traits, score.constraints)]) {
      const restored = evaluateFromQuery(result.shareParams);
      assert.ok(restored);
      assert.deepEqual(restored.score.traits, result.score.traits);
      assert.deepEqual(restored.persona, result.persona);
      assert.deepEqual(restored.recommendations, result.recommendations);
      assert.equal(restored.shareParams, result.shareParams);
    }
  });

  it("uses the resolved language consistently in the result and the next link", () => {
    const query = "v=42,85,70,30,65&b=1&t=2";
    const override = evaluateFromQuery(query + "&lang=en", { lang: "ko-KR" });
    assert.equal(override?.lang, "ko");
    assert.equal(override?.shareParams, query + "&lang=ko");
    assert.equal(evaluateFromQuery(query + "&lang=constructor")?.lang, "en");
    assert.equal(evaluateFromQuery(query)?.shareParams, query);
  });

  it("offers a search fallback and only renders configured destinations", () => {
    for (const hobby of hobbies) {
      const links = buildBrogLinks(hobby);
      assert.ok(links.tag.length <= 20);
      const expected = links.isSearch
        ? "/search?q=" + encodeURIComponent(hobby.brog.searchQuery ?? hobby.name.en)
        : "/tag/" + links.tag;
      assert.equal(links.guideUrl, "https://brog.app" + expected);
      assert.equal(links.showGuide, !links.isSearch || hobby.brog.searchQuery !== null);
      assert.equal(buildBrogLinks(hobby, "https://preview.example/").guideUrl,
        "https://preview.example" + expected);
      assert.equal(links.troubleshootingUrl, hobby.brog.troubleshootingUrl);
      assert.equal(links.gearUrl, hobby.brog.starterGear?.find(g => g.url)?.url);
    }
    const hobby = hobbies.find(h => h.id === "freediving-snorkeling")!;
    assert.equal(buildBrogLinks(hobby).showGuide, false);
    assert.equal(buildBrogLinks(hobby, undefined, true).showGuide, true);
    assert.equal(buildBrogLinks(hobby, undefined, true).guideUrl, "https://brog.app/tag/freediving");
  });

  it("uses the configured search term for both static and live search fallbacks", () => {
    const hobby = hobbies.find(h => h.id === "balcony-gardening")!;
    for (const hasPosts of [undefined, false]) {
      const links = buildBrogLinks(hobby, "https://preview.example/", hasPosts);
      assert.equal(links.guideUrl, "https://preview.example/search?q=gardening");
      assert.ok(links.showGuide && links.isSearch);
    }
    const custom = { ...hobby, brog: { ...hobby.brog, searchQuery: "plants & herbs" } };
    assert.equal(buildBrogLinks(custom, undefined, false).guideUrl,
      "https://brog.app/search?q=plants%20%26%20herbs");
    assert.equal(buildBrogLinks(hobby, undefined, true).guideUrl,
      "https://brog.app/tag/balcony-gardening");
  });

  it("uses the English name for blank static and live searches without hiding the guide", () => {
    const hobby = hobbies.find(h => h.id === "balcony-gardening")!;
    for (const searchQuery of ["", "  \t "]) {
      const blank = { ...hobby, brog: { ...hobby.brog, searchQuery } };
      for (const hasPosts of [undefined, false]) {
        const links = buildBrogLinks(blank, "https://preview.example/", hasPosts);
        assert.equal(links.guideUrl, "https://preview.example/search?q=Balcony%20Herb%20Gardening");
        assert.ok(links.isSearch && links.showGuide);
      }
      assert.equal(buildBrogLinks(blank, undefined, true).guideUrl,
        "https://brog.app/tag/balcony-gardening");
    }
  });

  it("round-trips shareable query parameters cleanly without login", () => {
    const encoded = encodeResultParams(
      { activity: 42, output: 85, mastery: 70, social: 30, novelty: 65 },
      { budgetTier: 1, timePerSession: 2 },
      { lang: "ko" }
    );
    assert.equal(encoded, "v=42,85,70,30,65&b=1&t=2&lang=ko");

    const fromFullUrl = evaluateFromQuery(
      `https://brog.app/quiz/result?${encoded}`
    );
    assert.ok(fromFullUrl);
    assert.equal(fromFullUrl.lang, "ko");
    assert.deepEqual(fromFullUrl.score.normalized, {
      activity: 42,
      output: 85,
      mastery: 70,
      social: 30,
      novelty: 65,
    });
    assert.deepEqual(fromFullUrl.score.constraints, {
      budgetTier: 1,
      timePerSession: 2,
    });
    assert.equal(fromFullUrl.shareParams, encoded);
  });

  it("rejects corrupt or out-of-range query parameters", () => {
    assert.equal(decodeResultParams(""), null);
    assert.equal(decodeResultParams("v=42,85,70,30"), null);
    assert.equal(decodeResultParams("v=42,85,105,30,65&b=1&t=2"), null);
    assert.equal(decodeResultParams("v=42,85,-5,30,65&b=1&t=2"), null);
    assert.equal(decodeResultParams("v=42,85,70,30,65&b=9&t=2"), null);
    assert.equal(decodeResultParams("v=42,85,70,30,65&b=1&t=0"), null);
    assert.equal(evaluateFromQuery("v=invalid"), null);
  });

  it("hydrates brog.app recommendations with live external content", () => {
    const evalResult = evaluateFromTraits(
      { activity: 4.5, output: 2.0, mastery: 3.5, social: 3.5, novelty: 4.0 },
      { budgetTier: 1, timePerSession: 2 }
    );
    assert.equal(evalResult.recommendations.bestMatch.hobby.id, "disc-golf");

    const links = buildBrogLinks(evalResult.recommendations.bestMatch.hobby);
    assert.equal(links.tag, "disc-golf");
    assert.equal(links.guideUrl, "https://brog.app/tag/disc-golf");
    assert.equal(links.troubleshootingUrl, undefined);
    assert.equal(links.gearUrl, undefined);

    const hydrated = hydrateBrogRecommendations(evalResult.recommendations, {
      hasTagPosts: () => false,
      contentResolver: (tag) => ({
        guides: [{ title: `Complete ${tag} Guide`, url: `https://brog.app/guides/${tag}` }],
      }),
    });
    assert.equal(hydrated.bestMatch.brogLinks.isSearch, true);
    assert.equal(hydrated.bestMatch.brogLinks.guideUrl, "https://brog.app/search?q=Disc%20Golf");
    assert.equal(
      hydrated.bestMatch.externalContent?.guides?.[0]?.title,
      "Complete disc-golf Guide"
    );
    assert.equal(
      getLocalizedText(evalResult.recommendations.bestMatch.hobby.name, "ko"),
      "디스크골프"
    );
    assert.equal(
      getLocalizedText(evalResult.recommendations.bestMatch.hobby.name, "ja"),
      "ディスクゴルフ"
    );
    assert.equal(
      getLocalizedText(evalResult.recommendations.bestMatch.hobby.name, "zh-CN"),
      "飞盘高尔夫"
    );
    assert.equal(
      getLocalizedText(evalResult.recommendations.bestMatch.hobby.name, "sv"),
      "Disc Golf"
    );
    for (const protoKey of ["constructor", "toString", "__proto__", "valueOf"]) {
      assert.equal(
        getLocalizedText(evalResult.recommendations.bestMatch.hobby.name, protoKey),
        "Disc Golf"
      );
    }

    const customSearchHobby = {
      ...evalResult.recommendations.bestMatch.hobby,
      brog: {
        ...evalResult.recommendations.bestMatch.hobby.brog,
        guideUrl: "https://staging.brog.app/search?q=Disc%20Golf",
      },
    };
    assert.equal(buildBrogLinks(customSearchHobby, "https://staging.brog.app").isSearch, true);
  });
});

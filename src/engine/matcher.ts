import {
  TRAIT_AXES,
  type Hobby,
  type HobbyMatch,
  type MatchOptions,
  type TieredRecommendations,
  type TraitScores,
  type UserConstraints,
} from "../types.js";

const DEFAULT_BUDGET_PENALTY = 0.55;
const DEFAULT_TIME_PENALTY = 0.35;
const DEFAULT_HIDDEN_GEM_TOP_FRACTION = 0.2;
const MAX_AXIS_DELTA = 4; // 5.0 - 1.0

// Shared results must use the same ID order across browser and server locales.
function compareHobbyIds(a: HobbyMatch, b: HobbyMatch): number {
  const left = a.hobby.id;
  const right = b.hobby.id;
  return left < right ? -1 : left > right ? 1 : 0;
}

function round4(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError("Match distance or score overflowed.");
  if (Math.abs(value) >= Number.MAX_SAFE_INTEGER) return value;
  return Math.round(value * 10000) / 10000;
}

function resolveAxisWeight(
  axis: (typeof TRAIT_AXES)[number],
  axisWeights?: Partial<TraitScores>
): number {
  const weight = axisWeights?.[axis] ?? 1;
  if (!Number.isFinite(weight) || weight < 0) {
    throw new RangeError(
      `axisWeights.${axis} must be a non-negative finite number (received ${String(weight)}).`
    );
  }
  return weight;
}

/**
 * Computes weighted Euclidean distance between two 5-axis trait vectors.
 * With default weights (all 1), d(U, H) = sqrt(sum((U_i - H_i)^2)).
 */
export function weightedEuclideanDistance(
  userTraits: TraitScores,
  hobbyTraits: TraitScores,
  axisWeights?: Partial<TraitScores>
): number {
  let sumSq = 0;
  let hasPositiveWeight = false;
  for (const axis of TRAIT_AXES) {
    const weight = resolveAxisWeight(axis, axisWeights);
    if (weight > 0) hasPositiveWeight = true;
    if (!Number.isFinite(userTraits[axis]) || !Number.isFinite(hobbyTraits[axis])) {
      throw new RangeError(`Trait "${axis}" must be finite in both vectors.`);
    }
    const diff = userTraits[axis] - hobbyTraits[axis];
    sumSq += weight * diff * diff;
  }
  if (!hasPositiveWeight) throw new RangeError("At least one axis weight must be positive.");
  if (!Number.isFinite(sumSq)) throw new RangeError("Weighted distance overflowed.");
  return Math.sqrt(sumSq);
}

/**
 * Computes maximum possible weighted Euclidean distance across the [1, 5]^5 cube.
 */
export function maxEuclideanDistance(axisWeights?: Partial<TraitScores>): number {
  let sumSq = 0;
  for (const axis of TRAIT_AXES) {
    const weight = resolveAxisWeight(axis, axisWeights);
    sumSq += weight * MAX_AXIS_DELTA * MAX_AXIS_DELTA;
  }
  if (sumSq === 0) throw new RangeError("At least one axis weight must be positive.");
  if (!Number.isFinite(sumSq)) throw new RangeError("Axis weights are too large.");
  return Math.sqrt(sumSq);
}

/**
 * Converts a distance into a 0 - 100 intuitive match percentage:
 * max(0, 100 - (d / d_max) * 100).
 */
export function distanceToMatchScore(distance: number, maxDistance: number): number {
  if (!Number.isFinite(distance) || !Number.isFinite(maxDistance) || maxDistance <= 0) {
    throw new RangeError("Distances must be finite and maxDistance must be positive.");
  }
  const rawPct = 100 - (distance / maxDistance) * 100;
  return Math.round(Math.max(0, Math.min(100, rawPct)));
}

/**
 * Ranks all hobbies against a user's 5-axis trait profile and reality constraints,
 * and extracts the 3 distinct recommendation tiers:
 * 1. Best Match: Shortest trait distance among hobbies passing reality filters.
 * 2. Hidden Gem: Within top 20% trait matches, favoring high novelty / niche hobbies.
 * 3. Low Barrier: Prefer affordable, short activities within the user's time limit.
 */
export function matchHobbies(
  userTraits: TraitScores,
  constraints: UserConstraints,
  hobbies: readonly Hobby[],
  options: MatchOptions = {}
): TieredRecommendations {
  if (hobbies.length < 3) {
    throw new Error(
      `matchHobbies requires at least 3 hobbies to generate 3-tier recommendations (received ${hobbies.length}).`
    );
  }
  const ids = new Set<string>();
  for (const { id } of hobbies) {
    if (typeof id !== "string" || !id.trim() || ids.has(id)) {
      throw new RangeError("Hobbies must have unique, non-empty IDs.");
    }
    ids.add(id);
  }

  const budgetPenalty = options.budgetPenaltyPerTier ?? DEFAULT_BUDGET_PENALTY;
  const timePenalty = options.timePenaltyPerTier ?? DEFAULT_TIME_PENALTY;
  const hiddenGemFraction =
    options.hiddenGemTopFraction ?? DEFAULT_HIDDEN_GEM_TOP_FRACTION;
  if (!Number.isFinite(budgetPenalty) || budgetPenalty < 0) {
    throw new RangeError(
      `budgetPenaltyPerTier must be a non-negative finite number (received ${String(budgetPenalty)}).`
    );
  }
  if (!Number.isFinite(timePenalty) || timePenalty < 0) {
    throw new RangeError(
      `timePenaltyPerTier must be a non-negative finite number (received ${String(timePenalty)}).`
    );
  }
  if (!Number.isFinite(hiddenGemFraction) || hiddenGemFraction <= 0 || hiddenGemFraction > 1) {
    throw new RangeError(
      `hiddenGemTopFraction must be in (0, 1] (received ${String(hiddenGemFraction)}).`
    );
  }
  const dMax = maxEuclideanDistance(options.axisWeights);

  const scored: HobbyMatch[] = hobbies.map((hobby) => {
    const distance = weightedEuclideanDistance(
      userTraits,
      hobby.traits,
      options.axisWeights
    );

    const budgetExcess = Math.max(
      0,
      hobby.constraints.budgetTier - constraints.budgetTier
    );
    const timeExcess = Math.max(
      0,
      hobby.constraints.timePerSession - constraints.timePerSession
    );

    const penalizedDistance =
      distance + budgetExcess * budgetPenalty + timeExcess * timePenalty;

    const passesBudget = budgetExcess === 0;
    const passesTime = timeExcess === 0;
    const passesConstraints = passesBudget && passesTime;
    const isLowBarrier =
      hobby.constraints.budgetTier === 1 &&
      hobby.constraints.timePerSession <= 2;

    const noveltyBoost = (hobby.traits.novelty - 1) * 0.65;
    const nicheBoost = hobby.niche ? 1.5 : 0;
    const hiddenGemScore = round4(
      nicheBoost + noveltyBoost - penalizedDistance * 0.35
    );

    return {
      hobby,
      distance: round4(distance),
      penalizedDistance: round4(penalizedDistance),
      matchScore: distanceToMatchScore(distance, dMax),
      passesBudget,
      passesTime,
      passesConstraints,
      isLowBarrier,
      hiddenGemScore,
    };
  });

  // Soft-filtered overall ranking: hobbies within constraints rise naturally,
  // while extraordinary trait fits above budget are penalized rather than dropped.
  const allMatches = [...scored].sort((a, b) => {
    if (a.penalizedDistance !== b.penalizedDistance) {
      return a.penalizedDistance - b.penalizedDistance;
    }
    if (a.distance !== b.distance) {
      return a.distance - b.distance;
    }
    return compareHobbyIds(a, b);
  });

  // 1. Best Match: shortest trait distance among hobbies passing reality filters.
  //    Falls back to soft-filtered #1 if no hobby strictly passes constraints.
  const constrainedPool = scored
    .filter((item) => item.passesConstraints)
    .sort((a, b) => {
      if (a.distance !== b.distance) {
        return a.distance - b.distance;
      }
      return compareHobbyIds(a, b);
    });

  const bestMatch = constrainedPool[0] ?? allMatches[0]!;

  // 2. Hidden Gem: from top 20% closest trait matches (excluding Best Match),
  //    pick the highest novelty / niche gem.
  const remainingAfterBest = scored
    .filter((item) => item.hobby.id !== bestMatch.hobby.id)
    .sort((a, b) => {
      if (a.distance !== b.distance) {
        return a.distance - b.distance;
      }
      return compareHobbyIds(a, b);
    });

  const topPoolSize = Math.min(
    remainingAfterBest.length,
    Math.max(4, Math.ceil(hobbies.length * hiddenGemFraction))
  );
  const hiddenGemPool = remainingAfterBest.slice(0, topPoolSize);

  const hiddenGem = [...hiddenGemPool].sort((a, b) => {
    if (b.hiddenGemScore !== a.hiddenGemScore) {
      return b.hiddenGemScore - a.hiddenGemScore;
    }
    if (a.distance !== b.distance) {
      return a.distance - b.distance;
    }
    return compareHobbyIds(a, b);
  })[0]!;

  // Keep all three picks distinct. Custom datasets may lack a feasible third pick.
  const remainingAfterHidden = scored.filter(
    (item) =>
      item.hobby.id !== bestMatch.hobby.id &&
      item.hobby.id !== hiddenGem.hobby.id
  );

  const lowBarrierPool = remainingAfterHidden
    .filter((item) => item.isLowBarrier)
    .sort((a, b) => {
      if (a.distance !== b.distance) {
        return a.distance - b.distance;
      }
      if (
        a.hobby.constraints.timePerSession !== b.hobby.constraints.timePerSession
      ) {
        return (
          a.hobby.constraints.timePerSession - b.hobby.constraints.timePerSession
        );
      }
      return compareHobbyIds(a, b);
    });

  const lowBarrier =
    lowBarrierPool.find((item) => item.passesConstraints) ??
    lowBarrierPool[0] ??
    [...remainingAfterHidden].sort((a, b) => {
      if (a.hobby.constraints.budgetTier !== b.hobby.constraints.budgetTier) {
        return a.hobby.constraints.budgetTier - b.hobby.constraints.budgetTier;
      }
      if (
        a.hobby.constraints.timePerSession !== b.hobby.constraints.timePerSession
      ) {
        return (
          a.hobby.constraints.timePerSession - b.hobby.constraints.timePerSession
        );
      }
      if (a.distance !== b.distance) {
        return a.distance - b.distance;
      }
      return compareHobbyIds(a, b);
    })[0]!;

  return {
    bestMatch,
    hiddenGem,
    lowBarrier,
    allMatches,
  };
}

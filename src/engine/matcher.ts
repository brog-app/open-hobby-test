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

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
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
  for (const axis of TRAIT_AXES) {
    const weight = axisWeights?.[axis] ?? 1;
    const diff = userTraits[axis] - hobbyTraits[axis];
    sumSq += weight * diff * diff;
  }
  return Math.sqrt(sumSq);
}

/**
 * Computes maximum possible weighted Euclidean distance across the [1, 5]^5 cube.
 */
export function maxEuclideanDistance(axisWeights?: Partial<TraitScores>): number {
  let sumSq = 0;
  for (const axis of TRAIT_AXES) {
    const weight = axisWeights?.[axis] ?? 1;
    sumSq += weight * MAX_AXIS_DELTA * MAX_AXIS_DELTA;
  }
  return Math.sqrt(sumSq);
}

/**
 * Converts a distance into a 0 - 100 intuitive match percentage:
 * max(0, 100 - (d / d_max) * 100).
 */
export function distanceToMatchScore(distance: number, maxDistance: number): number {
  if (maxDistance <= 0) {
    return 100;
  }
  const rawPct = 100 - (distance / maxDistance) * 100;
  return Math.round(Math.max(0, Math.min(100, rawPct)));
}

/**
 * Ranks all hobbies against a user's 5-axis trait profile and reality constraints,
 * and extracts the 3 distinct recommendation tiers:
 * 1. Best Match: Shortest trait distance among hobbies passing reality filters.
 * 2. Hidden Gem: Within top 20% trait matches, favoring high novelty / niche hobbies.
 * 3. Low Barrier: Best trait match with budgetTier === 1 AND timePerSession <= 2.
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

  const budgetPenalty = options.budgetPenaltyPerTier ?? DEFAULT_BUDGET_PENALTY;
  const timePenalty = options.timePenaltyPerTier ?? DEFAULT_TIME_PENALTY;
  const hiddenGemFraction =
    options.hiddenGemTopFraction ?? DEFAULT_HIDDEN_GEM_TOP_FRACTION;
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
    return a.hobby.id.localeCompare(b.hobby.id);
  });

  // 1. Best Match: shortest trait distance among hobbies passing reality filters.
  //    Falls back to soft-filtered #1 if no hobby strictly passes constraints.
  const constrainedPool = scored
    .filter((item) => item.passesConstraints)
    .sort((a, b) => {
      if (a.distance !== b.distance) {
        return a.distance - b.distance;
      }
      return a.hobby.id.localeCompare(b.hobby.id);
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
      return a.hobby.id.localeCompare(b.hobby.id);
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
    return a.hobby.id.localeCompare(b.hobby.id);
  })[0]!;

  // 3. Low Barrier: budgetTier === 1 AND timePerSession <= 2 with highest match score
  //    (excluding Best Match and Hidden Gem).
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
      return a.hobby.id.localeCompare(b.hobby.id);
    });

  const lowBarrier =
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
      return a.distance - b.distance;
    })[0]!;

  return {
    bestMatch,
    hiddenGem,
    lowBarrier,
    allMatches,
  };
}

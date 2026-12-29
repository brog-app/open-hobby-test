import {
  TRAIT_AXES,
  type AxisBound,
  type BudgetTier,
  type NormalizedTraitScores,
  type Question,
  type QuizAnswers,
  type ScoreResult,
  type TimePerSession,
  type TraitAxis,
  type TraitScores,
  type UserConstraints,
} from "../types.js";

const DEFAULT_CONSTRAINTS: UserConstraints = {
  budgetTier: 2,
  timePerSession: 2,
};

function clamp(value: number, min: number, max: number, fallback = min): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Computes exact theoretical min and max raw scores per trait axis
 * from the active question list so normalization adapts automatically
 * when contributors edit or add questions.
 */
export function computeAxisBounds(
  questions: readonly Question[]
): Record<TraitAxis, AxisBound> {
  const bounds: Record<TraitAxis, AxisBound> = {
    activity: { min: 0, max: 0 },
    output: { min: 0, max: 0 },
    mastery: { min: 0, max: 0 },
    social: { min: 0, max: 0 },
    novelty: { min: 0, max: 0 },
  };

  for (const question of questions) {
    if (question.type !== "trait" || question.options.length === 0) {
      continue;
    }

    for (const axis of TRAIT_AXES) {
      let qMin = Infinity;
      let qMax = -Infinity;

      for (const option of question.options) {
        const w = option.weights[axis] ?? 0;
        if (w < qMin) qMin = w;
        if (w > qMax) qMax = w;
      }

      bounds[axis].min += qMin;
      bounds[axis].max += qMax;
    }
  }

  return bounds;
}

/**
 * Maps a raw sum within [min, max] onto the 1.0 - 5.0 trait scale.
 */
export function scaleRawToTrait(raw: number, min: number, max: number): number {
  if (max <= min || !Number.isFinite(raw)) {
    return 3.0;
  }
  const ratio = clamp((raw - min) / (max - min), 0, 1, 0.5);
  return round2(1 + ratio * 4);
}

/**
 * Converts a 1.0 - 5.0 trait vector into 0 - 100 integer scores.
 */
export function toNormalized100(traits: TraitScores): NormalizedTraitScores {
  return {
    activity: Math.round(clamp(((traits.activity - 1) / 4) * 100, 0, 100, 50)),
    output: Math.round(clamp(((traits.output - 1) / 4) * 100, 0, 100, 50)),
    mastery: Math.round(clamp(((traits.mastery - 1) / 4) * 100, 0, 100, 50)),
    social: Math.round(clamp(((traits.social - 1) / 4) * 100, 0, 100, 50)),
    novelty: Math.round(clamp(((traits.novelty - 1) / 4) * 100, 0, 100, 50)),
  };
}

/**
 * Converts a 0 - 100 normalized vector back onto the 1.0 - 5.0 trait scale.
 */
export function fromNormalized100(
  normalized: NormalizedTraitScores
): TraitScores {
  return {
    activity: round2(1 + (clamp(normalized.activity, 0, 100, 50) / 100) * 4),
    output: round2(1 + (clamp(normalized.output, 0, 100, 50) / 100) * 4),
    mastery: round2(1 + (clamp(normalized.mastery, 0, 100, 50) / 100) * 4),
    social: round2(1 + (clamp(normalized.social, 0, 100, 50) / 100) * 4),
    novelty: round2(1 + (clamp(normalized.novelty, 0, 100, 50) / 100) * 4),
  };
}

/**
 * Scores a map of quiz answers ({ [questionId]: optionId }) into:
 * - 1.0 - 5.0 trait vector
 * - 0 - 100 normalized scores
 * - reality constraints (budgetTier, timePerSession)
 */
export function scoreAnswers(
  answers: QuizAnswers,
  questions: readonly Question[]
): ScoreResult {
  const bounds = computeAxisBounds(questions);
  const raw: TraitScores = {
    activity: 0,
    output: 0,
    mastery: 0,
    social: 0,
    novelty: 0,
  };

  let budgetTier: BudgetTier = DEFAULT_CONSTRAINTS.budgetTier;
  let timePerSession: TimePerSession = DEFAULT_CONSTRAINTS.timePerSession;
  let answeredCount = 0;

  for (const question of questions) {
    const selectedId = answers[question.id];
    if (!selectedId) {
      continue;
    }

    if (question.type === "trait") {
      const option = question.options.find((opt) => opt.id === selectedId);
      if (!option) {
        continue;
      }
      answeredCount += 1;
      for (const axis of TRAIT_AXES) {
        const weight = option.weights[axis];
        if (typeof weight === "number" && Number.isFinite(weight)) {
          raw[axis] += weight;
        }
      }
    } else {
      const option = question.options.find((opt) => opt.id === selectedId);
      if (!option) {
        continue;
      }
      answeredCount += 1;
      if (question.filterField === "budgetTier") {
        budgetTier = option.value;
      } else if (question.filterField === "timePerSession") {
        timePerSession = option.value;
      }
    }
  }

  const scaled: TraitScores = {
    activity: scaleRawToTrait(raw.activity, bounds.activity.min, bounds.activity.max),
    output: scaleRawToTrait(raw.output, bounds.output.min, bounds.output.max),
    mastery: scaleRawToTrait(raw.mastery, bounds.mastery.min, bounds.mastery.max),
    social: scaleRawToTrait(raw.social, bounds.social.min, bounds.social.max),
    novelty: scaleRawToTrait(raw.novelty, bounds.novelty.min, bounds.novelty.max),
  };

  const normalized = toNormalized100(scaled);
  // Quantize traits onto the same integer-percent grid encoded in shareable URLs
  // so low-level scoreAnswers + matchHobbies matches evaluateQuiz & evaluateFromQuery.
  const traits = fromNormalized100(normalized);

  return {
    traits,
    normalized,
    raw,
    bounds,
    constraints: {
      budgetTier,
      timePerSession,
    },
    answeredCount,
  };
}

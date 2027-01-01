import {
  hobbies as defaultHobbies,
  locales as defaultLocales,
  personas as defaultPersonas,
  questions as defaultQuestions,
} from "./data.generated.js";
import { matchHobbies } from "./engine/matcher.js";
import { matchPersona } from "./engine/persona.js";
import { fromNormalized100, scoreAnswers, toNormalized100 } from "./engine/scorer.js";
import { decodeResultParams, encodeResultParams } from "./engine/url.js";
import {
  HOBBY_CATEGORIES,
  SUPPORTED_LOCALES,
  TRAIT_AXES,
  type EvaluateOptions,
  type Hobby,
  type HobbyCategory,
  type LocaleDictionary,
  type QuizAnswers,
  type QuizEvaluation,
  type ScoreResult,
  type TraitScores,
  type UserConstraints,
} from "./types.js";

export * from "./types.js";
export * from "./engine/scorer.js";
export * from "./engine/matcher.js";
export * from "./engine/persona.js";
export * from "./engine/url.js";
export * from "./engine/brog.js";

export const hobbies = defaultHobbies;
export const questions = defaultQuestions;
export const personas = defaultPersonas;
export const locales = defaultLocales;

/**
 * Filters a hobby list by canonical category.
 */
export function getHobbiesByCategory(
  category: HobbyCategory,
  hobbyList: readonly Hobby[] = defaultHobbies
): readonly Hobby[] {
  return hobbyList.filter((hobby) => hobby.category === category);
}

/**
 * Returns the number of hobbies per canonical category.
 */
export function getCategoryCounts(
  hobbyList: readonly Hobby[] = defaultHobbies
): Record<HobbyCategory, number> {
  const counts = Object.fromEntries(
    HOBBY_CATEGORIES.map((cat) => [cat, 0])
  ) as Record<HobbyCategory, number>;
  for (const hobby of hobbyList) {
    if (hobby.category && Object.hasOwn(counts, hobby.category)) {
      counts[hobby.category] += 1;
    }
  }
  return counts;
}

/**
 * Normalizes a BCP-47 language tag (e.g. "zh-CN", "pt-BR", "ja-JP") into a
 * supported bundled locale code, falling back to "en".
 */
export function resolveSupportedLocale(lang: string = "en"): string {
  const normalized = lang.trim().toLowerCase();
  if (!normalized) {
    return "en";
  }
  if (Object.hasOwn(defaultLocales, normalized)) {
    return normalized;
  }
  const base = normalized.split(/[-_]/)[0];
  if (base && Object.hasOwn(defaultLocales, base)) {
    return base;
  }
  return "en";
}

/**
 * Returns metadata for all bundled UI locales in canonical display order.
 */
export function getSupportedLocales(): ReadonlyArray<{
  code: string;
  label: string;
}> {
  const orderedCodes: string[] = [];
  for (const code of SUPPORTED_LOCALES) {
    if (defaultLocales[code]) {
      orderedCodes.push(code);
    }
  }
  for (const code of Object.keys(defaultLocales).sort()) {
    if (!orderedCodes.includes(code)) {
      orderedCodes.push(code);
    }
  }
  return orderedCodes.map((code) => ({
    code,
    label: defaultLocales[code]!.meta.label,
  }));
}

/**
 * Returns the UI locale dictionary for the given language code, falling back to "en".
 */
export function getLocale(lang: string = "en"): LocaleDictionary {
  const resolved = resolveSupportedLocale(lang);
  return defaultLocales[resolved] ?? defaultLocales.en!;
}

/**
 * Evaluates raw quiz answers end-to-end:
 * answers -> 5-axis scores -> persona -> 3-tier recommendations -> shareable query params.
 */
export function evaluateQuiz(
  answers: QuizAnswers,
  options: EvaluateOptions = {}
): QuizEvaluation {
  return evaluateScore(scoreAnswers(answers, options.questions ?? defaultQuestions), options);
}

function evaluateScore(score: ScoreResult, options: EvaluateOptions): QuizEvaluation {
  const { traits } = score;
  return {
    score,
    persona: matchPersona(traits, options.personas ?? defaultPersonas),
    recommendations: matchHobbies(
      traits, score.constraints, options.hobbies ?? defaultHobbies, options
    ),
    shareParams: encodeResultParams(score.normalized, score.constraints, {
      lang: options.lang === undefined ? undefined : resolveSupportedLocale(options.lang),
    }),
  };
}

/**
 * Evaluates directly from a 1.0 - 5.0 trait vector and constraints
 * (useful for programmatic usage or reconstructed result pages).
 */
export function evaluateFromTraits(
  traits: TraitScores,
  constraints: UserConstraints,
  options: EvaluateOptions = {}
): QuizEvaluation {
  for (const axis of TRAIT_AXES) {
    if (!Number.isFinite(traits[axis])) throw new RangeError(`Trait "${axis}" must be finite.`);
  }
  if (constraints.budgetTier !== 1 && constraints.budgetTier !== 2 && constraints.budgetTier !== 3) {
    throw new RangeError(`constraints.budgetTier must be 1, 2, or 3 (received ${String(constraints.budgetTier)}).`);
  }
  if (
    constraints.timePerSession !== 1 &&
    constraints.timePerSession !== 2 &&
    constraints.timePerSession !== 3
  ) {
    throw new RangeError(
      `constraints.timePerSession must be 1, 2, or 3 (received ${String(constraints.timePerSession)}).`
    );
  }
  const normalized = toNormalized100(traits);
  return evaluateScore(
    {
      traits: fromNormalized100(normalized),
      normalized,
      raw: traits,
      bounds: {
        activity: { min: 1, max: 5 },
        output: { min: 1, max: 5 },
        mastery: { min: 1, max: 5 },
        social: { min: 1, max: 5 },
        novelty: { min: 1, max: 5 },
      },
      constraints,
      answeredCount: 0,
    },
    options
  );
}

/**
 * Reconstructs a full stateless quiz evaluation directly from a shared result URL
 * or query string (e.g. "?v=42,85,70,30,65&b=1&t=2"). Returns null if invalid.
 */
export function evaluateFromQuery(
  queryOrUrl: string | URLSearchParams,
  options: EvaluateOptions = {}
): (QuizEvaluation & { lang?: string }) | null {
  const decoded = decodeResultParams(queryOrUrl);
  if (!decoded) {
    return null;
  }

  const requested = options.lang ?? decoded.lang;
  const lang = requested === undefined ? undefined : resolveSupportedLocale(requested);
  const evaluation = evaluateFromTraits(decoded.traits, decoded.constraints, {
    ...options,
    lang,
  });

  return {
    ...evaluation,
    ...(lang ? { lang } : {}),
  };
}

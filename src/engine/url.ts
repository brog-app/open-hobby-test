import {
  TRAIT_AXES,
  type BudgetTier,
  type DecodedResultParams,
  type NormalizedTraitScores,
  type TimePerSession,
  type UserConstraints,
} from "../types.js";
import { fromNormalized100 } from "./scorer.js";

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return Math.round((min + max) / 2);
  }
  return Math.round(Math.min(max, Math.max(min, value)));
}

function parseTier(raw: string | null): 1 | 2 | 3 | null {
  if (raw === "1") return 1;
  if (raw === "2") return 2;
  if (raw === "3") return 3;
  return null;
}

function assertValidTier(value: unknown, label: string): void {
  if (value !== 1 && value !== 2 && value !== 3) {
    throw new RangeError(`${label} must be 1, 2, or 3 (received ${String(value)}).`);
  }
}

/**
 * Encodes a user's normalized 0-100 profile and reality constraints into
 * a compact, stateless shareable query string:
 * e.g. "v=42,85,70,30,65&b=1&t=2"
 */
export function encodeResultParams(
  normalized: NormalizedTraitScores,
  constraints: UserConstraints,
  options?: { lang?: string }
): string {
  assertValidTier(constraints.budgetTier, "constraints.budgetTier");
  assertValidTier(constraints.timePerSession, "constraints.timePerSession");

  const vector = TRAIT_AXES.map((axis) =>
    clampInt(normalized[axis], 0, 100)
  ).join(",");

  const parts = [
    `v=${vector}`,
    `b=${constraints.budgetTier}`,
    `t=${constraints.timePerSession}`,
  ];

  if (options?.lang) {
    parts.push(`lang=${encodeURIComponent(options.lang)}`);
  }

  return parts.join("&");
}

/**
 * Decodes a shareable result query string, full URL, or URLSearchParams back into
 * normalized scores, 1-5 traits, and reality constraints.
 * Returns null if the input is missing or malformed.
 */
export function decodeResultParams(
  input: string | URLSearchParams
): DecodedResultParams | null {
  let params: URLSearchParams;

  if (typeof input === "string") {
    const trimmed = input.trim();
    if (!trimmed) {
      return null;
    }
    const qIndex = trimmed.indexOf("?");
    const queryString = qIndex >= 0 ? trimmed.slice(qIndex + 1) : trimmed;
    const hashIndex = queryString.indexOf("#");
    const cleanQuery =
      hashIndex >= 0 ? queryString.slice(0, hashIndex) : queryString;
    params = new URLSearchParams(cleanQuery);
  } else {
    params = input;
  }

  const vRaw = params.get("v");
  if (!vRaw) {
    return null;
  }

  const tokens = vRaw.split(",");
  if (tokens.length !== TRAIT_AXES.length) {
    return null;
  }

  const values: number[] = [];
  for (const token of tokens) {
    if (!/^\d{1,3}(\.\d+)?$/.test(token.trim())) {
      return null;
    }
    const num = Number(token);
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      return null;
    }
    values.push(Math.round(num));
  }

  const bParsed = parseTier(params.get("b"));
  const tParsed = parseTier(params.get("t"));
  const budgetTier: BudgetTier = bParsed ?? 2;
  const timePerSession: TimePerSession = tParsed ?? 2;

  // Reject explicit invalid b or t values so corrupt URLs fail cleanly.
  if (params.has("b") && bParsed === null) {
    return null;
  }
  if (params.has("t") && tParsed === null) {
    return null;
  }

  const normalized: NormalizedTraitScores = {
    activity: values[0]!,
    output: values[1]!,
    mastery: values[2]!,
    social: values[3]!,
    novelty: values[4]!,
  };

  const lang = params.get("lang") ?? undefined;

  return {
    normalized,
    traits: fromNormalized100(normalized),
    constraints: {
      budgetTier,
      timePerSession,
    },
    ...(lang ? { lang } : {}),
  };
}

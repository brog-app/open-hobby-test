import {
  TRAIT_AXES,
  type Persona,
  type PersonaMatch,
  type TraitHighlight,
  type TraitScores,
} from "../types.js";
import {
  distanceToMatchScore,
  maxEuclideanDistance,
  weightedEuclideanDistance,
} from "./matcher.js";
import { toNormalized100 } from "./scorer.js";

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/**
 * Maps a 5-axis user trait vector (1.0 - 5.0) to the closest Persona prototype
 * and highlights the user's most pronounced traits.
 */
export function matchPersona(
  userTraits: TraitScores,
  personas: readonly Persona[]
): PersonaMatch {
  if (personas.length === 0) {
    throw new Error("matchPersona requires at least 1 persona.");
  }

  const dMax = maxEuclideanDistance();
  let bestPersona = personas[0]!;
  let bestDistance = weightedEuclideanDistance(userTraits, bestPersona.prototype);

  for (let i = 1; i < personas.length; i += 1) {
    const candidate = personas[i]!;
    const dist = weightedEuclideanDistance(userTraits, candidate.prototype);
    if (
      dist < bestDistance ||
      (dist === bestDistance && candidate.id.localeCompare(bestPersona.id) < 0)
    ) {
      bestPersona = candidate;
      bestDistance = dist;
    }
  }

  const normalized = toNormalized100(userTraits);

  // Rank axes by how strongly they stand out from the neutral midpoint (50),
  // breaking ties by higher score so UI badges show the most defining traits.
  const topTraits: TraitHighlight[] = [...TRAIT_AXES]
    .map((axis) => ({
      axis,
      score: userTraits[axis],
      normalized: normalized[axis],
    }))
    .sort((a, b) => {
      const devDiff = Math.abs(b.normalized - 50) - Math.abs(a.normalized - 50);
      if (devDiff !== 0) {
        return devDiff;
      }
      return b.normalized - a.normalized;
    });

  return {
    persona: bestPersona,
    distance: round4(bestDistance),
    similarity: distanceToMatchScore(bestDistance, dMax),
    topTraits,
  };
}

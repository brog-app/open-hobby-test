export const TRAIT_AXES = [
  "activity",
  "output",
  "mastery",
  "social",
  "novelty",
] as const;

export type TraitAxis = (typeof TRAIT_AXES)[number];

export const SUPPORTED_LOCALES = [
  "en",
  "ko",
  "ja",
  "zh",
  "es",
  "fr",
  "de",
  "pt",
] as const;

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

/** Trait scores on the core 1.0 to 5.0 scale. */
export type TraitScores = Record<TraitAxis, number>;

/** Trait scores normalized to the 0 to 100 scale (used for radar charts & URL sharing). */
export type NormalizedTraitScores = Record<TraitAxis, number>;

export type BudgetTier = 1 | 2 | 3;
export type TimePerSession = 1 | 2 | 3;
export type HobbySpace = "indoor" | "outdoor" | "both";

export const HOBBY_CATEGORIES = [
  "crafts-making",
  "arts-visual",
  "outdoor-nature",
  "sports-fitness",
  "music-performance",
  "food-drink",
  "writing-media",
  "games-puzzles",
  "tech-diy",
  "wellness-mindful",
  "culture-community",
] as const;

export type HobbyCategory = (typeof HOBBY_CATEGORIES)[number];

export interface LocalizedText {
  en: string;
  ko?: string;
  ja?: string;
  zh?: string;
  es?: string;
  fr?: string;
  de?: string;
  pt?: string;
  [locale: string]: string | undefined;
}

export interface HobbyConstraints {
  /** 1: $0-$30, 2: $30-$100, 3: $100+ */
  budgetTier: BudgetTier;
  /** 1: <30 min, 2: 30 min through 2 h, 3: >2 h */
  timePerSession: TimePerSession;
  space: HobbySpace;
}

export interface BrogStarterGear {
  name: LocalizedText;
  priceHint?: string;
  url?: string;
}

export interface BrogIntegration {
  tag: string;
  /** Use the English name when omitted. null hides searches without relevant posts. */
  searchQuery?: string | null;
  /** A published tag feed or a search URL when no feed is available. */
  guideUrl: string;
  troubleshootingUrl?: string;
  starterGear?: readonly BrogStarterGear[];
}

export interface Hobby {
  id: string;
  category?: HobbyCategory;
  name: LocalizedText;
  summary: LocalizedText;
  traits: TraitScores;
  constraints: HobbyConstraints;
  niche?: boolean;
  tags?: readonly string[];
  brog: BrogIntegration;
}

export interface TraitQuestionOption {
  id: string;
  label: LocalizedText;
  weights: Partial<Record<TraitAxis, number>>;
}

export interface FilterQuestionOption {
  id: string;
  label: LocalizedText;
  value: 1 | 2 | 3;
}

export interface TraitQuestion {
  id: string;
  type: "trait";
  text: LocalizedText;
  options: readonly TraitQuestionOption[];
}

export interface FilterQuestion {
  id: string;
  type: "filter";
  filterField: "budgetTier" | "timePerSession";
  text: LocalizedText;
  options: readonly FilterQuestionOption[];
}

export type Question = TraitQuestion | FilterQuestion;

export interface Persona {
  id: string;
  emoji: string;
  accentColor: string;
  title: LocalizedText;
  tagline: LocalizedText;
  description: LocalizedText;
  prototype: TraitScores;
}

export interface LocaleDictionary {
  meta: {
    language: string;
    label: string;
  };
  intro: {
    badge: string;
    headline: string;
    subheadline: string;
    metaTime: string;
    metaNoLogin: string;
    metaOpenSource: string;
    ctaStart: string;
  };
  quiz: {
    back: string;
    questionProgress: string;
    filterHint: string;
  };
  axes: Record<
    TraitAxis,
    {
      label: string;
      low: string;
      high: string;
    }
  >;
  constraints: {
    budget: Record<"1" | "2" | "3", string>;
    time: Record<"1" | "2" | "3", string>;
    space: Record<HobbySpace, string>;
  };
  categories: Record<HobbyCategory, string>;
  tiers: {
    bestMatch: { badge: string; subtitle: string };
    hiddenGem: { badge: string; subtitle: string };
    lowBarrier: { badge: string; subtitle: string };
  };
  result: {
    yourPersona: string;
    traitProfile: string;
    recommendationsTitle: string;
    matchRate: string;
    overConstraintsHint: string;
    btnGuide: string;
    btnSearch: string;
    btnTroubleshooting: string;
    gearTitle: string;
    showOthers: string;
    resetExclusions: string;
    allSeenToast: string;
    invalidLinkToast: string;
    shareStory: string;
    shareFeed: string;
    copyLink: string;
    copied: string;
    shareX: string;
    shareThreads: string;
    shareCopy: string;
    retake: string;
    ossBannerTitle: string;
    ossBannerBody: string;
    ossBannerCta: string;
    watermark: string;
  };
}

export interface UserConstraints {
  budgetTier: BudgetTier;
  timePerSession: TimePerSession;
}

/** Map of question ID -> selected option ID (e.g. { q1: "a", q11: "tier1" }). */
export type QuizAnswers = Readonly<Record<string, string>>;

export interface AxisBound {
  min: number;
  max: number;
}

export interface ScoreResult {
  /** Normalized 1.0 - 5.0 trait vector used for matching. */
  traits: TraitScores;
  /** Normalized 0 - 100 scores used for radar charts & URL sharing. */
  normalized: NormalizedTraitScores;
  /** Unscaled sum of selected option weights per axis. */
  raw: TraitScores;
  /** Exact theoretical min/max sums derived from the question set. */
  bounds: Record<TraitAxis, AxisBound>;
  /** Extracted reality constraints (defaults to budgetTier=2, timePerSession=2). */
  constraints: UserConstraints;
  /** Total number of valid answers recognized. */
  answeredCount: number;
}

export interface MatchOptions {
  /** Finite non-negative weights, at least one positive. Unspecified axes default to 1. */
  axisWeights?: Partial<TraitScores>;
  /** Soft distance penalty per budget tier above the user's selected tier (default: 0.55). */
  budgetPenaltyPerTier?: number;
  /** Soft distance penalty per time tier above the user's selected tier (default: 0.35). */
  timePenaltyPerTier?: number;
  /** Top fraction of closest hobbies eligible for Hidden Gem selection (default: 0.2). */
  hiddenGemTopFraction?: number;
  /**
   * When true (default), Hidden Gem prefers constraint-passing hobbies within
   * the top trait pool before falling back to unconstrained picks.
   */
  constrainHiddenGem?: boolean;
  /** Optional hobby IDs to exclude before ranking (e.g. already tried hobbies). */
  excludeHobbyIds?: readonly string[];
  /** Optional space preference ("indoor" | "outdoor" | "both") applied as a soft penalty. */
  preferredSpace?: HobbySpace;
  /** Soft distance penalty when a hobby's space mismatches preferredSpace (default: 0.45). */
  spacePenalty?: number;
  /** Optional category allow-list restricting which hobbies are eligible. */
  categories?: readonly HobbyCategory[];
}

export interface HobbyMatch {
  hobby: Hobby;
  /** Raw weighted Euclidean distance d(U, H). */
  distance: number;
  /** Soft-filtered effective distance including constraint penalties. */
  penalizedDistance: number;
  /** Intuitive 0 - 100 match percentage derived from raw trait distance. */
  matchScore: number;
  passesBudget: boolean;
  passesTime: boolean;
  passesConstraints: boolean;
  isLowBarrier: boolean;
  hiddenGemScore: number;
}

export interface TieredRecommendations {
  bestMatch: HobbyMatch;
  hiddenGem: HobbyMatch;
  lowBarrier: HobbyMatch;
  allMatches: readonly HobbyMatch[];
}

export interface TraitHighlight {
  axis: TraitAxis;
  score: number;
  normalized: number;
}

export interface PersonaMatch {
  persona: Persona;
  distance: number;
  similarity: number;
  topTraits: readonly TraitHighlight[];
}

export interface DecodedResultParams {
  normalized: NormalizedTraitScores;
  traits: TraitScores;
  constraints: UserConstraints;
  lang?: string;
}

export interface EvaluateOptions extends MatchOptions {
  hobbies?: readonly Hobby[];
  questions?: readonly Question[];
  personas?: readonly Persona[];
  lang?: string;
}

export interface QuizEvaluation {
  score: ScoreResult;
  persona: PersonaMatch;
  recommendations: TieredRecommendations;
  shareParams: string;
}

export interface BrogExternalContent {
  guides?: ReadonlyArray<{ title: string; url: string; readTime?: string }>;
  troubleshootingPosts?: ReadonlyArray<{ title: string; url: string }>;
  gearItems?: readonly BrogStarterGear[];
}

export interface HydratedHobbyMatch extends HobbyMatch {
  brogLinks: {
    tag: string;
    guideUrl: string;
    isSearch: boolean;
    /** False when the dataset has no useful search results and no live tag. */
    showGuide: boolean;
    troubleshootingUrl?: string;
    gearUrl?: string;
  };
  externalContent?: BrogExternalContent;
}

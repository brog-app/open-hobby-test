import type {
  BrogExternalContent,
  Hobby,
  HobbyMatch,
  HydratedHobbyMatch,
  LocalizedText,
  TieredRecommendations,
} from "../types.js";

export const DEFAULT_BROG_BASE_URL = "https://brog.app";

/**
 * Resolves a LocalizedText object for the requested locale with fallback to "en".
 */
export function getLocalizedText(
  text: LocalizedText,
  locale: string = "en"
): string {
  const normalized = locale.trim().toLowerCase();
  const exact = text[locale] ?? text[normalized];
  if (typeof exact === "string" && exact.length > 0) {
    return exact;
  }
  const baseLang = normalized.split(/[-_]/)[0];
  if (
    baseLang &&
    typeof text[baseLang] === "string" &&
    text[baseLang].length > 0
  ) {
    return text[baseLang];
  }
  return text.en;
}

/**
 * Use the bundled destination offline, or override it with a live tag lookup.
 * Only return dedicated links when they exist.
 */
export function buildBrogLinks(
  hobby: Hobby,
  baseUrl: string = DEFAULT_BROG_BASE_URL,
  hasTagPosts?: boolean
): HydratedHobbyMatch["brogLinks"] {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const { tag, guideUrl, troubleshootingUrl, starterGear } = hobby.brog;
  const isSearch = hasTagPosts === undefined
    ? guideUrl.startsWith(`${DEFAULT_BROG_BASE_URL}/search?`)
    : !hasTagPosts;
  const path = isSearch
    ? `/search?q=${encodeURIComponent(hobby.name.en)}`
    : `/tag/${encodeURIComponent(tag)}`;
  const gearUrl = starterGear?.find(item => item.url)?.url;
  const rebase = (url: string) => url.startsWith(`${DEFAULT_BROG_BASE_URL}/`)
    ? cleanBase + url.slice(DEFAULT_BROG_BASE_URL.length)
    : url;

  return {
    tag,
    guideUrl: hasTagPosts === undefined ? rebase(guideUrl) : cleanBase + path,
    isSearch,
    ...(troubleshootingUrl ? { troubleshootingUrl: rebase(troubleshootingUrl) } : {}),
    ...(gearUrl ? { gearUrl: rebase(gearUrl) } : {}),
  };
}

interface BrogOptions {
  baseUrl?: string;
  hasTagPosts?: (tag: string) => boolean | undefined;
  contentResolver?: (tag: string) => BrogExternalContent | undefined;
}

/**
 * Hydrates a single HobbyMatch with canonical brog.app links and optional live
 * content fetched from brog.app's internal tag/category CMS.
 */
export function hydrateHobbyMatch(
  match: HobbyMatch,
  options?: BrogOptions
): HydratedHobbyMatch {
  const brogLinks = buildBrogLinks(
    match.hobby, options?.baseUrl, options?.hasTagPosts?.(match.hobby.brog.tag)
  );
  const externalContent = options?.contentResolver?.(brogLinks.tag);

  return {
    ...match,
    brogLinks,
    ...(externalContent ? { externalContent } : {}),
  };
}

/**
 * Hydrates the 3-tier recommendation set (Best Match / Hidden Gem / Low Barrier)
 * for direct rendering inside brog.app/quiz result pages.
 */
export function hydrateBrogRecommendations(
  recommendations: TieredRecommendations,
  options?: BrogOptions
): {
  bestMatch: HydratedHobbyMatch;
  hiddenGem: HydratedHobbyMatch;
  lowBarrier: HydratedHobbyMatch;
} {
  return {
    bestMatch: hydrateHobbyMatch(recommendations.bestMatch, options),
    hiddenGem: hydrateHobbyMatch(recommendations.hiddenGem, options),
    lowBarrier: hydrateHobbyMatch(recommendations.lowBarrier, options),
  };
}

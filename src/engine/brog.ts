import type {
  BrogExternalContent,
  Hobby,
  HobbyMatch,
  HydratedHobbyMatch,
  LocalizedText,
  TieredRecommendations,
} from "../types.js";

export const DEFAULT_BROG_BASE_URL = "https://brog.app";

function readOwnText(text: LocalizedText, key: string): string | undefined {
  if (!Object.hasOwn(text, key)) {
    return undefined;
  }
  const value = text[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * Resolves a LocalizedText object for the requested locale with fallback to "en".
 */
export function getLocalizedText(
  text: LocalizedText,
  locale: string = "en"
): string {
  const normalized = locale.trim().toLowerCase();
  const exact = readOwnText(text, locale) ?? readOwnText(text, normalized);
  if (exact !== undefined) {
    return exact;
  }
  const baseLang = normalized.split(/[-_]/)[0];
  if (baseLang) {
    const baseMatch = readOwnText(text, baseLang);
    if (baseMatch !== undefined) {
      return baseMatch;
    }
  }
  return readOwnText(text, "en") ?? "";
}

function isSearchGuideUrl(url: string): boolean {
  try {
    return new URL(url, DEFAULT_BROG_BASE_URL).pathname === "/search";
  } catch {
    return url.startsWith(`${DEFAULT_BROG_BASE_URL}/search?`);
  }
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
  const { tag, guideUrl, searchQuery, troubleshootingUrl, starterGear } = hobby.brog;
  const searchTerm = searchQuery?.trim() || hobby.name.en;
  const isSearch = hasTagPosts === undefined
    ? isSearchGuideUrl(guideUrl)
    : !hasTagPosts;
  // An explicit blank query resets a previously configured search URL to the English name.
  const useStoredUrl = hasTagPosts === undefined && (!isSearch || searchQuery == null);
  const path = isSearch
    ? `/search?q=${encodeURIComponent(searchTerm)}`
    : `/tag/${encodeURIComponent(tag)}`;
  const gearUrl = starterGear?.find(item => item.url)?.url;
  const rebase = (url: string) => url.startsWith(`${DEFAULT_BROG_BASE_URL}/`)
    ? cleanBase + url.slice(DEFAULT_BROG_BASE_URL.length)
    : url;

  return {
    tag,
    guideUrl: useStoredUrl ? rebase(guideUrl) : cleanBase + path,
    isSearch,
    showGuide: !isSearch || searchQuery !== null,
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

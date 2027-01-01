import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  HOBBY_CATEGORIES,
  SUPPORTED_LOCALES as CORE_LOCALES,
  TRAIT_AXES,
} from "../src/types.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");
const dataDir = join(rootDir, "data");
const localesDir = join(dataDir, "locales");

const VALID_SPACES = new Set(["indoor", "outdoor", "both"]);
const VALID_CATEGORIES = new Set<string>(HOBBY_CATEGORIES);
const KEBAB_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const errors: string[] = [];

function fail(context: string, message: string): void {
  errors.push(`[${context}] ${message}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validateLocalizedText(value: unknown, context: string): void {
  if (!isRecord(value)) {
    fail(context, "must be an object with localized strings");
    return;
  }
  for (const lang of CORE_LOCALES) {
    if (!Object.hasOwn(value, lang)) {
      fail(context, `missing required "${lang}" translation`);
    }
  }
  for (const [lang, text] of Object.entries(value)) {
    if (!isNonEmptyString(text)) {
      fail(context, `translation "${lang}" must be a non-empty string`);
    }
  }
}

function validateBrogUrl(value: unknown, context: string, paths: RegExp): void {
  if (isNonEmptyString(value) && URL.canParse(value)) {
    const url = new URL(value);
    if (url.origin === "https://brog.app" && !url.username && !url.password &&
        !url.hash && !url.search && paths.test(url.pathname) && url.href === value) {
      return;
    }
  }
  fail(context, "expected a direct https://brog.app content URL");
}

function validateTraitScores(value: unknown, context: string): void {
  if (!isRecord(value)) {
    fail(context, "must be an object with 5 trait scores");
    return;
  }
  for (const axis of TRAIT_AXES) {
    const score = value[axis];
    if (typeof score !== "number" || !Number.isFinite(score)) {
      fail(context, `trait "${axis}" must be a finite number`);
    } else if (score < 1 || score > 5) {
      fail(context, `trait "${axis}" (${score}) must be between 1 and 5`);
    }
  }
  for (const key of Object.keys(value)) {
    if (!(TRAIT_AXES as readonly string[]).includes(key)) {
      fail(context, `unknown trait axis "${key}"`);
    }
  }
}

function readJsonStrict(filePath: string, label: string): unknown {
  try {
    const raw = readFileSync(filePath, "utf8");
    return JSON.parse(raw);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    fail(label, `failed to parse JSON: ${message}`);
    return null;
  }
}

function collectLeafKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj).sort(([a], [b]) => a.localeCompare(b))) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (isRecord(v)) {
      keys.push(...collectLeafKeys(v, path));
    } else {
      keys.push(path);
    }
  }
  return keys;
}

// 1. Validate hobbies.json
const hobbies = readJsonStrict(join(dataDir, "hobbies.json"), "hobbies.json");
let hobbyCount = 0;
let lowBarrierCount = 0;

if (!Array.isArray(hobbies)) {
  fail("hobbies.json", "root value must be an array");
} else {
  hobbyCount = hobbies.length;
  if (hobbies.length < 3) {
    fail("hobbies.json", `must contain at least 3 hobbies (found ${hobbies.length})`);
  }

  const seenIds = new Set<string>();
  const seenBrogTags = new Set<string>();

  hobbies.forEach((item, index) => {
    const ctx = `hobbies.json[${index}]`;
    if (!isRecord(item)) {
      fail(ctx, "hobby entry must be an object");
      return;
    }

    const id = item.id;
    const label = isNonEmptyString(id) ? `hobby "${id}"` : ctx;

    if (!isNonEmptyString(id) || !KEBAB_RE.test(id)) {
      fail(label, `id must be non-empty kebab-case (got ${JSON.stringify(id)})`);
    } else if (seenIds.has(id)) {
      fail(label, `duplicate hobby id "${id}"`);
    } else {
      seenIds.add(id);
    }

    if (typeof item.category !== "string" || !VALID_CATEGORIES.has(item.category)) {
      fail(
        `${label}.category`,
        `must be one of ${HOBBY_CATEGORIES.join(", ")} (got ${JSON.stringify(item.category)})`
      );
    }

    validateLocalizedText(item.name, `${label}.name`);
    validateLocalizedText(item.summary, `${label}.summary`);
    validateTraitScores(item.traits, `${label}.traits`);

    if (!isRecord(item.constraints)) {
      fail(`${label}.constraints`, "must be an object");
    } else {
      const { budgetTier, timePerSession, space } = item.constraints;
      if (budgetTier !== 1 && budgetTier !== 2 && budgetTier !== 3) {
        fail(`${label}.constraints.budgetTier`, `must be 1, 2, or 3 (got ${JSON.stringify(budgetTier)})`);
      }
      if (timePerSession !== 1 && timePerSession !== 2 && timePerSession !== 3) {
        fail(`${label}.constraints.timePerSession`, `must be 1, 2, or 3 (got ${JSON.stringify(timePerSession)})`);
      }
      if (typeof space !== "string" || !VALID_SPACES.has(space)) {
        fail(`${label}.constraints.space`, `must be "indoor", "outdoor", or "both" (got ${JSON.stringify(space)})`);
      }
      if (budgetTier === 1 && timePerSession === 1) {
        lowBarrierCount += 1;
      }
    }

    if (item.niche !== undefined && typeof item.niche !== "boolean") {
      fail(`${label}.niche`, "must be a boolean when provided");
    }

    if (item.tags !== undefined) {
      if (!Array.isArray(item.tags) || item.tags.some((t) => !isNonEmptyString(t) || !KEBAB_RE.test(t))) {
        fail(`${label}.tags`, "must be an array of lowercase kebab-case strings");
      } else if (new Set(item.tags).size !== item.tags.length) {
        fail(`${label}.tags`, "contains duplicate tags");
      }
    }

    if (!isRecord(item.brog)) {
      fail(`${label}.brog`, "must be an object");
    } else {
      const { tag, guideUrl, searchQuery, troubleshootingUrl } = item.brog;
      if (!isNonEmptyString(tag) || !KEBAB_RE.test(tag) || tag.length > 20) {
        fail(`${label}.brog.tag`, "must be a kebab-case tag of at most 20 characters");
      } else if (seenBrogTags.has(tag)) {
        fail(`${label}.brog.tag`, `duplicate brog.tag "${tag}"`);
      } else {
        seenBrogTags.add(tag);
      }
      if (searchQuery != null && (!isNonEmptyString(searchQuery) ||
          searchQuery !== searchQuery.trim() || searchQuery.length > 120)) {
        fail(`${label}.brog.searchQuery`, "expected null or a trimmed term of 1 to 120 characters");
      }
      const term = searchQuery ?? (isRecord(item.name) ? item.name.en : undefined);
      const searchUrl = isNonEmptyString(term)
        ? `https://brog.app/search?q=${encodeURIComponent(term)}`
        : null;
      if (!isNonEmptyString(guideUrl) ||
          (guideUrl !== `https://brog.app/tag/${tag}` && guideUrl !== searchUrl)) {
        fail(`${label}.brog.guideUrl`, "expected the matching brog.app tag or search URL");
      }
      if (troubleshootingUrl !== undefined) {
        validateBrogUrl(troubleshootingUrl, `${label}.brog.troubleshootingUrl`, /^\/post\/[a-z0-9-]+$/);
      }
      if (item.brog.starterGear !== undefined) {
        if (!Array.isArray(item.brog.starterGear)) {
          fail(`${label}.brog.starterGear`, "must be an array");
        } else {
          item.brog.starterGear.forEach((gear, gIdx) => {
            if (!isRecord(gear)) {
              fail(`${label}.brog.starterGear[${gIdx}]`, "must be an object");
              return;
            }
            validateLocalizedText(gear.name, `${label}.brog.starterGear[${gIdx}].name`);
            if (gear.priceHint !== undefined && !isNonEmptyString(gear.priceHint)) {
              fail(`${label}.brog.starterGear[${gIdx}].priceHint`, "must be a non-empty string when provided");
            }
            if (gear.url !== undefined) {
              validateBrogUrl(gear.url, `${label}.brog.starterGear[${gIdx}].url`, /^\/(gear|post)\/[a-z0-9-]+$/);
            }
          });
        }
      }
    }
  });

  if (lowBarrierCount < 3) {
    fail("hobbies.json", `need at least 3 short, low-cost hobbies (budgetTier=1, timePerSession=1); found ${lowBarrierCount}`);
  }
}

// 2. Validate questions.json
const questions = readJsonStrict(join(dataDir, "questions.json"), "questions.json");
let questionCount = 0;

if (!Array.isArray(questions)) {
  fail("questions.json", "root value must be an array");
} else {
  questionCount = questions.length;
  const seenQIds = new Set<string>();
  const filterFieldsSeen = new Set<string>();
  const axisMin: Record<string, number> = { activity: 0, output: 0, mastery: 0, social: 0, novelty: 0 };
  const axisMax: Record<string, number> = { activity: 0, output: 0, mastery: 0, social: 0, novelty: 0 };

  questions.forEach((q, idx) => {
    const ctx = `questions.json[${idx}]`;
    if (!isRecord(q)) {
      fail(ctx, "question must be an object");
      return;
    }

    const id = q.id;
    const label = isNonEmptyString(id) ? `question "${id}"` : ctx;
    if (!isNonEmptyString(id)) {
      fail(label, "id must be a non-empty string");
    } else if (seenQIds.has(id)) {
      fail(label, `duplicate question id "${id}"`);
    } else {
      seenQIds.add(id);
    }

    validateLocalizedText(q.text, `${label}.text`);

    if (!Array.isArray(q.options) || q.options.length < 2) {
      fail(`${label}.options`, "must be an array with at least 2 options");
      return;
    }

    const seenOptIds = new Set<string>();

    if (q.type === "trait") {
      const qMin: Record<string, number> = { activity: Infinity, output: Infinity, mastery: Infinity, social: Infinity, novelty: Infinity };
      const qMax: Record<string, number> = { activity: -Infinity, output: -Infinity, mastery: -Infinity, social: -Infinity, novelty: -Infinity };

      q.options.forEach((opt, oIdx) => {
        const oCtx = `${label}.options[${oIdx}]`;
        if (!isRecord(opt)) {
          fail(oCtx, "option must be an object");
          return;
        }
        if (!isNonEmptyString(opt.id)) {
          fail(oCtx, "option id must be a non-empty string");
        } else if (seenOptIds.has(opt.id)) {
          fail(oCtx, `duplicate option id "${opt.id}"`);
        } else {
          seenOptIds.add(opt.id);
        }

        validateLocalizedText(opt.label, `${oCtx}.label`);

        if (!isRecord(opt.weights) || Object.keys(opt.weights).length === 0) {
          fail(`${oCtx}.weights`, "must be a non-empty weight map");
          return;
        }

        for (const [axis, w] of Object.entries(opt.weights)) {
          if (!(TRAIT_AXES as readonly string[]).includes(axis)) {
            fail(`${oCtx}.weights`, `unknown axis "${axis}"`);
          } else if (typeof w !== "number" || !Number.isFinite(w) || w < -2 || w > 2) {
            fail(`${oCtx}.weights.${axis}`, `weight must be between -2 and 2 (got ${JSON.stringify(w)})`);
          }
        }

        for (const axis of TRAIT_AXES) {
          const val = typeof opt.weights[axis] === "number" ? (opt.weights[axis] as number) : 0;
          if (val < qMin[axis]!) qMin[axis] = val;
          if (val > qMax[axis]!) qMax[axis] = val;
        }
      });

      for (const axis of TRAIT_AXES) {
        axisMin[axis] = axisMin[axis]! + qMin[axis]!;
        axisMax[axis] = axisMax[axis]! + qMax[axis]!;
      }
    } else if (q.type === "filter") {
      if (q.filterField !== "budgetTier" && q.filterField !== "timePerSession") {
        fail(`${label}.filterField`, `must be "budgetTier" or "timePerSession"`);
      } else {
        filterFieldsSeen.add(q.filterField);
      }

      const valuesSeen = new Set<number>();
      q.options.forEach((opt, oIdx) => {
        const oCtx = `${label}.options[${oIdx}]`;
        if (!isRecord(opt)) {
          fail(oCtx, "option must be an object");
          return;
        }
        if (!isNonEmptyString(opt.id)) {
          fail(oCtx, "option id must be a non-empty string");
        } else if (seenOptIds.has(opt.id)) {
          fail(oCtx, `duplicate option id "${opt.id}"`);
        } else {
          seenOptIds.add(opt.id);
        }
        validateLocalizedText(opt.label, `${oCtx}.label`);
        if (opt.value !== 1 && opt.value !== 2 && opt.value !== 3) {
          fail(`${oCtx}.value`, `filter option value must be 1, 2, or 3 (got ${JSON.stringify(opt.value)})`);
        } else {
          valuesSeen.add(opt.value);
        }
      });

      for (const tier of [1, 2, 3]) {
        if (!valuesSeen.has(tier)) {
          fail(label, `filter question must cover tier value ${tier}`);
        }
      }
    } else {
      fail(label, `type must be "trait" or "filter" (got ${JSON.stringify(q.type)})`);
    }
  });

  if (!filterFieldsSeen.has("budgetTier")) {
    fail("questions.json", 'missing filter question for "budgetTier"');
  }
  if (!filterFieldsSeen.has("timePerSession")) {
    fail("questions.json", 'missing filter question for "timePerSession"');
  }
  for (const axis of TRAIT_AXES) {
    if (axisMin[axis]! >= 0 || axisMax[axis]! <= 0) {
      fail("questions.json", `axis "${axis}" must span both negative and positive weights (got [${axisMin[axis]}, ${axisMax[axis]}])`);
    }
  }
}

// 3. Validate personas.json
const personas = readJsonStrict(join(dataDir, "personas.json"), "personas.json");
let personaCount = 0;

if (!Array.isArray(personas)) {
  fail("personas.json", "root value must be an array");
} else {
  personaCount = personas.length;
  if (personas.length < 4) {
    fail("personas.json", `expected at least 4 personas (found ${personas.length})`);
  }

  const seenPIds = new Set<string>();
  const seenPrototypes = new Set<string>();

  personas.forEach((p, idx) => {
    const ctx = `personas.json[${idx}]`;
    if (!isRecord(p)) {
      fail(ctx, "persona must be an object");
      return;
    }

    const id = p.id;
    const label = isNonEmptyString(id) ? `persona "${id}"` : ctx;
    if (!isNonEmptyString(id) || !KEBAB_RE.test(id)) {
      fail(label, "id must be non-empty kebab-case");
    } else if (seenPIds.has(id)) {
      fail(label, `duplicate persona id "${id}"`);
    } else {
      seenPIds.add(id);
    }

    if (!isNonEmptyString(p.emoji)) {
      fail(`${label}.emoji`, "must be a non-empty string");
    }
    if (!isNonEmptyString(p.accentColor) || !HEX_COLOR_RE.test(p.accentColor)) {
      fail(`${label}.accentColor`, 'must be a 6-digit hex color like "#C26D3A"');
    }

    validateLocalizedText(p.title, `${label}.title`);
    validateLocalizedText(p.tagline, `${label}.tagline`);
    validateLocalizedText(p.description, `${label}.description`);
    validateTraitScores(p.prototype, `${label}.prototype`);

    if (isRecord(p.prototype)) {
      const proto = p.prototype;
      const sig = TRAIT_AXES.map((a) => String(proto[a])).join(",");
      if (seenPrototypes.has(sig)) {
        fail(label, `duplicate prototype vector (${sig})`);
      }
      seenPrototypes.add(sig);
    }
  });
}

// 4. Validate locales/*.json
const localeFiles = readdirSync(localesDir)
  .filter((f) => f.endsWith(".json"))
  .sort();

for (const coreLang of CORE_LOCALES) {
  if (!localeFiles.includes(`${coreLang}.json`)) {
    fail("locales", `core locale file "${coreLang}.json" must exist under data/locales/`);
  }
}

const localeKeySets = new Map<string, string[]>();
const localeLeafMaps = new Map<string, Map<string, string>>();

for (const file of localeFiles) {
  const code = file.slice(0, -5);
  if (!(CORE_LOCALES as readonly string[]).includes(code)) {
    fail(`locales/${file}`, "register this language in SUPPORTED_LOCALES");
  }
  const parsed = readJsonStrict(join(localesDir, file), `locales/${file}`);
  if (!isRecord(parsed)) {
    fail(`locales/${file}`, "root value must be a JSON object");
    continue;
  }

  if (!isRecord(parsed.meta) || parsed.meta.language !== code) {
    fail(`locales/${file}`, "meta.language must match the filename");
  }
  const keys = collectLeafKeys(parsed);
  localeKeySets.set(file, keys);
  const leafValues = new Map<string, string>();
  localeLeafMaps.set(file, leafValues);

  // Verify every leaf value is a non-empty string
  const checkLeaves = (obj: Record<string, unknown>, prefix = ""): void => {
    for (const [k, v] of Object.entries(obj)) {
      const path = prefix ? `${prefix}.${k}` : k;
      if (isRecord(v)) {
        checkLeaves(v, path);
      } else if (!isNonEmptyString(v)) {
        fail(`locales/${file}`, `key "${path}" must be a non-empty string`);
      } else {
        leafValues.set(path, v);
      }
    }
  };
  checkLeaves(parsed);
}

function extractPlaceholders(value: string): string {
  return [...value.matchAll(/\{(\w+)\}/g)]
    .map((m) => m[1]!)
    .sort()
    .join(",");
}

const enKeys = localeKeySets.get("en.json");
const enLeaves = localeLeafMaps.get("en.json");
if (enKeys && enLeaves) {
  const enSet = new Set(enKeys);
  for (const [file, keys] of localeKeySets.entries()) {
    if (file === "en.json") continue;
    const curSet = new Set(keys);
    const curLeaves = localeLeafMaps.get(file);
    for (const key of enKeys) {
      if (!curSet.has(key)) {
        fail(`locales/${file}`, `missing translation key "${key}" present in en.json`);
      } else if (curLeaves) {
        const enPh = extractPlaceholders(enLeaves.get(key) ?? "");
        const curPh = extractPlaceholders(curLeaves.get(key) ?? "");
        if (enPh !== curPh) {
          fail(
            `locales/${file}`,
            `key "${key}" placeholders {${curPh}} do not match en.json {${enPh}}`
          );
        }
      }
    }
    for (const key of keys) {
      if (!enSet.has(key)) {
        fail(`locales/${file}`, `extra translation key "${key}" not present in en.json`);
      }
    }
  }
}

if (errors.length > 0) {
  console.error(`\nData validation FAILED with ${errors.length} error(s):\n`);
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}

console.log(
  `Data validation PASSED (${hobbyCount} hobbies, ${questionCount} questions, ${personaCount} personas, ${localeFiles.length} locales).`
);

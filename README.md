# open-hobby-test

**An open-source, zero-dependency 5-axis hobby personality test engine, curated hobby dataset, and [brog.app](https://brog.app) integration kit.**

[한국어 문서 (Korean)](./README.ko.md) · [Contributing Guide](./CONTRIBUTING.md) · [Suggest a New Hobby](https://github.com/brog-app/open-hobby-test/issues/new?template=new-hobby.yml)

---

## Why `open-hobby-test`?

Finding a hobby that actually sticks is hard. Most quizzes either give vague personality horoscopes or recommend activities that don't fit your budget or schedule.

`open-hobby-test` cleanly separates **open data + matching engine** from **UI & content (`brog.app`)**:

- **Zero runtime dependencies** — pure TypeScript compiled to ESM, CommonJS, and `.d.ts` declarations. Works in Node, browsers, Cloudflare Workers, Next.js, Astro, and Vite.
- **5-Axis Psychometric Vector** — scores users on `activity`, `output`, `mastery`, `social`, and `novelty` (1.0–5.0 internal scale, 0–100 normalized radar scale).
- **Soft-Filtered 3-Tier Recommendations** — weighted Euclidean distance + soft budget/time penalties yielding three distinct picks: **Best Match**, **Hidden Gem**, and **Low Barrier**.
- **Stateless Shareable URLs** — encode/decode results right in the query string (`?v=42,85,70,30,65&b=1&t=2`) with zero login or database required.
- **Crowdsourced Open Dataset** — 96 curated hobbies across 11 canonical categories, 12 balanced questions, 10 shareable personas, and **8 built-in global languages** (`en`, `ko`, `ja`, `zh`, `es`, `fr`, `de`, `pt`) with automated CI schema validation.

---

## Repository Structure

```text
open-hobby-test/
├── data/
│   ├── hobbies.json          # 96 hobbies across 11 categories: 5-axis traits, budget, time, space, brog.app metadata
│   ├── questions.json        # 12 questions (10 trait + 2 reality filters)
│   ├── personas.json         # 10 persona archetypes & prototype vectors
│   └── locales/              # UI translations (en, ko, ja, zh, es, fr, de, pt)
├── src/
│   ├── engine/
│   │   ├── scorer.ts         # Quiz answers -> 1-5 traits & 0-100 normalized scores
│   │   ├── matcher.ts        # Weighted Euclidean distance & 3-tier extraction
│   │   ├── persona.ts        # 5-axis vector -> closest persona mapping
│   │   ├── url.ts            # Stateless ?v=...&b=...&t=... URL codec
│   │   └── brog.ts           # brog.app tag/guide/troubleshooting hydration helpers
│   ├── types.ts              # Shared TypeScript interfaces
│   └── index.ts              # Public package entrypoint
├── demo/                     # Interactive brog.app/quiz reference web app (SVG radar + Canvas share cards)
├── scripts/
│   ├── build-data.mjs        # Syncs data/*.json into typed build artifacts
│   └── validate-data.ts      # PR data integrity & range validator
├── tests/                    # Node built-in test suite (ESM + CJS + invariants)
├── .github/
│   ├── workflows/ci.yml      # Automated validation, typecheck, build & tests
│   └── ISSUE_TEMPLATE/       # No-code "Suggest a New Hobby" & "Score Adjustment" forms
└── LICENSE                   # MIT License for code, data and translations
```

---

## Quick Start

### Install

Use Node 24 for development. The compiled library supports Node 20+. Before the npm release, run these commands in the source directory and install the resulting archive in your app.

```bash
npm ci
npm pack
# In the consuming app, adjust the path and version as needed
npm install ../open-hobby-test/open-hobby-test-0.2.0.tgz
```

For a Git dependency, select a commit containing the 0.1.1 changes or later. Run `npm install "github:brog-app/open-hobby-test#<commit-sha>"` with the actual commit ID and commit the resulting lockfile. Git and npm lifecycle scripts must be available during installation. The `prepare` script builds both module formats and their TypeScript declarations. The original 0.1.0 commit lacks this step.

After publication on npm, install by package name.

```bash
npm install open-hobby-test
```

### Evaluate a Completed Quiz

```ts
import { evaluateQuiz, getLocalizedText } from "open-hobby-test";

const result = evaluateQuiz(
  {
    q1: "a",
    q2: "b",
    q3: "b",
    q4: "b",
    q5: "a",
    q6: "a",
    q7: "d",
    q8: "b",
    q9: "d",
    q10: "b",
    q11: "tier1", // Budget tier 1 ($0-$30)
    q12: "time2", // 30 minutes to 2 hours
  },
  { lang: "en" }
);

console.log(getLocalizedText(result.persona.persona.title, "en"));
console.log(result.score.normalized);
// { activity: 100, output: 23, mastery: 50, social: 59, novelty: 91 }

console.log(result.recommendations.bestMatch.hobby.id);
console.log(result.recommendations.hiddenGem.hobby.id);
console.log(result.recommendations.lowBarrier.hobby.id);

console.log(`/quiz/result?${result.shareParams}`);
// /quiz/result?v=100,23,50,59,91&b=1&t=2&lang=en
```

### Restore a Result Page From Share URL (No Login Required)

`evaluateQuiz` and `evaluateFromTraits` match on the same integer vector that the URL carries. Use the same dataset, engine version and matching options when restoring. The link discloses the five scores and the budget and time tiers. It does not store individual answers.

```ts
import { evaluateFromQuery, hydrateBrogRecommendations } from "open-hobby-test";

const restored = evaluateFromQuery("?v=42,85,70,30,65&b=1&t=2&lang=ko");

if (restored) {
  const hydrated = hydrateBrogRecommendations(restored.recommendations);
  const links = hydrated.bestMatch.brogLinks;
  if (links.showGuide) {
    console.log(links.isSearch ? "Search for posts" : "View related posts", links.guideUrl);
  }
}
```

The bundled destinations reflect tag availability at release time. For live data, fetch the public post counts for the three tags first. Pass a synchronous `hasTagPosts: tag => availability.get(tag)` callback to `hydrateBrogRecommendations` where `availability` is a `Map<string, boolean>`. True selects the tag feed, false selects search, and undefined keeps the bundled URL. Search may return no posts. The optional synchronous `contentResolver` provides extra content in `externalContent`. Only render `troubleshootingUrl`, `gearUrl` and starter gear links when provided.

Use `brog.searchQuery` for a curated keyword. Omitting it uses the English hobby name. Setting it to `null` hides the search button until a live tag is available. Honor `brogLinks.showGuide` before rendering the URL.

### Import Raw JSON Datasets Directly

```ts
import hobbies from "open-hobby-test/data/hobbies" with { type: "json" };
import questions from "open-hobby-test/data/questions" with { type: "json" };
import personas from "open-hobby-test/data/personas" with { type: "json" };
```

---

## 5-Axis Trait Model

Every hobby and user profile is represented on five `1.0 – 5.0` axes (normalized to `0 – 100` for charts and URLs):

| Axis | Low (`1` / `0`) | High (`5` / `100`) |
| --- | --- | --- |
| `activity` | Calm / Indoor | Active / Outdoor |
| `output` | Process & Experience | Creation & Tangible Output |
| `mastery` | Casual Refresh | Deep Gear & Theory |
| `social` | Solo Focus | Group & Community |
| `novelty` | Familiar Routine | Unconventional Challenge |

### Matching & 3-Tier Extraction

1. **Vector Normalization:** Raw weights from the 10 trait questions are dynamically scaled using the theoretical `[min, max]` span of `questions.json` onto `1.0 – 5.0`.
2. **Weighted Euclidean Distance:**
   `d(U, H) = sqrt(sum(w_i * (U_i - H_i)^2))`
   `matchScore = max(0, round(100 - (d / d_max) * 100))`
3. **Soft Reality Filtering:** Hobbies exceeding the user's `budgetTier` or `timePerSession` incur a smooth distance penalty rather than hard exclusion in `allMatches`.
4. **3 Distinct Tiers:**
   - **Best Match:** Closest trait fit passing the user's budget and time constraints.
   - **Hidden Gem:** Highest novelty / niche score within the top 20% closest trait matches, preferring constraint-passing picks by default (`constrainHiddenGem: true`).
   - **Low Barrier:** Among budget tier 1 hobbies taking up to two hours, choose the closest match within the user's time limit. If a custom dataset lacks a suitable third pick, check `passesConstraints` before displaying the fallback.

Optional matching controls in `MatchOptions` include `excludeHobbyIds` (cycle past already-tried picks), `preferredSpace` / `spacePenalty` (soft indoor/outdoor preference), `categories` (restrict to canonical `HOBBY_CATEGORIES`), and `constrainHiddenGem`. Category inspection helpers `getHobbiesByCategory` and `getCategoryCounts` are also exported.

Session tiers cover less than 30 minutes, 30 minutes through 2 hours, and over 2 hours. Custom hobbies need unique IDs. Supply finite trait values, valid constraint tiers (`1 | 2 | 3`), and finite, non-negative axis weights with at least one positive weight. Invalid matching inputs and out-of-range constraint tiers throw a `RangeError` (`encodeResultParams` clamps non-finite normalized scores to `50` and rejects invalid constraint tiers).

---

## Run the Interactive `brog.app/quiz` Demo Locally

This repo includes a zero-dependency reference web app under `demo/` showcasing the full UX flow (intro screen, 1-screen 1-question auto-advance quiz, SVG 5-axis radar chart, pure Canvas 9:16 Story & 1:1 Feed share card download, stateless URL sharing, and `brog.app` guide/troubleshooting/gear slots):

```bash
npm install
npm run demo
# Open http://127.0.0.1:4173/quiz
```

### Development Commands

```bash
npm run validate   # Verify JSON schemas, score ranges, and locale key parity
npm run typecheck  # Build ESM/CJS + run strict TypeScript check across src, scripts, tests
npm test           # Build and run all unit & invariant tests
```

---

## Contributing

We welcome hobby enthusiasts, translators, and developers!

- **Non-developers:** Open a [Suggest a New Hobby](https://github.com/brog-app/open-hobby-test/issues/new?template=new-hobby.yml) issue — just enter the hobby name and 5 trait ratings.
- **Developers:** Edit `data/hobbies.json` or add a locale under `data/locales/`, run `npm run validate && npm test`, and open a Pull Request. See [CONTRIBUTING.md](./CONTRIBUTING.md) for full guidelines.

---

## License

The [MIT License](./LICENSE) covers the code, datasets, translations and documentation.

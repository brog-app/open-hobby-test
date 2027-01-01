# Contributing to `open-hobby-test`

Thanks for helping make `open-hobby-test` the richest open-source hobby discovery dataset!

## 1. Suggesting a Hobby (No Coding Required)

Use our [Suggest a New Hobby](https://github.com/brog-app/open-hobby-test/issues/new?template=new-hobby.yml) GitHub Issue template. Just fill in the hobby name, a 1-sentence summary, and your 1–5 ratings on the 5 axes — maintainers will convert it into a PR.

## 2. Adding or Editing Hobbies via Pull Request

1. Use Node 24 (recommended) or Node 22.18+ on the 22.x line for the TypeScript scripts and tests. Fork and clone the repository, then run `npm ci`.
2. Edit `data/hobbies.json`. Give each hobby a unique, stable ID and a canonical `category` from `HOBBY_CATEGORIES` (`crafts-making`, `arts-visual`, `outdoor-nature`, `sports-fitness`, `music-performance`, `food-drink`, `writing-media`, `games-puzzles`, `tech-diy`, `wellness-mindful`, `culture-community`). Include translations in every supported language for names, summaries and starter gear names, and keep `tags` as unique lowercase kebab-case strings.
3. Use a kebab-case brog tag of up to 20 characters. If the tag has public posts, use its verified feed URL. Otherwise set `guideUrl` to `https://brog.app/search?q=` followed by `encodeURIComponent(brog.searchQuery ?? name.en)`. Check that the results are relevant. Set `searchQuery` to a short, specific term or to `null` to hide a search without useful posts. Only add troubleshooting and gear links for published content.
4. For `timePerSession`, use 1 for less than 30 minutes, 2 for 30 minutes through 2 hours, or 3 for more than 2 hours. Keep at least three entries with both budget and time at tier 1.

```json
{
  "id": "disc-golf",
  "category": "sports-fitness",
  "name": {
    "en": "Disc Golf",
    "ko": "디스크골프",
    "ja": "ディスクゴルフ",
    "zh": "飞盘高尔夫",
    "es": "Disc Golf",
    "fr": "Disc Golf",
    "de": "Discgolf",
    "pt": "Disc Golf"
  },
  "summary": {
    "en": "A low-cost outdoor sport combining frisbee skills with golf strategy.",
    "ko": "프리스비와 골프 전략이 결합된 가성비 높은 야외 스포츠.",
    "ja": "フリスビーの技術とゴルフの戦略を融合させた、コスパ抜群のアウトドアスポーツ。",
    "zh": "结合飞盘投掷技巧与高尔夫策略的高性价比户外运动。",
    "es": "Un deporte al aire libre económico que combina técnica de frisbee con estrategia de golf.",
    "fr": "Un sport de plein air économique mêlant lancer de frisbee et stratégie de golf.",
    "de": "Ein günstiger Outdoor-Sport, der Frisbee-Technik mit Golf-Strategie verbindet.",
    "pt": "Um esporte acessível ao ar livre que combina técnica de frisbee com estratégia de golfe."
  },
  "traits": {
    "activity": 4.5,
    "output": 2,
    "mastery": 3.5,
    "social": 3.5,
    "novelty": 4
  },
  "constraints": {
    "budgetTier": 1,
    "timePerSession": 2,
    "space": "outdoor"
  },
  "niche": true,
  "tags": [
    "outdoor",
    "sport",
    "strategy",
    "low-cost"
  ],
  "brog": {
    "tag": "disc-golf",
    "guideUrl": "https://brog.app/tag/disc-golf"
  }
}
```

### Scoring Guidelines (`1.0` to `5.0`, half-point steps recommended)

- `activity`: `1.0` = seated indoor craft/reading · `5.0` = intense outdoor sport/movement
- `output`: `1.0` = pure in-the-moment experience · `5.0` = tangible finished object/artifact
- `mastery`: `1.0` = pick up in 5 minutes with zero gear · `5.0` = deep technique, theory, and gear rabbit hole
- `social`: `1.0` = purely solo · `5.0` = inherently group/team/community driven
- `novelty`: `1.0` = classic mainstream routine · `5.0` = rare, surprising hidden gem

Run validation and tests before opening your PR:

```bash
npm run validate
npm run typecheck
npm test
```

## 3. Adding a New Language (Locale)

`open-hobby-test` ships with 8 built-in languages (`en`, `ko`, `ja`, `zh`, `es`, `fr`, `de`, `pt`). To add another language:

1. Copy `data/locales/en.json` to `data/locales/<lang>.json` (e.g., `it.json`, `vi.json`, `id.json`) and translate every string value while keeping all keys identical.
2. Set `meta.language` to the lowercase filename stem and add that code to `SUPPORTED_LOCALES` in `src/types.ts`.
3. Translate all localized fields in `hobbies.json` (including gear), `questions.json` (including options), and `personas.json`.
4. Run `npm run validate`, `npm run typecheck`, and `npm test`.

## 4. License Agreement

By contributing, you agree to license your contributions, including code, datasets and translations, under the [MIT License](./LICENSE). Only submit material you have the right to license under these terms.

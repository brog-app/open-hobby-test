import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");
const dataDir = join(rootDir, "data");
const localesDir = join(dataDir, "locales");

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, "utf8"));
}

const hobbies = readJson(join(dataDir, "hobbies.json"));
const questions = readJson(join(dataDir, "questions.json"));
const personas = readJson(join(dataDir, "personas.json"));

const localeFiles = readdirSync(localesDir)
  .filter((file) => file.endsWith(".json"))
  .sort();

const locales = {};
for (const file of localeFiles) {
  const code = file.replace(/\.json$/, "");
  locales[code] = readJson(join(localesDir, file));
}

const output = `// AUTO-GENERATED from data/*.json by scripts/build-data.mjs — DO NOT EDIT DIRECTLY.
// Edit the source JSON files under data/ and run \`npm run build\`.

import type { Hobby, LocaleDictionary, Persona, Question } from "./types.js";

export const hobbies: readonly Hobby[] = ${JSON.stringify(hobbies, null, 2)};

export const questions: readonly Question[] = ${JSON.stringify(questions, null, 2)};

export const personas: readonly Persona[] = ${JSON.stringify(personas, null, 2)};

export const locales: Readonly<Record<string, LocaleDictionary>> = ${JSON.stringify(locales, null, 2)};
`;

writeFileSync(join(rootDir, "src", "data.generated.ts"), output, "utf8");
console.log(
  `[build:data] Generated src/data.generated.ts (${hobbies.length} hobbies, ${questions.length} questions, ${personas.length} personas, ${localeFiles.length} locales).`
);

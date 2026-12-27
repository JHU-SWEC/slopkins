import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const TRANSFORMERS = [
  { group: ["@huggingface/transformers"], message: "Only features/plate-scan/worker.ts and scripts/ load Transformers.js." },
];
const MENUS = [
  { group: ["@/lib/menus", "**/lib/menus"], message: "lib/menus is server-only; import types from @/lib/menu-parse." },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // ONNX Runtime files copied by scripts/copy-ort.mjs.
    "public/ort/**",
  ]),
  // Plate scanner: Transformers.js (several MB) only in its worker and the
  // scripts, and nothing there imports server-only lib/menus. In flat config
  // the last matching object's options win, so the global ban comes first.
  {
    files: ["app/**", "features/**", "lib/**"],
    rules: { "no-restricted-imports": ["error", { patterns: TRANSFORMERS }] },
  },
  {
    files: ["features/plate-scan/**"],
    ignores: ["features/plate-scan/worker.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [...TRANSFORMERS, ...MENUS] }] },
  },
  {
    files: ["features/plate-scan/worker.ts", "scripts/**"],
    rules: { "no-restricted-imports": ["error", { patterns: MENUS }] },
  },
  // packages/core runs on the website and in the iOS app: plain TypeScript only.
  {
    files: ["packages/core/**"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [
          { group: ["@/*", "react", "react-*", "react/*", "next", "next/*", "expo", "expo-*", "@supabase/*"], message: "packages/core is plain TypeScript shared with the iOS app: no web paths, React, Next, Expo or Supabase clients." },
        ],
      }],
      "no-restricted-properties": ["error", { object: "process", property: "env", message: "packages/core can't read env vars; pass values in as arguments." }],
    },
  },
]);

export default eslintConfig;

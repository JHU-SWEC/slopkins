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
    // The iPhone app has its own lint config.
    "apps/**",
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
  // Shared by the website and the iPhone app, so nothing that only one has.
  {
    files: ["packages/core/src/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: ["react", "react-*", "next", "next/*", "expo", "expo-*", "server-only", "node:*", "@/*"], message: "packages/core is plain TypeScript for both the website and the app." },
      ] }],
      "no-restricted-globals": ["error",
        { name: "process", message: "Pass settings in as arguments; the app has no process.env at run time." },
        { name: "Buffer", message: "Phones don't have Buffer." },
        { name: "window", message: "Phones don't have window." },
        { name: "document", message: "Phones don't have document." },
      ],
    },
  },
  {
    files: ["features/plate-scan/worker.ts", "scripts/**"],
    rules: { "no-restricted-imports": ["error", { patterns: MENUS }] },
  },
]);

export default eslintConfig;

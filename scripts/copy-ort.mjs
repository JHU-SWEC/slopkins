// Copies ONNX Runtime's plain WASM build into public/ort/<version>/ so the
// plate scanner loads it from our own site, not a CDN. Runs on npm install.
// Fails if the installed version isn't the one in features/plate-scan/ort.json.
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const wasm = require.resolve("onnxruntime-web/ort-wasm-simd-threaded.wasm");
const glue = require.resolve("onnxruntime-web/ort-wasm-simd-threaded.mjs");
// onnxruntime-web doesn't export its package.json; it sits next to dist/.
const { version } = JSON.parse(await readFile(path.join(path.dirname(wasm), "..", "package.json"), "utf8"));
const expected = JSON.parse(await readFile("features/plate-scan/ort.json", "utf8")).version;
if (version !== expected) {
  console.error(`onnxruntime-web is ${version}, but features/plate-scan/ort.json says ${expected}. Update ort.json.`);
  process.exit(1);
}

const dir = path.join("public", "ort", version);
await mkdir(dir, { recursive: true });
await Promise.all([wasm, glue].map((file) => copyFile(file, path.join(dir, path.basename(file)))));
console.log(`Copied ONNX Runtime ${version} to ${dir}`);

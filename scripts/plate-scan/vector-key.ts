import { createHash } from "node:crypto";
import { CLIP_REVISION, TEXT_DTYPE, TEXT_VECTOR_CODEC } from "@/features/plate-scan/model";
import { dishPrompts, PROMPT_VERSION } from "@/features/plate-scan/prompts";

export function dishVectorKey(name: string) {
  return createHash("sha256")
    .update(JSON.stringify([CLIP_REVISION, TEXT_DTYPE, TEXT_VECTOR_CODEC, PROMPT_VERSION, dishPrompts(name)]))
    .digest("hex");
}

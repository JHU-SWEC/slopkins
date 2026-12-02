// Dish embeddings are stored as int8 with a per-vector scale, base64-encoded:
// about 0.7 KB per dish instead of 2 KB of float32. Works in Node and browsers.

export function encodeEmbedding(vector: Float32Array) {
  let max = 0;
  for (const v of vector) max = Math.max(max, Math.abs(v));
  const scale = max / 127 || 1;
  const bytes = new Uint8Array(vector.length);
  vector.forEach((v, i) => (bytes[i] = Math.round(v / scale) & 0xff));
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return { embedding: btoa(binary), scale };
}

/** Back to a unit vector (re-normalized after rounding). */
export function decodeEmbedding(embedding: string, scale: number) {
  const binary = atob(embedding);
  const vector = new Float32Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    const byte = binary.charCodeAt(i);
    vector[i] = (byte > 127 ? byte - 256 : byte) * scale;
  }
  return normalize(vector);
}

export function normalize(vector: Float32Array) {
  let norm = 0;
  for (const v of vector) norm += v * v;
  norm = Math.sqrt(norm) || 1;
  return vector.map((v) => v / norm);
}

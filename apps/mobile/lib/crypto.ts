// Gives auth-js the two WebCrypto calls it needs for signing in with PKCE.
// Hermes has no WebCrypto, and without it auth-js makes its secret with
// Math.random and falls back to the weaker "plain" challenge, only logging a
// warning. Import this before @supabase/supabase-js is used.
import * as Crypto from "expo-crypto";

type Digest = (algorithm: string | { name: string }, data: BufferSource) => Promise<ArrayBuffer>;

const digest: Digest = (algorithm, data) => {
  const name = typeof algorithm === "string" ? algorithm : algorithm.name;
  if (name.toUpperCase() !== "SHA-256") throw new Error(`Only SHA-256 is set up, not ${name}.`);
  return Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data);
};

const scope = globalThis as unknown as { crypto?: { subtle?: { digest: Digest }; getRandomValues?: unknown; randomUUID?: unknown } };
scope.crypto ??= {};
scope.crypto.getRandomValues ??= Crypto.getRandomValues;
scope.crypto.randomUUID ??= Crypto.randomUUID;
scope.crypto.subtle ??= { digest };

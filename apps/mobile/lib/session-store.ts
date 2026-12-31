// Keeps the login in the iOS Keychain. A Supabase session can be larger than
// the 2 KB or so one Keychain entry holds reliably, so it's cut into pieces.
//
// Each save writes its pieces under new names and then points `key` at them, so
// the app closing halfway leaves the old session readable, not half of each.

/** The three calls of expo-secure-store this needs. */
export type Keychain = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};

/** In characters. Supabase's session is JSON with a few non-ASCII letters at most, so this stays under 2 KB. */
export const PIECE = 1200;

type Pointer = { id: string; count: number };

export function createSessionStore(keychain: Keychain, newId: () => string) {
  // One change at a time: a refresh and a sign-out can land together.
  let last: Promise<unknown> = Promise.resolve();
  const inOrder = <T>(work: () => Promise<T>): Promise<T> => {
    const next = last.then(work, work);
    last = next.catch(() => {});
    return next;
  };

  const pieceKey = (key: string, id: string, index: number) => `${key}.${id}.${index}`;

  async function readPointer(key: string): Promise<Pointer | null> {
    const saved = await keychain.getItemAsync(key);
    const match = saved?.match(/^([A-Za-z0-9-]+):(\d+)$/);
    return match ? { id: match[1], count: Number(match[2]) } : null;
  }

  /** Tries every one, so a Keychain error can't leave part of a login behind, then throws the first error. */
  async function removeAll(keys: string[]) {
    const results = await Promise.allSettled(keys.map((each) => keychain.deleteItemAsync(each)));
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
  }

  const pieceKeys = (key: string, pointer: Pointer | null) =>
    Array.from({ length: pointer?.count ?? 0 }, (_, i) => pieceKey(key, pointer!.id, i));

  return {
    getItem: (key: string) => inOrder(async () => {
      const pointer = await readPointer(key);
      if (!pointer) return null;
      const pieces: string[] = [];
      for (let i = 0; i < pointer.count; i++) {
        const piece = await keychain.getItemAsync(pieceKey(key, pointer.id, i));
        if (piece === null) return null; // damaged: treat as signed out
        pieces.push(piece);
      }
      return pieces.join("");
    }),

    setItem: (key: string, value: string) => inOrder(async () => {
      const old = await readPointer(key);
      const next: Pointer = { id: newId(), count: Math.ceil(value.length / PIECE) };
      for (let i = 0; i < next.count; i++) {
        await keychain.setItemAsync(pieceKey(key, next.id, i), value.slice(i * PIECE, (i + 1) * PIECE));
      }
      await keychain.setItemAsync(key, `${next.id}:${next.count}`);
      await removeAll(pieceKeys(key, old));
    }),

    removeItem: (key: string) => inOrder(async () => {
      const old = await readPointer(key);
      await removeAll([key, ...pieceKeys(key, old)]);
    }),
  };
}

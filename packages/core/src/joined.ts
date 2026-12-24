/** A joined row, which Supabase can return as an object or a one-item list. */
export function one<T>(value: unknown): T | null {
  return ((Array.isArray(value) ? value[0] : value) as T) ?? null;
}

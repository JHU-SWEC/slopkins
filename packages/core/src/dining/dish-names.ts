/**
 * Nutrislice gives the same dish new food ids over time and sometimes respells
 * it ("Char Grilled Chicken Thighs", later "Char-Grilled Chicken Thighs"), so
 * one dish can be several rows in `dishes`. These match such rows by name.
 */

/**
 * A dish name reduced to what makes it that dish: lowercase, and every run of
 * characters other than a-z and 0-9 as one space. "Char-Grilled Chicken
 * Thighs" and "char grilled  chicken thighs" give the same key.
 *
 * Mirrors the SQL function public.dish_name_key, which groups menu scores
 * (dish_scores_by_name): change both together. Accents aren't folded, since
 * Postgres can't without an extension, so "Jalapeño" and "Jalapeno" stay apart.
 */
export function dishNameKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * An ILIKE pattern for finding a dish's other rows: each run of characters
 * other than ASCII letters and digits becomes `%`, so it finds the name with
 * any case, punctuation or spacing (and more; callers compare dishNameKey
 * after). No
 * `_` or other characters with meaning in a PostgREST filter are left. Null
 * for a name with nothing to match on.
 */
export function dishNamePattern(name: string): string | null {
  const pattern = name.normalize("NFC").trim().replace(/[^A-Za-z0-9]+/g, "%");
  return /[A-Za-z0-9]/.test(pattern) ? pattern : null;
}

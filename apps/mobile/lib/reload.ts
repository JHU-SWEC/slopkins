import type { QueryClient } from "@tanstack/react-query";

/** Not about anyone, so a change to a person or an account can't alter them: not worth asking the website again. */
const UNAFFECTED = ["halls", "menus", "dish", "config", "plates", "push-permission"];

/**
 * Loads again whatever a change to a person (a block, a new name) could show
 * differently. Not the menus, which every tab keeps on screen and which come
 * from the website.
 */
export const reloadPeople = (queries: QueryClient) =>
  queries.invalidateQueries({ predicate: ({ queryKey }) => !UNAFFECTED.includes(String(queryKey[0])) });

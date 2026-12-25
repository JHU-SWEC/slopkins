/** The one-time code in the link the sign-in window came back with, or null. */
export function codeFromCallback(link: string, callback: string): string | null {
  const [address, query = ""] = link.split("#")[0].split("?");
  if (address !== callback) return null;
  const params = new URLSearchParams(query);
  return params.get("error") ? null : params.get("code");
}

/** Whether a Supabase sign-in link uses PKCE with SHA-256, not the weaker "plain". */
export function usesSha256(link: string): boolean {
  return new URLSearchParams(link.split("?")[1] ?? "").get("code_challenge_method")?.toLowerCase() === "s256";
}

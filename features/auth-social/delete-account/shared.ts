export const DELETE_ACCOUNT_PAGE = "/profile/delete";

/**
 * Set to the user's id once they've typed their username, while they sign in
 * again. If they come back as someone else, nothing is deleted.
 */
export const DELETE_ACCOUNT_COOKIE = "slopkins_deleting";
/** Everywhere, because /auth/callback reads it too. */
export const DELETE_ACCOUNT_PATH = "/";
export const DELETE_ACCOUNT_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: DELETE_ACCOUNT_PATH,
  maxAge: 10 * 60,
} as const;

import { deleteAccount } from "@/features/auth-social/delete-account/delete-account";
import { signedInRecently } from "@/features/auth-social/delete-account/recent";
import { apiError, asUser, fail, privateJson, readJson } from "@/lib/api";
import { AuthUnavailable, createPublicClient, isAuthOutage } from "@/lib/supabase/token";

// DELETE /api/v1/account: delete your account and everything in it.
// Body, for people who use Sign in with Apple: { appleCode } from the sign-in
// they just did, so Apple can be told to forget them.
export async function DELETE(request: Request) {
  return asUser(request, async ({ token }) => {
    // Ask Supabase who this is, instead of trusting the token alone: it also
    // knows about sign-outs. The account to delete comes only from here.
    const auth = createPublicClient().auth;
    const [{ data, error }, checked] = await Promise.all([auth.getUser(token), auth.getClaims(token)]);
    if (isAuthOutage(error) || isAuthOutage(checked.error)) throw new AuthUnavailable();
    if (error || !data.user) return apiError(fail("unauthorized", "Log in again."));
    if (!signedInRecently(checked.data?.claims)) {
      return apiError(fail("sign_in_again", "Sign in again to delete your account."));
    }

    const body = await readJson(request);
    const appleCode = typeof body?.appleCode === "string" && body.appleCode ? body.appleCode : null;
    const failure = await deleteAccount(data.user, { client: "app", grant: appleCode ? { code: appleCode } : null });
    return failure ? apiError(failure) : privateJson({ ok: true });
  });
}

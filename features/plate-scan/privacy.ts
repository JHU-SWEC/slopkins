import { createClient } from "@/lib/supabase/client";

const SHARING_KEY = "plate_scan_share_vectors";

async function readScanPreference() {
  const { data, error } = await createClient().auth.getUser();
  if (error) throw error;
  return data.user && {
    userId: data.user.id,
    sharing: data.user.user_metadata[SHARING_KEY] !== false,
  };
}

export async function readScanSharing(): Promise<boolean> {
  return (await readScanPreference())?.sharing ?? false;
}

export async function requestScanVectorToken(): Promise<string | null> {
  const preference = await readScanPreference();
  if (!preference?.sharing) return null;

  const { data: token, error } = await createClient().rpc("set_plate_scan_vector_consent", { p_allow: true });
  if (error) throw error;
  if (!token) return null;

  // An opt-out in another tab may have raced token issuance. Check again after
  // issuance; opt-outs after this check invalidate the token on the server.
  const current = await readScanPreference();
  return current?.sharing && current.userId === preference.userId ? token : null;
}

export async function updateScanSharing(allow: boolean) {
  const supabase = createClient();
  const { error: preferenceError } = await supabase.auth.updateUser({
    data: { [SHARING_KEY]: allow },
  });
  if (preferenceError) throw preferenceError;

  if (!allow) {
    // Save the opt-out before invalidating pending writes and deleting vectors.
    const { error } = await supabase.rpc("set_plate_scan_vector_consent", { p_allow: false });
    if (error) throw error;
  }
}

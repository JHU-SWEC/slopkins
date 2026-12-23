"use server";

// Blocking people and reporting posts, comments and profiles. The database
// does the real work (block_user, report_content, and the policies that hide
// content across a block); these check the input and refresh the page.
import { refresh } from "next/cache";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { reportContent } from "./report";
import type { ReportTarget } from "./shared";

export type SafetyResult = { error?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function blockUserAction(targetId: string): Promise<SafetyResult> {
  const supabase = await createClient();
  const { data: { user } } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in first." };
  if (!UUID.test(targetId)) return { error: "That account couldn't be found." };
  if (targetId === user.id) return { error: "You can't block yourself." };

  const { error } = await supabase.rpc("block_user", { p_user: targetId });
  if (error) return { error: "Couldn't block. Please try again." };
  refresh();
  return {};
}

export async function unblockUserAction(targetId: string): Promise<SafetyResult> {
  const supabase = await createClient();
  const { data: { user } } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in first." };
  if (!UUID.test(targetId)) return { error: "That account couldn't be found." };

  const { error } = await supabase.rpc("unblock_user", { p_user: targetId });
  if (error) return { error: "Couldn't unblock. Please try again." };
  refresh();
  return {};
}

export async function reportAction(target: ReportTarget, reason: string, details: string): Promise<SafetyResult> {
  const supabase = await createClient();
  const { data: { user } } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in to report." };
  const failure = await reportContent({ supabase, userId: user.id }, target, reason, details);
  if (failure) return { error: failure.error };
  refresh();
  return {};
}

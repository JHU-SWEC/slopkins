"use server";

// Blocking people and reporting posts, comments and profiles. The database
// does the real work (block_user, report_content, and the policies that hide
// content across a block); these check the input and refresh the page.
import { refresh } from "next/cache";
import * as writes from "@slopkins/core/social/writes";
import { createClient, getSignedInUser } from "@/lib/supabase/server";
import { reportContent } from "./report";
import type { ReportTarget } from "@slopkins/core/safety/reasons";

export type SafetyResult = { error?: string };

async function setBlocked(targetId: string, block: boolean): Promise<SafetyResult> {
  const supabase = await createClient();
  const { data: { user } } = await getSignedInUser(supabase);
  if (!user) return { error: "Log in first." };
  const result = await writes.setBlocked({ supabase, userId: user.id }, targetId, block);
  if (!result.error) refresh();
  return result;
}

export async function blockUserAction(targetId: string): Promise<SafetyResult> {
  return setBlocked(targetId, true);
}

export async function unblockUserAction(targetId: string): Promise<SafetyResult> {
  return setBlocked(targetId, false);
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

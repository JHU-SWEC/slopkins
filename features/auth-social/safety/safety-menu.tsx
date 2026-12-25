"use client";

import { useState } from "react";
import { BLOCK_EXPLAINED } from "@slopkins/core/social/writes";
import type { ReportTarget } from "@slopkins/core/safety/reasons";
import { MoreMenu } from "@/lib/more-menu";
import { blockUserAction, unblockUserAction } from "./actions";
import { ReportDialog } from "./report-dialog";
import { publishUserBlocked } from "./shared";

/**
 * "⋯" on someone else's post or profile: Report, and Block (with a confirm
 * step) or Unblock. Signed-in viewers only.
 */
export function SafetyMenu({
  target,
  person,
  blocked = false,
  onReported,
  align = "left",
  buttonClassName,
}: {
  target: ReportTarget;
  person: { id: string; username: string };
  /** You've blocked them (profiles show Unblock instead). */
  blocked?: boolean;
  onReported?: () => void;
  align?: "left" | "right";
  buttonClassName?: string;
}) {
  const [reporting, setReporting] = useState(false);

  async function block() {
    const result = await blockUserAction(person.id);
    if (!result.error) publishUserBlocked(person.id);
    return result;
  }

  return (
    <>
      <MoreMenu
        label={`More options for this ${target.kind}`}
        menuClassName={`w-64 ${align === "right" ? "right-0" : "left-0"}`}
        buttonClassName={buttonClassName}
        actions={[
          { label: `Report ${target.kind}`, danger: true, onSelect: () => setReporting(true) },
          blocked
            ? { label: `Unblock @${person.username}`, run: () => unblockUserAction(person.id), working: "Unblocking…" }
            : {
                label: `Block @${person.username}`,
                confirm: { title: `Block @${person.username}?`, text: BLOCK_EXPLAINED, button: "Block" },
                run: block,
                working: "Blocking…",
              },
        ]}
      />
      {reporting && (
        <ReportDialog
          target={target}
          person={person}
          alreadyBlocked={blocked}
          onReported={onReported}
          onClose={() => setReporting(false)}
        />
      )}
    </>
  );
}

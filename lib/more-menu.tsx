"use client";

import { useRef, useState, useTransition } from "react";
import { button } from "./ui";
import { useDismiss } from "./use-dismiss";

type Result = { error?: string };

export type MenuAction = {
  label: string;
  danger?: boolean;
  /** Ask first: a small panel in place of the menu. */
  confirm?: { title: string; text: string; button: string };
} & (
  | { onSelect: () => void }
  /** Saves something: the menu stays open until it's done, and shows what went wrong. */
  | { run: () => Promise<Result>; working: string }
);

const ROUND_BUTTON =
  "grid size-11 place-items-center rounded-full text-xl leading-none text-gray-400 transition hover:bg-gray-100 hover:text-gray-600";

/** The "⋯" button and its menu, on posts and profiles. Big tap targets for phones. */
export function MoreMenu({
  label,
  actions,
  menuClassName,
  buttonClassName = ROUND_BUTTON,
}: {
  /** What the button is called, for screen readers. */
  label: string;
  actions: MenuAction[];
  /** The menu's side and width. */
  menuClassName: string;
  buttonClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<MenuAction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [working, startWorking] = useTransition();
  const root = useRef<HTMLDivElement>(null);

  function close() {
    setOpen(false);
    setAsking(null);
    setError(null);
  }
  useDismiss(open, root, close);

  function go(action: MenuAction) {
    if ("onSelect" in action) {
      close();
      action.onSelect();
      return;
    }
    setError(null);
    startWorking(async () => {
      const result = await action.run();
      if (result.error) setError(result.error);
      else close();
    });
  }

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        className={buttonClassName}
      >
        ⋯
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute top-11 z-20 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg ${menuClassName}`}
        >
          {asking?.confirm ? (
            <div className="p-4 text-left">
              <p className="text-sm font-semibold text-gray-900">{asking.confirm.title}</p>
              <p className="mt-1 text-xs text-gray-500">{asking.confirm.text}</p>
              {error && (
                <p role="alert" className="mt-2 text-xs text-red-600">
                  {error}
                </p>
              )}
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setAsking(null)}
                  disabled={working}
                  className={`flex-1 ${button("secondary", { size: "sm" })}`}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => go(asking)}
                  disabled={working}
                  className={`flex-1 ${button("danger", { size: "sm" })}`}
                >
                  {working && "working" in asking ? asking.working : asking.confirm.button}
                </button>
              </div>
            </div>
          ) : (
            <>
              {actions.map((action) => (
                <button
                  key={action.label}
                  type="button"
                  role="menuitem"
                  onClick={() => (action.confirm ? setAsking(action) : go(action))}
                  disabled={working}
                  className={`block w-full px-4 py-3 text-left text-sm font-medium transition hover:bg-gray-50 disabled:opacity-40 ${
                    action.danger ? "text-red-600" : "text-gray-700"
                  }`}
                >
                  {working && "working" in action ? action.working : action.label}
                </button>
              ))}
              {error && (
                <p role="alert" className="px-4 pb-3 text-xs text-red-600">
                  {error}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

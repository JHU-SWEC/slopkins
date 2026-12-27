"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * A ref for a <dialog> that's a modal while `open` (or, with no argument,
 * while it's on the page). Next keeps pages you leave mounted but hidden, so
 * it also closes then: an open modal would block the page you went to.
 */
export function useModal(open = true) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, [open]);
  return ref;
}

/**
 * A popup with a title and ×. Render it only while it's open. ×, Escape and a
 * tap outside all call `onClose`, which can ignore it (say, while saving).
 */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useModal();
  const titleId = useId();
  const pressedBackdrop = useRef(false);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault(); // Escape: close through our state instead
        onClose();
      }}
      // Close on the backdrop only when the press started there too. A press on
      // a button can blur a field and shrink the dialog, so the release lands
      // on the backdrop.
      onPointerDown={(event) => (pressedBackdrop.current = event.target === event.currentTarget)}
      onClick={(event) => event.target === event.currentTarget && pressedBackdrop.current && onClose()}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-0 text-heritage-blue backdrop:bg-black/40 dark:text-white"
    >
      <div className="flex max-h-[85vh] flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-gray-100 px-5 py-4">
          <h2 id={titleId} className="text-lg font-bold">
            {title}
          </h2>
          <CloseButton onClick={onClose} />
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** The × in a popup's top-right corner. */
export function CloseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Close"
      className="-mr-1 rounded-full px-2 text-2xl leading-none text-gray-400 hover:text-gray-700"
    >
      ×
    </button>
  );
}

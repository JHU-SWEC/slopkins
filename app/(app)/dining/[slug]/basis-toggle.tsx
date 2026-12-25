"use client";

import type { Basis } from "@slopkins/core/nutrition";

// Per serving, or scaled to 100 g so different serving sizes compare fairly.
// Two pills, the chosen one in ink, like the Macros pill on the menu.
export function BasisToggle({
  basis,
  onChange,
  className = "",
}: {
  basis: Basis;
  onChange: (basis: Basis) => void;
  className?: string;
}) {
  const options: { value: Basis; label: string }[] = [
    { value: "serving", label: "Per serving" },
    { value: "100g", label: "Per 100 g" },
  ];
  return (
    <div role="group" aria-label="Nutrition basis" className={`flex gap-2 ${className}`}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={basis === option.value}
          onClick={() => onChange(option.value)}
          className={`h-8 rounded-full border px-3 text-sm transition ${
            basis === option.value
              ? "border-foreground bg-foreground text-background"
              : "border-gray-300 text-gray-500 hover:border-gray-400 hover:text-foreground"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

import { typedUsername } from "@slopkins/core/profile/name-rules";
import { INPUT } from "@/lib/ui";

/** The "@" box for a username. Its hint, if any, has the id "username-hint". */
export function UsernameInput({ value, onChange, invalid, autoFocus }: {
  value: string;
  onChange: (username: string) => void;
  invalid: boolean;
  autoFocus?: boolean;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-gray-400">@</span>
      <input
        id="username"
        name="username"
        required
        maxLength={20}
        autoFocus={autoFocus}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={invalid}
        aria-describedby="username-hint"
        value={value}
        onChange={(event) => onChange(typedUsername(event.target.value))}
        className={`${INPUT} pl-7`}
      />
    </div>
  );
}

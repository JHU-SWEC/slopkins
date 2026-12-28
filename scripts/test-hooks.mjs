// Loaded before the unit tests (scripts/test.mjs). Server code starts with
// `import "server-only"`, which throws outside Next's server bundle; here it's
// an empty module, so tests can import that code and hand it fake clients.
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    // Its "react-server" export is the empty one.
    if (specifier === "server-only") return nextResolve(specifier, { ...context, conditions: [...context.conditions, "react-server"] });
    return nextResolve(specifier, context);
  },
});

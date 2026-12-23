const { defineConfig, globalIgnores } = require("eslint/config");
const expo = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expo,
  globalIgnores(["dist/**", ".expo/**", "ios/**"]),
  {
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        // The website's own code: Server Components, Next, secrets.
        { group: ["next", "next/*", "**/features/**", "../../../*"], message: "The app shares only packages/core with the website." },
      ] }],
    },
  },
]);

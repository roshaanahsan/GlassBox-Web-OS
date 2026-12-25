import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * Flat ESLint configuration.
 *
 * The import-boundary rules encode ARCHITECTURE.md §4.1:
 * - shared code may not depend on React or any implementation layer,
 * - the kernel may not depend on React, UI, apps, or runtime code.
 */
export default tseslint.config(
  { ignores: ["dist", "out", "release", "coverage", "node_modules"] },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
    },
  },
  {
    // INTERFACES.md §12 uses literal `{}` for argumentless syscalls. Keep the
    // contract exact instead of rewriting those types to `Record<string, never>`.
    files: ["src/shared/contracts.ts"],
    rules: {
      "@typescript-eslint/no-empty-object-type": ["error", { allowObjectTypes: "always" }],
    },
  },
  {
    files: ["src/shared/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            "react",
            "react-dom",
            "react/*",
            "react-dom/*",
            "**/kernel/**",
            "**/ui/**",
            "**/apps/**",
            "**/runtime/**",
            "**/mocks/**",
          ],
        },
      ],
    },
  },
  {
    files: ["src/kernel/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            "react",
            "react-dom",
            "react/*",
            "react-dom/*",
            "**/ui/**",
            "**/apps/**",
            "**/runtime/**",
            "**/mocks/**",
          ],
        },
      ],
    },
  },
  {
    files: ["src/ui/**/*.{ts,tsx}", "src/apps/**/*.{ts,tsx}", "src/runtime/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: ["**/kernel/**"],
        },
      ],
    },
  },
);

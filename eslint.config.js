import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/", "**/.next/", "**/dist/", "**/next-env.d.ts", "apps/worker/images/", "packages/db/test/solutions/"] },
  js.configs.recommended,
  tseslint.configs.recommended,
  { files: ["apps/web/**/*.tsx"], ...reactHooks.configs.flat.recommended },
);

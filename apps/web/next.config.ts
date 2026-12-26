import { existsSync } from "node:fs";
import type { NextConfig } from "next";

// All programs share the .env at the top of the project. Values that are already set win.
if (existsSync("../../.env")) process.loadEnvFile("../../.env");

export default {
  transpilePackages: ["@shellby/core", "@shellby/db"],
  turbopack: {
    resolveAlias: {
      // y-monaco still imports the path this file had before monaco-editor 0.58.
      "monaco-editor/esm/vs/editor/editor.api.js": "monaco-editor/editor/editor.api.js",
    },
  },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        // Invite links are secrets, so never send them to other sites as the referrer.
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ],
    },
  ],
} satisfies NextConfig;

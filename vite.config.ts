import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// GitHub Pages serves the app from /GlassBox-Web-OS/, so the bundle must use
// the repository name as its base path.
export default defineConfig({
  base: "/GlassBox-Web-OS/",
  plugins: [react()],
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
  },
});

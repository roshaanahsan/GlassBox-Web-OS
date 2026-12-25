import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// GitHub Pages serves the app from /GlassBox-Web-OS/, so the bundle must use
// the repository name as its base path.
export default defineConfig({
  base: "/GlassBox-Web-OS/",
  plugins: [react()],
  // Packaging the Windows app locks files here, which would crash the watcher.
  server: { watch: { ignored: ["**/release/**", "**/out/**"] } },
  test: {
    environment: "node",
    // Whole-desktop tests take under a second alone, but several when a busy CI
    // runner shares its cores between files.
    testTimeout: 15_000,
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
  },
});

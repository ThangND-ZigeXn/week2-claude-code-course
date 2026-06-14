import { defineConfig } from "vitest/config";

// Scope the harness gate to the standup bot's own logic.
// The upstream n8n-nodes-claude-code-cli package has its own Vitest + CI and is
// intentionally excluded here.
export default defineConfig({
  test: {
    include: ["standup-lib/**/*.test.js"],
  },
});

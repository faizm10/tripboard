import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** Model evals: slow, cost tokens, and need a key, so they run only with `npm run eval`. */
export default defineConfig({
  test: { environment: "node", include: ["evals/**/*.eval.ts"], testTimeout: 90_000, sequence: { concurrent: false } },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});

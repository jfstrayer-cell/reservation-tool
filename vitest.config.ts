import { defineConfig } from "vitest/config";

// The database tests reset the same schema, so test files run one after another.
export default defineConfig({ test: { fileParallelism: false } });

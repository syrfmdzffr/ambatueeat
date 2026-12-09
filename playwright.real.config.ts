// The real-mode e2e suite (npm run test:e2e:real): SQLite at ./e2e.db, reset and seeded, on port 3101.
import { defineConfig } from "@playwright/test";
import { e2eConfig } from "./e2e/config-base";

export default defineConfig(e2eConfig("real"));

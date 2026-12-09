// The demo e2e suite (npm run test:e2e): a demo build on port 3100. Real mode: playwright.real.config.ts.
import { defineConfig } from "@playwright/test";
import { e2eConfig } from "./e2e/config-base";

export default defineConfig(e2eConfig("demo"));

// Prisma 7 CLI config. The app itself reads DATABASE_URL in src/data/prisma-client.ts.
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // Lets `prisma generate` (postinstall) run with no .env; db push/seed use the real value.
    url: process.env.DATABASE_URL || "file:./dev.db",
  },
});

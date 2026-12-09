// `npm run seed`: replaces the real-mode database contents with the demo seed for today.
// Run `npm run db:push` first to create the tables.
// Every seeded employee gets the password from SEED_STAFF_PASSWORD, or the documented local dev
// password when it is unset. The value of SEED_STAFF_PASSWORD is never printed.
import "dotenv/config";
import { DEV_STAFF_PASSWORD, hashPassword } from "../src/auth/password";
import { createPrismaClient } from "../src/data/prisma-client";
import { seedDatabase } from "../src/data/prisma-store";

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL || "file:./dev.db";
  const fromEnv = Boolean(process.env.SEED_STAFF_PASSWORD);
  const staffPasswordHash = await hashPassword(process.env.SEED_STAFF_PASSWORD || DEV_STAFF_PASSWORD);
  const prisma = createPrismaClient(url);
  try {
    await seedDatabase(prisma, new Date(), { staffPasswordHash });
    const [orders, items, staff] = await Promise.all([
      prisma.order.count(),
      prisma.item.count(),
      prisma.employee.findMany({ orderBy: { id: "asc" }, select: { id: true, role: true } }),
    ]);
    console.log(`Seeded ${url}: ${items} items, ${orders} orders.`);
    console.log("Staff IDs for sign-in:");
    for (const e of staff) console.log(`  ${e.id} (${e.role})`);
    if (fromEnv) {
      console.log("Staff password: the value of SEED_STAFF_PASSWORD.");
    } else {
      console.warn(
        `Warning: SEED_STAFF_PASSWORD is not set, so every staff member has the local dev password "${DEV_STAFF_PASSWORD}". ` +
          "Use it only for a local database; set SEED_STAFF_PASSWORD for anything else.",
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});

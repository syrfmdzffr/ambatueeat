// `npm run seed`: replaces the real-mode database contents with the demo seed for today.
// Run `npm run db:push` first to create the tables.
import "dotenv/config";
import { createPrismaClient } from "../src/data/prisma-client";
import { seedDatabase } from "../src/data/prisma-store";

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL || "file:./dev.db";
  const prisma = createPrismaClient(url);
  try {
    await seedDatabase(prisma, new Date());
    const [orders, items] = await Promise.all([prisma.order.count(), prisma.item.count()]);
    console.log(`Seeded ${url}: ${items} items, ${orders} orders.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});

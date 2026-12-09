// Real mode, end to end on SQLite: the demo is gone, the hardened routes refuse strangers, and a
// diner's paid order reaches the signed-in kitchen live while the diner's tracker follows.
import { expect, test } from "@playwright/test";
import { E2E_STAFF_PASSWORD } from "./config-base";
import { orderAndPayOnPhone } from "./helpers";

test("real mode: /demo is 404 and / is the staff index", async ({ page }) => {
  expect((await page.goto("/demo"))!.status()).toBe(404);
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText("Diners: scan the QR code on your table to order.")).toBeVisible();
});

test("real mode: the event stream and bill shares refuse strangers", async ({ request }) => {
  expect((await request.get("/api/events")).status()).toBe(401);
  expect((await request.get("/api/events?table=nope")).status()).toBe(404);
  expect((await request.get("/api/orders/A-001/shares")).status()).toBe(401);
});

test("real mode: a diner's paid order reaches the signed-in kitchen live, and the tracker follows", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const staff = await browser.newContext();
  const diner = await browser.newContext();
  try {
    const kitchen = await staff.newPage();
    await kitchen.goto("/kitchen");
    await kitchen.getByLabel("Staff ID").fill("emp-aina");
    await kitchen.getByLabel("Password").fill(E2E_STAFF_PASSWORD);
    await kitchen.getByRole("button", { name: "Sign in" }).click();
    await expect(kitchen.getByRole("region", { name: "New", exact: true })).toBeVisible();

    const phone = await diner.newPage();
    await phone.goto("/t/f5s4kqbbuv");
    await orderAndPayOnPhone(phone, "Diner");
    await expect(phone.getByText("Paid. Your order is with the kitchen.")).toBeVisible();

    // Watch the tracker before the kitchen acts, so it has to move live.
    await phone.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "My order" }).click();

    // No reload: the staff-scoped stream brings the ticket.
    const ticket = kitchen.getByRole("region", { name: "New", exact: true }).getByRole("article", { name: "Table 4" });
    await ticket.getByRole("button", { name: "Start cooking" }).click();

    // No reload: the table-scoped stream moves the tracker.
    await expect(phone.getByRole("list", { name: "Order steps" }).locator('[aria-current="step"]')).toContainText(
      "Cooking",
    );
  } finally {
    await staff.close();
    await diner.close();
  }
});

// The one-screen demo, end to end on a demo build: order on the phone pane, cook in the kitchen
// pane, see the dashboard pane count it, then Reset. And the phone layout's step tabs.
import { expect, test } from "@playwright/test";
import { kpiValue, orderAndPayOnPhone } from "./helpers";

const PHONE = 'iframe[title="Diner app on a phone, Table 4"]';
const KITCHEN = 'iframe[title="Kitchen board"]';
const DASHBOARD = 'iframe[title="Owner dashboard"]';

test.describe("desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("demo: order on the phone, cook it in the kitchen, see it on the dashboard", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/");
    await expect(page).toHaveURL(/\/demo$/);
    await expect(page.getByRole("heading", { name: "Live demo" })).toBeVisible();

    const phone = page.frameLocator(PHONE);
    const kitchen = page.frameLocator(KITCHEN);
    const dashboard = page.frameLocator(DASHBOARD);
    const before = await kpiValue(dashboard, "Orders");

    await orderAndPayOnPhone(phone, "Recruiter");
    // Zahid and Nabil pay their shares a moment after ours.
    await expect(phone.getByText("Paid. Your order is with the kitchen.")).toBeVisible({ timeout: 20_000 });

    // Watch the tracker before the kitchen acts, so it has to move live.
    await phone.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "My order" }).click();

    const newTicket = kitchen
      .getByRole("region", { name: "New", exact: true })
      .getByRole("article", { name: "Table 4" });
    await newTicket.getByRole("button", { name: "Start cooking" }).click();
    const cookingTicket = kitchen
      .getByRole("region", { name: "Cooking", exact: true })
      .getByRole("article", { name: "Table 4" });
    await cookingTicket.getByRole("button", { name: "Mark ready" }).click();

    await expect(phone.getByRole("list", { name: "Order steps" }).locator('[aria-current="step"]')).toContainText(
      "Ready",
    );

    await expect.poll(() => kpiValue(dashboard, "Orders"), { timeout: 15_000 }).toBe(before + 1);

    if (process.env.E2E_SCREENSHOTS === "1") {
      // The README's hero image: the whole first screen, header and guide included.
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: "docs/screenshots/demo-desktop.png" });
    }

    await page.getByRole("button", { name: "Reset demo" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Demo reset. Fresh data loaded." })).toBeVisible();
    await expect(phone.getByRole("heading", { name: "Who's eating?" })).toBeVisible();
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("demo: on a phone the steps switch panes", async ({ page }) => {
    await page.goto("/demo");
    const steps = page.getByRole("tablist", { name: "Demo steps" });
    const phoneTab = steps.getByRole("tab", { name: /Order on the phone/ });
    await expect(phoneTab).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(PHONE)).toBeVisible();

    await steps.getByRole("tab", { name: /Cook it in the kitchen/ }).click();
    await expect(page.locator(KITCHEN)).toBeVisible();
    await expect(page.locator(PHONE)).toBeHidden();

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    for (const tab of await steps.getByRole("tab").all()) {
      expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  });
});

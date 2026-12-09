// Steps both e2e suites share. `Page | FrameLocator` so they work on a whole page (real mode) and
// inside a /demo pane (an <iframe>) alike.
import { expect, type FrameLocator, type Page } from "@playwright/test";

type Surface = Page | FrameLocator;

/**
 * On the diner app at a table: join as `name`, add one Nasi Lemak Ayam, go to the cart, place the
 * order, pay my share and confirm on the simulated payment sheet.
 */
export async function orderAndPayOnPhone(phone: Surface, name: string): Promise<void> {
  await phone.getByLabel("Your name").fill(name);
  await phone.getByRole("button", { name: "Join table" }).click();
  await phone.getByRole("button", { name: "Add Nasi Lemak Ayam" }).click();
  await phone.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /^Cart/ }).click();
  await phone.getByRole("button", { name: /^Place order · / }).click();
  await phone.getByRole("button", { name: /^Pay my share · / }).click();
  await expect(phone.getByText("Simulated payment")).toBeVisible();
  await phone.getByRole("button", { name: "Pay now" }).click();
}

/** The number in the dashboard's KPI tile named `label` (its first <p>), digits only. */
export async function kpiValue(dashboard: Surface, label: string): Promise<number> {
  const value = dashboard.getByRole("region", { name: label, exact: true }).locator("p").first();
  const text = await value.textContent({ timeout: 30_000 });
  const digits = (text ?? "").replace(/\D/g, "");
  if (digits === "") throw new Error(`KPI "${label}" shows no number: ${JSON.stringify(text)}`);
  return Number(digits);
}

// Saves a full-page screenshot of every screen at phone width.
import { test } from "@playwright/test";

const ROUTES = ["tour", "seeker", "gateway", "provider/small-lab", "admin", "ownership", "about", "map"];

test("phone screenshots", async ({ page }, info) => {
  test.skip(info.project.name !== "phone-375", "phone only");
  for (const r of ROUTES) {
    await page.goto(`/${r}`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `screenshots/${r.replace("/", "-")}.png`, fullPage: true });
  }
});

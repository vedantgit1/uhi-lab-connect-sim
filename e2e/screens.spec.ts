// Saves a screenshot of every screen at 375px and 1280px (first viewport + full page at 375).
import { test } from "@playwright/test";

const ROUTES = ["tour", "seeker", "gateway", "provider/small-lab", "admin", "ownership", "about", "map"];

test("screenshots of all 8 routes", async ({ page }, info) => {
  const w = info.project.name === "phone-375" ? 375 : 1280;
  for (const r of ROUTES) {
    await page.goto(`/${r}`);
    await page.addStyleTag({ content: "*{animation:none!important;transition:none!important}" });
    await page.evaluate(() => document.fonts.ready);
    const name = r.replace("/", "-");
    await page.screenshot({ path: `screenshots/${name}-${w}.png`, fullPage: w === 375 });
  }
});

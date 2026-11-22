// Extra flows from the QA plan: the other three scenarios, consent revoke,
// language, large text, assisted booking, USSD, and a 14px minimum font check.
import { expect, test, type Page } from "@playwright/test";

const ROUTES = ["/tour", "/seeker", "/gateway", "/provider/small-lab", "/admin", "/ownership", "/about", "/map"];

function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}

for (const id of ["coldstart", "pricegaming", "privacy"] as const) {
  test(`scenario ${id}: guardrail holds`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/gateway");
    await page.getByTestId(`scenario-${id}`).click();
    await expect(page.getByTestId("scenario-result")).toContainText("Guardrail held");
    expect(errors).toEqual([]);
  });
}

async function bookToReport(page: Page) {
  await page.goto("/seeker");
  await page.getByTestId("signin-btn").click();
  await page.getByTestId("search-btn").click();
  await page.getByTestId("choose-lab-tulsi").click();
  await page.getByTestId("to-pay-btn").click();
  await page.getByTestId("pay-btn").click();
  for (let i = 0; i < 3; i++) await page.getByTestId("advance-status").click();
}

test("consent: doctor access granted, then revoked and logged", async ({ page }) => {
  const errors = trackErrors(page);
  await bookToReport(page);
  await page.getByTestId("review-consent").click();
  await expect(page.getByTestId("consent-screen")).toBeVisible();
  await page.getByTestId("allow-consent").click();
  await expect(page.getByTestId("audit-log")).toContainText("CONSENT_GRANTED");
  await page.getByTestId("revoke-consent").first().click();
  await expect(page.getByTestId("audit-log")).toContainText("CONSENT_REVOKED");
  expect(errors).toEqual([]);
});

test("language toggle shows Hindi and Marathi labels on the seeker", async ({ page }) => {
  await page.goto("/seeker");
  const lang = page.locator("#lang");
  await lang.selectOption("hi");
  await expect(page.locator("main div[lang=hi]").first()).toContainText("ABHA से साइन इन करें");
  await lang.selectOption("mr");
  await expect(page.locator("main div[lang=mr]").first()).toContainText("ABHA ने साइन इन करा");
  await lang.selectOption("en");
});

test("large text mode applies and does not cause horizontal scroll", async ({ page }) => {
  await page.goto("/seeker");
  await page.getByRole("button", { name: /large text/i }).click();
  await expect(page.locator("html.large-text")).toHaveCount(1);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("assisted booking requires verbal consent and records the worker", async ({ page }) => {
  await page.goto("/seeker");
  await page.getByTestId("assisted-toggle").check();
  await page.getByTestId("signin-btn").click();
  await expect(page.getByRole("alert").filter({ hasText: /verbal consent/i })).toBeVisible();
  await page.getByLabel(/read the consent text aloud/i).check();
  await page.getByTestId("signin-btn").click();
  await page.getByTestId("search-btn").click();
  await page.getByTestId("choose-lab-tulsi").click();
  await page.getByTestId("to-pay-btn").click();
  await page.getByTestId("pay-btn").click();
  await expect(page.getByText(/SIM-ASHA-0421/).first()).toBeVisible();
});

test("basic-phone USSD menu books a test", async ({ page }) => {
  await page.goto("/seeker");
  await page.getByRole("tab", { name: /basic phone/i }).click();
  const screen = page.getByTestId("ussd-screen");
  const send = async (v: string) => {
    await page.locator("#ussd-in").fill(v);
    await page.locator("#ussd-in").press("Enter");
  };
  await send("");
  await expect(screen).toContainText("Book lab test");
  await send("1");
  await send("2");
  await send("990001");
  await expect(screen).toContainText("Labs near you");
  await send("1");
  await send("1");
  await expect(screen).toContainText("Booked");
});

test("no text renders below 14px on any screen", async ({ page }) => {
  for (const r of ROUTES) {
    await page.goto(r);
    const small = await page.evaluate(() => {
      const out: string[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const n = walker.currentNode;
        const el = n.parentElement;
        if (!el || !n.textContent?.trim()) continue;
        if (el.closest(".sr-only,[aria-hidden=true],svg,script,style,noscript")) continue;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        const px = parseFloat(cs.fontSize);
        if (px < 13.5) out.push(`${px}px "${n.textContent.trim().slice(0, 30)}"`);
      }
      return out.slice(0, 5);
    });
    expect(small, `small text on ${r}`).toEqual([]);
  }
});

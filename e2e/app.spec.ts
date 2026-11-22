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

test("every screen shows the Simulation badge and has no console errors", async ({ page }) => {
  const errors = trackErrors(page);
  for (const r of ROUTES) {
    await page.goto(r);
    await expect(page.getByTestId("sim-badge")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `horizontal scroll on ${r}`).toBeLessThanOrEqual(1);
  }
  expect(errors).toEqual([]);
});

test("tour plays to the end", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/tour?speed=fast");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.getByTestId("tour-caption").scrollIntoViewIfNeeded();
  await expect(page.getByTestId("tour-done")).toBeVisible({ timeout: 20_000 });
  expect(errors).toEqual([]);
});

test("happy path: book an HbA1c test and receive the report in the health record", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/seeker");
  await page.getByTestId("signin-btn").click();
  await page.getByTestId("search-btn").click();
  await expect(page.getByTestId("offers")).toBeVisible();
  await expect(page.getByTestId("offers")).not.toContainText("CheapCheck");
  await page.getByTestId("choose-lab-tulsi").click();
  await page.getByTestId("to-pay-btn").click();
  await page.getByTestId("pay-btn").click();
  for (let i = 0; i < 3; i++) await page.getByTestId("advance-status").click();
  await page.getByTestId("review-consent").click();
  await expect(page.getByTestId("consent-screen")).toContainText("Purpose");
  await page.getByTestId("allow-consent").click();
  await expect(page.getByTestId("health-record")).toContainText("HbA1c");
  await expect(page.getByTestId("audit-log")).toContainText("CONSENT_GRANTED");

  await page.goto("/gateway");
  await expect(page.getByText("on_confirm").first()).toBeVisible();
  await page.goto("/provider/small-lab");
  await expect(page.getByTestId("lab-bookings")).toContainText("HbA1c");
  expect(errors).toEqual([]);
});

test("fraud scenario: an expired-licence lab is filtered by the registry", async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto("/gateway");
  await page.getByTestId("scenario-fraud").click();
  await expect(page.getByTestId("scenario-outcome")).toContainText("Blocked");
  await expect(page.getByTestId("scenario-result")).toContainText("Guardrail held");
  await expect(page.getByText(/CheapCheck Diagnostics failed: Licence expired/).first()).toBeVisible();
  expect(errors).toEqual([]);
});

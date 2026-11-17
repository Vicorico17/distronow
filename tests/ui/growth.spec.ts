import { expect, test } from "@playwright/test";

test("growth review, edit, approval reset, reload, export and archive work without API writes", async ({ page }) => {
  const errors: string[] = [];
  const apiRequests: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => { if (new URL(request.url()).pathname.startsWith("/api/")) apiRequests.push(request.url()); });
  await page.goto("/testing");
  await page.getByRole("link", { name: "Test Growth Suite" }).click();
  await expect(page.getByText("TEST SESSION · SAVED IN THIS BROWSER ONLY")).toBeVisible();
  await page.getByLabel("Brief, evidence, audience, and constraints").fill("Test our hotel marketing offer.");
  await page.getByRole("button", { name: "Create sample for review" }).click();
  const review = page.getByRole("region", { name: "Review saved work" });
  await expect(review.getByLabel("Result", { exact: true })).toHaveValue(/TEST SAMPLE/);
  await review.getByRole("button", { name: "Approve saved version" }).click();
  await expect(review.getByText("Status: approved", { exact: true })).toBeVisible();
  await review.getByLabel("Result", { exact: true }).fill("Updated and reviewed test content.");
  await expect(review.getByRole("button", { name: "Approve saved version" })).toBeDisabled();
  await review.getByRole("button", { name: "Save edit & return to review" }).click();
  await expect(review.getByText("Status: review", { exact: true })).toBeVisible();
  await review.getByRole("button", { name: "Approve saved version" }).click();
  await page.reload();
  await page.getByRole("button", { name: /Marketing strategy approved/ }).click();
  await expect(review.getByLabel("Result", { exact: true })).toHaveValue("Updated and reviewed test content.");
  const downloadEvent = page.waitForEvent("download");
  await review.getByRole("button", { name: "Export saved version" }).click();
  expect((await downloadEvent).suggestedFilename()).toMatch(/^strategy-.*\.md$/);
  await review.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(review.getByText("Status: archived", { exact: true })).toBeVisible();
  await expect(review.getByRole("button", { name: "Approve saved version" })).toBeDisabled();
  await page.screenshot({ path: "test-results/growth-review-desktop.png", fullPage: true });
  expect(errors).toEqual([]);
  expect(apiRequests).toEqual([]);
});

test("HTML audit measures pasted content and mobile layout fits", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/testing/growth");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("button", { name: /Measured HTML checks HTML audit/ }).click();
  await page.getByLabel("HTML document to audit").fill('<html lang="en"><title>Test hotel</title><h1>Welcome</h1><img src="x"></html>');
  await page.getByRole("button", { name: "Run HTML checks" }).click();
  await expect(page.getByLabel("Result", { exact: true })).toHaveValue(/Title: Test hotel/);
  await expect(page.getByLabel("Result", { exact: true })).toHaveValue(/missing alt attribute: 1/);
  const dimensions = await page.evaluate(() => ({ viewport: innerWidth, width: document.documentElement.scrollWidth }));
  expect(dimensions.width).toBeLessThanOrEqual(dimensions.viewport);
  await page.screenshot({ path: "test-results/growth-mobile.png", fullPage: true });
  await page.getByRole("button", { name: "Clear test records" }).click();
  await expect(page.getByRole("heading", { name: "Saved work (0)" })).toBeVisible();
});

test("growth API rejects cross-origin, invalid and oversized requests before storage", async ({ request }) => {
  const path = "/api/projects/00000000-0000-4000-8000-000000000000/growth";
  expect((await request.post(path, { headers: { origin: "https://unrelated.example" }, data: {} })).status()).toBe(403);
  expect((await request.post(path, { headers: { origin: "http://127.0.0.1:3104" }, data: { action: "invalid" } })).status()).toBe(400);
  expect((await request.post(path, { headers: { origin: "http://127.0.0.1:3104" }, data: "x".repeat(100001) })).status()).toBe(413);
});

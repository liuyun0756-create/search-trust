import type { Page } from "@playwright/test";
import { expect, test } from "./support/journey-test";
import { E2E_IDS } from "./fixtures/ids";
import { gridStatus, services } from "./fixtures/local-grid";
import { preflightFixture } from "./fixtures/preflight";
import { defaultPlanningSettings } from "../src/lib/planning-settings/contracts";

async function openEditor(page: Page) {
  let revision = 0, settings: unknown = defaultPlanningSettings(), caseId = "", useGrid = false;
  await page.route("**/api/v2/**", async (route) => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (path === "/api/v2/preflight") return route.fulfill({ json: { ...preflightFixture,
      target_keyword_suggestions: { schema_version: "v22_keyword_suggestions_v1", items: [
        { source: "site_service_link", ref: "site:link:1", text: "HVAC", profile_url: null },
      ] },
    } });
    if (path.endsWith("/planning-settings")) {
      caseId = path.split("/")[4];
      if (request.method() === "PUT") {
        const body = request.postDataJSON();
        expect(body.expectedRevision).toBe(revision++);
        settings = { ...body.settings, keyword_confirmation: {
          confirmed_by: E2E_IDS.userId, confirmed_at: new Date().toISOString(),
        } };
      }
      return route.fulfill({ json: { caseId, siteUrl: E2E_IDS.siteUrl, revision, settings } });
    }
    if (path.endsWith("/prospect-workflow") && request.method() === "POST")
      useGrid = !!request.postDataJSON().local_rank_grid;
    if (useGrid && path.startsWith("/api/v2/competitors/tasks/")) {
      const status = gridStatus(), job = path.split("/").pop()!;
      return route.fulfill({ json: { ...status, discovery_job_id: job,
        result: { ...status.result, case_id: caseId, discovery_id: job } } });
    }
    return route.fallback();
  });
  await page.goto("/e2e/target-keywords?view=map");
  await page.getByLabel("Business website").fill("searchtrust-e2e.example.invalid");
  await page.getByRole("button", { name: /Check this prospect/ }).click();
  await expect(page.getByLabel("Plumbing", { exact: true })).toHaveValue("plumber");
  await expect(page.getByLabel("Heating & cooling", { exact: true })).toHaveValue("AC repair");
}

const start = (page: Page) => page.getByRole("button", { name: "Start analysis · uses 1 credit" });
const noOverflow = async (page: Page) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
};

test("map terms, keyboard replacement and confirmed choices survive reload at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openEditor(page);
  const heating = page.getByLabel("Heating & cooling", { exact: true });
  await heating.fill("furnace repair Austin, TX");
  await expect(page.getByText("Leave out the city. We check the area by location.")).toBeVisible();
  await expect(start(page)).toBeDisabled();
  await heating.fill("  PLUMBER ");
  await expect(page.getByText("Use a different search term for each service.")).toBeVisible();
  await expect(start(page)).toBeDisabled();
  await heating.fill("furnace repair");
  await page.getByLabel("Target keyword 2", { exact: true }).fill("emergency water heater repair Austin");
  await page.reload();
  await expect(heating).toHaveValue("furnace repair");
  const term = page.getByLabel("Target keyword 2", { exact: true });
  await expect(term).toHaveValue("emergency water heater repair Austin");
  expect(await term.evaluate((el) => el.closest("fieldset")!.getBoundingClientRect().right)).toBeLessThan(390);
  await expect(start(page)).toBeEnabled();
  await noOverflow(page);
  const requested = page.waitForRequest((r) => r.url().endsWith("/prospect-workflow"));
  await start(page).press("Enter");
  expect((await requested).postDataJSON().local_rank_grid).toEqual(services);
  await expect(page.getByText("Furnace repair: top 10 at 3 of 9 points")).toBeVisible();
  const panel = page.getByRole("region", { name: "Local competitors" });
  await expect(panel).toContainText("Ahead of SearchTrust E2E Plumbing at 9 of 9 points.");
  await expect(panel).not.toContainText(/ahead of you/i);
  await expect(page.getByText("Market panel · not from the grid")).toHaveCount(2);
  const boxes = page.getByRole("checkbox");
  await expect(boxes).toHaveCount(6);
  for (let i = 0; i < 3; i++) await expect(boxes.nth(i)).toBeChecked();
  await expect(boxes.nth(3)).toBeDisabled();
  await boxes.nth(2).press("Space");
  await page.keyboard.press("Tab");
  await expect(boxes.nth(3)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(boxes.nth(2)).toBeDisabled();
  await noOverflow(page);
  await page.reload();
  await expect(boxes.nth(3)).toBeChecked();
  await expect(boxes.nth(2)).not.toBeChecked();
  await page.getByRole("button", { name: "Confirm 3 competitors" }).press("Enter");
  const generate = page.getByRole("button", { name: "Generate Prospect report" });
  // Restored planning settings load asynchronously. press() does not wait for enablement.
  await expect(generate).toBeEnabled();
  const analyzing = page.waitForRequest((r) => r.url().endsWith("/api/v2/analyze"));
  await generate.press("Enter");
  const analysis = (await analyzing).postDataJSON();
  expect(analysis.local_rank_grid).toEqual(services);
  expect(analysis.competitors.map((c: { business_name: string }) => c.business_name))
    .toEqual(["Synthetic Competitor 1", "Synthetic Competitor 2", "Alternate 1"]);
});

test("removing both services omits the grid and restores the original industry confirmation", async ({ page }) => {
  await openEditor(page);
  await page.getByRole("button", { name: "Remove Heating & cooling from the map" }).press("Enter");
  await expect(page.getByLabel("Plumbing", { exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Remove Plumbing from the map" }).press("Enter");
  await expect(page.getByRole("button", { name: "Restore removed services" })).toBeFocused();
  await page.reload();
  await expect(page.getByText(/No services selected/)).toBeVisible();
  const requested = page.waitForRequest((r) => r.url().endsWith("/prospect-workflow"));
  await start(page).click();
  expect((await requested).postDataJSON()).not.toHaveProperty("local_rank_grid");
  await expect(page.getByRole("region", { name: "Local competitors" })).toHaveCount(0);
  await page.getByRole("button", { name: "Continue with these local peers" }).click();
  const analyzing = page.waitForRequest((r) => r.url().endsWith("/api/v2/analyze"));
  await page.getByRole("button", { name: "Generate Prospect report" }).click();
  expect((await analyzing).postDataJSON()).not.toHaveProperty("local_rank_grid");
});

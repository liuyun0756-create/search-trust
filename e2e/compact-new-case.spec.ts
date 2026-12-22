import { test, expect } from "./support/journey-test";
import { preflightFixture } from "./fixtures/preflight";
import { E2E_IDS } from "./fixtures/ids";
import { defaultPlanningSettings } from "../src/lib/planning-settings/contracts";

test.use({ viewport: { width: 1440, height: 1000 } });
test("one review screen saves the signed branch, but never starts on load or edit", async ({
  page,
}) => {
  let settings: unknown = defaultPlanningSettings(),
    revision = 0,
    charges = 0;
  const name = "Hill Country Plumbing & HVAC",
    domain = "hillcountry.example",
    url = "https://" + domain + "/",
    profile = "https://www.google.com/maps?cid=123456789123456789";
  const base = preflightFixture.identity_candidates[0];
  const ref = "123456789123456789";
  const evidence_token =
    Buffer.from(
      JSON.stringify({
        auto_policy: "unique_cid_domain_v1",
        preflight_id: preflightFixture.preflight_id,
        domain,
        entity_keys: { cid: ref },
        branch_ref: ref,
        public_gbp_url: profile,
        auto_market: base.business.primary_location,
      }),
    ).toString("base64url") + ".test";
  let receipts = 0;
  await page.route("**/api/v2/cases/*/branch-confirmation", (route) => {
    expect(route.request().postDataJSON()).toEqual({
      automatic: true,
      evidence_token,
    });
    receipts++;
    return route.fulfill({
      json: {
        id: "6203b980-644b-41ec-9a0e-bb63a8e0bfc6",
        revision: 1,
        source: "automatic",
        public_gbp_url: profile,
        case_id: new URL(route.request().url()).pathname.split("/")[4],
        expires_at: "2099-01-01T00:00:00Z",
      },
    });
  });
  await page.route("**/api/v2/preflight", (route) =>
    route.fulfill({
      json: {
        ...preflightFixture,
        normalized_site_url: url,
        branch_options: [
          {
            ref,
            name,
            address: null,
            domain_matched: true,
            phone_matched: false,
            public_gbp_url: profile,
            evidence_token,
          },
        ],
        identity_candidates: [
          {
            ...base,
            gbp_website_domain: domain,
            field_comparisons: base.field_comparisons.map((c) =>
              c.field === "business_name"
                ? { ...c, site_value: name, gbp_value: name }
                : c,
            ),
            business: {
              ...base.business,
              site_url: url,
              normalized_domain: domain,
              business_name: name,
              public_gbp_url: profile,
            },
          },
        ],
        service_candidates: [
          { ...preflightFixture.service_candidates[0], value: name },
        ],
        target_keyword_suggestions: {
          schema_version: "v22_keyword_suggestions_v1",
          items: [
            {
              source: "matched_gbp_category",
              text: "Plumber",
              ref: "gbp:category",
              profile_url: profile,
            },
            {
              source: "site_service_link",
              ref: "site:link:1",
              text: "HVAC",
              profile_url: null,
            },
          ],
        },
      },
    }),
  );
  await page.route("**/api/v2/cases/*/planning-settings", (route) => {
    const req = route.request();
    if (req.method() === "PUT") {
      const body = req.postDataJSON();
      settings = {
        ...body.settings,
        keyword_confirmation: {
          confirmed_by: E2E_IDS.userId,
          confirmed_at: new Date().toISOString(),
        },
      };
      revision++;
    }
    return route.fulfill({
      json: {
        caseId: new URL(req.url()).pathname.split("/")[4],
        siteUrl: url,
        revision,
        settings,
      },
    });
  });
  await page.route("**/api/v2/cases/*/prospect-workflow", (route) => {
    charges++;
    return route.abort();
  });

  await page.goto("/e2e/target-keywords?view=industry");
  await page
    .getByLabel("Business website")
    .pressSequentially(domain, { delay: 90 });
  await page.getByRole("button", { name: /Check this prospect/ }).click();

  const button = page.getByRole("button", {
    name: "Start analysis · uses 1 credit",
  });
  await expect(
    page.getByText("Matched to this Google profile"),
  ).toBeVisible();
  await expect(page.locator('header a[href="/"]')).toHaveCount(1);
  await expect(page.getByRole("button",{name:"Change confirmed branch"})).toBeHidden();
  await page.getByText("Not this business?").click();
  await expect(page.getByRole("button",{name:"Change confirmed branch"})).toBeVisible();
  await expect(page.getByRole("button",{name:"Continue without customer reviews"})).toBeVisible();
  await page.getByText("Not this business?").click();
  expect(receipts).toBe(1);
  await expect(button).toBeEnabled();
  await expect(page.getByText("Step 2 of 2")).toBeVisible();
  await expect(
    page.getByText("Pending SEO confirmation", { exact: false }),
  ).toHaveCount(0);
  await page.getByText("View match details").click();
  await page
    .getByLabel("Target keyword 2", { exact: true })
    .fill("pipe repair Austin");
  expect(charges).toBe(0);
  expect(revision).toBe(0);
});

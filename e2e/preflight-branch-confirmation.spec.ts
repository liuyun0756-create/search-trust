import {test,expect,openProspectStart} from "./support/journey-test";
import {preflightFixture,E2E_BUSINESS,E2E_LATER} from "./fixtures/preflight";
import {E2E_IDS} from "./fixtures/ids";
import {randomUUID} from "node:crypto";

test("a new Case can confirm a saved GBP branch before the paid entry", async ({page}, info) => {
  let reservations = 0;
  const profile = E2E_BUSINESS.public_gbp_url!;
  await page.route("**/api/v2/preflight", route => route.fulfill({json:{...preflightFixture,gbp_lookup_reason:"site_map_link_address_only",branch_options:[{
    ref:"42",public_gbp_url:profile,name:"SearchTrust E2E Plumbing",address:"12 Example St, Austin, TX",
    domain_matched:true,phone_matched:true,evidence_token:"synthetic-preflight-proof",
  }]}}));
  await page.route("**/api/v2/cases/*/branch-confirmation", route => {
    const body = route.request().postDataJSON();
    expect(body).toMatchObject({evidence_token:"synthetic-preflight-proof",reason:"Domain and phone verified",operating_mode:null,customers_can_visit:false});
    const caseId = new URL(route.request().url()).pathname.split("/")[4];
    return route.fulfill({json:{id:randomUUID(),case_id:caseId,revision:1,public_gbp_url:profile,expires_at:E2E_LATER}});
  });
  await page.route("**/api/v2/cases/*/prospect-workflow", route => {
    reservations++;
    return route.fulfill({status:500,json:{error:{code:"UNEXPECTED_PAID_ENTRY"}}});
  });
  await openProspectStart(page);
  const area = page.getByRole("region",{name:"Google Business Profile"});
  await expect(area.getByText(/The website’s Maps link pointed to a street address/)).toBeVisible();
  await expect(page.getByText(/this report won’t include customer reviews/)).toBeVisible();
  await area.getByRole("button",{name:"Choose a branch"}).click();
  await area.getByLabel("Google Business Profile",{exact:true}).selectOption("42");
  await expect(area.getByText("Website domain matches · Phone matches")).toBeVisible();
  await expect(area.getByText(/Choose an operating model and confirm that customers can visit/)).toBeVisible();
  await expect(area.getByRole("button",{name:"Save branch confirmation"})).toBeDisabled();
  await area.getByRole("textbox",{name:"Confirmation reason"}).fill("Domain and phone verified");
  await page.screenshot({path:info.outputPath("new-case-confirm-gbp-branch.png"),fullPage:true});
  await area.getByRole("button",{name:"Save branch confirmation"}).click();
  await expect(area.getByRole("status")).toHaveText("Branch saved. It will apply only if the report evidence still matches.");
  await expect(page.getByRole("button",{name:"Start analysis · uses 1 credit"})).toBeEnabled();
  await expect(area.getByRole("heading",{name:"SearchTrust E2E Plumbing"})).toBeVisible();
  await expect(area).not.toContainText(/Revision|Valid until|saved preflight evidence/i);
  await expect(page.getByText(/this report won’t include customer reviews/)).toHaveCount(0);
  expect(reservations).toBe(0);
  expect(JSON.parse(await page.evaluate(() => sessionStorage.getItem("searchtrust:v2.2:new-case-draft") ?? "{}")).branch_confirmation)
    .toMatchObject({public_gbp_url:profile});
  await area.getByRole("button",{name:"Change confirmed branch"}).click();
  await expect(page.getByText(/this report won’t include customer reviews/)).toBeVisible();
  await area.getByRole("button",{name:"Continue without customer reviews"}).click();
  await expect(page.getByRole("button",{name:"Start analysis · uses 1 credit"})).toBeEnabled();
  expect(reservations).toBe(0);
});

for(const scenario of ["retry", "refresh", "expiry"])test("automatic profile save before reserve · "+scenario, async({page})=>{
  const interrupted = scenario === "retry";
  if (scenario === "expiry") await page.clock.install();
  const cid="9308775580876614598", profile="https://www.google.com/maps?cid="+cid;
  const token=Buffer.from(JSON.stringify({auto_policy:"unique_cid_domain_v1",branch_ref:cid,entity_keys:{cid},
    preflight_id:preflightFixture.preflight_id,domain:E2E_BUSINESS.normalized_domain,auto_market:E2E_BUSINESS.primary_location,
    public_gbp_url:profile})).toString("base64url")+"."+"a".repeat(64);
  const branch={ref:cid,public_gbp_url:profile,name:E2E_BUSINESS.business_name,address:"12 Example St, Austin, TX",
    domain_matched:true,phone_matched:true,evidence_token:token};
  let calls=0,charges=0;
  await page.route("**/api/v2/preflight",route=>route.fulfill({json:{...preflightFixture,
    identity_candidates:[{...preflightFixture.identity_candidates[0],business:{...E2E_BUSINESS,public_gbp_url:profile}}],
    branch_options:[branch]}}));
  await page.route("**/api/v2/cases/*/prospect-workflow",route=>{charges++;return route.abort();});
  await page.route("**/api/v2/cases/*/branch-confirmation",route=>{
    calls++;
    expect(route.request().postDataJSON()).toEqual({automatic:true,evidence_token:token});
    if(interrupted && calls===1)return route.abort();
    return route.fulfill({json:{id:randomUUID(),case_id:new URL(route.request().url()).pathname.split("/")[4],revision:1,
      public_gbp_url:profile,expires_at:scenario === "expiry" ? new Date(Date.now()+900_000).toISOString() : E2E_LATER,source:"automatic"}});
  });
  await openProspectStart(page);
  const start=page.getByRole("button",{name:"Start analysis · uses 1 credit"});
  if(interrupted){
    await expect(page.getByRole("button",{name:"Retry save"})).toBeVisible();
    await expect(start).toBeDisabled();
    await page.getByRole("button",{name:"Retry save"}).click();
  }
  const saved=page.getByText(/Matched to this Google profile/);
  await expect(saved).toBeVisible();
  await expect(page.getByRole("region",{name:"Google Business Profile"})).not.toContainText(/Revision|Valid until|No visit or operating model/i);
  await expect(start).toBeEnabled();
  if (scenario === "expiry") {
    await page.clock.fastForward(901_000);
    const panel = page.getByRole("region", {name: "Google Business Profile"});
    await expect(panel.getByRole("alert")).toContainText("Run the free check again to include customer reviews");
    await expect(panel).not.toContainText(/Confirm GBP branch|saved preflight evidence|Valid until/i);
    await expect(start).toBeEnabled();
    expect(calls).toBe(1);
    expect(charges).toBe(0);
    return;
  }
  await page.reload();
  await expect(saved).toBeVisible();
  await page.getByText("Not this business?").click();
  await page.getByRole("button",{name:"Continue without customer reviews"}).click();
  await page.reload();
  await expect(page.getByText(/this report won’t include customer reviews/)).toBeVisible();
  expect(calls).toBe(interrupted?2:1);
  expect(charges).toBe(0);
});

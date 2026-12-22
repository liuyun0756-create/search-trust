import { expect, it } from "vitest";
import { preflightFixture as fixture } from "../../../e2e/fixtures/preflight";
import { primaryService } from "./primary-service";

const business = fixture.identity_candidates[0].business;
const sample = { ...fixture, service_candidates: [{ ...fixture.service_candidates[0], value: business.business_name }] };
const category = {text:"Plumber", source:"matched_gbp_category" as const, profile_url: business.public_gbp_url!,ref:"gbp:category"};
const site = {text:"Drain cleaning",source:"site_service_link" as const,profile_url:null,ref:"site:link:1"};
it("uses the first category of this profile, not the first extraction", () => {
  expect(primaryService({...sample,target_keyword_suggestions:{schema_version:"v22_keyword_suggestions_v1",
    items:[site,category,{...category,text:"HVAC contractor"}]}})).toBe("Plumber");
});
it("ignores another listing and falls back to the first site service", () => {
  expect(primaryService({...sample,target_keyword_suggestions:{schema_version:"v22_keyword_suggestions_v1",
    items:[{...category,profile_url:"https://www.google.com/maps?cid=123"},site]}})).toBe("Drain cleaning");
});
it("leaves brand-only input blank rather than inventing a trade",()=>{
  expect(primaryService(sample)).toBe("");
});
it("keeps the first real site service ahead of unrelated navigation", () => {
  expect(primaryService({...fixture,target_keyword_suggestions:{schema_version:"v22_keyword_suggestions_v1",
    items:[site]}})).toBe("Emergency plumbing");
});

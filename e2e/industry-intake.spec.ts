import {test,expect} from './support/journey-test';
import {preflightFixture} from './fixtures/preflight';
import {E2E_IDS} from './fixtures/ids';
import {defaultPlanningSettings} from '../src/lib/planning-settings/contracts';
import type {Page} from '@playwright/test';

const fresno = {
 name:"Fresno Plumbing & Heating Inc", service:"Plumber", cid:"12978353145315488362",
 market:{display_name:"Fresno, CA, US",country_code:"US",region:"CA",city:"Fresno",postal_code:"93727",latitude:null,longitude:null},
 domain:"fresnoplumbinginc.com",
};
const conflicts = [
 {...fresno,entered:"fresno.plumbing",market:{...fresno.market,latitude:36.7732868,longitude:-119.69779469999999}},
 {entered:"nextdoor.com",domain:"nextdoorgaragedoorservices.com",cid:"8147147397981762509",
  name:"Next Door Garage Door Service",service:"Garage door supplier",
  market:{display_name:"Tacoma, WA, US",country_code:"US",region:"WA",city:"Tacoma",postal_code:"98402",latitude:47.2385734,longitude:-122.440742}},
];

async function check(page:Page, sample:typeof fresno|typeof conflicts[number], chooseModel=false) {
 const domain = "entered" in sample ? sample.entered : sample.domain;
 const site = "https://" + domain + "/";
 const base = preflightFixture.identity_candidates[0];
 await page.route("**/api/v2/preflight",route=>route.fulfill({json:{
  ...preflightFixture,normalized_site_url:site,
  identity_candidates:[{...base,...(domain===sample.domain?{}:{gbp_website_domain:sample.domain,confidence:"low",requires_confirmation:true}),
   business:{...base.business,site_url:site,normalized_domain:domain,business_name:sample.name,
    primary_location:sample.market,public_gbp_url:"https://www.google.com/maps?cid="+sample.cid}}],
  market_candidates:[{...preflightFixture.market_candidates[0],market:sample.market}],
  service_candidates:[{...preflightFixture.service_candidates[0],value:sample.service}],
  target_keyword_suggestions:{schema_version:"v22_keyword_suggestions_v1",items:[
   {source:"site_service_link",ref:"site:link:1",text:"HVAC",profile_url:null}]},
 }}));
 await page.goto("/e2e/target-keywords?view=industry");
 await page.getByLabel("Business website").fill(domain);
 await page.getByRole("button",{name:/Check this prospect/}).click();
 if(chooseModel){
  const model=page.getByRole("combobox",{name:"Operating model"});
  await expect(model).toHaveValue("");
  await model.selectOption("service_area");
 }
 await page.getByRole("button",{name:/Continue with this scope/}).click();
}

for (const sample of conflicts) {
 test(sample.entered+" — domain conflict stops a new Case before reservation",async({page})=>{
  const writes:string[]=[];
  page.on("request",r=>{if(r.method()==="POST"&&/\/api\/v2\/(cases|analyze)/.test(r.url())) writes.push(r.url());});
  await check(page,sample);
  await expect(page.getByRole("alert").filter({hasText:"This Google profile lists"})).toContainText(sample.domain+", not "+sample.entered);
  await expect(page.getByRole("button",{name:/Start analysis/})).toHaveCount(0);
  expect(writes).toEqual([]);
 });
}

test("duplicate Fresno Case — one saved market across planning, discovery and analysis", async({page})=>{
 const saved={...fresno.market,region:"California",display_name:"Fresno, California, US"};
 const caseId=E2E_IDS.caseId;
 const queries=["Plumber Fresno","water heater repair Fresno","drain cleaning Fresno","repiping Fresno",
  "HVAC contractor Fresno","AC repair Fresno","furnace repair Fresno","AC installation Fresno","Plumber near me"];
 let settings:unknown=defaultPlanningSettings(),revision=0,charges=0;
 await page.route("**/api/v2/**",async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(path==="/api/v2/cases"&&request.method()==="POST"){
   expect(request.postDataJSON().target_market).toEqual(fresno.market);
   return route.fulfill({status:409,json:{error:{code:"CASE_ALREADY_EXISTS",case_id:caseId,status:"active"}}});
  }
  if(path==="/api/v2/cases/"+caseId)return route.fulfill({json:{id:caseId,status:"active",target_market:saved}});
  if(path.endsWith("/planning-settings")){
   if(request.method()==="PUT"){
    const body=request.postDataJSON();
    settings={...body.settings,keyword_confirmation:{confirmed_by:E2E_IDS.userId,confirmed_at:new Date().toISOString()}};
    expect(body.settings.target_keywords.map((k:{query:string})=>k.query)).toEqual(queries);
    revision++;
   }
   return route.fulfill({json:{caseId,siteUrl:"https://"+fresno.domain+"/",revision,settings}});
  }
  if(path.endsWith("/prospect-workflow")&&request.method()==="POST"){
   expect(request.postDataJSON()).toMatchObject({case_id:caseId,target_market:saved,queries});
   charges++;
  }
  return route.fallback();
 });
 await check(page,fresno);
 await page.getByRole("button",{name:"Use saved market: Fresno, California, US"}).click();
 expect(charges).toBe(0);
 for(const [i,word] of queries.entries()) await page.getByLabel("Target keyword "+(i+1),{exact:true}).fill(word);
 await page.getByRole("checkbox",{name:"I confirm these exact target keywords and their order."}).check();
 await page.getByRole("button",{name:"Confirm target keywords & continue"}).click();
 await page.getByRole("button",{name:"Start analysis · uses 1 credit"}).click();
 await page.getByRole("button",{name:"Continue with these local peers"}).click();
 const submitted=page.waitForRequest(r=>r.url().endsWith("/api/v2/analyze")&&r.method()==="POST");
 await page.getByRole("button",{name:"Generate Prospect report"}).click();
 expect((await submitted).postDataJSON()).toMatchObject({case_id:caseId,target_market:saved,queries});
 await expect(page).toHaveURL(new RegExp("/cases/"+caseId+"/reports/"+E2E_IDS.reportId),{timeout:20_000});
 expect(charges).toBe(1);
});

test("a corrected garage-door website uses the standard keyword step for an enrolled user",async({page})=>{
 const garage=conflicts[1];
 await page.route("**/api/v2/cases/*/planning-settings",route=>route.fulfill({json:{
  caseId:new URL(route.request().url()).pathname.split("/")[4],siteUrl:"https://"+garage.domain+"/",
  revision:0,settings:defaultPlanningSettings(),
 }}));
 await check(page,{name:garage.name,service:garage.service,cid:garage.cid,domain:garage.domain,
  market:{...garage.market,latitude:null,longitude:null}},true);
 await expect(page.getByRole("heading",{name:"Target keywords (3–5)"})).toBeVisible();
 await expect(page.getByLabel("Target keyword 1",{exact:true})).toHaveValue("Garage door supplier Tacoma");
 await expect(page.getByLabel("Target keyword 6",{exact:true})).toHaveCount(0);
});

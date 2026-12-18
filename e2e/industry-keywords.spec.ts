import {test,expect} from './support/journey-test';
import {preflightFixture} from './fixtures/preflight';
import {defaultPlanningSettings} from '../src/lib/planning-settings/contracts';
import {canonicalDigest} from '../src/lib/verified-analysis-v22/digest';
import fixture from '../src/lib/report-capability/fixtures/version-matrix/v26.json';

test('nine confirmed queries survive automatic selection and reload and reach the mock analysis',async({page})=>{
 let revision=0,settings:unknown=defaultPlanningSettings(),confirmed:string[]=[],discovered:string[]=[];
 await page.route('**/api/v2/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(path==='/api/v2/preflight')return route.fulfill({json:{...preflightFixture,
   target_keyword_suggestions:{schema_version:'v22_keyword_suggestions_v1',items:[
    {source:'site_service_link',ref:'site:link:1',text:'HVAC',profile_url:null}
   ]}}});
  if(path.endsWith('/planning-settings')){
   const caseId=path.split('/')[4];
   if(request.method()==='PUT'){
    const body=request.postDataJSON();expect(body.expectedRevision).toBe(revision);revision++;
    settings={...body.settings,keyword_confirmation:{confirmed_by:fixture.report.input_manifest.user_id,confirmed_at:new Date().toISOString()}};
    confirmed=body.settings.target_keywords.map((k:{query:string})=>k.query);
   }
   return route.fulfill({json:{caseId,siteUrl:'https://searchtrust-e2e.example.invalid/',revision,settings}});
  }
  if(path.endsWith('/prospect-workflow')&&request.method()==='POST'){
   discovered=request.postDataJSON().queries;
   expect(discovered).toHaveLength(9);expect(discovered).toEqual(confirmed);
  }
  // Let the shared local router register the actual job ID for subsequent polls.
  return route.fallback();
 });
 await page.goto('/e2e/target-keywords?view=industry');
 await page.getByLabel('Business website').fill('searchtrust-e2e.example.invalid');
 await page.getByRole('button',{name:/Check this prospect/}).click();
 await page.getByRole('button',{name:/Continue with this scope/}).click();
 await expect(page.getByRole('heading',{name:'Target keywords (3–10)'})).toBeVisible();
 await expect(page.getByLabel('Target keyword 9',{exact:true})).toHaveValue('Plumber near me');
 await page.getByLabel('Target keyword 4',{exact:true}).fill('pipe repair Austin');
 await page.getByRole('checkbox',{name:'I confirm these exact target keywords and their order.'}).check();
 await page.getByRole('button',{name:'Confirm target keywords & continue'}).click();
 await page.getByRole('button',{name:'Start analysis · uses 1 credit'}).click();
 await page.getByRole('button',{name:'Continue with these local peers'}).click();
 const locked=page.getByRole('region',{name:'Confirmed target keywords'});
 await expect(locked).toBeVisible();await page.reload();await expect(locked).toBeVisible();
 expect(discovered[3]).toBe('pipe repair Austin');
 for(const word of discovered)await expect(locked.getByText(word,{exact:true})).toBeVisible();
 const submitted=page.waitForResponse(r=>r.url().endsWith('/api/v2/analyze')&&r.request().method()==='POST');
 await page.getByRole('button',{name:'Generate Prospect report'}).click();
 const response=await submitted;
 expect(response.status()).toBe(202);
 const req=response.request();
 expect(req.headers()['x-searchtrust-job-id']).toBeTruthy();
 expect((await response.json()).job_id).toBe(req.headers()['x-searchtrust-job-id']);
 expect(req.postDataJSON().queries).toEqual(discovered);
 expect(req.headers()['x-searchtrust-keyword-digest']).toBe(canonicalDigest(discovered));
});

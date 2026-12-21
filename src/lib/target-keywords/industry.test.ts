import {expect, it,vi} from "vitest";
import {industryPlan,supportsIndustry} from "./industry";
import {industryAccount} from "./config";
import {checkedKeywordQueries} from "./contracts";

const scope={primary_service:"Plumber",target_market:{country_code:"US",city:"Fresno",region:"CA",display_name:"Fresno",postal_code:null,latitude:null,longitude:null}};
it("requires explicit account membership, not a substring or a client flag",()=>{
 try {
  vi.stubEnv("V26_ACCOUNT_IDS",""); expect(industryAccount("one")).toBe(false);
  vi.stubEnv("V26_ACCOUNT_IDS"," one, two ");expect(industryAccount("one")).toBe(true);
  expect(industryAccount("on")).toBe(false);
 }finally{vi.unstubAllEnvs()}
});
it("allows all authenticated accounts only with the standalone all setting", () => {
  try {
    vi.stubEnv("V26_ACCOUNT_IDS", " all ");
    expect(industryAccount("one")).toBe(true);
    expect(industryAccount("two")).toBe(true);
    expect(industryAccount("")).toBe(false);
    expect(industryAccount("  ")).toBe(false);
    for (const value of ["ALL", "*", "all,", "all,one", "one,all", "one"]) {
      vi.stubEnv("V26_ACCOUNT_IDS", value);
      expect(industryAccount("two")).toBe(false);
    }
    vi.stubEnv("V26_ACCOUNT_IDS", "one");
    expect(industryAccount("one")).toBe(true);
    vi.stubEnv("V26_ACCOUNT_IDS", undefined);
    expect(industryAccount("one")).toBe(false);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("suggests two lines, six service terms and one near me; existing lists keep their cap",()=>{
 const terms=industryPlan(scope,["Furnace repair","duct cleaning","HVAC contractor","plumbing repair"]).map(k=>k.query);
 expect(terms).toHaveLength(9);
 expect(terms.filter(q=>q.endsWith(" Fresno"))).toHaveLength(8);
 expect(terms).toContain("Plumber near me");
 expect(terms).toContain("duct cleaning Fresno");
 expect(terms).toContain("plumbing repair Fresno");
 expect(checkedKeywordQueries(terms)).toBeNull();
 expect(checkedKeywordQueries(terms,10)).toEqual(terms);
 expect(checkedKeywordQueries(terms.slice(1),10)).toEqual(terms.slice(1));
});
it("does not invent a second line or apply the playbook outside supported markets",()=>{
 const ca={...scope,target_market:{...scope.target_market,country_code:"CA",city:"Montréal"}};
 expect(industryPlan(ca,[])).toHaveLength(6);
 expect(industryPlan(ca,["chauffage"])[0].query).toBe("Plumber Montréal");
 expect(industryPlan({...scope,primary_service:"Tours"},[])).toEqual([]);
 expect(industryPlan({...scope,target_market:{...scope.target_market,country_code:"GB"}},[])).toEqual([]);
});

it("routes a non-trade service through the existing 3–5 keyword flow even for pilot users",()=>{
 expect(supportsIndustry(scope)).toBe(true);
 expect(supportsIndustry({...scope,primary_service:"Garage door supplier"})).toBe(false);
 expect(supportsIndustry({...scope,primary_service:"Heating-and-cooling HVAC"})).toBe(true);
});

it("reserves slots for Allbritten's additional homepage lines within the keyword limit",()=>{
 const lines=["electrical services","ventilation services","commercial hvac","electrical services"];
 const items=industryPlan(scope,["HVAC contractor","plumbing repair"],lines.map((text,i)=>({text,ref:"site:line:"+i})));
 const queries=items.map(k=>k.query);
 expect(queries.length).toBeLessThanOrEqual(10);
 expect(new Set(queries).size).toBe(queries.length);
 expect(queries).toEqual(expect.arrayContaining(["Plumber Fresno","HVAC contractor Fresno",...lines.slice(0,3).map(s=>s+" Fresno")]));
 expect(queries).toContain("Plumber near me");
});

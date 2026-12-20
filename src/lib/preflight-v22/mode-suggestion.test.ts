import {expect,it} from "vitest";
import {preflightFixture,E2E_MARKET} from "../../../e2e/fixtures/preflight";
import {suggestedMode} from "./mode-suggestion";

it("uses only supported markets and defers to explicit, non-conflicting evidence",()=>{
 const check=(site:string|null,gbp:string|null)=>suggestedMode({...preflightFixture.identity_candidates[0],
   field_comparisons:[{field:"service_area",site_value:site,gbp_value:gbp,status:"error",reason:"fixture"}]},
   "HVAC contractor",{...E2E_MARKET,country_code:"CA"});
 expect(check(null,"storefront")).toEqual({source:"industry",value:"service_area"});
 expect(check("storefront","storefront").value).toBe("storefront");
 expect(check("storefront","service_area").value).toBeUndefined();
 expect(check("hybrid",null).value).toBe("hybrid");
 expect(suggestedMode(undefined,"Books",E2E_MARKET).value).toBeUndefined();
 expect(suggestedMode(undefined,"Plumber",{...E2E_MARKET,country_code:"GB"}).value).toBeUndefined();
});

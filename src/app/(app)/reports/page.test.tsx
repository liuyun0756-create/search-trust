import {renderToStaticMarkup} from "react-dom/server";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import ReportsPage from "./page";
const mocks=vi.hoisted(()=>({owned:vi.fn(),owner:vi.fn(),list:vi.fn(),order:vi.fn(),reviews:vi.fn(),user:vi.fn()}));
const ownerId="00000000-0000-0000-0000-000000000001";
vi.mock("@/lib/auth",()=>({getCurrentUser:mocks.user}));
vi.mock("@/lib/supabase",()=>({createServerClient:()=>{
  const cases={select:()=>cases,eq:(key:string,id:string)=>{mocks.owner(key,id);return cases;},in:()=>cases,limit:()=>cases,
    order:(key:string)=>key==="updated_at"?mocks.owned():cases};
  const query={from:(table:string)=>table==="client_cases"?cases:query,select:()=>query,eq:()=>query,not:()=>query,order:mocks.order};return query;
}}));
vi.mock("@/lib/report-capability/repository",()=>({CapabilityRepository:class {listCompletedReports=mocks.list;}}));
vi.mock("@/lib/review-reports/repository",()=>({ReviewDeliveryRepository:class {list=mocks.reviews;}}));
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks();});
beforeEach(()=>{mocks.user.mockResolvedValue({userId:ownerId});mocks.owned.mockResolvedValue({data:[],error:null});});
describe("versioned report workspace",()=>{
  it("leaves the existing list alone with the capability switch off",async()=>{
    vi.stubEnv("V22_CAPABILITY_DISPATCH_ENABLED","false");mocks.order.mockResolvedValue({data:[],error:null});
    expect(renderToStaticMarkup(await ReportsPage())).toContain("No V2.2 reports yet");
    expect(mocks.list).not.toHaveBeenCalled();
  });
  it("adds completed capability reports and delivery state to Case history",async()=>{
    vi.stubEnv("V22_CAPABILITY_DISPATCH_ENABLED","true");mocks.order.mockResolvedValue({data:[],error:null});
    mocks.list.mockResolvedValue([{caseId:"case-1",reportId:"report-1",businessName:"Clinic",siteUrl:"https://clinic.example.invalid",market:"Local",service:"Dental care",type:"prospect",version:1,generatedAt:"2026-10-21T00:00:00Z",deliveryRevision:2,deliveryStatus:"draft"}]);
    const html=renderToStaticMarkup(await ReportsPage());
    expect(html).toContain("/cases/case-1/reports/report-1");expect(html).toContain("Delivery draft · revision 2 · approval needed");
    expect(html).not.toContain("No V2.2 reports yet");
  });
  it("shows a load error instead of a misleading empty list when the new source fails",async()=>{
    vi.stubEnv("V22_CAPABILITY_DISPATCH_ENABLED","true");mocks.order.mockResolvedValue({data:[],error:null});mocks.list.mockRejectedValue(new Error("private"));
    const html=renderToStaticMarkup(await ReportsPage());expect(html).toContain("Reports could not be loaded");expect(html).not.toContain("No V2.2 reports yet");
  });
  it("keeps identity editing in Evidence and links directly to both reports", async () => {
    vi.stubEnv("V22_CAPABILITY_DISPATCH_ENABLED","true");
    mocks.order.mockResolvedValue({data:[],error:null});
    const modern={caseId:"case-1",reportId:"report-1",businessName:"Clinic",siteUrl:"https://clinic.example.invalid",market:"Local",service:"Dental care",type:"prospect",version:1,generatedAt:"2026-10-21T00:00:00Z",identityReviewAvailable:true};
    mocks.list.mockResolvedValue([modern,{...modern,caseId:"case-2",reportId:"old-report",identityReviewAvailable:undefined}]);
    const html=renderToStaticMarkup(await ReportsPage());
    expect(mocks.list).toHaveBeenCalledWith(ownerId);
    expect(html).toContain('href="/cases/case-1/reports/report-1"');
    expect(html).not.toContain("Confirm identity");
    expect(html).not.toContain("correct=1");
    expect(html).not.toContain('href="/cases/case-2/reports/old-report?view=advisor&amp;correct=1#identity-title"');
  });
  it("redirects visitors before loading private Case actions", async () => {
    mocks.user.mockResolvedValueOnce(null);
    await expect(ReportsPage()).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.list).not.toHaveBeenCalled();
  });
  it("adds completed review versions only when their separate switch is enabled",async()=>{
    vi.stubEnv("V22_CAPABILITY_DISPATCH_ENABLED","true");vi.stubEnv("V22_REVIEW_DELIVERY_ENABLED","true");
    mocks.order.mockResolvedValue({data:[],error:null});mocks.list.mockResolvedValue([]);
    mocks.reviews.mockResolvedValue([{caseId:"case-2",reportId:"review-2",businessName:"Clinic",siteUrl:"https://clinic.example.invalid",market:"Local",service:"Dental care",type:"verified_execution",version:2,generatedAt:"2026-10-27T00:00:00Z",deliveryRevision:1,deliveryStatus:"approved"}]);
    const html=renderToStaticMarkup(await ReportsPage());expect(html).toContain("/cases/case-2/reports/review-2");expect(mocks.reviews).toHaveBeenCalled();
  });
});

it("only the reversible display setting enables service navigation",async()=>{
 const {showClientServiceEntry}=await import("@/lib/cases/display");
 try {
   vi.stubEnv("SHOW_CLIENT_SERVICE_ENTRY",undefined);
   expect(showClientServiceEntry()).toBe(false);
   vi.stubEnv("SHOW_CLIENT_SERVICE_ENTRY","true");
   expect(showClientServiceEntry()).toBe(true);
 } finally {vi.unstubAllEnvs();}
});

it("lists owned Cases before a first report and distinguishes an absent balance from zero", async()=>{
  vi.stubEnv("V22_CAPABILITY_DISPATCH_ENABLED","false");
  mocks.order.mockResolvedValue({data:[],error:null});
  mocks.owned.mockResolvedValue({data:["failed","queued"].map((status,i)=>({
    id:"case-"+i, business_name:"Company "+i,primary_service:"Plumbing",target_market:{display_name:"Austin"},
    status:"active",updated_at:"2026-12-21",analysis_jobs:[{status,created_at:"2026-12-20"}],workflow_charges:[]
  })),error:null});
  const html=renderToStaticMarkup(await ReportsPage());
  expect(mocks.owner).toHaveBeenCalledWith("user_id",ownerId);
  for(const label of ["Company 0","Company 1","Failed","In progress","Balance unavailable",'href="/pricing"'])expect(html).toContain(label);
  expect(html).not.toContain("0 credits");
  expect(html).not.toContain("No V2.2 reports yet");
  mocks.user.mockResolvedValueOnce({userId:ownerId,creditBalance:0});
  expect(renderToStaticMarkup(await ReportsPage())).toContain("0 credits");
});
it("does not confuse Case query failure with an empty account",async()=>{
  mocks.order.mockResolvedValue({data:[],error:null});
  mocks.owned.mockResolvedValueOnce({data:null,error:new Error("unavailable")});
  const html=renderToStaticMarkup(await ReportsPage());
  expect(html).toContain("Reports could not be loaded");
  expect(html).not.toContain("No V2.2 reports yet");
});

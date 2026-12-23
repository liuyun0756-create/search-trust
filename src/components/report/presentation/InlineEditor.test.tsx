import {searchLabels, searchLegend} from "@/lib/report-capability/presentation/search-labels";
// @vitest-environment jsdom
import {afterEach,expect,it,vi} from "vitest";
import {render,screen,fireEvent,waitFor} from "@testing-library/react";
import {InlineEditor} from "./InlineEditor";
import {blank,original,publish} from "@/lib/report-capability/presentation/model";
import {ownerSources, presentationSources} from "@/lib/report-capability/presentation/sources";
import {initialCapabilityRevision} from "@/lib/report-capability/revision";
import {validateCapabilityReport} from "@/lib/report-capability/validate";
import {loadCapabilityOwnerDocument} from "@/lib/report-capability/owner-document";
import fixture from "@/lib/report-capability/fixtures/version-matrix/v26.json";

const value=validateCapabilityReport(fixture.report);
if(!value.ok)throw Error("bad fixture");
const report=value.report;
const sources=presentationSources(report,initialCapabilityRevision(report));
const initial={brand:blank,edits:sources.map(original)};
const doc=publish(sources,initial);
const props={sources,initial,defaults:blank,endpoint:"/test-only",revision:1};
afterEach(()=>vi.unstubAllGlobals());

it("opens the client projection by default without loading the private recipe; explicit Evidence retains corrections",async()=>{
 const repo={loadCompletedReport:vi.fn(async()=>report),loadRevision:vi.fn(async()=>null),loadSavedIdentity:vi.fn()};
 const args=[repo,report.input_manifest.user_id,report.input_manifest.case_id,report.id] as const;
 expect((await loadCapabilityOwnerDocument(...args))?.sources).toEqual(ownerSources(report,initialCapabilityRevision(report)));
 expect(repo.loadSavedIdentity).not.toHaveBeenCalled();
 expect((await loadCapabilityOwnerDocument(...args,false))?.sources).toBeUndefined();
 expect(repo.loadSavedIdentity).toHaveBeenCalledOnce();
});

function mockDelivery(technical=false) {
 const calls:{operation:string;expectedRevision?:number;digest?:string;expected?:number;ack?:boolean}[]=[];
 const copy=vi.fn(async (_text:string)=>{});
 Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:copy}});
 HTMLDialogElement.prototype.showModal=function(){this.open=true};
 const request=vi.fn(async (url:string, init:RequestInit)=>{
   const arg=JSON.parse(String(init.body));
   calls.push({operation:arg.operation??"link",...arg});
   if(url.endsWith("/client-shares"))return Response.json({url:location.origin+"/share#"+"a".repeat(43)});
   if(arg.operation==="preview")return Response.json({document:publish(sources,arg.sheet),technical,notes:[],digest:"verified"});
   return Response.json({revisionId:"saved"});
 });
 vi.stubGlobal("fetch",request);
 return {calls,copy,request};
}
const click=(name:string)=>fireEvent.click(screen.getByRole("button",{name}));
it("opens only a preview, keeps the technical gate and approves exactly once for two copies",async()=>{
 const {calls,copy}=mockDelivery(true);
 render(<InlineEditor {...props} approved={false}/>);
 expect(screen.getByRole("link",{name:"Evidence"})).toHaveAttribute("href","?view=advisor");
 click("Send to client");
 const ack=await screen.findByRole("checkbox");
 expect(screen.getByRole("button",{name:"Copy link"})).toBeDisabled();
 expect(screen.getByRole("button",{name:"Download PDF"})).toBeDisabled();
 expect(calls.map(c=>c.operation)).toEqual(["preview"]);
 fireEvent.click(ack);click("Copy link");
 await waitFor(()=>expect(copy).toHaveBeenCalledOnce());
 expect(calls[1]).toMatchObject({operation:"approve",expected:1,digest:"verified",ack:true});
 expect(calls[2]).toMatchObject({operation:"link",expectedRevision:2});
 click("Copy link");await waitFor(()=>expect(copy).toHaveBeenCalledTimes(2));
 expect(calls).toHaveLength(3);
});
it("uses frozen approval until an edit, then autosaves a new revision without approving",async()=>{
 const {calls}=mockDelivery();
 const {container}=render(<InlineEditor {...props} frozen={doc} approved/>);
 expect(container.querySelector("article")?.textContent).not.toContain("Send to client");
 click("Send to client");click("Copy link");
 await screen.findByText(/Link copied/);
 expect(calls).toEqual([{operation:"link",expectedRevision:1}]);
 click("Close");click("Edit");fireEvent.click(screen.getAllByRole("button",{name:"Hide"})[0]);
 await screen.findByText(/Draft saved/);
 expect(calls.map(c=>c.operation)).toEqual(["link","draft"]);
 expect(calls[1].expected).toBe(1);
 click("Send to client");
 await waitFor(()=>expect(calls.at(-1)).toMatchObject({operation:"preview",expected:2}));
 expect(screen.queryByLabelText("Client link")).toBeNull();
});
it("does not deliver on an approval conflict",async()=>{
 const {request,calls}=mockDelivery();
 render(<InlineEditor {...props} approved={false}/>);click("Send to client");
 await waitFor(()=>expect(screen.getByRole("button",{name:"Download PDF"})).toBeEnabled());
 request.mockResolvedValueOnce(new Response(null,{status:409}));
 click("Download PDF");
 expect(await screen.findByText(/Reload before sending/)).toBeVisible();
 expect(calls.map(c=>c.operation)).toEqual(["preview"]);
 expect(request).toHaveBeenCalledTimes(2);
});

it("uses the same status wording on the page and Send preview, without rewriting approved content", async()=>{
 const defaults=searchLabels(sources,report);
 const sheet={brand:blank,edits:defaults.map(original)};
 const preview=publish(defaults,sheet);
 expect(JSON.stringify(doc)).toContain("Not seen in the sample");
 expect(JSON.stringify(preview)).not.toContain("Not seen in the sample");
 expect(JSON.stringify(preview)).toContain("Not in top 1");
 expect(JSON.stringify(preview)).not.toContain("Not seen on the sampled first page");
 expect(publish(defaults,initial)).toEqual(doc);
 const {request}=mockDelivery();
 request.mockResolvedValueOnce(Response.json({document:preview,digest:"verified",notes:[],technical:false}));
 render(<InlineEditor {...props} initial={sheet} sources={defaults} approved={false}/>);
 click("Send to client");
 await waitFor(()=>expect(screen.getByRole("button",{name:"Copy link"})).toBeEnabled());
 expect(screen.queryByText("Not seen in the sample")).toBeNull();
 expect(screen.getAllByText(/^Not in top 1( · |$)/)).toHaveLength(6);
 expect(screen.getAllByText(searchLegend)).toHaveLength(2);
 for(const note of screen.getAllByText(searchLegend)) expect(note.closest("thead")).not.toBeNull();
});

it("briefs allow hiding but not rewriting observations, warn before sending without contact and accept HTTPS", async()=>{
 mockDelivery();
 const {briefSources}=await import("@/lib/report-capability/presentation/brief-sources");
 const {briefBrand}=await import("@/lib/report-capability/presentation/model");
 const blocks=briefSources(report,ownerSources(report,initialCapabilityRevision(report)),[]);
 const brand=briefBrand(blank,true);
 render(<InlineEditor {...props} sources={blocks} approved frozen={publish(blocks,{brand,edits:blocks.map(original)})}
   initial={{brand,edits:blocks.map(original)}} defaults={brand}/>);
 click("Edit");
 expect(screen.getAllByRole("button",{name:"Edit text"})).toHaveLength(blocks.filter(b=>!b.locked).length);
 expect(screen.getAllByRole("button",{name:"Hide"})).toHaveLength(blocks.length);
 click("Exit edit mode");click("Send to client");
 expect(screen.getByText(/Add a booking link/)).toBeVisible();
 expect(screen.getByRole("button",{name:"Copy link"})).toBeEnabled();
 click("Edit brand");
 const input=screen.getByLabelText(/Booking link/);
 fireEvent.change(input,{target:{value:"http://example.org"}});
 expect(screen.getByRole("button",{name:"Save brand"})).toBeDisabled();
 fireEvent.change(input,{target:{value:"https://example.org"}});
 expect(screen.getByRole("button",{name:"Save brand"})).toBeEnabled();
});

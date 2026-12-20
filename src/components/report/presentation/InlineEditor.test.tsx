// @vitest-environment jsdom
import {afterEach,expect,it,vi} from "vitest";
import {render,screen,fireEvent} from "@testing-library/react";
import {InlineEditor} from "./InlineEditor";
import {blank,original,publish} from "@/lib/report-capability/presentation/model";
import {presentationSources} from "@/lib/report-capability/presentation/sources";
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
const props={sources,initial,defaults:blank,endpoint:"/test-only",revision:1,delivery:<button>Create approved link</button>};
afterEach(()=>vi.unstubAllGlobals());

it("opens the client projection by default without loading the private recipe; explicit Evidence retains corrections",async()=>{
 const repo={loadCompletedReport:vi.fn(async()=>report),loadRevision:vi.fn(async()=>null),loadSavedIdentity:vi.fn()};
 const args=[repo,report.input_manifest.user_id,report.input_manifest.case_id,report.id] as const;
 expect((await loadCapabilityOwnerDocument(...args))?.sources).toEqual(sources);
 expect(repo.loadSavedIdentity).not.toHaveBeenCalled();
 expect((await loadCapabilityOwnerDocument(...args,false))?.sources).toBeUndefined();
 expect(repo.loadSavedIdentity).toHaveBeenCalledOnce();
});

it.each(["Share link","Download PDF"])("an unapproved %s requests review only, never a link or an approval",async label=>{
 const request=vi.fn(async()=>Response.json({document:doc,technical:true,notes:[],digest:"sample"}));
 vi.stubGlobal("fetch",request);
 vi.stubGlobal("scrollTo",vi.fn());
 render(<InlineEditor {...props} approved={false}/>);
 expect(screen.getByRole("link",{name:"Evidence"})).toHaveAttribute("href","?view=advisor");
 fireEvent.click(screen.getByRole("button",{name:label}));
 expect(await screen.findByRole("button",{name:"Approve this version"})).toBeDisabled();
 expect(request).toHaveBeenCalledExactlyOnceWith("/test-only",expect.objectContaining({body:expect.stringContaining('"operation":"preview"')}));
 expect(screen.queryByText("Create approved link")).toBeNull();
});

it("editing an approved revision preserves its paper and removes stale delivery controls",()=>{
 const {container}=render(<InlineEditor {...props} frozen={doc} approved/>);
 expect(screen.getByText("Create approved link")).toBeVisible();
 expect(container.querySelector("article")?.textContent).not.toContain("Create approved link");
 fireEvent.click(screen.getByRole("button",{name:"Edit"}));
 expect(screen.getByText("Save draft")).toBeDisabled();
 expect(screen.getByText("Review & approve")).toBeEnabled();
 expect(screen.queryByText("Create approved link")).toBeNull();
 fireEvent.click(screen.getAllByRole("button",{name:"Hide"})[0]);
 fireEvent.click(screen.getByText("Exit edit mode"));
 expect(screen.queryByText("Create approved link")).toBeNull();
 expect(screen.getByText("Unsaved changes")).toBeVisible();
});

// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { E2E_MARKET, preflightFixture } from "../../../e2e/fixtures/preflight";
import { BusinessMatchStep } from "./business-match-step";

const TRACEABLE_GBP_URL = "https://www.google.com/maps?cid=123456789";

describe("BusinessMatchStep interactions", () => {
  it("preserves a submitted GBP link when automatic identity discovery is incomplete", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <BusinessMatchStep
        preflight={{ ...preflightFixture, identity_candidates: [] }}
        submittedGbpUrl={TRACEABLE_GBP_URL}
        onConfirm={onConfirm}
        onEditSource={vi.fn()}
      />,
    );

    expect(screen.getByRole("heading", { name: "Manual confirmation required" })).toBeInTheDocument();
    expect(screen.getByLabelText("Public GBP")).toHaveValue(TRACEABLE_GBP_URL);
    await user.type(screen.getByLabelText("Business name"), "SearchTrust E2E Plumbing");
    await user.click(screen.getByRole("button", { name: /Continue with this scope/ }));

    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({
      business_identity: expect.objectContaining({
        public_gbp_url: TRACEABLE_GBP_URL,
        primary_location: E2E_MARKET,
      }),
    }));
  });

  it("prefers the profile URL returned by public identity discovery", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <BusinessMatchStep
        preflight={{
          ...preflightFixture,
          identity_candidates: preflightFixture.identity_candidates.map((candidate) => ({
            ...candidate,
            business: { ...candidate.business, public_gbp_url: TRACEABLE_GBP_URL },
          })),
        }}
        submittedGbpUrl="https://maps.google.com/submitted"
        onConfirm={onConfirm}
        onEditSource={vi.fn()}
      />,
    );

    expect(screen.getByRole("heading", { name: "Public identity is aligned" })).toBeInTheDocument();
    expect(screen.getByText("4 public fields compared")).toBeInTheDocument();
    expect(screen.getByText("Names match.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Continue with this scope/ }));
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({
      business_identity: expect.objectContaining({ public_gbp_url: TRACEABLE_GBP_URL }),
    }));
  });

  it("blocks confirmation until a traceable full Google Maps listing URL is provided", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <BusinessMatchStep
        preflight={{ ...preflightFixture, identity_candidates: [] }}
        submittedGbpUrl="https://maps.app.goo.gl/short-link"
        initialConfirmation={{
          business_identity: { ...preflightFixture.identity_candidates[0].business, public_gbp_url: null },
          primary_service: "Emergency plumbing",
          target_market: E2E_MARKET,
        }}
        onConfirm={onConfirm}
        onEditSource={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: /Continue with this scope/ }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("place ID or cid");
  });

  it("surfaces a domain conflict and its reason before the editable scope", () => {
    render(
      <BusinessMatchStep
        preflight={{
          ...preflightFixture,
          identity_candidates: preflightFixture.identity_candidates.map((candidate) => ({
            ...candidate,
            gbp_website_domain: "other-business.example",
            field_comparisons: candidate.field_comparisons.map((comparison, index) => index === 0
              ? { ...comparison, status: "not_matched" as const, reason: "The public names point to different businesses." }
              : comparison),
          })),
        }}
        submittedGbpUrl={TRACEABLE_GBP_URL}
        onConfirm={vi.fn()}
        onEditSource={vi.fn()}
      />,
    );

    expect(screen.getByRole("heading", { name: "Identity conflict needs review" })).toBeInTheDocument();
    expect(screen.getByText("The public names point to different businesses.")).toBeInTheDocument();
  });

  it("restores the last confirmed scope and clears stale coordinates when the market label changes", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(
      <BusinessMatchStep
        preflight={preflightFixture}
        submittedGbpUrl={TRACEABLE_GBP_URL}
        initialConfirmation={{
          business_identity: {
            ...preflightFixture.identity_candidates[0].business,
            business_name: "SearchTrust",
            public_gbp_url: TRACEABLE_GBP_URL,
          },
          primary_service: "Local SEO audit software",
          target_market: E2E_MARKET,
        }}
        onConfirm={onConfirm}
        onEditSource={vi.fn()}
      />,
    );

    expect(screen.getByLabelText("Business name")).toHaveValue("SearchTrust");
    expect(screen.getByLabelText("Primary service")).toHaveValue("Local SEO audit software");
    expect(screen.queryByLabelText("Target market")).toBeNull();
    await user.click(screen.getByLabelText("Target a different market"));
    await user.clear(screen.getByLabelText("Target market"));
    await user.type(screen.getByLabelText("Target market"), "Brooklyn, NY");
    await user.click(screen.getByRole("button", { name: /Continue with this scope/ }));

    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({
      target_market: {
        display_name: "Brooklyn, NY",
        country_code: "US",
        region: null,
        city: null,
        postal_code: null,
        latitude: null,
        longitude: null,
      },
    }));
  });
});


describe("missing observations and real identity conflicts", () => {
  it("shows missing source fields as unverified instead of a conflict", () => {
    const preflight = structuredClone(preflightFixture);
    preflight.identity_candidates[0].field_comparisons[2] = {
      field: "address", site_value: null, gbp_value: "123 Main St", status: "not_matched", reason: "Website address not observed.",
    };
    render(<BusinessMatchStep preflight={preflight} submittedGbpUrl={TRACEABLE_GBP_URL} onConfirm={vi.fn()} onEditSource={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Public evidence is incomplete" })).toBeVisible();
    expect(screen.getByText("Not verified")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Identity conflict needs review" })).not.toBeInTheDocument();
  });
  it("keeps differing names visible without declaring a branch conflict", () => {
    const preflight = structuredClone(preflightFixture);
    preflight.identity_candidates[0].field_comparisons[0] = {
      field: "business_name", site_value: "Business A", gbp_value: "Business B", status: "not_matched", reason: "Different observed names.",
    };
    preflight.identity_candidates[0].field_comparisons[2] = {
      field: "address", site_value: null, gbp_value: "123 Main St", status: "error", reason: "Address not observed.",
    };
    render(<BusinessMatchStep preflight={preflight} submittedGbpUrl={TRACEABLE_GBP_URL} onConfirm={vi.fn()} onEditSource={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Check the selected profile" })).toBeVisible();
    expect(screen.getByText("Different observed values")).toBeVisible();
  });
});

describe("branch identity and contact quality are separate", () => {
  function allbritten() {
    const result = structuredClone(preflightFixture);
    result.normalized_site_url = "https://allbritten.com/";
    const [candidate] = result.identity_candidates;
    candidate.business.site_url = result.normalized_site_url;
    candidate.business.normalized_domain = candidate.gbp_website_domain = "allbritten.com";
    candidate.business.public_gbp_url = "https://www.google.com/maps?cid=14712879357149848435";
    candidate.business.business_name = "Allbritten Heating, Air Conditioning, Plumbing, and Electrical";
    candidate.field_comparisons = [
      { field: "business_name", site_value: "Fresno Plumbers, Electricians & HVAC Technicians | Allbritten",
        gbp_value: candidate.business.business_name, status: "partial_match", reason: "Shared brand." },
      { field: "phone", site_value: "5596010833", gbp_value: "(559) 292-4919",
        status: "not_matched", reason: "One may be a call tracking number." },
      { field: "address", site_value: null, gbp_value: "Fresno", status: "not_matched", reason: "Not observed." },
      { field: "service_area", site_value: null, gbp_value: null, status: "error", reason: "Unknown." },
    ];
    return result;
  }
  it.each(["cid=14712879357149848435","query_place_id=ChIJAllbritten"])("uses %s and domain, not the contact count", async id => {
    const preflight = allbritten();
    preflight.identity_candidates[0].business.public_gbp_url = "https://www.google.com/maps?" + id;
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    render(<BusinessMatchStep preflight={preflight} submittedGbpUrl={null} onConfirm={onConfirm} onEditSource={vi.fn()} />);
    expect(screen.getByRole("heading", {name:"Business profile matched"})).toBeVisible();
    expect(screen.getByText(/\+ domain/)).toBeVisible();
    expect(screen.getByText("Partial match")).toBeVisible();
    expect(screen.getByText(/tracking number/)).toBeVisible();
    expect(screen.queryByText("0/4")).toBeNull();
    await user.clear(screen.getByLabelText("Public GBP"));
    await user.type(screen.getByLabelText("Public GBP"), "https://www.google.com/maps?" + id.slice(0,-1) + "6");
    expect(screen.getByRole("heading", {name:"Identity conflict needs review"})).toBeVisible();
    await user.click(screen.getByRole("button", {name:/Continue with this scope/}));
    expect(onConfirm).not.toHaveBeenCalled();
  });
  it("does not override a different submitted CID with a shared-domain result", () => {
    render(<BusinessMatchStep preflight={allbritten()} submittedGbpUrl="https://www.google.com/maps?cid=11343939520300664434" onConfirm={vi.fn()} onEditSource={vi.fn()} />);
    expect(screen.getByRole("heading", {name:"Identity conflict needs review"})).toBeVisible();
    expect(screen.queryByText("high")).toBeNull();
  });
  it("does not auto-confirm one of several listings sharing a domain", () => {
    const preflight=allbritten();
    preflight.identity_candidates[0].requires_confirmation = true;
    render(<BusinessMatchStep preflight={preflight} submittedGbpUrl={null} onConfirm={vi.fn()} onEditSource={vi.fn()} />);
    expect(screen.queryByText("Business profile matched")).toBeNull();
    expect(screen.getByText("Unverified")).toBeVisible();
  });
});

it("does not treat a street address as evidence for a shop, and retains only the current location's override",async()=>{
  const user=userEvent.setup();
  const candidate=preflightFixture.identity_candidates[0];
  const branch={...candidate,business:{...candidate.business,operating_model:"storefront" as const},
    field_comparisons:candidate.field_comparisons.map(f=>f.field==="service_area"?{...f,site_value:null,gbp_value:"storefront"}:f)};
  render(<BusinessMatchStep preflight={{...preflightFixture,identity_candidates:[branch,branch]}} submittedGbpUrl={null} onConfirm={vi.fn()} onEditSource={vi.fn()}/>);
  const model=screen.getByLabelText("Operating model");
  expect(model).toHaveValue("service_area");
  await user.selectOptions(model,"storefront");
  await user.type(screen.getByLabelText("Primary service")," HVAC");
  expect(model).toHaveValue("storefront");
  await user.click(screen.getAllByRole("radio")[1]);
  expect(model).toHaveValue("service_area");
});

it.each([false, true])("preserves both payload fields when editing the primary city (separate=%s)", async separate => {
  const user = userEvent.setup();
  const onConfirm = vi.fn();
  const target = separate ? {...E2E_MARKET, display_name: "Dallas, TX", city:"Dallas", postal_code:null, latitude:null, longitude:null} : E2E_MARKET;
  render(<BusinessMatchStep preflight={preflightFixture} submittedGbpUrl={TRACEABLE_GBP_URL}
    initialConfirmation={{business_identity:{...preflightFixture.identity_candidates[0].business,public_gbp_url:TRACEABLE_GBP_URL},
      primary_service:"Plumbing",target_market:target}} onConfirm={onConfirm} onEditSource={vi.fn()}/>);
  await user.clear(screen.getByLabelText("Primary location"));
  await user.type(screen.getByLabelText("Primary location"), "Houston");
  if(separate) expect(screen.getByLabelText("Target market")).toHaveValue("Dallas, TX");
  else expect(screen.queryByLabelText("Target market")).toBeNull();
  await user.click(screen.getByRole("button",{name:/Continue with this scope/}));
  const saved=onConfirm.mock.calls[0][0];
  expect(saved.business_identity.primary_location.display_name).toBe("Houston");
  expect(saved.target_market).toEqual(separate ? target : saved.business_identity.primary_location);
});

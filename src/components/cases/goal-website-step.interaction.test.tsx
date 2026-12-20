// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { GoalWebsiteStep } from "./goal-website-step";

describe("GoalWebsiteStep interactions", () => {
  it("submits the Prospect job with a trimmed website and optional public profile", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<GoalWebsiteStep showService initialGoal="win_new_client" initialSiteUrl="" initialGbpUrl={null} onSubmit={onSubmit} />);

    expect(screen.getByRole("heading", { name: /Build a useful first view/ })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Business website"), "  searchtrust-e2e.example.invalid  ");
    await user.click(screen.getByRole("button", { name: /Google Business Profile link/ }));
    expect(screen.getByRole("button", { name: /Google Business Profile link/ })).toHaveAttribute("aria-expanded", "true");
    await user.type(screen.getByLabelText("Google Business Profile link"), "  https://gbp.searchtrust-e2e.example.invalid/location  ");
    await user.click(screen.getByRole("button", { name: /Check this prospect/ }));

    expect(onSubmit).toHaveBeenCalledWith({
      goal: "win_new_client",
      site_url: "searchtrust-e2e.example.invalid",
      gbp_url: "https://gbp.searchtrust-e2e.example.invalid/location",
    });
  });

  it("routes service work to existing Cases without submitting a Prospect intake", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<GoalWebsiteStep showService initialGoal="win_new_client" initialSiteUrl="" initialGbpUrl={null} onSubmit={onSubmit} />);

    await user.click(screen.getByRole("radio", { name: /Serve a client/ }));
    expect(screen.getByRole("heading", { name: /Continue from an existing client Case/ })).toBeInTheDocument();
    expect(screen.queryByLabelText("Business website")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Choose an existing Case/ })).toHaveAttribute("href", "/cases/service");
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

it("keeps the service route for existing drafts but hides it on new prospect forms",()=>{
 const props={initialSiteUrl:"",initialGbpUrl:null,onSubmit:vi.fn()};
 const {rerender}=render(<GoalWebsiteStep {...props} initialGoal="win_new_client"/>);
 expect(screen.queryByText("Serve a client")).toBeNull();
 expect(screen.getByLabelText("Business website")).toBeVisible();
 rerender(<GoalWebsiteStep key="resume" {...props} initialGoal="work_existing_client"/>);
 expect(screen.queryByLabelText("Business website")).toBeNull();
 expect(screen.getByRole("link",{name:"Choose an existing Case"})).toHaveAttribute("href","/cases/service");
 expect(props.onSubmit).not.toHaveBeenCalled();
});

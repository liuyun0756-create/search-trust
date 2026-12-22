import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { NewCaseStepper } from "./new-case-stepper";

describe("NewCaseStepper", () => {
  it("names each decision by the outcome the SEO is confirming", () => {
    const html = renderToStaticMarkup(<NewCaseStepper stage="goal_website" />);

    expect(html).toContain("Website");
    expect(html).toContain("Business &amp; keywords");
    expect(html).toContain("Review and start analysis");
    expect(html).toContain("Uses 1 credit");
    expect(html).not.toContain("Confirm at least 1 real rival");
    expect(html).toContain("Report");
    expect(html).toContain("Review your findings");
  });
  it("does not present resuming as a second charge", () => {
    const html = renderToStaticMarkup(<NewCaseStepper stage="prospect_start" creditState="covered" />);
    expect(html).not.toContain("Uses 1 credit");
    expect(html).toContain("no extra charge");
  });
});

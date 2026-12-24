import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { IncidentAnalyst } from "./IncidentAnalyst";
import { api } from "@/lib/axios";
vi.mock("@/lib/axios", () => ({ api: { post: vi.fn() } }));
const props = {
  orgId: "org",
  incidentId: "incident",
  linked: true,
  canRespond: true,
  status: "triggered",
  onResult: vi.fn(),
};
it("requests a snapshot for the selected incident", async () => {
  const report = { summary: "Sample" };
  vi.mocked(api.post).mockResolvedValueOnce({ data: { data: report } });
  render(<IncidentAnalyst {...props} />);
  fireEvent.click(screen.getByText("Analyze checks"));
  await waitFor(() => expect(props.onResult).toHaveBeenCalledWith(report));
  expect(api.post).toHaveBeenCalledWith(
    "/organizations/org/incidents/incident/analysis",
  );
});
it("shows a saved report to a viewer without a refresh control", () => {
  render(
    <IncidentAnalyst
      {...props}
      canRespond={false}
      analysis={{
        generatedAt: new Date().toISOString(),
        source: "local",
        summary: "HTTP 503",
        possibleCauses: ["Upstream outage"],
        nextSteps: ["Check gateway logs"],
        evidence: { status: "triggered", samples: [], failed: 0, p95Ms: null },
      }}
    />,
  );
  expect(screen.getByText("Local rules")).toBeInTheDocument();
  expect(screen.getByText("Check gateway logs")).toBeInTheDocument();
  expect(screen.queryByRole("button")).toBeNull();
});

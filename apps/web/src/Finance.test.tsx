import { render, screen, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, it, expect, vi } from "vitest";
import { Finance, Chargebacks } from "./Finance";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("requires an accepted receipt before staff can submit an expense", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            count: 1,
            next: null,
            results: [
              {
                id: 1,
                business_date: "2026-12-14",
                description: "Towels",
                category: "supplies",
                amount: "23.45",
                currency: "USD",
                gl_code: "",
                status: "draft",
                version: 1,
                submitted_by_id: 7,
                evidence: [],
                revisions: [],
              },
            ],
          }),
        ),
    ),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Finance
        property="one"
        role="employee"
        department="housekeeping"
        userId={7}
      />
    </QueryClientProvider>,
  );
  expect(
    await screen.findByRole("button", { name: "Submit expense" }),
  ).toBeDisabled();
  expect(
    screen.queryByRole("button", { name: "Approve" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("Payment exception")).not.toBeInTheDocument();
});
it("keeps approved case evidence and responses frozen for assigned staff", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            count: 1,
            next: null,
            results: [
              {
                id: 1,
                case_reference: "CB-1",
                processor: "Test",
                category: "other",
                reason_code: "R1",
                amount: "100.00",
                currency: "USD",
                status: "approved",
                version: 5,
                deadline: "2026-12-20T20:00:00Z",
                response: "Supported response",
                required_evidence: ["folio"],
                documents: [],
                waivers: {},
                outcome: "",
                recovered_amount: "0",
              },
            ],
          }),
        ),
    ),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Chargebacks property="one" role="employee" />
    </QueryClientProvider>,
  );
  expect(
    await screen.findByRole("button", { name: "Download approved packet" }),
  ).toBeEnabled();
  expect(
    screen.getByRole("textbox", {
      name: "Factual response supported by evidence",
    }),
  ).toBeDisabled();
  expect(screen.queryByText("Attach evidence")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Record manual submission" }),
  ).not.toBeInTheDocument();
});

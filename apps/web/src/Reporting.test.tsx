import { render, screen, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, it, expect, vi } from "vitest";
import "./Finance";
import "./Integrations";
import { Revenue, Reports } from "./Reporting";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("does not offer approval for a suppressed rate recommendation", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (url: string) =>
        new Response(
          JSON.stringify(
            url.includes("policy/")
              ? {}
              : {
                  count: 1,
                  next: null,
                  results: url.includes("recommendations")
                    ? [
                        {
                          id: 1,
                          business_date: "2026-12-20",
                          room_type: "King",
                          suggested_rate: null,
                          confidence: "none",
                          status: "suppressed",
                          rationale: "Required observations are stale.",
                          snapshot: { source_time: null, observation: null },
                        },
                      ]
                    : [],
                },
          ),
          { status: url.includes("policy/") ? 404 : 200 },
        ),
    ),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Revenue property="one" />
    </QueryClientProvider>,
  );
  expect(
    await screen.findByText("Required observations are stale."),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Approve for review only" }),
  ).not.toBeInTheDocument();
});
it("shows missing report dates without inventing metrics", async () => {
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
                start_date: "2026-11-01",
                end_date: "2026-11-30",
                period: "monthly",
                to_date: false,
                approved_at: null,
                snapshot: {
                  portfolio: {},
                  executive_summary: "",
                  action_plan: "",
                  properties: [
                    {
                      id: "one",
                      code: "ONE",
                      metrics: {},
                      missing_performance_dates: ["2026-11-01"],
                      missing_labor_dates: ["2026-11-01"],
                      sources: [],
                    },
                  ],
                },
              },
            ],
          }),
        ),
    ),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Reports property="one" properties={[]} />
    </QueryClientProvider>,
  );
  expect(await screen.findByText("Missing PMS dates: 1")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "PDF" })).toBeEnabled();
  expect(screen.queryByText("100%")).not.toBeInTheDocument();
});

import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, it, expect, vi } from "vitest";
import { Integrations } from "./Integrations";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("requires source reconciliation before committing a preview", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (url: string) =>
        new Response(
          JSON.stringify(
            url.endsWith("datasets/")
              ? []
              : {
                  count: 1,
                  next: null,
                  results: url.includes("imports/")
                    ? [
                        {
                          id: 1,
                          status: "preview",
                          checksum: "abc",
                          source_time: "2026-12-13T12:00:00Z",
                          source_reference: "Synthetic",
                          totals: { "USD:room_revenue": "100" },
                          rows: [
                            {
                              business_date: "2026-12-13",
                              room_revenue: "100",
                            },
                          ],
                          errors: [],
                        },
                      ]
                    : [
                        {
                          id: 1,
                          provider: "manual",
                          dataset: "performance",
                          manual_enabled: true,
                          cadence_hours: 24,
                          mapping: {},
                          version: 1,
                          stale: true,
                          status_detail: "Manual only",
                        },
                      ],
                },
          ),
        ),
    ),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Integrations property="one" />
    </QueryClientProvider>,
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "manual · PMS daily totals" }),
  );
  const button = await screen.findByRole("button", { name: "Confirm import" });
  expect(button).toBeDisabled();
  fireEvent.click(
    screen.getByRole("checkbox", {
      name: "I reconciled these totals and rows with the original export",
    }),
  );
  expect(button).toBeEnabled();
});

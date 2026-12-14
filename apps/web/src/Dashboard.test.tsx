import { render, screen, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, it, expect, vi } from "vitest";
import { LinenInventory } from "./Dashboard";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("distinguishes uncounted linen from zero and requires explicit quantities", async () => {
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
                name: "Towel",
                location: "Cart 1",
                par: 30,
                clean: 0,
                soiled: 0,
                damaged: 0,
                version: 1,
                counts: [],
              },
            ],
          }),
        ),
    ),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LinenInventory property="one" role="employee" />
    </QueryClientProvider>,
  );
  expect(await screen.findByText("Not counted yet")).toBeInTheDocument();
  for (const name of ["Clean", "Soiled", "Damaged"]) {
    expect(screen.getByRole("spinbutton", { name })).toHaveValue(null);
    expect(screen.getByRole("spinbutton", { name })).toBeRequired();
  }
  expect(
    screen.queryByRole("button", { name: "Add inventory item" }),
  ).not.toBeInTheDocument();
});

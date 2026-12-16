import {
  render,
  screen,
  fireEvent,
  cleanup,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, it, expect, vi } from "vitest";
import "./Team";
import "./Checklists";
import { Inventory } from "./Inventory";
import "./Dashboard";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("starts every inventory quantity blank instead of silently counting zero", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (url: string) =>
        new Response(
          JSON.stringify({
            count: url.includes("skus") ? 1 : 0,
            next: null,
            previous: null,
            results: url.includes("skus")
              ? [
                  {
                    id: 1,
                    code: "WATER",
                    name: "Water",
                    active: true,
                    target: 20,
                    pack_size: 6,
                  },
                ]
              : [],
          }),
        ),
    ),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Inventory property="one" gm={false} />
    </QueryClientProvider>,
  );
  const button = await screen.findByRole("button", {
    name: "Submit Sunday count",
  });
  await vi.waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  const dialog = await screen.findByRole("dialog");
  expect(
    within(dialog).getByRole("spinbutton", {
      name: "WATER - Damaged units (excluded)",
    }),
  ).toBeInTheDocument();
  const counts = within(dialog).getAllByRole("spinbutton");
  expect(counts).toHaveLength(4);
  for (const field of counts) {
    expect(field).toHaveValue(null);
    expect(field).toBeRequired();
  }
  expect(
    screen.queryByRole("button", { name: "Add product" }),
  ).not.toBeInTheDocument();
});

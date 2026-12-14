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
import { Housekeeping } from "./Work";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("requires housekeeping safety confirmations before starting", async () => {
  const job = {
    id: 1,
    room_id: 1,
    room_number: "101",
    assignee_id: 9,
    assignee_name: "worker",
    business_date: "2026-12-14",
    kind: "checkout",
    status: "assigned",
    planned_minutes: 30,
    version: 1,
    inspections: [],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (url: string) =>
        new Response(
          JSON.stringify({
            count: url.includes("rooms") ? 0 : 1,
            results: url.includes("rooms") ? [] : [job],
            next: null,
            previous: null,
          }),
        ),
    ),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Housekeeping
        property="one"
        user={9}
        role="employee"
        department="housekeeping"
      />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Open" }));
  const dialog = await screen.findByRole("dialog");
  expect(
    within(dialog).getByRole("button", { name: "Start work" }),
  ).toBeDisabled();
  fireEvent.click(
    within(dialog).getByRole("checkbox", { name: "Guest is not present" }),
  );
  fireEvent.click(
    within(dialog).getByRole("checkbox", {
      name: "I will not handle personal belongings",
    }),
  );
  expect(
    within(dialog).getByRole("button", { name: "Start work" }),
  ).toBeEnabled();
  expect(
    screen.queryByRole("button", { name: "Assign housekeeping" }),
  ).not.toBeInTheDocument();
});

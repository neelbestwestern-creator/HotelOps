import {
  render,
  screen,
  fireEvent,
  cleanup,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, it, expect, vi } from "vitest";
import { Checklists } from "./Checklists";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("opens an assignment without marking unanswered tasks complete", async () => {
  const template = {
    id: 1,
    key: "daily",
    version: 1,
    title_en: "Daily rounds",
    title_es: "Rondas diarias",
    department: "front_desk",
    shift: "NA",
    weekdays: [6],
    items: [
      {
        key: "round",
        label_en: "Check doors",
        label_es: "Revisar puertas",
        photo_required: false,
      },
    ],
    published: true,
  };
  const assignment = {
    id: 1,
    template,
    assignee_id: 1,
    assignee_name: "worker",
    business_date: "2026-12-13",
    status: "draft",
    answers: {},
    waivers: {},
    version: 1,
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async (url: string) =>
        new Response(
          JSON.stringify(
            url.includes("summary")
              ? { counts: { draft: 1 }, overdue: 0 }
              : { count: 1, next: null, previous: null, results: [assignment] },
          ),
        ),
    ),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Checklists property="one" username="worker" role="employee" />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Open" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Check doors")).toBeInTheDocument();
  expect(
    within(dialog).getByRole("combobox", { name: "Status" }),
  ).not.toHaveTextContent("Done");
  expect(
    within(dialog).queryByRole("button", { name: "GM approval" }),
  ).not.toBeInTheDocument();
  expect(
    within(dialog).getByRole("button", { name: "Save progress" }),
  ).toBeEnabled();
});

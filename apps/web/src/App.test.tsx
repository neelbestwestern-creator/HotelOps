import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./i18n";
import i18n from "./i18n";
import App from "./App";

function mount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const prop = {
  id: "hotel-one",
  code: "HIE",
  name: "Demo HIE",
  role: "gm",
  department: "front_desk",
  permissions: ["view_property", "manage_team"],
};
const prop2 = {
  id: "hotel-two",
  code: "SSP",
  name: "Demo SSP",
  role: "employee",
  department: "front_desk",
  permissions: ["view_property"],
};
const response = (data: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });

beforeEach(async () => {
  await i18n.changeLanguage("en");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("workspace", () => {
  it("shows login without exposing token fields", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.includes("csrf")
          ? response({ csrfToken: "test-csrf" })
          : response({}, 401),
      ),
    );
    mount();
    expect(await screen.findByLabelText("User ID")).toBeInTheDocument();
    expect(screen.getByLabelText("Password")).toHaveAttribute(
      "type",
      "password",
    );
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findAllByText("This field is required")).toHaveLength(
      2,
    );
  });

  it("switches hotel and updates the available navigation", async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes("/my-work/")) return response([]);
      if (url.includes("/checklists/"))
        return response({ count: 0, results: [], next: null, previous: null });
      if (url.includes("/summary/"))
        return response({ counts: {}, overdue: 0 });
      if (url.endsWith("/me/"))
        return response({
          username: "sample",
          email: "sample@example.invalid",
          properties: [prop, prop2],
        });
      return response(url.includes("hotel-two") ? prop2 : prop);
    });
    vi.stubGlobal("fetch", fetcher);
    mount();
    expect(
      await screen.findByText("Team", { selector: "button" }),
    ).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Property" }));
    fireEvent.click(
      await screen.findByRole("option", { name: "SSP · Demo SSP" }),
    );
    await waitFor(() =>
      expect(fetcher).toHaveBeenCalledWith(
        "/api/v1/properties/hotel-two/",
        expect.anything(),
      ),
    );
    expect(
      await screen.findByRole("heading", { name: "My checklists" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.queryByText("Team", { selector: "button" }),
      ).not.toBeInTheDocument(),
    );
  });

  it("explains unassigned access without showing other properties", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        response({
          username: "sample",
          email: "sample@example.invalid",
          properties: [],
        }),
      ),
    );
    mount();
    expect(
      await screen.findByText(
        "No property is assigned yet. Contact your general manager.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("combobox", { name: "Property" }),
    ).not.toBeInTheDocument();
  });

  it("changes the login labels and document language to Spanish", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.includes("csrf")
          ? response({ csrfToken: "test-csrf" })
          : response({}, 401),
      ),
    );
    mount();
    await screen.findByLabelText("User ID");
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Language" }));
    fireEvent.click(await screen.findByRole("option", { name: "Español" }));
    expect(await screen.findByLabelText("Contraseña")).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("es");
  });
});

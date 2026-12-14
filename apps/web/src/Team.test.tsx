import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, it, expect, vi } from "vitest";
import { Team, PasswordForm } from "./Team";

const property = {
  id: "one",
  code: "ONE",
  name: "Demo hotel",
  role: "gm",
  department: "front_desk",
  permissions: ["manage_team"],
};
const member = {
  id: 1,
  user_id: 2,
  username: "worker",
  email: "worker@example.invalid",
  name: "Synthetic Worker",
  role: "employee",
  department: "housekeeping",
  is_active: true,
  account_active: true,
  version: 1,
  language: "en",
  must_change_password: false,
};
function mount(element: React.ReactNode) {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {element}
    </QueryClientProvider>,
  );
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("team screens", () => {
  it("lists staff and opens a role editor", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              count: 1,
              next: null,
              previous: null,
              results: [member],
            }),
            { status: 200 },
          ),
      ),
    );
    mount(<Team property="one" properties={[property]} />);
    expect(await screen.findByText("Synthetic Worker")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("worker");
    expect(screen.getByRole("checkbox", { name: "Active" })).toBeChecked();
  });

  it("requires explicit confirmation for account actions", async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(JSON.stringify({ count: 1, results: [member] }), {
          status: 200,
        }),
    );
    vi.stubGlobal("fetch", fetcher);
    mount(<Team property="one" properties={[property]} />);
    await screen.findByText("Synthetic Worker");
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Action" }));
    fireEvent.click(
      await screen.findByRole("option", { name: "Deactivate account" }),
    );
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "Deactivate account: worker",
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("does not submit mismatching new passwords", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    mount(<PasswordForm />);
    fireEvent.change(screen.getByLabelText(/New password/), {
      target: { value: "long-valid-password" },
    });
    fireEvent.change(screen.getByLabelText(/Confirm new password/), {
      target: { value: "different" },
    });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(fetcher).not.toHaveBeenCalled();
  });
});

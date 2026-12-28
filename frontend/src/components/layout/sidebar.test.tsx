import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { PAGE } from "@/constants/pages";
import { mockApi, renderApp, SESSION } from "@/test/utils";

afterEach(() => localStorage.removeItem("sidebar-collapsed"));

const settings = [
  { path: "/auth/me", body: SESSION },
  { path: "/account/sessions", body: [] },
];

describe("Sidebar", () => {
  it("collapses to icons, keeps every link reachable by name, and remembers it", async () => {
    const user = userEvent.setup();
    mockApi(settings);
    const { unmount } = renderApp("/settings");
    const sidebar = await screen.findByRole("complementary", { name: "Sidebar" });
    expect(within(sidebar).getByText("by Cortracker")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(localStorage.getItem("sidebar-collapsed")).toBe("1");
    const findJobs = within(sidebar).getByRole("link", { name: PAGE.findJobs });
    expect(findJobs).toHaveAttribute("title", PAGE.findJobs);
    expect(within(sidebar).queryByText("by Cortracker")).not.toBeInTheDocument();
    unmount();

    mockApi(settings);
    renderApp("/settings");
    await user.click(await screen.findByRole("button", { name: "Expand sidebar" }));
    expect(localStorage.getItem("sidebar-collapsed")).toBe("0");
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toHaveAttribute("aria-expanded", "true");
  });

  it("works when the browser blocks storage", async () => {
    const user = userEvent.setup();
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error("blocked");
    };
    try {
      mockApi(settings);
      renderApp("/settings");
      await user.click(await screen.findByRole("button", { name: "Collapse sidebar" }));
      expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();
    } finally {
      Storage.prototype.setItem = original;
    }
  });
});

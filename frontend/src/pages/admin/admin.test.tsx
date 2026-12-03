import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { mockApi, renderApp, SESSION } from "@/test/utils";

const ADMIN = { path: "/auth/me", body: { ...SESSION, user: { ...SESSION.user, is_admin: true } } };
const PLAIN = { path: "/auth/me", body: { ...SESSION, user: { ...SESSION.user, is_admin: false } } };
const OVERVIEW = {
  path: "/admin/overview",
  body: {
    users_total: 42, users_active: 41, users_suspended: 1, signups_7d: 5, signed_in_7d: 17, resumes: 60, applications: 23,
    ai_today: 12, ai_month: 340, searches_today: 4, searches_month: 96, ai_daily_limit: 100,
    top_users: [{ id: "u2", email: "eve@example.com", display_name: "Eve", ai_month: 80, searches_month: 30 }],
  },
};
const user = (id: string, email: string, extra: Record<string, unknown> = {}) => ({
  id, email, display_name: email.split("@")[0], is_active: true, is_admin: false, created_at: "2026-11-01T05:00:00Z",
  last_login_at: "2026-11-30T05:00:00Z", resumes: 2, ai_month: 9, searches_month: 3, ...extra,
});

describe("Admin", () => {
  it("is hidden from people who aren't admins, with no admin calls made", async () => {
    const { calls } = mockApi([PLAIN]);
    renderApp("/admin");
    expect(await screen.findByText("Page not found")).toBeInTheDocument();
    expect(calls.some((c) => c.path.startsWith("/admin"))).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
    expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
  });

  it("shows usage and the heaviest users, and the menu links to it", async () => {
    mockApi([ADMIN, OVERVIEW]);
    renderApp("/admin");
    expect(await screen.findByText("12 today")).toBeInTheDocument(); // AI requests
    expect(screen.getByText("4 today")).toBeInTheDocument(); // job searches
    expect(screen.getByText(/96 this month/)).toBeInTheDocument();
    expect(screen.getByText("eve@example.com")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
    expect(screen.getByRole("link", { name: "Admin" })).toHaveAttribute("href", "/admin");
  });

  it("suspends a user after the admin's password, and protects other admins", async () => {
    const { calls } = mockApi([
      ADMIN,
      { path: "/admin/users?offset=0&limit=25", body: { total: 2, items: [user("u2", "eve@example.com"), user("u1", "boss@example.com", { is_admin: true })] } },
      { method: "POST", path: "/admin/users/u2/suspend", body: { id: "u2", is_active: false } },
    ]);
    renderApp("/admin?tab=users");
    const eve = (await screen.findByText("eve@example.com")).closest("li")!;
    const boss = screen.getByText("boss@example.com").closest("li")!;
    expect(within(boss).queryByRole("button", { name: /Suspend|Delete/ })).not.toBeInTheDocument();

    await userEvent.click(within(eve).getByRole("button", { name: "Suspend" }));
    expect(within(eve).getByText(/signed out everywhere at once/)).toBeInTheDocument();
    await userEvent.type(within(eve).getByLabelText("Your admin password, to confirm"), "my-admin-password");
    await userEvent.click(within(eve).getAllByRole("button", { name: "Suspend" }).at(-1)!);
    const sent = calls.find((c) => c.path === "/admin/users/u2/suspend");
    expect(sent?.body).toEqual({ password: "my-admin-password" });
  });

  it("shows the record of admin actions", async () => {
    mockApi([
      ADMIN,
      {
        path: "/admin/audit?offset=0&limit=50",
        body: {
          total: 2,
          items: [
            { id: "a2", created_at: "2026-12-01T05:00:00Z", action: "admin.user_deleted", outcome: "success", admin_email: "ada@example.com", target_id: "u9", target_email: null },
            { id: "a1", created_at: "2026-12-01T04:00:00Z", action: "admin.granted", outcome: "success", admin_email: null, target_id: "u1", target_email: "ada@example.com" },
          ],
        },
      },
    ]);
    renderApp("/admin?tab=audit");
    expect(await screen.findByText("Deleted a user")).toBeInTheDocument();
    expect(screen.getByText(/By ada@example.com · deleted account/)).toBeInTheDocument();
    expect(screen.getByText(/By the command line · ada@example.com/)).toBeInTheDocument();
  });
});

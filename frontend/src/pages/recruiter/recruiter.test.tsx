import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { mockApi, renderApp, SESSION } from "@/test/utils";

const RECRUITER = { ...SESSION, user: { ...SESSION.user, account_type: "recruiter", company_name: "Acme Analytics" } };
const CANDIDATE = { ...SESSION, user: { ...SESSION.user, account_type: "candidate", company_name: null } };
const JOB = {
  id: "j1", client_id: "c1", client_name: "Northwind", title: "Senior Backend Engineer", company: "Acme Analytics", location: "Pune", status: "open", created_at: "2026-12-01T05:00:00Z",
  applicants: 2, new_applicants: 1, description: "Build APIs.", apply_token: "tok-123", seniority: "Senior", years_experience_min: 5,
  employment_type: "Full-time", work_mode: "Hybrid", salary: null,
  requirements: [{ text: "Strong Python and FastAPI.", tier: "required" }], required_skills: ["Python", "FastAPI"], preferred_skills: ["Terraform"],
};
const person = (id: string, name: string, score: number, extra: Record<string, unknown> = {}) => ({
  id, name, email: `${id}@example.com`, phone: null, score, status: "new", created_at: "2026-12-01T06:00:00Z",
  required_met: 3, required_total: 4, missing_skills: ["Django"], source: "applied", consent_at: null, forwarded_at: null,
  client_status: null, client_feedback: null, ...extra,
});

describe("Recruiter portal", () => {
  it("signs a recruiter up on its own page and opens the portal", async () => {
    const { calls } = mockApi([
      { path: "/auth/me", status: 401, body: { code: "AUTH_REQUIRED", message: "x", request_id: "r" } },
      { method: "POST", path: "/auth/register/recruiter", status: 201, body: RECRUITER },
      { path: "/recruiter/jobs", body: [] },
    ]);
    const { router } = renderApp("/recruiter/register");
    expect(await screen.findByRole("heading", { name: "Create a recruiter account" })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Your name"), "Rhea");
    await userEvent.type(screen.getByLabelText("Company"), "Acme Analytics");
    await userEvent.type(screen.getByLabelText("Work email"), "hr@acme.example");
    await userEvent.type(screen.getByLabelText("Password"), "correct-horse-battery");
    await userEvent.type(screen.getByLabelText("Confirm password"), "correct-horse-battery");
    await userEvent.click(screen.getByRole("button", { name: "Create recruiter account" }));
    expect(await screen.findByRole("heading", { name: "Requirements" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/recruiter");
    const sent = calls.find((c) => c.path === "/auth/register/recruiter")!.body as Record<string, string>;
    expect(sent).toEqual({ display_name: "Rhea", company_name: "Acme Analytics", email: "hr@acme.example", password: "correct-horse-battery" });
  });

  it("keeps the two apps apart: recruiters go to the portal, job seekers are turned away from it", async () => {
    mockApi([{ path: "/auth/me", body: RECRUITER }, { path: "/recruiter/jobs", body: [] }]);
    const { router } = renderApp("/");
    expect(await screen.findByRole("heading", { name: "Requirements" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/recruiter");
  });

  it("tells a job seeker the portal is for recruiter accounts", async () => {
    const { calls } = mockApi([{ path: "/auth/me", body: CANDIDATE }]);
    renderApp("/recruiter");
    expect(await screen.findByText("This area is for recruiter accounts")).toBeInTheDocument();
    expect(calls.some((c) => c.path.startsWith("/recruiter"))).toBe(false);
  });

  it("shows a job's apply link and its applicants, best match first", async () => {
    mockApi([
      { path: "/auth/me", body: RECRUITER },
      { path: "/recruiter/jobs/j1", body: JOB },
      { path: "/recruiter/clients", body: [] },
      { path: "/recruiter/jobs/j1/applicants", body: [person("a1", "Priya Raman", 82), person("a2", "Arjun Rao", 61, { status: "contacted" })] },
      { path: "/recruiter/jobs/j1/applicants?status=contacted", body: [person("a2", "Arjun Rao", 61, { status: "contacted" })] },
    ]);
    renderApp("/recruiter/jobs/j1");
    expect(await screen.findByRole("heading", { name: "Senior Backend Engineer" })).toBeInTheDocument();
    expect(screen.getByText(/\/careers\/tok-123$/)).toBeInTheDocument();
    // Wait for the pipeline: the tab bar's own list items are there from the start.
    await screen.findByText(/Priya Raman/);
    const ranked = screen.getAllByRole("listitem").filter((li) => within(li).queryByText(/meets/));
    expect(within(ranked[0]!).getByText(/Priya Raman/)).toBeInTheDocument();
    expect(within(ranked[0]!).getByText("Django")).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole("group", { name: "Filter by status" })).getByRole("button", { name: "Contacted" }));
    expect(await screen.findByText(/Arjun Rao/)).toBeInTheDocument();
    expect(screen.queryByText(/Priya Raman/)).not.toBeInTheDocument();
  });

  it("saves the submission details sent with a profile", async () => {
    const detail = {
      ...person("a1", "Priya Raman", 82), job_id: "j1", job_title: "Senior Backend Engineer", client_name: "Northwind", file_name: "priya.pdf", notes: null, consent_note: null,
      current_ctc: null, expected_ctc: null, notice_period: null, match: { requirements: [], subscores: [] }, resume: { summary: "Backend engineer.", skills: [], experience: [] },
    };
    const { calls } = mockApi([
      { path: "/auth/me", body: RECRUITER },
      { path: "/recruiter/applicants/a1", body: detail },
      { method: "PATCH", path: "/recruiter/applicants/a1", body: { ...detail, current_ctc: "18 LPA", expected_ctc: "24 LPA", notice_period: "30 days" } },
    ]);
    renderApp("/recruiter/applicants/a1");
    await userEvent.type(await screen.findByLabelText("Current CTC"), "18 LPA");
    await userEvent.type(screen.getByLabelText("Expected CTC"), "24 LPA");
    await userEvent.type(screen.getByLabelText("Notice period"), "30 days");
    await userEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ current_ctc: "18 LPA", expected_ctc: "24 LPA", notice_period: "30 days" });
  });

  it("removes a candidate from one requirement after asking", async () => {
    const detail = {
      ...person("a1", "Priya Raman", 82, { forwarded_at: "2026-12-02T07:00:00Z", status: "forwarded" }), in_pool: true, job_id: "j1", job_title: "Senior Backend Engineer", client_name: "Northwind", file_name: "priya.pdf",
      notes: null, consent_note: null, match: { requirements: [], subscores: [] }, resume: { summary: "Backend engineer.", skills: [], experience: [] },
    };
    const { calls } = mockApi([
      { path: "/auth/me", body: RECRUITER },
      { path: "/recruiter/applicants/a1", body: detail },
      { path: "/recruiter/applicants/a1/activities", body: [] },
      { method: "DELETE", path: "/recruiter/applicants/a1", status: 204 },
      { path: "/recruiter/jobs/j1", body: { ...JOB, applicants: 0 } },
      { path: "/recruiter/clients", body: [] },
      { path: "/recruiter/jobs/j1/applicants", body: [] },
    ]);
    const { router } = renderApp("/recruiter/applicants/a1");
    await userEvent.click(await screen.findByRole("button", { name: "Remove" }));
    expect(screen.getByText(/Northwind no longer sees their profile\. They stay in your talent pool\./)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove permanently" }));
    expect(await screen.findByRole("heading", { name: "Senior Backend Engineer" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/recruiter/jobs/j1");
    expect(calls.some((c) => c.method === "DELETE" && c.path === "/recruiter/applicants/a1")).toBe(true);
  });

  it("records consent before the candidate can be forwarded to the client", async () => {
    const detail = {
      ...person("a1", "Priya Raman", 82), job_id: "j1", job_title: "Senior Backend Engineer", client_name: "Northwind", file_name: "priya.pdf", notes: null, consent_note: null,
      match: { requirements: [{ requirement_id: "r1", text: "Strong Python and FastAPI.", tier: "required", status: "strong", reason: "Used in your experience or projects: Python.", evidence: [{ label: "Acme", excerpt: "Built FastAPI services" }] }], subscores: [] },
      resume: { summary: "Backend engineer.", skills: [{ name: "Python" }], experience: [] },
    };
    const { calls } = mockApi([
      { path: "/auth/me", body: RECRUITER },
      { path: "/recruiter/applicants/a1", body: detail },
      { method: "POST", path: "/recruiter/applicants/a1/consent", body: { ...detail, status: "interested", consent_at: "2026-12-02T06:00:00Z" } },
    ]);
    renderApp("/recruiter/applicants/a1");
    expect((await screen.findByText("Strong Python and FastAPI.")).closest("li")).toHaveTextContent("“Built FastAPI services”");
    expect(screen.getByText("Used in the candidate's experience or projects: Python.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Forward to Northwind/ })).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.type(screen.getByLabelText(/How and when/), "Phone call");
    await userEvent.click(screen.getByRole("button", { name: "Record consent" }));
    expect(calls.find((c) => c.path.endsWith("/consent"))?.body).toEqual({ note: "Phone call" });
  });
});

describe("Portal accounts", () => {
  const CLIENT = { ...SESSION, user: { ...SESSION.user, account_type: "client", company_name: "Northwind" } };
  const SIGN_INS = [{ id: "s1", user_agent: "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0", created_at: "2026-12-01T05:00:00Z", last_seen_at: "2026-12-02T05:00:00Z", current: true }];

  it("names every section in the recruiter's navigation and opens settings from the account menu", async () => {
    mockApi([
      { path: "/auth/me", body: RECRUITER },
      { path: "/recruiter/jobs", body: [] },
      { path: "/account/sign-ins", body: SIGN_INS },
    ]);
    const { router } = renderApp("/recruiter");
    expect(await screen.findByRole("heading", { name: "Requirements" })).toBeInTheDocument();
    // The header nav (wide screens) and the tab bar (phones) both name each section.
    for (const [name, href] of [["Requirements", "/recruiter"], ["Jobs", "/recruiter"], ["Talent pool", "/recruiter/pool"], ["Pool", "/recruiter/pool"], ["Team", "/recruiter/team"]]) {
      for (const link of screen.getAllByRole("link", { name })) expect(link).toHaveAttribute("href", href);
    }
    await userEvent.click(screen.getByRole("button", { name: /Account menu/ }));
    await userEvent.click(screen.getByRole("link", { name: "Settings" }));
    expect(await screen.findByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/recruiter/settings");
    expect(screen.getByLabelText("Current password")).toBeInTheDocument();
    expect(screen.getByText(/your agency's data: clients and their sign-ins, requirements, the talent pool/)).toBeInTheDocument();
  });

  it("lets an employer change their name from their own settings page", async () => {
    const { calls } = mockApi([
      { path: "/auth/me", body: CLIENT },
      { path: "/account/sign-ins", body: SIGN_INS },
      { method: "PATCH", path: "/account", body: { ...CLIENT.user, display_name: "Nina Shah" } },
    ]);
    renderApp("/client/settings");
    const name = await screen.findByLabelText("Name");
    expect(screen.getByText(/Your company's roles and the candidates sent to you stay with your recruiter/)).toBeInTheDocument();
    await userEvent.clear(name);
    await userEvent.type(name, "Nina Shah");
    await userEvent.click(screen.getByRole("button", { name: "Save name" }));
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ display_name: "Nina Shah" });
  });

  it("offers a password reset on both portals' sign-in pages, and leads back to them", async () => {
    const signedOut = { path: "/auth/me", status: 401, body: { code: "AUTH_REQUIRED", message: "x", request_id: "r" } };
    const { calls } = mockApi([
      signedOut,
      { path: "/auth/options", body: { registration: true, password_reset: true } },
      { method: "POST", path: "/auth/password-reset/request", status: 202, body: {} },
    ]);
    const { unmount } = renderApp("/client/login");
    expect(await screen.findByRole("link", { name: "Forgot your password?" })).toHaveAttribute("href", "/client/forgot-password");
    unmount();
    const { router } = renderApp("/recruiter/login");
    await userEvent.click(await screen.findByRole("link", { name: "Forgot your password?" }));
    await userEvent.type(await screen.findByLabelText("Email"), "hr@acme.example");
    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByText("Check your email")).toBeInTheDocument();
    expect(calls.find((c) => c.path === "/auth/password-reset/request")?.body).toEqual({ email: "hr@acme.example" });
    await userEvent.click(screen.getByRole("link", { name: "Back to sign in" }));
    expect(router.state.location.pathname).toBe("/recruiter/login");
  });
});

describe("Client company portal", () => {
  const CLIENT = { ...SESSION, user: { ...SESSION.user, account_type: "client", company_name: "Northwind" } };

  it("joins from the vendor's invite link", async () => {
    const { calls } = mockApi([
      { path: "/auth/me", status: 401, body: { code: "AUTH_REQUIRED", message: "x", request_id: "r" } },
      { path: "/client-invites/inv-1", body: { client_name: "Northwind", vendor_company: "Acme Staffing" } },
      { method: "POST", path: "/auth/register/client", status: 201, body: CLIENT },
      { path: "/client/jobs", body: [] },
    ]);
    const { router } = renderApp("/client/join/inv-1");
    expect(await screen.findByRole("heading", { name: "Join as Northwind" })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Your name"), "Nina");
    await userEvent.type(screen.getByLabelText("Work email"), "nina@northwind.example");
    await userEvent.type(screen.getByLabelText("Password"), "correct-horse-battery");
    await userEvent.type(screen.getByLabelText("Confirm password"), "correct-horse-battery");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("heading", { name: "Our roles" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/client");
    expect(calls.find((c) => c.path === "/auth/register/client")?.body).toMatchObject({ invite_token: "inv-1", email: "nina@northwind.example" });
  });

  it("keeps recruiters out of the client portal", async () => {
    const { calls } = mockApi([{ path: "/auth/me", body: RECRUITER }]);
    renderApp("/client");
    expect(await screen.findByText("This area is for employers")).toBeInTheDocument();
    expect(calls.some((c) => c.path.startsWith("/client/"))).toBe(false);
  });

  it("lets the client decide on a forwarded candidate, without contact details", async () => {
    const cand = {
      id: "a1", job_id: "j1", job_title: "Senior Backend Engineer", name: "Priya Raman", score: 82, required_met: 3, required_total: 4,
      missing_skills: [], forwarded_at: "2026-12-02T07:00:00Z", client_status: "pending", client_feedback: null,
      current_ctc: "18 LPA", expected_ctc: "24 LPA", notice_period: "30 days",
      match: { requirements: [], subscores: [] }, profile: { summary: "Backend engineer.", skills: [], experience: [] },
    };
    const { calls } = mockApi([
      { path: "/auth/me", body: CLIENT },
      { path: "/client/candidates/a1", body: cand },
      { method: "PATCH", path: "/client/candidates/a1", body: { ...cand, client_status: "interview" } },
    ]);
    renderApp("/client/candidates/a1");
    expect(await screen.findByRole("heading", { name: "Priya Raman" })).toBeInTheDocument();
    expect(screen.getByText("Expected CTC").nextSibling).toHaveTextContent("24 LPA");
    expect(screen.getByText("30 days")).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole("group", { name: "Your decision" })).getByRole("button", { name: "Interview" }));
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ client_status: "interview" });
  });

  it("sends a new role to the recruiter", async () => {
    const JD_TEXT = "We need a data engineer with Python, Spark and SQL, five years of experience.";
    const { calls } = mockApi([
      { path: "/auth/me", body: CLIENT },
      { method: "POST", path: "/client/jobs", status: 201, body: { id: "j9", title: "Data Engineer", location: "Pune", status: "open", created_at: "2026-12-03T05:00:00Z", forwarded: 0, decided: 0, vendor_company: "Acme Analytics", description: JD_TEXT, requirements: [] } },
      { path: "/client/jobs/j9", body: { id: "j9", title: "Data Engineer", location: "Pune", status: "open", created_at: "2026-12-03T05:00:00Z", forwarded: 0, decided: 0, vendor_company: "Acme Analytics", description: JD_TEXT, requirements: [] } },
      { path: "/client/jobs/j9/candidates", body: [] },
    ]);
    const { router } = renderApp("/client/jobs/new");
    expect(await screen.findByRole("heading", { name: "Add a role" })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Job title"), "Data Engineer");
    await userEvent.type(screen.getByLabelText(/Location/), "Pune");
    await userEvent.type(screen.getByLabelText("Job description"), JD_TEXT);
    await userEvent.click(screen.getByRole("button", { name: "Send to my recruiter" }));
    expect(await screen.findByRole("heading", { name: "Data Engineer" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/client/jobs/j9");
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ title: "Data Engineer", location: "Pune", description: JD_TEXT, openings: null, deadline: null });
  });
});

describe("Public apply page", () => {
  const PUBLIC = { title: "Senior Backend Engineer", company: "Acme Analytics", agency: "Acme Analytics", location: "Pune", description: "Build APIs.", open: true, employment_type: "Full-time", work_mode: null };

  it("lets anyone apply with a resume after agreeing to share it", async () => {
    const { calls } = mockApi([
      { path: "/auth/me", status: 401, body: { code: "AUTH_REQUIRED", message: "x", request_id: "r" } },
      { path: "/careers/tok-123", body: PUBLIC },
      { method: "POST", path: "/careers/tok-123/apply", status: 201, body: { job_title: "Senior Backend Engineer", company: "Acme Analytics", agency: "Acme Analytics" } },
    ]);
    renderApp("/careers/tok-123");
    expect(await screen.findByRole("heading", { name: "Senior Backend Engineer" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /send my name, contact details and resume to Acme Analytics\. They'll keep them on file/ })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Full name"), "Priya Raman");
    await userEvent.type(screen.getByLabelText("Email"), "priya@example.com");
    await userEvent.upload(screen.getByLabelText("Resume"), new File(["Priya resume"], "priya.txt", { type: "text/plain" }));
    expect(screen.getByRole("button", { name: /Send application/ })).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "Send application" }));
    expect(await screen.findByRole("heading", { name: "Application sent" })).toBeInTheDocument();
    expect(calls.some((c) => c.method === "POST" && c.path === "/careers/tok-123/apply")).toBe(true);
  });

  it("names the agency that receives the application when it hires for a client", async () => {
    mockApi([
      { path: "/careers/tok-9", body: { ...PUBLIC, company: "Northwind" } },
      { method: "POST", path: "/careers/tok-9/apply", status: 201, body: { job_title: "Senior Backend Engineer", company: "Northwind", agency: "Acme Analytics" } },
    ]);
    renderApp("/careers/tok-9");
    expect(await screen.findByText(/Northwind, hiring through Acme Analytics/)).toBeInTheDocument();
    const consent = screen.getByRole("checkbox", { name: /to Acme Analytics, the recruitment agency hiring for Northwind\./ });
    expect(consent).toHaveAccessibleName(expect.stringMatching(/share my profile with an employer only after I agree.*I can ask Acme Analytics to delete my details/));
    await userEvent.type(screen.getByLabelText("Full name"), "Priya Raman");
    await userEvent.type(screen.getByLabelText("Email"), "priya@example.com");
    await userEvent.upload(screen.getByLabelText("Resume"), new File(["Priya resume"], "priya.txt", { type: "text/plain" }));
    await userEvent.click(consent);
    await userEvent.click(screen.getByRole("button", { name: "Send application" }));
    expect(await screen.findByText(/Acme Analytics has your application for Senior Backend Engineer at Northwind\./)).toBeInTheDocument();
  });

  it("says when applications are closed, or the link is wrong", async () => {
    mockApi([
      { path: "/careers/closed", body: { ...PUBLIC, open: false } },
      { path: "/careers/nope", status: 404, body: { code: "NOT_FOUND", message: "Not found", request_id: "r" } },
    ]);
    const { unmount } = renderApp("/careers/closed");
    expect(await screen.findByText("Applications are closed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send application" })).not.toBeInTheDocument();
    unmount();
    renderApp("/careers/nope");
    expect(await screen.findByText("This job link isn't valid")).toBeInTheDocument();
  });
});

describe("Agency features", () => {
  it("lets a colleague join the agency from the team invite", async () => {
    const MEMBER = { ...RECRUITER, user: { ...RECRUITER.user, team_owner_id: "owner-1" } };
    const { calls } = mockApi([
      { path: "/auth/me", status: 401, body: { code: "AUTH_REQUIRED", message: "x", request_id: "r" } },
      { path: "/team-invites/team-1", body: { company_name: "Acme Analytics", owner_name: "Rhea" } },
      { method: "POST", path: "/auth/register/recruiter-team", status: 201, body: MEMBER },
      { path: "/recruiter/jobs", body: [] },
    ]);
    const { router } = renderApp("/recruiter/join/team-1");
    expect(await screen.findByRole("heading", { name: "Join Acme Analytics" })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Your name"), "Sam");
    await userEvent.type(screen.getByLabelText("Work email"), "sam@acme.example");
    await userEvent.type(screen.getByLabelText("Password"), "correct-horse-battery");
    await userEvent.type(screen.getByLabelText("Confirm password"), "correct-horse-battery");
    await userEvent.click(screen.getByRole("button", { name: "Join the team" }));
    expect(await screen.findByRole("heading", { name: "Requirements" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/recruiter");
    expect(calls.find((c) => c.path === "/auth/register/recruiter-team")?.body).toMatchObject({ invite_token: "team-1" });
    // A colleague doesn't manage the team.
    expect(screen.queryByRole("link", { name: /Team/ })).not.toBeInTheDocument();
  });

  it("shows the report per client", async () => {
    mockApi([
      { path: "/auth/me", body: RECRUITER },
      { path: "/recruiter/reports", body: [{ client_id: "c1", client_name: "Northwind", open_requirements: 1, openings: 2, pipeline: 4, contacted: 3, forwarded: 2, interview: 1, selected: 1, rejected: 0, avg_days_to_forward: 1.5 }] },
    ]);
    renderApp("/recruiter/reports");
    const row = await screen.findByRole("row", { name: /Northwind/ });
    expect(within(row).getAllByRole("cell").map((c) => c.textContent)).toEqual(["1", "2", "4", "3", "2", "1", "1", "0", "1.5"]);
    expect(screen.getByText("50% of the pipeline")).toBeInTheDocument();
  });

  it("searches the pool by skills and experience", async () => {
    const { calls } = mockApi([
      { path: "/auth/me", body: RECRUITER },
      { path: "/recruiter/pool", body: [] },
      { path: "/recruiter/pool?q=python+pune&min_years=5", body: [{ id: "p1", name: "Kavya Menon", email: "k@example.com", phone: null, file_name: "k.txt", source: "upload", created_at: "2026-12-02T06:00:00Z", headline: "Engineer", skills: ["Python"], location: "Pune", years: 6.5 }] },
    ]);
    renderApp("/recruiter/pool");
    await userEvent.type(await screen.findByLabelText(/Search skills/), "python pune");
    await userEvent.selectOptions(screen.getByLabelText("Experience"), "5");
    await userEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(await screen.findByText("Kavya Menon")).toBeInTheDocument();
    expect(screen.getByText(/Pune · 6.5 yrs/)).toBeInTheDocument();
    expect(calls.some((c) => c.path === "/recruiter/pool?q=python+pune&min_years=5")).toBe(true);
  });

  it("logs a call in the contact history", async () => {
    const detail = {
      ...person("a1", "Priya Raman", 82), job_id: "j1", job_title: "Senior Backend Engineer", client_name: "Northwind", file_name: "priya.pdf", notes: null, consent_note: null,
      current_ctc: null, expected_ctc: null, notice_period: null, interview_at: null, interview_round: null, interview_note: null,
      match: { requirements: [], subscores: [] }, resume: { summary: "Backend engineer.", skills: [], experience: [] },
    };
    const { calls } = mockApi([
      { path: "/auth/me", body: RECRUITER },
      { path: "/recruiter/applicants/a1", body: detail },
      { path: "/recruiter/applicants/a1/activities", body: [{ id: "x1", kind: "event", text: "Status: Contacted", author: "Rhea", created_at: "2026-12-02T06:00:00Z" }] },
      { method: "POST", path: "/recruiter/applicants/a1/activities", status: 201, body: { id: "x2", kind: "call", text: "Interested", author: "Rhea", created_at: "2026-12-03T06:00:00Z" } },
    ]);
    renderApp("/recruiter/applicants/a1");
    expect(await screen.findByText("Status: Contacted")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("What happened"), "Interested");
    await userEvent.click(screen.getByRole("button", { name: "Log it" }));
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ kind: "call", text: "Interested" });
  });

  it("lets the client schedule an interview and download the profile", async () => {
    const CLIENT = { ...SESSION, user: { ...SESSION.user, account_type: "client", company_name: "Northwind" } };
    const cand = {
      id: "a1", job_id: "j1", job_title: "Senior Backend Engineer", name: "Priya Raman", score: 82, required_met: 3, required_total: 4,
      missing_skills: [], forwarded_at: "2026-12-02T07:00:00Z", client_status: "pending", client_feedback: null,
      current_ctc: null, expected_ctc: null, notice_period: null, interview_at: null, interview_round: null, interview_note: null,
      match: { requirements: [], subscores: [] }, profile: { summary: "Backend engineer.", skills: [], experience: [] },
    };
    const { calls } = mockApi([
      { path: "/auth/me", body: CLIENT },
      { path: "/client/candidates/a1", body: cand },
      { method: "PATCH", path: "/client/candidates/a1", body: cand },
    ]);
    renderApp("/client/candidates/a1");
    expect(await screen.findByRole("link", { name: /Profile PDF/ })).toHaveAttribute("href", expect.stringContaining("/client/candidates/a1/resume"));
    await userEvent.type(screen.getByLabelText("Date and time"), "2026-12-05T10:00");
    await userEvent.type(screen.getByLabelText("Round"), "Round 1");
    await userEvent.click(screen.getByRole("button", { name: "Save interview" }));
    const body = calls.find((c) => c.method === "PATCH")?.body as Record<string, string | null>;
    expect(body.interview_round).toBe("Round 1");
    expect(body.interview_at).toMatch(/^2026-12-05T10:00:00[+-]\d\d:\d\d$/);
    expect(body.interview_note).toBeNull();
  });
});


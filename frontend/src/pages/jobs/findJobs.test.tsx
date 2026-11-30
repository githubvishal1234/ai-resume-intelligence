import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { CAPS, mockApi, renderApp, SESSION } from "@/test/utils";

const me = { path: "/auth/me", body: SESSION };
const on = { path: "/system/capabilities", body: { ...CAPS, job_search: { configured: true, provider: "adzuna" } } };
const off = { path: "/system/capabilities", body: { ...CAPS, job_search: { configured: false, provider: null } } };
const resume = (id: string, kind: "master" | "tailored", title: string) => ({
  id, kind, status: "active", title, current_version: 1, master_resume_id: null, created_at: "2026-11-01T05:00:00Z", updated_at: "2026-11-01T05:00:00Z",
});
const DETAIL = {
  path: "/resumes/m1",
  body: {
    ...resume("m1", "master", "Master resume"),
    content: {
      contact: { full_name: "Ada", headline: "", email: "", phone: "", location: "Bengaluru, India", links: [] },
      summary: "", experience: [{ id: "e1", title: "Senior Software Engineer", company: "Acme", location: "", start_date: "", end_date: "", current: true, bullets: [] }],
      education: [], skills: [], projects: [], certifications: [], other: [], section_order: [],
    },
  },
};
const RESUMES = { path: "/resumes", body: [resume("m1", "master", "Master resume"), resume("t1", "tailored", "Backend at Acme")] };
const listing = (id: string, title: string, shown: string[], missing: string[]) => ({
  id, title, company: "Acme", location: "Bengaluru", description: "Build APIs.", url: `https://www.adzuna.in/land/ad/${id}`,
  created: "2026-11-20T10:00:00Z", salary_min: 1800000, salary_max: 2400000, contract_time: null,
  shown_skills: shown, listed_skills: [], missing_skills: missing,
});
const result = (what: string, where: string, page = 1) => ({
  method_version: "jobsearch-v1", provider: "adzuna", country: "in", attribution_url: "https://www.adzuna.in",
  resume_id: "m1", resume_version: 1, query: { what, where }, broadened_from: null as string | null, target_job: null as { id: string; title: string; company: string | null } | null, page, total: 45,
  results: [listing("2", "Backend Engineer", ["Python", "PostgreSQL"], ["AWS"]), listing("1", "Data Analyst", [], ["Tableau"])],
});

describe("Find Jobs", () => {
  it("searches from the master resume and shows evidence and attribution per listing", async () => {
    mockApi([me, on, RESUMES, DETAIL, { path: "/resumes/m1/jobs?page=1", body: result("Senior Software Engineer", "Bengaluru") }]);
    renderApp("/find-jobs");
    expect(await screen.findByRole("heading", { name: /45 openings for “Senior Software Engineer” in Bengaluru/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Job title or keywords")).toHaveValue("Senior Software Engineer");
    const first = screen.getAllByRole("listitem").find((li) => within(li).queryByText("Backend Engineer"))!;
    expect(within(first).getByText("Python")).toBeInTheDocument();
    expect(within(first).getByText("AWS")).toBeInTheDocument();
    expect(within(first).getByRole("link", { name: "Jobs by Adzuna" })).toHaveAttribute("href", "https://www.adzuna.in");
    expect(within(first).getByRole("link", { name: /View posting/ })).toHaveAttribute("target", "_blank");
    expect(within(first).getByText("₹18,00,000–₹24,00,000")).toBeInTheDocument();
  });

  it("runs a changed search with the words in the address", async () => {
    const { calls } = mockApi([
      me, on, RESUMES, DETAIL,
      { path: "/resumes/m1/jobs?page=1", body: result("Senior Software Engineer", "Bengaluru") },
      { path: "/resumes/m1/jobs?page=1&what=data+engineer&where=", body: result("data engineer", "") },
    ]);
    const { router } = renderApp("/find-jobs");
    const box = await screen.findByLabelText("Job title or keywords");
    await screen.findByRole("heading", { name: /45 openings/ });
    await userEvent.clear(box);
    await userEvent.type(box, "data engineer");
    await userEvent.clear(screen.getByLabelText("Location"));
    await userEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(await screen.findByRole("heading", { name: /openings for “data engineer”$/ })).toBeInTheDocument();
    expect(router.state.location.search).toContain("what=data+engineer");
    expect(calls.some((c) => c.path === "/resumes/m1/jobs?page=1&what=data+engineer&where=")).toBe(true);
  });

  it("filters by job type and work mode at once, on the job sites too", async () => {
    const { calls } = mockApi([
      me, on, RESUMES, DETAIL,
      { path: "/resumes/m1/jobs?page=1", body: result("Senior Software Engineer", "Bengaluru") },
      { path: "/resumes/m1/jobs?page=1&job_type=full_time", body: result("Senior Software Engineer", "Bengaluru") },
      { path: "/resumes/m1/jobs?page=1&job_type=full_time&work_mode=remote", body: result("Senior Software Engineer", "Bengaluru") },
    ]);
    const { router } = renderApp("/find-jobs");
    await screen.findByRole("heading", { name: /45 openings/ });
    await userEvent.selectOptions(screen.getByLabelText("Job type"), "Full time");
    await userEvent.selectOptions(screen.getByLabelText("Work mode"), "Remote");
    expect(router.state.location.search).toContain("type=full_time");
    expect(router.state.location.search).toContain("mode=remote");
    await screen.findByRole("heading", { name: /45 openings/ });
    expect(calls.some((c) => c.path === "/resumes/m1/jobs?page=1&job_type=full_time&work_mode=remote")).toBe(true);
    expect(screen.getByRole("link", { name: /LinkedIn/ }).getAttribute("href")).toContain("f_JT=F&f_WT=2");
  });

  it("says when the search was widened because the exact title found nothing", async () => {
    mockApi([me, on, RESUMES, DETAIL, { path: "/resumes/m1/jobs?page=1", body: { ...result("GenAI Engineer", "Hyderabad"), broadened_from: "Associate GenAI Engineer" } }]);
    renderApp("/find-jobs");
    expect(await screen.findByText("No openings matched “Associate GenAI Engineer”")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /openings for “GenAI Engineer” in Hyderabad/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Job title or keywords")).toHaveValue("GenAI Engineer");
  });

  it("searches a tailored resume by the job it was made for", async () => {
    mockApi([
      me, on, RESUMES, DETAIL,
      { path: "/resumes/t1", body: { ...DETAIL.body, ...resume("t1", "tailored", "Backend at Acme") } },
      {
        path: "/resumes/t1/jobs?page=1",
        body: { ...result("Senior Backend Engineer", "Pune"), resume_id: "t1", target_job: { id: "j1", title: "Senior Backend Engineer", company: "Acme" } },
      },
    ]);
    renderApp("/find-jobs?resume=t1");
    expect(await screen.findByRole("link", { name: "Senior Backend Engineer at Acme" })).toHaveAttribute("href", "/jobs/j1");
    expect(screen.getByLabelText("Resume")).toHaveValue("t1");
    expect(screen.getByLabelText("Job title or keywords")).toHaveValue("Senior Backend Engineer");
  });

  it("says when live search is not set up, and still offers LinkedIn and Naukri for the resume", async () => {
    const { calls } = mockApi([me, off, RESUMES, DETAIL]);
    renderApp("/find-jobs");
    expect(await screen.findByText("Live job search isn't set up yet")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /LinkedIn/ })).toHaveAttribute(
      "href",
      "https://www.linkedin.com/jobs/search/?keywords=Senior+Software+Engineer&location=Bengaluru",
    );
    expect(screen.getByRole("link", { name: /Naukri/ })).toHaveAttribute(
      "href",
      "https://www.naukri.com/senior-software-engineer-jobs-in-bengaluru?k=Senior%20Software%20Engineer&l=Bengaluru",
    );
    expect(screen.queryByRole("button", { name: "Search" })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path.includes("/jobs?"))).toBe(false);
  });

  it("points the job-site links at the words being typed", async () => {
    mockApi([me, on, RESUMES, DETAIL, { path: "/resumes/m1/jobs?page=1", body: result("Senior Software Engineer", "Bengaluru") }]);
    renderApp("/find-jobs");
    const box = await screen.findByLabelText("Job title or keywords");
    await screen.findByRole("heading", { name: /45 openings/ });
    await userEvent.clear(box);
    await userEvent.type(box, "Data Engineer");
    expect(screen.getByRole("link", { name: /Naukri/ }).getAttribute("href")).toContain("/data-engineer-jobs-in-bengaluru?k=Data%20Engineer");
  });
});

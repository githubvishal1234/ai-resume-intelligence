import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { mockApi, renderApp, SESSION } from "@/test/utils";

const me = { path: "/auth/me", body: SESSION };
const JOB = {
  id: "j1", source: "paste", title: "GenAI Engineer", company: null, location: "Hyderabad",
  created_at: "2026-11-30T05:00:00Z", updated_at: "2026-11-30T05:00:00Z", required_count: 1, skill_count: 1,
  source_url: "https://www.linkedin.com/jobs/view/9", source_filename: null, raw_text: "GenAI Engineer\nRequirements\n- Python",
  analysis: {
    analyzer_version: "jd-rules-v1", requirements: [], responsibilities: [], skills: [], keywords: [], years_experience_min: null,
    education_level: null, seniority: null, employment_type: null, work_mode: null, salary: null, sections_found: [], warnings: [],
  },
};
const resume = (id: string, kind: "master" | "tailored", title: string) => ({
  id, kind, status: "active", title, current_version: 3, master_resume_id: null, created_at: "2026-11-01T05:00:00Z", updated_at: "2026-11-01T05:00:00Z",
});
const RESUMES = { path: "/resumes", body: [resume("m1", "master", "Master resume")] };
const base = [
  me, RESUMES,
  { path: "/jobs/j1", body: JOB },
  { path: "/tailoring", body: [] },
  { path: "/cover-letters?job_id=j1", body: [] },
  { path: "/applications", body: [] },
];

describe("Apply Assist", () => {
  it("saves a pasted posting as the first step, keeping the listing's details", async () => {
    const { calls } = mockApi([me, RESUMES, { method: "POST", path: "/jobs", status: 201, body: JOB }, ...base.slice(2)]);
    const { router } = renderApp("/apply?title=GenAI%20Engineer&location=Hyderabad&url=https%3A%2F%2Fwww.linkedin.com%2Fjobs%2Fview%2F9");
    expect(await screen.findByLabelText("Job title")).toHaveValue("GenAI Engineer");
    expect(screen.getByRole("link", { name: /Open the posting/ })).toHaveAttribute("href", "https://www.linkedin.com/jobs/view/9");
    await userEvent.type(screen.getByLabelText("Full job description"), "GenAI Engineer. Requirements: Python, LLMs, RAG and FastAPI services in production.");
    await userEvent.click(screen.getByRole("button", { name: "Save job and continue" }));
    expect(await screen.findByRole("link", { name: "GenAI Engineer" })).toHaveAttribute("href", "/jobs/j1");
    expect(router.state.location.search).toContain("job=j1");
    const sent = calls.find((c) => c.method === "POST" && c.path === "/jobs")!.body as { source_url: string; location: string };
    expect(sent.source_url).toBe("https://www.linkedin.com/jobs/view/9");
    expect(sent.location).toBe("Hyderabad");
  });

  it("walks a saved job through tailoring, files, answers and tracking", async () => {
    const { calls } = mockApi([
      ...base,
      { path: "/account/apply-answers", body: { items: [{ label: "Notice period", value: "30 days" }] } },
      { method: "POST", path: "/applications", status: 201, body: {} },
    ]);
    renderApp("/apply?job=j1");
    expect(await screen.findByRole("button", { name: "Tailor my resume" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Resume PDF/ })).toHaveAttribute("href", "/api/v1/resumes/m1/export.pdf");
    expect(screen.getByRole("link", { name: /Open the posting/ })).toHaveAttribute("target", "_blank");
    expect(await screen.findByText("30 days")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy Notice period" })).toBeInTheDocument();

    const track = screen.getByRole("button", { name: /I've applied/ });
    expect(track).toHaveAttribute("aria-disabled", "true"); // no company yet
    await userEvent.type(screen.getByLabelText("Company"), "Northwind");
    await userEvent.click(track);
    const body = calls.find((c) => c.method === "POST" && c.path === "/applications")!.body as Record<string, unknown>;
    expect(body).toMatchObject({ company: "Northwind", role: "GenAI Engineer", job_id: "j1", resume_id: "m1", resume_version: 3, status: "applied" });
  });

  it("uses the resume tailored for this job once it exists", async () => {
    mockApi([
      me,
      { path: "/resumes", body: [resume("m1", "master", "Master resume"), resume("t9", "tailored", "GenAI at Northwind")] },
      ...base.slice(2).filter((r) => r.path !== "/tailoring"),
      { path: "/tailoring", body: [{ id: "s1", job_id: "j1", job_title: "GenAI Engineer", job_company: null, master_resume_id: "m1", base_version: 3, status: "finalized", result_resume_id: "t9", accepted: 2, total: 4, created_at: "", updated_at: "" }] },
      { path: "/account/apply-answers", body: { items: [] } },
    ]);
    renderApp("/apply?job=j1");
    const step = (await screen.findByRole("heading", { name: /Tailor your resume to this job/ })).closest("li")!;
    expect(within(step).getByRole("link", { name: "GenAI at Northwind" })).toHaveAttribute("href", "/resumes/t9");
    expect(screen.getByRole("link", { name: /Resume PDF/ })).toHaveAttribute("href", "/api/v1/resumes/t9/export.pdf");
  });
});

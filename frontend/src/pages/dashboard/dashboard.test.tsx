import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { mockApi, renderApp, SESSION } from "@/test/utils";

const funnel = (sent: number, responded: number) => ({ sent, responded, interviewed: 0, offers: 0, response_rate: sent ? responded / sent : null, interview_rate: sent ? 0 : null });
const MASTER = { id: "11111111-1111-4111-8111-111111111111", kind: "master", status: "active", title: "Master resume", current_version: 2, master_resume_id: null, created_at: "2026-10-20T05:00:00Z", updated_at: "2026-10-20T05:00:00Z" };

const skill = (name: string, status: string | null, line: string | null = null) => ({ name, category: "language", jobs: 2, required_in: 1, weight: 5, status, evidence: null, line, job_titles: [] });

function routes(over: { sent: number; responded: number; jobs: number; master: boolean }) {
  const skills = [skill("Python", "strong", "Built a payments API in Python."), skill("Docker", "partial"), skill("AWS", "missing")];
  return [
    { path: "/auth/me", body: SESSION },
    { path: "/resumes", body: over.master ? [MASTER] : [] },
    { path: "/insights/outcomes", body: { method_version: "outcomes-v1", min_sample: 5, total: funnel(over.sent, over.responded), by_resume: [], by_match: [], median_days_to_response: null, unsent: 0 } },
    { path: "/insights/market", body: { method_version: "market-v1", jobs_analyzed: over.jobs, has_master: over.master, coverage: over.jobs ? 0.62 : null, top_gap: null, skills: over.jobs ? skills : [] } },
    { path: "/tailoring", body: [] },
  ];
}

describe("dashboard", () => {
  it("shows what the saved jobs ask for beside the line that proves it, and marks the steps the data proves done", async () => {
    mockApi(routes({ sent: 4, responded: 2, jobs: 3, master: true }));
    renderApp("/");
    const list = await screen.findByRole("list", { name: "Skills your saved jobs ask for" });
    const [python, docker, aws] = within(list).getAllByRole("listitem");
    expect(python).toHaveTextContent("PythonProven: Built a payments API in Python.");
    expect(docker).toHaveTextContent(/^DockerOnly listed: Named in your resume, but no job or project shows it/);
    expect(aws).toHaveTextContent(/^AWSMissing: Not shown in your skills, jobs or projects, and 2 jobs ask for it/);
    expect(screen.getByText("1 of 3")).toBeInTheDocument();
    expect(await screen.findByText(/2 of the 4 you sent got a reply/)).toBeInTheDocument();
    expect(await screen.findByText(/3 of 6 done/)).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /Tailor my resume/ })).toHaveAttribute("href", "/tailor");
  });

  it("lists open applications and leaves closed ones out", async () => {
    const app = (id: string, role: string, status: string) => ({ id, company: "Acme", role, status, url: null, job_id: null, job_title: null, resume_id: null, resume_title: null, resume_version: null, applied_on: null, follow_up_on: null, follow_up_due: status === "applied", created_at: "2026-10-20T05:00:00Z", updated_at: "2026-10-20T05:00:00Z" });
    mockApi([...routes({ sent: 1, responded: 0, jobs: 1, master: true }), { path: "/applications", body: [app("a1", "Backend Engineer", "applied"), app("a2", "Data Engineer", "rejected")] }]);
    renderApp("/");
    const panel = await screen.findByRole("region", { name: "Open applications" });
    expect(await within(panel).findByRole("link", { name: "Backend Engineer" })).toHaveAttribute("href", "/applications/a1");
    expect(within(panel).getByText(/follow-up due/)).toBeInTheDocument();
    expect(within(panel).queryByText("Data Engineer")).not.toBeInTheDocument();
  });

  it("points a new account at its first steps", async () => {
    mockApi(routes({ sent: 0, responded: 0, jobs: 0, master: false }));
    renderApp("/");
    expect(await screen.findByRole("link", { name: "Add my resume" })).toHaveAttribute("href", "/resumes/new");
    expect(await screen.findByText(/0 of 6 done/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Build my resume/ })).toHaveAttribute("href", "/resumes/new");
  });
});

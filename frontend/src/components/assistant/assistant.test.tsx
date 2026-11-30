import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { CAPS, mockApi, renderApp, SESSION } from "@/test/utils";

const me = { path: "/auth/me", body: SESSION };
const aiOn = { path: "/system/capabilities", body: { ...CAPS, ai: { configured: true, provider: "groq", model: "m", reason: null } } };
const dashboard = [
  { path: "/resumes", body: [] },
  { path: "/insights/outcomes", body: { method_version: "outcomes-v1", min_sample: 5, total: { sent: 0, responded: 0, interviewed: 0, offers: 0, response_rate: null, interview_rate: null }, by_resume: [], by_match: [], median_days_to_response: null, unsent: 0 } },
  { path: "/insights/market", body: { method_version: "market-v1", jobs_analyzed: 0, has_master: false, coverage: null, top_gap: null, skills: [] } },
  { path: "/tailoring", body: [] },
  { path: "/proofs", body: [] },
  { path: "/cover-letters", body: [] },
];

describe("Career assistant", () => {
  it("asks a suggested question and shows the answer with its page links", async () => {
    const { calls } = mockApi([
      me, aiOn, ...dashboard,
      { method: "POST", path: "/assistant/chat", body: { method_version: "assistant-v1", reply: "Terraform and AWS are missing.", links: [{ label: "Skill gaps", path: "/skill-gaps" }] } },
    ]);
    renderApp("/");
    await userEvent.click(await screen.findByRole("button", { name: "Ask the assistant" }));
    const panel = screen.getByRole("dialog", { name: "Career assistant" });
    expect(within(panel).getByText(/sends your resume, saved jobs and applications to Groq/)).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole("button", { name: "Which skills am I missing for my saved jobs?" }));
    expect(await within(panel).findByText("Terraform and AWS are missing.")).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: /Skill gaps/ })).toHaveAttribute("href", "/skill-gaps");
    const sent = calls.find((c) => c.path === "/assistant/chat")!.body as { messages: { role: string; content: string }[] };
    expect(sent.messages).toEqual([{ role: "user", content: "Which skills am I missing for my saved jobs?" }]);
  });

  it("sends the conversation so far with a typed follow-up", async () => {
    const { calls } = mockApi([
      me, aiOn, ...dashboard,
      { method: "POST", path: "/assistant/chat", body: { method_version: "assistant-v1", reply: "Answer.", links: [] } },
    ]);
    renderApp("/");
    await userEvent.click(await screen.findByRole("button", { name: "Ask the assistant" }));
    const box = screen.getByLabelText("Your question");
    await userEvent.type(box, "First question{Enter}");
    await screen.findByText("Answer.");
    await userEvent.type(box, "And then?{Enter}");
    await screen.findAllByText("Answer.");
    const last = calls.filter((c) => c.path === "/assistant/chat").at(-1)!.body as { messages: { role: string }[] };
    expect(last.messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
  });

  it("says when AI is off and doesn't send anything", async () => {
    const { calls } = mockApi([me, ...dashboard]);
    renderApp("/");
    await userEvent.click(await screen.findByRole("button", { name: "Ask the assistant" }));
    expect(await screen.findByText(/needs AI, which isn't switched on/)).toBeInTheDocument();
    expect(calls.some((c) => c.path === "/assistant/chat")).toBe(false);
  });
});

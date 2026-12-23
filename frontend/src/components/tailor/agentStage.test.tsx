import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyResume, normalizeContent } from "@/services/resumeService";
import type { Session, TailoringChange } from "@/services/tailoringService";
import { AgentStage } from "./AgentStage";
import { agentEdits, removedSkills } from "./agentEdits";

const doc = normalizeContent({
  contact: { full_name: "Asha Rao", headline: "Developer" },
  summary: "Builds web apps.",
  skills: [{ name: "Angular" }, { name: "Photoshop" }],
  experience: [{ title: "Developer", company: "Acme", bullets: ["Made APIs."] }],
} as never);

const change = (kind: string, fields: Partial<TailoringChange>) =>
  ({ kind, decision: "accepted", flags: [], original: {}, proposed: {}, edited: null, ...fields }) as TailoringChange;

const session = (changes: TailoringChange[]) => ({ id: "s1", changes, preview: doc }) as unknown as Session;

const done = session([
  change("rewrite_bullet", { original: { text: "Made APIs." }, proposed: { text: "Designed REST APIs." } }),
  change("rewrite_bullet", { original: { text: "Old." }, proposed: { text: "Claimed more." }, flags: [{ kind: "claim", value: "x", message: "m", severity: "warn" }] }),
  change("rewrite_bullet", { original: { text: "Dropped." }, proposed: { text: "Not used." }, decision: "rejected" }),
  change("headline", { original: { text: "Developer" }, proposed: { text: "Full stack developer" } }),
  change("trim_skills", {
    original: { items: [{ id: "1", text: "Angular" }, { id: "2", text: "Photoshop" }] },
    proposed: { items: [{ id: "1", text: "Angular" }] },
  }),
]);

afterEach(() => vi.unstubAllGlobals());

describe("agent edits", () => {
  it("shows only real, kept rewrites, headline first, and marks what needs review", () => {
    expect(agentEdits(done)).toEqual([
      { kind: "headline", from: "Developer", to: "Full stack developer", flagged: false },
      { kind: "bullet", from: "Made APIs.", to: "Designed REST APIs.", flagged: false },
      { kind: "bullet", from: "Old.", to: "Claimed more.", flagged: true },
    ]);
  });

  it("prefers the wording the user edited", () => {
    const edited = change("summary", { original: { text: "A" }, proposed: { text: "B" }, edited: { text: "C" } });
    expect(agentEdits(session([edited]))[0]?.to).toBe("C");
  });

  it("names the skills a trim takes out", () => {
    expect(removedSkills(done)).toEqual(["Photoshop"]);
  });
});

describe("AgentStage", () => {
  it("is the plain progress panel with reduced motion, and moves on when the work ends", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const finish = vi.fn();
    const { rerender } = render(<AgentStage before={doc} session={null} onFinish={finish} />);
    expect(screen.getByText("Tailoring with maximum focus")).toBeInTheDocument();
    expect(finish).not.toHaveBeenCalled();
    rerender(<AgentStage before={doc} session={done} onFinish={finish} />);
    await waitFor(() => expect(finish).toHaveBeenCalledOnce());
  });

  it("works over the real resume and offers a way past the animation once it's done", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const user = userEvent.setup();
    const finish = vi.fn();
    const { rerender, container } = render(<AgentStage before={doc} session={null} onFinish={finish} />);
    expect(container.textContent).toContain("Asha Rao");
    expect(screen.queryByRole("button", { name: "See my changes" })).not.toBeInTheDocument();
    expect(await screen.findByText("Reader is reading your resume")).toBeInTheDocument();
    rerender(<AgentStage before={doc} session={done} onFinish={finish} />);
    await user.click(screen.getByRole("button", { name: "See my changes" }));
    expect(finish).toHaveBeenCalled();
  });
});

describe("AgentStage with a resume from the builder", () => {
  const made = {
    ...emptyResume(),
    contact: { ...emptyResume().contact, full_name: "Meera Nair", email: "meera@example.com" },
    summary: "Support engineer who turns long tickets into short help articles that customers find on their own.",
    skills: [{ id: "s1", name: "HTML5", category: "" }], // a number, but not a point to tick
    experience: [{ id: "e1", title: "Support Engineer", company: "Contoso", location: "", start_date: "2022", end_date: "", current: true, bullets: [...Array.from({ length: 7 }, (_, i) => `Cut reply time by ${i + 40}%.`), "Responsible for tickets."] }],
    other: [{ id: "o1", heading: "IELTS", lines: ["Band 8"] }],
  };

  afterEach(() => vi.useRealTimers());

  it("moves straight on with reduced motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const finish = vi.fn();
    const { container } = render(<AgentStage before={made} design={{ template: "classic" }} onFinish={finish} />);
    expect(container).toBeEmptyDOMElement();
    expect(finish).toHaveBeenCalledOnce();
  });

  it("writes it out in its template, ticks every strong point and moves on by itself", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const finish = vi.fn();
    render(<AgentStage before={made} design={{ template: "ledger-navy" }} onFinish={finish} />);
    expect(screen.getByRole("button", { name: "Get my PDF" })).toHaveFocus(); // the way past it, from the start
    const paper = screen.getByRole("img", { name: "Preview in the Ledger · Navy template", hidden: true });
    const words = paper.textContent;
    const said = new Set<string>();
    let typed = false;
    for (let ms = 0; ms < 12_000 && !finish.mock.calls.length; ms += 50) {
      await act(() => vi.advanceTimersByTimeAsync(50));
      said.add(screen.getByRole("status").textContent);
      typed ||= paper.textContent !== words;
    }
    expect([...said]).toEqual([
      "Starting",
      "Designer is setting up your template",
      "Writer is adding your contact details",
      "Writer is adding your summary",
      "Writer is adding your skills",
      "Writer is adding your experience",
      "Writer is adding IELTS",
      "Proofreader is ticking your strong points",
      "Your resume is ready",
    ]);
    expect(typed).toBe(true);
    // Typing borrows the page's own text: every word must be back, and every line showing.
    expect(paper.textContent).toBe(words);
    expect(paper.querySelectorAll(":is(p, li, [data-line]):not([data-on])")).toHaveLength(0);
    expect([...paper.querySelectorAll("[data-state=ok]")].map((el) => el.textContent)).toEqual(made.experience[0]!.bullets.slice(0, 7).map((b) => `•${b}`));
    expect(finish).toHaveBeenCalledOnce();
  });
});

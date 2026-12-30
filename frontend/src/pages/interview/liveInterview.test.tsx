import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { interviewService } from "@/services/interviewService";
import { CAPS, mockApi, renderApp, SESSION } from "@/test/utils";

// Her voice and the microphone are the browser's. Here she says everything at once, unless `voice`
// is told otherwise, and the test speaks through `mic`.
const { said, given, mic, voice } = vi.hoisted(() => ({
  said: [] as string[],
  given: [] as (((sentence: string) => Promise<ArrayBuffer>) | undefined)[],
  mic: { words: null as ((w: string) => void) | null, hearing: null as ((w: string) => void) | null },
  voice: { done: Promise.resolve(), said: 0, piece: null as ((text: string, before: number) => void) | null },
}));
const { filmOf } = vi.hoisted(() => ({ filmOf: vi.fn((_: string): { url: string; starts: number[] } | null => null) })); // this PC may have films, GitHub has none
vi.mock("@/components/interview/films", async (original) => ({ ...(await original<typeof import("@/components/interview/films")>()), filmOf }));
vi.mock("@/lib/speech", async (original) => ({
  ...(await original<typeof import("@/lib/speech")>()),
  canListen: () => true,
  speak: (text: string, { recordings, onPiece }: { recordings?: (sentence: string) => Promise<ArrayBuffer>; onPiece: (text: string, before: number) => void }) => {
    said.push(text);
    given.push(recordings);
    voice.piece = onPiece;
    return { done: voice.done, stop: () => undefined, said: () => voice.said };
  },
  listen: ({ onWords, onHearing }: { onWords: (w: string) => void; onHearing: (w: string) => void }) => {
    mic.words = onWords;
    mic.hearing = onHearing;
    return () => {
      mic.words = null;
    };
  },
}));

const PREP = "99999999-9999-4999-8999-999999999999";
const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const question = (n: number, category: string, text: string) => ({ id: `aaaaaaaaaaa${n}`, category, text, why: "w", requirement_ids: [], evidence: [], tips: [`Tip ${n}.`] });
const [Q1, Q2] = [question(1, "technical", "How have you used PostgreSQL?"), question(2, "hr", "What is your biggest weakness?")];
const ROOM = { id: ID, prep_id: PREP, job_title: "Engineer", status: "in_progress", question_count: 2, answered_count: 0, average_rating: null, created_at: "2026-12-24T05:00:00Z", completed_at: null, questions: [Q1, Q2], answers: [] as unknown[] };
const answered = (answer: string, feedback: unknown = null) => ({ ...ROOM, answered_count: 1, answers: [{ question_id: Q1.id, answer, self_rating: null, notes: "", feedback, updated_at: ROOM.created_at }] });
const FEEDBACK = { score: 4, strengths: ["Clear example."], improvements: ["Say what you did."], follow_up: "How did you measure it?", source: "groq (m)" };
const AI = { path: "/system/capabilities", body: { ...CAPS, ai: { configured: true, provider: "groq", model: "m", reason: null } } };
const url = `/interview/sessions/${ID}`;
const hear = (words: string) => act(async () => mic.words!(words));
const open = async () => {
  renderApp(`${url}/live`);
  await userEvent.click(await screen.findByRole("button", { name: "Start interview" }));
  await waitFor(() => expect(mic.words).not.toBeNull());
};

beforeEach(() => {
  said.length = 0;
  mic.words = null;
  voice.done = Promise.resolve();
  voice.said = 0;
});

describe("Interview with Ananya", () => {
  it("asks aloud, hears the answer, and says her feedback; the follow-up goes below the answer", async () => {
    const { calls } = mockApi([
      { path: "/auth/me", body: SESSION },
      AI,
      { path: url, body: ROOM },
      { method: "PUT", path: `${url}/answers/${Q1.id}`, body: answered("I moved reports to it.") },
      { method: "POST", path: `${url}/answers/${Q1.id}/evaluate`, body: answered("I moved reports to it.", FEEDBACK) },
    ]);
    await open();
    expect(said[0]).toMatch(/^Hello Ada, I'm Ananya.*for the Engineer role.*How have you used PostgreSQL\?$/);
    await hear("I moved reports");
    await hear("to it.");
    expect(screen.getByLabelText("Your answer")).toHaveValue("I moved reports to it.");
    await userEvent.click(screen.getByRole("button", { name: "I'm done" }));
    expect(await screen.findByText("4/5")).toBeInTheDocument();
    expect(said.at(-1)).toBe("Thank you. What worked well: Clear example. What to improve: Say what you did. I might ask next: How did you measure it?");
    expect(mic.words).toBeNull(); // not listening while she talks

    await userEvent.click(screen.getByRole("button", { name: "Answer the follow-up" }));
    expect(screen.getByText("Follow-up: How did you measure it?")).toHaveFocus();
    await hear("With the slow query log.");
    await userEvent.click(screen.getByRole("button", { name: "I'm done" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "PUT")).toHaveLength(2));
    expect(calls.filter((c) => c.method === "PUT")[1]!.body).toEqual({
      answer: "I moved reports to it.\n\nFollow-up: How did you measure it?\nWith the slow query log.",
      self_rating: null,
      notes: "",
    });
  });

  it("does what it is told: help, repeat, next question", async () => {
    const { calls } = mockApi([
      { path: "/auth/me", body: SESSION },
      AI,
      { path: url, body: ROOM },
      { method: "POST", path: `${url}/answers/${Q1.id}/ask`, body: { reply: "Name the project, then the 75% result.", check: ["75"] } },
    ]);
    await open();
    await hear("How should I answer this?");
    expect(await screen.findByText("Name the project, then the 75% result.")).toBeInTheDocument();
    expect(screen.getByText("Not from your resume: 75.")).toBeInTheDocument();
    await waitFor(() => expect(mic.words).not.toBeNull());
    await hear("I led it.");
    await hear("How do I answer this?"); // also part-way through an answer, which she is shown
    await waitFor(() => expect(calls.filter((c) => c.path.endsWith("/ask"))).toHaveLength(2));
    expect(calls.filter((c) => c.path.endsWith("/ask"))[1]!.body).toEqual({ message: "How should I answer this question?", draft: "I led it.", follow_up: "" });
    expect(screen.getByLabelText("Your answer")).toHaveValue("I led it.");
    await userEvent.clear(screen.getByLabelText("Your answer"));
    await waitFor(() => expect(mic.words).not.toBeNull());
    await hear("Repeat the question");
    await waitFor(() => expect(said.at(-1)).toBe(Q1.text));
    await waitFor(() => expect(mic.words).not.toBeNull());
    await hear("Next question");
    expect(await screen.findByText("Question 2 of 2 · HR questions")).toBeInTheDocument();
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("drops feedback that arrives after the user has moved on", async () => {
    const { calls, fetchMock } = mockApi([
      { path: "/auth/me", body: SESSION },
      AI,
      { path: url, body: ROOM },
      { method: "PUT", path: `${url}/answers/${Q1.id}`, body: answered("First.") },
      { method: "POST", path: `${url}/answers/${Q1.id}/evaluate`, body: answered("First.", FEEDBACK) },
    ]);
    const reply = fetchMock.getMockImplementation()!;
    let arrive = () => undefined as void;
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input).endsWith("/evaluate")) await new Promise<void>((resolve) => (arrive = resolve));
      return reply(input, init);
    });
    await open();
    await userEvent.type(screen.getByLabelText("Your answer"), "First.");
    await userEvent.click(screen.getByRole("button", { name: "I'm done" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    await userEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(await screen.findByText("Question 2 of 2 · HR questions")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Your answer"), "Second.");
    await act(async () => arrive());
    await waitFor(() => expect(calls.some((c) => c.path.endsWith("/evaluate"))).toBe(true));
    expect(screen.getByLabelText("Your answer")).toHaveValue("Second.");
    expect(said.at(-1)).toBe(Q2.text);
  });

  it("never replaces a saved answer without asking", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { calls } = mockApi([
      { path: "/auth/me", body: SESSION },
      { path: url, body: { ...answered("A full answer."), questions: [Q1], question_count: 1 } },
      { method: "POST", path: `${url}/complete`, body: { ...answered("A full answer."), questions: [Q1], status: "completed" } },
    ]);
    renderApp(`${url}/live`);
    await userEvent.click(await screen.findByRole("button", { name: "Continue interview" }));
    await waitFor(() => expect(mic.words).not.toBeNull());
    await hear("um");
    await userEvent.click(screen.getByRole("button", { name: "End interview" }));
    expect(await screen.findByRole("heading", { name: "Interview finished" })).toHaveFocus();
    expect(confirm).toHaveBeenCalledOnce();
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
    confirm.mockRestore();
  });

  it("asks them all again when all are answered, and says that a new answer replaces the old", async () => {
    const all = answered("One.");
    const { calls } = mockApi([
      { path: "/auth/me", body: SESSION },
      { path: url, body: { ...all, answered_count: 2, answers: [...all.answers, { ...(all.answers[0] as object), question_id: Q2.id }] } },
    ]);
    renderApp(`${url}/live`);
    await userEvent.click(await screen.findByRole("button", { name: "Continue interview" }));
    expect(said[0]).toContain("We'll go through 2 questions");
    await waitFor(() => expect(mic.words).not.toBeNull());
    expect(screen.getByText(/Sending a new answer replaces it/)).toBeInTheDocument();
    await userEvent.dblClick(screen.getByRole("button", { name: "Skip" })); // which skips one, not two
    expect(await screen.findByText("Question 2 of 2 · HR questions")).toBeInTheDocument();
    expect(calls.some((c) => c.path.endsWith("/complete"))).toBe(false);
  });

  it("counts only the questions that are left", async () => {
    mockApi([{ path: "/auth/me", body: SESSION }, { path: url, body: answered("One.") }]);
    renderApp(`${url}/live`);
    await userEvent.click(await screen.findByRole("button", { name: "Continue interview" }));
    expect(said[0]).toMatch(/We'll go through one question .*What is your biggest weakness\?$/);
  });

  it("does not offer the microphone as a way to cut in to someone who chose to type", async () => {
    voice.done = new Promise(() => undefined); // she is still talking
    mockApi([{ path: "/auth/me", body: SESSION }, { path: url, body: ROOM }]);
    renderApp(`${url}/live`);
    await userEvent.click(await screen.findByRole("checkbox", { name: "I'll speak my answers" }));
    await userEvent.click(screen.getByRole("button", { name: "Start interview" }));
    expect(await screen.findByRole("button", { name: "Use microphone" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Answer now" })).not.toBeInTheDocument();
  });

  it("shows her words as she gets to them, on the picture and in the question", async () => {
    let finish = () => undefined as void;
    voice.done = new Promise((resolve) => (finish = resolve));
    mockApi([{ path: "/auth/me", body: SESSION }, { path: url, body: ROOM }]);
    renderApp(`${url}/live`);
    await userEvent.click(await screen.findByRole("button", { name: "Start interview" }));
    const heading = await screen.findByRole("heading", { name: Q1.text }); // all of it, for a screen reader
    const [now, later] = heading.querySelectorAll("span");
    expect([now!.textContent, later!.textContent]).toEqual(["", Q1.text]); // she is still greeting
    expect(screen.queryByText("Speaking")).not.toBeInTheDocument(); // nothing is heard yet

    const before = said[0]!.split(" ").length - 5;
    act(() => voice.piece!(Q1.text, before));
    voice.said = before + 3;
    await waitFor(() => expect(now).toHaveTextContent("How have you"));
    expect(later).toHaveTextContent("used PostgreSQL?");
    expect(screen.getByText("Speaking")).toBeInTheDocument();
    const caption = await screen.findByText("How have you", { selector: "p > span" });
    expect(caption.nextSibling).toHaveClass("opacity-0");

    await act(async () => finish());
    expect(heading.querySelector("span")).toBeNull();
    expect(heading).toHaveTextContent(Q1.text);
  });

  it("keeps the speaking pace right when she is asked something part-way", async () => {
    let clock = 1_000_000;
    const time = vi.spyOn(Date, "now").mockImplementation(() => clock);
    const say = async (words: number, seconds: number) => {
      await waitFor(() => expect(mic.words).not.toBeNull());
      await hear("word word");
      clock += seconds * 1000;
      await hear(Array(words - 2).fill("word").join(" "));
    };
    mockApi([{ path: "/auth/me", body: SESSION }, { path: url, body: ROOM }, { method: "PUT", path: `${url}/answers/${Q1.id}`, body: answered("word") }]);
    await open();
    await say(132, 60);
    await hear("Repeat the question");
    clock += 5_000;
    await say(28, 12);
    await userEvent.click(screen.getByRole("button", { name: "I'm done" }));
    expect(await screen.findByText("You spoke for 1 min 12 s, about 135 words a minute, a good pace.")).toBeInTheDocument();
    time.mockRestore();
  });

  it("saves an answer once when ending fails and is tried again", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const { calls, routes } = mockApi([
      { path: "/auth/me", body: SESSION },
      { path: url, body: ROOM },
      { method: "PUT", path: `${url}/answers/${Q1.id}`, body: answered("Typed.") },
      { method: "POST", path: `${url}/complete`, status: 500, body: { code: "INTERNAL_ERROR", message: "Something went wrong.", request_id: "r1" } },
    ]);
    await open();
    await userEvent.type(screen.getByLabelText("Your answer"), "Typed.");
    await userEvent.click(screen.getByRole("button", { name: "End interview" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    Object.assign(routes.find((r) => r.path.endsWith("/complete"))!, { status: 200, body: { ...answered("Typed."), status: "completed" } });
    await userEvent.click(screen.getByRole("button", { name: "End interview" }));
    expect(await screen.findByRole("heading", { name: "Interview finished" })).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1);
    expect(confirm).not.toHaveBeenCalled(); // to replace the answer with itself
    confirm.mockRestore();
  });

  it("asks before leaving, also with words it is still working out", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    mockApi([{ path: "/auth/me", body: SESSION }, { path: url, body: ROOM }]);
    await open();
    await act(async () => mic.hearing!("I led the"));
    await userEvent.click(screen.getByRole("link", { name: "Questions" }));
    expect(confirm).toHaveBeenCalledOnce();
    expect(screen.getByText("I led the…")).toBeInTheDocument();
    confirm.mockRestore();
  });

  it("works without AI: she answers with the tips, and keeps what was typed", async () => {
    const { calls } = mockApi([
      { path: "/auth/me", body: SESSION },
      { path: url, body: ROOM },
      { method: "PUT", path: `${url}/answers/${Q1.id}`, body: answered("Typed.") },
      { method: "POST", path: `${url}/complete`, body: { ...answered("Typed."), status: "completed" } },
    ]);
    await open();
    await userEvent.type(screen.getByLabelText("Your answer"), "Typed.");
    await userEvent.click(screen.getByRole("button", { name: "How should I answer?" }));
    await waitFor(() => expect(said.at(-1)).toBe("Here is how I would approach it. Tip 1."));
    expect(screen.queryByLabelText(/Ask Ananya anything/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "End interview" }));
    expect(await screen.findByRole("heading", { name: "Interview finished" })).toBeInTheDocument();
    expect(calls.find((c) => c.method === "PUT")?.body).toMatchObject({ answer: "Typed." });
    expect(screen.getByRole("link", { name: "See my review" })).toHaveAttribute("href", url);
  });
});

describe("What she says about an answer", () => {
  it("is in her own words, and asks on in different ways", async () => {
    const own = { ...FEEDBACK, spoken: "That is a clear story. I'd add what changed for the users." };
    mockApi([
      { path: "/auth/me", body: SESSION },
      AI,
      { path: url, body: ROOM },
      { method: "PUT", path: `${url}/answers/${Q1.id}`, body: answered("I moved reports to it.") },
      { method: "POST", path: `${url}/answers/${Q1.id}/evaluate`, body: answered("I moved reports to it.", own) },
    ]);
    await open();
    await hear("I moved reports to it.");
    await userEvent.click(screen.getByRole("button", { name: "I'm done" }));
    await screen.findByText("4/5");
    expect(said.at(-1)).toBe("That is a clear story. I'd add what changed for the users. Let me ask you one more thing. How did you measure it?");
  });
});

describe("Ananya's own voice", () => {
  it("is fetched ahead, survives one failure, and is given up after two in a row", async () => {
    const speech = vi.spyOn(interviewService, "speech").mockResolvedValue(new ArrayBuffer(8));
    mockApi([{ path: "/auth/me", body: SESSION }, { path: "/system/capabilities", body: { ...CAPS, voice: { configured: true, own: true } } }, { path: url, body: ROOM }]);
    renderApp(`${url}/live`);
    const start = await screen.findByRole("button", { name: "Start interview" });
    await waitFor(() => expect(speech.mock.calls).toEqual([["Hello Ada, I'm Ananya."], ["We'll go through two questions for the Engineer role."]]));
    await userEvent.click(start);
    const recordings = given.at(-1)!;
    expect((await recordings("Hello Ada, I'm Ananya.")).byteLength).toBe(8);
    expect(speech.mock.calls.filter(([words]) => words === "Hello Ada, I'm Ananya.")).toHaveLength(1); // it was here already
    speech.mockRejectedValue(new Error("503"));
    await expect(recordings("Next.")).rejects.toThrow();
    await userEvent.click(await screen.findByRole("button", { name: "Repeat" }));
    expect(given.at(-1)).toBeDefined(); // once can happen: the next line is in her own voice again
    await expect(given.at(-1)!("Next.")).rejects.toThrow();
    await userEvent.click(screen.getByRole("button", { name: "Repeat" }));
    expect(given.at(-1)).toBeUndefined();
    speech.mockRestore();
  });

  it("gives way to her film of a question, where there is one, after the greeting", async () => {
    filmOf.mockImplementation((text) => (text === Q2.text ? { url: "/film.mp4", starts: [0] } : null));
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const only = { ...ROOM, questions: [Q2], question_count: 1 };
    const speech = vi.spyOn(interviewService, "speech").mockResolvedValue(new ArrayBuffer(8));
    const room = (own: boolean) => mockApi([{ path: "/auth/me", body: SESSION }, { path: "/system/capabilities", body: { ...CAPS, voice: { configured: true, own } } }, { path: url, body: only }]);
    room(true);
    const { container, unmount } = renderApp(`${url}/live`);
    await userEvent.click(await screen.findByRole("button", { name: "Start interview" }));
    const film = await waitFor(() => container.querySelector<HTMLVideoElement>('video[src="/film.mp4"]')!);
    await waitFor(() => expect(film).toHaveClass("opacity-100"));
    expect(said.at(-1)).toMatch(/^Hello Ada.*Let's start\. ?$/); // the question itself is the film's
    act(() => void film.dispatchEvent(new Event("ended")));
    await waitFor(() => expect(film).toHaveClass("opacity-0"));
    unmount();

    room(false); // she speaks with another voice: a film would change it for one line
    renderApp(`${url}/live`);
    await userEvent.click(await screen.findByRole("button", { name: "Start interview" }));
    await waitFor(() => expect(said.at(-1)).toContain(Q2.text));
    filmOf.mockReset().mockReturnValue(null);
    play.mockRestore();
    speech.mockRestore();
  });

  it("is not asked for when the server has none", async () => {
    const speech = vi.spyOn(interviewService, "speech");
    mockApi([{ path: "/auth/me", body: SESSION }, { path: "/system/capabilities", body: CAPS }, { path: url, body: ROOM }]);
    await open();
    expect(given.at(-1)).toBeUndefined();
    expect(speech).not.toHaveBeenCalled();
    speech.mockRestore();
  });
});

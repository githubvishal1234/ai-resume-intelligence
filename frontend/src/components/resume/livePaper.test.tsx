import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyResume, type Experience, type ResumeDoc } from "@/services/resumeService";
import { LivePaper } from "./LivePaper";

const role: Experience = { id: "e1", title: "Support Engineer", company: "Contoso", location: "", start_date: "2022", end_date: "", current: true, bullets: ["Cut reply time."] };
const doc: ResumeDoc = { ...emptyResume(), summary: "Support engineer.", experience: [role] };

// jsdom has no layout, so these tests check which words the cursor is sent to, not where they are.
let sentTo: string[];
beforeEach(() => {
  sentTo = [];
  vi.useFakeTimers();
  Range.prototype.getBoundingClientRect = function (this: Range) {
    sentTo.push(this.toString());
    return new DOMRect(0, 0, 80, 10);
  };
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
});
afterEach(() => vi.useRealTimers());

const setup = (reduced: boolean) => {
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  const { rerender } = render(<LivePaper doc={doc} template="classic" />);
  return {
    change: (next: Partial<ResumeDoc>) => act(async () => rerender(<LivePaper doc={{ ...doc, ...next }} template="classic" />)),
    cursor: screen.getByText("Writer").parentElement!,
  };
};

describe("LivePaper", () => {
  it("sends the Writer to the words that changed, then lets go of them", async () => {
    const { change, cursor } = setup(false);
    expect(cursor.style.opacity).toBe("");
    await change({ summary: "Support engineer who writes." });
    await change({ experience: [{ ...role, bullets: ["Cut reply time.", "Wrote 30 help articles."] }] });
    expect(sentTo).toEqual(["Support engineer who writes.", "•Wrote 30 help articles."]);
    expect(cursor.style.opacity).toBe("1");
    act(() => vi.advanceTimersByTime(2_000));
    expect(cursor.style.opacity).toBe("0");
  });

  it("marks the point that was added, not the ones it pushed down", async () => {
    const { change } = setup(false);
    await change({ experience: [{ ...role, bullets: ["Wrote 30 help articles.", "Cut reply time."] }] });
    expect(sentTo).toEqual(["•Wrote 30 help articles."]);
  });

  it("stays put when a section goes, or when there is nothing to read", async () => {
    const { change, cursor } = setup(false);
    await change({ summary: "" });
    expect(sentTo).toEqual([]);
    Range.prototype.getBoundingClientRect = () => new DOMRect();
    await change({ summary: " " });
    expect(cursor.style.opacity).toBe("");
  });

  it("does nothing with reduced motion", async () => {
    const { change, cursor } = setup(true);
    await change({ summary: "Support engineer who writes." });
    expect(sentTo).toEqual([]);
    expect(cursor.style.opacity).toBe("");
  });
});

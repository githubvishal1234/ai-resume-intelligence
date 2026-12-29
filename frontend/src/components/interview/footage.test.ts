import { describe, expect, it } from "vitest";
import her from "@/assets/interviewer/ananya-rests.json";
import { beatsOf } from "@/lib/phrases";
import { calmLike, clipAt, plan } from "./footage";

const SAID = [
  "Tell me about something you built that had to stay up.",
  "Say what it was, how big it was, and the result. Then say in one sentence what you did on the day it nearly went down.",
  "Hello Priya, I'm Ananya. We'll go through three questions for the Senior Backend Engineer role. Take your time, and ask me how to answer whenever you like. Let's start. What is your biggest weakness?",
];
const together = (at: number) => her.rests.some(([from = 0, to = 0]) => at % her.seconds >= from - 0.01 && at % her.seconds <= to + 0.01);

describe("plan", () => {
  it.each(SAID)("has her lips together whenever her voice rests: %s", (text) => {
    const beats = beatsOf(text);
    const steps = plan(beats, 0);
    expect(together(steps[0]!.at)).toBe(true);
    for (const { talks, from, to } of beats) if (!talks) for (const ms of [from, (from + to) / 2, to]) expect(together(clipAt(steps, ms)), `${ms} ms`).toBe(true);
  });

  it.each(SAID)("never goes back, and stays near the speed she was filmed at: %s", (text) => {
    const beats = beatsOf(text);
    const steps = plan(beats, 0);
    for (const { talks, from, to } of beats) {
      const speed = ((clipAt(steps, to) - clipAt(steps, from)) * 1000) / (to - from);
      expect(speed).toBeGreaterThan(talks ? 0.5 : 0);
      if (talks) expect(speed).toBeLessThan(1.4);
    }
  });

  it("starts where her head is about where it was in the other clip", () => {
    const apart = (at: number, calm: number) => {
      const [, , ...head] = her.rests.find(([, to]) => Math.abs(to! - 0.04 - (at % her.seconds)) < 0.02)!;
      return Math.max(...head.map((v, i) => Math.abs(v - her.calm[calm * 4]![i]!)));
    };
    for (const calm of [0, 2, 8]) expect(apart(plan(beatsOf(SAID[0]!), calm)[0]!.at, calm)).toBeLessThan(15);
  });

  it("goes round the clip for a long answer", () => {
    const long = Array(6).fill(SAID[1]).join(" ");
    expect(plan(beatsOf(long), 0).at(-1)!.at).toBeGreaterThan(her.seconds * 1.5);
  });
});

describe("calmLike", () => {
  it("finds a moment of the other clip with her head in about the same place", () => {
    expect(calmLike(0.2)).toBeLessThan(her.calm.length / 4);
    const [, , ...head] = her.rests.find(([from]) => from === 9.46)!;
    const there = her.calm[calmLike(9.5) * 4]!;
    expect(Math.max(...head.map((v, i) => Math.abs(v - there[i]!)))).toBeLessThan(5);
  });
});

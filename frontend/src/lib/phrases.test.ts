import { describe, expect, it } from "vitest";
import { HEARD } from "./heard";
import { beatsOf, timeOf } from "./phrases";

/** How long each phrase is and each rest after it. */
const lengths = (text: string) => beatsOf(text).map(({ talks, from, to }) => `${talks ? "talks" : "rests"} ${Math.round(to - from)}`);

describe("beatsOf", () => {
  it("rests at commas, and after a sentence for as long as it is", () => {
    expect(lengths("Good, now the next one. Take your time and tell me what you did on the day it went down.")).toEqual(["talks 373", "rests 180", "talks 931", "rests 350", "talks 3163", "rests 700"]);
    expect(lengths("Thank you. Yes.").filter((beat) => beat.startsWith("rests"))).toEqual(["rests 200", "rests 200"]);
  });

  it("takes figures as words, and no point in a number or a name for a full stop", () => {
    expect(lengths("I used Node.js for 99.95% of it")).toHaveLength(1);
    expect(beatsOf("In 2026")[0]!.to).toBeGreaterThan(beatsOf("In May")[0]!.to + 500);
  });

  it("goes on without a break, and copes with nothing to say", () => {
    const beats = beatsOf("One, two (three). Four?! Five");
    beats.slice(1).forEach((beat, i) => expect(beat.from).toBeCloseTo(beats[i]!.to));
    for (const text of ["", "...", "?!", " , "]) expect(beatsOf(text)).toEqual([]);
  });

  it("takes as long as she really does for the lines that are always the same", () => {
    for (const [line, ms] of Object.entries(HEARD)) expect(beatsOf(line).findLast((beat) => beat.talks)!.to, line).toBeCloseTo(ms);
    const both = beatsOf("What is your biggest weakness? What are your salary expectations?");
    expect(both[0]!.to).toBeCloseTo(HEARD["What is your biggest weakness?"]!);
    expect(both[2]!.to - both[2]!.from).toBeCloseTo(HEARD["What are your salary expectations?"]!);
  });

  // When she really stops at each pause, from recordings of her Chrome voice.
  it.each([
    ["I checked every invoice twice, once in the morning and once before lunch.", [1.8, 4.2]],
    ["Name a concrete project, its scale, and one trade-off you made.", [1.5, 2.2, 3.7]],
  ])("is close to her voice: %s", (text, heard) => {
    const ends = beatsOf(text).filter((beat) => beat.talks).map((beat) => beat.to / 1000);
    expect(ends).toHaveLength(heard.length);
    ends.forEach((end, i) => expect(Math.abs(end - heard[i]!)).toBeLessThan(0.4));
  });
});

describe("timeOf", () => {
  it("finds the moment of a letter, in a phrase and in a rest", () => {
    const text = "Good, now the next one.";
    const beats = beatsOf(text);
    expect(timeOf(beats, 0, text.length)).toBe(0);
    expect(timeOf(beats, text.indexOf("now"), text.length)).toBeCloseTo(beats[2]!.from);
    expect(timeOf(beats, text.indexOf("next"), text.length)).toBeGreaterThan(beats[2]!.from);
    expect(timeOf(beats, text.length, text.length)).toBeCloseTo(beats.at(-1)!.to);
    expect(timeOf([], 3, 0)).toBe(0);
  });
});

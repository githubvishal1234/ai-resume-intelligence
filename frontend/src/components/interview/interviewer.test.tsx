import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { beatsOf } from "@/lib/phrases";
import type { Speech } from "@/lib/speech";
import { Interviewer } from "./Interviewer";

const play = vi.fn(function (this: HTMLMediaElement) {
  Object.defineProperty(this, "paused", { value: false, configurable: true });
  return Promise.resolve();
});
const pause = vi.fn(function (this: HTMLMediaElement) {
  Object.defineProperty(this, "paused", { value: true, configurable: true });
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(play);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(pause);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("shows her talking while she is heard, and lets her rest when her voice does", () => {
  const beats = beatsOf("Good, now the next one.");
  let now: number | null = null;
  const speech = { current: { beats: () => beats, in: (ahead: number) => (now === null ? null : Math.min(now + ahead, beats.at(-1)!.to)) } as Speech };
  const { container, rerender } = render(<Interviewer talks={false} speech={speech} />);
  const [calm, talk] = container.querySelectorAll("video");
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  wait(200);
  expect(calm!.paused).toBe(false);
  expect(talk).toHaveClass("opacity-0");

  rerender(<Interviewer talks speech={speech} />);
  wait(100);
  expect(talk).toHaveClass("opacity-0"); // ready, but her voice is still to come
  const start = talk!.currentTime;
  now = 0;
  wait(50);
  expect(talk).toHaveClass("opacity-100");
  expect(talk!.paused).toBe(false);
  expect(talk!.playbackRate).toBeGreaterThan(0.3);
  expect(talk!.playbackRate).toBeLessThanOrEqual(1.8);

  now = beats.at(-1)!.to; // she has finished, and the clip is where it should be by then
  for (let i = 0; i < 40 && !talk!.paused; i++) {
    talk!.currentTime += 0.1;
    wait(50);
  }
  expect(talk!.paused).toBe(true);
  expect(talk!.currentTime).toBeGreaterThan(start);

  now = null;
  rerender(<Interviewer talks={false} speech={speech} />);
  expect(talk).toHaveClass("opacity-0");
});

it("keeps to her portrait when motion is reduced", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  const { container } = render(<Interviewer talks speech={{ current: null }} />);
  expect(container.querySelector("video")).toBeNull();
  expect(container.querySelector("img")).toBeInTheDocument();
});

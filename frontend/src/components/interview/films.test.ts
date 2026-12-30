import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { playFilm } from "./films";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const FILM = { url: "/film.mp4", starts: [0.2, 0.5, 1, 1.4] };
const start = async (silent = false) => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue();
  const video = document.createElement("video");
  const shown: [string, number][] = [];
  const speech = (await playFilm(video, FILM, ["Good morning.", "Please begin."], { silent, onPiece: (...piece) => shown.push(piece) }))!;
  const at = (second: number) => {
    video.currentTime = second;
    vi.advanceTimersByTime(50);
    return speech.said();
  };
  return { video, shown, speech, at };
};

it("plays as calmly as she speaks, and tells each word and sentence as she gets to it", async () => {
  const { video, shown, speech, at } = await start();
  expect(video.defaultPlaybackRate).toBeCloseTo(1 / 1.2);
  expect([at(0), at(0.3), at(0.6)]).toEqual([0, 1, 2]);
  expect(shown).toEqual([["Good morning.", 0]]);
  expect(at(1.1)).toBe(3);
  expect(shown.at(-1)).toEqual(["Please begin.", 2]);
  speech.stop();
  await speech.done;
  expect(speech.said()).toBe(4);
  expect(vi.getTimerCount()).toBe(0);
});

it("has all its words at once when she is muted", async () => {
  const { video, speech, at } = await start(true);
  expect(video.muted).toBe(true);
  expect(at(0)).toBe(4);
  speech.stop();
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { phrasesIn } from "./recorded";
import { speak } from "./speech";

const RATE = 1_000;
/** Sound and silence by turns, in milliseconds, beginning with silence. */
const recordingWith = (...spans: number[]) => Float32Array.from(spans.flatMap((ms, i) => Array.from({ length: ms }, (_, n) => (i % 2 ? (n % 2 ? 0.5 : -0.5) : 0))));

describe("phrasesIn", () => {
  it("finds where she speaks, and takes a short gap for a part of it", () => {
    const [first, second, ...more] = phrasesIn(recordingWith(200, 500, 80, 300, 400, 600, 100), RATE);
    expect(more).toEqual([]);
    expect(Math.abs(first![0] - 200)).toBeLessThanOrEqual(10);
    expect(Math.abs(first![1] - 1_080)).toBeLessThanOrEqual(10);
    expect(Math.abs(second![0] - 1_480)).toBeLessThanOrEqual(10);
    expect(phrasesIn(recordingWith(500), RATE)).toEqual([]);
  });
});

describe("speak with recordings", () => {
  const played: number[] = [];
  const stop = vi.fn();
  const browser: string[] = [];
  beforeEach(() => {
    vi.useFakeTimers();
    played.length = browser.length = 0;
    stop.mockClear();
    vi.stubGlobal("AudioContext", class {
      state = "running";
      destination = {};
      get currentTime() { return performance.now() / 1000; }
      resume = () => Promise.resolve();
      decodeAudioData = (sound: ArrayBuffer) => Promise.resolve({ sampleRate: RATE, getChannelData: () => new Float32Array(sound) });
      createBufferSource = () => ({ connect: () => undefined, start: (at: number) => played.push(Math.round(at * 1000)), stop });
    });
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 Firefox/150.0" });
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(readonly text: string) {} });
    vi.stubGlobal("speechSynthesis", {
      getVoices: () => [{ name: "Microsoft Heera - English (India)", lang: "en-IN" }],
      cancel: () => undefined,
      speak: (u: { text: string; onstart: () => void; onend: () => void }) => {
        browser.push(u.text);
        u.onstart();
        u.onend();
      },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const sound = () => Promise.resolve(recordingWith(100, 900, 300, 1_000, 50).buffer as ArrayBuffer);

  it("says each sentence once the one before is over, and her lips rest where the recording does", async () => {
    const asked: string[] = [];
    const shown: string[] = [];
    const speech = speak("In 5 days, you said. Then what happened?", {
      recordings: (words) => { asked.push(words); return sound(); },
      onPiece: (piece) => shown.push(piece),
    });
    const began = performance.now();
    await vi.advanceTimersByTimeAsync(100);
    expect(asked).toEqual(["In five days, you said.", "Then what happened?"]); // the second ahead of time
    expect(shown).toEqual(["In 5 days, you said."]);
    const [first, comma] = speech.beats();
    const heard = played[0]! - began; // she has two phrases in both, so her lips follow each
    await vi.advanceTimersByTimeAsync(heard + 900 - 100);
    expect(speech.in(0)! / first!.to).toBeCloseTo(1, 1);
    expect(speech.in(150)).toBeGreaterThan(comma!.from);
    expect(speech.in(150)).toBeLessThan(comma!.to);
    await vi.advanceTimersByTimeAsync(10_000);
    await speech.done;
    expect(shown).toEqual(["In 5 days, you said.", "Then what happened?"]);
    expect(played[1]! - played[0]!).toBeGreaterThan(2_200); // the first, and a rest
    expect(played[1]! - played[0]!).toBeLessThan(3_100);
    expect(browser).toEqual([]);
    expect(speech.in(0)).toBeNull();
  });

  it("goes on in the browser's voice from the first sentence that has no recording", async () => {
    const shown: string[] = [];
    const speech = speak("One. Two. Three.", { recordings: (words) => (words === "Two." ? Promise.reject(new Error("503")) : sound()), onPiece: (p) => shown.push(p) });
    await vi.advanceTimersByTimeAsync(10_000);
    await speech.done;
    expect(played).toHaveLength(1);
    expect(browser).toEqual(["Two. Three."]);
    expect(shown.slice(0, 2)).toEqual(["One.", "Two."]);
  });

  it("stops at once, and asks for nothing more", async () => {
    const asked: string[] = [];
    const speech = speak("One. Two. Three.", { recordings: (words) => { asked.push(words); return words === "One." ? sound() : new Promise(() => undefined); } });
    await vi.advanceTimersByTimeAsync(300);
    speech.stop();
    await speech.done;
    expect(stop).toHaveBeenCalled();
    expect(asked).toEqual(["One.", "Two."]);
    expect(browser).toEqual([]);
  });

  it("makes no sound when she is muted", async () => {
    const speech = speak("One.", { silent: true, recordings: sound });
    await vi.advanceTimersByTimeAsync(2_000);
    await speech.done;
    expect(played).toEqual([]);
  });
});

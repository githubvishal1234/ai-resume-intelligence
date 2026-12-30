import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { levelFor, phrasesIn, stretch, tighten } from "./recorded";
import { speak } from "./speech";
import { SLOWER } from "./words";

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

describe("tighten", () => {
  it("shortens long rests, keeps short ones and all that is said", () => {
    const { samples, phrases } = tighten(recordingWith(300, 500, 450, 600, 170, 400, 200), RATE);
    const rests = phrases.slice(1).map(([from], i) => from - phrases[i]![1]);
    expect(rests).toHaveLength(2);
    for (const rest of rests) expect(rest).toBeGreaterThan(140);
    for (const rest of rests) expect(rest).toBeLessThanOrEqual(211);
    const loud = (all: Float32Array) => all.reduce((n, v) => n + (Math.abs(v) > 0.4 ? 1 : 0), 0);
    expect(loud(samples)).toBe(1_500);
    expect(phrases[0]![0]).toBe(0);
    expect(tighten(recordingWith(300), RATE).phrases).toEqual([]);
  });
});

describe("stretch", () => {
  it("makes a sound longer, and not lower, softer or louder", () => {
    const rate = 8_000;
    const tone = Float32Array.from({ length: rate }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 200 * i) / rate));
    const slow = stretch(tone, rate, 1.2);
    expect(slow).toHaveLength(9_600);
    const waves = slow.reduce((n, v, i) => n + (i && slow[i - 1]! < 0 && v >= 0 ? 1 : 0), 0);
    expect(Math.abs(waves - 240)).toBeLessThanOrEqual(3); // 200 a second, as before
    for (let from = 100; from + 400 < slow.length; from += 400) {
      const part = slow.subarray(from, from + 400);
      expect(Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / 400)).toBeCloseTo(0.354, 1);
    }
    expect(stretch(new Float32Array(0), rate, 1.2)).toHaveLength(0);
  });
});

describe("levelFor", () => {
  it("brings a quiet and a loud sentence to the same level, and silence to none", () => {
    const quiet = recordingWith(100, 500, 300, 400).map((v) => v * 0.1);
    const loud = recordingWith(100, 500, 300, 400).map((v) => v * 0.3);
    const level = (samples: Float32Array) => levelFor(samples, phrasesIn(samples, RATE), RATE);
    expect(level(quiet) * 0.05).toBeCloseTo(level(loud) * 0.15, 2);
    expect(level(quiet.map((v) => v * 0.001))).toBe(4); // never turned up more than that: it would be noise
    expect(levelFor(new Float32Array(100), [], RATE)).toBe(1);
  });
});

describe("speak with recordings", () => {
  const played: number[] = [];
  const lengths: number[] = [];
  const stop = vi.fn();
  const browser: string[] = [];
  beforeEach(() => {
    vi.useFakeTimers();
    played.length = lengths.length = browser.length = 0;
    stop.mockClear();
    vi.stubGlobal("AudioContext", class {
      state = "running";
      destination = {};
      get currentTime() { return performance.now() / 1000; }
      resume = () => Promise.resolve();
      decodeAudioData = (sound: ArrayBuffer) => Promise.resolve({ sampleRate: RATE, getChannelData: () => new Float32Array(sound) });
      createBuffer = (_: number, length: number) => {
        lengths.push(length);
        return { getChannelData: () => new Float32Array(length) };
      };
      node = (): object => ({ connect: (to: unknown) => to, frequency: {}, gain: {}, Q: {}, threshold: {}, knee: {}, ratio: {}, attack: {}, release: {} });
      createGain = this.node;
      createBiquadFilter = this.node;
      createDynamicsCompressor = this.node;
      createBufferSource = () => ({ connect: (to: unknown) => to, start: (at: number) => played.push(Math.round(at * 1000)), stop });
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
    const speech = speak("In 5 days, you said. Then what happened next?", {
      recordings: (words) => { asked.push(words); return sound(); },
      onPiece: (piece) => shown.push(piece),
    });
    const began = performance.now();
    await vi.advanceTimersByTimeAsync(100);
    expect(asked).toEqual(["In five days, you said.", "Then what happened next?"]); // the second ahead of time
    expect(shown).toEqual(["In 5 days, you said."]);
    const [first, comma] = speech.beats();
    const heard = played[0]! - began; // she has two phrases in both, so her lips follow each
    await vi.advanceTimersByTimeAsync(heard + 900 * SLOWER - 100);
    expect(speech.in(0)! / first!.to).toBeCloseTo(1, 1);
    expect(speech.in(150)).toBeGreaterThan(comma!.from);
    expect(speech.in(150)).toBeLessThan(comma!.to);
    expect(speech.said()).toBeGreaterThan(1); // of five words, where in a sentence is for wordTimes.test.ts
    expect(speech.said()).toBeLessThan(5);
    await vi.advanceTimersByTimeAsync(1_300 * SLOWER);
    expect(speech.said()).toBe(5); // and not one of the next sentence
    await vi.advanceTimersByTimeAsync(10_000);
    await speech.done;
    expect(shown).toEqual(["In 5 days, you said.", "Then what happened next?"]);
    expect(lengths[0]! / RATE).toBeCloseTo(2.19 * 1.2, 1); // slower than it was recorded
    const long = (900 + 210 + 1_000) * SLOWER; // the first, with a shorter rest in it
    expect(played[1]! - played[0]!).toBeGreaterThan(long + 100); // and a breath
    expect(played[1]! - played[0]!).toBeLessThan(long + 450);
    expect(browser).toEqual([]);
    expect(speech.in(0)).toBeNull();
    expect(speech.said()).toBe(9);
  });

  it("goes on in the browser's voice from the first sentence that has no recording", async () => {
    const shown: string[] = [];
    const speech = speak("Here is the first one. Here is the second one. Here is the third one.", { recordings: (words) => (words.includes("second") ? Promise.reject(new Error("503")) : sound()), onPiece: (p) => shown.push(p) });
    await vi.advanceTimersByTimeAsync(10_000);
    await speech.done;
    expect(played).toHaveLength(1);
    expect(browser).toEqual(["Here is the second one. Here is the third one."]);
    expect(shown.slice(0, 2)).toEqual(["Here is the first one.", "Here is the second one."]);
  });

  it("begins only when what follows a short sentence is there too, so that she doesn't wait in between", async () => {
    const short = () => Promise.resolve(recordingWith(50, 500, 50).buffer as ArrayBuffer);
    const late = () => new Promise<ArrayBuffer>((resolve) => setTimeout(() => void sound().then(resolve), 1_500));
    const speech = speak("Thank you very much. What did you do next?", { recordings: (words) => (words.startsWith("Thank") ? short() : late()) });
    await vi.advanceTimersByTimeAsync(1_400);
    expect(played).toEqual([]);
    await vi.advanceTimersByTimeAsync(10_000);
    await speech.done;
    expect(played[1]! - played[0]!).toBeLessThan(500 * SLOWER + 450); // the short one, and a normal rest
  });

  it("stops at once, and asks for nothing more", async () => {
    const asked: string[] = [];
    const speech = speak("Here is the first one. Here is the second one. Here is the third one.", { recordings: (words) => { asked.push(words); return words.includes("first") ? sound() : new Promise(() => undefined); } });
    await vi.advanceTimersByTimeAsync(300);
    speech.stop();
    await speech.done;
    expect(stop).toHaveBeenCalled();
    expect(asked).toEqual(["Here is the first one.", "Here is the second one."]);
    expect(browser).toEqual([]);
  });

  it("makes no sound when she is muted", async () => {
    const speech = speak("One.", { silent: true, recordings: sound });
    await vi.advanceTimersByTimeAsync(2_000);
    await speech.done;
    expect(played).toEqual([]);
  });
});

import { expect, it } from "vitest";
import { phrasesIn } from "./recorded";
import { wordTimes } from "./wordTimes";

const RATE = 16_000;
/** Made-up speech: "o" sounds like a vowel, "s" hisses, "t" is a stop, and "_" is a rest. A tenth of a second each. */
const speech = (sounds: string) => {
  let last = 0;
  return Float32Array.from({ length: (sounds.length * RATE) / 10 }, (_, i) => {
    const sound = sounds[Math.floor((i * 10) / RATE)];
    last = (last * 16_807 + 11) % 2_147_483_647; // noise that is the same each time
    if (sound === "o") return 0.5 * Math.sin((2 * Math.PI * 220 * i) / RATE);
    return (last / 1_073_741_823 - 1) * (sound === "s" ? 0.15 : 0.0005);
  });
};
const times = (text: string, sounds: string) => {
  const samples = speech(sounds);
  return wordTimes(text.split(" "), phrasesIn(samples, RATE), samples, RATE);
};

it("finds each word by its sounds, and the rests", () => {
  // so(0) to(200) so(400), a rest, so(1000) toto(1200)
  const found = times("So to so, so toto", "sotoso____sototo");
  [0, 200, 400, 1_000, 1_200].forEach((ms, i) => expect(Math.abs(found[i]! - ms), `word ${i}`).toBeLessThanOrEqual(60));
});

it("takes a figure for as long as it is to say", () => {
  const [, before, after] = times("So 99.95% so", `so${"to".repeat(12)}so`);
  expect(before).toBeLessThan(600);
  expect(after).toBeGreaterThan(2_000);
});

it("gives every word a time, whatever there is to hear", () => {
  expect(times("", "")).toHaveLength(1);
  expect(times("One two three four five six", "o")).toHaveLength(6);
  expect(times("So", "so____so____so")).toEqual([0]);
  for (const ms of [...times("- & — 5", "sotoso"), ...times("So to", "______")]) expect(ms).toBeGreaterThanOrEqual(0);
});

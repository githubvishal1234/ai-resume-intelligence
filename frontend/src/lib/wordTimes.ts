import { aloud } from "./aloud";

/**
 * When each word of a recording in her own voice begins. Nothing tells us, so this looks for it: a
 * vowel is loud, an "s" hisses, a "t" is a short silence. Of all the ways to lay the sounds of the
 * text along the recording, it takes the likeliest. Measured on 48 sentences against a speech-to-text
 * model: half of the words are within 0.06 seconds and 9 of 10 within about 0.2, but now and then a
 * few in a row are up to 0.8 off. By letters alone, a third were more than 0.2 off (2026-12-29).
 */

/**
 * Her vowels, hisses, stops, other sounds and rests: how loud and how sharp each is, in dB, and how
 * long, in hundredths of a second, all with their spread.
 */
const KINDS: [loud: number, spread: number, sharp: number, spread: number, long: number, spread: number][] = [
  [-4.6, 5.4, -20, 4.5, 9.3, 3.7],
  [-11.9, 8.8, -0.4, 3.8, 10.9, 3.2],
  [-28.3, 14.6, -14.2, 10.4, 8.8, 3.5],
  [-9.2, 8.5, -22.7, 6.9, 6.3, 2],
  [-38.6, 13.4, -10.3, 8.2, 13.8, 7.8],
];
const REST = 4;
const LONGEST = 40; // hundredths of a second, for one sound or rest

/** The kind of each sound in spoken words, by their letters. A short word in capitals is spelled out. */
const soundsIn = (said: string) =>
  (said.replace(/&/g, "and").replace(/(^|[^A-Z])([A-Z]{2,3})\b/g, (_, before: string, caps: string) => before + [...caps, ""].join("ee ")).toLowerCase().match(/[a-z]+/g) ?? []).flatMap((word) =>
    [...word.replace(/([aeiouy][^aeiouy]+)e(?=s?$)/, "$1").matchAll(/([aeiouy]+)|(sh|t?ch|[szxj]+|c(?=[eiy])|t(?=io))|((?![tpg]h)[ptkbdgcq]+)|(.h?)/g)].map((sound) => sound.slice(1).findIndex(Boolean)),
  );

/** The milliseconds at which each word, as it is written, begins. `phrases`: where there is sound. */
export function wordTimes(words: string[], phrases: [from: number, to: number][], samples: Float32Array, rate: number): number[] {
  // How loud and how sharp it is in each hundredth of a second.
  const size = Math.round(rate / 100);
  const powers = Array.from({ length: Math.floor(samples.length / size) }, (_, f): [number, number] => {
    let [power, change] = [1e-12, 0];
    for (let i = f * size; i < (f + 1) * size; i++) {
      power += samples[i]! ** 2 / size;
      change += ((samples[i]! - (samples[i - 1] ?? 0)) * (rate / 44_100)) ** 2 / size;
    }
    return [power, change];
  });
  const top = powers.map(([power]) => power).sort((a, b) => a - b)[Math.floor(powers.length * 0.9)] ?? 1;
  const heard = powers.map(([power, change]) => [10 * Math.log10(power / top + 1e-5), 10 * Math.log10((change / top + 1e-7) / (power / top + 1e-6))] as const);

  // What there is to hear: before each word a rest, which may be nothing. She rests at a mark, seldom
  // elsewhere, and slows down before it.
  const upTo = words.map((_, i) => aloud(words.slice(0, i + 1).join(" "))); // "900 ms" is "nine hundred milliseconds"
  const marked = (i: number) => i < 0 || i === words.length - 1 || /[.!?,;:)]["'”’)]*$/.test(words[i]!) || /^[-–—]$/.test(words[i + 1]!);
  const line = words.flatMap((_, i) => [
    { i, kind: REST, long: 0, cost: marked(i - 1) ? 0 : 3 },
    ...soundsIn(upTo[i]!.slice(upTo[i - 1]?.length ?? 0)).map((kind) => ({ i, kind, long: KINDS[kind]![4] * (marked(i) ? 1.25 : 1), cost: 0 })),
  ]);
  const pace = phrases.reduce((sum, [from, to]) => sum + to - from, 0) / 10 / (line.reduce((sum, { long }) => sum + long, 0) || 1);

  // How badly each kind fits what is heard, summed up to each moment, and from that the least bad way
  // to have everything up to one sound end at each moment.
  const misfit = KINDS.map(([loud, a, sharp, b]) => {
    let sum = 0;
    return [0, ...heard.map(([l, s]) => (sum += (((l - loud) / a) ** 2 + ((s - sharp) / b) ** 2) / 20 + Math.log(a * b) / 10))];
  });
  let best = [0, ...heard.map(() => Infinity)];
  const starts = line.map(({ kind, long, cost }) => {
    const before = best;
    const sum = misfit[kind]!;
    const start: number[] = [];
    const odd = Array.from({ length: LONGEST + 1 }, (_, n) => (kind === REST ? n && cost : n ? ((n / pace - long) / KINDS[kind]![5]) ** 2 / 2 : Infinity));
    best = before.map((_, end) => {
      let least = Infinity;
      for (let n = 0; n <= LONGEST && n <= end; n++) {
        const all = before[end - n]! - sum[end - n]! + odd[n]!;
        if (all < least) [least, start[end]] = [all, end - n];
      }
      return least + sum[end]!;
    });
    return start;
  });
  const out = words.map(() => 0);
  for (let n = line.length - 1, end = heard.length; n >= 0; n--) {
    const { i, kind } = line[n]!;
    if (kind === REST) out[i] = i && Math.max(0, end * 10 - 10); // it is that much late on average
    end = starts[n]![end] ?? 0;
  }
  return out;
}

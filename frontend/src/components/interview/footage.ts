import her from "@/assets/interviewer/ananya-rests.json";
import type { Beat } from "@/lib/phrases";

/**
 * Ananya's talking clip is one film without cuts: that is what makes her look natural. It is played
 * a little slower or faster, so that her lips are together whenever her voice rests. Within a
 * phrase they don't form the words she says.
 */

/** At this time of her speech, in milliseconds, the clip should be at this second. */
export type Step = { ms: number; at: number };

/** The speed that looks best: a little calmer than she was filmed. Not far from it is fine too. */
const SPEED = 0.85;
const SLOWEST = 0.65;
const FASTEST = 1.15;

const last = her.rests.at(-1)!;
// The clip ends as it begins, with her lips together, so there it can go round.
const RESTS = [...her.rests.slice(1, -1), [last[0]!, her.seconds + her.rests[0]![1]!, ...her.rests[0]!.slice(2)]].map(
  ([from = 0, to = 0, ...head]) => ({ from, to: to - 0.04, head }), // a frame before they part
);
/** A rest, counting on into the next rounds of the clip. */
const rest = (n: number) => {
  const round = Math.floor(n / RESTS.length) * her.seconds;
  const { from, to, head } = RESTS[n % RESTS.length]!;
  return { from: from + round, to: to + round, head };
};
/** How far her head is from where it is in the other clip, in pixels. */
const apart = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));
const calmAt = (second: number) => her.calm[Math.round(second * 4) % her.calm.length]!;

/** The second of the calm clip where her head is most like it is as the talking clip gets to `at`. */
export function calmLike(at: number): number {
  const head = RESTS.reduce((best, one) => (Math.abs(one.from - (at % her.seconds)) < Math.abs(best.from - (at % her.seconds)) ? one : best)).head;
  return her.calm.reduce((best, place, i) => (apart(place, head) < apart(her.calm[best]!, head) ? i : best), 0) / 4;
}

/**
 * Which way through the clip suits what she says best. It begins at a rest where her head is about
 * where it is now, `calm` seconds into the other clip.
 */
export function plan(beats: Beat[], calm: number): Step[] {
  const phrases = beats.flatMap((beat, i) => (beat.talks ? [{ from: beat.from, to: beat.to, next: beats[i + 1]?.to ?? beat.to }] : []));
  type Way = { cost: number; rests: number[] };
  let ways: Way[] = RESTS.map(({ head }, n) => ({ cost: apart(head, calmAt(calm)) / 50, rests: [n] }));
  phrases.forEach(({ from, to, next }, i) => {
    const long = (to - from) / 1000;
    const best = new Map<number, Way>();
    for (const { cost, rests } of ways) {
      const start = rest(rests.at(-1)!).to;
      for (let n = rests.at(-1)! + 1; n <= rests.at(-1)! + RESTS.length; n++) {
        const end = rest(n);
        const speed = (end.from - start) / long;
        const off = Math.log(speed / SPEED) ** 2 + 4 * Math.max(0, Math.log(SLOWEST / speed), Math.log(speed / FASTEST));
        // A rest of the clip may be a bit shorter or longer than hers. After her last word it should
        // be a long one, where her head is about where it is somewhere in the other clip.
        const done = i === phrases.length - 1;
        const pause = done ? 1 : (next - to) / 1000;
        const short = Math.max(0, Math.log((0.3 * pause) / (end.to - end.from)));
        const after = done ? Math.min(...her.calm.map((place) => apart(place, end.head))) / 50 : 0.6 * Math.max(0, Math.log((end.to - end.from) / (1.3 * pause)));
        const total = cost + off * long + 0.3 * short + after;
        if (total < (best.get(n % RESTS.length)?.cost ?? Infinity)) best.set(n % RESTS.length, { cost: total, rests: [...rests, n] });
      }
    }
    ways = [...best.values()];
  });
  const { rests } = ways.reduce((a, b) => (b.cost < a.cost ? b : a));
  return [
    { ms: 0, at: rest(rests[0]!).to },
    ...phrases.flatMap(({ to, next }, i) => {
      const { from, to: end } = rest(rests[i + 1]!);
      return next > to ? [{ ms: to, at: from }, { ms: next, at: end }] : [{ ms: to, at: from }];
    }),
  ];
}

/** Where the clip should be at a time of her speech. */
export function clipAt(steps: Step[], ms: number): number {
  const next = steps.findIndex((step) => step.ms > ms);
  if (next === 0) return steps[0]!.at;
  if (next < 0) return steps.at(-1)!.at;
  const [a, b] = [steps[next - 1]!, steps[next]!];
  return a.at + ((ms - a.ms) / (b.ms - a.ms)) * (b.at - a.at);
}

/** How long the clip is, for counting its rounds. */
export const ROUND = her.seconds;

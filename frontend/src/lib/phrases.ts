import { HEARD } from "./heard";

/**
 * When she talks and when she rests while she says a text. The browser gives no sound to go by, so
 * this goes by how long it is to say, measured on 168 sentences in her Chrome voice.
 */

/** One phrase, or the rest after it, in milliseconds from her first sound. `at`: its first letter. */
export type Beat = { talks: boolean; from: number; to: number; at: number };

const A_LETTER = 62;
const A_PHRASE = 125; // more for each phrase, which she ends slowly
const COMMA = 180;
/** How long she rests after a sentence of so many words. */
const rest = (words: number) => (words <= 3 ? 200 : words <= 10 ? 350 : 700);

/** How long a piece is to say. A figure stands for a word. */
const toSay = (piece: string) => (piece.match(/\p{L}/gu)?.length ?? 0) + 4 * (piece.match(/\d/g)?.length ?? 0);
const PAUSES = /[,;:()]+|[.!?]+(?=\W*(?:\s|$))/g;

export function beatsOf(text: string): Beat[] {
  const beats: Beat[] = [];
  let now = 0;
  let start = 0; // of this phrase,
  let sentence = 0; // and of this sentence
  let first = 0; // beat of this sentence
  const add = (talks: boolean, at: number, ms: number) => beats.push({ talks, at, from: now, to: (now += ms) });
  for (const { 0: mark, index } of [...text.matchAll(PAUSES), { 0: "", index: text.length }]) {
    const letters = toSay(text.slice(start, index));
    if (letters) add(true, start + text.slice(start).search(/[\p{L}\d]/u), letters * A_LETTER + A_PHRASE);
    start = index + mark.length;
    if (/^[,;:()]/.test(mark)) {
      if (letters) add(false, index, COMMA);
      continue;
    }
    // The end of a sentence. A bracket right before it is not a rest of its own.
    if (beats.length > first && !beats.at(-1)!.talks) now = beats.pop()!.from;
    // One she always says the same way was timed: stretch the guess to that.
    const said = text.slice(sentence, start).trim();
    const from = beats[first]?.from ?? now;
    const stretch = (HEARD[said] ?? now - from) / (now - from || 1);
    for (const beat of beats.slice(first)) {
      beat.from = from + (beat.from - from) * stretch;
      beat.to = from + (beat.to - from) * stretch;
    }
    now = from + (now - from) * stretch;
    if (mark && now > from) add(false, index, rest(said.split(/\s+/).length));
    sentence = start;
    first = beats.length;
  }
  return beats;
}

/** When she gets to a letter of a text that is so long. */
export function timeOf(beats: Beat[], letter: number, length: number): number {
  const n = Math.max(0, beats.findLastIndex(({ at }) => at <= letter));
  const beat = beats[n];
  if (!beat) return 0;
  const part = (letter - beat.at) / ((beats[n + 1]?.at ?? length) - beat.at || 1);
  return beat.from + (beat.to - beat.from) * Math.min(1, Math.max(0, part));
}

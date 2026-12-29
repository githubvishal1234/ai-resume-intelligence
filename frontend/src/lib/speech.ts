/**
 * The interviewer's voice and hearing: the browser's own speech, so an interview costs nothing per
 * minute. Browsers differ a lot here, so every step has a way on when speech is missing or stalls.
 */

import { aloud } from "./aloud";
import { beatsOf, timeOf, type Beat } from "./phrases";

type Voice = Pick<SpeechSynthesisVoice, "name" | "lang">;

const WOMAN =
  /female|woman|neerja|heera|veena|isha|sangeeta|aashi|ananya|kavya|sonia|libby|maisie|samantha|karen|moira|tessa|fiona|zira|jenny|aria|emma|michelle|google us english/i;
const MAN =
  /\bmale|ravi|prabhat|rishi|arjun|kunal|rehaan|aarav|david|mark|guy|ryan|thomas|daniel|george|james|aaron|fred|brian|andrew|christopher|eric|roger|steffan|oliver|arthur|gordon|william/i;

/**
 * The voices that fit her: Indian, natural, and a woman's in her thirties. Both belong to another
 * Indian language and read English in an Indian accent; what they said was checked with a
 * speech-to-text model. Edge's own Indian English voice, Neerja, is as high as a girl's (260 to
 * 290 Hz), and Edge ignores `pitch`. These two come out near 200 Hz. Chrome's is the clearer: Edge's
 * can make "one question" sound like "twenty question".
 */
const FITS: { name: RegExp; pitch: number; rate: number }[] = [
  { name: /sapna|ಸಪ್ನಾ/i, pitch: 1, rate: 1.1 }, // Edge: Kannada
  { name: /google (?:हिन्दी|hindi)/i, pitch: 0.65, rate: 1 }, // Chrome: Hindi
];
const NATURAL = /natural|online|google|premium|enhanced|network|siri/i;

/** The voice to use: one that fits her, else an Indian one, else a natural one. Never a man's. */
export function pickVoice<V extends Voice>(voices: readonly V[]): V | null {
  for (const { name } of FITS) {
    const fits = voices.find((v) => name.test(v.name));
    if (fits) return fits;
  }
  const lang = (v: V) => v.lang.replace("_", "-").toLowerCase(); // Android writes en_IN
  const lekha = (v: V) => /^lekha/i.test(v.name); // Apple's Hindi: their Indian English one is often a man's
  const score = (v: V) =>
    (MAN.test(v.name) ? -100 : WOMAN.test(v.name) ? 4 : 0) + (lang(v) === "en-in" ? 20 : lekha(v) ? 15 : 0) + (NATURAL.test(v.name) ? 10 : 0);
  const able = voices.filter((v) => /^en\b/.test(lang(v)) || lekha(v));
  return able.reduce<V | null>((best, v) => (best === null || score(v) > score(best) ? v : best), null);
}

/** As much as Chrome's voices can say at once without falling silent. */
const LONGEST = 200;

/** The text in sentences, and in parts of one that is very long to say: a subtitle shows one at a time. */
export function pieces(text: string): string[] {
  const cut = (t: string, at: RegExp) => t.replace(at, "$1\n").split("\n");
  return cut(text.trim(), /([.!?]["”’)]?)\s+/g)
    .flatMap((s) => (aloud(s).length > LONGEST ? cut(s, /([,;:])\s+|\s+(?=and\b)/g) : s))
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Edge's natural voices: the best there are for free. */
const isEdges = (voice: Voice | null) => /online \(natural\)/i.test(voice?.name ?? "");

/**
 * Pieces joined into as few breaths as the voice allows, since a browser pauses for up to a second
 * between two. Edge's natural voices can say it all in one; Chrome's fall silent in a long one.
 */
export function breaths(parts: string[], voice: Voice | null): string[][] {
  const longest = isEdges(voice) ? 1_000 : LONGEST;
  const out: string[][] = [];
  let length = Infinity;
  for (const part of parts) {
    length += part.length + 1;
    if (length > longest) {
      out.push([]);
      length = part.length;
    }
    out.at(-1)!.push(part);
  }
  return out;
}

/** About how long saying it takes, for when there is no voice to say it. */
const sayingTime = (text: string) => 600 + text.length * 60;

let waited = false;

/** The voices there are. Chrome and Edge list the robotic ones first and add the natural ones later. */
function installedVoices(): Promise<SpeechSynthesisVoice[]> {
  const synth = window.speechSynthesis;
  const enough = () => {
    const voices = synth.getVoices();
    const addsLater = /Chrome\//.test(navigator.userAgent) && !/android/i.test(navigator.userAgent);
    return addsLater ? voices.some((v) => FITS.some(({ name }) => name.test(v.name))) : voices.length > 0;
  };
  if (waited || enough()) return Promise.resolve(synth.getVoices());
  return new Promise((resolve) => {
    const ready = () => {
      clearInterval(look);
      clearTimeout(limit);
      waited = true; // once is enough: offline, they never come
      resolve(synth.getVoices());
    };
    const look = setInterval(() => enough() && ready(), 100);
    const limit = setTimeout(ready, 2_000);
  });
}

/** Has the browser fetch its voices, so that they are there when she starts to speak. */
export function loadVoices(): void {
  if ("speechSynthesis" in window) window.speechSynthesis.getVoices();
}

export type Speech = {
  done: Promise<void>;
  stop: () => void;
  /** When she talks and when she rests in all of it. Empty until it is known who says it. */
  beats: () => Beat[];
  /**
   * How far she will be in that so many milliseconds from now: not past where she has to be heard
   * again first. Null before she is first heard, and when she is done.
   */
  in: (ahead: number) => number | null;
};

/** A voice says that it has started, and is first heard this much later (Chrome: 80 to 130 ms). */
const FIRST_SOUND = 105;
/** Edge's natural voices can take much longer, but tell when they get to a word: wait for it so long. */
const FIRST_WORD = 800;
/** How slow a voice is that tells no words, against her voice in Chrome: learned as it speaks. */
let slow = 1;

/**
 * Says the text, telling `onPiece` each part as it starts. When `silent`, or without a voice, it
 * only takes the time that saying it would. `onNoVoice`: this browser has none.
 */
export function speak(text: string, { silent = false, onPiece, onNoVoice }: {
  silent?: boolean;
  onPiece?: (piece: string) => void;
  onNoVoice?: () => void;
} = {}): Speech {
  const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
  let stopped = false;
  let next = () => undefined as void;
  // Her clock: what she says and when, the moment it was at zero, and how far she can be by now.
  let script = "";
  let beats: Beat[] = [];
  let zero: number | null = null;
  let until = 0;
  let pace = 1;
  /** She is at this letter, and will not get past that one before she is heard of again. */
  const reached = (letter: number, end: number) => {
    zero = performance.now() - timeOf(beats, letter, script.length) * pace;
    until = timeOf(beats, end, script.length);
  };
  /** Waits until `finish` is called, or for `ms`. False when what it waited for has failed. */
  const wait = (ms: number, begin?: (finish: (ok?: boolean) => void) => void) =>
    new Promise<boolean>((resolve) => {
      const finish = (ok = true) => {
        clearTimeout(limit);
        resolve(ok);
      };
      const limit = setTimeout(() => {
        finish();
        if (begin) synth?.cancel(); // stuck: it would hold up everything after it
      }, ms);
      next = finish;
      begin?.(finish);
    });
  /** Shows each part, from this one on, for as long as saying it would take. */
  const show = async (parts: string[], starts: number[], from = 0, to = parts.length) => {
    for (let i = from; i < to; i++) {
      if (stopped) return;
      onPiece?.(parts[i]!);
      reached(starts[i]!, starts[i + 1] ?? script.length);
      await wait(sayingTime(parts[i]!));
    }
  };

  const run = async () => {
    const voices = silent || !synth ? [] : await installedVoices();
    if (stopped) return;
    const voice = pickVoice(voices);
    if (voices.length) synth?.cancel();
    else if (!silent) onNoVoice?.();
    const parts = pieces(text);
    // A voice of another language reads English, but not digits, which it says in its own.
    const spoken = voice && /^en/i.test(voice.lang) ? parts : parts.map(aloud);
    const letters = spoken.map((_, i) => [...spoken.slice(0, i), ""].join(" ").length); // where each starts
    script = spoken.join(" ");
    beats = beatsOf(script);
    if (!synth || !voices.length) return show(parts, letters);
    const { pitch = 1, rate = 1 } = FITS.find(({ name }) => name.test(voice?.name ?? "")) ?? {};
    let first = 0;
    for (const breath of breaths(spoken, voice)) {
      if (stopped) return;
      const begin = first;
      const start = letters[begin]!;
      const end = letters[(first += breath.length)] ?? script.length;
      let at = begin - 1;
      const reach = (i: number) => {
        if (stopped || i <= at) return;
        at = i;
        onPiece?.(parts[i]!);
      };
      let timers: ReturnType<typeof setTimeout>[] = [];
      const drop = () => {
        timers.forEach(clearTimeout);
        timers = [];
      };
      const say = () => {
        const words = new SpeechSynthesisUtterance(breath.join(" "));
        words.voice = voice;
        words.lang = voice?.lang ?? "en-IN";
        words.pitch = pitch;
        words.rate = rate;
        // Edge tells which word she is at, which keeps the subtitles and the clip in step. Chrome's
        // voices don't, so until a word is heard of, both follow the usual speaking time.
        const chromes = /^google/i.test(voice?.name ?? "");
        let began = 0;
        words.onstart = () => {
          drop();
          began = performance.now();
          pace = chromes ? 1 : slow;
          const zeroAt = timeOf(beats, start, script.length);
          for (let i = begin + 1; i < first; i++) timers.push(setTimeout(() => reach(i), FIRST_SOUND + (timeOf(beats, letters[i]!, script.length) - zeroAt) * pace));
          timers.push(setTimeout(() => reached(start, end), isEdges(voice) ? FIRST_WORD : FIRST_SOUND));
        };
        words.onboundary = ({ charIndex }) => {
          drop();
          began = 0; // no need to guess its pace
          pace = 1;
          reached(start + charIndex, end);
          reach(letters.findLastIndex((letter) => letter <= start + charIndex));
        };
        // Some browsers never say that they have finished, so nothing waits for that for ever.
        return wait(sayingTime(words.text) * 2 + 4_000, (finish) => {
          words.onend = () => {
            const usual = timeOf(beats, end, script.length) - timeOf(beats, start, script.length);
            if (began && !chromes) slow = Math.min(1.5, Math.max(0.7, (performance.now() - began) / usual));
            finish();
          };
          words.onerror = () => finish(false);
          synth.speak(words);
        });
      };
      reach(begin);
      // An online voice fails now and then: once more, and after that its words can still be read.
      const said = (await say()) || stopped || (await say());
      drop();
      if (!said) await show(parts, letters, at, first);
    }
  };
  return {
    done: run().finally(() => (zero = null)),
    beats: () => beats,
    in: (ahead) => (zero === null ? null : Math.min((performance.now() + ahead - zero) / pace, until)),
    stop: () => {
      stopped = true;
      zero = null;
      if (!silent) synth?.cancel();
      next();
    },
  };
}

// Not in TypeScript's DOM types.
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  abort: () => void;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
};

function recognition(): (new () => Recognition) | undefined {
  const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

/** Whether this browser can turn speech into text (Chrome, Edge and Safari can; Firefox can't). */
export const canListen = () => recognition() !== undefined;

/** "blocked": no permission for the microphone. "unavailable": no microphone, or no service. */
export type ListenProblem = "blocked" | "unavailable";

/**
 * Listens until told to stop, through the user's pauses. `onHearing` gets the words still being
 * worked out, `onWords` each lot once it is settled, or once nothing more will come of it. Words
 * still being worked out when it is told to stop are the caller's to keep.
 */
export function listen({ onWords, onHearing, onProblem }: {
  onWords: (words: string) => void;
  onHearing: (words: string) => void;
  onProblem: (problem: ListenProblem) => void;
}): () => void {
  const Ear = recognition();
  if (!Ear) {
    onProblem("unavailable");
    return () => undefined;
  }
  const ear = new Ear();
  let open = true;
  let unsettled = "";
  const settle = () => {
    const words = unsettled;
    unsettled = "";
    if (!words) return;
    onHearing("");
    onWords(words);
  };
  const start = () => {
    if (!open) return;
    try {
      ear.start();
    } catch {
      // Already listening.
    }
  };
  ear.lang = "en-IN";
  ear.interimResults = true;
  ear.continuous = !/android/i.test(navigator.userAgent); // there, it repeats earlier words
  ear.onresult = (event) => {
    if (!open) return;
    const settled: string[] = [];
    unsettled = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i]!;
      const words = result[0]!.transcript.trim();
      if (words && result.isFinal) settled.push(words);
      else if (words) unsettled = `${unsettled} ${words}`.trim();
    }
    onHearing(unsettled); // first, so that settled words are not still there as unsettled ones
    for (const words of settled) if (open) onWords(words);
  };
  ear.onerror = ({ error }) => {
    const problem = error === "not-allowed" ? "blocked" : /service-not-allowed|audio-capture|network|language/.test(error) ? "unavailable" : null;
    if (!open || !problem) return; // silence is not a problem: it ends, and starts again below
    settle();
    open = false;
    onProblem(problem);
  };
  // The browser stops by itself after a silence. The user is only thinking.
  ear.onend = () => {
    if (!open) return;
    settle();
    setTimeout(start, 200);
  };
  start();
  return () => {
    open = false;
    ear.abort();
  };
}

export type Command = "repeat" | "help" | "next";

/** Something said to the interviewer instead of an answer, only when it is all that was said. */
export function command(words: string): Command | null {
  const said = words.toLowerCase().replace(/[^a-z' ]/g, "").replace(/\s+/g, " ").trim();
  const ask = "(?:sorry |ananya |hey |hi |can you |could you |please |just )*";
  if (new RegExp(`^${ask}(?:repeat|say)(?: (?:the|that|this|it|question|again|please|once more|one more time))*$`).test(said)) return "repeat";
  if (new RegExp(`^${ask}(?:tell me |show me |explain )?how (?:do|should|can|to)(?: i)? answer(?: (?:this|that|it|the question|this question|that question))?$`).test(said)) return "help";
  if (new RegExp(`^${ask}(?:skip|next|go to the next|move on)(?: (?:to|the|this|it|one|question|next|please))*$`).test(said)) return "next";
  return null;
}

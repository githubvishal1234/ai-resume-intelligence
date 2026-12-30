/** Plays Ananya's own voice: one recording for each sentence, made by our server or kept with the page. */

import { SLOWER } from "./words";
import { wordTimes } from "./wordTimes";

/** Gives the recording of a sentence, or fails when there is none. */
export type Recordings = (sentence: string) => Promise<ArrayBuffer>;

export type Recording = {
  /** When each phrase in it is heard, in milliseconds from the first sound. */
  phrases: [from: number, to: number][];
  /** When each word begins. */
  words: number[];
  /** Plays it once the one before is over, and a rest after that. Tells in how many milliseconds it is heard. */
  play: (rest: number) => number;
};

/** `words`: what is said in it, as it is written. */
export type Player = { load: (sound: ArrayBuffer, words: string[]) => Promise<Recording>; stop: () => void };

const FRAME = 0.01; // seconds
const SHORTEST_REST = 150; // milliseconds: less is a part of speaking
const LONGEST_REST = 210; // milliseconds, before it is slowed: the model rests up to 0.7 s, which sounds halting

/** Where there is sound, by phrase, in milliseconds. */
export function phrasesIn(samples: Float32Array, rate: number): [number, number][] {
  const size = Math.round(rate * FRAME);
  const loud: number[] = [];
  for (let i = 0; i + size <= samples.length; i += size) {
    let sum = 0;
    for (let j = i; j < i + size; j++) sum += samples[j]! ** 2;
    loud.push(Math.sqrt(sum / size));
  }
  const quiet = Math.max(...loud, 0) * 0.04;
  const out: [number, number][] = [];
  loud.forEach((_, i) => {
    const near = loud.slice(Math.max(0, i - 1), i + 2);
    if (near.reduce((a, b) => a + b, 0) / near.length <= quiet) return;
    const [from, to] = [i * FRAME * 1000, (i + 1) * FRAME * 1000];
    const last = out.at(-1);
    if (last && from - last[1] < SHORTEST_REST) last[1] = to;
    else out.push([from, to]);
  });
  return out;
}

/** The sound from the first phrase to the last, with the rests between them no longer than that. */
export function tighten(samples: Float32Array, rate: number): { samples: Float32Array; phrases: [number, number][] } {
  const size = (ms: number) => Math.round((ms / 1000) * rate);
  const heard = phrasesIn(samples, rate);
  const out: number[] = [];
  const phrases: [number, number][] = [];
  heard.forEach(([from, to], i) => {
    // Half a rest goes with each phrase, faded at the cut so that it doesn't click.
    const before = i ? Math.min(from - heard[i - 1]![1], LONGEST_REST) / 2 : 0;
    const after = i + 1 < heard.length ? Math.min(heard[i + 1]![0] - to, LONGEST_REST) / 2 : 40; // the last sound fades
    const start = (out.length / rate) * 1000 + before;
    phrases.push([start, start + to - from]);
    const part = samples.subarray(size(from - before), size(to + after));
    const fade = size(5);
    part.forEach((v, n) => out.push(v * Math.min(1, i ? n / fade : 1, (part.length - 1 - n) / fade)));
  });
  return { samples: Float32Array.from(out), phrases };
}

/** The same sound at the same pitch, so many times as long: short pieces that overlap, each from where it fits best. */
export function stretch(sound: Float32Array, rate: number, by: number): Float32Array {
  const half = Math.round(rate * 0.015);
  const reach = Math.round(rate * 0.008); // more than one wave of her voice
  const zero = half + reach; // silence around it, so that no piece runs out of it
  const x = new Float32Array(sound.length + 2 * zero + 2 * half);
  x.set(sound, zero);
  const out = new Float32Array(Math.round(sound.length * by));
  out.set(sound.subarray(0, half));
  let next = zero + half; // what would follow by itself
  const fit = (from: number) => {
    let dot = 0;
    let sum = 1e-9;
    for (let i = 0; i < half; i += 4) {
      dot += x[from + i]! * x[next + i]!;
      sum += x[from + i]! ** 2;
    }
    return dot / Math.sqrt(sum);
  };
  for (let to = half; to < out.length; to += half) {
    let best = zero + Math.round(to / by);
    let top = fit(best);
    const look = (around: number, far: number, step: number) => {
      for (let from = around - far; from <= around + far; from += step) {
        const fits = fit(from);
        if (fits > top) [top, best] = [fits, from];
      }
    };
    look(best, reach, 4);
    look(best, 3, 1);
    for (let i = 0; i < half && to + i < out.length; i++) {
      const part = 0.5 - 0.5 * Math.cos((Math.PI * (i + 0.5)) / half);
      out[to + i] = x[next + i]! * (1 - part) + x[best + i]! * part;
    }
    next = best + half;
  }
  return out;
}

const LOUDNESS = 0.1; // of the parts with sound: the model makes one sentence twice as loud as the next

/** How much louder or softer to play it, so that every sentence is about as loud as the others. */
export function levelFor(samples: Float32Array, phrases: [number, number][], rate: number): number {
  let sum = 0;
  let count = 0;
  for (const [from, to] of phrases) {
    for (let i = Math.round((from / 1000) * rate); i < Math.min(samples.length, Math.round((to / 1000) * rate)); i++) {
      sum += samples[i]! ** 2;
      count++;
    }
  }
  const rms = Math.sqrt(sum / (count || 1));
  return rms ? Math.min(4, Math.max(0.5, LOUDNESS / rms)) : 1;
}

/**
 * What her voice goes through on its way out, so that it is easy to follow on a laptop's or a
 * phone's speakers: no rumble, a little more of the range that tells consonants apart, less of the
 * sharp "s" the model adds, and the loudest moments held back. Measured against the clip that her
 * voice was copied from.
 */
export function clarify(audio: BaseAudioContext): AudioNode {
  const filter = (type: BiquadFilterType, frequency: number, gain = 0, q = 0.7) => {
    const node = audio.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.gain.value = gain;
    node.Q.value = q;
    return node;
  };
  const hold = audio.createDynamicsCompressor();
  hold.threshold.value = -12;
  hold.knee.value = 6;
  hold.ratio.value = 6;
  hold.attack.value = 0.003;
  hold.release.value = 0.15;
  const nodes = [filter("highpass", 90), filter("peaking", 3_000, 2.5), filter("highshelf", 7_000, -5), hold];
  nodes.forEach((node, i) => node.connect(nodes[i + 1] ?? audio.destination));
  return nodes[0]!;
}

let context: AudioContext | null = null;
let out: AudioNode | null = null;

/** Null where the browser has no way to play them. Call it right after a click: only then may a page make sound. */
export function player(): Player | null {
  if (typeof AudioContext === "undefined") return null;
  const audio = (context ??= new AudioContext());
  const speaker = (out ??= clarify(audio));
  void audio.resume().catch(() => undefined);
  let source: AudioBufferSourceNode | null = null;
  let free = 0; // when the last one is over
  return {
    load: async (sound, written) => {
      const whole = await audio.decodeAudioData(sound);
      const tight = tighten(whole.getChannelData(0), whole.sampleRate);
      const samples = stretch(tight.samples, whole.sampleRate, SLOWER);
      const phrases = tight.phrases.map(([from, to]): [number, number] => [from * SLOWER, to * SLOWER]);
      const words = wordTimes(written, tight.phrases, tight.samples, whole.sampleRate).map((ms) => ms * SLOWER);
      const end = phrases.at(-1)?.[1];
      if (end === undefined) throw new Error("silent");
      const buffer = audio.createBuffer(1, samples.length, whole.sampleRate);
      buffer.getChannelData(0).set(samples);
      const level = levelFor(samples, phrases, whole.sampleRate);
      if (audio.state !== "running") await Promise.race([audio.resume(), new Promise((go) => setTimeout(go, 500))]);
      if (audio.state !== "running") throw new Error("not allowed to play");
      // It can say that it runs up to a second before it does, and her lips would be ahead of her voice.
      const { currentTime } = audio;
      for (let i = 0; i < 50 && audio.currentTime === currentTime; i++) await new Promise((go) => setTimeout(go, 20));
      return {
        phrases,
        words,
        play: (rest) => {
          const at = Math.max(audio.currentTime + 0.02, free && free + rest / 1000);
          source = audio.createBufferSource();
          source.buffer = buffer;
          const volume = audio.createGain();
          volume.gain.value = level;
          source.connect(volume).connect(speaker);
          source.start(at);
          free = at + end / 1000;
          return (at - audio.currentTime + (audio.outputLatency || 0)) * 1000;
        },
      };
    },
    stop: () => source?.stop(),
  };
}

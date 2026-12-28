/** Plays Ananya's own voice: one recording for each sentence, made by our server or kept with the page. */

/** Gives the recording of a sentence, or fails when there is none. */
export type Recordings = (sentence: string) => Promise<ArrayBuffer>;

export type Recording = {
  /** When each phrase in it is heard, in milliseconds from the first sound. */
  phrases: [from: number, to: number][];
  /** Plays it once the one before is over, and a rest after that. Tells in how many milliseconds it is heard. */
  play: (rest: number) => number;
};

export type Player = { load: (sound: ArrayBuffer) => Promise<Recording>; stop: () => void };

const FRAME = 0.01; // seconds
const SHORTEST_REST = 150; // milliseconds: less is a part of speaking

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

let context: AudioContext | null = null;

/** Null where the browser has no way to play them. Call it right after a click: only then may a page make sound. */
export function player(): Player | null {
  if (typeof AudioContext === "undefined") return null;
  const audio = (context ??= new AudioContext());
  void audio.resume().catch(() => undefined);
  let source: AudioBufferSourceNode | null = null;
  let free = 0; // when the last one is over
  return {
    load: async (sound) => {
      const buffer = await audio.decodeAudioData(sound);
      const samples = buffer.getChannelData(0);
      const heard = phrasesIn(samples, buffer.sampleRate);
      const start = heard[0]?.[0];
      const end = heard.at(-1)?.[1];
      if (start === undefined || end === undefined) throw new Error("silent");
      if (audio.state !== "running") await Promise.race([audio.resume(), new Promise((go) => setTimeout(go, 500))]);
      if (audio.state !== "running") throw new Error("not allowed to play");
      return {
        phrases: heard.map(([from, to]) => [from - start, to - start]),
        play: (rest) => {
          const at = Math.max(audio.currentTime + 0.02, free && free + rest / 1000);
          source = audio.createBufferSource();
          source.buffer = buffer;
          source.connect(audio.destination);
          source.start(at, start / 1000, (end - start) / 1000 + 0.04); // the last sound fades
          free = at + (end - start) / 1000;
          return (at - audio.currentTime + (audio.outputLatency || 0)) * 1000;
        },
      };
    },
    stop: () => source?.stop(),
  };
}

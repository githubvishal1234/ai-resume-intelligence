import { motionAllowed } from "@/hooks/useCountUp";
import type { Speech } from "@/lib/speech";
import { countWords, firstWords, SLOWER } from "@/lib/words";

// Films of her saying lines that never change, with her voice in them and lips that match. Made in
// advance on one PC (documents/ananya-lip-sync-tool there) and not in git, so there can be none.
const FILMS = import.meta.glob<string>("../../assets/interviewer/films/*.mp4", { query: "?no-inline", import: "default", eager: true });
const STARTS = Object.values(import.meta.glob<Record<string, number[]>>("../../assets/interviewer/films/films.json", { import: "default", eager: true }))[0] ?? {};

/** The file a line is kept in: voice/record.py names them the same way. */
export const fileOf = (line: string) => line.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

export type Film = { url: string; starts: number[] };

/** Her film of a whole text, and the second at which she begins each word of it. */
export function filmOf(text: string): Film | null {
  const url = FILMS[`../../assets/interviewer/films/${fileOf(text)}.mp4`];
  const starts = STARTS[fileOf(text)];
  return url && starts?.length === countWords(text) && motionAllowed() ? { url, starts } : null;
}

/** Plays a film as if she spoke. Null when it doesn't play here. `parts`: its sentences, for the subtitles. */
export async function playFilm(video: HTMLVideoElement, { url, starts }: Film, parts: string[], { silent = false, onPiece }: { silent?: boolean; onPiece: (piece: string, before: number) => void }): Promise<Speech | null> {
  video.defaultPlaybackRate = 1 / SLOWER; // it is taken over with the source, and her voice keeps its pitch
  video.src = url;
  video.muted = silent;
  try {
    await video.play();
  } catch {
    return null;
  }
  let over = silent; // then there is no voice to follow
  const said = () => (over ? starts.length : starts.filter((start) => start <= video.currentTime + 0.06).length);
  const firsts = firstWords(parts);
  let shown = -1;
  const every = setInterval(() => {
    const at = firsts.findLastIndex((first) => starts[first]! <= video.currentTime);
    if (at > shown) onPiece(parts[(shown = at)]!, firsts[at]!);
  }, 50);
  let end = () => undefined as void;
  const done = new Promise<void>((resolve) => {
    end = () => {
      clearInterval(every);
      over = true;
      resolve();
    };
  });
  video.onended = video.onerror = end;
  const stop = () => {
    video.pause();
    end();
  };
  return { done, stop, said, beats: () => [], in: () => null };
}

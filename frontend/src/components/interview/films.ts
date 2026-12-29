import { motionAllowed } from "@/hooks/useCountUp";
import type { Speech } from "@/lib/speech";

// Films of her saying lines that never change, with her voice in them and lips that match. Made in
// advance on one PC (documents/ananya-lip-sync-tool there) and not in git, so there can be none.
const FILMS = import.meta.glob<string>("../../assets/interviewer/films/*.mp4", { query: "?no-inline", import: "default", eager: true });
const STARTS = Object.values(import.meta.glob<Record<string, number[]>>("../../assets/interviewer/films/films.json", { import: "default", eager: true }))[0] ?? {};

/** The file a line is kept in: voice/record.py names them the same way. */
export const fileOf = (line: string) => line.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

export type Film = { url: string; starts: number[] };

/** Her film of a whole text, and the seconds at which its sentences start. */
export function filmOf(text: string): Film | null {
  const url = FILMS[`../../assets/interviewer/films/${fileOf(text)}.mp4`];
  const starts = STARTS[fileOf(text)];
  return url && starts && motionAllowed() ? { url, starts } : null;
}

/** Plays a film as if she spoke. Null when it doesn't play here. `parts`: its sentences, for the subtitles. */
export async function playFilm(video: HTMLVideoElement, { url, starts }: Film, parts: string[], { silent = false, onPiece }: { silent?: boolean; onPiece: (piece: string) => void }): Promise<Speech | null> {
  video.src = url;
  video.muted = silent;
  try {
    await video.play();
  } catch {
    return null;
  }
  let end = () => undefined as void;
  const done = new Promise<void>((resolve) => (end = resolve));
  video.ontimeupdate = () => onPiece(parts[starts.findLastIndex((start) => start <= video.currentTime)] ?? "");
  video.onended = video.onerror = end;
  const stop = () => {
    video.ontimeupdate = null;
    video.pause();
    end();
  };
  return { done, stop, beats: () => [], in: () => null };
}

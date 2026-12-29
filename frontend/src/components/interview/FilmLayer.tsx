import { useEffect, type RefObject } from "react";
import { cn } from "@/lib/cn";

/** Lies over her usual picture (Interviewer) and shows while one of her films plays (films.ts). */
export function FilmLayer({ film, shows }: { film: RefObject<HTMLVideoElement | null>; shows: boolean }) {
  useEffect(() => {
    const video = film.current;
    return () => video?.pause(); // gone from the page it would still be heard
  }, [film]);
  return <video ref={film} playsInline preload="none" aria-hidden tabIndex={-1} className={cn("absolute inset-0 size-full object-cover object-[50%_20%] transition-opacity duration-300", shows ? "opacity-100" : "opacity-0")} />;
}

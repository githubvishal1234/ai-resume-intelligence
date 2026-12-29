import { useEffect, useRef, useState, type RefObject } from "react";
import listening from "@/assets/interviewer/ananya-listen.mp4";
import talking from "@/assets/interviewer/ananya-talk.mp4";
import portrait from "@/assets/interviewer/ananya.webp";
import { INTERVIEWER_NAME } from "@/constants/branding";
import { motionAllowed } from "@/hooks/useCountUp";
import { cn } from "@/lib/cn";
import type { Speech } from "@/lib/speech";
import { calmLike, clipAt, plan, ROUND } from "./footage";

/** The practice interviewer. She is not a real person: see assets/interviewer/CREDITS.md. */
export const INTERVIEWER = { name: INTERVIEWER_NAME, role: "HR manager", portrait };

// The clip keeps a steady speed and gets back in step slowly. Following her voice closely changed the
// speed seven times a second and nearly stopped her in every pause: it looked as if she was stuck.
const AHEAD = 400; // milliseconds: how far to look for the speed to come
const CATCH_UP = 1_000; // milliseconds: how soon it should be back in step
const STEADY = 400; // milliseconds: how long a speed is kept at least
const SLOWEST = 0.6;
const FASTEST = 1.25;
const LATE = 200; // milliseconds: her voice has stopped for the next recording, not for a rest

/**
 * Ananya on a video call: one clip while she listens, and while her voice is heard another, played
 * so that her lips rest when it does (footage.ts). They change over where her head is in about the
 * same place. Both start on her portrait, which is what shows until they load, and always with
 * reduced motion.
 */
export function Interviewer({ talks, speech, className }: { talks: boolean; speech: RefObject<Speech | null>; className?: string }) {
  const [moves] = useState(motionAllowed);
  const [heard, setHeard] = useState(false);
  const calm = useRef<HTMLVideoElement>(null);
  const talk = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    void calm.current?.play()?.catch(() => undefined); // not allowed to play: she keeps still
  }, []);

  useEffect(() => {
    if (!talks || !moves) return;
    const clip = talk.current!;
    const other = calm.current!;
    let beats: ReturnType<Speech["beats"]> = [];
    let steps: ReturnType<typeof plan> = [];
    let rounds = 0;
    let before = 0;
    let changed = -STEADY;
    let last = { at: -1, moment: 0 }; // where her voice was, and since when
    const follow = () => {
      const at = speech.current?.in(0) ?? null;
      const soon = speech.current?.in(AHEAD) ?? null;
      const moment = performance.now();
      const known = speech.current?.beats() ?? [];
      if (known.length && known !== beats) {
        beats = known;
        steps = plan(beats, other.currentTime);
        rounds = Math.floor(steps[0]!.at / ROUND);
        before = clip.currentTime = steps[0]!.at % ROUND; // her lips are together there
      }
      if (at === null || soon === null || !steps.length) return;
      if (at !== last.at) last = { at, moment };
      else if (moment - last.moment >= LATE) {
        // Waiting for the next recording: she looks on in the other clip, and doesn't freeze.
        if (!clip.paused) {
          other.currentTime = calmLike(clip.currentTime);
          setHeard(false);
          clip.pause();
        }
        return;
      }
      setHeard(true);
      if (clip.currentTime < before - ROUND / 2) rounds++;
      before = clip.currentTime;
      const here = clipAt(steps, at);
      const speed = ((clipAt(steps, soon) - here) * 1000) / AHEAD + ((here - (rounds * ROUND + before)) * 1000) / CATCH_UP;
      const rate = Math.min(FASTEST, Math.max(SLOWEST, speed));
      if (Math.abs(rate - clip.playbackRate) > 0.1 && moment - changed >= STEADY) {
        clip.playbackRate = rate;
        changed = moment;
      }
      if (clip.paused) void clip.play()?.catch(() => undefined);
    };
    const every = setInterval(follow, 50);
    return () => {
      clearInterval(every);
      setHeard(false);
      if (steps.length) other.currentTime = calmLike(clip.currentTime);
      setTimeout(() => clip.pause(), 400); // once it has faded out
    };
  }, [talks, moves, speech]);

  const video = { muted: true, loop: true, playsInline: true, preload: "auto", "aria-hidden": true, tabIndex: -1 } as const;
  const picture = "absolute inset-0 size-full object-cover object-[50%_20%]";
  return (
    <div className={cn("relative aspect-video max-h-[55dvh] w-full overflow-hidden bg-ink-deep", className)}>
      <img src={portrait} alt={`${INTERVIEWER.name}, your AI interviewer`} className={picture} />
      {moves ? (
        <>
          <video ref={calm} src={listening} {...video} className={picture} />
          <video ref={talk} src={talking} {...video} className={cn(picture, "transition-opacity duration-300", heard ? "opacity-100" : "opacity-0")} />
        </>
      ) : null}
    </div>
  );
}

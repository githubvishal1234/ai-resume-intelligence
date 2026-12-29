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

const AHEAD = 300; // milliseconds: how soon the clip should be where her voice is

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
    const follow = () => {
      const soon = speech.current?.in(AHEAD) ?? null;
      const known = speech.current?.beats() ?? [];
      if (known.length && known !== beats) {
        beats = known;
        steps = plan(beats, other.currentTime);
        rounds = Math.floor(steps[0]!.at / ROUND);
        before = clip.currentTime = steps[0]!.at % ROUND; // her lips are together there
      }
      if (soon === null || !steps.length) return;
      setHeard(true);
      if (clip.currentTime < before - ROUND / 2) rounds++;
      before = clip.currentTime;
      const speed = ((clipAt(steps, soon) - (rounds * ROUND + before)) * 1000) / AHEAD;
      if (speed < 0.1) return clip.pause(); // she rests, or is still to be heard
      const rate = Math.min(1.8, speed);
      if (Math.abs(rate - clip.playbackRate) > 0.04) clip.playbackRate = rate;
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

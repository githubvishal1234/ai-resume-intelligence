import { useEffect, useRef, useState } from "react";
import listening from "@/assets/interviewer/ananya-listen.mp4";
import talking from "@/assets/interviewer/ananya-talk.mp4";
import portrait from "@/assets/interviewer/ananya.webp";
import { INTERVIEWER_NAME } from "@/constants/branding";
import { motionAllowed } from "@/hooks/useCountUp";
import { cn } from "@/lib/cn";

/** The practice interviewer. She is not a real person: see assets/interviewer/CREDITS.md. */
export const INTERVIEWER = { name: INTERVIEWER_NAME, role: "HR manager", portrait };

/**
 * Ananya on a video call: one looping clip while she talks, another while she listens. Both start
 * and end on her portrait, which is what shows until they load, and always with reduced motion.
 */
export function Interviewer({ talks, className }: { talks: boolean; className?: string }) {
  const [moves] = useState(motionAllowed);
  return (
    <div className={cn("relative aspect-video max-h-[55dvh] w-full overflow-hidden bg-ink-deep", className)}>
      <img src={portrait} alt={`${INTERVIEWER.name}, your AI interviewer`} className="absolute inset-0 size-full object-cover object-[50%_20%]" />
      {moves ? (
        <>
          <Clip src={listening} on={!talks} />
          <Clip src={talking} on={talks} />
        </>
      ) : null}
    </div>
  );
}

function Clip({ src, on }: { src: string; on: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const clip = video.current!;
    if (on) {
      void clip.play()?.catch(() => undefined); // not allowed to play: her portrait is behind it
      return;
    }
    const rest = setTimeout(() => clip.pause(), 400); // once it has faded out
    return () => clearTimeout(rest);
  }, [on]);
  return (
    <video
      ref={video}
      src={src}
      muted
      loop
      playsInline
      preload="auto"
      aria-hidden
      tabIndex={-1}
      className={cn("absolute inset-0 size-full object-cover object-[50%_20%] transition-opacity duration-300", on ? "opacity-100" : "opacity-0")}
    />
  );
}

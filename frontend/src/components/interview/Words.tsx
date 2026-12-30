import { useSyncExternalStore, type RefObject } from "react";
import type { Speech } from "@/lib/speech";

const often = (look: () => void) => {
  const every = setInterval(look, 50);
  return () => clearInterval(every);
};

/**
 * A text that she is saying, after so many words of something else (`before`), in step with her
 * voice: the words she has not said yet look like `later`. A screen reader has all of it at once.
 */
export function Words({ text, before, speech, later }: { text: string; before: number; speech: RefObject<Speech | null>; later: string }) {
  const said = useSyncExternalStore(often, () => speech.current?.said() ?? 0);
  const next = [...text.matchAll(/\S+/g)][Math.max(0, said - before)]?.index ?? text.length;
  return (
    <>
      <span>{text.slice(0, next)}</span>
      <span className={later}>{text.slice(next)}</span>
    </>
  );
}

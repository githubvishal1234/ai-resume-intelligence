import { useEffect, useRef, type ComponentProps } from "react";
import { AgentCursor } from "@/components/tailor/AgentStage";
import { motionAllowed } from "@/hooks/useCountUp";
import { ResumePaper } from "./ResumePaper";

/** How long the cursor stays after the last change. */
const IDLE_MS = 1_800;

/** The element a change put words into; none when a line or section only went away. */
function written(change: MutationRecord): Element | null {
  const node = change.type === "characterData" ? change.target : change.addedNodes[change.addedNodes.length - 1];
  const el = node instanceof Element ? node : node?.parentElement;
  return el?.isConnected ? el : null;
}

/**
 * The builder's live preview: the Writer's cursor follows the user's words to where they land on
 * the page. It watches the page itself, so it works with every template and every way of editing.
 */
export function LivePaper(props: ComponentProps<typeof ResumePaper>) {
  const paper = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!motionAllowed()) return;
    const page = paper.current!;
    const box = frame.current!;
    const arrow = cursor.current!;
    let idle = 0;
    const show = (on: boolean) => {
      box.style.opacity = arrow.style.opacity = on ? "1" : "0";
    };
    const watch = new MutationObserver((changes) => {
      const found = changes.map(written).filter((e) => e !== null);
      // A point added among others rewrites every one below it, so the first is the user's own.
      // Otherwise the last, since a section's heading arrives before its words.
      const el = found.find((e) => e.tagName === "LI") ?? found.at(-1);
      if (!el) return;
      const words = document.createRange();
      words.selectNodeContents(el);
      const area = words.getBoundingClientRect();
      if (!area.width && !area.height) return; // nothing to read there: a photo, a space, a hidden preview
      const sheet = page.getBoundingClientRect();
      const end = [...words.getClientRects()].at(-1) ?? area; // its last line
      window.clearTimeout(idle);
      if (area.top > sheet.bottom) return show(false); // past the first page, which is all the preview shows
      box.style.transform = `translate(${area.left - sheet.left - 4}px, ${area.top - sheet.top - 2}px)`;
      box.style.width = `${area.width + 8}px`;
      box.style.height = `${area.height + 4}px`;
      // Its name hangs below and to the right: keep that on the page.
      const x = Math.min(end.right - sheet.left, sheet.width - arrow.scrollWidth);
      const y = Math.min(end.bottom - sheet.top - 4, sheet.height - arrow.scrollHeight);
      arrow.style.transform = `translate(${x}px, ${y}px)`;
      show(true);
      idle = window.setTimeout(() => show(false), IDLE_MS);
    });
    watch.observe(page, { subtree: true, childList: true, characterData: true });
    return () => {
      watch.disconnect();
      window.clearTimeout(idle);
    };
  }, []);

  return (
    <div className="relative isolate [--agent-ms:250ms]">
      <div ref={paper}>
        <ResumePaper {...props} />
      </div>
      {/* Cut off where the page is: its words can run on past the edge, and the frame with them. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <div ref={frame} className="absolute left-0 top-0 z-10 rounded-sm border-[1.5px] border-[#f97316] opacity-0 transition-all duration-(--agent-ms) ease-out" />
        <AgentCursor agent="writer" ref={cursor} />
      </div>
    </div>
  );
}

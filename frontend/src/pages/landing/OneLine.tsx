import { useEffect, useRef, useState, type ReactNode } from "react";
import { ProofIcon, ProofText } from "@/components/brand/Proof";
import { motionAllowed } from "@/hooks/useCountUp";
import { cn } from "@/lib/cn";

/** The line of the sample resume that this part of the page follows from draft to interview. */
const LINE = "Designed REST APIs serving 2M requests a day with 99.95% uptime.";

function tip(typed: string): string {
  if (typed.length === LINE.length) return "Strong line: it starts with what you did, and it has a real result.";
  if (/\d/.test(typed)) return "A number. Good: now say what it means.";
  if (typed.length >= 9) return "Good start. Add a result if you have one.";
  return "Start with what you did: designed, led, taught.";
}

/** Types the line once, as it comes into view. Shows it whole when motion is reduced. */
function Writing() {
  const [n, setN] = useState(() => (motionAllowed() ? 0 : LINE.length));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!motionAllowed()) return;
    let timer = 0;
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      const start = performance.now();
      timer = window.setInterval(() => {
        const letters = Math.min(LINE.length, Math.floor((performance.now() - start) / 60));
        setN(letters);
        if (letters === LINE.length) window.clearInterval(timer);
      }, 60);
    });
    seen.observe(box.current!);
    return () => {
      seen.disconnect();
      window.clearInterval(timer);
    };
  }, []);
  const typed = LINE.slice(0, n);
  return (
    <div ref={box} aria-hidden>
      <p className="text-body-md font-semibold">Software Engineer, Nilgiri Labs</p>
      <p className="mt-2 min-h-20 rounded-control border border-outline-variant px-4 py-3 text-body-lg">
        {typed}
        <span className="ml-px inline-block h-5 w-0.5 translate-y-1 bg-on-surface" />
      </p>
      <p className="mt-3 text-body-md text-on-surface-variant">{tip(typed)}</p>
    </div>
  );
}

function Reading() {
  return (
    <ol className="space-y-1.5 text-body-md text-on-surface-variant">
      <li>Aarav Mehta, Senior Backend Engineer</li>
      <li>aarav.mehta@example.com, Pune</li>
      <li>Experience</li>
      <li>Software Engineer, Nilgiri Labs, Jul 2019 to Feb 2022</li>
      <li className="text-on-surface"><ProofText>{LINE}</ProofText></li>
      <li>Education</li>
    </ol>
  );
}

function Asking() {
  return (
    <div className="space-y-5 text-body-lg">
      <div>
        <p className="text-body-md text-on-surface-variant">The job says</p>
        <p className="mt-1">“You have run APIs that customers depend on every day.”</p>
      </div>
      <div>
        <p className="text-body-md text-on-surface-variant">Your resume answers</p>
        <p className="mt-1"><ProofText>{LINE}</ProofText></p>
      </div>
    </div>
  );
}

function Tailoring() {
  const [tailored, setTailored] = useState(true);
  return (
    <div className="text-body-lg">
      <div role="group" aria-label="Compare the wording" className="flex gap-1 text-body-md">
        {[["Your wording", false], ["Reworded", true]].map(([label, value]) => (
          <button
            key={String(label)}
            type="button"
            aria-pressed={tailored === value}
            onClick={() => setTailored(Boolean(value))}
            className={cn("h-10 rounded-control px-4 font-medium", tailored === value ? "bg-[#064e3b] text-[#ffffff]" : "text-on-surface-variant hover:bg-[#f2f2f0]")}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-5 min-h-36">
        {tailored ? (
          <>
            <p>
              <ProofText>Designed and ran REST APIs serving 2M requests a day with 99.95% uptime.</ProofText> Cut costs by <ProofText state="missing">30%</ProofText>.
            </p>
            <p className="mt-5 flex items-start gap-2.5 text-body-md">
              <ProofIcon state="missing" className="mt-1 w-6" />
              <span>“30%” isn't in your resume. Take it out, or reject the change.</span>
            </p>
          </>
        ) : (
          <p>{LINE}</p>
        )}
      </div>
    </div>
  );
}

const STEPS: { title: string; body: string; scene: ReactNode }[] = [
  { title: "You write it", body: "Eight short steps, with your resume taking shape beside you. A tip under each line helps you make it stronger before anyone sees it.", scene: <Writing /> },
  { title: "Software reads it", body: "Many companies let software read a resume first. Download your PDF and see exactly what that software reads, in order.", scene: <Reading /> },
  { title: "A job asks for it", body: "Paste any job. You see which line proves each thing it asks for, and which gap to work on first.", scene: <Asking /> },
  { title: "You reword it, and nothing is made up", body: "Change the wording for each job. If a new number, tool or name slips in that your resume doesn't have, it is marked before you can accept it.", scene: <Tailoring /> },
];

/** One line of a resume, from the first draft to the interview. The mark runs down the side. */
export function OneLine() {
  return (
    <section id="how" aria-labelledby="how-title" className="mx-auto max-w-6xl scroll-mt-20 px-4 pt-24 sm:px-6">
      <h2 id="how-title" className="landing-h2 max-w-3xl">Follow one line of your resume</h2>
      <p className="mt-4 max-w-2xl text-body-lg text-on-surface-variant">From the first draft to the interview, the same line has to hold up every time someone looks at it.</p>
      <ol className="proof-spine mt-14 space-y-16 pb-16">
        {STEPS.map(({ title, body, scene }) => (
          <li key={title} className="grid gap-x-14 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
            <div className="lg:pt-6">
              <h3 className="font-display text-[26px] font-bold leading-tight tracking-[-0.02em] text-balance">{title}</h3>
              <p className="mt-3 max-w-md text-body-lg text-on-surface-variant">{body}</p>
            </div>
            <div className="paper rounded-sm border border-hairline p-6 shadow-none! sm:p-7">{scene}</div>
          </li>
        ))}
      </ol>
    </section>
  );
}

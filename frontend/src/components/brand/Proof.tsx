import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * The product's own mark, taken from its logo: a line of a resume that turns into a tick.
 * A proven line ends in the tick, one that is only listed stops short, a missing one is broken.
 * One that starts whole and then breaks up is partly met, which only a whole requirement can be.
 * It means this and nothing else, wherever it appears.
 */
export type Proof = "proven" | "partly" | "listed" | "missing";

/** The match engine's words, for a single skill: that is proven, only listed or missing. */
export const PROOF_OF = { strong: "proven", partial: "listed", missing: "missing" } as const satisfies Record<string, Proof>;

/**
 * The mark for something a job asks for (same rule: _mark in backend/app/matching/router.py). Between
 * proven and only listed it is partly met: one skill of two, too few years, or similar words alone.
 */
export const proofOf = (status: keyof typeof PROOF_OF, evidence: readonly { kind: string }[]): Proof =>
  status === "missing" ? "missing"
  : status === "strong" && evidence.length ? "proven"
  : evidence.length && evidence.every(({ kind }) => !proves(kind)) ? "listed"
  : "partly";

/** Whether a line of evidence proves anything: the skills list and the summary only name a skill. */
export const proves = (kind: string) => kind !== "skill" && kind !== "summary";

const SAID: Record<Proof, string> = { proven: "Proven", partly: "Partly met", listed: "Only listed", missing: "Missing" };

export function ProofIcon({ state, className = "w-7" }: { state: Proof; className?: string }) {
  return (
    <svg viewBox="0 0 28 16" className={cn("h-auto shrink-0", className)} fill="none" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {state === "proven" ? (
        <path d="M2 8.5h8l4.5 4.8L25.5 2.2" className="stroke-proof" />
      ) : state === "listed" ? (
        <path d="M2 8.5h12" className="stroke-outline" />
      ) : state === "partly" ? (
        <path d="M2 8.5h10M17.5 8.5h2M25 8.5h.1" className="stroke-outline" />
      ) : (
        <path d="M2 8.5h3.5M10.5 8.5H14M19 8.5h3.5" className="stroke-critical" />
      )}
    </svg>
  );
}

/** Words underlined by the mark. `draw`: the line is drawn when it appears (off with reduced motion). */
export function ProofText({ state = "proven", draw = false, children }: { state?: Proof; draw?: boolean; children: string }) {
  if (state !== "proven") return <span className={cn("proof", state === "missing" ? "proof-line-missing" : "proof-line-listed")}>{children}</span>;
  // The tick stays on the same row as the last word, or as the end of one too long for a row.
  const last = Math.max(children.lastIndexOf(" ") + 1, children.length - 20);
  return (
    <span className={cn("proof", draw && "proof-draw")}>
      {last ? <span className="proof-line">{children.slice(0, last)}</span> : null}
      <span className="whitespace-nowrap">
        <span className="proof-line">{children.slice(last)}</span>
        <svg viewBox="0 0 80 100" className="proof-tick" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M-3 89.5h17l15 15 43-65" pathLength="1" />
        </svg>
      </span>
    </span>
  );
}

export type ProofRow = { ask: ReactNode; state: Proof; line?: ReactNode };

/** What is asked for on one side, and on the other the line of the resume that proves it (a `ProofText`). */
export function ProofRows({ rows, label, className }: { rows: ProofRow[]; label: string; className?: string }) {
  return (
    <ul aria-label={label} className={cn("proof-rows", className)}>
      {rows.map(({ ask, state, line }, i) => (
        <li key={i}>
          <span className="min-w-0 font-medium">{ask}</span>
          <span className="flex min-w-0 items-start gap-2.5">
            {/* A proven line is its own mark. */}
            {state === "proven" ? null : <ProofIcon state={state} className="mt-[0.3em] w-6" />}
            <span className="min-w-0">
              <span className="sr-only">{SAID[state]}{line ? ": " : ""}</span>
              {line ?? <span aria-hidden className="text-on-surface-variant">{SAID[state]}</span>}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

import { useState } from "react";
import { ProofRows, ProofText, type ProofRow } from "@/components/brand/Proof";
import { cn } from "@/lib/cn";

const proven = (ask: string, line: string): ProofRow => ({ ask, state: "proven", line: <ProofText draw>{line}</ProofText> });
const listed = (ask: string): ProofRow => ({ ask, state: "listed", line: "In the skills list, but no job shows it" });
const missing = (ask: string): ProofRow => ({ ask, state: "missing" });

// Every line is word for word from the sample resume (lib/resumeHelpers.ts).
const JOBS: { name: string; short: string; rows: ProofRow[]; verdict: string }[] = [
  {
    name: "Backend Engineer",
    short: "Backend",
    rows: [
      proven("REST APIs", "Designed REST APIs serving 2M requests a day with 99.95% uptime."),
      proven("PostgreSQL", "Built a PostgreSQL reporting layer used by 120 store managers every day, replacing a four-hour nightly export."),
      proven("Redis", "Cut product search latency from 900 ms to 210 ms by adding Redis caching."),
      listed("Kubernetes"),
      missing("Terraform"),
    ],
    verdict: "3 of 5 proven. Worth applying, with two gaps to prepare for.",
  },
  {
    name: "Engineering Manager",
    short: "Manager",
    rows: [
      proven("Growing people", "Mentored 4 engineers through code reviews and weekly pairing; two were promoted within a year."),
      proven("Leading a project", "Led the move of order processing to an event-driven service, cutting checkout errors by 38%."),
      missing("Hiring"),
      missing("Team budgets"),
    ],
    verdict: "2 of 4 proven. Possible, if hiring can be learned on the job.",
  },
  {
    name: "DevOps Engineer",
    short: "DevOps",
    rows: [
      proven("Docker", "Automated deployments with Docker and GitHub Actions, saving 6 hours a week."),
      listed("Kubernetes"),
      listed("AWS"),
      missing("Terraform"),
      missing("On-call work"),
    ],
    verdict: "1 of 5 proven. Not yet, and now you know what to learn.",
  },
];

/** The product in one picture: the same resume held against three jobs. */
export function HeroSheet() {
  const [job, setJob] = useState(0);
  const { rows, verdict } = JOBS[job]!;
  return (
    <div>
      <div role="group" aria-label="Check the same resume against" className="flex gap-1">
        {JOBS.map(({ name, short }, i) => (
          <button
            key={name}
            type="button"
            aria-pressed={i === job}
            onClick={() => setJob(i)}
            className={cn(
              "h-11 rounded-t-md px-4 text-body-md font-medium transition-colors",
              i === job ? "paper text-on-surface shadow-none!" : "bg-on-ink/10 text-on-ink hover:bg-on-ink/20",
            )}
          >
            <span className="max-sm:hidden">{name}</span>
            <span className="sm:hidden">{short}</span>
          </button>
        ))}
      </div>
      <div className="paper rounded-b-sm rounded-tr-sm px-5 pb-5 pt-6 sm:px-8 sm:pt-7">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6">
          <p className="font-display text-headline-sm font-semibold">Aarav Mehta</p>
          <p className="text-body-md text-on-surface-variant">A sample resume, checked against the job</p>
        </div>
        <ProofRows key={job} rows={rows} label={`What the ${JOBS[job]!.name} job asks for`} className="mt-2 text-body-lg lg:min-h-[21.5rem]" />
        <p aria-live="polite" className="border-t border-hairline pt-4 text-body-lg font-medium">{verdict}</p>
      </div>
    </div>
  );
}

import { Link } from "react-router-dom";
import { PROOF_OF, ProofIcon, ProofRows, ProofText, type ProofRow } from "@/components/brand/Proof";
import { ButtonLink } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/States";
import { PAGE } from "@/constants/pages";
import { useMarket } from "@/hooks/useInsights";
import type { Market } from "@/services/insightsService";

const SHOWN = 5;
const MOST = 40; // the server sends no more than this (insights/analysis.py)
const link = "font-medium text-primary underline-offset-4 hover:underline";

/** What the saved jobs ask for most, each beside the line of the user's own resume that proves it. */
export function ProofPanel() {
  const market = useMarket();
  if (market.isError) return null; // the rest of the page works without it
  // Right after a first resume is added, the last answer still says there is none: wait for the new one.
  const ready = market.data && (market.data.has_master || !market.isFetching);
  return (
    <section aria-labelledby="proof-title" className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <h2 id="proof-title" className="font-display text-headline-md font-semibold text-on-surface">What your jobs ask for, and your proof</h2>
        <Legend />
      </div>
      {ready ? <Body market={market.data} /> : <Skeleton className="mt-5 h-48 w-full" />}
    </section>
  );
}

function Body({ market: m }: { market: Market }) {
  const hasMaster = m.has_master;
  if (!hasMaster || !m.jobs_analyzed) {
    return (
      <div className="mt-3 max-w-xl">
        <p className="text-body-lg text-on-surface-variant">
          {hasMaster
            ? "Save a job you like. Everything it asks for appears here, next to the line of your resume that proves it."
            : "Add your resume, then save a job you like. Everything the job asks for appears here, next to the line that proves it."}
        </p>
        <ButtonLink to={hasMaster ? "/jobs/new" : "/resumes/new"} className="mt-4">{hasMaster ? "Add a job" : "Add my resume"}</ButtonLink>
      </div>
    );
  }
  if (!m.skills.length) return <p className="mt-3 text-body-lg text-on-surface-variant">Your saved jobs name no skill that we know yet. Add another job to see your proof here.</p>;
  const proven = m.skills.filter((s) => s.status === "strong");
  const open = m.skills.filter((s) => s.status !== "strong");
  // The strongest proof first, then the gaps that matter most: both lists are already in order of demand.
  const picked = [...proven.slice(0, Math.max(3, SHOWN - open.length)), ...open].slice(0, SHOWN);
  const rows: ProofRow[] = picked.map((s) => {
    const state = PROOF_OF[s.status ?? "missing"];
    return {
      ask: s.name,
      state,
      line:
        state === "proven" ? (
          <ProofText>{s.line ?? s.evidence ?? "Shown in your work"}</ProofText>
        ) : state === "listed" ? (
          <span className="text-on-surface-variant">Named in your resume, but no job or project shows it. <Link to="/proofs" className={link}>Plan a proof</Link></span>
        ) : (
          <span className="text-on-surface-variant">Not shown in your skills, jobs or projects, and {s.jobs === 1 ? "1 job asks" : `${s.jobs} jobs ask`} for it. <Link to="/proofs" className={link}>Plan a proof</Link></span>
        ),
    };
  });
  return (
    <>
      <ProofRows rows={rows} label="Skills your saved jobs ask for" className="mt-2 text-body-md" />
      <p className="mt-2 border-t border-hairline pt-4 text-body-md text-on-surface-variant">
        Your resume proves <span className="font-semibold text-on-surface">{proven.length} of {m.skills.length}</span> skills {m.skills.length >= MOST ? "that" : "from"} {m.jobs_analyzed === 1 ? "your saved job" : `your ${m.jobs_analyzed} saved jobs`}{m.skills.length >= MOST ? " ask for most" : ""}.{" "}
        <Link to="/market" className={link}>See them all in {PAGE.market}</Link>
      </p>
    </>
  );
}

/** What the three marks mean, in words, wherever they appear for the first time. */
export function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-body-sm text-on-surface-variant">
      {([["proven", "Proven"], ["listed", "Only listed"], ["missing", "Missing"]] as const).map(([state, name]) => (
        <li key={state} className="flex items-center gap-1.5"><ProofIcon state={state} className="w-6" />{name}</li>
      ))}
    </ul>
  );
}

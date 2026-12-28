import { Link } from "react-router-dom";
import { ProofIcon, proofOf, ProofText, proves } from "@/components/brand/Proof";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Pill, type PillTone } from "@/components/ui/Pill";
import { EmptyState, ErrorState, PageLoading } from "@/components/ui/States";
import { useDeleteControls } from "@/hooks/useDeleteControls";
import { JOB_DELETE_NOTE, useDeleteJob, useJobList } from "@/hooks/useJobs";
import { useMatchList } from "@/hooks/useMatches";
import { scoreLevel } from "@/lib/score";
import type { JobSummary } from "@/services/jobService";
import type { EvidenceRef, MatchStatus, MatchSummary, Severity } from "@/services/matchService";
import { PageHeader } from "@/pages/resumes/common";

export const statusIcon = (status: MatchStatus, evidence: EvidenceRef[]) => <ProofIcon state={proofOf(status, evidence)} className="mt-[3px] w-7 self-start" />;

export const SEVERITY_TONE: Record<Severity, PillTone> = {
  critical: "critical",
  high: "missing",
  medium: "info",
  low: "neutral",
};

const SCORE_TONE = { critical: "critical", warning: "missing", success: "matched" } as const;

export function ScorePill({ value }: { value: number }) {
  return <Pill tone={SCORE_TONE[scoreLevel(value)]}>{value}/100</Pill>;
}

/** How much of what a job asks for the resume proves, on a list. `named`: says which resume that is. */
export function ProofCounts({ match: m, named = false }: { match: MatchSummary; named?: boolean }) {
  const counts = [["proven", m.proven, "proven"], ["partly", m.partly, "partly met"], ["listed", m.listed, "only listed"], ["missing", m.missing, "missing"]] as const;
  return (
    <p className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-body-sm text-on-surface">
      {named ? <span className="text-on-surface-variant">{m.resume_title} v{m.resume_version}:</span> : null}
      <span className="sr-only">Of what the job asks for:</span>
      {counts.map(([state, count, word]) => (count ? <span key={state} className="flex items-center gap-1.5"><ProofIcon state={state} className="w-6" /> {count} {word}</span> : null))}
    </p>
  );
}

/** The lines of the resume behind something. `proven`: they prove it, so they carry the mark. */
export function EvidenceList({ evidence, proven = false }: { evidence: EvidenceRef[]; proven?: boolean }) {
  if (!evidence.length) return null;
  return (
    <ul className="mt-2 space-y-1.5">
      {evidence.map((e, i) => (
        <li key={`${e.entity_id ?? e.kind}-${i}`} className="rounded-control bg-surface-container-low px-3 py-2 text-body-sm">
          <span className="text-label-sm text-on-surface-variant">{e.label}</span>
          <span className="block py-0.5 text-on-surface">{proven && proves(e.kind) ? <ProofText>{`“${e.excerpt}”`}</ProofText> : `“${e.excerpt}”`}</span>
        </li>
      ))}
    </ul>
  );
}

/** Jobs with their latest match score; each links to `${to(jobId)}`. Shared by Job Match and Skill Gaps. */
export function JobMatchIndex({ title, description, to }: { title: string; description: string; to: (jobId: string) => string }) {
  const jobs = useJobList();
  const matches = useMatchList();
  if (jobs.isPending || matches.isPending) return <PageLoading label="Loading jobs" />;
  if (jobs.isError) return <ErrorState error={jobs.error} onRetry={() => void jobs.refetch()} />;
  if (matches.isError) return <ErrorState error={matches.error} onRetry={() => void matches.refetch()} />;
  const byJob = new Map(matches.data.map((m) => [m.job_id, m]));

  return (
    <div>
      <PageHeader title={title} description={description} />
      {jobs.data.length === 0 ? (
        <EmptyState
          title="No jobs to match yet"
          description="Analyze a job description first, then match your master resume against it."
          action={<ButtonLink to="/jobs/new" variant="primary">Analyze a job</ButtonLink>}
        />
      ) : (
        <ul className="space-y-3">
          {jobs.data.map((job) => (
            <li key={job.id}>
              <MatchJobCard job={job} match={byJob.get(job.id)} to={to(job.id)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A saved job with its latest match. Each card is a job, so deleting removes the saved job. */
function MatchJobCard({ job, match: m, to }: { job: JobSummary; match: MatchSummary | undefined; to: string }) {
  const remove = useDeleteJob(job.id);
  const del = useDeleteControls({ name: job.title, note: `This removes the saved job everywhere. ${JOB_DELETE_NOTE}`, action: remove });
  return (
    <Card className="relative hover:border-primary">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Link to={to} className="font-display text-headline-sm text-on-surface after:absolute after:inset-0 hover:text-primary">
            {job.title}
          </Link>
          <p className="mt-1 text-body-md text-on-surface-variant">
            {[job.company, job.location].filter(Boolean).join(" · ") || "Company not set"}
          </p>
          {m ? <ProofCounts match={m} /> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {m ? (
            <>
              <ScorePill value={m.overall} />
              {m.stale ? <Pill tone="missing">Out of date</Pill> : null}
            </>
          ) : (
            <Pill>Not matched yet</Pill>
          )}
          {del.button}
        </div>
      </div>
      {del.confirm}
    </Card>
  );
}

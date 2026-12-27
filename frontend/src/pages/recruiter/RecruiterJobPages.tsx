import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Check, Copy, Download, ExternalLink, Plus, Send, ShieldCheck, Trash2, UserPlus, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ProofIcon, proofOf, ProofText, proves } from "@/components/brand/Proof";
import { ApiErrorText } from "@/components/ui/ApiErrorText";
import { Button, ButtonLink, buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DeleteConfirm } from "@/components/ui/DeleteConfirm";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { Pill, type PillTone } from "@/components/ui/Pill";
import { ScoreBar, ScoreRing } from "@/components/ui/Score";
import { EmptyState, ErrorState, PageLoading } from "@/components/ui/States";
import { Tabs } from "@/components/ui/Tabs";
import { cn } from "@/lib/cn";
import { ContactHistory, DetailPills, DetailsFields, detailsBody, detailsForm, InterviewCard, interviewLine } from "@/pages/recruiter/AgencyParts";
import { formatDate, PageHeader } from "@/pages/resumes/common";
import type { MatchStatus } from "@/services/matchService";
import {
  applyLink,
  decisionLabel,
  PIPELINE,
  pipelineLabel,
  recruiterService,
  SUBMISSION_FIELDS,
  type SubmissionField,
  VENDOR_STATUSES,
  type Applicant,
  type PipelineStatus,
  type RecruiterJob,
} from "@/services/recruiterService";

const STATUS_TONE: Record<string, PillTone> = {
  new: "info",
  contacted: "neutral",
  interested: "brand",
  not_interested: "neutral",
  forwarded: "matched",
  rejected: "critical",
};
const DECISION_TONE: Record<string, PillTone> = { pending: "neutral", interview: "info", selected: "matched", rejected: "critical" };

function ClientDecision({ status }: { status: string | null | undefined }) {
  if (!status) return null;
  return <Pill tone={DECISION_TONE[status] ?? "neutral"}>Client: {decisionLabel(status)}</Pill>;
}

// ---- requirements list ------------------------------------------------------------------
export function RecruiterJobsPage() {
  const jobs = useQuery({ queryKey: ["recruiter", "jobs"], queryFn: recruiterService.jobs });
  const header = (
    <PageHeader
      title="Requirements"
      description="Your clients' open roles. Each one is matched against your talent pool, and candidates who agree are forwarded to the client."
      actions={<ButtonLink to="/recruiter/jobs/new" variant="primary"><Plus className="size-4" aria-hidden /> Add a requirement</ButtonLink>}
    />
  );
  if (jobs.isPending) return <div>{header}<PageLoading label="Loading requirements" /></div>;
  if (jobs.isError) return <div>{header}<ErrorState error={jobs.error} onRetry={() => void jobs.refetch()} /></div>;
  return (
    <div>
      {header}
      {jobs.data.length === 0 ? (
        <EmptyState
          title="No requirements yet"
          description="Add a client, then paste the job description they gave you."
          action={<ButtonLink to="/recruiter/jobs/new" variant="primary">Add your first requirement</ButtonLink>}
        />
      ) : (
        <ul className="space-y-3">
          {jobs.data.map((j) => (
            <li key={j.id}>
              <Card className="lift">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={`/recruiter/jobs/${j.id}`} className="font-display text-headline-sm text-on-surface hover:text-primary hover:underline">
                      {j.title}
                    </Link>
                    <p className="mt-1 text-body-md text-on-surface-variant">
                      {j.client_name ? <span className="inline-flex items-center gap-1"><Building2 className="size-4" aria-hidden />{j.client_name}</span> : "No client yet"}
                      {j.location ? ` · ${j.location}` : ""} · added {formatDate(j.created_at)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {j.added_by_client ? <Pill tone="info">Added by client</Pill> : null}
                    <DetailPills openings={j.openings} deadline={j.deadline} priority={j.priority} />
                    <Pill tone={j.status === "open" ? "matched" : "neutral"}>{j.status === "open" ? "Open" : "Closed"}</Pill>
                    <Pill tone="neutral"><Users className="mr-1 inline size-3.5" aria-hidden />{j.applicants} in pipeline</Pill>
                    {j.new_applicants ? <Pill tone="info">{j.new_applicants} new</Pill> : null}
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---- add a requirement ------------------------------------------------------------------
export function RecruiterNewJobPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [params] = useSearchParams();
  const clients = useQuery({ queryKey: ["recruiter", "clients"], queryFn: recruiterService.clients });
  const [form, setForm] = useState({ title: "", location: "", description: "", client_id: params.get("client") ?? "" });
  const [details, setDetails] = useState(detailsForm());
  const create = useMutation({
    mutationFn: () =>
      recruiterService.createJob({ title: form.title, location: form.location, description: form.description, client_id: form.client_id || null, ...detailsBody(details), priority: details.priority }),
    onSuccess: (job) => {
      void client.invalidateQueries({ queryKey: ["recruiter"] });
      navigate(`/recruiter/jobs/${job.id}`, { replace: true });
    },
  });
  const tooShort = form.description.trim().length < 50;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (form.title.trim() && !tooShort) create.mutate();
  };
  return (
    <div className="max-w-3xl">
      <PageHeader title="Add a requirement" back={{ to: "/recruiter", label: "Requirements" }} description="Paste the job description your client gave you. It's read for requirements and skills, and your talent pool is matched against them." />
      {create.isError ? (
        <Notice tone="critical" title="Could not add the requirement" className="mb-4"><ApiErrorText error={create.error} /></Notice>
      ) : null}
      <Card>
        <form noValidate onSubmit={submit} className="space-y-4">
          <Field label="Client" hint={clients.data?.length === 0 ? undefined : "Candidates are forwarded to this company."}>
            {({ id, describedBy }) =>
              clients.data?.length === 0 ? (
                <p id={id} className="text-body-md text-on-surface-variant">
                  No clients yet. <Link to="/recruiter/clients" className="font-medium text-primary hover:underline">Add a client</Link> first, or add the requirement now and set the client later.
                </p>
              ) : (
                <Select id={id} aria-describedby={describedBy} value={form.client_id} onChange={(e) => setForm({ ...form, client_id: e.target.value })}>
                  <option value="">Choose a client…</option>
                  {clients.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              )
            }
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Job title">
              {({ id }) => <Input id={id} value={form.title} maxLength={200} onChange={(e) => setForm({ ...form, title: e.target.value })} />}
            </Field>
            <Field label="Location (optional)">
              {({ id }) => <Input id={id} value={form.location} maxLength={200} placeholder="e.g. Bengaluru or Remote" onChange={(e) => setForm({ ...form, location: e.target.value })} />}
            </Field>
          </div>
          <DetailsFields value={details} onChange={setDetails} />
          <Field label="Job description" hint="Include the requirements section: that's what candidates are matched against.">
            {({ id, describedBy }) => (
              <Textarea id={id} rows={14} aria-describedby={describedBy} value={form.description} maxLength={50000} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            )}
          </Field>
          <Button type="submit" loading={create.isPending} disabledReason={!form.title.trim() ? "Add a job title." : tooShort ? "Add the full job description (at least 50 characters)." : undefined}>
            Add requirement
          </Button>
        </form>
      </Card>
    </div>
  );
}

// ---- one requirement: pipeline and pool matches ------------------------------------------
export function RecruiterJobPage() {
  const { jobId = "" } = useParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "matches" ? "matches" : "pipeline";
  const job = useQuery({ queryKey: ["recruiter", "job", jobId], queryFn: () => recruiterService.job(jobId) });
  const clients = useQuery({ queryKey: ["recruiter", "clients"], queryFn: recruiterService.clients });
  const [confirming, setConfirming] = useState(false);
  const patch = useMutation({
    mutationFn: (p: Parameters<typeof recruiterService.updateJob>[1]) => recruiterService.updateJob(jobId, p),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["recruiter"] }),
  });
  const remove = useMutation({
    mutationFn: () => recruiterService.deleteJob(jobId),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["recruiter", "jobs"] });
      navigate("/recruiter", { replace: true });
    },
  });
  if (job.isPending) return <PageLoading label="Loading the requirement" />;
  if (job.isError) return <ErrorState error={job.error} onRetry={() => void job.refetch()} />;
  const j = job.data;
  const open = j.status === "open";
  return (
    <div>
      <PageHeader
        title={j.title}
        back={{ to: "/recruiter", label: "Requirements" }}
        description={[j.client_name ? `For ${j.client_name}` : "No client set", j.location].filter(Boolean).join(" · ")}
        actions={
          <>
            <Pill tone={open ? "matched" : "neutral"}>{open ? "Open" : "Closed"}</Pill>
            <Button variant="secondary" size="sm" loading={patch.isPending} onClick={() => patch.mutate({ status: open ? "closed" : "open" })}>
              {open ? "Close" : "Reopen"}
            </Button>
            <Button variant="ghost" size="sm" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setConfirming(true)}>Delete</Button>
          </>
        }
      />
      {confirming ? (
        <div className="mb-4">
          <DeleteConfirm
            title="Delete this requirement?"
            body={`Removes the requirement and its pipeline of ${j.applicants}. Your talent pool stays. The apply link stops working. This cannot be undone.`}
            pending={remove.isPending}
            error={remove.error}
            onConfirm={() => remove.mutate()}
            onCancel={() => setConfirming(false)}
          />
        </div>
      ) : null}
      {!j.client_id ? (
        <Notice tone="info" title="Set the client to forward candidates" className="mb-4">
          {clients.data?.length ? (
            <span className="mt-2 flex flex-wrap items-center gap-2">
              <label htmlFor="set-client" className="sr-only">Client</label>
              <Select id="set-client" defaultValue="" onChange={(e) => e.target.value && patch.mutate({ client_id: e.target.value })} className="max-w-xs">
                <option value="">Choose a client…</option>
                {clients.data.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </span>
          ) : (
            <>Add the client company first on the <Link to="/recruiter/clients" className="font-semibold underline">Clients</Link> page.</>
          )}
        </Notice>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <Tabs
            tabs={[
              { id: "pipeline", label: `Pipeline (${j.applicants})` },
              { id: "matches", label: "Matched from your talent pool" },
            ]}
            value={tab}
            onChange={(id) => setParams(id === "matches" ? { tab: "matches" } : {})}
            label="Requirement sections"
          >
            <div className="pt-4">{tab === "pipeline" ? <Pipeline jobId={jobId} /> : <PoolMatches jobId={jobId} />}</div>
          </Tabs>
        </div>
        <aside className="space-y-4">
          <JobDetailsCard key={`${j.openings}-${j.deadline}-${j.priority}`} job={j} pending={patch.isPending} onSave={(d) => patch.mutate(d)} />
          <ShareLink job={j} />
          <Card>
            <h2 className="font-display text-headline-sm text-on-surface">What candidates are matched on</h2>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {[j.seniority, j.years_experience_min != null ? `${j.years_experience_min}+ years` : null, j.employment_type, j.work_mode, j.salary]
                .filter(Boolean)
                .map((f) => <Pill key={f!} tone="neutral">{f}</Pill>)}
            </div>
            {j.required_skills.length ? (
              <div className="mt-3">
                <p className="text-label-md font-medium text-on-surface">Required skills</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">{j.required_skills.map((s) => <Pill key={s} tone="brand">{s}</Pill>)}</div>
              </div>
            ) : null}
            {j.preferred_skills.length ? (
              <div className="mt-3">
                <p className="text-label-md font-medium text-on-surface">Preferred skills</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">{j.preferred_skills.map((s) => <Pill key={s} tone="neutral">{s}</Pill>)}</div>
              </div>
            ) : null}
            <p className="mt-3 text-body-sm text-on-surface-variant">{j.requirements.length} requirements read from the description.</p>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function JobDetailsCard({ job, pending, onSave }: { job: RecruiterJob; pending: boolean; onSave: (d: Parameters<typeof recruiterService.updateJob>[1]) => void }) {
  const [details, setDetails] = useState(detailsForm(job));
  return (
    <Card>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSave({ ...detailsBody(details), priority: details.priority }); }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-headline-sm text-on-surface">Openings and deadline</h2>
          <span className="flex flex-wrap gap-1.5"><DetailPills openings={job.openings} deadline={job.deadline} priority={job.priority} /></span>
        </div>
        {job.added_by_client ? <p className="text-body-sm text-on-surface-variant">{job.client_name} added this requirement from their portal.</p> : null}
        <div className="[&>div]:grid-cols-1">
          <DetailsFields value={details} onChange={setDetails} />
        </div>
        <Button type="submit" size="sm" variant="secondary" loading={pending}>Save</Button>
      </form>
    </Card>
  );
}

function Pipeline({ jobId }: { jobId: string }) {
  const [filter, setFilter] = useState<PipelineStatus | "all">("all");
  const people = useQuery({
    queryKey: ["recruiter", "applicants", jobId, filter],
    queryFn: () => recruiterService.applicants(jobId, filter === "all" ? undefined : filter),
  });
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1.5">
        {([["all", "All"], ...PIPELINE] as [PipelineStatus | "all", string][]).map(([v, label]) => (
          <button
            key={v}
            type="button"
            aria-pressed={filter === v}
            onClick={() => setFilter(v)}
            className={cn(
              "rounded-full border px-3 py-1 text-label-md transition-colors",
              filter === v ? "border-primary bg-primary-fixed text-on-primary-fixed" : "border-hairline text-on-surface-variant hover:bg-surface-container-low",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {people.isPending ? (
        <PageLoading label="Loading the pipeline" />
      ) : people.isError ? (
        <ErrorState error={people.error} onRetry={() => void people.refetch()} />
      ) : people.data.length === 0 ? (
        <EmptyState
          icon={<Users aria-hidden />}
          title={filter === "all" ? "No one in the pipeline yet" : `No one marked ${pipelineLabel(filter).toLowerCase()}`}
          description={filter === "all" ? "Add candidates from the 'Matched from your talent pool' tab, or share the apply link." : "Change the filter to see others."}
        />
      ) : (
        <ol className="space-y-3">
          {people.data.map((a, i) => (
            <li key={a.id}>
              <Card className="lift">
                <div className="flex items-start gap-4">
                  <ScoreRing value={a.score} size={56} label={`Match ${a.score} of 100`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <Link to={`/recruiter/applicants/${a.id}`} className="font-display text-headline-sm text-on-surface hover:text-primary hover:underline">
                        <span className="text-on-surface-variant">#{i + 1}</span> {a.name}
                      </Link>
                      <span className="flex flex-wrap gap-1.5">
                        <Pill tone={STATUS_TONE[a.status] ?? "neutral"}>{pipelineLabel(a.status)}</Pill>
                        <ClientDecision status={a.client_status} />
                      </span>
                    </div>
                    <p className="mt-0.5 text-body-sm text-on-surface-variant">
                      {a.source === "pool" ? "From your talent pool" : "Applied through the link"} · {formatDate(a.created_at)} · meets{" "}
                      <span className="tnum">{a.required_met}</span> of <span className="tnum">{a.required_total}</span> required
                    </p>
                    {interviewLine(a) ? <p className="mt-1 text-body-sm font-medium text-on-surface">Interview: {interviewLine(a)}</p> : null}
                    {a.missing_skills.length ? (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="text-body-sm text-on-surface-variant">Missing</span>
                        {a.missing_skills.map((s) => <Pill key={s} tone="missing">{s}</Pill>)}
                      </div>
                    ) : null}
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function PoolMatches({ jobId }: { jobId: string }) {
  const client = useQueryClient();
  const matches = useQuery({ queryKey: ["recruiter", "matches", jobId], queryFn: () => recruiterService.matches(jobId) });
  const add = useMutation({
    mutationFn: (poolId: string) => recruiterService.addToPipeline(jobId, poolId),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["recruiter"] }),
  });
  if (matches.isPending) return <PageLoading label="Matching your talent pool" />;
  if (matches.isError) return <ErrorState error={matches.error} onRetry={() => void matches.refetch()} />;
  if (matches.data.length === 0) {
    return (
      <EmptyState
        icon={<Users aria-hidden />}
        title="No one to match yet"
        description="Upload the resumes you hold to your talent pool. Everyone there is matched against every requirement."
        action={<ButtonLink to="/recruiter/pool" variant="primary">Open the talent pool</ButtonLink>}
      />
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-body-sm text-on-surface-variant">Best matches first, from everyone in your talent pool who isn't in this pipeline yet. Add the ones you'll approach.</p>
      {add.isError ? <Notice tone="critical" title="Could not add the candidate"><ApiErrorText error={add.error} /></Notice> : null}
      <ol className="space-y-3">
        {matches.data.map((m) => (
          <li key={m.candidate.id}>
            <Card>
              <div className="flex items-start gap-4">
                <ScoreRing value={m.score} size={56} label={`Match ${m.score} of 100`} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-display text-headline-sm text-on-surface">{m.candidate.name}</p>
                    <Button
                      size="sm"
                      icon={<UserPlus className="size-4" aria-hidden />}
                      loading={add.isPending && add.variables === m.candidate.id}
                      onClick={() => add.mutate(m.candidate.id)}
                    >
                      Add to pipeline
                    </Button>
                  </div>
                  <p className="mt-0.5 text-body-sm text-on-surface-variant">
                    {[m.candidate.headline, m.candidate.email ?? "No email yet"].filter(Boolean).join(" · ")} · meets{" "}
                    <span className="tnum">{m.required_met}</span> of <span className="tnum">{m.required_total}</span> required
                  </p>
                  {m.missing_skills.length ? (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="text-body-sm text-on-surface-variant">Missing</span>
                      {m.missing_skills.map((s) => <Pill key={s} tone="missing">{s}</Pill>)}
                    </div>
                  ) : null}
                </div>
              </div>
            </Card>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ShareLink({ job }: { job: RecruiterJob }) {
  const [copied, setCopied] = useState(false);
  const link = applyLink(job.apply_token);
  return (
    <Card>
      <h2 className="font-display text-headline-sm text-on-surface">Apply link</h2>
      <p className="mt-1 text-body-sm text-on-surface-variant">
        {job.status === "open" ? "Optional: share it on LinkedIn, Naukri or WhatsApp. People who apply join this pipeline and your talent pool." : "Closed: reopen the requirement to accept applications."}
      </p>
      <p className="mt-3 break-all rounded-control border border-hairline bg-surface-container-low px-3 py-2 font-mono text-body-sm text-on-surface">{link}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" icon={copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />} onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}>
          {copied ? "Copied" : "Copy link"}
        </Button>
        <a href={link} target="_blank" rel="noopener noreferrer" className={buttonClasses("ghost", "sm")}>
          Open <ExternalLink className="size-4" aria-hidden />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
    </Card>
  );
}

// ---- one candidate in a pipeline ---------------------------------------------------------
type Req = { requirement_id: string; text: string; tier: string; status: MatchStatus; reason: string; evidence: { kind: string; label: string; excerpt: string }[] };
type Sub = { key: string; label: string; score: number | null };

export function RecruiterApplicantPage() {
  const { applicantId = "" } = useParams();
  const client = useQueryClient();
  const applicant = useQuery({ queryKey: ["recruiter", "applicant", applicantId], queryFn: () => recruiterService.applicant(applicantId) });
  if (applicant.isPending) return <PageLoading label="Loading the candidate" />;
  if (applicant.isError) return <ErrorState error={applicant.error} onRetry={() => void applicant.refetch()} />;
  return <ApplicantView key={applicant.data.id} applicant={applicant.data} onChanged={() => void client.invalidateQueries({ queryKey: ["recruiter"] })} />;
}

/** The matcher speaks to job seekers ("your resume"); recruiters and clients read about a candidate. */
export const aboutCandidate = (reason: string) => reason.replace(/\bYour\b/g, "The candidate's").replace(/\byour\b/g, "the candidate's");

export function Evidence({ match }: { match: Record<string, unknown> }) {
  const requirements = (match.requirements ?? []) as Req[];
  return (
    <ul className="mt-3 divide-y divide-hairline">
      {requirements.map((r) => (
        <li key={r.requirement_id} className="py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-body-md text-on-surface">{r.text}</p>
            <span className="flex items-center gap-3">
              <Pill tone="neutral">{r.tier === "required" ? "Required" : r.tier === "preferred" ? "Preferred" : "Nice to have"}</Pill>
              <span className="flex w-24 items-center gap-1.5 text-body-sm font-medium text-on-surface">
                <ProofIcon state={proofOf(r.status, r.evidence)} />
                {r.status === "strong" ? "Met" : r.status === "partial" ? "Partly" : "Not shown"}
              </span>
            </span>
          </div>
          <p className="mt-0.5 text-body-sm text-on-surface-variant">{aboutCandidate(r.reason)}</p>
          {[...r.evidence].sort((a, b) => Number(proves(b.kind)) - Number(proves(a.kind))).slice(0, 2).map((ev, i) => (
            <p key={i} className="mt-1.5 rounded-control bg-surface-container-low px-3 py-1.5 text-body-sm text-on-surface">
              <span className="text-on-surface-variant">{ev.label}: </span>
              {r.status === "strong" && proves(ev.kind) ? <ProofText>{`“${ev.excerpt}”`}</ProofText> : `“${ev.excerpt}”`}
            </p>
          ))}
        </li>
      ))}
    </ul>
  );
}

export function ResumeGlance({ resume }: { resume: Record<string, unknown> }) {
  const r = resume as { summary?: string; skills?: { name: string }[]; experience?: { title: string; company: string; start_date: string; end_date: string; current: boolean }[]; education?: { degree: string; institution: string }[] };
  return (
    <>
      {r.summary ? <p className="mt-2 text-body-md text-on-surface">{r.summary}</p> : null}
      {r.experience?.length ? (
        <ul className="mt-3 space-y-1">
          {r.experience.map((e, i) => (
            <li key={i} className="text-body-md text-on-surface">
              <span className="font-medium">{e.title}</span>{e.company ? ` · ${e.company}` : ""}
              <span className="text-body-sm text-on-surface-variant"> · {e.start_date || "?"} – {e.current ? "Present" : e.end_date || "?"}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {r.education?.length ? (
        <ul className="mt-2 space-y-0.5">{r.education.map((d, i) => <li key={i} className="text-body-sm text-on-surface-variant">{d.degree}{d.institution ? ` · ${d.institution}` : ""}</li>)}</ul>
      ) : null}
      {r.skills?.length ? <div className="mt-3 flex flex-wrap gap-1.5">{r.skills.map((s) => <Pill key={s.name} tone="neutral">{s.name}</Pill>)}</div> : null}
    </>
  );
}

function ApplicantView({ applicant: a, onChanged }: { applicant: Applicant; onChanged: () => void }) {
  const [notes, setNotes] = useState(a.notes ?? "");
  const [consent, setConsent] = useState({ checked: false, note: "" });
  const [details, setDetails] = useState(() => Object.fromEntries(SUBMISSION_FIELDS.map(([k]) => [k, a[k] ?? ""])) as Record<SubmissionField, string>);
  const update = useMutation({ mutationFn: (p: Parameters<typeof recruiterService.updateApplicant>[1]) => recruiterService.updateApplicant(a.id, p), onSuccess: onChanged });
  const saveDetails = useMutation({ mutationFn: () => recruiterService.updateApplicant(a.id, details), onSuccess: onChanged });
  const saveInterview = useMutation({ mutationFn: (v: Parameters<typeof recruiterService.updateApplicant>[1]) => recruiterService.updateApplicant(a.id, v), onSuccess: onChanged });
  const record = useMutation({ mutationFn: () => recruiterService.recordConsent(a.id, consent.note), onSuccess: onChanged });
  const forward = useMutation({ mutationFn: () => recruiterService.forward(a.id), onSuccess: onChanged });
  const navigate = useNavigate();
  const query = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation({
    mutationFn: () => recruiterService.deleteApplicant(a.id),
    onSuccess: () => {
      navigate(`/recruiter/jobs/${a.job_id}`, { replace: true });
      // Stale, not refetched: this page is still mounted for a moment, and its candidate is gone.
      void query.invalidateQueries({ queryKey: ["recruiter"], refetchType: "none" });
    },
  });
  const subscores = ((a.match.subscores ?? []) as Sub[]).filter((s) => s.score != null);
  const client = a.client_name;
  return (
    <div>
      <PageHeader
        title={a.name}
        back={{ to: `/recruiter/jobs/${a.job_id}`, label: a.job_title }}
        description={[a.email, a.phone, a.source === "pool" ? "from your talent pool" : `applied ${formatDate(a.created_at)}`].filter(Boolean).join(" · ")}
        actions={
          <>
            <a href={recruiterService.resumeUrl(a.id)} className={buttonClasses("secondary", "sm")}>
              <Download className="size-4" aria-hidden /> Resume ({a.file_name})
            </a>
            <Button variant="ghost" size="sm" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setConfirming(true)}>Remove</Button>
          </>
        }
      />
      {confirming ? (
        <div className="mb-4">
          <DeleteConfirm
            title={`Remove ${a.name} from this requirement?`}
            body={`Deletes them from this pipeline, with your notes, contact history and the resume copy${a.forwarded_at ? `, and ${client ?? "the client"} no longer sees their profile` : ""}. ${a.in_pool ? " They stay in your talent pool." : " They aren't in your talent pool, so this is their last copy."} This cannot be undone.`}
            confirmLabel="Remove permanently"
            pending={remove.isPending}
            error={remove.error}
            onConfirm={() => remove.mutate()}
            onCancel={() => setConfirming(false)}
          />
        </div>
      ) : null}
      {/* grid-cols-1 keeps the single phone column inside the screen (an auto column grows to fit). */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <Card>
            <div className="flex items-center gap-4">
              <ScoreRing value={a.score} size={80} label={`Match ${a.score} of 100`} />
              <div>
                <p className="font-display text-headline-sm text-on-surface">Match score</p>
                <p className="text-body-sm text-on-surface-variant">Meets {a.required_met} of {a.required_total} required</p>
              </div>
            </div>
            <div className="mt-4 space-y-3">{subscores.map((s) => <ScoreBar key={s.key} label={s.label} value={s.score!} />)}</div>
          </Card>

          <Card>
            <p className="font-display text-headline-sm text-on-surface">Pipeline</p>
            <p className="mt-1"><Pill tone={STATUS_TONE[a.status] ?? "neutral"}>{pipelineLabel(a.status)}</Pill></p>
            {a.status !== "forwarded" ? (
              <div role="group" aria-label="Set status" className="mt-3 grid grid-cols-2 gap-2">
                {VENDOR_STATUSES.map(([v, label]) => (
                  <Button key={v} size="sm" variant={a.status === v ? "primary" : "secondary"} aria-pressed={a.status === v} onClick={() => update.mutate({ status: v })}>
                    {label}
                  </Button>
                ))}
              </div>
            ) : null}

            <div className="mt-4 border-t border-hairline pt-4">
              <p className="flex items-center gap-1.5 text-label-md font-medium text-on-surface"><ShieldCheck className="size-4 text-primary" aria-hidden /> Candidate's consent</p>
              {a.consent_at ? (
                <p className="mt-1 text-body-sm text-on-surface-variant">
                  Interested and agreed to be put forward, recorded {formatDate(a.consent_at)}{a.consent_note ? `: “${a.consent_note}”` : "."}
                </p>
              ) : (
                <form
                  className="mt-2 space-y-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (consent.checked) record.mutate();
                  }}
                >
                  <label className="flex items-start gap-2 text-body-sm text-on-surface">
                    <input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={consent.checked} onChange={(e) => setConsent({ ...consent, checked: e.target.checked })} />
                    <span>{a.name} is interested and agreed that I put their profile forward{client ? ` to ${client}` : ""}.</span>
                  </label>
                  <Field label="How and when (optional)">
                    {({ id }) => <Input id={id} maxLength={500} placeholder="e.g. Phone call on 2 Dec" value={consent.note} onChange={(e) => setConsent({ ...consent, note: e.target.value })} />}
                  </Field>
                  <Button type="submit" size="sm" variant="secondary" loading={record.isPending} disabledReason={consent.checked ? undefined : "Tick the box once the candidate has agreed."}>
                    Record consent
                  </Button>
                </form>
              )}
            </div>

            <div className="mt-4 border-t border-hairline pt-4">
              {a.forwarded_at ? (
                <>
                  <p className="text-body-sm text-on-surface-variant">Forwarded to {client ?? "the client"} on {formatDate(a.forwarded_at)}.</p>
                  <p className="mt-2"><ClientDecision status={a.client_status} /></p>
                  {a.client_feedback ? <p className="mt-2 rounded-control bg-surface-container-low px-3 py-2 text-body-sm text-on-surface">“{a.client_feedback}”</p> : null}
                </>
              ) : (
                <Button
                  className="w-full"
                  icon={<Send className="size-4" aria-hidden />}
                  loading={forward.isPending}
                  disabledReason={!a.consent_at ? "Record the candidate's consent first." : !client ? "Set the requirement's client first." : undefined}
                  onClick={() => forward.mutate()}
                >
                  <span className="min-w-0 truncate">Forward to {client ?? "client"}</span>
                </Button>
              )}
              {[update, record, forward].map((m, i) => (m.isError ? <p key={i} role="alert" className="mt-2 text-body-sm text-critical-ink"><ApiErrorText error={m.error} /></p> : null))}
            </div>
          </Card>

          <InterviewCard
            key={`${a.interview_at}-${a.interview_round}-${a.interview_note}`}
            value={a}
            pending={saveInterview.isPending}
            error={saveInterview.error}
            onSave={(v) => saveInterview.mutate(v)}
            hint={`Set it here, or ${client ?? "the client"} sets it from their portal.`}
          />

          <Card>
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); saveDetails.mutate(); }}>
              <div>
                <p className="font-display text-headline-sm text-on-surface">Submission details</p>
                <p className="text-body-sm text-on-surface-variant">Sent to {client ?? "the client"} with the profile.</p>
              </div>
              {SUBMISSION_FIELDS.map(([k, label, hint]) => (
                <Field key={k} label={label}>
                  {({ id }) => <Input id={id} maxLength={60} placeholder={hint} value={details[k]} onChange={(e) => setDetails({ ...details, [k]: e.target.value })} />}
                </Field>
              ))}
              <Button type="submit" size="sm" variant="secondary" loading={saveDetails.isPending}>Save details</Button>
              {saveDetails.isError ? <p role="alert" className="text-body-sm text-critical-ink"><ApiErrorText error={saveDetails.error} /></p> : null}
            </form>
          </Card>

          <Card>
            <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); update.mutate({ notes }); }}>
              <Field label="Your notes (only you see these)">
                {({ id }) => <Textarea id={id} rows={4} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} />}
              </Field>
              <Button type="submit" size="sm" variant="secondary" loading={update.isPending}>Save notes</Button>
            </form>
          </Card>
        </aside>
        <div className="min-w-0 space-y-4">
          <ContactHistory applicantId={a.id} />
          <Card>
            <h2 className="font-display text-headline-sm text-on-surface">Requirements, with proof from the resume</h2>
            <Evidence match={a.match} />
          </Card>
          <Card>
            <h2 className="font-display text-headline-sm text-on-surface">Resume at a glance</h2>
            <ResumeGlance resume={a.resume} />
          </Card>
        </div>
      </div>
    </div>
  );
}

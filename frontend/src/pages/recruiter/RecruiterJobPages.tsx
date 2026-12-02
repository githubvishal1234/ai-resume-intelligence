import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Download, ExternalLink, Plus, Trash2, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ApiErrorText } from "@/components/ui/ApiErrorText";
import { Button, ButtonLink, buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DeleteConfirm } from "@/components/ui/DeleteConfirm";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { Pill } from "@/components/ui/Pill";
import { ScoreBar, ScoreRing } from "@/components/ui/Score";
import { EmptyState, ErrorState, PageLoading } from "@/components/ui/States";
import { useSession } from "@/hooks/useSession";
import { cn } from "@/lib/cn";
import { formatDate, PageHeader } from "@/pages/resumes/common";
import {
  APPLICANT_STATUSES,
  applyLink,
  recruiterService,
  type Applicant,
  type ApplicantStatus,
  type RecruiterJob,
} from "@/services/recruiterService";

const STATUS_TONE: Record<string, "brand" | "matched" | "critical" | "neutral" | "info"> = {
  new: "info",
  shortlisted: "brand",
  rejected: "neutral",
  hired: "matched",
};
const statusLabel = (s: string) => APPLICANT_STATUSES.find(([v]) => v === s)?.[1] ?? s;

// ---- jobs list --------------------------------------------------------------------------
export function RecruiterJobsPage() {
  const jobs = useQuery({ queryKey: ["recruiter", "jobs"], queryFn: recruiterService.jobs });
  const header = (
    <PageHeader
      title="Your jobs"
      description="Post a job, share its apply link, and review applicants ranked by how well their resumes back up your requirements."
      actions={<ButtonLink to="/recruiter/jobs/new" variant="primary"><Plus className="size-4" aria-hidden /> Post a job</ButtonLink>}
    />
  );
  if (jobs.isPending) return <div>{header}<PageLoading label="Loading your jobs" /></div>;
  if (jobs.isError) return <div>{header}<ErrorState error={jobs.error} onRetry={() => void jobs.refetch()} /></div>;
  return (
    <div>
      {header}
      {jobs.data.length === 0 ? (
        <EmptyState
          title="No jobs yet"
          description="Paste a job description. You'll get a link to share, and every applicant is scored against it."
          action={<ButtonLink to="/recruiter/jobs/new" variant="primary">Post your first job</ButtonLink>}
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
                      {[j.company, j.location].filter(Boolean).join(" · ")} · posted {formatDate(j.created_at)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill tone={j.status === "open" ? "matched" : "neutral"}>{j.status === "open" ? "Open" : "Closed"}</Pill>
                    <Pill tone="neutral"><Users className="mr-1 inline size-3.5" aria-hidden />{j.applicants} applicants</Pill>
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

// ---- post a job -------------------------------------------------------------------------
export function RecruiterNewJobPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const company = useSession().data?.user.company_name ?? "";
  const [form, setForm] = useState({ title: "", location: "", description: "" });
  const create = useMutation({
    mutationFn: () => recruiterService.createJob({ ...form, company: company || null }),
    onSuccess: (job) => {
      void client.invalidateQueries({ queryKey: ["recruiter", "jobs"] });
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
      <PageHeader title="Post a job" back={{ to: "/recruiter", label: "Your jobs" }} description={`Posted as ${company || "your company"}. The description is read for requirements and skills, and every applicant is scored against them.`} />
      {create.isError ? (
        <Notice tone="critical" title="Could not post the job" className="mb-4"><ApiErrorText error={create.error} /></Notice>
      ) : null}
      <Card>
        <form noValidate onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Job title">
              {({ id }) => <Input id={id} value={form.title} maxLength={200} onChange={(e) => setForm({ ...form, title: e.target.value })} />}
            </Field>
            <Field label="Location (optional)">
              {({ id }) => <Input id={id} value={form.location} maxLength={200} placeholder="e.g. Bengaluru or Remote" onChange={(e) => setForm({ ...form, location: e.target.value })} />}
            </Field>
          </div>
          <Field label="Job description" hint="Include the requirements section: that's what applicants are matched against.">
            {({ id, describedBy }) => (
              <Textarea id={id} rows={14} aria-describedby={describedBy} value={form.description} maxLength={50000} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            )}
          </Field>
          <Button
            type="submit"
            loading={create.isPending}
            disabledReason={!form.title.trim() ? "Add a job title." : tooShort ? "Add the full job description (at least 50 characters)." : undefined}
          >
            Post job
          </Button>
        </form>
      </Card>
    </div>
  );
}

// ---- one job: link, requirements, ranked applicants -----------------------------------
export function RecruiterJobPage() {
  const { jobId = "" } = useParams();
  const navigate = useNavigate();
  const client = useQueryClient();
  const job = useQuery({ queryKey: ["recruiter", "job", jobId], queryFn: () => recruiterService.job(jobId) });
  const [filter, setFilter] = useState<ApplicantStatus | "all">("all");
  const applicants = useQuery({
    queryKey: ["recruiter", "applicants", jobId, filter],
    queryFn: () => recruiterService.applicants(jobId, filter === "all" ? undefined : filter),
  });
  const [confirming, setConfirming] = useState(false);
  const toggle = useMutation({
    mutationFn: (status: "open" | "closed") => recruiterService.updateJob(jobId, { status }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["recruiter"] }),
  });
  const remove = useMutation({
    mutationFn: () => recruiterService.deleteJob(jobId),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["recruiter", "jobs"] });
      navigate("/recruiter", { replace: true });
    },
  });
  if (job.isPending) return <PageLoading label="Loading the job" />;
  if (job.isError) return <ErrorState error={job.error} onRetry={() => void job.refetch()} />;
  const j = job.data;
  const open = j.status === "open";
  return (
    <div>
      <PageHeader
        title={j.title}
        back={{ to: "/recruiter", label: "Your jobs" }}
        description={[j.company, j.location].filter(Boolean).join(" · ")}
        actions={
          <>
            <Pill tone={open ? "matched" : "neutral"}>{open ? "Open" : "Closed"}</Pill>
            <Button variant="secondary" size="sm" loading={toggle.isPending} onClick={() => toggle.mutate(open ? "closed" : "open")}>
              {open ? "Close applications" : "Reopen"}
            </Button>
            <Button variant="ghost" size="sm" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setConfirming(true)}>
              Delete
            </Button>
          </>
        }
      />
      {confirming ? (
        <div className="mb-4">
          <DeleteConfirm
            title="Delete this job?"
            body={`Removes the posting and all ${j.applicants} applicants with their resumes. The apply link stops working. This cannot be undone.`}
            pending={remove.isPending}
            error={remove.error}
            onConfirm={() => remove.mutate()}
            onCancel={() => setConfirming(false)}
          />
        </div>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-labelledby="applicants-title" className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="applicants-title" className="font-display text-headline-sm text-on-surface">
              Applicants <span className="text-on-surface-variant tnum">({j.applicants})</span>
            </h2>
            <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1.5">
              {([["all", "All"], ...APPLICANT_STATUSES] as [ApplicantStatus | "all", string][]).map(([v, label]) => (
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
          </div>
          {applicants.isPending ? (
            <PageLoading label="Loading applicants" />
          ) : applicants.isError ? (
            <ErrorState error={applicants.error} onRetry={() => void applicants.refetch()} />
          ) : applicants.data.length === 0 ? (
            <EmptyState
              icon={<Users aria-hidden />}
              title={filter === "all" ? "No applicants yet" : `No ${statusLabel(filter).toLowerCase()} applicants`}
              description={filter === "all" ? "Share the apply link. Each person who applies shows up here, best match first." : "Change the filter to see others."}
            />
          ) : (
            <ol className="space-y-3">
              {applicants.data.map((a, i) => (
                <li key={a.id}>
                  <Card className="lift">
                    <div className="flex items-start gap-4">
                      <ScoreRing value={a.score} size={56} label={`Match ${a.score} of 100`} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <Link to={`/recruiter/applicants/${a.id}`} className="font-display text-headline-sm text-on-surface hover:text-primary hover:underline">
                            <span className="text-on-surface-variant">#{i + 1}</span> {a.name}
                          </Link>
                          <Pill tone={STATUS_TONE[a.status] ?? "neutral"}>{statusLabel(a.status)}</Pill>
                        </div>
                        <p className="mt-0.5 text-body-sm text-on-surface-variant">
                          {a.email} · applied {formatDate(a.created_at)} · meets <span className="tnum">{a.required_met}</span> of <span className="tnum">{a.required_total}</span> required
                        </p>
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
        </section>
        <aside className="space-y-4">
          <ShareLink job={j} />
          <Card>
            <h2 className="font-display text-headline-sm text-on-surface">What applicants are matched on</h2>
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

function ShareLink({ job }: { job: RecruiterJob }) {
  const [copied, setCopied] = useState(false);
  const link = applyLink(job.apply_token);
  return (
    <Card>
      <h2 className="font-display text-headline-sm text-on-surface">Apply link</h2>
      <p className="mt-1 text-body-sm text-on-surface-variant">
        {job.status === "open" ? "Share it on LinkedIn, Naukri, email or WhatsApp. Anyone with it can apply." : "Applications are closed. Reopen the job to accept new ones."}
      </p>
      <p className="mt-3 break-all rounded-control border border-hairline bg-surface-container-low px-3 py-2 font-mono text-body-sm text-on-surface">{link}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          icon={copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}
        >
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

// ---- one applicant ----------------------------------------------------------------------
type Req = { requirement_id: string; text: string; tier: string; status: string; reason: string; evidence: { label: string; excerpt: string }[] };
type Sub = { key: string; label: string; score: number | null; explanation: string };

export function RecruiterApplicantPage() {
  const { applicantId = "" } = useParams();
  const client = useQueryClient();
  const applicant = useQuery({ queryKey: ["recruiter", "applicant", applicantId], queryFn: () => recruiterService.applicant(applicantId) });
  if (applicant.isPending) return <PageLoading label="Loading the applicant" />;
  if (applicant.isError) return <ErrorState error={applicant.error} onRetry={() => void applicant.refetch()} />;
  const a = applicant.data;
  const refresh = () => void client.invalidateQueries({ queryKey: ["recruiter"] });
  return <ApplicantView applicant={a} onChanged={refresh} />;
}

function ApplicantView({ applicant: a, onChanged }: { applicant: Applicant; onChanged: () => void }) {
  const [notes, setNotes] = useState(a.notes ?? "");
  const update = useMutation({
    mutationFn: (patch: { status?: ApplicantStatus; notes?: string }) => recruiterService.updateApplicant(a.id, patch),
    onSuccess: onChanged,
  });
  const requirements = (a.match.requirements ?? []) as Req[];
  const subscores = ((a.match.subscores ?? []) as Sub[]).filter((s) => s.score != null);
  const resume = a.resume as { summary?: string; skills?: { name: string }[]; experience?: { title: string; company: string; start_date: string; end_date: string; current: boolean }[] };
  return (
    <div>
      <PageHeader
        title={a.name}
        back={{ to: `/recruiter/jobs/${a.job_id}`, label: a.job_title }}
        description={[a.email, a.phone, `applied ${formatDate(a.created_at)}`].filter(Boolean).join(" · ")}
        actions={
          <a href={recruiterService.resumeUrl(a.id)} className={buttonClasses("secondary", "sm")}>
            <Download className="size-4" aria-hidden /> Resume ({a.file_name})
          </a>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <Card>
            <div className="flex items-center gap-4">
              <ScoreRing value={a.score} size={80} label={`Match ${a.score} of 100`} />
              <div>
                <p className="font-display text-headline-sm text-on-surface">Match score</p>
                <p className="text-body-sm text-on-surface-variant">Meets {a.required_met} of {a.required_total} required</p>
              </div>
            </div>
            <div className="mt-4 space-y-3">
              {subscores.map((s) => <ScoreBar key={s.key} label={s.label} value={s.score!} />)}
            </div>
          </Card>
          <Card>
            <p className="font-display text-headline-sm text-on-surface">Status</p>
            <div role="group" aria-label="Applicant status" className="mt-3 grid grid-cols-2 gap-2">
              {APPLICANT_STATUSES.map(([v, label]) => (
                <Button key={v} size="sm" variant={a.status === v ? "primary" : "secondary"} aria-pressed={a.status === v} onClick={() => update.mutate({ status: v })}>
                  {label}
                </Button>
              ))}
            </div>
            <form
              className="mt-4 space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                update.mutate({ notes });
              }}
            >
              <Field label="Your notes">
                {({ id }) => <Textarea id={id} rows={4} maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} />}
              </Field>
              <Button type="submit" size="sm" variant="secondary" loading={update.isPending}>Save notes</Button>
              {update.isError ? <p role="alert" className="text-body-sm text-critical-ink"><ApiErrorText error={update.error} /></p> : null}
            </form>
          </Card>
        </aside>
        <div className="min-w-0 space-y-4">
          <Card>
            <h2 className="font-display text-headline-sm text-on-surface">Requirements, with proof from the resume</h2>
            <ul className="mt-3 divide-y divide-hairline">
              {requirements.map((r) => (
                <li key={r.requirement_id} className="py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-body-md text-on-surface">{r.text}</p>
                    <span className="flex gap-1.5">
                      <Pill tone="neutral">{r.tier === "required" ? "Required" : r.tier === "preferred" ? "Preferred" : "Nice to have"}</Pill>
                      <Pill tone={r.status === "strong" ? "matched" : r.status === "partial" ? "missing" : "critical"}>
                        {r.status === "strong" ? "Met" : r.status === "partial" ? "Partly" : "Not shown"}
                      </Pill>
                    </span>
                  </div>
                  <p className="mt-0.5 text-body-sm text-on-surface-variant">{r.reason}</p>
                  {r.evidence.slice(0, 2).map((ev, i) => (
                    <p key={i} className="mt-1.5 rounded-control bg-surface-container-low px-3 py-1.5 text-body-sm text-on-surface">
                      <span className="text-on-surface-variant">{ev.label}: </span>“{ev.excerpt}”
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <h2 className="font-display text-headline-sm text-on-surface">Resume at a glance</h2>
            {resume.summary ? <p className="mt-2 text-body-md text-on-surface">{resume.summary}</p> : null}
            {resume.experience?.length ? (
              <ul className="mt-3 space-y-1">
                {resume.experience.map((e, i) => (
                  <li key={i} className="text-body-md text-on-surface">
                    <span className="font-medium">{e.title}</span>{e.company ? ` · ${e.company}` : ""}
                    <span className="text-body-sm text-on-surface-variant"> · {e.start_date || "?"} – {e.current ? "Present" : e.end_date || "?"}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {resume.skills?.length ? (
              <div className="mt-3 flex flex-wrap gap-1.5">{resume.skills.map((s) => <Pill key={s.name} tone="neutral">{s.name}</Pill>)}</div>
            ) : null}
            <p className="mt-3 text-body-sm text-on-surface-variant">Read from the uploaded file. Download the resume for the full document.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}

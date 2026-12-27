import { Check, Copy, Download, ExternalLink, FileSignature, Plus, Sparkles, Trash2 } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ApiErrorText } from "@/components/ui/ApiErrorText";
import { Button, ButtonLink, buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { ErrorState, PageLoading } from "@/components/ui/States";
import { PAGE } from "@/constants/pages";
import { useApplyAnswers, useSaveApplyAnswers } from "@/hooks/useAccount";
import { useApplicationList, useCreateApplication } from "@/hooks/useApplications";
import { useCreateLetter, useJobLetters } from "@/hooks/useCoverLetters";
import { useCreateJob, useJob } from "@/hooks/useJobs";
import { useResumeList } from "@/hooks/useResumes";
import { useStartTailoring, useTailoringList } from "@/hooks/useTailoring";
import { cn } from "@/lib/cn";
import { StatusPill } from "@/pages/applications/status";
import { PageHeader } from "@/pages/resumes/common";
import type { ApplyAnswer } from "@/services/accountService";
import { apiUrl } from "@/services/apiClient";
import type { JobDetail } from "@/services/jobService";

/** Suggested labels when the user has saved no answers yet; they fill in the values. */
const SUGGESTED = [
  "Notice period",
  "Current CTC",
  "Expected CTC",
  "Total experience",
  "Work authorisation",
  "Willing to relocate",
  "LinkedIn",
  "GitHub or portfolio",
];

/** A calendar date as YYYY-MM-DD in the user's own time zone, `days` from today. */
function day(days = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Only http(s) links are offered as "open the posting". */
function safeUrl(url: string | null | undefined): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null;
}

function Step({ n, title, done, optional, children }: { n: number; title: string; done: boolean; optional?: boolean; children: ReactNode }) {
  return (
    <li>
      <Card>
        <div className="flex items-start gap-4">
          <span
            className={cn(
              "tnum mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border text-label-md font-semibold",
              done ? "border-success bg-success text-surface-container-lowest" : "border-hairline-strong text-on-surface-variant",
            )}
          >
            {done ? <Check className="size-4" aria-hidden /> : n}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-headline-sm text-on-surface">
              {title}
              {optional ? <span className="ml-2 text-label-md font-normal text-on-surface-variant">optional</span> : null}
              {done ? <span className="sr-only"> (done)</span> : null}
            </h2>
            <div className="mt-2 space-y-3 text-body-md text-on-surface-variant">{children}</div>
          </div>
        </div>
      </Card>
    </li>
  );
}

/**
 * Apply Assist: everything for one application in one place. The app prepares (saved job,
 * tailored resume, cover letter, reusable answers) and records it; the user reviews and submits
 * on the employer's site themselves. Nothing is sent to any job site by the app.
 */
export function ApplyAssistPage() {
  const [params, setParams] = useSearchParams();
  const jobId = params.get("job");
  return (
    <div className="max-w-3xl">
      <PageHeader
        title={PAGE.apply}
        description="Everything for one application, step by step. The app prepares it; you review and submit it on the employer's site."
        back={jobId ? { to: `/jobs/${jobId}`, label: "Job" } : undefined}
      />
      {jobId ? (
        <Steps jobId={jobId} preferredResume={params.get("resume")} postingUrl={safeUrl(params.get("url"))} />
      ) : (
        <ol className="space-y-4">
          <NewJob params={params} onSaved={(id) => setParams((p) => { p.set("job", id); return p; }, { replace: true })} />
        </ol>
      )}
    </div>
  );
}

/** Step 1 when the job isn't saved yet: the full posting text, pasted by the user. */
function NewJob({ params, onSaved }: { params: URLSearchParams; onSaved: (id: string) => void }) {
  const create = useCreateJob();
  const [title, setTitle] = useState(params.get("title") ?? "");
  const [company, setCompany] = useState(params.get("company") ?? "");
  const [location, setLocation] = useState(params.get("location") ?? "");
  const [text, setText] = useState("");
  const url = safeUrl(params.get("url"));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate(
      { text, meta: { title: title.trim() || undefined, company: company.trim() || undefined, location: location.trim() || undefined, source_url: url ?? undefined } },
      { onSuccess: (job) => onSaved(job.id) },
    );
  };
  return (
    <Step n={1} title="Save the job" done={false}>
      <p>
        Paste the job's full description, so your resume can be matched and tailored to it.
        {url ? (
          <>
            {" "}
            <a href={url} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">
              Open the posting <ExternalLink className="inline size-3.5" aria-hidden />
            </a>{" "}
            and copy it from there: job listings only carry a summary.
          </>
        ) : null}
      </p>
      <form onSubmit={submit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Job title">{({ id }) => <Input id={id} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />}</Field>
          <Field label="Company">{({ id }) => <Input id={id} value={company} maxLength={200} onChange={(e) => setCompany(e.target.value)} />}</Field>
          <Field label="Location">{({ id }) => <Input id={id} value={location} maxLength={200} onChange={(e) => setLocation(e.target.value)} />}</Field>
        </div>
        <Field label="Full job description" hint="At least a few lines: requirements, responsibilities and skills.">
          {({ id, describedBy }) => (
            <Textarea id={id} aria-describedby={describedBy} value={text} onChange={(e) => setText(e.target.value)} className="min-h-48" />
          )}
        </Field>
        {create.isError ? (
          <Notice tone="critical" title="Couldn't save the job">
            <ApiErrorText error={create.error} />
          </Notice>
        ) : null}
        <Button type="submit" loading={create.isPending} disabledReason={text.trim().length < 60 ? "Paste the job description first." : undefined}>
          Save job and continue
        </Button>
      </form>
    </Step>
  );
}

function Steps({ jobId, preferredResume, postingUrl }: { jobId: string; preferredResume: string | null; postingUrl: string | null }) {
  const job = useJob(jobId);
  const resumes = useResumeList();
  const sessions = useTailoringList();
  if (job.isPending || resumes.isPending || sessions.isPending) return <PageLoading label="Loading" />;
  if (job.isError) return <ErrorState error={job.error} onRetry={() => void job.refetch()} />;
  if (resumes.isError) return <ErrorState error={resumes.error} onRetry={() => void resumes.refetch()} />;

  const j = job.data;
  const active = resumes.data.filter((r) => r.status === "active");
  const master = active.find((r) => r.kind === "master") ?? null;
  const mine = (sessions.data ?? []).filter((s) => s.job_id === j.id);
  const finished = mine.find((s) => s.status === "finalized" && s.result_resume_id);
  const draft = mine.find((s) => s.status === "draft");
  // The resume sent: the copy tailored for this job, else the one the user came from, else the master.
  const chosen =
    active.find((r) => r.id === finished?.result_resume_id) ?? active.find((r) => r.id === preferredResume) ?? master;
  const posting = safeUrl(j.source_url) ?? postingUrl;

  if (!chosen) {
    return (
      <Notice tone="warning" title="Add a resume first" action={<ButtonLink to="/resumes/new" variant="primary">Build my resume</ButtonLink>}>
        Every application starts from your master resume.
      </Notice>
    );
  }
  return (
    <ol className="space-y-4">
      <Step n={1} title="Save the job" done>
        <p>
          <Link to={`/jobs/${j.id}`} className="font-semibold text-on-surface hover:text-primary hover:underline">
            {j.title}
          </Link>
          {j.company ? ` · ${j.company}` : ""}
          {j.location ? ` · ${j.location}` : ""}
          {" · "}
          <Link to={`/jobs/${j.id}/match`} className="font-semibold text-primary hover:underline">See your match</Link>
        </p>
      </Step>
      <TailorStep job={j} finished={Boolean(finished)} draftId={draft?.id ?? null} chosen={chosen} />
      <LetterStep job={j} resumeId={chosen.id} />
      <AnswersStep />
      <Step n={5} title="Apply on the employer's site" done={false}>
        <p>Download your files, open the posting, fill in the form with your answers above, and submit it yourself.</p>
        <div className="flex flex-wrap gap-2">
          <a href={apiUrl(`/resumes/${chosen.id}/export.pdf`)} className={buttonClasses("secondary", "sm")}>
            <Download className="size-4" aria-hidden /> Resume PDF
          </a>
          <LetterDownload jobId={j.id} />
          {posting ? (
            <a href={posting} target="_blank" rel="noopener noreferrer" className={buttonClasses("primary", "sm")}>
              Open the posting <ExternalLink className="size-4" aria-hidden />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : (
            <span className="self-center text-body-sm">No link saved for this job: apply where you found it.</span>
          )}
        </div>
      </Step>
      <TrackStep job={j} resume={chosen} posting={posting} />
    </ol>
  );
}

function TailorStep({ job, finished, draftId, chosen }: { job: JobDetail; finished: boolean; draftId: string | null; chosen: { id: string; title: string; kind: string } }) {
  const start = useStartTailoring();
  const navigate = useNavigate();
  const back = encodeURIComponent(`/apply?job=${job.id}`);
  return (
    <Step n={2} title="Tailor your resume to this job" done={finished}>
      {finished ? (
        <p>
          Ready: <Link to={`/resumes/${chosen.id}`} className="font-semibold text-primary hover:underline">{chosen.title}</Link>. Your master resume is unchanged.
        </p>
      ) : (
        <>
          <p>
            Every suggested change is checked against your master resume, so nothing is invented. Until then, this page uses{" "}
            <Link to={`/resumes/${chosen.id}`} className="font-semibold text-on-surface hover:underline">{chosen.title}</Link>.
          </p>
          {start.isError ? (
            <Notice tone="critical" title="Couldn't start tailoring">
              <ApiErrorText error={start.error} />
            </Notice>
          ) : null}
          {draftId ? (
            <ButtonLink to={`/tailor/${draftId}?next=${back}`} variant="primary" size="sm">
              <Sparkles className="size-4" aria-hidden /> Continue tailoring
            </ButtonLink>
          ) : (
            <Button
              size="sm"
              loading={start.isPending}
              icon={<Sparkles className="size-4" aria-hidden />}
              onClick={() => start.mutate(job.id, { onSuccess: (s) => navigate(`/tailor/${s.id}?next=${back}`) })}
            >
              Tailor my resume
            </Button>
          )}
        </>
      )}
    </Step>
  );
}

function LetterStep({ job, resumeId }: { job: JobDetail; resumeId: string }) {
  const letters = useJobLetters(job.id);
  const create = useCreateLetter();
  const letter = letters.data?.[0];
  return (
    <Step n={3} title="Cover letter" done={Boolean(letter)} optional>
      {letter ? (
        <p>
          Ready: <Link to={`/cover-letters/${letter.id}`} className="font-semibold text-primary hover:underline">{letter.title}</Link>. Open it to edit before you send it.
        </p>
      ) : (
        <>
          <p>A draft from your resume's own lines, aimed at what this job asks for.</p>
          {create.isError ? (
            <Notice tone="critical" title="Couldn't draft the letter">
              <ApiErrorText error={create.error} />
            </Notice>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            loading={create.isPending || letters.isPending}
            icon={<FileSignature className="size-4" aria-hidden />}
            onClick={() => create.mutate({ resume_id: resumeId, job_id: job.id })}
          >
            Draft a cover letter
          </Button>
        </>
      )}
    </Step>
  );
}

function LetterDownload({ jobId }: { jobId: string }) {
  const letter = useJobLetters(jobId).data?.[0];
  if (!letter) return null;
  return (
    <a href={apiUrl(`/cover-letters/${letter.id}/export.pdf`)} className={buttonClasses("secondary", "sm")}>
      <Download className="size-4" aria-hidden /> Cover letter PDF
    </a>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`Copy ${label}`}
      onClick={() =>
        void navigator.clipboard.writeText(value).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        })
      }
      icon={copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
    >
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

/** Answers reused on every application form, saved to the account. */
function AnswersStep() {
  const answers = useApplyAnswers();
  const save = useSaveApplyAnswers();
  const [rows, setRows] = useState<ApplyAnswer[] | null>(null);
  const saved = answers.data ?? [];
  const editing = rows !== null;
  const startEditing = () =>
    setRows([...saved, ...SUGGESTED.filter((l) => !saved.some((a) => a.label === l)).map((label) => ({ label, value: "" }))]);

  return (
    <Step n={4} title="Your answers for application forms" done={saved.length > 0}>
      {answers.isError ? <ErrorState error={answers.error} onRetry={() => void answers.refetch()} /> : null}
      {!editing ? (
        <>
          {saved.length ? (
            <dl className="divide-y divide-hairline rounded-control border border-hairline">
              {saved.map((a) => (
                <div key={a.label} className="flex items-center justify-between gap-3 px-3 py-2">
                  <div className="min-w-0">
                    <dt className="text-label-md text-on-surface-variant">{a.label}</dt>
                    <dd className="break-words text-body-md text-on-surface">{a.value}</dd>
                  </div>
                  <CopyButton value={a.value} label={a.label} />
                </div>
              ))}
            </dl>
          ) : (
            <p>Write the answers forms ask for every time (notice period, expected CTC, links) once, then copy them into each form.</p>
          )}
          <Button variant="secondary" size="sm" onClick={startEditing} disabledReason={answers.isPending ? "Loading…" : undefined}>
            {saved.length ? "Edit answers" : "Add my answers"}
          </Button>
        </>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(rows.filter((r) => r.label.trim()), { onSuccess: () => setRows(null) });
          }}
        >
          {rows.map((r, i) => (
            <div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)_auto] sm:items-end">
              <Field label={`Question ${i + 1}`}>
                {({ id }) => <Input id={id} value={r.label} maxLength={120} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))} />}
              </Field>
              <Field label={`Answer ${i + 1}`}>
                {({ id }) => <Input id={id} value={r.value} maxLength={2000} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, value: e.target.value } : x)))} />}
              </Field>
              <Button variant="ghost" size="sm" aria-label={`Remove question ${i + 1}`} icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setRows(rows.filter((_, k) => k !== i))} />
            </div>
          ))}
          <p className="text-body-sm">Answers left blank are not saved.</p>
          {save.isError ? (
            <Notice tone="critical" title="Couldn't save your answers">
              <ApiErrorText error={save.error} />
            </Notice>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" loading={save.isPending}>Save answers</Button>
            <Button variant="secondary" size="sm" icon={<Plus className="size-4" aria-hidden />} disabledReason={rows.length >= 30 ? "Up to 30 answers." : undefined} onClick={() => setRows([...rows, { label: "", value: "" }])}>
              Add a question
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setRows(null)}>Cancel</Button>
          </div>
        </form>
      )}
    </Step>
  );
}

function TrackStep({ job, resume, posting }: { job: JobDetail; resume: { id: string; current_version: number }; posting: string | null }) {
  const list = useApplicationList();
  const create = useCreateApplication();
  const [company, setCompany] = useState(job.company ?? "");
  const existing = list.data?.find((a) => a.job_id === job.id);
  return (
    <Step n={6} title="Track it" done={Boolean(existing)}>
      {existing ? (
        <p className="flex flex-wrap items-center gap-2">
          <Link to={`/applications/${existing.id}`} className="font-semibold text-primary hover:underline">Your application</Link>
          <StatusPill status={existing.status} />
        </p>
      ) : (
        <>
          <p>Once you've submitted it, record it: the exact resume version you sent, today's date and a follow-up reminder in 7 days.</p>
          {job.company ? null : (
            <Field label="Company">{({ id }) => <Input id={id} value={company} maxLength={200} onChange={(e) => setCompany(e.target.value)} />}</Field>
          )}
          {create.isError ? (
            <Notice tone="critical" title="Couldn't record the application">
              <ApiErrorText error={create.error} />
            </Notice>
          ) : null}
          <Button
            size="sm"
            loading={create.isPending || list.isPending}
            disabledReason={company.trim() ? undefined : "Add the company name."}
            onClick={() =>
              create.mutate({
                company: company.trim(),
                role: job.title,
                url: posting ?? "",
                job_id: job.id,
                resume_id: resume.id,
                resume_version: resume.current_version,
                status: "applied",
                applied_on: day(),
                follow_up_on: day(7),
                notes: `Applied with ${PAGE.apply}.`,
              })
            }
          >
            I've applied — track it
          </Button>
        </>
      )}
    </Step>
  );
}

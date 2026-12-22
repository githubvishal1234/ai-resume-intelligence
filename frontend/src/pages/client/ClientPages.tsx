import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Briefcase, CheckCircle2, ClipboardCheck, Download, Eye, Plus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, Navigate, Outlet, ScrollRestoration, useLocation, useNavigate, useParams } from "react-router-dom";
import { z } from "zod";
import { AccountMenu } from "@/components/layout/AccountMenu";
import { BrandMark } from "@/components/layout/BrandMark";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { ApiErrorText } from "@/components/ui/ApiErrorText";
import { Button, ButtonLink, buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { Pill, type PillTone } from "@/components/ui/Pill";
import { ScoreRing } from "@/components/ui/Score";
import { EmptyState, ErrorState, PageLoading } from "@/components/ui/States";
import { useAuthOptions, useLogin, useLogout, useRegisterClient, useSession } from "@/hooks/useSession";
import { cn } from "@/lib/cn";
import { applyServerErrors } from "@/lib/formErrors";
import { PASSWORD_MIN } from "@/pages/auth/RegisterPage";
import { DetailPills, DetailsFields, detailsBody, detailsForm, InterviewCard, interviewLine } from "@/pages/recruiter/AgencyParts";
import { Evidence, ResumeGlance } from "@/pages/recruiter/RecruiterJobPages";
import { formatDate, PageHeader } from "@/pages/resumes/common";
import {
  clientService,
  DECISIONS,
  decisionLabel,
  SUBMISSION_FIELDS,
  type ClientCandidate,
  type ClientCandidateDetail,
} from "@/services/recruiterService";

const DECISION_TONE: Record<string, PillTone> = { pending: "info", interview: "brand", selected: "matched", rejected: "neutral" };

// ---- sign-in and joining ----------------------------------------------------------------
/** The client company portal's own sign-in pages: separate from job seekers and vendors. */
export function ClientAuthLayout() {
  const session = useSession();
  const { pathname } = useLocation();
  if (session.isPending) return <div className="p-6"><PageLoading label="Loading" /></div>;
  // A reset link works whether or not this browser is signed in.
  if (session.data?.user.account_type === "client" && pathname !== "/client/reset-password") return <Navigate to="/client" replace />;
  return (
    <div className="grid min-h-dvh bg-surface lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col px-4 py-8 sm:px-10">
        <div className="flex items-center gap-2">
          <BrandMark />
          <span className="rounded-full bg-primary-fixed px-2.5 py-0.5 text-label-sm font-semibold text-on-primary-fixed">for Employers</span>
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <main className="w-full max-w-md animate-rise">
            <Outlet />
          </main>
        </div>
      </div>
      <aside aria-label="What employers get" className="hidden bg-ink-deep lg:block">
        <div className="flex h-full flex-col justify-end gap-8 p-12 xl:p-16">
          <p className="max-w-lg font-display text-display-lg text-on-ink">Shortlists your recruiter can back up.</p>
          <ul className="max-w-lg space-y-5">
            {[
              { icon: Eye, title: "Only candidates who said yes", body: "Every profile was forwarded with the candidate's agreement." },
              { icon: ClipboardCheck, title: "Proof against your requirements", body: "See which lines of each resume meet each requirement in your job description." },
              { icon: CheckCircle2, title: "Decide in one click", body: "Mark interview, selected or rejected, and your recruiter sees it at once." },
            ].map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-on-ink/10 ring-1 ring-on-ink/20"><Icon className="size-5 text-on-ink" aria-hidden /></span>
                <div>
                  <p className="font-semibold text-on-ink">{title}</p>
                  <p className="mt-0.5 text-body-md text-on-ink-muted">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}

const loginSchema = z.object({
  email: z.string().trim().min(1, "Enter your email.").email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password.").max(128, "Password is too long."),
});

export function ClientLoginPage() {
  const login = useLogin();
  const canReset = useAuthOptions().data?.password_reset === true;
  const logout = useLogout();
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema), defaultValues: { email: "", password: "" } });
  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const session = await login.mutateAsync(values);
      if (session.user.account_type !== "client") {
        await logout.mutateAsync();
        setFormError("This isn't an employer account. Recruiters and job seekers have their own sign-in.");
        return;
      }
      navigate("/client", { replace: true });
    } catch (error) {
      setFormError(applyServerErrors(error, ["email", "password"], setError));
    }
  });
  return (
    <>
      <h1 className="font-display text-headline-lg text-on-surface">Employer sign-in</h1>
      <p className="mt-1 text-body-md text-on-surface-variant">Review the candidates your recruiter forwarded.</p>
      {formError ? <Notice tone="critical" title="Could not sign in" className="mt-5">{formError}</Notice> : null}
      <form noValidate onSubmit={onSubmit} className="mt-6 space-y-4">
        <Field label="Work email" error={errors.email?.message}>
          {({ id, describedBy, invalid }) => <Input id={id} type="email" autoComplete="email" aria-describedby={describedBy} invalid={invalid} {...register("email")} />}
        </Field>
        <Field label="Password" error={errors.password?.message}>
          {({ id, describedBy, invalid }) => <Input id={id} type="password" autoComplete="current-password" aria-describedby={describedBy} invalid={invalid} {...register("password")} />}
        </Field>
        {canReset ? (
          <p className="-mt-2 text-right text-body-sm">
            <Link to="/client/forgot-password" className="font-medium text-primary hover:underline">Forgot your password?</Link>
          </p>
        ) : null}
        <Button type="submit" className="w-full" loading={login.isPending || logout.isPending}>Sign in</Button>
      </form>
      <p className="mt-6 text-center text-body-md text-on-surface-variant">New here? Ask your recruiter for your company's invite link.</p>
    </>
  );
}

const joinSchema = z
  .object({
    display_name: z.string().trim().min(1, "Enter your name.").max(120, "Name is too long."),
    email: z.string().trim().min(1, "Enter your email.").email("Enter a valid email address."),
    password: z.string().min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`).max(128, "Password is too long."),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match." });

/** /client/join/<token>: a client company's staff member creates their account from the invite. */
export function ClientJoinPage() {
  const { token = "" } = useParams();
  const invite = useQuery({ queryKey: ["client-invite", token], queryFn: () => clientService.invite(token), retry: false });
  const join = useRegisterClient();
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, setError, formState: { errors } } = useForm<z.infer<typeof joinSchema>>({
    resolver: zodResolver(joinSchema),
    defaultValues: { display_name: "", email: "", password: "", confirm: "" },
  });
  const onSubmit = handleSubmit(async ({ confirm: _c, ...values }) => {
    setFormError(null);
    try {
      await join.mutateAsync({ ...values, invite_token: token });
      navigate("/client", { replace: true });
    } catch (error) {
      setFormError(applyServerErrors(error, ["display_name", "email", "password"], setError));
    }
  });
  if (invite.isPending) return <PageLoading label="Checking your invite" />;
  if (invite.isError) return <EmptyState title="This invite link isn't valid" description="It may have been replaced. Ask your recruiter for the current link." />;
  const fields = [
    { name: "display_name", label: "Your name", type: "text", auto: "name" },
    { name: "email", label: "Work email", type: "email", auto: "email" },
    { name: "password", label: "Password", type: "password", auto: "new-password" },
    { name: "confirm", label: "Confirm password", type: "password", auto: "new-password" },
  ] as const;
  return (
    <>
      <h1 className="font-display text-headline-lg text-on-surface">Join as {invite.data.client_name}</h1>
      <p className="mt-1 text-body-md text-on-surface-variant">
        {invite.data.vendor_company ?? "Your recruiter"} invited your team to review the candidates they forward for your roles.
      </p>
      {formError ? <Notice tone="critical" title="Could not create the account" className="mt-5">{formError}</Notice> : null}
      <form noValidate onSubmit={onSubmit} className="mt-6 space-y-4">
        {fields.map((f) => (
          <Field key={f.name} label={f.label} hint={f.name === "password" ? `At least ${PASSWORD_MIN} characters.` : undefined} error={errors[f.name]?.message}>
            {({ id, describedBy, invalid }) => <Input id={id} type={f.type} autoComplete={f.auto} aria-describedby={describedBy} invalid={invalid} {...register(f.name)} />}
          </Field>
        ))}
        <Button type="submit" className="w-full" loading={join.isPending}>Create account</Button>
      </form>
    </>
  );
}

// ---- the portal -------------------------------------------------------------------------
export function ClientShell() {
  const session = useSession();
  const { pathname } = useLocation();
  if (session.isPending) return <div className="p-6"><PageLoading label="Checking your session" /></div>;
  if (!session.data) return <Navigate to="/client/login" replace />;
  const user = session.data.user;
  if (user.account_type !== "client") {
    return (
      <div className="mx-auto max-w-xl p-6 pt-16">
        <EmptyState
          title="This area is for employers"
          description="Employers join through their recruiter's invite link."
          action={<ButtonLink to={user.account_type === "recruiter" ? "/recruiter" : "/"} variant="primary">Go to my portal</ButtonLink>}
        />
      </div>
    );
  }
  return (
    <div className="min-h-dvh bg-surface">
      <header className="sticky top-0 z-10 border-b border-hairline bg-surface/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1180px] items-center gap-4 px-4 sm:px-6">
          <Link to="/client" className="flex shrink-0 items-center gap-2">
            <BrandMark />
            <span className="hidden whitespace-nowrap rounded-full bg-primary-fixed px-2.5 py-0.5 text-label-sm font-semibold text-on-primary-fixed sm:inline">for Employers</span>
          </Link>
          {/* On phones the brand leads home, so this link waits for room. */}
          <Link
            to="/client"
            aria-current={pathname.startsWith("/client/settings") ? undefined : "page"}
            className={cn(
              "ml-2 hidden items-center gap-1.5 whitespace-nowrap rounded-control px-2.5 py-1.5 text-body-md sm:inline-flex",
              pathname.startsWith("/client/settings") ? "text-on-surface-variant hover:bg-surface-container-low" : "bg-primary-fixed font-medium text-on-primary-fixed",
            )}
          >
            <Briefcase className="size-4" aria-hidden /> Our roles
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <AccountMenu user={{ display_name: user.display_name, email: user.email }} settingsTo="/client/settings" />
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-[1180px] px-4 pb-16 pt-6 sm:px-6 lg:pt-8">
        <Outlet />
        <ScrollRestoration />
      </main>
    </div>
  );
}

export function ClientJobsPage() {
  const jobs = useQuery({ queryKey: ["client", "jobs"], queryFn: clientService.jobs });
  const add = <ButtonLink to="/client/jobs/new" variant="primary"><Plus className="size-4" aria-hidden /> Add a role</ButtonLink>;
  const header = <PageHeader title="Our roles" description="The roles your recruiter is filling, and the candidates they've forwarded for each." actions={add} />;
  if (jobs.isPending) return <div>{header}<PageLoading label="Loading your roles" /></div>;
  if (jobs.isError) return <div>{header}<ErrorState error={jobs.error} onRetry={() => void jobs.refetch()} /></div>;
  return (
    <div>
      {header}
      {jobs.data.length === 0 ? (
        <EmptyState title="No roles yet" description="Add a role with its job description, or wait for your recruiter to add one." action={add} />
      ) : (
        <ul className="space-y-3">
          {jobs.data.map((j) => (
            <li key={j.id}>
              <Card className="lift">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <Link to={`/client/jobs/${j.id}`} className="font-display text-headline-sm text-on-surface hover:text-primary hover:underline">{j.title}</Link>
                    <p className="mt-1 text-body-md text-on-surface-variant">{[j.location, j.vendor_company ? `via ${j.vendor_company}` : null].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <DetailPills openings={j.openings} deadline={j.deadline} />
                    <Pill tone="neutral">{j.forwarded} forwarded</Pill>
                    {j.forwarded - j.decided > 0 ? <Pill tone="info">{j.forwarded - j.decided} awaiting you</Pill> : null}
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

/** The client hands its recruiter a new role: it goes straight to the recruiter, already matched. */
export function ClientNewJobPage() {
  const navigate = useNavigate();
  const query = useQueryClient();
  const [form, setForm] = useState({ title: "", location: "", description: "" });
  const [details, setDetails] = useState(detailsForm());
  const add = useMutation({
    mutationFn: () => clientService.addJob({ title: form.title.trim(), location: form.location.trim() || null, description: form.description.trim(), ...detailsBody(details) }),
    onSuccess: (job) => {
      void query.invalidateQueries({ queryKey: ["client"] });
      navigate(`/client/jobs/${job.id}`, { replace: true });
    },
  });
  const short = form.description.trim().length < 50;
  return (
    <div className="max-w-3xl">
      <PageHeader title="Add a role" back={{ to: "/client", label: "Our roles" }} description="Paste the job description. Your recruiter gets it at once and starts matching candidates to it." />
      <Card>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
          <Field label="Job title">
            {({ id }) => <Input id={id} required maxLength={200} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />}
          </Field>
          <Field label="Location (optional)">
            {({ id }) => <Input id={id} maxLength={200} placeholder="e.g. Pune, hybrid" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />}
          </Field>
          <DetailsFields value={details} onChange={setDetails} priority={false} />
          <Field label="Job description" hint="At least 50 characters: requirements, skills and experience.">
            {({ id, describedBy }) => <Textarea id={id} aria-describedby={describedBy} rows={12} maxLength={50000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />}
          </Field>
          {add.isError ? <p role="alert" className="text-body-sm text-critical-ink"><ApiErrorText error={add.error} /></p> : null}
          <Button type="submit" loading={add.isPending} disabledReason={!form.title.trim() ? "Enter the job title." : short ? "Paste the full job description." : undefined}>
            Send to my recruiter
          </Button>
        </form>
      </Card>
    </div>
  );
}

/** Current CTC, expected CTC and notice period, as the recruiter recorded them. */
function SubmissionDetails({ c, className }: { c: ClientCandidate; className?: string }) {
  const shown = SUBMISSION_FIELDS.filter(([k]) => c[k]);
  if (!shown.length) return null;
  return (
    <dl className={cn("flex flex-wrap gap-x-5 gap-y-1 text-body-sm", className)}>
      {shown.map(([k, label]) => (
        <div key={k} className="flex gap-1.5">
          <dt className="text-on-surface-variant">{label}</dt>
          <dd className="font-medium text-on-surface">{c[k]}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ClientJobPage() {
  const { jobId = "" } = useParams();
  const job = useQuery({ queryKey: ["client", "job", jobId], queryFn: () => clientService.job(jobId) });
  const people = useQuery({ queryKey: ["client", "candidates", jobId], queryFn: () => clientService.candidates(jobId) });
  if (job.isPending) return <PageLoading label="Loading the role" />;
  if (job.isError) return <ErrorState error={job.error} onRetry={() => void job.refetch()} />;
  const j = job.data;
  return (
    <div>
      <PageHeader title={j.title} back={{ to: "/client", label: "Our roles" }} description={[j.location, j.vendor_company ? `Candidates forwarded by ${j.vendor_company}` : null].filter(Boolean).join(" · ")} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section aria-labelledby="forwarded-title" className="min-w-0 space-y-3">
          <h2 id="forwarded-title" className="font-display text-headline-sm text-on-surface">Forwarded candidates <span className="text-on-surface-variant tnum">({j.forwarded})</span></h2>
          {people.isPending ? (
            <PageLoading label="Loading candidates" />
          ) : people.isError ? (
            <ErrorState error={people.error} onRetry={() => void people.refetch()} />
          ) : people.data.length === 0 ? (
            <EmptyState title="No candidates forwarded yet" description="Your recruiter forwards candidates here once they've agreed to be put forward." />
          ) : (
            <ol className="space-y-3">
              {people.data.map((p) => (
                <li key={p.id}>
                  <Card className="lift">
                    <div className="flex items-start gap-4">
                      <ScoreRing value={p.score} size={56} label={`Match ${p.score} of 100`} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <Link to={`/client/candidates/${p.id}`} className="font-display text-headline-sm text-on-surface hover:text-primary hover:underline">{p.name}</Link>
                          <Pill tone={DECISION_TONE[p.client_status] ?? "neutral"}>{p.client_status === "pending" ? "Awaiting your decision" : decisionLabel(p.client_status)}</Pill>
                        </div>
                        <p className="mt-0.5 text-body-sm text-on-surface-variant">Forwarded {formatDate(p.forwarded_at)} · meets {p.required_met} of {p.required_total} required</p>
                        <SubmissionDetails c={p} className="mt-1.5" />
                        {interviewLine(p) ? <p className="mt-1 text-body-sm font-medium text-on-surface">Interview: {interviewLine(p)}</p> : null}
                        {p.missing_skills.length ? (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span className="text-body-sm text-on-surface-variant">Missing</span>
                            {p.missing_skills.map((s) => <Pill key={s} tone="missing">{s}</Pill>)}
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
        <aside>
          <Card>
            <h2 className="font-display text-headline-sm text-on-surface">Your requirements</h2>
            <ul className="mt-3 space-y-2">
              {j.requirements.map((r, i) => (
                <li key={i} className="text-body-md text-on-surface">
                  <Pill tone="neutral" className="mr-1.5">{r.tier === "required" ? "Required" : r.tier === "preferred" ? "Preferred" : "Nice to have"}</Pill>{r.text}
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  );
}

export function ClientCandidatePage() {
  const { candidateId = "" } = useParams();
  const candidate = useQuery({ queryKey: ["client", "candidate", candidateId], queryFn: () => clientService.candidate(candidateId) });
  if (candidate.isPending) return <PageLoading label="Loading the candidate" />;
  if (candidate.isError) return <ErrorState error={candidate.error} onRetry={() => void candidate.refetch()} />;
  return <CandidateView key={candidate.data.id} candidate={candidate.data} />;
}

function CandidateView({ candidate: c }: { candidate: ClientCandidateDetail }) {
  const query = useQueryClient();
  const [feedback, setFeedback] = useState(c.client_feedback ?? "");
  const decide = useMutation({
    mutationFn: (patch: Parameters<typeof clientService.decide>[1]) => clientService.decide(c.id, patch),
    onSuccess: () => void query.invalidateQueries({ queryKey: ["client"] }),
  });
  const profile = c.profile as { contact?: { headline?: string; location?: string } };
  return (
    <div>
      <PageHeader
        title={c.name}
        back={{ to: `/client/jobs/${c.job_id}`, label: c.job_title }}
        description={[profile.contact?.headline, profile.contact?.location, `forwarded ${formatDate(c.forwarded_at)}`].filter(Boolean).join(" · ")}
        actions={<a href={clientService.resumeUrl(c.id)} className={buttonClasses("secondary", "sm")}><Download className="size-4" aria-hidden /> Profile PDF</a>}
      />
      <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="space-y-4">
          <Card>
            <div className="flex items-center gap-4">
              <ScoreRing value={c.score} size={80} label={`Match ${c.score} of 100`} />
              <div>
                <p className="font-display text-headline-sm text-on-surface">Match score</p>
                <p className="text-body-sm text-on-surface-variant">Meets {c.required_met} of {c.required_total} required</p>
              </div>
            </div>
            <SubmissionDetails c={c} className="mt-4 border-t border-hairline pt-3" />
          </Card>
          <Card>
            <p className="font-display text-headline-sm text-on-surface">Your decision</p>
            <div role="group" aria-label="Your decision" className="mt-3 grid grid-cols-3 gap-2">
              {DECISIONS.map(([v, label]) => (
                <Button key={v} size="sm" variant={c.client_status === v ? "primary" : "secondary"} aria-pressed={c.client_status === v} onClick={() => decide.mutate({ client_status: v })}>
                  {label}
                </Button>
              ))}
            </div>
            <form className="mt-4 space-y-2" onSubmit={(e) => { e.preventDefault(); decide.mutate({ client_feedback: feedback }); }}>
              <Field label="Feedback for your recruiter">
                {({ id }) => <Textarea id={id} rows={4} maxLength={4000} value={feedback} onChange={(e) => setFeedback(e.target.value)} />}
              </Field>
              <Button type="submit" size="sm" variant="secondary" loading={decide.isPending}>Send feedback</Button>
              {decide.isError ? <p role="alert" className="text-body-sm text-critical-ink"><ApiErrorText error={decide.error} /></p> : null}
            </form>
            <p className="mt-3 text-body-sm text-on-surface-variant">Your recruiter sees your decision and feedback, and arranges next steps with the candidate.</p>
          </Card>
          <InterviewCard
            key={`${c.interview_at}-${c.interview_round}-${c.interview_note}`}
            value={c}
            pending={decide.isPending}
            onSave={(v) => decide.mutate(v)}
            hint="Pick a time; your recruiter is told and lines up the candidate."
          />
        </aside>
        <div className="min-w-0 space-y-4">
          <Card>
            <h2 className="font-display text-headline-sm text-on-surface">Your requirements, with proof from the resume</h2>
            <Evidence match={c.match} />
          </Card>
          <Card>
            <h2 className="font-display text-headline-sm text-on-surface">Profile</h2>
            <ResumeGlance resume={c.profile} />
            <p className="mt-3 text-body-sm text-on-surface-variant">Contact details are kept by your recruiter, who arranges interviews.</p>
          </Card>
        </div>
      </div>
    </div>
  );
}

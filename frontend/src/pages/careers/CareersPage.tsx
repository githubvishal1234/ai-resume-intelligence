import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, MapPin } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { BrandMark } from "@/components/layout/BrandMark";
import { LegalLinks } from "@/components/layout/LegalLinks";
import { PRODUCT_NAME } from "@/constants/branding";
import { ApiErrorText } from "@/components/ui/ApiErrorText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { Pill } from "@/components/ui/Pill";
import { EmptyState, PageLoading } from "@/components/ui/States";
import { ApiError } from "@/services/apiClient";
import { careersService, type PublicJob } from "@/services/recruiterService";

/**
 * The public page behind a recruiter's apply link (/careers/<token>). Anyone with the link can
 * read the job and apply with their resume; no account. Separate from the job seeker app.
 */
export function CareersPage() {
  const { token = "" } = useParams();
  const job = useQuery({ queryKey: ["careers", token], queryFn: () => careersService.job(token), retry: false });
  return (
    <div className="min-h-dvh bg-surface">
      <header className="border-b border-hairline">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-3 px-4">
          <span className="font-display text-headline-sm text-on-surface">{job.data?.company ?? "Careers"}</span>
          {/* On phones the words go, so the brand itself isn't cut short. */}
          <span className="flex shrink-0 items-center gap-2 text-body-sm text-on-surface-variant">
            <span className="hidden sm:inline">Powered by</span> <BrandMark />
          </span>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-3xl px-4 py-8">
        {job.isPending ? (
          <PageLoading label="Loading the job" />
        ) : job.isError ? (
          <EmptyState
            title={job.error instanceof ApiError && job.error.status === 404 ? "This job link isn't valid" : "Couldn't load the job"}
            description="Check the link you were given, or ask whoever sent it for a new one."
          />
        ) : (
          <JobAndForm token={token} job={job.data} />
        )}
        <p className="mt-10 border-t border-hairline pt-4 text-body-sm text-on-surface-variant">How {PRODUCT_NAME} handles your details: <LegalLinks /></p>
      </main>
    </div>
  );
}

function JobAndForm({ token, job }: { token: string; job: PublicJob }) {
  const [form, setForm] = useState({ name: "", email: "", phone: "", consent: false });
  const [file, setFile] = useState<File | null>(null);
  const apply = useMutation({ mutationFn: () => careersService.apply(token, { ...form, file: file! }) });
  const ready = form.name.trim() && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim()) && file && form.consent;
  // Applications go to the recruiting agency, which may be hiring for a client company.
  const viaAgency = job.agency.trim().toLowerCase() !== job.company.trim().toLowerCase();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready) apply.mutate();
  };
  if (apply.isSuccess) {
    return (
      <Card className="text-center">
        <CheckCircle2 className="mx-auto size-10 text-success" aria-hidden />
        <h1 className="mt-3 font-display text-headline-md text-on-surface">Application sent</h1>
        <p className="mt-2 text-body-md text-on-surface-variant">
          {job.agency} has your application for {viaAgency ? `${job.title} at ${job.company}` : job.title}. They'll contact you at{" "}
          {form.email.trim()} if they'd like to talk.
        </p>
      </Card>
    );
  }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-headline-lg text-on-surface">{job.title}</h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-body-md text-on-surface-variant">
          {viaAgency ? `${job.company}, hiring through ${job.agency}` : job.company}
          {job.location ? <span className="inline-flex items-center gap-1"><MapPin className="size-4" aria-hidden />{job.location}</span> : null}
          {job.employment_type ? <Pill tone="neutral">{job.employment_type}</Pill> : null}
          {job.work_mode ? <Pill tone="neutral">{job.work_mode}</Pill> : null}
        </p>
      </div>
      <Card>
        <h2 className="font-display text-headline-sm text-on-surface">About the role</h2>
        <p className="mt-2 whitespace-pre-wrap text-body-md text-on-surface">{job.description}</p>
      </Card>
      {!job.open ? (
        <Notice tone="info" title="Applications are closed">This job is no longer taking applications.</Notice>
      ) : (
        <Card>
          <h2 className="font-display text-headline-sm text-on-surface">Apply</h2>
          {apply.isError ? (
            <Notice tone="critical" title="Could not send your application" className="mt-3"><ApiErrorText error={apply.error} /></Notice>
          ) : null}
          <form noValidate onSubmit={submit} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name">
                {({ id }) => <Input id={id} autoComplete="name" maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
              </Field>
              <Field label="Email">
                {({ id }) => <Input id={id} type="email" autoComplete="email" maxLength={320} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}
              </Field>
            </div>
            <Field label="Phone (optional)">
              {({ id }) => <Input id={id} type="tel" autoComplete="tel" maxLength={40} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />}
            </Field>
            <Field label="Resume" hint="PDF, Word (DOCX) or TXT, up to 10 MB.">
              {({ id, describedBy }) => (
                <input
                  id={id}
                  type="file"
                  aria-describedby={describedBy}
                  accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-body-md text-on-surface file:mr-3 file:rounded-control file:border file:border-hairline file:bg-surface-container-low file:px-3 file:py-1.5 file:text-label-md"
                />
              )}
            </Field>
            <label className="flex items-start gap-2.5 text-body-md text-on-surface">
              <input type="checkbox" className="mt-1 size-4 accent-primary" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} />
              <span>
                I agree to send my name, contact details and resume to <b>{job.agency}</b>
                {viaAgency ? `, the recruitment agency hiring for ${job.company}` : ""}. They'll keep them on file and may contact
                me about this and other jobs{viaAgency ? ", and share my profile with an employer only after I agree" : ""}. My
                resume is read automatically to compare it with each job's requirements. I can ask {job.agency} to delete my
                details at any time.
              </span>
            </label>
            <Button
              type="submit"
              loading={apply.isPending}
              disabledReason={!form.name.trim() ? "Enter your name." : !file ? "Choose your resume file." : !form.consent ? "Tick the box to agree." : !ready ? "Enter a valid email." : undefined}
            >
              Send application
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}

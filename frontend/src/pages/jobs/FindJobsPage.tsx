import { useInfiniteQuery } from "@tanstack/react-query";
import { ExternalLink, Search, SearchX, Send } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ProofIcon, type Proof } from "@/components/brand/Proof";
import { ApiErrorText } from "@/components/ui/ApiErrorText";
import { Button, ButtonLink, buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { Pill } from "@/components/ui/Pill";
import { EmptyState, ErrorState, PageLoading, Skeleton } from "@/components/ui/States";
import { PAGE } from "@/constants/pages";
import { useCapabilities } from "@/hooks/useCapabilities";
import { useResume, useResumeList } from "@/hooks/useResumes";
import { defaultQuery, JOB_SITES, JOB_TYPES, WORK_MODES, type JobQuery, type JobType, type WorkMode } from "@/lib/jobSites";
import { formatDate, PageHeader } from "@/pages/resumes/common";
import { jobSearchService, type JobListing, type JobSearch } from "@/services/jobSearchService";

const CURRENCY: Record<string, string> = { in: "INR", gb: "GBP", us: "USD" };
const PERIOD: Record<string, string> = { YEAR: " a year", MONTH: " a month", WEEK: " a week", DAY: " a day", HOUR: " an hour" };

function salary(item: JobListing, country: string): string | null {
  const currency = CURRENCY[country];
  if (!currency || (item.salary_min == null && item.salary_max == null)) return null;
  const fmt = new Intl.NumberFormat(country === "in" ? "en-IN" : "en", { style: "currency", currency, maximumFractionDigits: 0 });
  const lo = item.salary_min ?? item.salary_max!;
  const hi = item.salary_max ?? lo;
  const range = lo === hi ? fmt.format(lo) : `${fmt.format(lo)}–${fmt.format(hi)}`;
  return range + (item.salary_period ? (PERIOD[item.salary_period] ?? "") : "");
}

/**
 * Live openings for one of the user's resumes, from JSearch (Google for Jobs), ranked by how many
 * of the skills each listing mentions the resume backs up. The search words start from the resume
 * and stay in the address bar, so a search can be shared and survives a reload. Openings come ten
 * at a time; "Show more" fetches the next ten.
 */
export function FindJobsPage() {
  const caps = useCapabilities();
  const resumes = useResumeList();
  const [params, setParams] = useSearchParams();

  if (caps.isPending || resumes.isPending) return <PageLoading label="Loading" />;
  if (resumes.isError) return <ErrorState error={resumes.error} onRetry={() => void resumes.refetch()} />;

  const usable = resumes.data.filter((r) => r.status === "active");
  const header = (
    <PageHeader
      title={PAGE.findJobs}
      description="Live openings for one of your resumes, ranked by the skills your resume already backs up."
    />
  );
  if (usable.length === 0) {
    return (
      <div>
        {header}
        <EmptyState
          title="Add a resume first"
          description="Openings are searched from your resume's latest job title and skills."
          action={<ButtonLink to="/resumes/new" variant="primary">Build my resume</ButtonLink>}
        />
      </div>
    );
  }

  const chosen = usable.find((r) => r.id === params.get("resume")) ?? usable.find((r) => r.kind === "master") ?? usable[0]!;
  const update = (next: Record<string, string | null>) => {
    const merged = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v === null) merged.delete(k);
      else merged.set(k, v);
    }
    setParams(merged, { replace: false });
  };

  return (
    <div>
      {header}
      <Results
        key={chosen.id}
        live={Boolean(caps.data?.job_search.configured)}
        resumes={usable.map((r) => ({ id: r.id, label: `${r.kind === "master" ? "Master" : "Tailored"}: ${r.title}` }))}
        resumeId={chosen.id}
        what={params.get("what") ?? undefined}
        where={params.get("where") ?? undefined}
        type={JOB_TYPES.find(([v]) => v === params.get("type"))?.[0]}
        mode={WORK_MODES.find(([v]) => v === params.get("mode"))?.[0]}
        onChange={update}
      />
    </div>
  );
}

function Results({
  live,
  resumes,
  resumeId,
  what,
  where,
  type,
  mode,
  onChange,
}: {
  live: boolean;
  resumes: { id: string; label: string }[];
  resumeId: string;
  what: string | undefined;
  where: string | undefined;
  type: JobType | undefined;
  mode: WorkMode | undefined;
  onChange: (next: Record<string, string | null>) => void;
}) {
  const search = useInfiniteQuery({
    queryKey: ["job-search", resumeId, what ?? null, where ?? null, type ?? null, mode ?? null],
    queryFn: ({ pageParam }) => jobSearchService.search({ resumeId, what, where, type, mode, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    staleTime: 5 * 60_000,
    enabled: live,
  });
  const first = search.data?.pages[0];
  // The boxes start from the resume's own words (the address bar wins once a search was run).
  const resume = useResume(resumeId);
  const fromResume = resume.data ? defaultQuery(resume.data.content) : { what: "", where: "" };
  const [draft, setDraft] = useState<JobQuery | null>(null);
  const shown = draft ?? first?.query ?? { what: what ?? fromResume.what, where: where ?? fromResume.where };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onChange({ what: shown.what.trim(), where: shown.where.trim() });
    setDraft(null);
  };

  return (
    <div className="space-y-6">
      <Card>
        <form onSubmit={submit} className="grid gap-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,0.8fr)_auto] md:items-end">
          <Field label="Resume">
            {({ id }) => (
              <Select id={id} value={resumeId} onChange={(e) => onChange({ resume: e.target.value, what: null, where: null })}>
                {resumes.map((r) => (
                  <option key={r.id} value={r.id}>{r.label}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Job title or keywords">
            {({ id }) => <Input id={id} value={shown.what} maxLength={100} onChange={(e) => setDraft({ ...shown, what: e.target.value })} />}
          </Field>
          <Field label="Location">
            {({ id }) => <Input id={id} value={shown.where} maxLength={100} placeholder="Anywhere" onChange={(e) => setDraft({ ...shown, where: e.target.value })} />}
          </Field>
          {live ? (
            <Button type="submit" icon={<Search className="size-4" aria-hidden />} disabledReason={shown.what.trim() ? undefined : "Add a job title or keywords."}>
              Search
            </Button>
          ) : null}
          {/* Filters apply at once; the words wait for Search. */}
          <div className="flex flex-wrap gap-4 md:col-span-4">
            <Field label="Job type">
              {({ id }) => (
                <Select id={id} value={type ?? ""} onChange={(e) => onChange({ type: e.target.value || null })}>
                  <option value="">Any</option>
                  {JOB_TYPES.map(([v, label]) => (
                    <option key={v} value={v}>{label}</option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Work mode">
              {({ id }) => (
                <Select id={id} value={mode ?? ""} onChange={(e) => onChange({ mode: e.target.value || null })}>
                  <option value="">Any</option>
                  {WORK_MODES.map(([v, label]) => (
                    <option key={v} value={v}>{label}</option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
        </form>
        <JobSiteLinks query={{ ...shown, type, mode }} />
      </Card>

      {!live ? (
        <Notice tone="info" title="Live job search isn't set up yet">
          This deployment has no job-search key. An administrator adds a JSearch API key (JSEARCH_API_KEY), then this page lists
          openings for your resume. Meanwhile, search LinkedIn or Naukri above and paste a posting into the{" "}
          <Link to="/jobs/new" className="font-semibold underline">{PAGE.jobs}</Link> to match it.
        </Notice>
      ) : search.isPending ? (
        <div role="status" aria-live="polite" className="space-y-3">
          <span className="sr-only">Searching openings…</span>
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : search.isError && !first ? (
        <ErrorState error={search.error} onRetry={() => void search.refetch()} title="Couldn't search openings" />
      ) : first ? (
        <Listings
          first={first}
          results={search.data?.pages.flatMap((p) => p.results) ?? []}
          fetching={search.isFetching && !search.isFetchingNextPage}
          more={
            search.hasNextPage ? (
              <div className="mt-4 flex flex-col items-center gap-2">
                {search.isFetchNextPageError ? (
                  <p role="alert" className="text-body-md text-critical-ink">
                    <ApiErrorText error={search.error} />
                  </p>
                ) : null}
                <Button variant="secondary" loading={search.isFetchingNextPage} onClick={() => void search.fetchNextPage()}>
                  {search.isFetchNextPageError ? "Try again" : "Show more openings"}
                </Button>
              </div>
            ) : (
              <p className="mt-4 text-center text-body-sm text-on-surface-variant">That's all the openings for this search.</p>
            )
          }
        />
      ) : null}
    </div>
  );
}

/** The same search on other job sites, opened on their own sites (never read by the app). */
function JobSiteLinks({ query }: { query: JobQuery }) {
  const ready = query.what.trim().length > 0;
  const sites = JOB_SITES.map((site) => ({ name: site.name, url: site.url(query) }));
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-hairline pt-4">
      <span className="text-body-sm text-on-surface-variant">Also search on</span>
      {sites.map((site) =>
        ready ? (
          <a key={site.name} href={site.url} target="_blank" rel="noopener noreferrer" className={buttonClasses("secondary", "sm")}>
            {site.name} <ExternalLink className="size-3.5" aria-hidden />
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : (
          <Button key={site.name} variant="secondary" size="sm" disabledReason="Add a job title or keywords.">
            {site.name}
          </Button>
        ),
      )}
      <span className="text-body-sm text-on-surface-variant">· found one? paste it into the <Link to="/jobs/new" className="font-semibold text-primary hover:underline">{PAGE.jobs}</Link> to match it.</span>
    </div>
  );
}

function Listings({ first, results, fetching, more }: { first: JobSearch; results: JobListing[]; fetching: boolean; more: ReactNode }) {
  if (results.length === 0) {
    return (
      <EmptyState
        icon={<SearchX aria-hidden />}
        title="No openings found"
        description={`Nothing matched "${first.query.what}"${first.query.where ? ` in ${first.query.where}` : ""}. Try a broader title, or clear the location and filters.`}
      />
    );
  }
  return (
    <section aria-labelledby="results-title" aria-busy={fetching || undefined} className={fetching ? "opacity-60 transition-opacity" : undefined}>
      {first.target_job ? (
        <p className="mb-3 text-body-md text-on-surface-variant">
          This tailored resume was made for{" "}
          <Link to={`/jobs/${first.target_job.id}`} className="font-semibold text-primary hover:underline">
            {first.target_job.title}
            {first.target_job.company ? ` at ${first.target_job.company}` : ""}
          </Link>
          , so the search starts from that role.
        </p>
      ) : null}
      {first.broadened_from ? (
        <Notice tone="info" title={`No openings matched “${first.broadened_from}”`} className="mb-4">
          So this shows openings for “{first.query.what}”, without level words such as Associate or Senior. Change the keywords above to search differently.
        </Notice>
      ) : null}
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="results-title" className="font-display text-headline-sm text-on-surface">
          Openings for “{first.query.what}”{first.query.where ? ` in ${first.query.where}` : ""}
        </h2>
        <p className="text-body-sm text-on-surface-variant">
          <span className="tnum">{results.length}</span> shown · posted in the last month · best evidence first
        </p>
      </div>
      <ul className="space-y-3">
        {results.map((item) => (
          <li key={item.id}>
            <Listing item={item} country={first.country} resumeId={first.resume_id} />
          </li>
        ))}
      </ul>
      {more}
      <p className="mt-4 text-body-sm text-on-surface-variant">
        Skills are read from each posting's text ({first.method_version}). To match one in full, paste it into the{" "}
        <Link to="/jobs/new" className="font-semibold text-primary hover:underline">{PAGE.jobs}</Link>.
      </p>
    </section>
  );
}

function SkillRow({ label, skills, state }: { label: string; skills: string[]; state: Proof }) {
  if (!skills.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <ProofIcon state={state} className="w-6" />
      <span className="mr-1 text-body-sm text-on-surface-variant">{label}</span>
      {skills.map((s) => (
        <Pill key={s} tone="neutral">{s}</Pill>
      ))}
    </div>
  );
}

function Listing({ item, country, resumeId }: { item: JobListing; country: string; resumeId: string }) {
  const assist = new URLSearchParams({ title: item.title, company: item.company ?? "", location: item.location ?? "", url: item.url, resume: resumeId });
  const pay = salary(item, country);
  return (
    <Card className="lift">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <a href={item.url} target="_blank" rel="noopener noreferrer" className="font-display text-headline-sm text-on-surface hover:text-primary hover:underline">
            {item.title}
          </a>
          <p className="mt-1 text-body-md text-on-surface-variant">
            {[item.company, item.location].filter(Boolean).join(" · ") || "Company not listed"}
            {item.created ? ` · posted ${formatDate(item.created)}` : ""}
          </p>
          {pay ? <p className="mt-0.5 text-body-sm text-on-surface">{pay}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {item.remote ? <Pill tone="matched">Remote</Pill> : null}
          {item.employment_type ? <Pill tone="neutral">{item.employment_type}</Pill> : null}
          {item.publisher ? <span className="text-label-sm text-on-surface-variant">via {item.publisher}</span> : null}
        </div>
      </div>
      {item.description ? <p className="mt-3 line-clamp-3 text-body-md text-on-surface-variant">{item.description}</p> : null}
      <div className="mt-3 space-y-1.5">
        <SkillRow label="Your resume shows" skills={item.shown_skills} state="proven" />
        <SkillRow label="Listed only" skills={item.listed_skills} state="listed" />
        <SkillRow label="Not on your resume" skills={item.missing_skills} state="missing" />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <ButtonLink to={`/apply?${assist}`} variant="primary" size="sm">
          <Send className="size-4" aria-hidden /> {PAGE.apply}
        </ButtonLink>
        <a href={item.url} target="_blank" rel="noopener noreferrer" className={buttonClasses("secondary", "sm")}>
          View posting <ExternalLink className="size-4" aria-hidden />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
    </Card>
  );
}

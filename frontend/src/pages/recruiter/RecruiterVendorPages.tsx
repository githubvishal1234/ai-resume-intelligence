import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Check, Copy, Download, Pencil, Plus, RefreshCw, Search, Trash2, Upload, Users } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { ApiErrorText } from "@/components/ui/ApiErrorText";
import { Button, ButtonLink, buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DeleteConfirm } from "@/components/ui/DeleteConfirm";
import { Field, Input, Select } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { Pill } from "@/components/ui/Pill";
import { EmptyState, ErrorState, PageLoading } from "@/components/ui/States";
import { formatDate, PageHeader } from "@/pages/resumes/common";
import { inviteLink, recruiterService, teamLink, type PoolCandidate, type PoolUpload, type VendorClient } from "@/services/recruiterService";

// ---- clients ----------------------------------------------------------------------------
export function RecruiterClientsPage() {
  const query = useQueryClient();
  const clients = useQuery({ queryKey: ["recruiter", "clients"], queryFn: recruiterService.clients });
  const [name, setName] = useState("");
  const create = useMutation({
    mutationFn: () => recruiterService.createClient(name.trim()),
    onSuccess: () => {
      setName("");
      void query.invalidateQueries({ queryKey: ["recruiter"] });
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) create.mutate();
  };
  return (
    <div>
      <PageHeader title="Clients" description="The companies you recruit for. Send each one its invite link: their team signs in to see the profiles you forward, and tells you who they'll interview." />
      <Card className="mb-6">
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <div className="min-w-60 flex-1">
            <Field label="Add a client company">
              {({ id }) => <Input id={id} value={name} maxLength={200} placeholder="e.g. Northwind Retail" onChange={(e) => setName(e.target.value)} />}
            </Field>
          </div>
          <Button type="submit" icon={<Plus className="size-4" aria-hidden />} loading={create.isPending} disabledReason={name.trim() ? undefined : "Enter the company's name."}>
            Add client
          </Button>
        </form>
        {create.isError ? <p role="alert" className="mt-2 text-body-sm text-critical-ink"><ApiErrorText error={create.error} /></p> : null}
      </Card>
      {clients.isPending ? (
        <PageLoading label="Loading clients" />
      ) : clients.isError ? (
        <ErrorState error={clients.error} onRetry={() => void clients.refetch()} />
      ) : clients.data.length === 0 ? (
        <EmptyState icon={<Building2 aria-hidden />} title="No clients yet" description="Add the companies whose requirements you're filling." />
      ) : (
        <ul className="space-y-3">
          {clients.data.map((c) => (
            <li key={c.id}>
              <ClientCard client={c} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ClientCard({ client: c }: { client: VendorClient }) {
  const query = useQueryClient();
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const refresh = () => void query.invalidateQueries({ queryKey: ["recruiter"] });
  const reset = useMutation({ mutationFn: () => recruiterService.resetInvite(c.id), onSuccess: () => { setCopied(false); refresh(); } });
  const remove = useMutation({ mutationFn: () => recruiterService.deleteClient(c.id), onSuccess: refresh });
  const link = inviteLink(c.invite_token);
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-display text-headline-sm text-on-surface">{c.name}</p>
          <p className="mt-0.5 text-body-sm text-on-surface-variant">
            <span className="tnum">{c.jobs}</span> {c.jobs === 1 ? "requirement" : "requirements"} · <span className="tnum">{c.members}</span> {c.members === 1 ? "person has" : "people have"} joined · added {formatDate(c.created_at)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <ButtonLink to={`/recruiter/jobs/new?client=${c.id}`} variant="secondary" size="sm"><Plus className="size-4" aria-hidden /> Requirement</ButtonLink>
          <Button variant="ghost" size="sm" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setConfirming(true)}>Delete</Button>
        </div>
      </div>
      <div className="mt-4 rounded-control border border-hairline bg-surface-container-low p-3">
        <p className="text-label-md font-medium text-on-surface">Invite link for {c.name}'s team</p>
        <p className="mt-1 break-all font-mono text-body-sm text-on-surface">{link}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" icon={copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />} onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}>
            {copied ? "Copied" : "Copy invite link"}
          </Button>
          <Button size="sm" variant="ghost" icon={<RefreshCw className="size-4" aria-hidden />} loading={reset.isPending} onClick={() => reset.mutate()}>
            New link
          </Button>
        </div>
        <p className="mt-2 text-body-sm text-on-surface-variant">Anyone with this link can join as {c.name}. "New link" stops the old one; people who already joined keep access.</p>
      </div>
      {confirming ? (
        <DeleteConfirm
          title={`Delete ${c.name}?`}
          body="Their team's accounts are removed and their requirements stay, without a client. Forwarded profiles are no longer visible to them, and candidates need their consent recorded again before going to another client."
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate()}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </Card>
  );
}

// ---- talent pool ------------------------------------------------------------------------
export function RecruiterPoolPage() {
  const query = useQueryClient();
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [years, setYears] = useState(0);
  const pool = useQuery({ queryKey: ["recruiter", "pool", q, years], queryFn: () => recruiterService.pool(q, years || undefined) });
  const input = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<PoolUpload | null>(null);
  const upload = useMutation({
    mutationFn: (files: File[]) => recruiterService.uploadPool(files),
    onSuccess: (out) => {
      setResult(out);
      if (input.current) input.current.value = "";
      void query.invalidateQueries({ queryKey: ["recruiter"] });
    },
  });
  return (
    <div>
      <PageHeader title="Talent pool" description="Every resume you hold. Each requirement is matched against the whole pool, and people who apply through a link are added here too." />
      <Card className="mb-6">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-60 flex-1">
            <Field label="Upload resumes" hint="PDF, Word (DOCX) or TXT, up to 20 at a time. A resume with an email you already have replaces the older one.">
              {({ id, describedBy }) => (
                <input
                  ref={input}
                  id={id}
                  type="file"
                  multiple
                  aria-describedby={describedBy}
                  accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                  className="block w-full text-body-md text-on-surface file:mr-3 file:rounded-control file:border file:border-hairline file:bg-surface-container-low file:px-3 file:py-1.5 file:text-label-md"
                />
              )}
            </Field>
          </div>
          <Button
            icon={<Upload className="size-4" aria-hidden />}
            loading={upload.isPending}
            onClick={() => {
              const files = Array.from(input.current?.files ?? []);
              if (files.length) upload.mutate(files);
            }}
          >
            Add to pool
          </Button>
        </div>
        {upload.isError ? <p role="alert" className="mt-2 text-body-sm text-critical-ink"><ApiErrorText error={upload.error} /></p> : null}
        {result ? (
          <Notice tone={result.failed.length ? "info" : "success"} title={`Added ${result.added.length} ${result.added.length === 1 ? "resume" : "resumes"}`} className="mt-3">
            {result.failed.length ? (
              <ul className="list-disc pl-5">{result.failed.map((f) => <li key={f.file_name}>{f.file_name}: {f.message}</li>)}</ul>
            ) : (
              "They're now matched against every requirement."
            )}
          </Notice>
        ) : null}
      </Card>
      <form
        role="search"
        className="mb-4 flex max-w-3xl flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(draft);
        }}
      >
        <div className="min-w-60 flex-1">
          <Field label="Search skills, titles, places or names">
            {({ id }) => <Input id={id} placeholder="Every word must match, e.g. python pune" value={draft} maxLength={120} onChange={(e) => setDraft(e.target.value)} />}
          </Field>
        </div>
        <Field label="Experience">
          {({ id }) => (
            <Select id={id} value={years} onChange={(e) => setYears(Number(e.target.value))}>
              {[0, 1, 2, 3, 5, 8, 10].map((y) => <option key={y} value={y}>{y ? `${y}+ years` : "Any"}</option>)}
            </Select>
          )}
        </Field>
        <Button type="submit" variant="secondary" icon={<Search className="size-4" aria-hidden />}>Search</Button>
      </form>
      {pool.isPending ? (
        <PageLoading label="Loading your talent pool" />
      ) : pool.isError ? (
        <ErrorState error={pool.error} onRetry={() => void pool.refetch()} />
      ) : pool.data.length === 0 ? (
        <EmptyState icon={<Users aria-hidden />} title={q || years ? "No one found" : "Your talent pool is empty"} description={q || years ? "Try fewer words or less experience." : "Upload the resumes you hold to start matching them to requirements."} />
      ) : (
        <>
          <p className="mb-2 text-body-sm text-on-surface-variant"><span className="tnum">{pool.data.length}</span> candidates · newest first</p>
          <ul className="space-y-3">
            {pool.data.map((c) => (
              <li key={c.id}>
                <PoolCard candidate={c} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function PoolCard({ candidate: c }: { candidate: PoolCandidate }) {
  const query = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [form, setForm] = useState({ name: c.name, email: c.email ?? "", phone: c.phone ?? "" });
  const refresh = () => void query.invalidateQueries({ queryKey: ["recruiter"] });
  const save = useMutation({ mutationFn: () => recruiterService.updatePool(c.id, form), onSuccess: () => { setEditing(false); refresh(); } });
  const remove = useMutation({ mutationFn: () => recruiterService.deletePool(c.id), onSuccess: refresh });
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-headline-sm text-on-surface">{c.name}</p>
          <p className="mt-0.5 text-body-sm text-on-surface-variant">
            {[c.headline, c.location, c.years != null ? `${c.years} yrs` : null, c.email ?? "No email: add one to reach them", c.phone].filter(Boolean).join(" · ")}
          </p>
          <p className="mt-0.5 text-body-sm text-on-surface-variant">
            {c.source === "applied" ? "Applied through a link" : "Uploaded"} · {formatDate(c.created_at)}
          </p>
          {c.skills.length ? <div className="mt-2 flex flex-wrap gap-1.5">{c.skills.map((s) => <Pill key={s} tone="neutral">{s}</Pill>)}</div> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {!c.email ? <Pill tone="missing">No email</Pill> : null}
          <a href={recruiterService.poolResumeUrl(c.id)} className={buttonClasses("ghost", "sm")}><Download className="size-4" aria-hidden /> Resume</a>
          <Button variant="ghost" size="sm" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setEditing((v) => !v)}>Edit</Button>
          <Button variant="ghost" size="sm" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setConfirming(true)}>Delete</Button>
        </div>
      </div>
      {editing ? (
        <form className="mt-4 grid gap-3 border-t border-hairline pt-4 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <Field label="Name">{({ id }) => <Input id={id} maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}</Field>
          <Field label="Email">{({ id }) => <Input id={id} type="email" maxLength={320} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}</Field>
          <Field label="Phone">{({ id }) => <Input id={id} type="tel" maxLength={40} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />}</Field>
          <div className="flex gap-2 sm:col-span-3">
            <Button type="submit" size="sm" loading={save.isPending}>Save</Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
          {save.isError ? <p role="alert" className="text-body-sm text-critical-ink sm:col-span-3"><ApiErrorText error={save.error} /></p> : null}
        </form>
      ) : null}
      {confirming ? (
        <DeleteConfirm
          title={`Delete ${c.name} everywhere?`}
          body="Deletes their resume from your talent pool and takes them out of every requirement, with your notes, contact history and resume copies. Clients no longer see their profile. This cannot be undone."
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate()}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </Card>
  );
}

// ---- the agency's team ------------------------------------------------------------------
export function RecruiterTeamPage() {
  const query = useQueryClient();
  const team = useQuery({ queryKey: ["recruiter", "team"], queryFn: recruiterService.team });
  const [copied, setCopied] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const refresh = () => void query.invalidateQueries({ queryKey: ["recruiter", "team"] });
  const renew = useMutation({ mutationFn: recruiterService.newTeamInvite, onSuccess: refresh });
  const remove = useMutation({ mutationFn: (id: string) => recruiterService.removeMember(id), onSuccess: () => { setRemoving(null); refresh(); } });
  const header = <PageHeader title="Team" description="Colleagues who share your clients, requirements and talent pool. Each signs in with their own account, and the contact history shows who did what." />;
  if (team.isPending) return <div>{header}<PageLoading label="Loading your team" /></div>;
  if (team.isError) return <div>{header}<ErrorState error={team.error} onRetry={() => void team.refetch()} /></div>;
  const link = teamLink(team.data.invite_token);
  return (
    <div className="max-w-3xl">
      {header}
      <Card className="mb-6">
        <p className="text-label-md font-medium text-on-surface">Team invite link</p>
        <p className="mt-1 break-all font-mono text-body-sm text-on-surface">{link}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" icon={copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />} onClick={() => void navigator.clipboard?.writeText(link).then(() => setCopied(true))}>
            {copied ? "Copied" : "Copy invite link"}
          </Button>
          <Button size="sm" variant="ghost" icon={<RefreshCw className="size-4" aria-hidden />} loading={renew.isPending} onClick={() => { setCopied(false); renew.mutate(); }}>New link</Button>
        </div>
        <p className="mt-2 text-body-sm text-on-surface-variant">Anyone with this link can join your agency. &ldquo;New link&rdquo; stops the old one; people who already joined stay.</p>
      </Card>
      {team.data.members.length === 0 ? (
        <EmptyState icon={<Users aria-hidden />} title="No colleagues yet" description="Send the invite link to the recruiters who work with you." />
      ) : (
        <ul className="space-y-3">
          {team.data.members.map((m) => (
            <li key={m.id}>
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-display text-headline-sm text-on-surface">{m.display_name}</p>
                    <p className="text-body-sm text-on-surface-variant">{m.email} · joined {formatDate(m.created_at)}</p>
                  </div>
                  <Button variant="ghost" size="sm" icon={<Trash2 className="size-4" aria-hidden />} onClick={() => setRemoving(m.id)}>Remove</Button>
                </div>
                {removing === m.id ? (
                  <div className="mt-3">
                    <DeleteConfirm
                      title={`Remove ${m.display_name}?`}
                      body="They lose access to your clients, requirements and talent pool. Their account stays, and what they logged stays in the history."
                      confirmLabel="Remove"
                      pending={remove.isPending}
                      error={remove.error}
                      onConfirm={() => remove.mutate(m.id)}
                      onCancel={() => setRemoving(null)}
                    />
                  </div>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---- reports ----------------------------------------------------------------------------
const COLUMNS = [
  ["open_requirements", "Open roles"],
  ["openings", "Openings"],
  ["pipeline", "In pipeline"],
  ["contacted", "Contacted"],
  ["forwarded", "Forwarded"],
  ["interview", "Interview"],
  ["selected", "Selected"],
  ["rejected", "Rejected"],
] as const;

export function RecruiterReportsPage() {
  const report = useQuery({ queryKey: ["recruiter", "reports"], queryFn: recruiterService.report });
  const header = <PageHeader title="Reports" description="How candidates move from your pipeline to each client's decision." />;
  if (report.isPending) return <div>{header}<PageLoading label="Counting" /></div>;
  if (report.isError) return <div>{header}<ErrorState error={report.error} onRetry={() => void report.refetch()} /></div>;
  const rows = report.data;
  if (rows.length === 0) return <div>{header}<EmptyState title="Nothing to report yet" description="Add a client and a requirement, and the numbers show up here." /></div>;
  const total = Object.fromEntries(COLUMNS.map(([k]) => [k, rows.reduce((n, r) => n + r[k], 0)])) as Record<(typeof COLUMNS)[number][0], number>;
  const rate = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");
  return (
    <div>
      {header}
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        {[
          ["Forwarded", total.forwarded, `${rate(total.forwarded, total.pipeline)} of the pipeline`],
          ["Interviews", total.interview + total.selected, `${rate(total.interview + total.selected, total.forwarded)} of forwarded`],
          ["Selected", total.selected, `${rate(total.selected, total.forwarded)} of forwarded`],
          ["Open roles", total.open_requirements, `${total.openings} openings`],
        ].map(([label, value, sub]) => (
          <Card key={label as string}>
            <p className="text-label-md text-on-surface-variant">{label}</p>
            <p className="mt-1 font-display text-headline-lg text-on-surface tnum">{value}</p>
            <p className="text-body-sm text-on-surface-variant">{sub}</p>
          </Card>
        ))}
      </div>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[760px] text-left text-body-md">
          <caption className="sr-only">Pipeline by client</caption>
          <thead className="border-b border-hairline text-label-md text-on-surface-variant">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Client</th>
              {COLUMNS.map(([k, label]) => <th key={k} scope="col" className="px-3 py-3 text-right font-medium">{label}</th>)}
              <th scope="col" className="px-4 py-3 text-right font-medium">Days to forward</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.client_id ?? "none"} className="border-b border-hairline last:border-0">
                <th scope="row" className="px-4 py-3 font-medium text-on-surface">{r.client_name ?? "No client set"}</th>
                {COLUMNS.map(([k]) => <td key={k} className="px-3 py-3 text-right tnum">{r[k]}</td>)}
                <td className="px-4 py-3 text-right tnum">{r.avg_days_to_forward ?? "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

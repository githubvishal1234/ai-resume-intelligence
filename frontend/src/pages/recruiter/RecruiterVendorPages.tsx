import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Check, Copy, Download, Pencil, Plus, RefreshCw, Search, Trash2, Upload, Users } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { ApiErrorText } from "@/components/ui/ApiErrorText";
import { Button, ButtonLink, buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DeleteConfirm } from "@/components/ui/DeleteConfirm";
import { Field, Input } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { Pill } from "@/components/ui/Pill";
import { EmptyState, ErrorState, PageLoading } from "@/components/ui/States";
import { formatDate, PageHeader } from "@/pages/resumes/common";
import { inviteLink, recruiterService, type PoolCandidate, type PoolUpload, type VendorClient } from "@/services/recruiterService";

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
          body="Their team's accounts are removed and their requirements stay, without a client. Forwarded profiles are no longer visible to them."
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
  const pool = useQuery({ queryKey: ["recruiter", "pool", q], queryFn: () => recruiterService.pool(q) });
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
        className="mb-4 flex max-w-xl items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(draft);
        }}
      >
        <div className="flex-1">
          <Field label="Search by name or email">
            {({ id }) => <Input id={id} value={draft} maxLength={120} onChange={(e) => setDraft(e.target.value)} />}
          </Field>
        </div>
        <Button type="submit" variant="secondary" icon={<Search className="size-4" aria-hidden />}>Search</Button>
      </form>
      {pool.isPending ? (
        <PageLoading label="Loading your talent pool" />
      ) : pool.isError ? (
        <ErrorState error={pool.error} onRetry={() => void pool.refetch()} />
      ) : pool.data.length === 0 ? (
        <EmptyState icon={<Users aria-hidden />} title={q ? "No one found" : "Your talent pool is empty"} description={q ? "Try another name or email." : "Upload the resumes you hold to start matching them to requirements."} />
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
            {[c.headline, c.email ?? "No email: add one to reach them", c.phone].filter(Boolean).join(" · ")}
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
          title={`Delete ${c.name} from your pool?`}
          body="Removes their resume from your pool. Pipelines they're already in keep their own copy."
          pending={remove.isPending}
          error={remove.error}
          onConfirm={() => remove.mutate()}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </Card>
  );
}

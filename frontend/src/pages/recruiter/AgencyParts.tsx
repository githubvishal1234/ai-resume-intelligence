import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, History } from "lucide-react";
import { useState } from "react";
import { ApiErrorText } from "@/components/ui/ApiErrorText";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Pill } from "@/components/ui/Pill";
import { formatDate } from "@/pages/resumes/common";
import { recruiterService, type ActivityKind, type Priority } from "@/services/recruiterService";

// ---- requirement details: openings, deadline, priority ----------------------------------
export const PRIORITIES: [Priority, string][] = [
  ["low", "Low"],
  ["normal", "Normal"],
  ["high", "High"],
  ["urgent", "Urgent"],
];

export type DetailsForm = { openings: string; deadline: string; priority: Priority };
export const detailsForm = (j?: { openings?: number | null; deadline?: string | null; priority?: string }): DetailsForm => ({
  openings: j?.openings ? String(j.openings) : "",
  deadline: j?.deadline ?? "",
  priority: (j?.priority as Priority) ?? "normal",
});
/** What the API takes: empty fields clear. */
export const detailsBody = (f: DetailsForm) => ({
  openings: f.openings ? Math.max(1, Math.min(1000, Number(f.openings))) : null,
  deadline: f.deadline || null,
});

export function DetailsFields({ value, onChange, priority = true }: { value: DetailsForm; onChange: (v: DetailsForm) => void; priority?: boolean }) {
  return (
    <div className={priority ? "grid gap-4 sm:grid-cols-3" : "grid gap-4 sm:grid-cols-2"}>
      <Field label="Openings (optional)">
        {({ id }) => <Input id={id} type="number" min={1} max={1000} inputMode="numeric" value={value.openings} onChange={(e) => onChange({ ...value, openings: e.target.value })} />}
      </Field>
      <Field label="Deadline (optional)">
        {({ id }) => <Input id={id} type="date" value={value.deadline} onChange={(e) => onChange({ ...value, deadline: e.target.value })} />}
      </Field>
      {priority ? (
        <Field label="Priority">
          {({ id }) => (
            <Select id={id} value={value.priority} onChange={(e) => onChange({ ...value, priority: e.target.value as Priority })}>
              {PRIORITIES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </Select>
          )}
        </Field>
      ) : null}
    </div>
  );
}

const shortDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** Priority (when it's above normal), openings and the deadline, as pills. */
export function DetailPills({ openings, deadline, priority }: { openings?: number | null; deadline?: string | null; priority?: string }) {
  const overdue = deadline ? new Date(`${deadline}T23:59:59`) < new Date() : false;
  return (
    <>
      {priority === "urgent" ? <Pill tone="critical">Urgent</Pill> : priority === "high" ? <Pill tone="missing">High priority</Pill> : null}
      {openings ? <Pill tone="neutral">{openings} {openings === 1 ? "opening" : "openings"}</Pill> : null}
      {deadline ? <Pill tone={overdue ? "critical" : "neutral"}>{overdue ? "Overdue" : "Due"} {shortDate(deadline)}</Pill> : null}
    </>
  );
}

// ---- interviews -------------------------------------------------------------------------
export type InterviewValue = { interview_at: string | null; interview_round: string | null; interview_note: string | null };

const pad = (n: number) => String(n).padStart(2, "0");
/** An ISO time as the value of an <input type="datetime-local"> in this browser's time zone. */
const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
/** The local time with its UTC offset, so emails and history show the time as entered. */
const fromLocalInput = (value: string) => {
  if (!value) return null;
  const minutes = -new Date(value).getTimezoneOffset();
  const sign = minutes >= 0 ? "+" : "-";
  return `${value}:00${sign}${pad(Math.floor(Math.abs(minutes) / 60))}:${pad(Math.abs(minutes) % 60)}`;
};

export function interviewLine(v: InterviewValue): string {
  const when = v.interview_at ? new Date(v.interview_at).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  return [v.interview_round, when, v.interview_note].filter(Boolean).join(" · ");
}

export function InterviewCard({ value, onSave, pending, error, hint }: { value: InterviewValue; onSave: (v: InterviewValue) => void; pending: boolean; error?: unknown; hint: string }) {
  const [form, setForm] = useState({ at: toLocalInput(value.interview_at), round: value.interview_round ?? "", note: value.interview_note ?? "" });
  const line = interviewLine(value);
  return (
    <Card>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSave({ interview_at: fromLocalInput(form.at), interview_round: form.round.trim() || null, interview_note: form.note.trim() || null }); }}>
        <div>
          <p className="flex items-center gap-1.5 font-display text-headline-sm text-on-surface"><CalendarClock className="size-5 text-primary" aria-hidden /> Interview</p>
          <p className="text-body-sm text-on-surface-variant">{line ? `Scheduled: ${line}` : hint}</p>
        </div>
        <Field label="Date and time">
          {({ id }) => <Input id={id} type="datetime-local" value={form.at} onChange={(e) => setForm({ ...form, at: e.target.value })} />}
        </Field>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
          <Field label="Round">
            {({ id }) => <Input id={id} maxLength={60} placeholder="e.g. Round 1, technical" value={form.round} onChange={(e) => setForm({ ...form, round: e.target.value })} />}
          </Field>
          <Field label="How or where">
            {({ id }) => <Input id={id} maxLength={300} placeholder="e.g. Google Meet, or the office address" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />}
          </Field>
        </div>
        <Button type="submit" size="sm" variant="secondary" loading={pending}>Save interview</Button>
        {error ? <p role="alert" className="text-body-sm text-critical-ink"><ApiErrorText error={error} /></p> : null}
      </form>
    </Card>
  );
}

// ---- contact history --------------------------------------------------------------------
const KINDS: [ActivityKind, string][] = [
  ["call", "Call"],
  ["email", "Email"],
  ["message", "Message"],
  ["meeting", "Meeting"],
  ["note", "Note"],
];
const KIND_LABEL: Record<string, string> = { ...Object.fromEntries(KINDS), event: "Update" };

export function ContactHistory({ applicantId }: { applicantId: string }) {
  const query = useQueryClient();
  const key = ["recruiter", "activities", applicantId];
  const rows = useQuery({ queryKey: key, queryFn: () => recruiterService.activities(applicantId) });
  const [form, setForm] = useState<{ kind: ActivityKind; text: string }>({ kind: "call", text: "" });
  const add = useMutation({
    mutationFn: () => recruiterService.addActivity(applicantId, { kind: form.kind, text: form.text.trim() }),
    onSuccess: () => {
      setForm({ ...form, text: "" });
      void query.invalidateQueries({ queryKey: key });
    },
  });
  return (
    <Card>
      <h2 className="flex items-center gap-1.5 font-display text-headline-sm text-on-surface"><History className="size-5 text-primary" aria-hidden /> Contact history</h2>
      <form className="mt-3 grid gap-2 sm:grid-cols-[140px_minmax(0,1fr)_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); if (form.text.trim()) add.mutate(); }}>
        <Field label="Type">
          {({ id }) => (
            <Select id={id} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as ActivityKind })}>
              {KINDS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </Select>
          )}
        </Field>
        <Field label="What happened">
          {({ id }) => <Textarea id={id} rows={1} maxLength={1000} placeholder="e.g. Called, interested, prefers hybrid" value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />}
        </Field>
        <Button type="submit" size="sm" loading={add.isPending} disabledReason={form.text.trim() ? undefined : "Write what happened."}>Log it</Button>
      </form>
      {add.isError ? <p role="alert" className="mt-2 text-body-sm text-critical-ink"><ApiErrorText error={add.error} /></p> : null}
      {rows.data?.length ? (
        <ol className="mt-4 space-y-3 border-l border-hairline pl-4">
          {rows.data.map((a) => (
            <li key={a.id}>
              <p className="text-body-md text-on-surface">
                <Pill tone={a.kind === "event" ? "neutral" : "brand"} className="mr-1.5">{KIND_LABEL[a.kind] ?? a.kind}</Pill>
                {a.text}
              </p>
              <p className="mt-0.5 text-body-sm text-on-surface-variant">{a.author} · {formatDate(a.created_at)}</p>
            </li>
          ))}
        </ol>
      ) : rows.isSuccess ? (
        <p className="mt-3 text-body-sm text-on-surface-variant">Nothing logged yet. Calls, emails and status changes show up here, newest first.</p>
      ) : null}
    </Card>
  );
}

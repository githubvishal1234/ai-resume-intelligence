import { ProofIcon } from "@/components/brand/Proof";
import { ApiErrorText } from "@/components/ui/ApiErrorText";
import { Check, CheckCheck, PenLine, Plus, Sparkles, Target, Trash2, X } from "lucide-react";
import { useId, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ResumeView } from "@/components/resume/ResumeView";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { Pill } from "@/components/ui/Pill";
import { AiProgress } from "@/components/ui/AiProgress";
import { ErrorState, PageLoading } from "@/components/ui/States";
import { PAGE } from "@/constants/pages";
import { useResume } from "@/hooks/useResumes";
import {
  useAcceptClean,
  useConfirmSkill,
  useDecide,
  useDiscardTailoring,
  useFinalize,
  useFocus,
  useRewrite,
  useRewriteBullet,
  useTailoringSession,
} from "@/hooks/useTailoring";
import { ApiError } from "@/services/apiClient";
import { TIER_LABEL, type Tier } from "@/services/jobService";
import { items, text, type Bullet, type Session, type TailoringChange } from "@/services/tailoringService";
import { EvidenceList } from "@/pages/match/common";
import { PageHeader } from "@/pages/resumes/common";

// The changes that reshape the copy come first, so maximum focus is visible at the top.
const KIND_ORDER = ["add_job_skills", "headline", "summary", "reorder_sections", "add_bullet", "rewrite_bullet", "trim_bullets", "trim_projects", "trim_skills", "confirm_skill"];
// What "Focus" really does, in order (see AiProgress for how the timing is shown).
const FOCUS_STEPS = [
  "Keeping only what the job needs",
  "Rewriting the headline, summary and bullets",
  "Checking every fact against the resume",
];
const rank = (kind: string) => (KIND_ORDER.includes(kind) ? KIND_ORDER.indexOf(kind) : KIND_ORDER.length);
const ordered = (changes: TailoringChange[]) => [...changes].sort((a, b) => rank(a.kind) - rank(b.kind) || a.position - b.position);

const DECISION_PILL = {
  pending: <Pill>Not reviewed</Pill>,
  accepted: <Pill tone="matched">Accepted</Pill>,
  rejected: <Pill tone="neutral">Rejected</Pill>,
};

export function TailorReviewPage() {
  const { sessionId = "" } = useParams();
  const session = useTailoringSession(sessionId);
  if (session.isPending) return <PageLoading label="Loading proposals" />;
  if (session.isError) return <ErrorState error={session.error} onRetry={() => void session.refetch()} />;
  return <Review session={session.data} />;
}

function Review({ session: s }: { session: Session }) {
  const draft = s.status === "draft";
  const accepted = s.changes.filter((c) => c.decision === "accepted").length;
  // An archived master is a resume pasted for this session, not the user's own master.
  const base = useResume(s.master_resume_id).data;
  const from = base?.status === "archived" ? "the pasted resume" : `master version ${s.base_version}`;
  return (
    <div>
      <PageHeader
        title={`Tailor for ${s.job_title}`}
        description={`${accepted} of ${s.changes.length} changes accepted · based on ${from}`}
        back={{ to: "/tailor", label: PAGE.tailor }}
      />
      {s.master_current_version !== s.base_version && draft ? (
        <Notice tone="warning" title="Your master resume changed" className="mb-4">
          These proposals were made from version {s.base_version}; your master is now at version{" "}
          {s.master_current_version}. The tailored resume will be built from version {s.base_version}. Start a new
          session to use the latest version.
        </Notice>
      ) : null}
      {!draft ? (
        <Notice tone="info" title={s.status === "finalized" ? "This session is finished" : "This session was discarded"} className="mb-4">
          {s.status === "finalized" ? "The tailored resume was created. Changes can no longer be reviewed here." : null}
        </Notice>
      ) : null}
      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <div className="space-y-4">
          {draft && s.missing_skills.length ? <MissingSkills session={s} /> : null}
          {draft ? <StrongFocus session={s} /> : null}
          <ol className="space-y-4" aria-label="Proposed changes">
            {ordered(s.changes).map((c, i) => (
              <li key={c.id} id={`change-${c.id}`}>
                <ChangeCard session={s} change={c} index={i + 1} />
              </li>
            ))}
          </ol>
          {draft && s.bullets.length ? <BulletRewrites session={s} /> : null}
        </div>
        <div className="space-y-6">
          {draft ? <Finish session={s} accepted={accepted} /> : null}
          <Card aria-labelledby="preview-title">
            <CardHeader id="preview-title" title="Preview" description="Your master resume with the accepted changes." />
            <div className="max-h-[70vh] overflow-auto rounded-control border border-hairline p-4" tabIndex={0} aria-label="Resume preview">
              <ResumeView doc={s.preview} />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function ChangeCard({ session, change: c, index }: { session: Session; change: TailoringChange; index: number }) {
  const decide = useDecide(session.id);
  const rewrite = useRewrite(session.id);
  const draft = session.status === "draft";
  const [editing, setEditing] = useState(false);
  const current = text(c.edited) || text(c.proposed);
  const [draftText, setDraftText] = useState(current);
  const headingId = useId();
  const busy = decide.isPending || rewrite.isPending;
  const blocking = c.flags.filter((f) => f.severity !== "warn");
  const warnings = c.flags.filter((f) => f.severity === "warn");
  const failure = decide.error ?? rewrite.error;
  // A factual-check refusal is already explained by the flags shown on the card.
  const error = failure instanceof ApiError && failure.code === "FACTUAL_CHECK_FAILED" ? null : failure;

  return (
    <Card aria-labelledby={headingId}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 id={headingId} className="font-display text-headline-sm text-on-surface">
          <span className="text-on-surface-variant">{index}. </span>
          {c.title}
        </h2>
        <div className="flex flex-wrap gap-2">
          {c.source === "llm" ? <Pill tone="brand">AI rewrite</Pill> : null}
          {c.source === "user" ? <Pill tone="info">You confirmed</Pill> : null}
          {DECISION_PILL[c.decision]}
        </div>
      </div>
      <p className="mt-2 text-body-md text-on-surface-variant">{c.reason}</p>
      {c.requirements.length ? (
        <div className="mt-3">
          <p className="text-label-md text-on-surface">Serves</p>
          <ul className="mt-1 space-y-1">
            {c.requirements.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline gap-2 text-body-sm text-on-surface">
                <Pill tone={r.tier === "required" ? "brand" : "info"}>{TIER_LABEL[r.tier as Tier] ?? r.tier}</Pill>
                {r.text}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-4">
        {c.kind === "add_job_skills" ? <JobSkills session={session} change={c} /> : <Diff change={c} />}
      </div>
      {c.evidence.length ? (
        <details className="mt-3">
          <summary className="cursor-pointer py-1 text-label-md text-primary">Evidence from your resume</summary>
          <EvidenceList evidence={c.evidence} proven={!c.flags.length && c.requirements.length > 0} />
        </details>
      ) : null}
      {blocking.length ? (
        <Notice tone="critical" title="Not in your master resume" className="mt-4">
          <ul className="space-y-1">
            {blocking.map((f) => (
              <li key={`${f.kind}-${f.value}`} className="flex items-start gap-2"><ProofIcon state="missing" className="mt-1 w-6" />{f.message}</li>
            ))}
          </ul>
          <p className="mt-2">Edit the text to remove these, or reject the change.</p>
        </Notice>
      ) : null}
      {warnings.length ? (
        <Notice tone="warning" title="Check these claims" className="mt-4">
          <ul className="list-disc space-y-1 pl-5">
            {warnings.map((f) => (
              <li key={`${f.kind}-${f.value}`}>{f.message}</li>
            ))}
          </ul>
          <p className="mt-2">The AI check could not match these to your master resume. Accept only if they are true.</p>
        </Notice>
      ) : null}
      {error ? (
        <Notice tone="critical" title="That didn't work" className="mt-4">
          {error instanceof ApiError ? error.message : "Something went wrong. Please try again."}
        </Notice>
      ) : null}

      {draft && editing ? (
        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            decide.mutate(
              { changeId: c.id, decision: "accepted", editedText: draftText },
              { onSuccess: () => setEditing(false) },
            );
          }}
        >
          <label className="block text-label-md text-on-surface" htmlFor={`${headingId}-edit`}>Your wording</label>
          <Textarea id={`${headingId}-edit`} rows={5} value={draftText} onChange={(e) => setDraftText(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={decide.isPending} icon={<Check className="size-4" aria-hidden />}>Save and accept</Button>
            <Button variant="secondary" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </form>
      ) : draft ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={c.decision === "accepted" ? "secondary" : "primary"}
            disabledReason={blocking.length ? "Remove the flagged facts first" : undefined}
            loading={decide.isPending && decide.variables?.decision === "accepted"}
            disabled={busy || c.decision === "accepted"}
            icon={<Check className="size-4" aria-hidden />}
            onClick={() => decide.mutate({ changeId: c.id, decision: "accepted" })}
          >
            Accept
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy || c.decision === "rejected"}
            loading={decide.isPending && decide.variables?.decision === "rejected"}
            icon={<X className="size-4" aria-hidden />}
            onClick={() => decide.mutate({ changeId: c.id, decision: "rejected" })}
          >
            Reject
          </Button>
          {c.editable ? (
            <>
              <Button
                size="sm"
                variant="secondary"
                icon={<PenLine className="size-4" aria-hidden />}
                onClick={() => {
                  setDraftText(current);
                  setEditing(true);
                }}
              >
                Edit
              </Button>
              <Button
                size="sm"
                variant="ghost"
                loading={rewrite.isPending}
                disabledReason={session.ai.configured ? undefined : "AI rewriting is not set up yet"}
                icon={<Sparkles className="size-4" aria-hidden />}
                onClick={() => rewrite.mutate(c.id)}
              >
                Rewrite with AI
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

/** The job's skills the resume doesn't show; the user removes any they haven't used. */
function JobSkills({ session, change: c }: { session: Session; change: TailoringChange }) {
  const decide = useDecide(session.id);
  const draft = session.status === "draft";
  const all = items(c.proposed).map((i) => i.text);
  const kept = c.edited ? items(c.edited).map((i) => i.text) : all;
  const removed = all.filter((n) => !kept.includes(n));
  const setKept = (next: string[]) =>
    decide.mutate({ changeId: c.id, decision: c.decision === "accepted" && next.length ? "accepted" : "pending", keepSkills: next });
  return (
    <div>
      <Notice tone="warning" title="Keep only skills you've really used" className="mb-3">
        Everything you accept here goes on this tailored resume, and interviewers will ask about it. Remove the rest.
      </Notice>
      <p className="mb-2 text-label-md text-on-surface-variant">Adding {kept.length} of {all.length} skills</p>
      <ul className="flex flex-wrap gap-1.5" aria-label="Skills to add">
        {kept.map((name) => (
          <li key={name}>
            <span className="inline-flex items-center gap-1 rounded-full border border-hairline bg-surface-container-low py-0.5 pl-2.5 pr-1 text-body-sm text-on-surface">
              {name}
              {draft ? (
                <button
                  type="button"
                  className="rounded-full p-0.5 text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
                  aria-label={`Remove ${name}`}
                  disabled={decide.isPending}
                  onClick={() => setKept(kept.filter((k) => k !== name))}
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      {draft && removed.length ? (
        <div className="mt-3">
          <p className="mb-1 text-label-sm text-on-surface-variant">Removed (click to add back)</p>
          <ul className="flex flex-wrap gap-1.5" aria-label="Removed skills">
            {removed.map((name) => (
              <li key={name}>
                <button
                  type="button"
                  className="rounded-full border border-dashed border-hairline px-2.5 py-0.5 text-body-sm text-on-surface-variant line-through hover:text-on-surface"
                  aria-label={`Add ${name} back`}
                  disabled={decide.isPending}
                  onClick={() => setKept(all.filter((n) => kept.includes(n) || n === name))}
                >
                  {name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {decide.isError ? (
        <Notice tone="critical" title="That didn't work" className="mt-3">
          <ApiErrorText error={decide.error} />
        </Notice>
      ) : null}
    </div>
  );
}

function Diff({ change: c }: { change: TailoringChange }) {
  if (c.kind === "summary" || c.kind === "rewrite_bullet" || c.kind === "headline" || c.kind === "add_bullet") {
    return (
      <div className="grid gap-3 md:grid-cols-2">
        <Block label="Now">{text(c.original) || <span className="text-on-surface-variant">None</span>}</Block>
        <Block label={c.edited ? "Your edit" : "Proposed"} highlight>{text(c.edited) || text(c.proposed)}</Block>
      </div>
    );
  }
  if (c.kind === "trim_bullets" || c.kind === "trim_projects" || c.kind === "trim_skills") {
    const kept = new Set(items(c.proposed).map((i) => i.text));
    const left = items(c.original).filter((i) => !kept.has(i.text));
    return (
      <div className="grid gap-3 md:grid-cols-2">
        <Block label="Kept in this copy"><OrderedList values={[...kept]} /></Block>
        <Block label="Left out of this copy" highlight>
          <ul className="list-disc space-y-1 pl-5">{left.map((i) => <li key={i.text} className="line-through decoration-on-surface-variant/60">{i.text}</li>)}</ul>
        </Block>
      </div>
    );
  }
  if (c.kind === "reorder_sections") {
    return (
      <Block label="Section order in this copy" highlight>
        <OrderedList values={items(c.proposed).map((i) => i.text)} />
      </Block>
    );
  }
  if (c.kind === "confirm_skill") {
    const note = typeof c.proposed.note === "string" ? c.proposed.note : "";
    return (
      <div>
        <ul className="flex flex-wrap gap-1.5">
          {items(c.proposed).map((i) => <li key={i.text}><Pill tone="matched">+ {i.text}</Pill></li>)}
        </ul>
        {note ? <p className="mt-2 text-body-sm text-on-surface-variant">Where you used it: {note}</p> : null}
      </div>
    );
  }
  if (c.kind === "add_skills") {
    return (
      <div>
        <p className="mb-2 text-label-md text-on-surface-variant">Added to your skills list</p>
        <ul className="flex flex-wrap gap-1.5">
          {items(c.proposed).map((i) => (
            <li key={i.text}><Pill tone="matched">+ {i.text}</Pill></li>
          ))}
        </ul>
      </div>
    );
  }
  const before = items(c.original);
  const after = items(c.proposed);
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Block label="Now"><OrderedList values={before.map((i) => i.text)} /></Block>
      <Block label="Proposed order" highlight>
        <OrderedList values={after.map((i) => i.text)} moved={after.map((i, n) => before[n]?.text !== i.text)} />
      </Block>
    </div>
  );
}

function BulletRewrites({ session: s }: { session: Session }) {
  const rewrite = useRewriteBullet(s.id);
  const id = useId();
  const roles: { role: string; bullets: Bullet[] }[] = [];
  for (const b of s.bullets) {
    const last = roles[roles.length - 1];
    if (last && last.bullets[0]?.experience_id === b.experience_id) last.bullets.push(b);
    else roles.push({ role: b.role, bullets: [b] });
  }
  const position = new Map(ordered(s.changes).map((c, i) => [c.id, i + 1]));
  return (
    <Card aria-labelledby={`${id}-title`}>
      <CardHeader
        id={`${id}-title`}
        title="Reword a bullet with AI"
        description="Pick a bullet from your master resume. The new wording is added above as a change to review, and it is checked against your master resume like every other change."
      />
      {!s.ai.configured ? (
        <Notice tone="info" title="AI rewriting is not set up yet" className="mb-4">
          An administrator has to connect an AI provider before bullets can be reworded.
        </Notice>
      ) : null}
      {rewrite.isError ? (
        <Notice tone="critical" title="That didn't work" className="mb-4">
          <ApiErrorText error={rewrite.error} />
        </Notice>
      ) : null}
      <div className="space-y-4">
        {roles.map((r) => (
          <section key={r.bullets[0]?.experience_id} aria-label={r.role}>
            <h3 className="text-label-md text-on-surface">{r.role}</h3>
            <ul className="mt-2 space-y-2">
              {r.bullets.map((b) => {
                const n = b.change_id ? position.get(b.change_id) : undefined;
                const pending =
                  rewrite.isPending &&
                  rewrite.variables?.experienceId === b.experience_id &&
                  rewrite.variables.index === b.index;
                return (
                  <li
                    key={b.index}
                    className="flex flex-col gap-2 rounded-control border border-hairline p-3 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 text-body-md text-on-surface">
                      <p id={`${id}-b-${b.experience_id}-${b.index}`} className="break-words">{b.text}</p>
                      {n ? <p className="mt-1 text-body-sm text-on-surface-variant">Reworded as change {n}.</p> : null}
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="shrink-0"
                      loading={pending}
                      disabled={rewrite.isPending && !pending}
                      disabledReason={s.ai.configured ? undefined : "AI rewriting is not set up yet"}
                      icon={<Sparkles className="size-4" aria-hidden />}
                      aria-describedby={`${id}-b-${b.experience_id}-${b.index}`}
                      onClick={() =>
                        rewrite.mutate(
                          { experienceId: b.experience_id, index: b.index },
                          {
                            onSuccess: (next) => {
                              const changeId = next.bullets.find(
                                (x) => x.experience_id === b.experience_id && x.index === b.index,
                              )?.change_id;
                              if (changeId) document.getElementById(`change-${changeId}`)?.scrollIntoView?.({ block: "start" });
                            },
                          },
                        )
                      }
                    >
                      {b.change_id ? "Rewrite again" : "Rewrite with AI"}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </Card>
  );
}

function MissingSkills({ session: s }: { session: Session }) {
  const confirm = useConfirmSkill(s.id);
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [where, setWhere] = useState("");
  const id = useId();
  return (
    <Card aria-labelledby={`${id}-title`}>
      <CardHeader
        id={`${id}-title`}
        title={`This job asks for ${s.missing_skills.length} skill${s.missing_skills.length === 1 ? "" : "s"} your resume doesn't show`}
        description="Tell us about the ones you've used: where, and what you did. Each becomes a bullet under that role in this tailored copy, and Maximum focus polishes the wording. Your master resume stays as it is."
      />
      {confirm.isError ? (
        <Notice tone="critical" title="That didn't work" className="mb-4">
          <ApiErrorText error={confirm.error} />
        </Notice>
      ) : null}
      <ul className="space-y-2">
        {s.missing_skills.map((skill) => (
          <li key={skill} className="rounded-control border border-hairline p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-body-md font-semibold text-on-surface">{skill}</span>
              {open !== skill ? (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Plus className="size-4" aria-hidden />}
                  onClick={() => {
                    setOpen(skill);
                    setNote("");
                    setWhere(s.places[0]?.id ?? "");
                  }}
                >
                  I've used this
                </Button>
              ) : null}
            </div>
            {open === skill ? (
              <form
                className="mt-3 space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  confirm.mutate({ skill, note, where }, { onSuccess: () => setOpen(null) });
                }}
              >
                <Field label={`Where did you use ${skill}?`}>
                  {({ id: fieldId, describedBy }) => (
                    <Select id={fieldId} aria-describedby={describedBy} value={where} onChange={(e) => setWhere(e.target.value)}>
                      {s.places.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                      <option value="">Somewhere else (course, personal practice)</option>
                    </Select>
                  )}
                </Field>
                <Field
                  label={`What did you do with ${skill}?`}
                  hint={where ? "Your own words, with any real numbers, like “built a Spring Boot service for leave requests used by 200 staff”." : "Optional. Without a role or project it's added to your skills only."}
                >
                  {({ id: fieldId, describedBy }) => (
                    <Textarea id={fieldId} aria-describedby={describedBy} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
                  )}
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" size="sm" loading={confirm.isPending} icon={<Check className="size-4" aria-hidden />}>Add {skill}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setOpen(null)}>Cancel</Button>
                </div>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-body-sm text-on-surface-variant">
        Only add skills you really have; interviewers will ask about them. Don&apos;t have one yet? The{" "}
        <Link to="/proofs" className="font-semibold text-primary underline">{PAGE.proofs}</Link> helps you build evidence for it.
      </p>
    </Card>
  );
}

function StrongFocus({ session: s }: { session: Session }) {
  const focus = useFocus(s.id);
  const id = useId();
  const done = s.changes.some((c) => c.kind === "headline");
  // Focus ran (it adds the headline) but nothing came back from the AI: that step failed.
  const aiMissed = s.ai.configured && done && !focus.isPending && !s.changes.some((c) => c.source === "llm");
  return (
    <Card aria-labelledby={`${id}-title`}>
      <CardHeader
        id={`${id}-title`}
        title="Maximum focus"
        description="Keep only what serves this job: a headline, a rewritten summary and bullets, and only the bullets, projects and skills the job relates to (every role stays). Nothing new is invented, and every change is yours to review."
      />
      {!s.ai.configured ? (
        <Notice tone="info" title="AI rewriting is not set up" className="mb-4">
          You'll get the headline, order and removals; the summary and bullets keep their wording.
        </Notice>
      ) : null}
      {aiMissed ? (
        <Notice tone="info" title="The AI rewrite didn't run this time" className="mb-4">
          The AI was probably busy (free plans allow only a few requests a minute), so only the
          headline, order and removals changed. Wait a minute, then click Focus again.
        </Notice>
      ) : null}
      {focus.isError ? (
        <Notice tone="critical" title="That didn't work" className="mb-4">
          <ApiErrorText error={focus.error} />
        </Notice>
      ) : null}
      {focus.isSuccess ? (
        <Notice tone="success" title="Focus changes are ready" className="mb-4">
          The headline, summary, reworded bullets and removals are listed first below. Review each one.
        </Notice>
      ) : null}
      <Button loading={focus.isPending} icon={<Target className="size-4" aria-hidden />} onClick={() => focus.mutate()}>
        {done ? "Focus again" : "Focus on this job"}
      </Button>
      {focus.isPending ? (
        <div className="mt-4"><AiProgress title="Focusing on this job" seconds={30} steps={FOCUS_STEPS} /></div>
      ) : null}
      {s.missing_skills.length ? (
        <p className="mt-2 text-body-sm text-on-surface-variant">Confirm any skills you have first, so the rewrite can use them.</p>
      ) : null}
    </Card>
  );
}

function Block({ label, highlight, children }: { label: string; highlight?: boolean; children: React.ReactNode }) {
  return (
    <div className={highlight ? "rounded-control border border-primary-fixed-dim bg-primary-fixed/30 p-3" : "rounded-control border border-hairline bg-surface-container-low p-3"}>
      <p className="mb-1 text-label-sm text-on-surface-variant">{label}</p>
      <div className="text-body-md text-on-surface">{children}</div>
    </div>
  );
}

function OrderedList({ values, moved }: { values: string[]; moved?: boolean[] }) {
  return (
    <ol className="list-decimal space-y-1 pl-5">
      {values.map((v, i) => (
        <li key={`${v}-${i}`} className={moved?.[i] ? "font-medium" : undefined}>
          {v}
          {moved?.[i] ? <span className="sr-only"> (moved)</span> : null}
        </li>
      ))}
    </ol>
  );
}

function Finish({ session: s, accepted }: { session: Session; accepted: number }) {
  const finalize = useFinalize(s.id);
  // Started from Apply Assist: go back there once the tailored resume exists.
  const next = useSearchParams()[0].get("next");
  const back = next && next.startsWith("/") && !next.startsWith("//") ? next : null;
  const discard = useDiscardTailoring(s.id);
  const acceptClean = useAcceptClean(s.id);
  const clean = s.changes.filter((c) => c.decision === "pending" && !c.flags.length && c.kind !== "add_job_skills").length;
  const navigate = useNavigate();
  const [title, setTitle] = useState(`${s.job_title}${s.job_company ? ` (${s.job_company})` : ""}`.slice(0, 200));
  const id = useId();
  return (
    <Card aria-labelledby={`${id}-title`}>
      <CardHeader id={`${id}-title`} title="Create the tailored resume" description="Your master resume stays exactly as it is." />
      {finalize.isError ? (
        <Notice tone="critical" title="Could not create it" className="mb-4">
          {finalize.error instanceof ApiError ? finalize.error.message : "Something went wrong. Please try again."}
        </Notice>
      ) : null}
      <div className="space-y-1.5">
        <label htmlFor={`${id}-name`} className="block text-label-md text-on-surface">Name</label>
        <Input id={`${id}-name`} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          loading={finalize.isPending}
          disabledReason={accepted === 0 ? "Accept at least one change first" : undefined}
          onClick={() =>
            finalize.mutate(title.trim() || undefined, {
              onSuccess: (done) =>
                done.result_resume_id &&
                (back ? navigate(back) : navigate(`/resumes/${done.result_resume_id}`, { state: { created: true } })),
            })
          }
        >
          Create tailored resume
        </Button>
        {clean ? (
          <Button variant="secondary" loading={acceptClean.isPending} icon={<CheckCheck className="size-4" aria-hidden />} onClick={() => acceptClean.mutate()}>
            Accept {clean} with no flags
          </Button>
        ) : null}
        <Button
          variant="ghost"
          loading={discard.isPending}
          icon={<Trash2 className="size-4" aria-hidden />}
          onClick={() => discard.mutate(undefined, { onSuccess: () => navigate("/tailor", { replace: true }) })}
        >
          Discard session
        </Button>
      </div>
    </Card>
  );
}

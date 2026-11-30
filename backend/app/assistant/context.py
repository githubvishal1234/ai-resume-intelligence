"""The facts the career assistant may use: the user's own resume, saved jobs, matches and
applications, as plain text. Owner-scoped queries only; nothing from another user can enter.

Kept compact (the model's context is shared with the conversation), and every item carries the
app page it lives on, so the assistant can link to it. `known_ids` lists the ids written here:
a link the model returns is kept only if its id is one of them.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Application, Job, JobMatch, Resume, ResumeVersion
from app.models.application import CLOSED_STATUSES
from app.resumes.content import ResumeContent

MAX_JOBS = 15
MAX_APPLICATIONS = 20
MAX_BULLETS = 4


@dataclass
class Context:
    text: str
    known_ids: set[str] = field(default_factory=set)


def _resume_lines(resume: Resume, content: ResumeContent) -> list[str]:
    c = content
    lines = [f"MASTER RESUME (page /resumes/{resume.id}, version {resume.current_version})"]
    if c.contact.headline:
        lines.append(f"Headline: {c.contact.headline}")
    if c.contact.location:
        lines.append(f"Location: {c.contact.location}")
    if c.summary:
        lines.append(f"Summary: {c.summary}")
    for e in c.experience:
        when = " - ".join(p for p in (e.start_date, "Present" if e.current else e.end_date) if p)
        lines.append(f"Role: {e.title} at {e.company} ({when})".replace(" at  ", " "))
        lines += [f"  - {b}" for b in e.bullets[:MAX_BULLETS]]
    for p in c.projects:
        lines.append(f"Project: {p.name} ({', '.join(p.technologies)})")
        lines += [f"  - {b}" for b in p.bullets[:2]]
    if c.skills:
        lines.append("Skills: " + ", ".join(s.name for s in c.skills))
    for ed in c.education:
        lines.append(f"Education: {ed.degree} {ed.field_of_study}, {ed.institution}".strip())
    for cert in c.certifications:
        lines.append(f"Certification: {cert.name}")
    return lines


def build_context(db: Session, owner_id: uuid.UUID, today: date | None = None) -> Context:
    today = today or date.today()
    ctx = Context(text="")
    lines: list[str] = [f"TODAY: {today.isoformat()}"]

    resumes = list(
        db.scalars(select(Resume).where(Resume.owner_id == owner_id, Resume.status == "active"))
    )
    master = next((r for r in resumes if r.kind == "master"), None)
    if master is not None:
        version = db.scalar(
            select(ResumeVersion).where(
                ResumeVersion.resume_id == master.id,
                ResumeVersion.version == master.current_version,
            )
        )
        if version is not None:
            lines += _resume_lines(master, ResumeContent.model_validate(version.content))
            ctx.known_ids.add(str(master.id))
    else:
        lines.append(
            "MASTER RESUME: none yet (build one at /resumes/new or upload at /resumes/upload)"
        )
    tailored = [r for r in resumes if r.kind == "tailored"]
    if tailored:
        lines.append("TAILORED RESUMES:")
        for r in tailored[:10]:
            lines.append(f"- {r.title} (page /resumes/{r.id})")
            ctx.known_ids.add(str(r.id))

    jobs = list(
        db.scalars(
            select(Job)
            .where(Job.owner_id == owner_id)
            .order_by(Job.created_at.desc())
            .limit(MAX_JOBS)
        )
    )
    matches: dict[uuid.UUID, JobMatch] = {}
    for row in db.scalars(
        select(JobMatch).where(JobMatch.owner_id == owner_id).order_by(JobMatch.created_at.desc())
    ):
        matches.setdefault(row.job_id, row)
    lines.append("SAVED JOBS:" if jobs else "SAVED JOBS: none yet (they can add one at /jobs/new)")
    for j in jobs:
        ctx.known_ids.add(str(j.id))
        head = (
            f"- {j.title}"
            + (f" at {j.company}" if j.company else "")
            + (f", {j.location}" if j.location else "")
        )
        m = matches.get(j.id)
        if m is None:
            lines.append(f"{head} (page /jobs/{j.id}; not matched yet: /jobs/{j.id}/match)")
            continue
        gaps = [g for g in m.result.get("skills", []) if g.get("status") != "strong"]
        missing = [g["skill"] for g in gaps if g.get("status") == "missing"][:8]
        listed = [g["skill"] for g in gaps if g.get("status") == "partial"][:8]
        lines.append(
            f"{head} (page /jobs/{j.id}; match score {m.overall}/100 at /jobs/{j.id}/match; "
            f"skill gaps at /jobs/{j.id}/gaps)"
        )
        if missing:
            lines.append(f"  missing from the resume: {', '.join(missing)}")
        if listed:
            lines.append(f"  only listed, not shown in a role or project: {', '.join(listed)}")

    apps = list(
        db.scalars(
            select(Application)
            .where(Application.owner_id == owner_id)
            .order_by(Application.updated_at.desc())
            .limit(MAX_APPLICATIONS)
        )
    )
    lines.append("APPLICATIONS:" if apps else "APPLICATIONS: none tracked yet (/applications/new)")
    for a in apps:
        ctx.known_ids.add(str(a.id))
        due = (
            a.follow_up_on is not None
            and a.follow_up_on <= today
            and a.status not in CLOSED_STATUSES
        )
        bits = [f"status {a.status}"]
        if a.applied_on:
            bits.append(f"applied {a.applied_on.isoformat()}")
        if a.follow_up_on:
            bits.append(f"follow-up {a.follow_up_on.isoformat()}" + (" (DUE)" if due else ""))
        lines.append(f"- {a.role} at {a.company} (page /applications/{a.id}; {', '.join(bits)})")

    ctx.text = "\n".join(lines)
    return ctx

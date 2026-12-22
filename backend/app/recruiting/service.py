"""Vendor requirements, clients, talent pool and pipeline; and what a client company sees.

Every read and change is limited to the caller's own data: a vendor to its own clients,
requirements and pool; a client user to profiles forwarded to their own company.
"""

from __future__ import annotations

import logging
import secrets
import uuid
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import delete, func, or_, select, true, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.errors import AppError, NotFound
from app.jobs.analyzer import JobAnalysis, analyze_job
from app.mail.base import EmailNotConfigured, EmailSendFailed, get_email_sender
from app.matching.matcher import experience_years, match
from app.models import ApplicantActivity, Client, JobApplicant, PoolCandidate, RecruiterJob, User
from app.output.pdf import render_pdf
from app.output.templates import TEMPLATES
from app.resumes.content import Contact, ResumeContent
from app.resumes.extraction import extract_text, safe_display_name
from app.resumes.parser import parse_resume
from app.storage.base import StorageBackend

logger = logging.getLogger(__name__)

# What the vendor can set directly; "interested" comes from recording consent, "forwarded"
# from forwarding.
VENDOR_STATUSES = ("new", "contacted", "not_interested", "rejected")
CLIENT_DECISIONS = ("interview", "selected", "rejected")
MATCH_LIMIT = 25
DECISION_WORDS = {"interview": "Interview", "selected": "Selected", "rejected": "Rejected"}
STATUS_WORDS = {
    "new": "New",
    "contacted": "Contacted",
    "not_interested": "Not interested",
    "rejected": "Rejected",
}
INTERVIEW_FIELDS = ("interview_at", "interview_round", "interview_note")
# What a client company saw and decided about a forwarded candidate.
SENT_FIELDS = ("forwarded_at", "client_status", "client_feedback", *INTERVIEW_FIELDS)
JOB_DETAILS = ("openings", "deadline", "priority")


def interview_text(person: JobApplicant) -> str:
    """'Round 1 · Fri 05 Dec 2026, 10:00 · Google Meet', or '' when none is set."""
    when = f"{person.interview_at:%a %d %b %Y, %H:%M}" if person.interview_at else ""
    return " · ".join(p for p in (person.interview_round, when, person.interview_note) if p)


class JobClosed(AppError):
    status_code = 409
    code = "JOB_CLOSED"
    message = "This job is no longer taking applications."


class AlreadyApplied(AppError):
    status_code = 409
    code = "ALREADY_APPLIED"
    message = "You have already applied for this job with this email."


class ConsentRequired(AppError):
    status_code = 422
    code = "CONSENT_REQUIRED"
    message = "Please agree to share your details with the recruiter."


class AlreadyInPipeline(AppError):
    status_code = 409
    code = "ALREADY_IN_PIPELINE"
    message = "This candidate is already in this requirement's pipeline."


class EmailNeeded(AppError):
    status_code = 422
    code = "CANDIDATE_EMAIL_NEEDED"
    message = "Add the candidate's email first: it's how you'll reach them."


class ForwardNotAllowed(AppError):
    status_code = 409
    code = "FORWARD_NOT_ALLOWED"
    message = "Record the candidate's interest and consent first, and set the requirement's client."


def _score(content: ResumeContent, analysis: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    result = match(content, JobAnalysis.model_validate(analysis), date.today())
    return result.overall, result.model_dump(mode="json")


def file_key(job_id: uuid.UUID, applicant_id: uuid.UUID, name: str) -> str:
    return f"applicants/{job_id}/{applicant_id}/{safe_display_name(name)}"


def pool_key(vendor_id: uuid.UUID, candidate_id: uuid.UUID, name: str) -> str:
    return f"pool/{vendor_id}/{candidate_id}/{safe_display_name(name)}"


def required_summary(m: dict[str, Any]) -> tuple[int, int, list[str]]:
    """(required met, required total, required skills missing) from a stored match."""
    required = [r for r in m.get("requirements", []) if r.get("tier") == "required"]
    missing = [
        s["skill"]
        for s in m.get("skills", [])
        if s.get("status") == "missing"
        and s.get("tier") == "required"
        and not s.get("covered_by_alternative")
    ]
    return sum(1 for r in required if r.get("status") == "strong"), len(required), missing


class RecruitingService:
    def __init__(self, db: Session, settings: Settings, storage: StorageBackend) -> None:
        self.db = db
        self.settings = settings
        self.storage = storage

    def _notify(self, users: list[User], template: str, path: str, **context: Any) -> None:
        """Emails each user, best effort: no email set up, or a failed send, changes nothing."""
        base = (self.settings.app_base_url or "").rstrip("/")
        for user in users:
            try:
                get_email_sender(self.settings).send(
                    user.email,
                    template,
                    {**context, "display_name": user.display_name, "link": f"{base}{path}"},
                )
            except (EmailNotConfigured, EmailSendFailed):
                return
            except Exception:  # an alert must never undo the action that triggered it
                logger.exception("recruiting.notify_failed", extra={"template": template})
                return

    def _log(self, person: JobApplicant, kind: str, text: str, author: str) -> None:
        """Adds a line to the candidate's history (committed with the change it records)."""
        self.db.add(
            ApplicantActivity(
                applicant_id=person.id, kind=kind, text=text[:1000], author=author[:120]
            )
        )

    def _clear_forwarding(
        self, job_ids: list[uuid.UUID], why: str, author: str, *, sent_only: bool = False
    ) -> None:
        """A candidate agrees to one client company. When a requirement's client goes or changes,
        what was agreed and sent is cleared, so the next client sees no one until consent is
        recorded again and the candidate is forwarded again. History keeps what happened.
        sent_only: keep consent recorded before any client was named; clear only what was sent."""
        if not job_ids:
            return
        sent = JobApplicant.forwarded_at.is_not(None)
        for person in self.db.scalars(
            select(JobApplicant).where(
                JobApplicant.job_id.in_(job_ids),
                sent if sent_only else or_(sent, JobApplicant.consent_at.is_not(None)),
            )
        ):
            if person.forwarded_at is not None:  # the old client's decision and interview too
                for field in SENT_FIELDS:
                    setattr(person, field, None)
            person.consent_at = person.consent_note = None
            if person.status in ("interested", "forwarded"):
                person.status = "contacted"
            self._log(person, "event", why, author)

    def _set_interview(self, person: JobApplicant, interview: dict[str, Any]) -> bool:
        """Applies the given interview fields (None or '' clears one); True if any changed."""
        before = tuple(getattr(person, f) for f in INTERVIEW_FIELDS)
        for field in INTERVIEW_FIELDS:
            if field in interview:
                value = interview[field]
                if isinstance(value, str):
                    value = value.strip()[: 60 if field == "interview_round" else 300] or None
                setattr(person, field, value)
        return tuple(getattr(person, f) for f in INTERVIEW_FIELDS) != before

    def activities(self, owner: User, applicant_id: uuid.UUID) -> list[ApplicantActivity]:
        person, _ = self.applicant(owner, applicant_id)
        return list(
            self.db.scalars(
                select(ApplicantActivity)
                .where(ApplicantActivity.applicant_id == person.id)
                .order_by(ApplicantActivity.created_at.desc())
            )
        )

    def add_activity(
        self, owner: User, applicant_id: uuid.UUID, *, kind: str, text: str, author: str
    ) -> ApplicantActivity:
        person, _ = self.applicant(owner, applicant_id)
        row = ApplicantActivity(
            applicant_id=person.id, kind=kind, text=text.strip()[:1000], author=author[:120]
        )
        self.db.add(row)
        self.db.commit()
        return row

    # ---- the agency's team ---------------------------------------------------------------
    def team(self, owner: User) -> list[User]:
        return list(
            self.db.scalars(
                select(User).where(User.team_owner_id == owner.id).order_by(User.created_at)
            )
        )

    def team_invite(self, owner: User, *, new: bool = False) -> str:
        if new or not owner.team_invite_token:
            owner.team_invite_token = secrets.token_urlsafe(24)
            self.db.commit()
        return owner.team_invite_token

    def remove_member(self, owner: User, member_id: uuid.UUID) -> None:
        """The colleague loses access to the agency's data; their account stays."""
        member = self.db.get(User, member_id)
        if member is None or member.team_owner_id != owner.id:
            raise NotFound()
        member.team_owner_id = None
        self.db.commit()

    def team_by_invite(self, token: str) -> User:
        owner = self.db.scalar(
            select(User).where(
                User.team_invite_token == token,
                User.account_type == "recruiter",
                User.team_owner_id.is_(None),
                User.is_active == true(),
            )
        )
        if owner is None:
            raise NotFound()
        return owner

    # ---- reports -------------------------------------------------------------------------
    def report(self, owner: User) -> list[dict[str, Any]]:
        """Per client: open requirements and how candidates moved through the pipeline."""
        # ponytail: counted in Python over the agency's rows; move to SQL if agencies get big.
        names = {
            c.id: c.name
            for c in self.db.scalars(select(Client).where(Client.vendor_id == owner.id))
        }
        jobs = list(self.db.scalars(select(RecruiterJob).where(RecruiterJob.owner_id == owner.id)))
        people = (
            list(
                self.db.scalars(
                    select(JobApplicant).where(JobApplicant.job_id.in_([j.id for j in jobs]))
                )
            )
            if jobs
            else []
        )
        job_client = {j.id: j.client_id for j in jobs}
        rows: dict[uuid.UUID | None, dict[str, Any]] = {}

        def row(client_id: uuid.UUID | None) -> dict[str, Any]:
            return rows.setdefault(
                client_id,
                {
                    "client_id": client_id,
                    "client_name": names.get(client_id) if client_id else None,
                    "open_requirements": 0,
                    "openings": 0,
                    "pipeline": 0,
                    "contacted": 0,
                    "forwarded": 0,
                    "interview": 0,
                    "selected": 0,
                    "rejected": 0,
                    "days_to_forward": [],
                },
            )

        for client_id in names:
            row(client_id)
        for j in jobs:
            r = row(j.client_id)
            if j.status == "open":
                r["open_requirements"] += 1
                r["openings"] += j.openings or 1
        for p in people:
            r = row(job_client[p.job_id])
            r["pipeline"] += 1
            if p.status != "new":
                r["contacted"] += 1
            if p.forwarded_at:
                r["forwarded"] += 1
                r["days_to_forward"].append((p.forwarded_at - p.created_at).total_seconds() / 86400)
            if p.client_status in ("interview", "selected", "rejected"):
                r[p.client_status] += 1
        out = []
        for r in rows.values():
            days = r.pop("days_to_forward")
            r["avg_days_to_forward"] = round(sum(days) / len(days), 1) if days else None
            out.append(r)
        return sorted(out, key=lambda r: (r["client_name"] is None, r["client_name"] or ""))

    def _client_staff(self, client_id: uuid.UUID) -> list[User]:
        return list(
            self.db.scalars(
                select(User).where(User.client_id == client_id, User.is_active == true())
            )
        )

    def _drop_files(self, keys: list[str]) -> None:
        for key in keys:
            try:
                self.storage.delete(key)
            except Exception:  # the rows are gone; a leftover file is logged, not fatal
                logger.warning("recruiting: stored file not removed", extra={"key": key})

    # ---- clients (vendor) ----------------------------------------------------------------
    def clients(self, vendor: User) -> list[tuple[Client, int, int]]:
        """Each client with its requirement count and how many of its staff have joined."""
        rows = list(
            self.db.scalars(
                select(Client).where(Client.vendor_id == vendor.id).order_by(Client.name)
            )
        )
        ids = [c.id for c in rows]
        jobs = (
            dict(
                self.db.execute(
                    select(RecruiterJob.client_id, func.count())
                    .where(RecruiterJob.client_id.in_(ids))
                    .group_by(RecruiterJob.client_id)
                ).all()
            )
            if ids
            else {}
        )
        members = (
            dict(
                self.db.execute(
                    select(User.client_id, func.count())
                    .where(User.client_id.in_(ids))
                    .group_by(User.client_id)
                ).all()
            )
            if ids
            else {}
        )
        return [(c, int(jobs.get(c.id, 0)), int(members.get(c.id, 0))) for c in rows]

    def client(self, vendor: User, client_id: uuid.UUID) -> Client:
        client = self.db.get(Client, client_id)
        if client is None or client.vendor_id != vendor.id:
            raise NotFound()
        return client

    def create_client(self, vendor: User, name: str) -> Client:
        client = Client(vendor_id=vendor.id, name=name, invite_token=secrets.token_urlsafe(24))
        self.db.add(client)
        self.db.commit()
        return client

    def reset_invite(self, vendor: User, client_id: uuid.UUID) -> Client:
        """A new invite link; the old one stops working. People who joined keep access."""
        client = self.client(vendor, client_id)
        client.invite_token = secrets.token_urlsafe(24)
        self.db.commit()
        return client

    def delete_client(self, vendor: User, client_id: uuid.UUID, actor: str | None = None) -> None:
        """Removes the client and its staff accounts; its requirements stay, without a client,
        and what candidates agreed to for this client is cleared."""
        client = self.client(vendor, client_id)
        jobs = select(RecruiterJob.id).where(RecruiterJob.client_id == client.id)
        self._clear_forwarding(
            list(self.db.scalars(jobs)),
            f"{client.name} was removed: record consent again before forwarding",
            actor or vendor.display_name,
        )
        self.db.execute(delete(User).where(User.client_id == client.id))
        self.db.execute(
            update(RecruiterJob).where(RecruiterJob.client_id == client.id).values(client_id=None)
        )
        self.db.delete(client)
        self.db.commit()

    def invite(self, token: str) -> tuple[Client, User]:
        client = self.db.scalar(select(Client).where(Client.invite_token == token))
        if client is None:
            raise NotFound()
        vendor = self.db.get(User, client.vendor_id)
        if vendor is None:
            raise NotFound()
        return client, vendor

    # ---- requirements (vendor) -----------------------------------------------------------
    def jobs(self, owner: User) -> list[tuple[RecruiterJob, int, int]]:
        """Each requirement with its pipeline size and how many are still new."""
        rows = list(
            self.db.scalars(
                select(RecruiterJob)
                .where(RecruiterJob.owner_id == owner.id)
                .order_by(RecruiterJob.created_at.desc())
            )
        )
        counts: dict[uuid.UUID, tuple[int, int]] = {}
        if rows:
            for job_id, status, n in self.db.execute(
                select(JobApplicant.job_id, JobApplicant.status, func.count())
                .where(JobApplicant.job_id.in_([j.id for j in rows]))
                .group_by(JobApplicant.job_id, JobApplicant.status)
            ):
                total, new = counts.get(job_id, (0, 0))
                counts[job_id] = (total + int(n), new + (int(n) if status == "new" else 0))
        return [(j, *counts.get(j.id, (0, 0))) for j in rows]

    def job(self, owner: User, job_id: uuid.UUID) -> RecruiterJob:
        job = self.db.get(RecruiterJob, job_id)
        if job is None or job.owner_id != owner.id:
            raise NotFound()
        return job

    def client_name(self, client_id: uuid.UUID | None) -> str | None:
        client = self.db.get(Client, client_id) if client_id else None
        return client.name if client else None

    def create_job(
        self,
        owner: User,
        *,
        title: str,
        company: str | None,
        location: str | None,
        description: str,
        client_id: uuid.UUID | None = None,
        added_by_client: bool = False,
        details: dict[str, Any] | None = None,
    ) -> RecruiterJob:
        client = self.client(owner, client_id) if client_id else None
        # The posting shows the client's name when there is one: it's their job.
        company_name = (
            (client.name if client else None) or company or owner.company_name or ""
        ).strip() or "Our company"
        job = RecruiterJob(
            owner_id=owner.id,
            client_id=client.id if client else None,
            title=title,
            company=company_name,
            location=location or None,
            description=description,
            analysis=analyze_job(description, title, company_name).model_dump(mode="json"),
            apply_token=secrets.token_urlsafe(24),
            added_by_client=added_by_client,
        )
        for field, value in (details or {}).items():
            if field in JOB_DETAILS and value is not None:
                setattr(job, field, value)
        self.db.add(job)
        self.db.commit()
        return job

    def update_job(
        self,
        owner: User,
        job_id: uuid.UUID,
        *,
        title: str | None = None,
        location: str | None = None,
        description: str | None = None,
        status: str | None = None,
        client_id: uuid.UUID | None = None,
        details: dict[str, Any] | None = None,
        actor: str | None = None,
    ) -> RecruiterJob:
        """details: openings, deadline, priority; None clears openings or deadline."""
        job = self.job(owner, job_id)
        for field, value in (details or {}).items():
            if field in JOB_DETAILS:
                setattr(
                    job, field, value if value is not None or field != "priority" else job.priority
                )
        if title is not None:
            job.title = title
        if location is not None:
            job.location = location or None
        if status is not None:
            job.status = status
        if client_id is not None:
            client = self.client(owner, client_id)
            if client.id != job.client_id:
                # From no client, only what was sent goes: profiles forwarded to a client that
                # was removed before this rule existed.
                before = self.client_name(job.client_id)
                self._clear_forwarding(
                    [job.id],
                    f"Client changed{f' from {before}' if before else ''} to {client.name}:"
                    " record consent again before forwarding",
                    actor or owner.display_name,
                    sent_only=job.client_id is None,
                )
            job.client_id, job.company = client.id, client.name
        if description is not None and description != job.description:
            job.description = description
            job.analysis = analyze_job(description, job.title, job.company).model_dump(mode="json")
            # The requirements changed, so everyone in the pipeline is scored again.
            for person in self.db.scalars(
                select(JobApplicant).where(JobApplicant.job_id == job.id)
            ):
                content = ResumeContent.model_validate(person.resume_content)
                person.score, person.match = _score(content, job.analysis)
        self.db.commit()
        return job

    def delete_job(self, owner: User, job_id: uuid.UUID) -> None:
        job = self.job(owner, job_id)
        keys = list(
            self.db.scalars(select(JobApplicant.file_key).where(JobApplicant.job_id == job.id))
        )
        self.db.delete(job)
        self.db.commit()
        self._drop_files(keys)

    # ---- talent pool (vendor) ------------------------------------------------------------
    def pool(
        self, vendor: User, q: str = "", min_years: float | None = None
    ) -> list[PoolCandidate]:
        """Every word of `q` must appear in the name, email, summary, skills or experience."""
        # ponytail: filtered in Python, since skills live in the resume JSON; a search index
        # is the upgrade if pools reach many thousands.
        rows = list(
            self.db.scalars(
                select(PoolCandidate)
                .where(PoolCandidate.vendor_id == vendor.id)
                .order_by(PoolCandidate.created_at.desc())
            )
        )
        terms = q.lower().split()
        if not terms and min_years is None:
            return rows
        today = date.today()
        found = []
        for c in rows:
            content = ResumeContent.model_validate(c.resume_content)
            if terms:
                hay = " ".join(
                    [c.name, c.email or "", content.contact.headline, content.contact.location]
                    + [content.summary]
                    + [s.name for s in content.skills]
                    + [
                        " ".join([e.title, e.company, e.location, *e.bullets])
                        for e in content.experience
                    ]
                ).lower()
                if not all(t in hay for t in terms):
                    continue
            if min_years is not None and (experience_years(content, today)[0] or 0) < min_years:
                continue
            found.append(c)
        return found

    def pool_candidate(self, vendor: User, candidate_id: uuid.UUID) -> PoolCandidate:
        candidate = self.db.get(PoolCandidate, candidate_id)
        if candidate is None or candidate.vendor_id != vendor.id:
            raise NotFound()
        return candidate

    def _upsert_pool(
        self,
        vendor_id: uuid.UUID,
        *,
        content: ResumeContent,
        filename: str,
        data: bytes,
        source: str,
        name: str | None = None,
        email: str | None = None,
        phone: str | None = None,
    ) -> PoolCandidate:
        """Adds a resume to the pool, or refreshes the one with the same email."""
        email = (email or content.contact.email or "").strip().lower() or None
        existing = (
            self.db.scalar(
                select(PoolCandidate).where(
                    PoolCandidate.vendor_id == vendor_id, PoolCandidate.email == email
                )
            )
            if email
            else None
        )
        candidate = existing or PoolCandidate(id=uuid.uuid4(), vendor_id=vendor_id, source=source)
        old_key = existing.file_key if existing else None
        candidate.name = (name or content.contact.full_name or "").strip()[
            :120
        ] or safe_display_name(filename)
        candidate.email = email
        candidate.phone = (phone or content.contact.phone or "").strip()[:40] or None
        candidate.file_name = safe_display_name(filename)
        candidate.file_key = pool_key(vendor_id, candidate.id, filename)
        candidate.resume_content = content.model_dump(mode="json")
        self.storage.put(candidate.file_key, data)
        if old_key and old_key != candidate.file_key:
            self._drop_files([old_key])
        if existing is None:
            self.db.add(candidate)
        return candidate

    def add_to_pool(self, vendor: User, filename: str, data: bytes) -> PoolCandidate:
        extracted = extract_text(filename, data, self.settings.max_upload_bytes)
        content = parse_resume(extracted.text).content
        candidate = self._upsert_pool(
            vendor.id, content=content, filename=filename, data=data, source="upload"
        )
        self.db.commit()
        return candidate

    def update_pool_candidate(
        self,
        vendor: User,
        candidate_id: uuid.UUID,
        *,
        name: str | None,
        email: str | None,
        phone: str | None,
    ) -> PoolCandidate:
        candidate = self.pool_candidate(vendor, candidate_id)
        if name is not None:
            candidate.name = name.strip() or candidate.name
        if email is not None:
            candidate.email = email.strip().lower() or None
        if phone is not None:
            candidate.phone = phone.strip() or None
        self.db.commit()
        return candidate

    def delete_pool_candidate(self, vendor: User, candidate_id: uuid.UUID) -> None:
        """Deletes the person from the agency: the pool, and every pipeline they're in (with
        notes, history and resume copies), found by the pool link or the same email."""
        candidate = self.pool_candidate(vendor, candidate_id)
        same = JobApplicant.pool_candidate_id == candidate.id
        if candidate.email:
            same = or_(same, JobApplicant.email == candidate.email)
        people = self.db.execute(
            select(JobApplicant.id, JobApplicant.file_key)
            .join(RecruiterJob, RecruiterJob.id == JobApplicant.job_id)
            .where(RecruiterJob.owner_id == vendor.id, same)
        ).all()
        if people:  # their history goes with them (ON DELETE CASCADE)
            self.db.execute(delete(JobApplicant).where(JobApplicant.id.in_([p.id for p in people])))
        key = candidate.file_key
        self.db.delete(candidate)
        self.db.commit()
        self._drop_files([key, *(p.file_key for p in people)])

    def pool_file(self, vendor: User, candidate_id: uuid.UUID) -> tuple[str, bytes]:
        candidate = self.pool_candidate(vendor, candidate_id)
        return candidate.file_name, self.storage.get(candidate.file_key)

    def matches(
        self, vendor: User, job_id: uuid.UUID
    ) -> list[tuple[PoolCandidate, int, dict[str, Any]]]:
        """The pool scored against the requirement, best first, minus people already in it."""
        job = self.job(vendor, job_id)
        taken_ids, taken_emails = set(), set()
        for pool_id, email in self.db.execute(
            select(JobApplicant.pool_candidate_id, JobApplicant.email).where(
                JobApplicant.job_id == job.id
            )
        ):
            taken_ids.add(pool_id)
            taken_emails.add(email)
        # ponytail: scores the whole pool on each view (rule-based, fast);
        # cache the scores if pools grow to thousands.
        scored = []
        for candidate in self.pool(vendor):
            if candidate.id in taken_ids or (candidate.email and candidate.email in taken_emails):
                continue
            score, result = _score(
                ResumeContent.model_validate(candidate.resume_content), job.analysis
            )
            scored.append((candidate, score, result))
        scored.sort(key=lambda row: row[1], reverse=True)
        return scored[:MATCH_LIMIT]

    def add_to_pipeline(
        self, vendor: User, job_id: uuid.UUID, candidate_id: uuid.UUID
    ) -> JobApplicant:
        job = self.job(vendor, job_id)
        candidate = self.pool_candidate(vendor, candidate_id)
        if not candidate.email:
            raise EmailNeeded()
        if self.db.scalar(
            select(JobApplicant.id).where(
                JobApplicant.job_id == job.id,
                or_(
                    JobApplicant.pool_candidate_id == candidate.id,
                    JobApplicant.email == candidate.email,
                ),
            )
        ):
            raise AlreadyInPipeline()
        content = ResumeContent.model_validate(candidate.resume_content)
        score, result = _score(content, job.analysis)
        person = JobApplicant(
            id=uuid.uuid4(),
            job_id=job.id,
            pool_candidate_id=candidate.id,
            source="pool",
            name=candidate.name,
            email=candidate.email,
            phone=candidate.phone,
            file_name=candidate.file_name,
            file_key="",
            resume_content=candidate.resume_content,
            match=result,
            score=score,
        )
        person.file_key = file_key(job.id, person.id, candidate.file_name)
        self.storage.put(person.file_key, self.storage.get(candidate.file_key))
        self.db.add(person)
        self.db.commit()
        return person

    # ---- pipeline (vendor) ---------------------------------------------------------------
    def applicants(self, owner: User, job_id: uuid.UUID, status: str | None) -> list[JobApplicant]:
        job = self.job(owner, job_id)
        query = select(JobApplicant).where(JobApplicant.job_id == job.id)
        if status:
            query = query.where(JobApplicant.status == status)
        return list(
            self.db.scalars(query.order_by(JobApplicant.score.desc(), JobApplicant.created_at))
        )

    def applicant(self, owner: User, applicant_id: uuid.UUID) -> tuple[JobApplicant, RecruiterJob]:
        person = self.db.get(JobApplicant, applicant_id)
        if person is None:
            raise NotFound()
        return person, self.job(owner, person.job_id)  # 404 unless it's their requirement

    def update_applicant(
        self,
        owner: User,
        applicant_id: uuid.UUID,
        *,
        status: str | None = None,
        notes: str | None = None,
        details: dict[str, str] | None = None,
        interview: dict[str, Any] | None = None,
        actor: str | None = None,
    ) -> JobApplicant:
        """details: current_ctc, expected_ctc, notice_period; an empty value clears one."""
        person, _ = self.applicant(owner, applicant_id)
        author = actor or owner.display_name
        if status is not None and status != person.status:
            person.status = status
            self._log(person, "event", f"Status: {STATUS_WORDS.get(status, status)}", author)
        if notes is not None:
            person.notes = notes.strip() or None
        for field in ("current_ctc", "expected_ctc", "notice_period"):
            if details and field in details:
                setattr(person, field, details[field].strip()[:60] or None)
        if interview and self._set_interview(person, interview):
            text = interview_text(person)
            self._log(
                person, "event", f"Interview: {text}" if text else "Interview cleared", author
            )
        self.db.commit()
        return person

    def record_consent(
        self, owner: User, applicant_id: uuid.UUID, note: str | None, actor: str | None = None
    ) -> JobApplicant:
        """The candidate said they're interested and agreed to be put forward to the client."""
        person, _ = self.applicant(owner, applicant_id)
        person.consent_at = datetime.now(UTC)
        person.consent_note = (note or "").strip()[:500] or None
        if person.status not in ("forwarded",):
            person.status = "interested"
        text = "Consent recorded" + (f": {person.consent_note}" if person.consent_note else "")
        self._log(person, "event", text, actor or owner.display_name)
        self.db.commit()
        return person

    def forward(
        self, owner: User, applicant_id: uuid.UUID, actor: str | None = None
    ) -> JobApplicant:
        person, job = self.applicant(owner, applicant_id)
        if person.consent_at is None or job.client_id is None:
            raise ForwardNotAllowed()
        first_time = person.forwarded_at is None
        person.status = "forwarded"
        person.forwarded_at = person.forwarded_at or datetime.now(UTC)
        person.client_status = person.client_status or "pending"
        if first_time:
            client = self.client_name(job.client_id) or "the client"
            self._log(person, "event", f"Forwarded to {client}", actor or owner.display_name)
        self.db.commit()
        if first_time:
            self._notify(
                self._client_staff(job.client_id),
                "profile_forwarded",
                f"/client/candidates/{person.id}",
                vendor=owner.company_name or owner.display_name,
                candidate=person.name,
                job_title=job.title,
            )
        return person

    def delete_applicant(self, owner: User, applicant_id: uuid.UUID) -> None:
        """Takes one person out of a requirement, with their notes and history (ON DELETE
        CASCADE); the client no longer sees them. Their talent pool entry stays."""
        person, _ = self.applicant(owner, applicant_id)
        key = person.file_key
        self.db.delete(person)
        self.db.commit()
        self._drop_files([key])

    def resume_file(self, owner: User, applicant_id: uuid.UUID) -> tuple[str, bytes]:
        person, _ = self.applicant(owner, applicant_id)
        return person.file_name, self.storage.get(person.file_key)

    # ---- the client company's view -------------------------------------------------------
    def client_jobs(self, client_user: User) -> list[tuple[RecruiterJob, int, int]]:
        """The client's requirements, each with how many profiles were forwarded and decided."""
        rows = list(
            self.db.scalars(
                select(RecruiterJob)
                .where(RecruiterJob.client_id == client_user.client_id)
                .order_by(RecruiterJob.created_at.desc())
            )
        )
        counts: dict[uuid.UUID, tuple[int, int]] = {}
        if rows:
            for job_id, client_status, n in self.db.execute(
                select(JobApplicant.job_id, JobApplicant.client_status, func.count())
                .where(
                    JobApplicant.job_id.in_([j.id for j in rows]),
                    JobApplicant.forwarded_at.is_not(None),
                )
                .group_by(JobApplicant.job_id, JobApplicant.client_status)
            ):
                total, decided = counts.get(job_id, (0, 0))
                counts[job_id] = (
                    total + int(n),
                    decided + (int(n) if client_status != "pending" else 0),
                )
        return [(j, *counts.get(j.id, (0, 0))) for j in rows]

    def client_job(self, client_user: User, job_id: uuid.UUID) -> RecruiterJob:
        job = self.db.get(RecruiterJob, job_id)
        if job is None or job.client_id is None or job.client_id != client_user.client_id:
            raise NotFound()
        return job

    def forwarded(self, client_user: User, job_id: uuid.UUID) -> list[JobApplicant]:
        job = self.client_job(client_user, job_id)
        return list(
            self.db.scalars(
                select(JobApplicant)
                .where(JobApplicant.job_id == job.id, JobApplicant.forwarded_at.is_not(None))
                .order_by(JobApplicant.score.desc())
            )
        )

    def forwarded_one(
        self, client_user: User, applicant_id: uuid.UUID
    ) -> tuple[JobApplicant, RecruiterJob]:
        person = self.db.get(JobApplicant, applicant_id)
        if person is None or person.forwarded_at is None:
            raise NotFound()
        return person, self.client_job(client_user, person.job_id)

    def decide(
        self,
        client_user: User,
        applicant_id: uuid.UUID,
        *,
        decision: str | None,
        feedback: str | None,
        interview: dict[str, Any] | None = None,
    ) -> JobApplicant:
        person, job = self.forwarded_one(client_user, applicant_id)
        before = (person.client_status, person.client_feedback)
        who = f"{client_user.display_name} ({client_user.company_name})"
        if decision is not None and decision != person.client_status:
            person.client_status = decision
            self._log(person, "event", f"Client decision: {DECISION_WORDS[decision]}", who)
        if feedback is not None and (feedback.strip() or None) != person.client_feedback:
            person.client_feedback = feedback.strip() or None
            if person.client_feedback:
                self._log(person, "event", f"Client feedback: {person.client_feedback}", who)
        moved = bool(interview) and self._set_interview(person, interview or {})
        if moved:
            text = interview_text(person)
            self._log(person, "event", f"Interview: {text}" if text else "Interview cleared", who)
        self.db.commit()
        vendor = self.db.get(User, job.owner_id)
        if vendor and ((person.client_status, person.client_feedback) != before or moved):
            self._notify(
                [vendor],
                "client_decision",
                f"/recruiter/applicants/{person.id}",
                client=self.client_name(job.client_id) or "Your client",
                candidate=person.name,
                job_title=job.title,
                decision=DECISION_WORDS.get(person.client_status or "", "Awaiting decision"),
                feedback=person.client_feedback,
                interview=interview_text(person),
            )
        return person

    def client_resume(self, client_user: User, applicant_id: uuid.UUID) -> tuple[str, bytes]:
        """A PDF of the forwarded profile without contact details or links."""
        person, _ = self.forwarded_one(client_user, applicant_id)
        content = ResumeContent.model_validate(person.resume_content)
        c = content.contact
        safe = content.model_copy(
            update={
                "contact": Contact(
                    full_name=c.full_name or person.name, headline=c.headline, location=c.location
                ),
                "projects": [p.model_copy(update={"url": ""}) for p in content.projects],
            }
        )
        pdf = render_pdf(safe, TEMPLATES["classic"], person.name)
        return f"{safe_display_name(person.name)} - profile.pdf", pdf

    def client_add_job(
        self,
        client_user: User,
        *,
        title: str,
        location: str | None,
        description: str,
        details: dict[str, Any] | None = None,
    ) -> RecruiterJob:
        """The client adds a requirement from its portal; it belongs to their vendor."""
        client = self.db.get(Client, client_user.client_id)
        vendor = self.db.get(User, client.vendor_id) if client else None
        if client is None or vendor is None:
            raise NotFound()
        job = self.create_job(
            vendor,
            title=title,
            company=None,
            location=location,
            description=description,
            client_id=client.id,
            added_by_client=True,
            details=details,
        )
        self._notify(
            [vendor],
            "client_requirement",
            f"/recruiter/jobs/{job.id}",
            client=client.name,
            job_title=job.title,
        )
        return job

    # ---- public apply link ---------------------------------------------------------------
    def public_job(self, token: str) -> RecruiterJob:
        job = self.db.scalar(select(RecruiterJob).where(RecruiterJob.apply_token == token))
        if job is None:
            raise NotFound()
        return job

    def apply(
        self,
        token: str,
        *,
        name: str,
        email: str,
        phone: str | None,
        consent: bool,
        filename: str,
        data: bytes,
    ) -> JobApplicant:
        job = self.public_job(token)
        if job.status != "open":
            raise JobClosed()
        if not consent:
            raise ConsentRequired()
        email = email.strip().lower()
        if self.db.scalar(
            select(JobApplicant.id).where(
                JobApplicant.job_id == job.id, JobApplicant.email == email
            )
        ):
            raise AlreadyApplied()
        extracted = extract_text(filename, data, self.settings.max_upload_bytes)
        content = parse_resume(extracted.text).content
        score, result = _score(content, job.analysis)
        # Applying also puts them in the vendor's pool, so other requirements can match them.
        candidate = self._upsert_pool(
            job.owner_id,
            content=content,
            filename=filename,
            data=data,
            source="applied",
            name=name.strip(),
            email=email,
            phone=phone,
        )
        # No relationship() links them: insert the pool row before the applicant pointing at it.
        self.db.flush()
        person = JobApplicant(
            id=uuid.uuid4(),
            job_id=job.id,
            pool_candidate_id=candidate.id,
            source="applied",
            name=name.strip(),
            email=email,
            phone=(phone or "").strip() or None,
            file_name=safe_display_name(filename),
            file_key="",
            resume_content=content.model_dump(mode="json"),
            match=result,
            score=score,
        )
        person.file_key = file_key(job.id, person.id, filename)
        self.storage.put(person.file_key, data)
        self.db.add(person)
        try:
            self.db.commit()
        except IntegrityError:  # the same email applied twice at once
            self.db.rollback()
            self._drop_files([person.file_key])
            raise AlreadyApplied() from None
        return person

"""Recruiter jobs and applicants. Every read and change is limited to the recruiter's own jobs."""

from __future__ import annotations

import logging
import secrets
import uuid
from datetime import date
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.errors import AppError, NotFound
from app.jobs.analyzer import JobAnalysis, analyze_job
from app.matching.matcher import match
from app.models import JobApplicant, RecruiterJob, User
from app.resumes.content import ResumeContent
from app.resumes.extraction import extract_text, safe_display_name
from app.resumes.parser import parse_resume
from app.storage.base import StorageBackend

logger = logging.getLogger(__name__)

STATUSES = ("new", "shortlisted", "rejected", "hired")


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
    message = "Please agree to share your details with this employer."


def _score(content: ResumeContent, analysis: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    result = match(content, JobAnalysis.model_validate(analysis), date.today())
    return result.overall, result.model_dump(mode="json")


def file_key(job_id: uuid.UUID, applicant_id: uuid.UUID, name: str) -> str:
    return f"applicants/{job_id}/{applicant_id}/{safe_display_name(name)}"


class RecruitingService:
    def __init__(self, db: Session, settings: Settings, storage: StorageBackend) -> None:
        self.db = db
        self.settings = settings
        self.storage = storage

    # ---- jobs (recruiter) ----------------------------------------------------------------
    def jobs(self, owner: User) -> list[tuple[RecruiterJob, int, int]]:
        """Each job with its applicant count and how many are still new."""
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

    def create_job(
        self,
        owner: User,
        *,
        title: str,
        company: str | None,
        location: str | None,
        description: str,
    ) -> RecruiterJob:
        company_name = (company or owner.company_name or "").strip() or "Our company"
        job = RecruiterJob(
            owner_id=owner.id,
            title=title,
            company=company_name,
            location=location or None,
            description=description,
            analysis=analyze_job(description, title, company_name).model_dump(mode="json"),
            apply_token=secrets.token_urlsafe(24),
        )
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
    ) -> RecruiterJob:
        job = self.job(owner, job_id)
        if title is not None:
            job.title = title
        if location is not None:
            job.location = location or None
        if status is not None:
            job.status = status
        if description is not None and description != job.description:
            job.description = description
            job.analysis = analyze_job(description, job.title, job.company).model_dump(mode="json")
            # The requirements changed, so every applicant is scored again against them.
            for applicant in self.db.scalars(
                select(JobApplicant).where(JobApplicant.job_id == job.id)
            ):
                content = ResumeContent.model_validate(applicant.resume_content)
                applicant.score, applicant.match = _score(content, job.analysis)
        self.db.commit()
        return job

    def delete_job(self, owner: User, job_id: uuid.UUID) -> None:
        job = self.job(owner, job_id)
        keys = list(
            self.db.scalars(select(JobApplicant.file_key).where(JobApplicant.job_id == job.id))
        )
        self.db.delete(job)
        self.db.commit()
        for key in keys:
            try:
                self.storage.delete(key)
            except Exception:  # the rows are gone; a leftover file is logged, not fatal
                logger.warning("recruiting: applicant file not removed", extra={"key": key})

    # ---- applicants (recruiter) ----------------------------------------------------------
    def applicants(self, owner: User, job_id: uuid.UUID, status: str | None) -> list[JobApplicant]:
        job = self.job(owner, job_id)
        query = select(JobApplicant).where(JobApplicant.job_id == job.id)
        if status:
            query = query.where(JobApplicant.status == status)
        return list(
            self.db.scalars(query.order_by(JobApplicant.score.desc(), JobApplicant.created_at))
        )

    def applicant(self, owner: User, applicant_id: uuid.UUID) -> tuple[JobApplicant, RecruiterJob]:
        applicant = self.db.get(JobApplicant, applicant_id)
        if applicant is None:
            raise NotFound()
        return applicant, self.job(owner, applicant.job_id)  # 404 unless it's their job

    def update_applicant(
        self, owner: User, applicant_id: uuid.UUID, *, status: str | None, notes: str | None
    ) -> JobApplicant:
        applicant, _ = self.applicant(owner, applicant_id)
        if status is not None:
            applicant.status = status
        if notes is not None:
            applicant.notes = notes.strip() or None
        self.db.commit()
        return applicant

    def resume_file(self, owner: User, applicant_id: uuid.UUID) -> tuple[str, bytes]:
        applicant, _ = self.applicant(owner, applicant_id)
        return applicant.file_name, self.storage.get(applicant.file_key)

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
        applicant = JobApplicant(
            id=uuid.uuid4(),
            job_id=job.id,
            name=name.strip(),
            email=email,
            phone=(phone or "").strip() or None,
            file_name=safe_display_name(filename),
            file_key="",
            resume_content=content.model_dump(mode="json"),
            match=result,
            score=score,
        )
        applicant.file_key = file_key(job.id, applicant.id, filename)
        self.storage.put(applicant.file_key, data)
        self.db.add(applicant)
        try:
            self.db.commit()
        except IntegrityError:  # the same email applied twice at once
            self.db.rollback()
            self.storage.delete(applicant.file_key)
            raise AlreadyApplied() from None
        return applicant

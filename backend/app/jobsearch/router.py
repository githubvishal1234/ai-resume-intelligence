"""GET /resumes/{id}/jobs: live openings (JSearch) for one of the user's resumes."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.deps import CurrentAuth
from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.core.ratelimit import RateLimiter
from app.jobsearch import jsearch
from app.jobsearch.ranking import METHOD_VERSION, broaden, default_query, rank
from app.models import Job, JobSearchUsage, Resume, TailoringSession
from app.resumes.content import ResumeContent
from app.resumes.router import get_resume_service
from app.resumes.service import ResumeService

router = APIRouter(prefix="/resumes", tags=["job search"])

# Each page is a paid request credit at JSearch. Per process, like the auth limiter (SECURITY.md).
_limiter = RateLimiter(max_events=30, window_seconds=600)
# The full posting is read for skills; the page shows the start of it.
DESCRIPTION_CHARS = 600


class JobQueryOut(BaseModel):
    what: str
    where: str


class JobListingOut(BaseModel):
    id: str
    title: str
    company: str | None
    location: str | None
    description: str
    url: str
    created: datetime | None
    salary_min: float | None
    salary_max: float | None
    salary_period: str | None
    employment_type: str | None
    remote: bool
    publisher: str | None
    shown_skills: list[str]
    listed_skills: list[str]
    missing_skills: list[str]


class TargetJobOut(BaseModel):
    id: uuid.UUID
    title: str
    company: str | None


class JobSearchOut(BaseModel):
    method_version: str
    provider: str
    country: str
    resume_id: uuid.UUID
    resume_version: int
    query: JobQueryOut
    # Set when the words asked for found nothing and the search ran without level words.
    broadened_from: str | None
    # A tailored resume searches for the job it was tailored for; this names that job.
    target_job: TargetJobOut | None
    results: list[JobListingOut]
    # Pass back as `cursor` for the next page; None when there are no more openings.
    next_cursor: str | None


@router.get("/{resume_id}/jobs", response_model=JobSearchOut)
def jobs_for_resume(
    resume_id: uuid.UUID,
    auth: CurrentAuth,
    service: Annotated[ResumeService, Depends(get_resume_service)],
    settings: Annotated[Settings, Depends(get_settings)],
    what: Annotated[str | None, Query(max_length=100)] = None,
    where: Annotated[str | None, Query(max_length=100)] = None,
    cursor: Annotated[str | None, Query(max_length=2000)] = None,
    job_type: jsearch.JobType | None = None,
    work_mode: jsearch.WorkMode | None = None,
) -> JobSearchOut:
    resume, version = service.get(resume_id)  # 404 for another user's resume
    if not jsearch.configured(settings):
        raise jsearch.JobSearchNotConfigured()
    content = ResumeContent.model_validate(version.content)
    default_what, default_where = default_query(content)
    target = _target_job(service.db, resume)
    if target is not None:
        default_what = target.title
        default_where = (target.location or "").split(",")[0].strip() or default_where
    query = JobQueryOut(
        what=(what if what is not None else default_what).strip(),
        where=(where if where is not None else default_where).strip(),
    )
    if not query.what:
        raise NoSearchWords()
    _limiter.check(str(auth.user.id))
    found = jsearch.search(settings, query.what, query.where, cursor, job_type, work_mode)
    _count_call(service.db, auth.user.id)
    broadened_from = None
    # Only a first page is widened: a later page with nothing is simply the end.
    wider = broaden(query.what) if not found.listings and not cursor else ""
    if wider:
        broadened_from, query.what = query.what, wider
        found = jsearch.search(settings, query.what, query.where, None, job_type, work_mode)
        _count_call(service.db, auth.user.id)
    return JobSearchOut(
        method_version=METHOD_VERSION,
        provider="jsearch",
        country=settings.jsearch_country,
        resume_id=resume.id,
        resume_version=version.version,
        query=query,
        broadened_from=broadened_from,
        target_job=(
            TargetJobOut(id=target.id, title=target.title, company=target.company)
            if target is not None
            else None
        ),
        results=[
            JobListingOut(
                **{**r.listing.__dict__, "description": r.listing.description[:DESCRIPTION_CHARS]},
                shown_skills=r.shown,
                listed_skills=r.listed,
                missing_skills=r.missing,
            )
            for r in rank(found.listings, content)
        ],
        next_cursor=found.cursor,
    )


def _count_call(db: Session, user_id: uuid.UUID) -> None:
    """One paid page of openings, for the admin's usage view. No search words are kept."""
    db.add(JobSearchUsage(owner_id=user_id))
    db.commit()


def _target_job(db: Session, resume: Resume) -> Job | None:
    """The saved job a tailored resume was made for (owner-checked), or None."""
    if resume.kind != "tailored":
        return None
    return db.scalar(
        select(Job)
        .join(TailoringSession, TailoringSession.job_id == Job.id)
        .where(TailoringSession.result_resume_id == resume.id, Job.owner_id == resume.owner_id)
    )


class NoSearchWords(AppError):
    status_code = 422
    code = "JOB_SEARCH_NO_QUERY"
    message = "Add a job title or skills to search for."

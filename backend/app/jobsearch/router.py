"""GET /resumes/{id}/jobs: live openings for one of the user's resumes (master or tailored)."""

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
from app.jobsearch import adzuna
from app.jobsearch.ranking import METHOD_VERSION, broaden, default_query, rank
from app.models import Job, Resume, TailoringSession
from app.resumes.content import ResumeContent
from app.resumes.router import get_resume_service
from app.resumes.service import ResumeService

router = APIRouter(prefix="/resumes", tags=["job search"])

# Each search is a paid-quota call to Adzuna. Per process, like the auth limiter (SECURITY.md).
_limiter = RateLimiter(max_events=30, window_seconds=600)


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
    contract_time: str | None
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
    attribution_url: str
    resume_id: uuid.UUID
    resume_version: int
    query: JobQueryOut
    # Set when the words asked for found nothing and the search ran without level words.
    broadened_from: str | None
    # A tailored resume searches for the job it was tailored for; this names that job.
    target_job: TargetJobOut | None
    page: int
    total: int
    results: list[JobListingOut]


@router.get("/{resume_id}/jobs", response_model=JobSearchOut)
def jobs_for_resume(
    resume_id: uuid.UUID,
    auth: CurrentAuth,
    service: Annotated[ResumeService, Depends(get_resume_service)],
    settings: Annotated[Settings, Depends(get_settings)],
    what: Annotated[str | None, Query(max_length=100)] = None,
    where: Annotated[str | None, Query(max_length=100)] = None,
    page: Annotated[int, Query(ge=1, le=10)] = 1,
    job_type: adzuna.JobType | None = None,
    work_mode: adzuna.WorkMode | None = None,
) -> JobSearchOut:
    resume, version = service.get(resume_id)  # 404 for another user's resume
    if not adzuna.configured(settings):
        raise adzuna.JobSearchNotConfigured()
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
    found = adzuna.search(settings, query.what, query.where, page, job_type, work_mode)
    broadened_from = None
    wider = broaden(query.what) if found.total == 0 else ""
    if wider:
        broadened_from, query.what = query.what, wider
        found = adzuna.search(settings, query.what, query.where, page, job_type, work_mode)
    return JobSearchOut(
        method_version=METHOD_VERSION,
        provider="adzuna",
        country=settings.adzuna_country,
        attribution_url=adzuna.site_url(settings),
        resume_id=resume.id,
        resume_version=version.version,
        query=query,
        broadened_from=broadened_from,
        target_job=(
            TargetJobOut(id=target.id, title=target.title, company=target.company)
            if target is not None
            else None
        ),
        page=page,
        total=found.total,
        results=[
            JobListingOut(
                **r.listing.__dict__,
                shown_skills=r.shown,
                listed_skills=r.listed,
                missing_skills=r.missing,
            )
            for r in rank(found.listings, content)
        ],
    )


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

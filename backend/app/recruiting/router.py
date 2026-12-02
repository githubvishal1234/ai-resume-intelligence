"""/recruiter: the recruiter portal API, and /careers: the public apply link for a job.

Recruiter routes answer 404 to anyone who is not a recruiter account, so job seekers never
reach them. /careers needs no account; it shows only what the job posting says.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, Query, Request, Response, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth.deps import CurrentAuth
from app.core.config import Settings, get_settings
from app.core.errors import NotFound
from app.core.ratelimit import RateLimiter
from app.db.session import get_db
from app.models import JobApplicant, RecruiterJob, User
from app.recruiting.service import RecruitingService
from app.storage.base import get_storage

router = APIRouter(prefix="/recruiter", tags=["recruiter"])
public_router = APIRouter(prefix="/careers", tags=["careers"])

# Applying is open to anyone with the link: limited per address, per process (SECURITY.md).
_apply_limiter = RateLimiter(max_events=10, window_seconds=600)

ApplicantStatus = Literal["new", "shortlisted", "rejected", "hired"]


def get_service(
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> RecruitingService:
    return RecruitingService(db, settings, get_storage(settings))


Service = Annotated[RecruitingService, Depends(get_service)]


def get_recruiter(auth: CurrentAuth) -> User:
    if auth.user.account_type != "recruiter":
        raise NotFound()
    return auth.user


Recruiter = Annotated[User, Depends(get_recruiter)]


# ---- shapes -----------------------------------------------------------------------------
class RecruiterJobIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    company: str | None = Field(default=None, max_length=200)
    location: str | None = Field(default=None, max_length=200)
    description: str = Field(min_length=50, max_length=50_000)


class RecruiterJobPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    location: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, min_length=50, max_length=50_000)
    status: Literal["open", "closed"] | None = None


class RecruiterJobSummaryOut(BaseModel):
    id: uuid.UUID
    title: str
    company: str
    location: str | None
    status: str
    created_at: datetime
    applicants: int
    new_applicants: int


class RecruiterRequirementOut(BaseModel):
    text: str
    tier: str


class RecruiterJobOut(RecruiterJobSummaryOut):
    description: str
    apply_token: str
    seniority: str | None
    years_experience_min: int | None
    employment_type: str | None
    work_mode: str | None
    salary: str | None
    requirements: list[RecruiterRequirementOut]
    required_skills: list[str]
    preferred_skills: list[str]


class ApplicantSummaryOut(BaseModel):
    id: uuid.UUID
    name: str
    email: str
    phone: str | None
    score: int
    status: str
    created_at: datetime
    required_met: int
    required_total: int
    missing_skills: list[str]


class ApplicantOut(ApplicantSummaryOut):
    job_id: uuid.UUID
    job_title: str
    file_name: str
    notes: str | None
    match: dict[str, Any]
    resume: dict[str, Any]


class ApplicantPatch(BaseModel):
    status: ApplicantStatus | None = None
    notes: str | None = Field(default=None, max_length=4000)


class PublicJobOut(BaseModel):
    title: str
    company: str
    location: str | None
    description: str
    open: bool
    employment_type: str | None
    work_mode: str | None


class AppliedOut(BaseModel):
    job_title: str
    company: str


def _job_out(job: RecruiterJob, total: int = 0, new: int = 0) -> RecruiterJobOut:
    a = job.analysis
    skills = a.get("skills", [])
    return RecruiterJobOut(
        id=job.id,
        title=job.title,
        company=job.company,
        location=job.location,
        status=job.status,
        created_at=job.created_at,
        applicants=total,
        new_applicants=new,
        description=job.description,
        apply_token=job.apply_token,
        seniority=a.get("seniority"),
        years_experience_min=a.get("years_experience_min"),
        employment_type=a.get("employment_type"),
        work_mode=a.get("work_mode"),
        salary=a.get("salary"),
        requirements=[
            RecruiterRequirementOut(text=r["text"], tier=r["tier"])
            for r in a.get("requirements", [])
        ],
        required_skills=[s["name"] for s in skills if s.get("tier") == "required"],
        preferred_skills=[s["name"] for s in skills if s.get("tier") == "preferred"],
    )


def _applicant_summary(a: JobApplicant) -> dict[str, Any]:
    required = [r for r in a.match.get("requirements", []) if r.get("tier") == "required"]
    return {
        "id": a.id,
        "name": a.name,
        "email": a.email,
        "phone": a.phone,
        "score": a.score,
        "status": a.status,
        "created_at": a.created_at,
        "required_met": sum(1 for r in required if r.get("status") == "strong"),
        "required_total": len(required),
        "missing_skills": [
            s["skill"]
            for s in a.match.get("skills", [])
            if s.get("status") == "missing"
            and s.get("tier") == "required"
            and not s.get("covered_by_alternative")
        ],
    }


# ---- recruiter routes -------------------------------------------------------------------
@router.get("/jobs", response_model=list[RecruiterJobSummaryOut])
def list_jobs(recruiter: Recruiter, service: Service) -> list[RecruiterJobSummaryOut]:
    return [
        RecruiterJobSummaryOut(
            id=j.id,
            title=j.title,
            company=j.company,
            location=j.location,
            status=j.status,
            created_at=j.created_at,
            applicants=total,
            new_applicants=new,
        )
        for j, total, new in service.jobs(recruiter)
    ]


@router.post("/jobs", response_model=RecruiterJobOut, status_code=status.HTTP_201_CREATED)
def create_job(body: RecruiterJobIn, recruiter: Recruiter, service: Service) -> RecruiterJobOut:
    job = service.create_job(
        recruiter,
        title=body.title.strip(),
        company=body.company,
        location=(body.location or "").strip() or None,
        description=body.description.strip(),
    )
    return _job_out(job)


def _counts(service: RecruitingService, recruiter: User, job_id: uuid.UUID) -> tuple[int, int]:
    applicants = service.applicants(recruiter, job_id, None)
    return len(applicants), sum(1 for a in applicants if a.status == "new")


@router.get("/jobs/{job_id}", response_model=RecruiterJobOut)
def get_job(job_id: uuid.UUID, recruiter: Recruiter, service: Service) -> RecruiterJobOut:
    job = service.job(recruiter, job_id)
    return _job_out(job, *_counts(service, recruiter, job_id))


@router.patch("/jobs/{job_id}", response_model=RecruiterJobOut)
def update_job(
    job_id: uuid.UUID, body: RecruiterJobPatch, recruiter: Recruiter, service: Service
) -> RecruiterJobOut:
    job = service.update_job(
        recruiter,
        job_id,
        title=body.title.strip() if body.title else None,
        location=body.location.strip() if body.location is not None else None,
        description=body.description.strip() if body.description else None,
        status=body.status,
    )
    return _job_out(job, *_counts(service, recruiter, job_id))


@router.delete("/jobs/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_job(job_id: uuid.UUID, recruiter: Recruiter, service: Service) -> None:
    service.delete_job(recruiter, job_id)


@router.get("/jobs/{job_id}/applicants", response_model=list[ApplicantSummaryOut])
def list_applicants(
    job_id: uuid.UUID,
    recruiter: Recruiter,
    service: Service,
    status_filter: Annotated[ApplicantStatus | None, Query(alias="status")] = None,
) -> list[ApplicantSummaryOut]:
    return [
        ApplicantSummaryOut(**_applicant_summary(a))
        for a in service.applicants(recruiter, job_id, status_filter)
    ]


def _applicant_out(a: JobApplicant, job: RecruiterJob) -> ApplicantOut:
    return ApplicantOut(
        **_applicant_summary(a),
        job_id=job.id,
        job_title=job.title,
        file_name=a.file_name,
        notes=a.notes,
        match=a.match,
        resume=a.resume_content,
    )


@router.get("/applicants/{applicant_id}", response_model=ApplicantOut)
def get_applicant(applicant_id: uuid.UUID, recruiter: Recruiter, service: Service) -> ApplicantOut:
    return _applicant_out(*service.applicant(recruiter, applicant_id))


@router.patch("/applicants/{applicant_id}", response_model=ApplicantOut)
def update_applicant(
    applicant_id: uuid.UUID, body: ApplicantPatch, recruiter: Recruiter, service: Service
) -> ApplicantOut:
    service.update_applicant(recruiter, applicant_id, status=body.status, notes=body.notes)
    return _applicant_out(*service.applicant(recruiter, applicant_id))


@router.get("/applicants/{applicant_id}/resume")
def download_resume(applicant_id: uuid.UUID, recruiter: Recruiter, service: Service) -> Response:
    name, data = service.resume_file(recruiter, applicant_id)
    kind = (
        "application/pdf"
        if name.lower().endswith(".pdf")
        else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        if name.lower().endswith(".docx")
        else "text/plain; charset=utf-8"
    )
    return Response(
        content=data,
        media_type=kind,
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}",
            "X-Content-Type-Options": "nosniff",
        },
    )


# ---- public apply link ------------------------------------------------------------------
@public_router.get("/{token}", response_model=PublicJobOut)
def public_job(token: str, service: Service) -> PublicJobOut:
    job = service.public_job(token)
    return PublicJobOut(
        title=job.title,
        company=job.company,
        location=job.location,
        description=job.description,
        open=job.status == "open",
        employment_type=job.analysis.get("employment_type"),
        work_mode=job.analysis.get("work_mode"),
    )


@public_router.post(
    "/{token}/apply", response_model=AppliedOut, status_code=status.HTTP_201_CREATED
)
async def apply(
    token: str,
    request: Request,
    service: Service,
    name: Annotated[str, Form(min_length=1, max_length=120)],
    email: Annotated[
        str, Form(min_length=3, max_length=320, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    ],
    consent: Annotated[bool, Form()],
    file: Annotated[UploadFile, File(description="PDF, DOCX or TXT resume")],
    phone: Annotated[str | None, Form(max_length=40)] = None,
) -> AppliedOut:
    _apply_limiter.check(request.client.host if request.client else "unknown")
    data = await file.read()
    service.apply(
        token,
        name=name,
        email=email,
        phone=phone,
        consent=consent,
        filename=file.filename or "resume",
        data=data,
    )
    job = service.public_job(token)
    return AppliedOut(job_title=job.title, company=job.company)

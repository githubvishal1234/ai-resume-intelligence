"""Vendor portal (/recruiter), client company portal (/client), and the public pages:
the apply link (/careers/<token>) and a client's invite link (/client-invites/<token>).

Vendor routes answer 404 to anyone who is not a recruiter account; client routes answer 404
to anyone who is not a client user. Clients never see candidates' contact details or files.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Annotated, Any, Literal
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, Query, Request, Response, UploadFile, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.auth.deps import CurrentAuth
from app.core.config import Settings, get_settings
from app.core.errors import AppError, NotFound
from app.core.ratelimit import RateLimiter
from app.db.session import get_db
from app.matching.matcher import experience_years
from app.models import Client, JobApplicant, PoolCandidate, RecruiterJob, User
from app.recruiting.service import RecruitingService, required_summary
from app.resumes.content import ResumeContent
from app.storage.base import get_storage

router = APIRouter(prefix="/recruiter", tags=["recruiter"])
client_router = APIRouter(prefix="/client", tags=["client"])
public_router = APIRouter(prefix="/careers", tags=["careers"])
invite_router = APIRouter(prefix="/client-invites", tags=["client invites"])
team_invite_router = APIRouter(prefix="/team-invites", tags=["team invites"])

# Open to anyone with the link: limited per address, per process (SECURITY.md).
_apply_limiter = RateLimiter(max_events=10, window_seconds=600)
MAX_POOL_FILES = 20

VendorStatus = Literal["new", "contacted", "not_interested", "rejected"]
Decision = Literal["interview", "selected", "rejected"]
Priority = Literal["low", "normal", "high", "urgent"]
ActivityKind = Literal["call", "email", "message", "meeting", "note"]


def get_service(
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> RecruitingService:
    return RecruitingService(db, settings, get_storage(settings))


Service = Annotated[RecruitingService, Depends(get_service)]


def get_actor(auth: CurrentAuth) -> User:
    """The signed-in recruiter themselves (for who-did-what and team management)."""
    if auth.user.account_type != "recruiter":
        raise NotFound()
    return auth.user


def get_recruiter(
    actor: Annotated[User, Depends(get_actor)], db: Annotated[Session, Depends(get_db)]
) -> User:
    """The agency whose data the request works on: a team member's owner, or themselves."""
    if actor.team_owner_id is None:
        return actor
    owner = db.get(User, actor.team_owner_id)
    if owner is None or not owner.is_active:
        raise NotFound()
    return owner


def get_client_user(auth: CurrentAuth) -> User:
    if auth.user.account_type != "client" or auth.user.client_id is None:
        raise NotFound()
    return auth.user


Recruiter = Annotated[User, Depends(get_recruiter)]
Actor = Annotated[User, Depends(get_actor)]
ClientUser = Annotated[User, Depends(get_client_user)]


# ---- shapes -----------------------------------------------------------------------------
class RecruiterJobIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    company: str | None = Field(default=None, max_length=200)
    location: str | None = Field(default=None, max_length=200)
    description: str = Field(min_length=50, max_length=50_000)
    client_id: uuid.UUID | None = None
    openings: int | None = Field(default=None, ge=1, le=1000)
    deadline: date | None = None
    priority: Priority = "normal"


class RecruiterJobPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    location: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, min_length=50, max_length=50_000)
    status: Literal["open", "closed"] | None = None
    client_id: uuid.UUID | None = None
    # Sent as null to clear openings or the deadline.
    openings: int | None = Field(default=None, ge=1, le=1000)
    deadline: date | None = None
    priority: Priority | None = None


class RecruiterJobSummaryOut(BaseModel):
    id: uuid.UUID
    title: str
    company: str
    location: str | None
    status: str
    created_at: datetime
    client_id: uuid.UUID | None
    client_name: str | None
    added_by_client: bool
    openings: int | None
    deadline: date | None
    priority: str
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
    source: str
    created_at: datetime
    required_met: int
    required_total: int
    missing_skills: list[str]
    consent_at: datetime | None
    forwarded_at: datetime | None
    client_status: str | None
    client_feedback: str | None
    current_ctc: str | None
    expected_ctc: str | None
    notice_period: str | None
    interview_at: datetime | None
    interview_round: str | None
    interview_note: str | None


class ApplicantOut(ApplicantSummaryOut):
    job_id: uuid.UUID
    # Also in the talent pool (always, except pipeline entries from before pool deletes
    # removed them everywhere).
    in_pool: bool
    job_title: str
    client_name: str | None
    file_name: str
    notes: str | None
    consent_note: str | None
    match: dict[str, Any]
    resume: dict[str, Any]


class ApplicantPatch(BaseModel):
    status: VendorStatus | None = None
    notes: str | None = Field(default=None, max_length=4000)
    # Sent with the profile; an empty string clears one.
    current_ctc: str | None = Field(default=None, max_length=60)
    expected_ctc: str | None = Field(default=None, max_length=60)
    notice_period: str | None = Field(default=None, max_length=60)
    # The next interview; null clears a field.
    interview_at: datetime | None = None
    interview_round: str | None = Field(default=None, max_length=60)
    interview_note: str | None = Field(default=None, max_length=300)


class ActivityIn(BaseModel):
    kind: ActivityKind
    text: str = Field(min_length=1, max_length=1000)


class ActivityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    kind: str
    text: str
    author: str
    created_at: datetime


class TeamMemberOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    display_name: str
    email: str
    created_at: datetime


class TeamOut(BaseModel):
    invite_token: str
    members: list[TeamMemberOut]


class TeamInviteOut(BaseModel):
    company_name: str | None
    owner_name: str


class ReportRowOut(BaseModel):
    client_id: uuid.UUID | None
    client_name: str | None
    open_requirements: int
    openings: int
    pipeline: int
    contacted: int
    forwarded: int
    interview: int
    selected: int
    rejected: int
    avg_days_to_forward: float | None


class ConsentIn(BaseModel):
    note: str | None = Field(default=None, max_length=500)


class ClientIn(BaseModel):
    name: str = Field(min_length=1, max_length=200)


class ClientOut(BaseModel):
    id: uuid.UUID
    name: str
    invite_token: str
    created_at: datetime
    jobs: int
    members: int


class PoolCandidateOut(BaseModel):
    id: uuid.UUID
    name: str
    email: str | None
    phone: str | None
    file_name: str
    source: str
    created_at: datetime
    headline: str | None
    skills: list[str]
    location: str | None
    years: float | None


class PoolPatch(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    email: str | None = Field(default=None, max_length=320)
    phone: str | None = Field(default=None, max_length=40)


class PoolUploadFailure(BaseModel):
    file_name: str
    message: str


class PoolUploadOut(BaseModel):
    added: list[PoolCandidateOut]
    failed: list[PoolUploadFailure]


class PoolMatchOut(BaseModel):
    candidate: PoolCandidateOut
    score: int
    required_met: int
    required_total: int
    missing_skills: list[str]


class AddToPipelineIn(BaseModel):
    pool_candidate_id: uuid.UUID


class PublicJobOut(BaseModel):
    title: str
    company: str
    # The recruiting agency that receives applications and keeps them in its talent pool.
    agency: str
    location: str | None
    description: str
    open: bool
    employment_type: str | None
    work_mode: str | None


class AppliedOut(BaseModel):
    job_title: str
    company: str
    agency: str


class InviteOut(BaseModel):
    client_name: str
    vendor_company: str | None


class ClientJobOut(BaseModel):
    id: uuid.UUID
    title: str
    location: str | None
    status: str
    created_at: datetime
    forwarded: int
    decided: int
    vendor_company: str | None
    openings: int | None
    deadline: date | None


class ClientJobDetailOut(ClientJobOut):
    description: str
    requirements: list[RecruiterRequirementOut]


class ClientCandidateOut(BaseModel):
    """A forwarded profile as the client sees it: no email, phone, links or file."""

    id: uuid.UUID
    name: str
    score: int
    required_met: int
    required_total: int
    missing_skills: list[str]
    forwarded_at: datetime
    client_status: str
    client_feedback: str | None
    current_ctc: str | None
    expected_ctc: str | None
    notice_period: str | None
    interview_at: datetime | None
    interview_round: str | None
    interview_note: str | None


class ClientCandidateDetailOut(ClientCandidateOut):
    job_id: uuid.UUID
    job_title: str
    match: dict[str, Any]
    profile: dict[str, Any]


class ClientJobIn(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    location: str | None = Field(default=None, max_length=200)
    description: str = Field(min_length=50, max_length=50_000)
    openings: int | None = Field(default=None, ge=1, le=1000)
    deadline: date | None = None


class ClientDecisionIn(BaseModel):
    client_status: Decision | None = None
    client_feedback: str | None = Field(default=None, max_length=4000)
    # The next interview; null clears a field.
    interview_at: datetime | None = None
    interview_round: str | None = Field(default=None, max_length=60)
    interview_note: str | None = Field(default=None, max_length=300)


# ---- helpers ----------------------------------------------------------------------------
def _job_out(
    service: RecruitingService, job: RecruiterJob, total: int = 0, new: int = 0
) -> RecruiterJobOut:
    a = job.analysis
    skills = a.get("skills", [])
    return RecruiterJobOut(
        id=job.id,
        title=job.title,
        company=job.company,
        location=job.location,
        status=job.status,
        created_at=job.created_at,
        client_id=job.client_id,
        client_name=service.client_name(job.client_id),
        added_by_client=job.added_by_client,
        openings=job.openings,
        deadline=job.deadline,
        priority=job.priority,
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


def _summary(a: JobApplicant) -> dict[str, Any]:
    met, total, missing = required_summary(a.match)
    return {
        "id": a.id,
        "name": a.name,
        "email": a.email,
        "phone": a.phone,
        "score": a.score,
        "status": a.status,
        "source": a.source,
        "created_at": a.created_at,
        "required_met": met,
        "required_total": total,
        "missing_skills": missing,
        "consent_at": a.consent_at,
        "forwarded_at": a.forwarded_at,
        "client_status": a.client_status,
        "client_feedback": a.client_feedback,
        "current_ctc": a.current_ctc,
        "expected_ctc": a.expected_ctc,
        "notice_period": a.notice_period,
        "interview_at": a.interview_at,
        "interview_round": a.interview_round,
        "interview_note": a.interview_note,
    }


def _applicant_out(service: RecruitingService, a: JobApplicant, job: RecruiterJob) -> ApplicantOut:
    return ApplicantOut(
        **_summary(a),
        job_id=job.id,
        in_pool=a.pool_candidate_id is not None,
        job_title=job.title,
        client_name=service.client_name(job.client_id),
        file_name=a.file_name,
        notes=a.notes,
        consent_note=a.consent_note,
        match=a.match,
        resume=a.resume_content,
    )


def _pool_out(c: PoolCandidate) -> PoolCandidateOut:
    r = c.resume_content
    title = next((e.get("title") for e in r.get("experience", []) if e.get("title")), None)
    return PoolCandidateOut(
        id=c.id,
        name=c.name,
        email=c.email,
        phone=c.phone,
        file_name=c.file_name,
        source=c.source,
        created_at=c.created_at,
        headline=title or (r.get("contact") or {}).get("headline") or None,
        skills=[s.get("name", "") for s in r.get("skills", [])][:8],
        location=(r.get("contact") or {}).get("location") or None,
        years=experience_years(ResumeContent.model_validate(r), date.today())[0],
    )


def _client_out(c: Client, jobs: int, members: int) -> ClientOut:
    return ClientOut(
        id=c.id,
        name=c.name,
        invite_token=c.invite_token,
        created_at=c.created_at,
        jobs=jobs,
        members=members,
    )


def _file_response(name: str, data: bytes) -> Response:
    lower = name.lower()
    kind = (
        "application/pdf"
        if lower.endswith(".pdf")
        else "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        if lower.endswith(".docx")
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


def _profile(resume: dict[str, Any]) -> dict[str, Any]:
    """The resume without contact details: the vendor introduces the candidate."""
    contact = resume.get("contact") or {}
    return {
        **{k: v for k, v in resume.items() if k != "contact"},
        "contact": {
            "full_name": contact.get("full_name", ""),
            "headline": contact.get("headline", ""),
            "location": contact.get("location", ""),
        },
    }


# ---- vendor: clients --------------------------------------------------------------------
@router.get("/clients", response_model=list[ClientOut])
def list_clients(recruiter: Recruiter, service: Service) -> list[ClientOut]:
    return [_client_out(c, j, m) for c, j, m in service.clients(recruiter)]


@router.post("/clients", response_model=ClientOut, status_code=status.HTTP_201_CREATED)
def create_client(body: ClientIn, recruiter: Recruiter, service: Service) -> ClientOut:
    return _client_out(service.create_client(recruiter, body.name.strip()), 0, 0)


@router.post("/clients/{client_id}/invite", response_model=ClientOut)
def reset_invite(client_id: uuid.UUID, recruiter: Recruiter, service: Service) -> ClientOut:
    service.reset_invite(recruiter, client_id)
    return next(_client_out(c, j, m) for c, j, m in service.clients(recruiter) if c.id == client_id)


@router.delete("/clients/{client_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_client(
    client_id: uuid.UUID, recruiter: Recruiter, actor: Actor, service: Service
) -> None:
    service.delete_client(recruiter, client_id, actor.display_name)


# ---- vendor: requirements ---------------------------------------------------------------
@router.get("/jobs", response_model=list[RecruiterJobSummaryOut])
def list_jobs(recruiter: Recruiter, service: Service) -> list[RecruiterJobSummaryOut]:
    names = {c.id: c.name for c, _, _ in service.clients(recruiter)}
    return [
        RecruiterJobSummaryOut(
            id=j.id,
            title=j.title,
            company=j.company,
            location=j.location,
            status=j.status,
            created_at=j.created_at,
            client_id=j.client_id,
            client_name=names.get(j.client_id) if j.client_id else None,
            added_by_client=j.added_by_client,
            openings=j.openings,
            deadline=j.deadline,
            priority=j.priority,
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
        client_id=body.client_id,
        details={"openings": body.openings, "deadline": body.deadline, "priority": body.priority},
    )
    return _job_out(service, job)


def _counts(service: RecruitingService, recruiter: User, job_id: uuid.UUID) -> tuple[int, int]:
    people = service.applicants(recruiter, job_id, None)
    return len(people), sum(1 for a in people if a.status == "new")


@router.get("/jobs/{job_id}", response_model=RecruiterJobOut)
def get_job(job_id: uuid.UUID, recruiter: Recruiter, service: Service) -> RecruiterJobOut:
    return _job_out(service, service.job(recruiter, job_id), *_counts(service, recruiter, job_id))


@router.patch("/jobs/{job_id}", response_model=RecruiterJobOut)
def update_job(
    job_id: uuid.UUID,
    body: RecruiterJobPatch,
    recruiter: Recruiter,
    actor: Actor,
    service: Service,
) -> RecruiterJobOut:
    job = service.update_job(
        recruiter,
        job_id,
        title=body.title.strip() if body.title else None,
        location=body.location.strip() if body.location is not None else None,
        description=body.description.strip() if body.description else None,
        status=body.status,
        client_id=body.client_id,
        details=body.model_dump(include={"openings", "deadline", "priority"}, exclude_unset=True),
        actor=actor.display_name,
    )
    return _job_out(service, job, *_counts(service, recruiter, job_id))


@router.delete("/jobs/{job_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_job(job_id: uuid.UUID, recruiter: Recruiter, service: Service) -> None:
    service.delete_job(recruiter, job_id)


@router.get("/jobs/{job_id}/matches", response_model=list[PoolMatchOut])
def job_matches(job_id: uuid.UUID, recruiter: Recruiter, service: Service) -> list[PoolMatchOut]:
    out = []
    for candidate, score, result in service.matches(recruiter, job_id):
        met, total, missing = required_summary(result)
        out.append(
            PoolMatchOut(
                candidate=_pool_out(candidate),
                score=score,
                required_met=met,
                required_total=total,
                missing_skills=missing,
            )
        )
    return out


@router.post(
    "/jobs/{job_id}/pipeline", response_model=ApplicantOut, status_code=status.HTTP_201_CREATED
)
def add_to_pipeline(
    job_id: uuid.UUID, body: AddToPipelineIn, recruiter: Recruiter, service: Service
) -> ApplicantOut:
    person = service.add_to_pipeline(recruiter, job_id, body.pool_candidate_id)
    return _applicant_out(service, *service.applicant(recruiter, person.id))


@router.get("/jobs/{job_id}/applicants", response_model=list[ApplicantSummaryOut])
def list_applicants(
    job_id: uuid.UUID,
    recruiter: Recruiter,
    service: Service,
    status_filter: Annotated[str | None, Query(alias="status", max_length=16)] = None,
) -> list[ApplicantSummaryOut]:
    return [
        ApplicantSummaryOut(**_summary(a))
        for a in service.applicants(recruiter, job_id, status_filter)
    ]


# ---- vendor: pipeline -------------------------------------------------------------------
@router.get("/applicants/{applicant_id}", response_model=ApplicantOut)
def get_applicant(applicant_id: uuid.UUID, recruiter: Recruiter, service: Service) -> ApplicantOut:
    return _applicant_out(service, *service.applicant(recruiter, applicant_id))


@router.patch("/applicants/{applicant_id}", response_model=ApplicantOut)
def update_applicant(
    applicant_id: uuid.UUID,
    body: ApplicantPatch,
    recruiter: Recruiter,
    actor: Actor,
    service: Service,
) -> ApplicantOut:
    details = body.model_dump(
        include={"current_ctc", "expected_ctc", "notice_period"}, exclude_none=True
    )
    interview = body.model_dump(
        include={"interview_at", "interview_round", "interview_note"}, exclude_unset=True
    )
    service.update_applicant(
        recruiter,
        applicant_id,
        status=body.status,
        notes=body.notes,
        details=details,
        interview=interview,
        actor=actor.display_name,
    )
    return _applicant_out(service, *service.applicant(recruiter, applicant_id))


@router.delete("/applicants/{applicant_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_applicant(applicant_id: uuid.UUID, recruiter: Recruiter, service: Service) -> None:
    service.delete_applicant(recruiter, applicant_id)


@router.post("/applicants/{applicant_id}/consent", response_model=ApplicantOut)
def record_consent(
    applicant_id: uuid.UUID, body: ConsentIn, recruiter: Recruiter, actor: Actor, service: Service
) -> ApplicantOut:
    service.record_consent(recruiter, applicant_id, body.note, actor.display_name)
    return _applicant_out(service, *service.applicant(recruiter, applicant_id))


@router.post("/applicants/{applicant_id}/forward", response_model=ApplicantOut)
def forward(
    applicant_id: uuid.UUID, recruiter: Recruiter, actor: Actor, service: Service
) -> ApplicantOut:
    service.forward(recruiter, applicant_id, actor.display_name)
    return _applicant_out(service, *service.applicant(recruiter, applicant_id))


@router.get("/applicants/{applicant_id}/activities", response_model=list[ActivityOut])
def list_activities(
    applicant_id: uuid.UUID, recruiter: Recruiter, service: Service
) -> list[ActivityOut]:
    return [ActivityOut.model_validate(a) for a in service.activities(recruiter, applicant_id)]


@router.post(
    "/applicants/{applicant_id}/activities",
    response_model=ActivityOut,
    status_code=status.HTTP_201_CREATED,
)
def add_activity(
    applicant_id: uuid.UUID, body: ActivityIn, recruiter: Recruiter, actor: Actor, service: Service
) -> ActivityOut:
    row = service.add_activity(
        recruiter, applicant_id, kind=body.kind, text=body.text, author=actor.display_name
    )
    return ActivityOut.model_validate(row)


# ---- vendor: the agency's team and reports ----------------------------------------------
def _team_owner(actor: Actor) -> User:
    """Only the agency's owner manages its team."""
    if actor.team_owner_id is not None:
        raise NotFound()
    return actor


TeamOwner = Annotated[User, Depends(_team_owner)]


@router.get("/team", response_model=TeamOut)
def get_team(owner: TeamOwner, service: Service) -> TeamOut:
    return TeamOut(
        invite_token=service.team_invite(owner),
        members=[TeamMemberOut.model_validate(m) for m in service.team(owner)],
    )


@router.post("/team/invite", response_model=TeamOut)
def new_team_invite(owner: TeamOwner, service: Service) -> TeamOut:
    service.team_invite(owner, new=True)
    return get_team(owner, service)


@router.delete("/team/{member_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_member(member_id: uuid.UUID, owner: TeamOwner, service: Service) -> None:
    service.remove_member(owner, member_id)


@router.get("/reports", response_model=list[ReportRowOut])
def report(recruiter: Recruiter, service: Service) -> list[ReportRowOut]:
    return [ReportRowOut(**row) for row in service.report(recruiter)]


@router.get("/applicants/{applicant_id}/resume")
def download_resume(applicant_id: uuid.UUID, recruiter: Recruiter, service: Service) -> Response:
    return _file_response(*service.resume_file(recruiter, applicant_id))


# ---- vendor: talent pool ----------------------------------------------------------------
@router.get("/pool", response_model=list[PoolCandidateOut])
def list_pool(
    recruiter: Recruiter,
    service: Service,
    q: Annotated[str, Query(max_length=120)] = "",
    min_years: Annotated[float | None, Query(ge=0, le=60)] = None,
) -> list[PoolCandidateOut]:
    return [_pool_out(c) for c in service.pool(recruiter, q, min_years)]


@router.post("/pool", response_model=PoolUploadOut, status_code=status.HTTP_201_CREATED)
async def upload_pool(
    recruiter: Recruiter,
    service: Service,
    files: Annotated[list[UploadFile], File(description="Up to 20 PDF, DOCX or TXT resumes")],
) -> PoolUploadOut:
    added, failed = [], []
    for upload in files[:MAX_POOL_FILES]:
        name = upload.filename or "resume"
        try:
            added.append(_pool_out(service.add_to_pool(recruiter, name, await upload.read())))
        except AppError as error:  # one unreadable file doesn't stop the others
            failed.append(PoolUploadFailure(file_name=name, message=error.message))
    for upload in files[MAX_POOL_FILES:]:
        failed.append(
            PoolUploadFailure(
                file_name=upload.filename or "resume", message="Only 20 files at a time."
            )
        )
    return PoolUploadOut(added=added, failed=failed)


@router.patch("/pool/{candidate_id}", response_model=PoolCandidateOut)
def update_pool(
    candidate_id: uuid.UUID, body: PoolPatch, recruiter: Recruiter, service: Service
) -> PoolCandidateOut:
    return _pool_out(
        service.update_pool_candidate(
            recruiter, candidate_id, name=body.name, email=body.email, phone=body.phone
        )
    )


@router.delete("/pool/{candidate_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_pool(candidate_id: uuid.UUID, recruiter: Recruiter, service: Service) -> None:
    service.delete_pool_candidate(recruiter, candidate_id)


@router.get("/pool/{candidate_id}/resume")
def download_pool_resume(
    candidate_id: uuid.UUID, recruiter: Recruiter, service: Service
) -> Response:
    return _file_response(*service.pool_file(recruiter, candidate_id))


# ---- client company ---------------------------------------------------------------------
def _vendor_company(service: RecruitingService, job: RecruiterJob) -> str | None:
    vendor = service.db.get(User, job.owner_id)
    return vendor.company_name if vendor else None


def _agency(service: RecruitingService, job: RecruiterJob) -> str:
    """Who an applicant's details go to: the agency's name (its owner's, if none was given)."""
    vendor = service.db.get(User, job.owner_id)
    return (vendor.company_name or vendor.display_name) if vendor else job.company


@client_router.get("/jobs", response_model=list[ClientJobOut])
def client_jobs(user: ClientUser, service: Service) -> list[ClientJobOut]:
    return [
        ClientJobOut(
            id=j.id,
            title=j.title,
            location=j.location,
            status=j.status,
            created_at=j.created_at,
            forwarded=total,
            decided=decided,
            vendor_company=_vendor_company(service, j),
            openings=j.openings,
            deadline=j.deadline,
        )
        for j, total, decided in service.client_jobs(user)
    ]


def _client_candidate(a: JobApplicant) -> dict[str, Any]:
    met, total, missing = required_summary(a.match)
    return {
        "id": a.id,
        "name": a.name,
        "score": a.score,
        "required_met": met,
        "required_total": total,
        "missing_skills": missing,
        "forwarded_at": a.forwarded_at,
        "client_status": a.client_status or "pending",
        "client_feedback": a.client_feedback,
        "current_ctc": a.current_ctc,
        "expected_ctc": a.expected_ctc,
        "notice_period": a.notice_period,
        "interview_at": a.interview_at,
        "interview_round": a.interview_round,
        "interview_note": a.interview_note,
    }


@client_router.post("/jobs", response_model=ClientJobDetailOut, status_code=status.HTTP_201_CREATED)
def client_add_job(body: ClientJobIn, user: ClientUser, service: Service) -> ClientJobDetailOut:
    job = service.client_add_job(
        user,
        title=body.title.strip(),
        location=(body.location or "").strip() or None,
        description=body.description.strip(),
        details={"openings": body.openings, "deadline": body.deadline},
    )
    return client_job(job.id, user, service)


@client_router.get("/jobs/{job_id}", response_model=ClientJobDetailOut)
def client_job(job_id: uuid.UUID, user: ClientUser, service: Service) -> ClientJobDetailOut:
    job = service.client_job(user, job_id)
    people = service.forwarded(user, job_id)
    return ClientJobDetailOut(
        id=job.id,
        title=job.title,
        location=job.location,
        status=job.status,
        created_at=job.created_at,
        forwarded=len(people),
        decided=sum(1 for p in people if p.client_status not in (None, "pending")),
        vendor_company=_vendor_company(service, job),
        openings=job.openings,
        deadline=job.deadline,
        description=job.description,
        requirements=[
            RecruiterRequirementOut(text=r["text"], tier=r["tier"])
            for r in job.analysis.get("requirements", [])
        ],
    )


@client_router.get("/jobs/{job_id}/candidates", response_model=list[ClientCandidateOut])
def client_candidates(
    job_id: uuid.UUID, user: ClientUser, service: Service
) -> list[ClientCandidateOut]:
    return [ClientCandidateOut(**_client_candidate(a)) for a in service.forwarded(user, job_id)]


def _client_detail(a: JobApplicant, job: RecruiterJob) -> ClientCandidateDetailOut:
    return ClientCandidateDetailOut(
        **_client_candidate(a),
        job_id=job.id,
        job_title=job.title,
        match=a.match,
        profile=_profile(a.resume_content),
    )


@client_router.get("/candidates/{applicant_id}", response_model=ClientCandidateDetailOut)
def client_candidate(
    applicant_id: uuid.UUID, user: ClientUser, service: Service
) -> ClientCandidateDetailOut:
    return _client_detail(*service.forwarded_one(user, applicant_id))


@client_router.patch("/candidates/{applicant_id}", response_model=ClientCandidateDetailOut)
def decide(
    applicant_id: uuid.UUID, body: ClientDecisionIn, user: ClientUser, service: Service
) -> ClientCandidateDetailOut:
    service.decide(
        user,
        applicant_id,
        decision=body.client_status,
        feedback=body.client_feedback,
        interview=body.model_dump(
            include={"interview_at", "interview_round", "interview_note"}, exclude_unset=True
        ),
    )
    return _client_detail(*service.forwarded_one(user, applicant_id))


@client_router.get("/candidates/{applicant_id}/resume")
def client_resume(applicant_id: uuid.UUID, user: ClientUser, service: Service) -> Response:
    """The profile as a PDF, without contact details: to share inside the company."""
    name, pdf = service.client_resume(user, applicant_id)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}",
            "X-Content-Type-Options": "nosniff",
        },
    )


# ---- public: an agency's team invite link -----------------------------------------------
@team_invite_router.get("/{token}", response_model=TeamInviteOut)
def team_invite(token: str, service: Service) -> TeamInviteOut:
    owner = service.team_by_invite(token)
    return TeamInviteOut(company_name=owner.company_name, owner_name=owner.display_name)


# ---- public: a client's invite link -----------------------------------------------------
@invite_router.get("/{token}", response_model=InviteOut)
def invite(token: str, service: Service) -> InviteOut:
    client, vendor = service.invite(token)
    return InviteOut(client_name=client.name, vendor_company=vendor.company_name)


# ---- public: a requirement's apply link -------------------------------------------------
@public_router.get("/{token}", response_model=PublicJobOut)
def public_job(token: str, service: Service) -> PublicJobOut:
    job = service.public_job(token)
    return PublicJobOut(
        title=job.title,
        company=job.company,
        agency=_agency(service, job),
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
    return AppliedOut(job_title=job.title, company=job.company, agency=_agency(service, job))

from fastapi import APIRouter

from app.account.router import router as account_router
from app.admin.router import router as admin_router
from app.ai.router import router as ai_router
from app.api.v1 import health, system
from app.applications.router import notifications_router
from app.applications.router import router as applications_router
from app.assistant.router import router as assistant_router
from app.auth.router import router as auth_router
from app.billing.router import router as billing_router
from app.coverletters.router import router as coverletters_router
from app.insights.router import router as insights_router
from app.interview.router import router as interview_router
from app.jobs.router import router as jobs_router
from app.jobsearch.router import router as jobsearch_router
from app.matching.router import router as matching_router
from app.output.router import router as output_router
from app.proofs.router import router as proofs_router
from app.recruiting.router import client_router, team_invite_router
from app.recruiting.router import invite_router as client_invites_router
from app.recruiting.router import public_router as careers_router
from app.recruiting.router import router as recruiter_router
from app.resumes.router import router as resumes_router
from app.search.router import router as search_router
from app.stories.router import router as stories_router
from app.tailoring.router import router as tailoring_router

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health.router)
api_router.include_router(auth_router)
api_router.include_router(account_router)
api_router.include_router(admin_router)
api_router.include_router(recruiter_router)
api_router.include_router(careers_router)
api_router.include_router(client_router)
api_router.include_router(client_invites_router)
api_router.include_router(team_invite_router)
api_router.include_router(system.router)
api_router.include_router(resumes_router)
api_router.include_router(jobsearch_router)
api_router.include_router(jobs_router)
api_router.include_router(matching_router)
api_router.include_router(tailoring_router)
api_router.include_router(output_router)
api_router.include_router(applications_router)
api_router.include_router(notifications_router)
api_router.include_router(interview_router)
api_router.include_router(ai_router)
api_router.include_router(assistant_router)
api_router.include_router(billing_router)
api_router.include_router(insights_router)
api_router.include_router(proofs_router)
api_router.include_router(coverletters_router)
api_router.include_router(search_router)
api_router.include_router(stories_router)

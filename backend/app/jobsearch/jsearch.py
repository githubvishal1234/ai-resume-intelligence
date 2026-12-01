"""Live job openings from the JSearch API (OpenWeb Ninja), which reads Google for Jobs.

One GET to ``{base}/search-v2`` per page of up to 10 jobs; each page uses one request credit.
Pages chain by cursor: the response's ``data.cursor`` fetches the next page. There is no total
count. Standard library only (no SDK). The key travels in a header and is never logged or put
in an error; errors carry the HTTP status only.

The key header and base URL are settings, so the same client works with OpenWeb Ninja's own
API (``x-api-key``) or the RapidAPI listing (``X-RapidAPI-Key`` plus ``X-RapidAPI-Host``).
"""

from __future__ import annotations

import json
import logging
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from app.core.config import Settings
from app.core.errors import AppError
from app.jobs.fetch import html_to_text

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 20
USER_AGENT = "CorCareerAI/1.0"
# Fresh openings only: older postings are mostly filled.
DATE_POSTED = "month"

JobType = Literal["full_time", "part_time", "contract", "internship"]
WorkMode = Literal["remote", "hybrid", "onsite"]
_EMPLOYMENT = {
    "full_time": "FULLTIME",
    "part_time": "PARTTIME",
    "contract": "CONTRACTOR",
    "internship": "INTERN",
}


class JobSearchNotConfigured(AppError):
    status_code = 503
    code = "JOB_SEARCH_NOT_CONFIGURED"
    message = "Live job search is not set up on this deployment."


class JobSearchFailed(AppError):
    status_code = 502
    code = "JOB_SEARCH_FAILED"
    message = "The job search service did not answer. Please try again in a minute."


@dataclass(frozen=True)
class Listing:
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


@dataclass(frozen=True)
class Page:
    listings: list[Listing]
    cursor: str | None  # fetches the next page; None when there is no more


def configured(settings: Settings) -> bool:
    return settings.jsearch_api_key is not None


def _text(value: object) -> str | None:
    return value.strip() or None if isinstance(value, str) else None


def _number(value: object) -> float | None:
    return float(value) if isinstance(value, int | float) and not isinstance(value, bool) else None


def _when(value: object) -> datetime | None:
    try:
        return (
            datetime.fromisoformat(value.replace("Z", "+00:00")) if isinstance(value, str) else None
        )
    except ValueError:
        return None


def _link(*values: object) -> str | None:
    """The first http(s) link; anything else (javascript:, data:, ...) is never shown."""
    for value in values:
        url = _text(value)
        if url and urllib.parse.urlsplit(url).scheme in ("http", "https"):
            return url
    return None


def parse(payload: object) -> Page:
    """Listings from JSearch's JSON; entries without an id, a title or a web link are skipped.

    Reads ``data.jobs`` with ``data.cursor`` (search-v2) and also a plain ``data`` list (the
    older search endpoint, no cursor).
    """
    body = payload if isinstance(payload, dict) else {}
    data = body.get("data")
    jobs = data.get("jobs") if isinstance(data, dict) else data
    cursor = _text(data.get("cursor")) if isinstance(data, dict) else None
    listings: list[Listing] = []
    for raw in jobs if isinstance(jobs, list) else []:
        if not isinstance(raw, dict):
            continue
        title = _text(raw.get("job_title"))
        url = _link(raw.get("job_apply_link"), raw.get("job_google_link"))
        if not title or not url or raw.get("job_id") is None:
            continue
        place = ", ".join(p for p in (_text(raw.get("job_city")), _text(raw.get("job_state"))) if p)
        listings.append(
            Listing(
                id=str(raw["job_id"]),
                title=html_to_text(title),
                company=_text(raw.get("employer_name")),
                location=_text(raw.get("job_location")) or place or None,
                description=html_to_text(_text(raw.get("job_description")) or ""),
                url=url,
                created=_when(raw.get("job_posted_at_datetime_utc")),
                salary_min=_number(raw.get("job_min_salary")),
                salary_max=_number(raw.get("job_max_salary")),
                salary_period=_text(raw.get("job_salary_period")),
                employment_type=_text(raw.get("job_employment_type")),
                remote=raw.get("job_is_remote") is True,
                publisher=_text(raw.get("job_publisher")),
            )
        )
    return Page(listings=listings, cursor=cursor if listings else None)


def search(
    settings: Settings,
    what: str,
    where: str,
    cursor: str | None = None,
    job_type: JobType | None = None,
    work_mode: WorkMode | None = None,
) -> Page:
    if settings.jsearch_api_key is None:
        raise JobSearchNotConfigured()
    # JSearch reads the place from the query itself ("data engineer in Pune").
    words = f"{what} in {where}" if where else what
    if work_mode == "hybrid":
        words += " hybrid"  # no hybrid filter upstream; the word narrows the search
    query: dict[str, str] = {
        "query": words,
        "country": settings.jsearch_country,
        "num_pages": "1",
        "date_posted": DATE_POSTED,
    }
    if cursor:
        query["cursor"] = cursor
    if job_type:
        query["employment_types"] = _EMPLOYMENT[job_type]
    if work_mode == "remote":
        query["work_from_home"] = "true"
    base = settings.jsearch_api_base.rstrip("/")
    headers = {
        "Accept": "application/json",
        "User-Agent": USER_AGENT,
        settings.jsearch_key_header: settings.jsearch_api_key.get_secret_value(),
    }
    if settings.jsearch_key_header.lower() == "x-rapidapi-key":
        headers["X-RapidAPI-Host"] = urllib.parse.urlsplit(base).hostname or ""
    # The base URL is configuration (https enforced in production), never user input.
    request = urllib.request.Request(  # noqa: S310
        f"{base}/search-v2?{urllib.parse.urlencode(query)}", headers=headers
    )
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:  # noqa: S310
            page = parse(json.loads(response.read()))
    except urllib.error.HTTPError as exc:
        logger.warning("job_search_failed", extra={"status": exc.code})
        raise JobSearchFailed() from None
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        logger.warning("job_search_failed", extra={"status": None})
        raise JobSearchFailed() from None
    if work_mode == "onsite":
        # ponytail: drops only jobs JSearch marks remote; hybrid ones may remain.
        page = Page([item for item in page.listings if not item.remote], page.cursor)
    return page

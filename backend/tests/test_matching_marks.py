"""What the lists say about a job's requirements: proven, partly met, only listed or missing."""

from __future__ import annotations

from datetime import date

from app.jobs.analyzer import analyze_job
from app.matching.matcher import full_line, match
from app.matching.router import _mark
from app.resumes.content import Education, Experience, ResumeContent, Skill


def test_partly_met_is_not_called_only_listed() -> None:
    resume = ResumeContent(
        experience=[
            Experience(
                id="e1",
                title="Engineer",
                company="Acme",
                start_date="Jan 2023",
                current=True,
                bullets=["Built Python services for billing."],
            )
        ],
        education=[Education(id="d1", degree="Bachelor of Technology", institution="NIT")],
        skills=[Skill(id="s1", name="Docker")],
    )
    job = analyze_job(
        "Backend Engineer\nRequirements:\n- Experience with Python\n"
        "- Experience with Python and Kubernetes\n- 5+ years of software experience\n"
        "- Master's degree in Computer Science\n- Knowledge of Docker\n- Knowledge of Kafka\n"
    )
    asked = match(resume, job, date(2026, 12, 28)).model_dump(mode="json")["requirements"]
    assert [_mark(r) for r in asked] == [
        "proven",
        "partly",  # Python is shown, Kubernetes is not there
        "partly",  # 4 years of 5
        "partly",  # a lower degree
        "listed",
        "missing",
    ]
    similar_words = {"status": "strong", "evidence": []}
    assert _mark(similar_words) == "partly"


def test_a_line_edited_since_is_still_found_by_its_start() -> None:
    start = "Moved the nightly reporting service for 120 stores to PostgreSQL"
    resume = ResumeContent(experience=[Experience(id="e1", bullets=["Short.", f"{start}, twice."])])
    assert full_line(resume, "experience", "e1", f"{start}.") == f"{start}, twice."
    assert full_line(resume, "experience", "e1", "Engineer Acme") is None

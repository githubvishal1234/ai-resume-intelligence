"""How Ananya words her questions about a job post. Needs no database."""

from __future__ import annotations

from datetime import date

import pytest

from app.interview.questions import build_questions
from app.interview.wording import about_duty, about_gap, about_requirement, near_skill
from app.jobs.analyzer import analyze_job
from app.matching.matcher import match
from app.resumes.parser import parse_resume
from tests.fixtures import SAMPLE_TEXT
from tests.test_jobs import JD


@pytest.mark.parametrize(
    ("line", "asked"),
    [
        (
            "5+ years of professional software engineering experience.",
            "They want at least 5 years of professional software engineering experience. "
            "Which part of your work shows that best?",
        ),
        (
            "3-5 years experience in B2B sales (mandatory)",
            "They want at least 3 years experience in B2B sales. "
            "Which part of your work shows that best?",
        ),
        (
            "Strong experience with Python and FastAPI or Django.",
            "Tell me about your experience with Python and FastAPI or Django. "
            "What is your best example?",
        ),
        (
            "Prior experience with Unity3D or Unreal Engine using C++ is a strong plus.",
            "Tell me about your experience with Unity3D or Unreal Engine using C++. "
            "What is your best example?",
        ),
        (
            "Proficient in Tally and GST returns",
            "Tell me about your experience with Tally and GST returns. What is your best example?",
        ),
        (
            "Ability to work with little supervision.",
            "When did you last have to work with little supervision? Tell me what you did.",
        ),
        ("SQL", "Tell me about your experience with SQL. What is your best example?"),
        # Anything else is quoted, never bent into a sentence it doesn't fit.
        (
            "Bachelor's degree in Computer Science or a related field.",
            "The job asks for this: “Bachelor's degree in Computer Science or a related field”. "
            "Where have you shown that in your work?",
        ),
    ],
)
def test_requirements_are_asked_about_not_read_out(line: str, asked: str) -> None:
    assert about_requirement(line, 0) == asked


def test_duties_read_on_or_are_quoted() -> None:
    assert about_duty("Mentor engineers and review code.", 0).startswith(
        "In this job you would mentor engineers and review code. "
    )
    assert "to own SQL reporting" in about_duty("Own SQL reporting", 2)
    assert about_duty("Project: Human Resource System", 0).startswith("This role involves “")
    assert about_duty("Review" + " many things" * 20, 1).startswith("This role involves “")


def test_two_in_a_row_are_worded_differently() -> None:
    lines = [about_requirement("Knowledge of Excel", turn) for turn in range(3)]
    assert len(set(lines)) == 3
    assert len({about_gap("Kafka", None, turn) for turn in range(3)}) == 3


def test_what_the_resume_shows_is_not_called_missing() -> None:
    assert near_skill("REST", ["Python", "FastAPI"]) == "FastAPI"
    assert near_skill("Kafka", ["FastAPI"]) is None
    resume, job = parse_resume(SAMPLE_TEXT).content, analyze_job(JD)
    result = match(resume, job, date(2026, 10, 12))
    questions = build_questions(resume, job, result, title="Backend Engineer", company="Acme")
    rest = next(q for q in questions if q.category == "gap" and "REST" in q.text)
    assert rest.text == "The job asks for REST. How has your work with FastAPI prepared you for it?"
    # Both jobs that show a part of "Python and FastAPI or Django", not only the first.
    both = next(q for q in questions if "Python and FastAPI or Django" in q.text)
    assert "Brightpath Labs and Senior Software Engineer at Acme Analytics" in both.tips[1]

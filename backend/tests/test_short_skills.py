"""Skills that stand alone on a line of a job post, however short. Needs no database."""

from __future__ import annotations

import pytest

from app.jobs.analyzer import analyze_job
from app.skills.vocabulary import find_skills


def _found(text: str) -> set[str]:
    return {s.name for s in analyze_job(text).skills}


def test_short_skills_on_their_own_lines_count() -> None:
    names = ["Java", "SQL", "AWS", "React", "Tally", "C++", "C", "R", "Go", "Python"]
    post = "Developer\nRequirements:\n" + "\n".join(f"- {name}" for name in names)
    analysis = analyze_job(post)
    assert [r.text for r in analysis.requirements] == names
    assert {s.name for s in analysis.skills} == set(names)
    assert {s.tier for s in analysis.skills} == {"required"}
    # A post without headings, and one that only would like it.
    assert _found("Backend Developer\nJava\nSQL\n") == {"Java", "SQL"}
    nice = analyze_job("Developer\nRequirements:\n- Python\nNice to have:\n- AWS\n")
    assert {s.name: s.tier for s in nice.skills} == {"Python": "required", "AWS": "nice_to_have"}


def test_other_short_lines_are_still_left_out() -> None:
    post = "Developer\nApply\nSave\nMore\nRequirements:\n- Python\n- N/A\n- etc.\n- 5+\n- .\n"
    assert [r.text for r in analyze_job(post).requirements] == ["Python"]
    # What the company does or offers is not asked for.
    assert _found("Developer\nRequirements:\n- Python\nBenefits\n- SQL\n") == {"Python"}


@pytest.mark.parametrize(
    ("text", "skills"),
    [
        ("R", ["R"]),
        ("Grade C in school", []),
        ("Keep a tally of the daily visitors", []),
        ("Accounts in Tally Prime and Excel", ["Tally", "Excel"]),
        ("go to market plans", []),
    ],
)
def test_a_name_in_a_sentence_still_needs_care(text: str, skills: list[str]) -> None:
    assert find_skills(text) == skills

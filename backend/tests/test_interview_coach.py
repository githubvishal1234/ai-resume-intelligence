"""What Ananya answers when asked for help: nothing in a sample is made up. Needs no database."""

from __future__ import annotations

from typing import Any

import pytest

from app.ai.provider import LLMCapabilities, LLMProvider, LLMUsage, StructuredResult
from app.interview.coach import Reply, ask_coach
from app.interview.questions import HR_QUESTIONS
from app.resumes.parser import parse_resume
from tests.fixtures import SAMPLE_TEXT

RESUME = parse_resume(SAMPLE_TEXT).content
QUESTION = HR_QUESTIONS[0]


class _Says(LLMProvider):
    name = "fake"
    model = "fake-1"
    capabilities = LLMCapabilities(structured_output=True)

    def __init__(self, reply: Reply) -> None:
        self.reply = reply
        self.seen = ""

    def generate_structured(self, schema: Any, messages: Any, **_: Any) -> Any:
        self.seen = "\n".join(m.content for m in messages)
        return StructuredResult(self.reply, LLMUsage(), "fake", "fake-1", 1.0)


def _ask(reply: Reply, answer: str = "") -> str:
    said, _ = ask_coach("How should I answer?", QUESTION, answer, RESUME, "A job.", _Says(reply))
    return said


def test_samples_are_the_resumes_own_lines() -> None:
    model = _Says(Reply(reply="They want proof.", resume_lines=[2, 2, 99], question="What broke?"))
    said, check = ask_coach("How should I answer?", QUESTION, "", RESUME, "A job.", model)
    assert said == (
        "They want proof. You could say: I designed a FastAPI service handling 2M requests a day "
        "with 99.95% uptime. What broke?"
    )
    assert check == []
    assert "\n2. Designed a FastAPI service handling 2M requests/day" in model.seen


@pytest.mark.parametrize(
    "made_up",
    [
        "They want growth. You could say: I over-engineer, so I now set time boxes.",
        "They want growth. Pick a real one, like “I cut missed deadlines in half”.",
        "They want growth. For example, tell them you missed a release by 2 days.",
    ],
)
def test_a_made_up_sample_is_cut_at_its_sentence(made_up: str) -> None:
    said = _ask(Reply(reply=made_up, question="What is yours?"))
    assert said == "They want growth. What is yours?"


def test_a_weakness_is_never_suggested() -> None:
    reply = (
        "Pick a real weakness that doesn't affect the work, like preferring solo coding. Explain "
        "the steps you took — pair programming, mentoring — to improve."
    )
    assert _ask(Reply(reply=reply, question="Which one is yours?")) == (
        "Pick a real weakness that doesn't affect the work. Explain the steps you took to improve. "
        "Which one is yours?"
    )


def test_their_own_answer_can_be_shortened() -> None:
    short = "You could say: I led the PostgreSQL move and cut latency by 40%."
    assert _ask(Reply(reply=short), answer="I led the move to PostgreSQL...") == short


def test_a_line_that_is_no_deed_is_quoted_and_there_is_always_something_to_say() -> None:
    resume = RESUME.model_copy(deep=True)
    resume.experience[0].bullets[0] = "Responsible for month-end close"
    model = _Says(Reply(reply="You could say: I am the best.", resume_lines=[1]))
    said, _ = ask_coach("How?", QUESTION, "", resume, "A job.", model)
    assert said == (
        "Let's work this one out together. You could say: On my resume I have: Responsible for "
        "month-end close."
    )

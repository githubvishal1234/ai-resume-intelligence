"""Asks about a line of a job post the way an HR manager would, not by reading it out.

Rules only, so a line of an unusual shape is quoted as it is: better stiff than wrong. `turn` is the
place of the question among others of its kind, so that two in a row are not worded the same.
"""

from __future__ import annotations

import re

from app.skills.vocabulary import canonical

# "... is preferred", "... (mandatory)": about the job post, not a part of the question.
_ASIDE = re.compile(
    r"\s*[(,]?\s*(?:(?:is|are)\s+(?:an?\s+)?(?:\w+\s+)?)?"
    r"(?:preferred|required|mandatory|desirable|desired|essential|plus|advantage|must|must[- ]have)"
    r"\)?\s*$",
    re.IGNORECASE,
)
_YEARS = re.compile(
    r"^(?:(?:at least|minimum(?: of)?|over|around)\s+)?(\d{1,2})\s*"
    r"(\+|(?:-|–|to)\s*\d{1,2}\+?)?\s*(?:or more\s+)?years?['’]?\s+(?=\w)(.+)$",
    re.IGNORECASE,
)
_KNOWS = re.compile(
    r"^(?:(?:a|an|the|strong|solid|good|excellent|proven|prior|deep|sound|working|practical|basic"
    r"|extensive|hands[- ]on|in[- ]depth|thorough|demonstrated|professional|relevant|and)\s+)*"
    r"(?:experience|knowledge|understanding|proficiency|expertise|familiarity|exposure|background"
    r"|skills?|command|grasp)\s+(?:with|of|in|on|using|to)\s+(.+)$",
    re.IGNORECASE,
)
_GOOD_AT = re.compile(
    r"^(?:highly\s+)?(?:proficient|skilled|experienced|fluent|familiar|expert|strong|good)\s+"
    r"(?:in|with|at)\s+(.+)$",
    re.IGNORECASE,
)
_ABLE = re.compile(r"^(?:the\s+)?(?:ability|able|must be able)\s+to\s+(.+)$", re.IGNORECASE)

# A duty that starts with one of these reads on after "you would".
_DO = re.compile(
    r"(?:anal[yi][sz]e|architect|assist|automate|build|check|collaborate|communicate|conduct"
    r"|configure|contribute|coordinate|create|define|deliver|deploy|design|develop|document|drive"
    r"|ensure|establish|evaluate|execute|gather|generate|guide|handle|help|identify|implement"
    r"|improve|integrate|interact|investigate|lead|liaise|maintain|manage|mentor|migrate|monitor"
    r"|negotiate|operate|optimi[sz]e|organi[sz]e|own|participate|partner|perform|plan|prepare"
    r"|present|process|produce|provide|recommend|report|research|resolve|review|run|scale|sell|set"
    r"|support|take|test|track|train|translate|troubleshoot|understand|update|use|validate|work"
    r"|write)\b(?!:)",
    re.IGNORECASE,
)
LONGEST = 130  # more than this is not said in one breath


def _start_low(text: str) -> str:
    """Lower case at the start, unless it is a name or an abbreviation: "SQL", "FastAPI"."""
    first = text.split()[0] if text.split() else ""
    return text if any(c.isupper() for c in first[1:]) else text[:1].lower() + text[1:]


def about_requirement(text: str, turn: int) -> str:
    """A question about something the job asks for and the resume shows."""
    line = _ASIDE.sub("", text.strip().rstrip(".")).strip()
    if len(line) <= LONGEST:
        if m := _YEARS.match(line):
            open_ended = m[2] or re.match(r"at least|minimum", line, re.IGNORECASE)
            least = "at least " if open_ended else ""
            return (
                f"They want {least}{m[1]} years {_start_low(m[3])}. "
                "Which part of your work shows that best?"
            )
        if m := _ABLE.match(line):
            return f"When did you last have to {_start_low(m[1])}? Tell me what you did."
        m = _KNOWS.match(line) or _GOOD_AT.match(line)
        known = m[1] if m else canonical(line)  # or just the name of a skill: "SQL"
        if known:
            return (
                f"Tell me about your experience with {known}. What is your best example?",
                f"This job needs someone who knows {known}. What have you done with it?",
                f"How good are you with {known}? Give me one example that shows it.",
            )[turn % 3]
    return f"The job asks for this: “{line}”. Where have you shown that in your work?"


def about_duty(text: str, turn: int) -> str:
    """A question about something the job involves."""
    line = text.strip().rstrip(".")
    if len(line) <= LONGEST and _DO.match(line):
        duty = _start_low(line)
        return (
            f"In this job you would {duty}. How would you start in your first few months?",
            f"In this job you would also {duty}. Where would you begin?",
            f"Part of the work is to {duty}. How would you go about it?",
        )[turn % 3]
    return f"This role involves “{line}”. How would you approach it in your first few months?"


def about_skill(skill: str, turn: int) -> str:
    """A question about a skill that is on the resume."""
    return (
        f"How have you used {skill}, and what would you do differently next time?",
        f"Tell me about some work you did with {skill}. What was the hardest part?",
        f"What have you learned about {skill} that you didn't know when you started?",
    )[turn % 3]


def about_gap(skill: str, near: str | None, turn: int) -> str:
    """A question about a skill that isn't on the resume. `near`: one on it that is close."""
    if near:
        return f"The job asks for {skill}. How has your work with {near} prepared you for it?"
    return (
        f"The job needs {skill}, and I don't see it on your resume. How would you handle that?",
        f"I didn't find {skill} on your resume. What is the closest thing you have done?",
        f"If you had to start using {skill} next month, how would you learn it?",
    )[turn % 3]


# Work with one of these is work with the first: saying "you have no REST" to someone who built a
# FastAPI service is wrong.
_NEAR = {
    "REST": ("FastAPI", "Django", "Flask", "Express", "NestJS", "Spring Boot", "Laravel"),
    "Git": ("GitHub", "GitLab", "Bitbucket"),
    "SQL": ("PostgreSQL", "MySQL", "SQL Server", "Oracle"),
}


def near_skill(skill: str, known: list[str]) -> str | None:
    return next((k for k in _NEAR.get(skill, ()) if k in known), None)

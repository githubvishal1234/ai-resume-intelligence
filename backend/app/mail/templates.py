"""Plain-text email templates. Context values are inserted as text, never as markup."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from app.core.branding import PRODUCT_NAME


def render(template: str, context: Mapping[str, Any]) -> tuple[str, str]:
    if template == "password_reset":
        minutes = int(context["ttl_minutes"])
        return (
            f"Reset your {PRODUCT_NAME} password",
            f"Hello {context['display_name']},\n\n"
            f"Someone asked to reset the password for your {PRODUCT_NAME} account. "
            f"To choose a new password, open this link within {minutes} minutes:\n\n"
            f"{context['link']}\n\n"
            "The link works once. If you didn't ask for this, you can ignore this email: "
            "your password has not changed.\n",
        )
    if template == "profile_forwarded":
        return (
            f"New candidate for {context['job_title']}: {context['candidate']}",
            f"Hello {context['display_name']},\n\n"
            f"{context['vendor']} forwarded {context['candidate']} for {context['job_title']}. "
            "The candidate agreed to be put forward.\n\n"
            f"Review the profile and record your decision:\n{context['link']}\n",
        )
    if template == "client_decision":
        feedback = f"\nTheir feedback: {context['feedback']}\n" if context.get("feedback") else ""
        if context.get("interview"):
            feedback += f"\nInterview: {context['interview']}\n"
        return (
            f"{context['client']}: {context['decision']} for {context['candidate']}",
            f"Hello {context['display_name']},\n\n"
            f"{context['client']} marked {context['candidate']} ({context['job_title']}) "
            f"as: {context['decision']}.\n{feedback}\n"
            f"Open the candidate:\n{context['link']}\n",
        )
    if template == "client_requirement":
        return (
            f"New requirement from {context['client']}: {context['job_title']}",
            f"Hello {context['display_name']},\n\n"
            f"{context['client']} added a requirement, {context['job_title']}. "
            "It's already matched against your talent pool.\n\n"
            f"Open it:\n{context['link']}\n",
        )
    raise KeyError(f"Unknown email template '{template}'.")

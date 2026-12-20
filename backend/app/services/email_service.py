"""SMTP delivery for staff invitation emails."""

import os
import smtplib
from email.message import EmailMessage


def send_staff_invitation_email(*, recipient: str, full_name: str, invitation_url: str) -> None:
    """Send a one-time staff invitation link using configured SMTP credentials."""
    host = os.getenv("SMTP_HOST")
    username = os.getenv("SMTP_USERNAME")
    password = os.getenv("SMTP_PASSWORD")
    sender = os.getenv("SMTP_FROM_EMAIL")
    port_value = os.getenv("SMTP_PORT", "587")

    if not all((host, username, password, sender)):
        raise RuntimeError("Staff invitation email is not configured.")

    try:
        port = int(port_value)
    except ValueError as exc:
        raise RuntimeError("SMTP_PORT must be a valid port number.") from exc

    message = EmailMessage()
    message["Subject"] = "Your GrievSathi staff account invitation"
    message["From"] = sender
    message["To"] = recipient
    message.set_content(
        f"""Hello {full_name},

A GrievSathi system administrator has invited you to activate your staff account.

Open this one-time link to set your password and configure two-factor authentication:

{invitation_url}

This invitation expires in 24 hours. If you were not expecting this invitation, you can ignore this email.

GrievSathi
"""
    )

    try:
        with smtplib.SMTP(host, port, timeout=15) as smtp:
            smtp.ehlo()
            smtp.starttls()
            smtp.ehlo()
            smtp.login(username, password)
            smtp.send_message(message)
    except (OSError, smtplib.SMTPException) as exc:
        raise RuntimeError("Unable to send the staff invitation email.") from exc

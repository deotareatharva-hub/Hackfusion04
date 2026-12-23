"""Fan out shared incident events to every individually tracked grievance."""

from app.models.grievance import Grievance
from app.models.incident import IncidentGrievance
from app.models.workflow import GrievanceSupporter, Notification


def notify_incident_citizens(
    db,
    incident_id: int,
    notification_type: str,
    title: str,
    message: str,
) -> dict:
    """Create one notification per recipient *per grievance* in an incident.

    A citizen who owns or supports two grievances in the same incident receives
    two notifications, each linked to the correct grievance reference. This
    deliberately preserves independent citizen tracking rather than collapsing
    recipients into one incident-level notification.
    """
    links = (
        db.query(IncidentGrievance.grievance_id, Grievance.citizen_id)
        .join(Grievance, Grievance.id == IncidentGrievance.grievance_id)
        .filter(
            IncidentGrievance.incident_id == incident_id,
            IncidentGrievance.link_status == "confirmed",
        )
        .all()
    )

    notification_count = 0
    notified_grievances = set()
    for grievance_id, owner_user_id in links:
        recipients = {owner_user_id}
        supporter_rows = (
            db.query(GrievanceSupporter.citizen_id)
            .filter(GrievanceSupporter.grievance_id == grievance_id)
            .all()
        )
        recipients.update(user_id for (user_id,) in supporter_rows)

        # Deduplicate within this grievance only. A citizen linked to multiple
        # grievances must retain one independently traceable update per ID.
        for user_id in recipients:
            db.add(Notification(
                user_id=user_id,
                grievance_id=grievance_id,
                type=notification_type,
                title=title[:160],
                message=f"Update for your grievance #{grievance_id}: {message}"[:1000],
            ))
            notification_count += 1
        notified_grievances.add(grievance_id)

    return {
        "incident_id": incident_id,
        "grievance_count": len(notified_grievances),
        "notification_count": notification_count,
    }

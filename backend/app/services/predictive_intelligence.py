"""Rules-based predictive SLA intelligence; scores are not calibrated probabilities."""
from __future__ import annotations

import hashlib
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from math import ceil
from statistics import median

from sqlalchemy.exc import IntegrityError

from app.models.department import Department
from app.models.grievance import Grievance
from app.models.grievance_category import GrievanceCategory
from app.models.grievance_history import GrievanceHistory
from app.models.role_profiles import DepartmentAdmin
from app.models.sla_risk_alert import SlaRiskAlert
from app.models.user import User
from app.models.workflow import Notification

ACTIVE_STATUSES = ("submitted", "pending_review", "assigned", "in_progress", "awaiting_department", "awaiting_citizen")
TERMINAL_HISTORY_STATUSES = {"resolved", "closed"}
MIN_RELIABLE_SAMPLE = 8
RECURRENCE_WINDOW_DAYS = 90


def _utc(value):
    if value is None:
        return None
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _percentile(values, percentile):
    ordered = sorted(values)
    if not ordered:
        return 0.0
    index = max(0, min(len(ordered) - 1, ceil(percentile * len(ordered)) - 1))
    return float(ordered[index])


def _privacy_eligible(row):
    return not bool(getattr(row, "sensitive", False)) and not bool(getattr(row, "identity_hiding", False))


def build_historical_benchmarks(history_rows):
    """Aggregate completed privacy-eligible history at multiple cohort levels."""
    groups = defaultdict(list)
    for row in history_rows:
        if not _privacy_eligible(row):
            continue
        if (getattr(row, "status", "") or "").strip().lower() not in TERMINAL_HISTORY_STATUSES:
            continue
        submitted, resolved, sla = (
            getattr(row, "submission_date", None),
            getattr(row, "resolution_date", None),
            getattr(row, "sla_days", None),
        )
        if not submitted or not resolved or not sla or int(sla) <= 0:
            continue
        duration = (resolved - submitted).days
        if duration < 0:
            continue
        dept, category = getattr(row, "department_code", None), getattr(row, "category_code", None)
        record = {
            "duration": float(duration),
            "sla": float(sla),
            "breached": duration > int(sla),
            "origin": getattr(row, "data_origin", None) or "",
        }
        groups[("all",)].append(record)
        if category:
            groups[("category", category)].append(record)
        if dept:
            groups[("department", dept)].append(record)
        if dept and category:
            groups[("department_category", dept, category)].append(record)

    result = {}
    for key, rows in groups.items():
        durations = [r["duration"] for r in rows]
        slas = [r["sla"] for r in rows]
        origins = [r["origin"].strip().lower() for r in rows if r["origin"]]
        result[key] = {
            "sample_size": len(rows),
            "median_resolution_days": round(float(median(durations)), 2),
            "p75_resolution_days": round(_percentile(durations, 0.75), 2),
            "median_sla_days": round(float(median(slas)), 2),
            "breach_rate": round(sum(r["breached"] for r in rows) / len(rows), 4),
            "synthetic_only": bool(origins) and all("synthetic" in x or "demo" in x for x in origins),
        }
    return result


def select_benchmark(benchmarks, department_code, category_code):
    keys = []
    if department_code and category_code:
        keys.append(("department_category", department_code, category_code))
    if category_code:
        keys.append(("category", category_code))
    if department_code:
        keys.append(("department", department_code))
    keys.append(("all",))
    return next((benchmarks[key] for key in keys if key in benchmarks), None)


def score_grievance_risk(grievance, benchmark=None, now=None, sla_days=None, sla_due_at=None):
    """Calculate a transparent time-pressure index; only use history at n >= 8."""
    now = _utc(now or datetime.now(timezone.utc))
    created = _utc(getattr(grievance, "created_at", None))
    if not created:
        return None
    due = _utc(sla_due_at or getattr(grievance, "sla_due_at", None))
    effective_sla = sla_days or getattr(grievance, "sla_days_snapshot", None)
    if due is None and effective_sla:
        due = created + timedelta(days=int(effective_sla))
    if due is None:
        return None
    effective_sla = max(1, int(effective_sla or (due - created).days or 1))
    elapsed_hours = max(0.0, (now - created).total_seconds() / 3600)
    remaining_hours = (due - now).total_seconds() / 3600
    elapsed_days = elapsed_hours / 24
    sample = int((benchmark or {}).get("sample_size", 0))
    history_rate = float(benchmark["breach_rate"]) if sample >= MIN_RELIABLE_SAMPLE and benchmark else None
    reasons = []

    if remaining_hours < 0:
        level, score = "breached", 100
        reasons.append("The recorded SLA deadline has passed.")
    else:
        score = min(80.0, max(0.0, (elapsed_days / effective_sla) * 80.0))
        if history_rate is not None:
            score += history_rate * 20.0
            if history_rate >= 0.5:
                reasons.append(f"Comparable history breached {history_rate:.0%} of the time ({sample} completed cases).")
        if remaining_hours <= 24:
            score = max(score, 85.0)
            reasons.append("Less than 24 hours remain before the SLA deadline.")
        elif remaining_hours <= 72:
            score = max(score, 70.0)
            reasons.append("Less than 72 hours remain before the SLA deadline.")
        if elapsed_days / effective_sla >= 0.75:
            reasons.append("At least 75% of the allowed SLA duration has elapsed.")
        score = round(min(100.0, score))
        level = "high" if score >= 75 else "medium" if score >= 45 else "low"
        if level in {"medium", "high"} and not reasons:
            reasons.append("Combined time-pressure indicators reached the risk threshold.")
    if not reasons:
        reasons.append("The case is within its SLA window; continue normal monitoring.")

    return {
        "grievance_id": getattr(grievance, "id", None),
        "title": getattr(grievance, "title", None) or "Grievance",
        "status": getattr(grievance, "status", None),
        "category_code": getattr(grievance, "category_code", None),
        "department_id": getattr(grievance, "department_id", None),
        "sla_days": effective_sla,
        "sla_due_at": due.isoformat(),
        "elapsed_days": round(elapsed_days, 2),
        "remaining_hours": round(remaining_hours, 1),
        "risk_level": level,
        "risk_score": int(score),
        "risk_reasons": reasons,
        "historical_sample_size": sample,
        "historical_breach_rate": history_rate,
        "historical_p75_days": (benchmark or {}).get("p75_resolution_days") if sample >= MIN_RELIABLE_SAMPLE else None,
        "evidence_quality": "sufficient_history" if sample >= MIN_RELIABLE_SAMPLE else "limited_history",
    }


def detect_recurring_patterns(history_rows, today=None):
    """Find repeated category/locality reports over 30/90 days, including resolved cases."""
    today = today or date.today()
    groups = defaultdict(list)
    for row in history_rows:
        if not _privacy_eligible(row):
            continue
        submitted, category = getattr(row, "submission_date", None), getattr(row, "category_code", None)
        if not submitted or not category:
            continue
        age = (today - submitted).days
        if age < 0 or age >= RECURRENCE_WINDOW_DAYS:
            continue
        locality = (getattr(row, "broad_location_locality", None) or "").strip()
        taluka = (getattr(row, "broad_location_taluka", None) or "").strip()
        if not locality and not taluka:
            continue
        key = (category, " ".join(locality.casefold().split()), " ".join(taluka.casefold().split()), getattr(row, "department_code", None))
        groups[key].append(row)

    patterns = []
    for (category_code, _, _, department_code), rows in groups.items():
        n30 = sum(1 for row in rows if 0 <= (today - row.submission_date).days < 30)
        n90 = len(rows)
        if n30 < 3 and n90 < 5:
            continue
        origins = [(getattr(r, "data_origin", None) or "").strip().lower() for r in rows if getattr(r, "data_origin", None)]
        demo = bool(origins) and all("synthetic" in x or "demo" in x for x in origins)
        patterns.append({
            "category_code": category_code,
            "category": next((getattr(r, "category", None) for r in rows if getattr(r, "category", None)), category_code),
            "department_code": department_code,
            "locality": next((getattr(r, "broad_location_locality", None) for r in rows if getattr(r, "broad_location_locality", None)), None),
            "taluka": next((getattr(r, "broad_location_taluka", None) for r in rows if getattr(r, "broad_location_taluka", None)), None),
            "reports_30_days": n30,
            "reports_90_days": n90,
            "first_report_date": min(r.submission_date for r in rows).isoformat(),
            "latest_report_date": max(r.submission_date for r in rows).isoformat(),
            "risk_level": "high" if n30 >= 5 or n90 >= 10 else "moderate",
            "data_quality": "synthetic_demo" if demo else "historical",
        })
    patterns.sort(key=lambda x: (x["reports_30_days"], x["reports_90_days"]), reverse=True)
    return patterns[:20]


def build_bottleneck_insights(benchmarks, departments_by_code=None):
    departments_by_code = departments_by_code or {}
    results = []
    for key, stats in benchmarks.items():
        if not key or key[0] != "department_category" or stats["sample_size"] < 3:
            continue
        department = departments_by_code.get(key[1])
        n = stats["sample_size"]
        results.append({
            "department_code": key[1],
            "department_name": department.name if department else key[1],
            "category_code": key[2],
            "sample_size": n,
            "median_resolution_days": stats["median_resolution_days"],
            "p75_resolution_days": stats["p75_resolution_days"],
            "median_sla_days": stats["median_sla_days"],
            "breach_rate": stats["breach_rate"] if n >= MIN_RELIABLE_SAMPLE else None,
            "evidence_quality": "sufficient_history" if n >= MIN_RELIABLE_SAMPLE else "limited_sample",
            "data_quality": "synthetic_demo" if stats["synthetic_only"] else "historical",
        })
    results.sort(key=lambda x: (
        x["breach_rate"] if x["breach_rate"] is not None else -1,
        x["p75_resolution_days"] / max(x["median_sla_days"], 1),
    ), reverse=True)
    return results[:10]


def _load_history(db):
    return db.query(GrievanceHistory).filter(
        GrievanceHistory.submission_date.isnot(None),
        GrievanceHistory.sensitive.is_(False),
        GrievanceHistory.identity_hiding.is_(False),
    ).all()


def _collect_live_predictions(db, benchmarks, now, department_id=None, persist_snapshots=False):
    query = db.query(Grievance).filter(Grievance.status.in_(ACTIVE_STATUSES))
    if department_id is not None:
        query = query.filter(Grievance.department_id == department_id)
    grievances = query.order_by(Grievance.created_at.asc()).all()
    categories = {x.category_code: x for x in db.query(GrievanceCategory).all()}
    departments = {x.id: x for x in db.query(Department).all()}
    results = []

    for grievance in grievances:
        if grievance.is_sensitive or grievance.identity_hiding:
            continue
        category = categories.get(grievance.category_code)
        days = grievance.sla_days_snapshot or (category.sla_days if category else None)
        if not days or not grievance.created_at:
            continue
        due = grievance.sla_due_at or (_utc(grievance.created_at) + timedelta(days=int(days)))
        if persist_snapshots and (grievance.sla_days_snapshot is None or grievance.sla_due_at is None):
            grievance.sla_days_snapshot = int(days)
            grievance.sla_due_at = due

        effective_department_id = grievance.department_id
        if effective_department_id is None and category and grievance.status == "pending_review":
            effective_department_id = category.responsible_department_id
        department = departments.get(effective_department_id)
        benchmark = select_benchmark(
            benchmarks, department.department_code if department else None, grievance.category_code
        )
        item = score_grievance_risk(grievance, benchmark, now=now, sla_days=int(days), sla_due_at=due)
        if not item:
            continue
        item["department_id"] = effective_department_id
        item["department_name"] = department.name if department else "Awaiting review"
        item["category"] = f"{category.category} / {category.subcategory}" if category else grievance.category_code or "Unclassified"
        item["is_pending_review"] = grievance.status == "pending_review"
        results.append(item)
    results.sort(key=lambda x: (x["risk_score"], -x["remaining_hours"]), reverse=True)
    return results


def get_predictive_dashboard(db, department_id=None, now=None):
    now = _utc(now or datetime.now(timezone.utc))
    history = _load_history(db)
    benchmarks = build_historical_benchmarks(history)
    risks = _collect_live_predictions(db, benchmarks, now, department_id)
    departments = db.query(Department).all()
    by_code = {x.department_code: x for x in departments}
    code = next((x.department_code for x in departments if x.id == department_id), None) if department_id is not None else None
    bottlenecks = build_bottleneck_insights(benchmarks, by_code)
    recurring = detect_recurring_patterns(history, today=now.date())
    if code:
        bottlenecks = [x for x in bottlenecks if x["department_code"] == code]
        recurring = [x for x in recurring if x["department_code"] == code]

    completed_count = (benchmarks.get(("all",)) or {}).get("sample_size", 0)
    origins = {(getattr(x, "data_origin", None) or "").strip().lower() for x in history if getattr(x, "data_origin", None)}
    warnings = ["Risk scores are rules-based prioritisation indicators, not calibrated probabilities."]
    if origins and all("synthetic" in x or "demo" in x for x in origins):
        warnings.append("Historical data contains synthetic demonstration records. Treat department rates and recurrence patterns as pilot insights, not measured real-world performance.")
    if completed_count < MIN_RELIABLE_SAMPLE:
        warnings.append("Too few completed historical cases exist for reliable cohort statistics; scores rely mainly on remaining SLA time.")

    return {
        "generated_at": now.isoformat(),
        "summary": {
            "active_cases_analyzed": len(risks),
            "high_risk_count": sum(x["risk_level"] == "high" for x in risks),
            "medium_risk_count": sum(x["risk_level"] == "medium" for x in risks),
            "breached_count": sum(x["risk_level"] == "breached" for x in risks),
            "recurring_pattern_count": len(recurring),
            "historical_completed_sample_size": completed_count,
        },
        "risk_cases": risks[:20],
        "bottlenecks": bottlenecks,
        "recurring_patterns": recurring,
        "warnings": warnings,
    }


def _persist_alert(db, alert):
    try:
        with db.begin_nested():
            db.add(alert)
            db.flush()
        return True
    except IntegrityError:
        return False


def run_predictive_analysis(db, now=None):
    """Scheduled idempotent analysis. Unique keys prevent repeat notifications."""
    now = _utc(now or datetime.now(timezone.utc))
    history = _load_history(db)
    benchmarks = build_historical_benchmarks(history)
    risks = _collect_live_predictions(db, benchmarks, now, persist_snapshots=True)
    risk_alerts_created = 0

    for item in risks:
        if item["risk_level"] == "low":
            continue
        due_day = item["sla_due_at"][:10]
        alert = SlaRiskAlert(
            insight_type="sla_risk",
            grievance_id=item["grievance_id"],
            department_id=item["department_id"],
            risk_level=item["risk_level"],
            risk_score=item["risk_score"],
            risk_factors={
                "reasons": item["risk_reasons"],
                "remaining_hours": item["remaining_hours"],
                "elapsed_days": item["elapsed_days"],
                "sla_days": item["sla_days"],
                "evidence_quality": item["evidence_quality"],
            },
            historical_sample_size=item["historical_sample_size"],
            historical_breach_rate=item["historical_breach_rate"],
            dedupe_key=f"sla:{item['grievance_id']}:{item['risk_level']}:{due_day}",
            observed_at=now,
        )
        if not _persist_alert(db, alert):
            continue
        if item["is_pending_review"]:
            recipients = {uid for (uid,) in db.query(User.id).filter(User.role == "system_admin").all()}
        else:
            recipients = {uid for (uid,) in db.query(DepartmentAdmin.user_id).filter(
                DepartmentAdmin.department_id == item["department_id"]
            ).all()}
            officer_id = db.query(Grievance.assigned_officer_id).filter(Grievance.id == item["grievance_id"]).scalar()
            if officer_id:
                recipients.add(officer_id)
        title = "Grievance SLA breached" if item["risk_level"] == "breached" else "Grievance approaching SLA breach"
        message = (
            f"Grievance #{item['grievance_id']} is {item['risk_level']} risk "
            f"(rule-based score {item['risk_score']}/100). Remaining SLA time: "
            f"{item['remaining_hours']} hours. Please review the case."
        )
        for uid in recipients:
            db.add(Notification(user_id=uid, grievance_id=item["grievance_id"], type="sla_risk", title=title, message=message[:1000]))
        risk_alerts_created += 1

    departments = {x.department_code: x for x in db.query(Department).all()}
    recurrence_alerts_created = 0
    patterns = detect_recurring_patterns(history, today=now.date())
    for item in patterns:
        department = departments.get(item["department_code"])
        digest_source = "|".join((item["category_code"] or "", item["locality"] or "", item["taluka"] or "", item["department_code"] or "")).casefold()
        digest = hashlib.sha256(digest_source.encode("utf-8")).hexdigest()[:32]
        alert = SlaRiskAlert(
            insight_type="recurrence",
            grievance_id=None,
            department_id=department.id if department else None,
            risk_level=item["risk_level"],
            risk_score=float(min(100, 50 + item["reports_30_days"] * 5 + item["reports_90_days"] * 2)),
            risk_factors={
                "category_code": item["category_code"],
                "category": item["category"],
                "locality": item["locality"],
                "taluka": item["taluka"],
                "reports_30_days": item["reports_30_days"],
                "reports_90_days": item["reports_90_days"],
                "latest_report_date": item["latest_report_date"],
                "data_quality": item["data_quality"],
            },
            historical_sample_size=item["reports_90_days"],
            historical_breach_rate=None,
            dedupe_key=f"recurrence:{digest}:{now.strftime('%Y-%m')}",
            observed_at=now,
        )
        if not _persist_alert(db, alert):
            continue
        if department:
            recipients = {uid for (uid,) in db.query(DepartmentAdmin.user_id).filter(DepartmentAdmin.department_id == department.id).all()}
        else:
            recipients = {uid for (uid,) in db.query(User.id).filter(User.role == "system_admin").all()}
        location = ", ".join(part for part in (item["locality"], item["taluka"]) if part) or "an unclassified locality"
        message = (
            f"Recurring {item['category']} complaints detected in {location}: "
            f"{item['reports_30_days']} report(s) in 30 days and {item['reports_90_days']} in 90 days. "
            "Review the underlying area issue."
        )
        for uid in recipients:
            db.add(Notification(user_id=uid, grievance_id=None, type="recurrence", title="Recurring grievance pattern detected", message=message[:1000]))
        recurrence_alerts_created += 1

    db.commit()
    return {
        "status": "completed",
        "analyzed_at": now.isoformat(),
        "active_cases_analyzed": len(risks),
        "high_risk_count": sum(x["risk_level"] == "high" for x in risks),
        "medium_risk_count": sum(x["risk_level"] == "medium" for x in risks),
        "breached_count": sum(x["risk_level"] == "breached" for x in risks),
        "risk_alerts_created": risk_alerts_created,
        "recurring_patterns_detected": len(patterns),
        "recurrence_alerts_created": recurrence_alerts_created,
        "historical_completed_sample_size": (benchmarks.get(("all",)) or {}).get("sample_size", 0),
        "risk_scores_are_probabilities": False,
    }

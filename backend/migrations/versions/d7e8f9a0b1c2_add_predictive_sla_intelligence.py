"""Add SLA snapshots and idempotent predictive insight alerts.

Revision ID: d7e8f9a0b1c2
Revises: b9c0d1e2f3a4
"""
from alembic import op
import sqlalchemy as sa


revision = "d7e8f9a0b1c2"
down_revision = "b9c0d1e2f3a4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("grievances", sa.Column("sla_days_snapshot", sa.Integer(), nullable=True))
    op.add_column("grievances", sa.Column("sla_due_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_grievances_sla_due_at", "grievances", ["sla_due_at"])
    op.execute(sa.text("""
        UPDATE grievances AS g
        SET sla_days_snapshot = c.sla_days,
            sla_due_at = g.created_at + (c.sla_days * INTERVAL '1 day')
        FROM grievance_categories AS c
        WHERE g.category_code = c.category_code
          AND g.created_at IS NOT NULL
          AND g.sla_days_snapshot IS NULL
    """))
    op.create_table(
        "sla_risk_alerts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("insight_type", sa.String(length=30), nullable=False),
        sa.Column("grievance_id", sa.Integer(), sa.ForeignKey("grievances.id", ondelete="SET NULL"), nullable=True),
        sa.Column("department_id", sa.Integer(), sa.ForeignKey("departments.id", ondelete="SET NULL"), nullable=True),
        sa.Column("risk_level", sa.String(length=20), nullable=False),
        sa.Column("risk_score", sa.Float(), nullable=False),
        sa.Column("risk_factors", sa.JSON(), nullable=False),
        sa.Column("historical_sample_size", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("historical_breach_rate", sa.Float(), nullable=True),
        sa.Column("dedupe_key", sa.String(length=180), nullable=False),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.UniqueConstraint("dedupe_key", name="uq_sla_risk_alert_dedupe_key"),
    )
    op.create_index("ix_sla_risk_alerts_insight_type", "sla_risk_alerts", ["insight_type"])
    op.create_index("ix_sla_risk_alerts_grievance_id", "sla_risk_alerts", ["grievance_id"])
    op.create_index("ix_sla_risk_alerts_department_id", "sla_risk_alerts", ["department_id"])


def downgrade() -> None:
    op.drop_index("ix_sla_risk_alerts_department_id", table_name="sla_risk_alerts")
    op.drop_index("ix_sla_risk_alerts_grievance_id", table_name="sla_risk_alerts")
    op.drop_index("ix_sla_risk_alerts_insight_type", table_name="sla_risk_alerts")
    op.drop_table("sla_risk_alerts")
    op.drop_index("ix_grievances_sla_due_at", table_name="grievances")
    op.drop_column("grievances", "sla_due_at")
    op.drop_column("grievances", "sla_days_snapshot")

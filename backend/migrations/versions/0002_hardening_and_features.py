"""Add hardening, snapshots, refresh tokens, outbox events, audit logs, and RLS."""
from alembic import op
import sqlalchemy as sa
from app.db.base import Base
from app import models  # noqa: F401

revision = "0002_hardening_and_features"
down_revision = "0001_initial"
branch_labels = None
depends_on = None

TENANT_TABLES = [
    "competitions",
    "questions",
    "question_options",
    "competition_questions",
    "competition_sessions",
    "participants",
    "participant_answers",
    "participant_scores",
    "session_questions",
    "score_events",
    "session_events",
]


def _column_exists(inspector, table_name: str, column_name: str) -> bool:
    return any(col["name"] == column_name for col in inspector.get_columns(table_name))


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    # Ensure new tables exist on existing databases upgraded from 0001_initial.
    Base.metadata.create_all(bind=bind)

    if not _column_exists(inspector, "competitions", "created_at"):
        op.add_column("competitions", sa.Column("created_at", sa.DateTime(timezone=True), nullable=True))
    if not _column_exists(inspector, "competitions", "is_archived"):
        op.add_column("competitions", sa.Column("is_archived", sa.Boolean(), nullable=False, server_default=sa.false()))
    if not _column_exists(inspector, "questions", "is_archived"):
        op.add_column("questions", sa.Column("is_archived", sa.Boolean(), nullable=False, server_default=sa.false()))
    if not _column_exists(inspector, "competition_sessions", "paused_at"):
        op.add_column("competition_sessions", sa.Column("paused_at", sa.DateTime(timezone=True), nullable=True))
    if not _column_exists(inspector, "competition_sessions", "event_seq"):
        op.add_column("competition_sessions", sa.Column("event_seq", sa.Integer(), nullable=False, server_default="0"))
    if not _column_exists(inspector, "competition_sessions", "auto_advance"):
        op.add_column("competition_sessions", sa.Column("auto_advance", sa.Boolean(), nullable=False, server_default=sa.false()))

    if bind.dialect.name == "postgresql":
        for table in TENANT_TABLES:
            op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
            op.execute(f"DROP POLICY IF EXISTS tenant_isolation_{table} ON {table}")
            op.execute(
                f"""
                CREATE POLICY tenant_isolation_{table} ON {table}
                USING (
                    current_setting('app.bypass_rls', true) = 'on'
                    OR organization_id = NULLIF(current_setting('app.current_organization_id', true), '')
                )
                WITH CHECK (
                    current_setting('app.bypass_rls', true) = 'on'
                    OR organization_id = NULLIF(current_setting('app.current_organization_id', true), '')
                )
                """
            )
        op.execute("ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY")
        op.execute("DROP POLICY IF EXISTS tenant_isolation_audit_logs ON audit_logs")
        op.execute(
            """
            CREATE POLICY tenant_isolation_audit_logs ON audit_logs
            USING (
                current_setting('app.bypass_rls', true) = 'on'
                OR organization_id = NULLIF(current_setting('app.current_organization_id', true), '')
            )
            WITH CHECK (
                current_setting('app.bypass_rls', true) = 'on'
                OR organization_id = NULLIF(current_setting('app.current_organization_id', true), '')
            )
            """
        )


def downgrade():
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table in TENANT_TABLES + ["audit_logs"]:
            op.execute(f"DROP POLICY IF EXISTS tenant_isolation_{table} ON {table}")
            op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
    for table in ("audit_logs", "session_events", "score_events", "session_questions", "password_reset_tokens", "refresh_tokens"):
        op.drop_table(table)

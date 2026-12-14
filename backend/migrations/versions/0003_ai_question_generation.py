"""Add AI question generation jobs, drafts, usage tracking, and RLS policies."""
from alembic import op
import sqlalchemy as sa

revision = "0003_ai_question_generation"
down_revision = "0002_hardening_and_features"
branch_labels = None
depends_on = None

AI_TENANT_TABLES = [
    "ai_generation_jobs",
    "ai_generation_drafts",
    "ai_usage_logs",
]


def _enable_tenant_rls(bind):
    if bind.dialect.name != "postgresql":
        return
    for table in AI_TENANT_TABLES:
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


def upgrade():
    bind = op.get_bind()
    existing_tables = {
        table for table in AI_TENANT_TABLES if sa.inspect(bind).has_table(table)
    }
    if existing_tables:
        if existing_tables != set(AI_TENANT_TABLES):
            raise RuntimeError("AI generation tables are only partially present; refusing an unsafe migration")
        # Earlier migrations create from current model metadata, which may include these newer tables.
        _enable_tenant_rls(bind)
        return

    op.create_table(
        "ai_generation_jobs",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("organization_id", sa.String(length=36), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("created_by", sa.String(length=36), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("provider", sa.String(length=40), nullable=False),
        sa.Column("model", sa.String(length=120), nullable=False),
        sa.Column("is_mock", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("status", sa.String(length=30), nullable=False, server_default="pending"),
        sa.Column("config_json", sa.JSON(), nullable=False),
        sa.Column("source_metadata_json", sa.JSON(), nullable=False),
        sa.Column("requested_count", sa.Integer(), nullable=False),
        sa.Column("generated_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("input_tokens", sa.Integer(), nullable=True),
        sa.Column("output_tokens", sa.Integer(), nullable=True),
        sa.Column("estimated_cost_usd", sa.Float(), nullable=True),
        sa.Column("duration_ms", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("organization_id", "id", name="uq_ai_job_org_id"),
    )
    op.create_index("ix_ai_generation_jobs_organization_id", "ai_generation_jobs", ["organization_id"])
    op.create_index("ix_ai_generation_jobs_created_by", "ai_generation_jobs", ["created_by"])
    op.create_index("ix_ai_generation_jobs_status", "ai_generation_jobs", ["status"])

    op.create_table(
        "ai_generation_drafts",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("job_id", sa.String(length=36), sa.ForeignKey("ai_generation_jobs.id"), nullable=False),
        sa.Column("organization_id", sa.String(length=36), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("question_text", sa.Text(), nullable=False),
        sa.Column("options_json", sa.JSON(), nullable=False),
        sa.Column("correct_option", sa.String(length=1), nullable=False),
        sa.Column("explanation", sa.Text(), nullable=True),
        sa.Column("difficulty", sa.String(length=20), nullable=False, server_default="medium"),
        sa.Column("topic", sa.String(length=120), nullable=False, server_default="General"),
        sa.Column("cognitive_level", sa.String(length=30), nullable=False, server_default="understanding"),
        sa.Column("source_reference", sa.String(length=300), nullable=False, server_default="Provided content"),
        sa.Column("review_status", sa.String(length=20), nullable=False, server_default="pending"),
        sa.Column("admin_edits_json", sa.JSON(), nullable=True),
        sa.Column("saved_question_id", sa.String(length=36), sa.ForeignKey("questions.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reviewed_by", sa.String(length=36), sa.ForeignKey("users.id"), nullable=True),
        sa.ForeignKeyConstraint(
            ["organization_id", "job_id"],
            ["ai_generation_jobs.organization_id", "ai_generation_jobs.id"],
            name="fk_ai_draft_org_job",
        ),
    )
    op.create_index("ix_ai_generation_drafts_job_id", "ai_generation_drafts", ["job_id"])
    op.create_index("ix_ai_generation_drafts_organization_id", "ai_generation_drafts", ["organization_id"])
    op.create_index("ix_ai_generation_drafts_review_status", "ai_generation_drafts", ["review_status"])

    op.create_table(
        "ai_usage_logs",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("organization_id", sa.String(length=36), sa.ForeignKey("organizations.id"), nullable=False),
        sa.Column("job_id", sa.String(length=36), sa.ForeignKey("ai_generation_jobs.id"), nullable=False),
        sa.Column("provider", sa.String(length=40), nullable=False),
        sa.Column("model", sa.String(length=120), nullable=False),
        sa.Column("is_mock", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("requested_questions", sa.Integer(), nullable=False),
        sa.Column("generated_questions", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("input_tokens", sa.Integer(), nullable=True),
        sa.Column("output_tokens", sa.Integer(), nullable=True),
        sa.Column("estimated_cost_usd", sa.Float(), nullable=True),
        sa.Column("duration_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["organization_id", "job_id"],
            ["ai_generation_jobs.organization_id", "ai_generation_jobs.id"],
            name="fk_ai_usage_org_job",
        ),
    )
    op.create_index("ix_ai_usage_logs_organization_id", "ai_usage_logs", ["organization_id"])
    op.create_index("ix_ai_usage_logs_job_id", "ai_usage_logs", ["job_id"])

    _enable_tenant_rls(bind)


def downgrade():
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table in AI_TENANT_TABLES:
            op.execute(f"DROP POLICY IF EXISTS tenant_isolation_{table} ON {table}")
            op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
    op.drop_table("ai_usage_logs")
    op.drop_table("ai_generation_drafts")
    op.drop_table("ai_generation_jobs")

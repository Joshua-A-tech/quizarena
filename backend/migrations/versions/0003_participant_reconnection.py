"""Add participant reconnection token lifecycle fields."""

from alembic import op
import sqlalchemy as sa


revision = "0003_participant_reconnection"
down_revision = "0003_ai_question_generation"
branch_labels = None
depends_on = None


def _column_exists(inspector, table_name: str, column_name: str) -> bool:
    return any(col["name"] == column_name for col in inspector.get_columns(table_name))


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not _column_exists(inspector, "participants", "token_expires_at"):
        op.add_column("participants", sa.Column("token_expires_at", sa.DateTime(timezone=True), nullable=True))
    if not _column_exists(inspector, "participants", "token_revoked_at"):
        op.add_column("participants", sa.Column("token_revoked_at", sa.DateTime(timezone=True), nullable=True))


def downgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if _column_exists(inspector, "participants", "token_revoked_at"):
        op.drop_column("participants", "token_revoked_at")
    if _column_exists(inspector, "participants", "token_expires_at"):
        op.drop_column("participants", "token_expires_at")

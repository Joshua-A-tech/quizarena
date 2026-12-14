from sqlalchemy import text
from sqlalchemy.orm import Session


def set_tenant_context(db: Session, organization_id: str | None) -> None:
    """Set transaction-local PostgreSQL RLS tenant context (no-op on SQLite)."""
    bind = db.get_bind()
    if bind is None or bind.dialect.name != "postgresql":
        return
    if organization_id:
        db.execute(text("SELECT set_config('app.current_organization_id', :org_id, true)"), {"org_id": organization_id})
        db.execute(text("SELECT set_config('app.bypass_rls', 'off', true)"))
    else:
        db.execute(text("SELECT set_config('app.current_organization_id', '', true)"))
        db.execute(text("SELECT set_config('app.bypass_rls', 'on', true)"))

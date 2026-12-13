from app.core.config import settings
from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models import PlatformUser

def main():
    db = SessionLocal()
    try:
        email = settings.bootstrap_admin_email.lower()
        existing = db.query(PlatformUser).filter_by(email=email).first()
        if existing:
            print(f"Platform administrator already exists: {email}")
            return
        if settings.environment == "production" and settings.bootstrap_admin_password == "CHANGE_ME_NOW":
            raise RuntimeError("Set a strong BOOTSTRAP_ADMIN_PASSWORD before bootstrapping production")
        admin = PlatformUser(email=email, full_name="QuizArena Platform Owner",
                             password_hash=hash_password(settings.bootstrap_admin_password),
                             role="superadmin")
        db.add(admin); db.commit()
        print(f"Created platform administrator: {email}")
    finally:
        db.close()

if __name__ == "__main__":
    main()

from datetime import datetime, timedelta
import bcrypt

LOCKOUT_MINUTES = 15
MAX_FAILED_ATTEMPTS = 5

def _to_bcrypt_bytes(secret: str) -> bytes:
    # bcrypt accepts passwords up to 72 bytes
    return secret.encode("utf-8")[:72]

def hash_password(password: str) -> str:
    pw_bytes = _to_bcrypt_bytes(password)
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(pw_bytes, salt).decode("utf-8")

def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        pw_bytes = _to_bcrypt_bytes(plain_password)
        return bcrypt.checkpw(pw_bytes, hashed_password.encode("utf-8"))
    except ValueError:
        return False

def is_account_locked(locked_until: str | None) -> tuple[bool, datetime]:
    now = datetime.now()
    if locked_until:
        locked_dt = datetime.fromisoformat(locked_until)
        if now < locked_dt:
            return True, now
    return False, now

def calculate_lockout_until(failed_attempts: int, now: datetime) -> str | None:
    if failed_attempts >= MAX_FAILED_ATTEMPTS:
        return (now + timedelta(minutes=LOCKOUT_MINUTES)).isoformat()
    return None
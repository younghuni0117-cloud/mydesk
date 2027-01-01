"""Opt-in, exact-origin, short-lived homepage pairing. No cross-site cookies."""
import secrets
import threading
import time
from urllib.parse import urlsplit

HOMEPAGE_ORIGIN = "https://younghuni0117-cloud.github.io"


def validate_origin(value):
    if value is None:
        return None
    parsed = urlsplit(value)
    if (parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password
            or parsed.path or parsed.query or parsed.fragment or value != f"https://{parsed.netloc}"):
        raise ValueError("홈페이지 origin은 경로 없는 HTTPS 주소여야 합니다.")
    return value


class Pairing:
    def __init__(self, origin=None, ttl=1800):
        self.origin = validate_origin(origin)
        self.ttl = ttl
        self.sessions = {}
        self.lock = threading.Lock()

    def issue(self, origin):
        if not self.origin or origin != self.origin:
            raise ValueError("허용되지 않은 홈페이지입니다.")
        with self.lock:
            now = time.monotonic()
            self.sessions = {key: until for key, until in self.sessions.items() if until > now}
            if len(self.sessions) >= 8:
                raise ValueError("기기 연결 한도입니다. 기존 연결을 해제하거나 만료 후 다시 연결하세요.")
            token = secrets.token_urlsafe(32)
            self.sessions[token] = now + self.ttl
            return dict(token=token, expires_at=time.time() + self.ttl)

    def authorized(self, origin, header):
        if not self.origin or origin != self.origin or not header.startswith("Bearer "):
            return False
        token = header[7:]
        with self.lock:
            until = self.sessions.get(token, 0)
            return until > time.monotonic()

    def revoke(self, header):
        with self.lock:
            self.sessions.pop(header.removeprefix("Bearer "), None)

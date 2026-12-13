from starlette.requests import Request

from app import security
from app.config import Settings


def test_host_database_urls_use_psycopg():
    for scheme in ("postgres", "postgresql", "postgresql+psycopg"):
        assert Settings(database_url=f"{scheme}://u:p@h/d").database_url == "postgresql+psycopg://u:p@h/d"
    assert Settings(database_url="sqlite:///./x.db").database_url == "sqlite:///./x.db"


def test_client_ip_is_taken_from_the_frontend_only_with_the_secret(monkeypatch):
    monkeypatch.setattr(security, "get_settings", lambda: Settings(proxy_secret="s3cret"))

    def ip(secret):
        headers = [(b"x-client-ip", b"203.0.113.9"), (b"x-proxy-secret", secret)]
        return security.client_ip(Request({"type": "http", "headers": headers, "client": ("10.0.0.1", 1)}))

    assert ip(b"s3cret") == "203.0.113.9"
    assert ip(b"wrong") == ip(b"\xe9") == "10.0.0.1"

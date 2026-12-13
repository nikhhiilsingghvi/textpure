import hashlib
import hmac
import io
import json
import time
from datetime import timedelta

import pymupdf
import pytest
from docx import Document as DocxDocument
from sqlalchemy import text as sql

from app.config import get_settings
from app.db import SessionLocal, engine
from app.models import Document, User, utcnow
from app.services import segment, usage

SAMPLE = (
    "It is important to note that renewable energy plays a crucial role in our future. "
    "Furthermore, solar panels have become much cheaper over the last ten years. "
    "Moreover, wind farms now supply a large share of power in several countries. "
    "Additionally, battery storage is improving at a steady and reliable pace. "
    "However, grid operators still face real challenges when demand rises quickly.\r\n\r\n"
    "I watched my uncle install panels in Pune. Took him two days. He grumbled the whole time, "
    "mostly about the roof, which leaked, and about the man who sold him the inverter. "
    "Worth it? He says yes, though the bill only dropped by 40% and not the 90% promised.\n"
    "  Trailing spaces, tabs\tand emoji \U0001F331 must survive exactly.  "
)


def analyze(client, text=None, file=None):
    if file:
        response = client.post("/api/documents/file", files={"file": file})
    else:
        response = client.post("/api/documents/text", json={"text": text or SAMPLE})
    assert response.status_code == 200, response.text
    events = [json.loads(line) for line in response.text.splitlines()]
    return events


def signup(client, email="asha@example.com"):
    response = client.post("/api/auth/signup",
                           json={"name": "Asha", "email": email, "password": "correct-horse-battery"})
    assert response.status_code == 201, response.text
    return response.json()


def test_text_is_preserved_byte_for_byte(client):
    events = analyze(client)
    assert [e["stage"] for e in events] == [
        "fingerprint", "rhythm", "repetition", "phrasing", "transitions", "uniformity", "verify", "done"]
    document = events[-1]["document"]
    assert document["text"] == SAMPLE
    assert document["integrity"]["status"] == "preserved"
    assert document["integrity"]["text_sha256"] == hashlib.sha256(SAMPLE.encode()).hexdigest()
    base = f"/api/documents/{document['id']}"
    assert client.get(f"{base}/original").content == SAMPLE.encode()
    assert client.get(f"{base}/export?format=txt").content == SAMPLE.encode()


def test_analysis_explains_itself(client):
    result = analyze(client)[-1]["document"]["analysis"]
    estimate = result["estimate"]
    assert 0 <= estimate["low"] <= estimate["score"] <= estimate["high"] <= 100
    assert estimate["confidence"] in ("low", "moderate")
    reasons = " ".join(r for flag in result["flags"] for r in flag["reasons"])
    assert "Furthermore" in reasons and "crucial role" in reasons
    assert result["engine"]["experimental"] is True and result["limitations"]


def test_short_text_gets_no_score(client):
    estimate = analyze(client, "A short note. Nothing more.")[-1]["document"]["analysis"]["estimate"]
    assert estimate["score"] is None and estimate["confidence"] == "none"


def test_segmentation_never_loses_characters():
    for text in (SAMPLE, "Dr. Rao met A. K. Sen, e.g. on Monday. Fine!\n\nYes?", "no punctuation\nsecond line"):
        assert segment.covers_all(text, segment.sentences(text))
        assert segment.covers_all(text, segment.paragraphs(text))
    assert len(segment.sentences("Dr. Rao arrived at 9.30 today. He left.")) == 2


def test_docx_and_pdf_extraction(client):
    word = DocxDocument()
    word.add_paragraph("Alpha paragraph has several words in it.")
    table = word.add_table(rows=1, cols=2)
    table.rows[0].cells[0].text, table.rows[0].cells[1].text = "Left cell", "Right cell"
    buffer = io.BytesIO()
    word.save(buffer)
    events = analyze(client, file=("notes.docx", buffer.getvalue()))
    assert events[0]["stage"] == "extract"
    document = events[-1]["document"]
    assert document["text"] == "Alpha paragraph has several words in it.\n\nLeft cell\tRight cell"
    assert document["integrity"]["status"] == "preserved"
    assert client.get(f"/api/documents/{document['id']}/original").content == buffer.getvalue()

    pdf = pymupdf.open()
    pdf.new_page().insert_text((72, 72), "Extracted from a real PDF page.")
    events = analyze(client, file=("paper.pdf", pdf.tobytes()))
    assert events[-1]["document"]["text"] == "Extracted from a real PDF page."
    assert events[-1]["document"]["integrity"]["status"] == "preserved"


@pytest.mark.parametrize("name,data,status", [
    ("fake.pdf", b"hello", 415), ("fake.docx", b"hello", 415), ("tool.exe", b"MZ", 415),
    ("binary.txt", b"a\x00b", 415), ("empty.txt", b"", 400), ("big.txt", b"a" * (10 * 1024 * 1024 + 1), 413),
])
def test_bad_uploads_are_refused(client, name, data, status):
    assert client.post("/api/documents/file", files={"file": (name, data)}).status_code == status


def test_damaged_pdf_reports_an_error(client):
    events = analyze(client, file=("broken.pdf", b"%PDF-1.7 nonsense"))
    assert events[-1]["stage"] == "error"


def test_report_and_exports(client):
    document = analyze(client)[-1]["document"]
    base = f"/api/documents/{document['id']}"
    report = client.get(f"{base}/report?format=pdf")
    with pymupdf.open(stream=report.content, filetype="pdf") as pdf:
        assert "TextPure analysis report" in pdf[0].get_text()
    assert client.get(f"{base}/report?format=json").json()["integrity"]["status"] == "preserved"
    assert client.get(f"{base}/export?format=docx").content.startswith(b"PK")
    assert client.get(f"{base}/export?format=pdf").content.startswith(b"%PDF")
    assert client.get(f"{base}/export?format=exe").status_code == 400


def test_stored_original_cannot_be_edited(client):
    document_id = analyze(client)[-1]["document"]["id"]
    with SessionLocal() as db:
        db.get(Document, document_id).original_text = "tampered"
        with pytest.raises(ValueError, match="immutable"):
            db.commit()
    if engine.dialect.name == "postgresql":
        with pytest.raises(Exception, match="immutable"), engine.begin() as connection:
            connection.execute(sql("UPDATE documents SET original_text = 'x' WHERE id = :i"), {"i": document_id})


def test_tampering_is_detected_and_blocks_export(client):
    document_id = analyze(client)[-1]["document"]["id"]
    with engine.begin() as connection:  # simulate someone editing the database behind our back
        if engine.dialect.name == "postgresql":
            connection.execute(sql("ALTER TABLE documents DISABLE TRIGGER documents_immutable"))
        connection.execute(sql("UPDATE documents SET original_text = original_text || '!' WHERE id = :i"),
                           {"i": document_id})
    assert client.get(f"/api/documents/{document_id}").json()["integrity"]["status"] == "failed"
    assert client.get(f"/api/documents/{document_id}/original").status_code == 409


def test_auth_lifecycle(client):
    assert client.get("/api/auth/me").json() == {"user": None}
    assert client.get("/api/documents").status_code == 401
    signup(client)
    assert client.get("/api/auth/me").json()["user"]["email"] == "asha@example.com"
    assert client.post("/api/auth/signup", json={"name": "A", "email": "ASHA@example.com",
                                                 "password": "correct-horse-battery"}).status_code == 409
    stolen = client.cookies.get("tp_session")
    assert client.post("/api/auth/logout").status_code == 204
    client.cookies.set("tp_session", stolen)
    assert client.get("/api/auth/me").json()["user"] is None  # old token is dead
    client.cookies.clear()
    bad = client.post("/api/auth/login", json={"email": "asha@example.com", "password": "wrong-password"})
    assert bad.status_code == 401
    good = client.post("/api/auth/login", json={"email": "asha@example.com", "password": "correct-horse-battery"})
    assert good.status_code == 200


def test_account_settings_and_deletion(client):
    signup(client)
    assert client.patch("/api/account", json={"name": "Asha Rao"}).json()["name"] == "Asha Rao"
    change = {"current_password": "correct-horse-battery", "new_password": "another-long-secret"}
    assert client.post("/api/account/password", json=change).status_code == 200
    analyze(client)
    assert client.request("DELETE", "/api/account", json={"password": "nope"}).status_code == 400
    assert client.request("DELETE", "/api/account", json={"password": "another-long-secret"}).status_code == 204
    with SessionLocal() as db:
        assert db.query(User).count() == 0 and db.query(Document).count() == 0


def test_history_stats_and_privacy_between_users(make_client):
    asha, ben, stranger = make_client(), make_client(), make_client()
    signup(asha)
    signup(ben, "ben@example.com")
    document_id = analyze(asha)[-1]["document"]["id"]
    assert asha.get("/api/documents").json()["total"] == 1
    assert asha.get("/api/documents?q=important").json()["total"] == 1
    assert asha.get("/api/documents?q=%25zzz").json()["total"] == 0
    stats = asha.get("/api/stats").json()
    assert stats["documents"] == 1 and stats["usage"]["used"] == 1
    for other in (ben, stranger):
        assert other.get(f"/api/documents/{document_id}").status_code == 404
        assert other.delete(f"/api/documents/{document_id}").status_code == 404
    assert asha.delete(f"/api/documents/{document_id}").status_code == 204
    assert asha.get("/api/documents").json()["total"] == 0


def test_guest_work_moves_into_new_account(client):
    document_id = analyze(client)[-1]["document"]["id"]
    signup(client)
    assert [d["id"] for d in client.get("/api/documents").json()["items"]] == [document_id]


def test_retention_deletes_content(make_client):
    member, guest = make_client(), make_client()
    signup(member)
    kept = analyze(member)[-1]["document"]["id"]
    gone = analyze(guest)[-1]["document"]["id"]
    with SessionLocal() as db:
        for document in db.query(Document):
            document.expires_at = utcnow() - timedelta(minutes=1)
        db.commit()
    assert usage.purge_expired() == 2
    body = member.get(f"/api/documents/{kept}").json()
    assert body["content_deleted"] and body["text"] is None
    assert member.get(f"/api/documents/{kept}/original").status_code == 410
    assert guest.get(f"/api/documents/{gone}").status_code == 404


def test_monthly_limit_and_failed_runs_are_not_charged(client, monkeypatch):
    from app.config import PLANS
    monkeypatch.setitem(PLANS["free"], "monthly_analyses", 1)
    signup(client)
    analyze(client, file=("broken.pdf", b"%PDF-1.7 nonsense"))
    assert client.get("/api/stats").json()["usage"]["used"] == 0
    analyze(client)
    assert client.post("/api/documents/text", json={"text": SAMPLE}).status_code == 402


def test_rate_limit_and_forgery_guard(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "rate_analyze_per_minute", 2)
    analyze(client)
    analyze(client)
    assert client.post("/api/documents/text", json={"text": SAMPLE}).status_code == 429
    blocked = client.post("/api/auth/logout", headers={"X-Requested-With": ""})
    assert blocked.status_code == 403


def test_billing_is_off_until_configured(client):
    signup(client)
    assert client.get("/api/billing/plans").json()["billing_enabled"] is False
    assert client.post("/api/billing/checkout", json={"plan": "pro"}).status_code == 503


def test_signed_webhook_changes_the_plan(client, monkeypatch):
    settings = get_settings()
    for name, value in {"stripe_secret_key": "sk_test_x", "stripe_webhook_secret": "whsec_test",
                        "stripe_price_pro": "price_pro", "stripe_price_business": "price_biz"}.items():
        monkeypatch.setattr(settings, name, value)
    user = signup(client)

    def send(kind, item, secret="whsec_test"):
        payload = json.dumps({"type": kind, "data": {"object": item}})
        stamp = int(time.time())
        signature = hmac.new(secret.encode(), f"{stamp}.{payload}".encode(), hashlib.sha256).hexdigest()
        return client.post("/api/billing/webhook", content=payload,
                           headers={"stripe-signature": f"t={stamp},v1={signature}"})

    subscription = {"id": "sub_1", "customer": "cus_1", "status": "active",
                    "items": {"data": [{"price": {"id": "price_pro"}}]}}
    assert send("checkout.session.completed",
                {"client_reference_id": user["id"], "customer": "cus_1", "subscription": "sub_1"}).status_code == 200
    assert send("customer.subscription.updated", subscription, secret="wrong").status_code == 400
    assert client.get("/api/auth/me").json()["user"]["plan"] == "free"
    assert send("customer.subscription.updated", subscription).status_code == 200
    assert client.get("/api/auth/me").json()["user"]["plan"] == "pro"
    send("customer.subscription.deleted", subscription)
    assert client.get("/api/auth/me").json()["user"]["plan"] == "free"

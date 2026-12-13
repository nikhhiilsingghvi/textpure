import io
import json

import pytest
from docx import Document as DocxDocument

from app.services import llm, transform

TEXT = ("Results\n\n"
        "It is important to note that Dr. Meera Rao measured 42 samples in Pune during 2024 [3].\n\n"
        "Furthermore, the method did not change the outcome for any of the older patients.")


def fake_model(monkeypatch, edit, verdict="SAME"):
    def complete(system, user, model, temperature):
        if user.startswith("ORIGINAL:"):
            return verdict
        return edit(user.split("<text>\n")[1].split("\n</text>")[0])

    monkeypatch.setattr(llm, "complete", complete)
    monkeypatch.setattr(llm, "available_models", lambda: ["test-model"])


def plain(piece):
    return piece.replace("It is important to note that ", "").replace("Furthermore, the", "The")


def run(client, **body):
    response = client.post("/api/documents/text", json={"text": TEXT, "mode": "natural", **body})
    assert response.status_code == 200, response.text
    return [json.loads(line) for line in response.text.splitlines()]


def test_rewrite_keeps_structure_and_original(client, monkeypatch):
    fake_model(monkeypatch, plain)
    document = run(client)[-1]["document"]
    changes = document["analysis"]["transform"]
    assert changes["output"] == plain(TEXT)
    assert document["text"] == TEXT and document["integrity"]["status"] == "preserved"
    assert [b["status"] for b in changes["blocks"]] == ["kept", "rewritten", "rewritten"]
    for side, skip in ((TEXT, "insert"), (plain(TEXT), "delete")):
        assert "".join(b["gap"] + "".join(t for tag, t in b["ops"] if tag != skip)
                       for b in changes["blocks"]) + changes["tail"] == side
    base = f"/api/documents/{document['id']}"
    assert client.get(f"{base}/export?format=txt&version=output").text == plain(TEXT)
    assert client.get(f"{base}/export?format=txt").text == TEXT


@pytest.mark.parametrize("edit,verdict", [
    (lambda p: p.replace("42", "45").replace("did not", "did"), "SAME"),
    (lambda p: p.replace("Meera Rao", "the researcher").replace("older ", "older Delhi "), "SAME"),
    (plain, "DIFFERENT: a claim was dropped"),
])
def test_failed_checks_keep_the_original(client, monkeypatch, edit, verdict):
    fake_model(monkeypatch, edit, verdict)
    changes = run(client)[-1]["document"]["analysis"]["transform"]
    assert changes["counts"]["reverted"] >= 1
    for block in changes["blocks"]:
        if block["status"] == "reverted":
            assert [tag for tag, _ in block["ops"]] == ["equal"] and block["note"]
    assert "42 samples" in changes["output"] and "did not" in changes["output"]


def test_checks_name_what_changed():
    failed = transform.check("NASA sent 3 probes (Lee, 2020) and did not fail.", "The agency sent 4 probes and failed.")
    assert {"numbers", "citations", "terms", "negations"} <= set(failed)


def test_strict_mode_never_calls_the_model(client, monkeypatch):
    monkeypatch.setattr(llm, "complete", lambda *a: pytest.fail("strict mode must not call a model"))
    document = run(client, mode="strict")[-1]["document"]
    assert document["analysis"]["transform"] == {"mode": "strict"}
    assert client.get(f"/api/documents/{document['id']}/export?format=txt&version=output").status_code == 400


def test_no_model_and_model_failure_are_reported(client, monkeypatch):
    monkeypatch.setattr(llm, "available_models", lambda: [])
    assert client.post("/api/documents/text", json={"text": TEXT, "mode": "natural"}).status_code == 503

    def broken(*args):
        raise llm.LLMError("The language model could not be reached.")

    monkeypatch.setattr(llm, "available_models", lambda: ["test-model"])
    monkeypatch.setattr(llm, "complete", broken)
    last = run(client)[-1]
    assert (last["stage"], last["label"]) == ("error", "The language model could not be reached.")


def test_extract_preview_stores_nothing(client):
    assert client.post("/api/extract", files={"file": ("a.txt", b"one two three")}).json() == {
        "text": "one two three", "words": 3, "characters": 13}


def test_docx_rewrite_keeps_styles(client, monkeypatch):
    fake_model(monkeypatch, plain)
    word = DocxDocument()
    word.add_heading("Results", level=1)
    word.add_paragraph(TEXT.split("\n\n")[1], style="Intense Quote")
    buffer = io.BytesIO()
    word.save(buffer)
    response = client.post("/api/documents/file", files={"file": ("a.docx", buffer.getvalue())},
                           data={"mode": "natural"})
    document = json.loads(response.text.splitlines()[-1])["document"]
    exported = DocxDocument(io.BytesIO(
        client.get(f"/api/documents/{document['id']}/export?format=docx&version=output").content))
    assert [(p.style.name, p.text) for p in exported.paragraphs] == [
        ("Heading 1", "Results"), ("Intense Quote", plain(TEXT.split("\n\n")[1]))]

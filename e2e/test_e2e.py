"""Browser walk-through of the whole workflow against running servers and a real model.

    python e2e/test_e2e.py            # web app on http://localhost:3000

Start the API with RATE_ANALYZE_PER_MINUTE=200 RATE_AUTH_PER_MINUTE=200.
"""
import io
import os
import tempfile
import time
from pathlib import Path

import pymupdf
from docx import Document as DocxDocument
from playwright.sync_api import expect, sync_playwright

BASE = os.getenv("BASE_URL", "http://localhost:3000")
SHOTS = Path(os.getenv("SHOTS", tempfile.mkdtemp()))
MODEL_WAIT = 300_000
TEXT = ("It is important to note that urban gardens play a crucial role in city life. Furthermore, they give "
        "residents a place to grow fresh food close to home.\n\n"
        "Additionally, a 2021 survey of 340 households in Pune found that 62% of participants visited their garden "
        "at least twice a week. However, the study did not measure how much food was actually produced.")


def step(name):
    print("ok -", name, flush=True)


def download(page, button):
    with page.expect_download() as waiting:
        page.get_by_role("button", name=button, exact=True).click()
    return Path(waiting.value.path()).read_bytes()


def main():
    files = Path(tempfile.mkdtemp())
    word = DocxDocument()
    word.add_heading("Field notes", level=1)
    word.add_paragraph(TEXT.split("\n\n")[0])
    word.save(files / "notes.docx")
    pdf = pymupdf.open()
    pdf.new_page().insert_textbox((72, 72, 500, 400), TEXT.split("\n\n")[1])
    pdf.save(files / "paper.pdf")

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=os.getenv("BROWSER_CHANNEL") or None)
        context = browser.new_context(accept_downloads=True, viewport={"width": 1280, "height": 900})
        context.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        for path in ["/", "/features", "/how-it-works", "/pricing", "/login", "/signup", "/workspace", "/privacy", "/terms"]:
            assert page.goto(BASE + path).status == 200, path
            page.wait_for_load_state("networkidle")
            assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), path
        step("every page loads without sideways scrolling")

        page.goto(BASE + "/")
        expect(page.get_by_role("heading", name="Make Your Writing Sound More Natural.")).to_be_visible()
        page.screenshot(path=SHOTS / "home.png")
        page.get_by_role("link", name="Humanize Your Text").first.click()
        expect(page.get_by_label("Your text")).to_be_visible()
        step("landing page leads to the paste editor")

        page.get_by_label("Your text").fill(TEXT)
        started = time.time()
        page.get_by_role("button", name="Humanize text").click()
        expect(page.get_by_text("Meaning preservation checklist")).to_be_visible(timeout=MODEL_WAIT)
        expect(page.get_by_text("Original preserved")).to_be_visible()
        page.get_by_text("checks passed").click()
        expect(page.get_by_text("Your browser computed the same fingerprint")).to_be_visible()
        page.screenshot(path=SHOTS / "rewrite.png", full_page=True)
        step(f"pasted text rewritten and compared in {time.time() - started:.0f}s")

        result = download(page, "TXT").decode()
        assert all(fact in result for fact in ("2021", "340", "62%", "Pune")), result
        assert download(page, "DOCX").startswith(b"PK") and download(page, "PDF").startswith(b"%PDF")
        assert download(page, "Original file").decode() == TEXT
        page.get_by_role("button", name="Copy text").click()
        expect(page.get_by_text("Text copied.")).to_be_visible()
        assert page.evaluate("navigator.clipboard.readText()").replace("\r\n", "\n") == result
        page.reload()
        expect(page.get_by_text("Meaning preservation checklist")).to_be_visible()
        print("--- result ---", result, "--------------", sep="\n")
        step("downloads, copy and reopening work; facts survived")

        page.get_by_text("Strict Content Preservation").click()
        page.get_by_role("button", name="Paste text").click()
        page.get_by_label("Your text").fill(TEXT)
        page.get_by_role("button", name="Verify text").click()
        expect(page.get_by_text("Nothing was changed.")).to_be_visible()
        assert download(page, "TXT").decode() == TEXT
        step("strict mode returns the text byte for byte")

        for name in ("notes.docx", "paper.pdf"):
            page.goto(BASE + "/workspace")
            page.locator("input[type=file]").set_input_files(files / name)
            expect(page.get_by_label("Document preview")).to_contain_text("garden")
            page.get_by_role("button", name="Humanize text").click()
            expect(page.get_by_text("Meaning preservation checklist")).to_be_visible(timeout=MODEL_WAIT)
            assert download(page, "Original file") == (files / name).read_bytes()
            exported = download(page, "DOCX")
            if name.endswith("docx"):
                assert DocxDocument(io.BytesIO(exported)).paragraphs[0].style.name == "Heading 1"
            step(f"{name}: previewed, rewritten, original returned byte for byte")

        page.goto(BASE + "/signup")
        page.get_by_label("Name").fill("Test Person")
        page.get_by_label("Email").fill(f"e2e-{int(time.time())}@example.com")
        page.get_by_label("Password").fill("a-long-test-password")
        page.get_by_role("button", name="Create account").click()
        expect(page.get_by_role("heading", name="Welcome, Test Person")).to_be_visible()
        page.goto(BASE + "/workspace?input=text")
        page.get_by_text("Strict Content Preservation").click()
        page.get_by_label("Your text").fill(TEXT)
        page.get_by_role("button", name="Verify text").click()
        expect(page.get_by_text("Nothing was changed.")).to_be_visible()
        page.goto(BASE + "/history")
        page.get_by_role("link", name="It is important to note", exact=False).first.click()
        expect(page.get_by_text("Nothing was changed.")).to_be_visible()
        step("account history saves and reopens a document")

        page.set_viewport_size({"width": 390, "height": 844})
        page.goto(BASE + "/workspace")
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        page.screenshot(path=SHOTS / "mobile.png", full_page=True)
        step("workspace fits a phone screen")

        assert not errors, errors
        browser.close()
    print("screenshots in", SHOTS)


if __name__ == "__main__":
    main()

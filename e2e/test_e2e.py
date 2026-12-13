"""Browser walk-through of every page and action against a running app.

    pip install playwright python-docx pymupdf && playwright install chromium
    BASE_URL=http://localhost:3000 python e2e/test_e2e.py

Creates a throwaway account and deletes it at the end. Raise RATE_ANALYZE_PER_MINUTE
and RATE_AUTH_PER_MINUTE on the server while running it.
"""
import io
import json
import os
import tempfile
import uuid
from pathlib import Path

import pymupdf
from docx import Document
from playwright.sync_api import expect, sync_playwright

BASE = os.getenv("BASE_URL", "http://localhost:3000")
SHOTS = Path(os.getenv("SHOTS", tempfile.mkdtemp()))
TEXT = (
    "It is important to note that public libraries play a crucial role in modern towns. "
    "Furthermore, they offer free access to books and computers for every resident. "
    "Moreover, many branches now host classes that help adults learn new skills. "
    "Additionally, librarians guide visitors through complicated government forms.\n\n"
    "Mine has a leaky window and one very old radiator. I still go every Saturday, "
    "mostly for the quiet, partly for Mrs. Dsouza, who saves me the crime novels "
    "before anyone else can grab them. Last week there were 3 waiting.\n\n"
    "In conclusion, libraries remain valuable. They are worth the 2% of the budget they cost."
)
PAGES = ["/", "/features", "/how-it-works", "/pricing", "/login", "/signup", "/analyzer", "/privacy", "/terms"]
steps_done = []


def step(name):
    steps_done.append(name)
    print("ok ", name, flush=True)


def no_overflow(page, where):
    width = page.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
    assert width[0] <= width[1], f"horizontal overflow on {where}: {width}"


def settle(page):
    """Scroll through so reveal animations run before a screenshot."""
    height = page.evaluate("document.body.scrollHeight")
    for y in range(0, height, 500):
        page.mouse.wheel(0, 500)
        page.wait_for_timeout(60)
    page.wait_for_timeout(700)
    page.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
    page.wait_for_timeout(300)


def downloaded(page, click):
    with page.expect_download() as info:
        click()
    return Path(info.value.path()).read_bytes(), info.value.suggested_filename


def report_button(page, name):
    return page.get_by_role("region", name="Analysis report").get_by_role("button", name=name, exact=True)


def wait_report(page):
    expect(page.get_by_text("Original Content Preserved")).to_be_visible(timeout=20000)


with sync_playwright() as p, tempfile.TemporaryDirectory() as folder:
    browser = p.chromium.launch()
    context = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True,
                                  permissions=["clipboard-read", "clipboard-write"])
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text
            and errors.append(m.text))

    for path in PAGES:
        response = page.goto(BASE + path)
        assert response.ok, path
        page.wait_for_load_state("networkidle")
        settle(page)
        no_overflow(page, path)
        page.screenshot(path=SHOTS / f"page{path.replace('/', '-') or '-home'}.png", full_page=path != "/analyzer")
    step("every public page loads without overflow")

    page.goto(BASE + "/")
    expect(page.get_by_text("Analysis complete")).to_be_visible(timeout=15000)
    expect(page.get_by_text("Fingerprint unchanged")).to_be_visible()
    page.screenshot(path=SHOTS / "home-hero.png")
    box = page.get_by_label("Change one character and watch the fingerprint")
    box.scroll_into_view_if_needed()
    box.fill("The bridge opened in 1933.")
    expect(page.get_by_text("Different. The text was altered.")).to_be_visible()
    page.get_by_role("button", name="Restore").click()
    expect(page.get_by_text("Identical. Nothing has changed.")).to_be_visible()
    page.get_by_role("button", name="Will it rewrite or improve my text?").click()
    expect(page.get_by_text("It never changes the words.")).to_be_visible()
    page.get_by_role("link", name="Analyze Your Document →").first.click()
    expect(page).to_have_url(BASE + "/analyzer")
    step("landing page interactions")

    page.get_by_role("button", name="Paste text").click()
    page.get_by_label("Text to analyze").fill(TEXT)
    page.get_by_role("button", name="Analyze", exact=True).click()
    wait_report(page)
    page.get_by_text("checks passed").click()
    expect(page.get_by_text("Your browser computed the same fingerprint")).to_be_visible()
    page.screenshot(path=SHOTS / "analyzer-report.png")
    page.get_by_role("article").get_by_role("button").first.click()
    expect(page.get_by_text("Why this sentence was flagged")).to_be_visible()
    page.screenshot(path=SHOTS / "analyzer-flag.png")
    page.get_by_role("button", name="Close explanation").click()
    page.get_by_role("button", name="Sentence 2,").click()
    page.get_by_label("Paragraph").select_option("1")
    step("guest analysis of pasted text, highlights and navigation")

    data, _ = downloaded(page, lambda: report_button(page, "Download original document").click())
    assert data == TEXT.encode(), "original download differs from the input"
    data, _ = downloaded(page, lambda: report_button(page, "Report PDF").click())
    assert data.startswith(b"%PDF")
    data, _ = downloaded(page, lambda: report_button(page, "Report JSON").click())
    assert json.loads(data)["integrity"]["status"] == "preserved"
    assert downloaded(page, lambda: report_button(page, "TXT").click())[0] == TEXT.encode()
    assert downloaded(page, lambda: report_button(page, "DOCX").click())[0].startswith(b"PK")
    assert downloaded(page, lambda: report_button(page, "PDF").click())[0].startswith(b"%PDF")
    report_button(page, "Copy analysis summary").click()
    expect(page.get_by_text("Summary copied.")).to_be_visible()
    assert "Original content preserved." in page.evaluate("navigator.clipboard.readText()")
    page.reload()
    wait_report(page)
    report_button(page, "Analyze another document").click()
    expect(page.get_by_text("No report yet")).to_be_visible()
    expect(page).to_have_url(BASE + "/analyzer")
    step("all downloads, exports, copy, reload and reset")

    word = Document()
    for block in TEXT.split("\n\n"):
        word.add_paragraph(block)
    docx_path = Path(folder, "essay.docx")
    word.save(docx_path)
    pdf = pymupdf.open()
    pdf.new_page().insert_textbox(pymupdf.Rect(60, 60, 540, 780), TEXT, fontsize=11)
    pdf_path = Path(folder, "essay.pdf")
    pdf.save(pdf_path)
    txt_path = Path(folder, "essay.txt")
    txt_path.write_bytes(TEXT.replace("\n", "\r\n").encode())

    page.get_by_role("button", name="Upload file").click()
    for path in (docx_path, pdf_path, txt_path):
        page.locator("input[type=file]").set_input_files(path)
        page.get_by_role("button", name="Analyze", exact=True).click()
        wait_report(page)
        data, name = downloaded(page, lambda: report_button(page, "Download original document").click())
        assert data == path.read_bytes() and name == path.name, path.name
        step(f"upload {path.suffix}: analyzed and returned byte for byte")
        report_button(page, "Analyze another document").click()

    handle = page.evaluate_handle("""() => { const d = new DataTransfer();
        d.items.add(new File(['Dropped text file with a handful of words.'], 'dropped.txt')); return d; }""")
    page.get_by_text("Drop a document here").dispatch_event("drop", {"dataTransfer": handle})
    expect(page.get_by_text("dropped.txt").first).to_be_visible()
    page.get_by_role("button", name="Analyze", exact=True).click()
    wait_report(page)
    expect(page.get_by_text("Too little text for an estimate.", exact=False)).to_be_visible()
    step("drag and drop, and short text gets no score")

    broken = Path(folder, "broken.pdf")
    broken.write_bytes(b"%PDF-1.7 broken")
    report_button(page, "Analyze another document").click()
    page.locator("input[type=file]").set_input_files(broken)
    page.get_by_role("button", name="Analyze", exact=True).click()
    expect(page.get_by_text("Could not read this PDF file.", exact=False)).to_be_visible()
    step("damaged file shows a clear error")

    page.goto(BASE + "/dashboard")
    expect(page).to_have_url(BASE + "/login?next=%2Fdashboard")
    email = f"e2e-{uuid.uuid4().hex[:10]}@example.com"
    page.get_by_role("link", name="Create one").click()
    page.get_by_label("Name").fill("Test Person")
    page.get_by_label("Email").fill(email)
    page.get_by_label("Password").fill("a-long-test-password")
    page.get_by_role("button", name="Create account").click()
    expect(page.get_by_role("heading", name="Welcome, Test Person")).to_be_visible()
    stats = page.get_by_label("Usage statistics")
    expect(stats).to_contain_text("0 / 20")
    expect(page.get_by_role("link", name="dropped.txt", exact=False).first).to_be_visible()
    step("sign up, and guest documents move into the account")

    page.get_by_role("link", name="Upload a document").click()
    page.get_by_role("button", name="Paste text").click()
    page.get_by_label("Text to analyze").fill(TEXT)
    page.get_by_role("button", name="Analyze", exact=True).click()
    wait_report(page)
    page.goto(BASE + "/dashboard")
    expect(page.get_by_label("Usage statistics")).to_contain_text("1 / 20")
    settle(page)
    page.screenshot(path=SHOTS / "dashboard.png", full_page=True)
    page.get_by_label("Display name").fill("Renamed Person")
    page.get_by_role("button", name="Save name").click()
    expect(page.get_by_role("heading", name="Welcome, Renamed Person")).to_be_visible()
    page.get_by_label("Current password").fill("a-long-test-password")
    page.get_by_label("New password").fill("another-long-password")
    page.get_by_role("button", name="Change password").click()
    expect(page.get_by_text("Password changed.", exact=False)).to_be_visible()
    step("dashboard statistics and account settings")

    page.goto(BASE + "/history")
    rows = page.get_by_role("button", name="Delete ", exact=False)
    expect(rows.first).to_be_visible()
    before = rows.count()
    assert before >= 5
    page.screenshot(path=SHOTS / "history.png")
    page.get_by_label("Search by title").fill("essay.docx")
    expect(rows).to_have_count(1)
    page.get_by_role("link", name="essay.docx").click()
    wait_report(page)
    page.goto(BASE + "/history")
    expect(rows).to_have_count(before)
    rows.first.click()
    page.get_by_role("button", name="Keep it").click()
    rows.first.click()
    page.get_by_role("button", name="Delete permanently").click()
    expect(rows).to_have_count(before - 1)
    step("history search, reopen and delete")

    page.goto(BASE + "/pricing")
    expect(page.get_by_role("button", name="Your current plan")).to_be_visible()
    expect(page.get_by_role("button", name="Payments not set up").first).to_be_disabled()
    page.screenshot(path=SHOTS / "pricing-signed-in.png")
    page.get_by_role("button", name="Sign out").click()
    expect(page.get_by_role("link", name="Sign In")).to_be_visible()
    page.goto(BASE + "/login?next=//evil.example")
    page.get_by_label("Email").fill(email)
    page.get_by_label("Password").fill("a-long-test-password")
    page.get_by_role("button", name="Sign in").click()
    expect(page.get_by_text("Email or password is incorrect.")).to_be_visible()
    page.get_by_label("Password").fill("another-long-password")
    page.get_by_role("button", name="Sign in").click()
    expect(page).to_have_url(BASE + "/dashboard")
    step("plans, sign out, wrong password, safe redirect, sign in")

    mobile = context.new_page()
    mobile.set_viewport_size({"width": 390, "height": 844})
    mobile.on("pageerror", lambda e: errors.append(str(e)))
    for path in PAGES + ["/dashboard", "/history"]:
        if path in ("/login", "/signup"):
            continue
        mobile.goto(BASE + path)
        mobile.wait_for_load_state("networkidle")
        settle(mobile)
        no_overflow(mobile, f"mobile {path}")
        if path in ("/", "/dashboard", "/pricing"):
            mobile.screenshot(path=SHOTS / f"mobile{path.replace('/', '-')}.png", full_page=True)
    mobile.goto(BASE + "/")
    mobile.get_by_role("button", name="Open menu").click()
    mobile.wait_for_timeout(500)
    mobile.screenshot(path=SHOTS / "mobile-menu.png")
    mobile.get_by_role("navigation", name="Mobile").get_by_role("link", name="Analyzer").click()
    mobile.get_by_role("button", name="Paste text").click()
    mobile.get_by_label("Text to analyze").fill(TEXT)
    mobile.get_by_role("button", name="Analyze", exact=True).click()
    wait_report(mobile)
    mobile.wait_for_timeout(1500)
    mobile.screenshot(path=SHOTS / "mobile-report.png")
    mobile.get_by_role("tab", name="document").click()
    mobile.screenshot(path=SHOTS / "mobile-document.png")
    no_overflow(mobile, "mobile analyzer")
    mobile.close()
    step("mobile layouts, menu and analyzer tabs")

    large = context.new_page()
    large.set_viewport_size({"width": 3840, "height": 2160})
    large.goto(BASE + "/")
    expect(large.get_by_text("Analysis complete")).to_be_visible(timeout=15000)
    large.wait_for_timeout(1000)
    large.screenshot(path=SHOTS / "home-4k.png")
    no_overflow(large, "4k")
    large.close()
    step("4K layout")

    page.goto(BASE + "/dashboard")
    page.get_by_role("button", name="Delete account").click()
    page.get_by_label("Confirm with your password").fill("another-long-password")
    page.get_by_role("button", name="Delete permanently").click()
    expect(page.get_by_role("link", name="Sign In")).to_be_visible()
    expect(page).to_have_url(BASE + "/")
    step("account deletion")

    assert not errors, errors
    browser.close()

print(f"\nAll {len(steps_done)} walk-through steps passed. Screenshots: {SHOTS}")

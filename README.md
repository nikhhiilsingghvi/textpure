# TextPure

*Your Words. Your Identity. Untouched.*

Upload a PDF, DOCX or TXT file (or paste text), get an experimental AI-likelihood
analysis, and verify that the original content has not changed. TextPure never
rewrites a document.

## Run with Docker

    cp .env.example .env      # Windows: copy .env.example .env
    # fill in POSTGRES_PASSWORD and SECRET_KEY
    docker compose up --build

Open http://localhost:8080

## Run without Docker (development)

Needs Python 3.11+ and Node 20.9+. Uses SQLite unless `DATABASE_URL` is set.

    # terminal 1
    cd backend
    python -m venv .venv
    .venv\Scripts\activate          # macOS/Linux: source .venv/bin/activate
    pip install -r requirements-dev.txt
    uvicorn app.main:app --reload --port 8000

    # terminal 2
    cd frontend
    npm install
    npm run dev

Open http://localhost:3000. API docs are at http://localhost:8000/api/docs

## Deploy on Render with a Neon database

1. Create a project at neon.com and copy its connection string.
2. In render.com choose New > Blueprint and select this repository.
3. Enter `DATABASE_URL` (the Neon string), `API_URL` (the address Render will give `textpure-api`,
   normally `https://textpure-api.onrender.com`) and `APP_URL` (the same for `textpure-web`).
4. After the first deploy, check both addresses. If Render added a suffix to a name, correct the
   two values and redeploy both services; `API_URL` only takes effect on a new build.

Free services sleep when idle, so the first visit afterwards is slow.

## Tests

    cd backend && python -m pytest
    # same tests on PostgreSQL (this database is wiped):
    TEST_DATABASE_URL=postgresql+psycopg://user:pass@localhost/textpure_test python -m pytest

    # browser walk-through, with both servers running
    pip install playwright python-docx pymupdf && playwright install chromium
    python e2e/test_e2e.py

Start the API with `RATE_ANALYZE_PER_MINUTE=200 RATE_AUTH_PER_MINUTE=200` for the walk-through.

## Layout

    backend/app/routers/     auth, documents, billing, landing sample
    backend/app/services/    extraction, segmentation, integrity, analysis, export, plan limits
    frontend/app/            one folder per page
    frontend/components/     interface (ui/ holds shadcn-style primitives, written by hand)
    nginx/                   reverse proxy
    e2e/                     browser walk-through

## How integrity works

1. The file and its extracted text are each fingerprinted with SHA-256 on arrival.
2. Stored content can be deleted but not edited (ORM guard, plus a trigger on PostgreSQL).
3. Every view and export re-checks fingerprints, re-reads the file, and recounts words,
   characters, paragraphs and sentences. A failure blocks the download.
4. The browser hashes what it sent and compares it with the server's fingerprint.

"Download original" returns your exact file. DOCX and PDF text exports are new files and
do not keep your layout. PDF extraction follows the page's reading order, which can be
imperfect for multi-column pages.

## The analysis engine

Transparent heuristics over five signals. It is **not a trained detector** and has not been
measured against labelled data, so no accuracy is claimed. It is tuned for English.
To use a real model, subclass `Analyzer` in `services/analysis.py` and register it in
`ANALYZERS`.

## Payments

Create two recurring prices in Stripe and set the four `STRIPE_*` values. Point a webhook at
`/api/billing/webhook` with `checkout.session.completed` and `customer.subscription.*`.
Test with Stripe test keys first. Plan limits and display prices are in `backend/app/config.py`.

## Before going public

- Serve over HTTPS and set `COOKIE_SECURE=true`. The browser fingerprint check needs HTTPS
  on any host other than localhost.
- Have the Privacy Policy and Terms reviewed for your country; they are starting drafts.
- Encrypt and back up the database. Uploaded documents are stored in it until they expire.
- Add email verification and password reset (both need an email provider; not included).
- Add database migrations (Alembic) before changing tables that hold real data.
- Consider scanning uploads for malware and setting a Content-Security-Policy.
- Rate limits are held in memory, so run a single API process or move them to Redis.

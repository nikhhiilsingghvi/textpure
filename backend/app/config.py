import re
from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEV_SECRET = "dev-only-secret-change-me-before-deploying-0000"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    env: str = "development"
    database_url: str = "sqlite:///./textpure.db"
    secret_key: str = DEV_SECRET
    session_days: int = 7
    cookie_secure: bool = False
    trust_proxy: bool = False
    proxy_secret: str = ""  # shared with the frontend when it is the proxy (Render)
    app_url: str = "http://localhost:3000"

    max_upload_mb: int = 10
    max_chars: int = 200_000
    max_pages: int = 200
    guest_retention_hours: int = 1

    # Any OpenAI-compatible server. The default is a local Ollama.
    llm_base_url: str = "http://localhost:11434/v1"
    llm_model: str = "qwen2.5:7b,llama3.2:3b"  # models users may pick; the first served one is the default
    llm_api_key: str = ""
    llm_max_chars: int = 30_000
    llm_timeout: int = 180
    llm_review: bool = True  # second model call per paragraph to compare meaning

    rate_analyze_per_minute: int = 10
    rate_auth_per_minute: int = 10

    stripe_secret_key: str = ""
    stripe_webhook_secret: str = ""
    stripe_price_pro: str = ""
    stripe_price_business: str = ""

    @field_validator("database_url")
    @classmethod
    def use_psycopg(cls, url: str) -> str:
        # Hosts hand out postgres:// or postgresql://; only the psycopg 3 driver is installed.
        return re.sub(r"^postgres(ql)?://", "postgresql+psycopg://", url)

    @property
    def billing_enabled(self) -> bool:
        return all((self.stripe_secret_key, self.stripe_webhook_secret,
                    self.stripe_price_pro, self.stripe_price_business))


# Display prices are informational. Stripe charges whatever the price IDs say.
PLANS = {
    "free": {"name": "Free", "price_usd": 0, "monthly_analyses": 20, "retention_hours": 24,
             "blurb": "For the occasional document."},
    "pro": {"name": "Pro", "price_usd": 12, "monthly_analyses": 500, "retention_hours": 24 * 30,
            "blurb": "For writers, students and editors who write often."},
    "business": {"name": "Business", "price_usd": 39, "monthly_analyses": 5000, "retention_hours": 24 * 90,
                 "blurb": "For teams with a steady flow of documents."},
}


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    if settings.env == "production" and (settings.secret_key == DEV_SECRET or len(settings.secret_key) < 32):
        raise RuntimeError("Set SECRET_KEY to a random value of at least 32 characters.")
    return settings

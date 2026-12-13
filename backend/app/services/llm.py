"""Chat completions from any OpenAI-compatible server, including Ollama's /v1."""
import json
import re
import urllib.error
import urllib.request
from urllib.parse import urlparse

from ..config import get_settings


class LLMError(RuntimeError):
    pass


def _request(path: str, body: dict | None, timeout: float) -> dict:
    settings = get_settings()
    headers = {"Content-Type": "application/json", "User-Agent": "textpure"}
    if settings.llm_api_key:
        headers["Authorization"] = f"Bearer {settings.llm_api_key}"
    try:
        request = urllib.request.Request(settings.llm_base_url.rstrip("/") + path, headers=headers,
                                         data=None if body is None else json.dumps(body).encode())
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        raise LLMError(f"The language model service answered with error {error.code}.") from None
    except (OSError, ValueError):
        raise LLMError("The language model could not be reached or did not answer in time.") from None


def configured_models() -> list[str]:
    return [m.strip() for m in get_settings().llm_model.split(",") if m.strip()]


def available_models() -> list[str]:
    """Configured models the server actually serves. Empty when it cannot be reached."""
    try:
        served = {item["id"] for item in _request("/models", None, 4).get("data") or []}
    except (LLMError, KeyError, TypeError, AttributeError):
        return []
    return [m for m in configured_models() if m in served]


def is_local() -> bool:
    return urlparse(get_settings().llm_base_url).hostname in ("localhost", "127.0.0.1", "::1", "host.docker.internal")


def complete(system: str, user: str, model: str, temperature: float) -> str:
    body = {"model": model, "temperature": temperature, "stream": False,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
    data = _request("/chat/completions", body, get_settings().llm_timeout)
    try:
        choice = data["choices"][0]
        content = choice["message"]["content"]
    except (KeyError, IndexError, TypeError):
        raise LLMError("The language model sent an unreadable answer.") from None
    if choice.get("finish_reason") == "length":
        raise LLMError("The language model cut its answer short.")
    return re.sub(r"<think>.*?</think>", "", content or "", flags=re.S).strip()

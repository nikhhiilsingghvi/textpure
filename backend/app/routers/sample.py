"""The landing page preview: the real engine run on a fixed sample. Nothing is stored."""
from functools import lru_cache

from fastapi import APIRouter

from ..services.analysis import ANALYZERS
from ..services.integrity import text_sha256

router = APIRouter(prefix="/api")

SAMPLE_TEXT = (
    "It is important to note that urban gardens play a crucial role in city life. "
    "Furthermore, they give residents a place to grow fresh food close to home. "
    "Moreover, shared plots can foster a strong sense of community among neighbours.\n\n"
    "Ours started on a roof. Six buckets, one hose, far too many tomatoes. "
    "By August the woman downstairs, who had complained about the drip for weeks, "
    "was up there every evening with her own pair of scissors.\n\n"
    "Additionally, green roofs help to keep buildings cool during the summer months. "
    "In conclusion, small gardens offer benefits that reach well beyond the harvest."
)


@lru_cache(maxsize=1)
def _sample() -> dict:
    steps = ANALYZERS["heuristic"].stages(SAMPLE_TEXT)
    while True:
        try:
            next(steps)
        except StopIteration as finished:
            return {"text": SAMPLE_TEXT, "sha256": text_sha256(SAMPLE_TEXT), "analysis": finished.value}


@router.get("/sample")
def sample():
    return _sample()

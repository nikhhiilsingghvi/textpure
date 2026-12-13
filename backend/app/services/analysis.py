"""Experimental linguistic analysis.

These are transparent heuristics, not a trained classifier, and they have not been
calibrated against labelled data. To plug in a real model, subclass Analyzer and
register it in ANALYZERS.
"""
import re
import statistics
from collections import Counter
from collections.abc import Iterator

from . import segment

STOCK_PHRASES = [
    r"delv(?:e|es|ing) into", r"in today['’]s [\w-]+ (?:world|era|age|landscape)",
    r"it is (?:important|worth|crucial) (?:to note|noting)", r"plays? an? (?:crucial|pivotal|vital|key) role",
    r"a (?:plethora|myriad) of", r"rich tapestry", r"ever-(?:evolving|changing)", r"testament to",
    r"navigat(?:e|ing) the (?:complexities|landscape)", r"in the realm of", r"game[- ]changer",
    r"seamless(?:ly)?", r"leverag(?:e|es|ing)", r"foster(?:s|ing)?", r"underscor(?:e|es|ing)",
    r"holistic", r"multifaceted", r"paradigm shift", r"unlock(?:s|ing)? (?:the )?(?:full )?potential",
    r"not only [^.]{3,60}? but also", r"in conclusion", r"in summary",
]
_STOCK = re.compile(r"\b(?:" + "|".join(STOCK_PHRASES) + r")\b", re.I)
_TRANSITION = re.compile(
    r"^(?:furthermore|moreover|additionally|consequently|therefore|thus|hence|however|nevertheless|"
    r"overall|ultimately|notably|importantly|indeed|in addition|as a result|on the other hand|"
    r"in conclusion|in summary|firstly|secondly|finally)\b", re.I)
_WORD = re.compile(r"[^\W\d_]+(?:['’][^\W\d_]+)*")

MIN_WORDS = 80
MIN_SENTENCES = 5

LIMITATIONS = [
    "This is an experimental estimate from writing patterns, not a trained detector.",
    "It has not been measured against a labelled dataset, so its accuracy is unknown.",
    "It cannot show who wrote a document. Never use it as proof or as the only basis for a decision.",
    "Formal, technical, edited or second-language writing can score high even when a person wrote it.",
    "The patterns are tuned for English.",
]


def _scale(value: float, human: float, machine: float) -> int:
    """Map a measurement onto 0..100, where 100 looks most machine-like."""
    return round(max(0.0, min(1.0, (value - human) / (machine - human))) * 100)


def _signal(signal_id, label, value, score, weight, explanation):
    return {"id": signal_id, "label": label, "value": value, "score": score,
            "weight": weight, "explanation": explanation}


class Analyzer:
    name = "base"
    version = "0"

    def stages(self, text: str) -> Iterator[tuple[str, str]]:
        """Yield (stage_id, label) before each step; the generator's return value is the result."""
        raise NotImplementedError


class HeuristicAnalyzer(Analyzer):
    name = "TextPure linguistic heuristics"
    version = "1.0"

    def stages(self, text):
        sentence_spans = segment.sentences(text)
        sentence_texts = [text[s:e] for s, e in sentence_spans]
        lengths = [len(_WORD.findall(s)) for s in sentence_texts]
        words = [w.lower() for w in _WORD.findall(text)]
        flags: dict[int, list[str]] = {}
        signals = []

        def flag(index: int, reason: str) -> None:
            flags.setdefault(index, []).append(reason)

        yield "rhythm", "Measuring sentence structure and length"
        usable = [n for n in lengths if n > 0]
        mean = statistics.fmean(usable) if usable else 0
        variation = statistics.pstdev(usable) / mean if len(usable) > 1 and mean else 0
        signals.append(_signal(
            "variation", "Sentence-length variation", f"{variation:.2f} coefficient of variation",
            _scale(variation, 0.65, 0.2), 0.25,
            "People tend to mix short and long sentences. Very even lengths raise this score."))
        for i in range(1, len(lengths) - 1):
            window = lengths[i - 1:i + 2]
            if min(window) >= 8 and max(window) - min(window) <= 3:
                flag(i, "Sits in a run of sentences with almost identical length")

        yield "repetition", "Looking for repeated patterns"
        openers = [" ".join(w.lower() for w in _WORD.findall(s)[:2]) for s in sentence_texts]
        opener_counts = Counter(o for o in openers if o)
        repeated = sum(c for c in opener_counts.values() if c > 1) / max(1, len(openers))
        trigrams = Counter(tuple(words[i:i + 3]) for i in range(len(words) - 2))
        repeated_trigrams = sum(c - 1 for c in trigrams.values() if c > 1) / max(1, len(words))
        signals.append(_signal(
            "repetition", "Repeated openings and phrases", f"{repeated:.0%} of sentences share an opening",
            max(_scale(repeated, 0.1, 0.5), _scale(repeated_trigrams, 0.02, 0.12)), 0.15,
            "Counts sentences that start the same way and three-word phrases used again and again."))
        for i, opener in enumerate(openers):
            if opener and opener_counts[opener] > 2:
                flag(i, f"Opens with “{opener}”, used {opener_counts[opener]} times")

        yield "phrasing", "Checking for predictable phrasing"
        stock = 0
        for i, sentence in enumerate(sentence_texts):
            found = [m.group(0) for m in _STOCK.finditer(sentence)]
            stock += len(found)
            for phrase in found:
                flag(i, f"Stock phrase: “{phrase}”")
        per_hundred = stock * 100 / max(1, len(words))
        signals.append(_signal(
            "phrasing", "Predictable stock phrasing", f"{per_hundred:.1f} per 100 words",
            _scale(per_hundred, 0.0, 2.0), 0.3,
            "Phrases that language models reach for far more often than most writers do."))

        yield "transitions", "Reviewing transition words"
        transitions = 0
        for i, sentence in enumerate(sentence_texts):
            match = _TRANSITION.match(sentence.lstrip("-*• "))
            if match:
                transitions += 1
                flag(i, f"Starts with the connector “{match.group(0)}”")
        share = transitions / max(1, len(sentence_texts))
        signals.append(_signal(
            "transitions", "Transition-word openings", f"{share:.0%} of sentences",
            _scale(share, 0.05, 0.35), 0.2,
            "Frequent formal connectors at the start of sentences raise this score."))

        yield "uniformity", "Assessing stylistic uniformity"
        window = 50
        if len(words) > window:
            diversity = statistics.fmean(len(set(words[i:i + window])) / window
                                         for i in range(0, len(words) - window + 1, 5))
        else:
            diversity = len(set(words)) / max(1, len(words))
        signals.append(_signal(
            "uniformity", "Vocabulary uniformity", f"{diversity:.0%} distinct words per 50",
            _scale(diversity, 0.86, 0.64), 0.1,
            "A narrow, steady vocabulary raises this score. It is a weak signal on its own."))

        return {
            "engine": {"name": self.name, "version": self.version, "experimental": True},
            "estimate": self._estimate(signals, len(words), len(usable)),
            "signals": signals,
            "sentence_lengths": lengths,
            "sentences": [list(s) for s in sentence_spans],
            "paragraphs": [list(s) for s in segment.paragraphs(text)],
            "flags": [{"sentence": i, "reasons": r} for i, r in sorted(flags.items())],
            "limitations": LIMITATIONS,
        }

    @staticmethod
    def _estimate(signals, words: int, sentence_total: int) -> dict:
        if words < MIN_WORDS or sentence_total < MIN_SENTENCES:
            return {"score": None, "low": None, "high": None, "confidence": "none",
                    "reason": f"Too little text for an estimate. Add at least {MIN_WORDS} words "
                              f"and {MIN_SENTENCES} sentences."}
        score = sum(s["score"] * s["weight"] for s in signals)
        spread = statistics.pstdev([s["score"] for s in signals])
        margin = round(12 + max(0, 600 - words) / 30 + spread / 6)
        score = round(min(95, max(5, score)))
        confidence = "moderate" if words >= 400 and spread < 30 else "low"
        return {"score": score, "low": max(0, score - margin), "high": min(100, score + margin),
                "confidence": confidence,
                "reason": "Confidence is never rated high: this method has not been calibrated."}


ANALYZERS: dict[str, Analyzer] = {"heuristic": HeuristicAnalyzer()}

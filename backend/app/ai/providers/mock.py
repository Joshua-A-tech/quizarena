import re
from app.ai.base import AIProvider
from app.ai.schemas import AIGeneratedQuestion, AIGenerationConfig, AIOptionSchema, ProviderBatchResult

DIFFICULTIES = ("easy", "medium", "hard")
COGNITIVE_LEVELS = ("remembering", "understanding", "applying", "analyzing")


def _extract_candidate_sentences(text: str) -> list[str]:
    clean = re.sub(r"\[Page \d+\]", "", text)
    raw = re.split(r"(?<=[.!?])\s+|\n+", clean)
    sentences = []
    for s in raw:
        s = re.sub(r"\s+", " ", s).strip()
        if len(s) >= 28 and len(re.findall(r"[A-Za-z0-9]+", s)) >= 5:
            sentences.append(s)
    return sentences


def _pick_key_term(sentence: str, idx: int) -> str:
    words = [w for w in re.findall(r"[A-Za-z][A-Za-z0-9-]{3,}", sentence)]
    if not words:
        return f"Concept {idx + 1}"
    # Pick a deterministic informative word (longest or capitalized non-first word).
    capitalized = [w for w in words[1:] if w[0].isupper()]
    if capitalized:
        return capitalized[0]
    return max(words, key=len)


class MockProvider(AIProvider):
    """Deterministic offline provider for development and automated testing."""

    name = "mock"
    is_mock = True

    def is_configured(self) -> bool:
        return True

    def model_name(self) -> str:
        return "mock-deterministic-v1"

    async def generate_batch(
        self,
        chunk_text: str,
        count: int,
        config: AIGenerationConfig,
        source_name: str,
        existing_stems: list[str],
    ) -> ProviderBatchResult:
        sentences = _extract_candidate_sentences(chunk_text)
        if not sentences:
            sentences = [chunk_text[:180].strip()]

        existing_lower = {s.lower() for s in existing_stems}
        terms_pool = []
        for s in sentences:
            t = _pick_key_term(s, len(terms_pool))
            if t.lower() not in {x.lower() for x in terms_pool}:
                terms_pool.append(t)

        fallback_distractors = [
            "Unrelated protocol layer",
            "Deprecated configuration state",
            "External fallback mechanism",
            "Manual override setting",
            "Unverified cache entry",
        ]

        generated: list[AIGeneratedQuestion] = []
        offset = 0
        while len(generated) < count and offset < len(sentences) * 2:
            s_idx = offset % len(sentences)
            sentence = sentences[s_idx]
            target_term = _pick_key_term(sentence, offset)
            masked = re.sub(rf"\b{re.escape(target_term)}\b", "______", sentence, count=1)
            if masked == sentence:
                stem = f"[Mock] According to {source_name} (item {len(existing_stems) + len(generated) + 1}), which statement matches the excerpt: \"{sentence[:110]}\"?"
                correct_text = f"Focuses on {target_term}"
            else:
                stem = f"Based on the supplied material ({config.topic}), fill in the blank: \"{masked[:160]}\""
                correct_text = target_term

            offset += 1
            if stem.lower() in existing_lower or any(g.question.lower() == stem.lower() for g in generated):
                stem = f"{stem} (part {offset})"

            distractors: list[str] = []
            for candidate in terms_pool + fallback_distractors:
                cand_text = f"Focuses on {candidate}" if masked == sentence and not candidate.startswith("Focuses") else candidate
                if cand_text.lower() != correct_text.lower() and cand_text.lower() not in {d.lower() for d in distractors}:
                    distractors.append(cand_text)
                if len(distractors) == 3:
                    break

            correct_pos = (len(generated) + len(existing_stems)) % 4
            labels = ["A", "B", "C", "D"]
            ordered_texts = distractors[:3]
            ordered_texts.insert(correct_pos, correct_text)
            options = [AIOptionSchema(id=labels[i], text=ordered_texts[i][:450]) for i in range(4)]

            diff = DIFFICULTIES[(len(generated) + len(existing_stems)) % 3] if config.difficulty == "mixed" else config.difficulty
            cog = COGNITIVE_LEVELS[(len(generated) + len(existing_stems)) % 4] if config.cognitive_level == "mixed" else config.cognitive_level
            explanation = (
                f"[Offline Mock] Supported by source excerpt: \"{sentence[:220]}\""
                if config.include_explanations
                else None
            )

            generated.append(
                AIGeneratedQuestion(
                    question=stem[:950],
                    options=options,
                    correct_option=labels[correct_pos],
                    explanation=explanation,
                    difficulty=diff,
                    topic=config.topic,
                    cognitive_level=cog,
                    source_reference=f"{source_name}: \"{sentence[:80]}\"",
                )
            )

        return ProviderBatchResult(
            questions=generated,
            model=self.model_name(),
            input_tokens=None,
            output_tokens=None,
            estimated_cost_usd=None,
            is_mock=True,
        )

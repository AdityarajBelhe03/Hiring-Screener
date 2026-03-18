import json
import os
import re

from langchain_core.prompts import ChatPromptTemplate

from config.models import CHAIN_3B_LLM, ainvoke_with_limit
from schemas.models import InterviewQuestions


def get_chain_3b_prompt() -> ChatPromptTemplate:
    prompt_version = os.environ.get("PROMPT_VERSION", "v1")
    prompt_path = os.path.join(
        os.path.dirname(__file__), "..", "prompts", prompt_version, "chain_3b_question_generation.txt"
    )

    with open(prompt_path, "r") as f:
        system_prompt = f.read()

    return ChatPromptTemplate.from_messages(
        [
            ("system", system_prompt),
            (
                "human",
                "Generate targeted interview questions from this full candidate screening context.\n"
                "Return ONLY raw JSON that matches the schema exactly.\n"
                "Do not call any tools and do not wrap output in markdown fences.\n\n"
                "{screening_context_json}",
            ),
        ]
    )


chain_3b_generator = get_chain_3b_prompt() | CHAIN_3B_LLM


def _extract_json_payload(raw_text: str):
    text = (raw_text or "").strip()
    if not text:
        raise ValueError("Empty Chain 3B response")

    # Strip fenced code block wrapper if model still emits one.
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\s*```$", "", text).strip()

    start_obj = text.find("{")
    start_arr = text.find("[")
    starts = [i for i in (start_obj, start_arr) if i != -1]
    if not starts:
        raise ValueError("Chain 3B response did not contain a JSON object")
    start = min(starts)
    text = text[start:]

    # Parse one or more top-level JSON payloads, tolerating trailing chatter.
    decoder = json.JSONDecoder()
    payloads = []
    idx = 0
    length = len(text)
    while idx < length:
        while idx < length and text[idx].isspace():
            idx += 1
        if idx >= length or text[idx] not in "{[":
            break
        try:
            obj, next_idx = decoder.raw_decode(text, idx)
        except json.JSONDecodeError:
            break
        # Some models emit tool-call-shaped payloads; unwrap safely.
        if (
            isinstance(obj, dict)
            and obj.get("name") == "json"
            and isinstance(obj.get("arguments"), dict)
        ):
            obj = obj["arguments"]
        payloads.append(obj)
        idx = next_idx

    if not payloads:
        # OpenRouter-style fallback: repair malformed JSON (trailing commas, quote issues).
        try:
            from json_repair import repair_json

            repaired = repair_json(text)
            repaired_obj = json.loads(repaired)
            if isinstance(repaired_obj, dict):
                return repaired_obj
            if isinstance(repaired_obj, list) and repaired_obj:
                return repaired_obj
        except Exception:
            pass
        raise ValueError("No decodable JSON payload found in Chain 3B response")
    return payloads[0] if len(payloads) == 1 else payloads


def _normalize_question_item(item: dict) -> dict:
    question_type = str(item.get("question_type") or "gap").strip().lower()
    if question_type not in {"verification", "depth", "gap"}:
        question_type = "gap"
    return {
        "question": str(item.get("question") or "").strip(),
        "question_type": question_type,
        "target_claim": str(item.get("target_claim") or "unspecified").strip(),
        "rationale": str(item.get("rationale") or "Generated from candidate screening context.").strip(),
        "what_good_looks_like": str(
            item.get("what_good_looks_like")
            or "Specific architecture decisions, ownership, and measurable impact."
        ).strip(),
        "red_flags": str(
            item.get("red_flags")
            or "Vague answers without concrete examples or ownership."
        ).strip(),
    }


def _coerce_interview_questions_payload(payload) -> dict:
    buckets = {
        "verification_questions": [],
        "depth_questions": [],
        "gap_questions": [],
    }

    def add_item(raw):
        if not isinstance(raw, dict):
            return
        item = _normalize_question_item(raw)
        if not item["question"]:
            return
        qtype = item["question_type"]
        if qtype == "verification":
            buckets["verification_questions"].append(item)
        elif qtype == "depth":
            buckets["depth_questions"].append(item)
        else:
            buckets["gap_questions"].append(item)

    if isinstance(payload, dict):
        # Standard schema path.
        has_schema_keys = any(
            key in payload for key in ("verification_questions", "depth_questions", "gap_questions")
        )
        if has_schema_keys:
            for key, bucket_name in (
                ("verification_questions", "verification_questions"),
                ("depth_questions", "depth_questions"),
                ("gap_questions", "gap_questions"),
            ):
                value = payload.get(key, [])
                if isinstance(value, dict):
                    value = [value]
                if isinstance(value, list):
                    for item in value:
                        add_item(item)
            return buckets

        # Single question object path.
        if "question" in payload:
            add_item(payload)
            return buckets

        # Alternative container path.
        maybe_questions = payload.get("questions")
        if isinstance(maybe_questions, list):
            for item in maybe_questions:
                add_item(item)
            return buckets

    if isinstance(payload, list):
        for item in payload:
            if isinstance(item, dict) and any(
                key in item for key in ("verification_questions", "depth_questions", "gap_questions")
            ):
                merged = _coerce_interview_questions_payload(item)
                for key in ("verification_questions", "depth_questions", "gap_questions"):
                    buckets[key].extend(merged.get(key, []))
                continue
            if isinstance(item, dict) and isinstance(item.get("questions"), list):
                for q in item.get("questions", []):
                    add_item(q)
                continue
            add_item(item)
        return buckets

    return buckets


def _ensure_minimum_question_coverage(screening_context: dict, buckets: dict) -> dict:
    """
    Backfill missing categories when model output is sparse.
    Keeps Chain 3B resilient and prevents single-question outputs.
    """
    out = {
        "verification_questions": list(buckets.get("verification_questions", [])),
        "depth_questions": list(buckets.get("depth_questions", [])),
        "gap_questions": list(buckets.get("gap_questions", [])),
    }

    validation_states = screening_context.get("validation_states", [])
    technical_scores = screening_context.get("technical_scores", [])
    meta_scores = screening_context.get("meta_scores", [])
    parsed_claims = screening_context.get("parsed_claims", {})
    projects = parsed_claims.get("projects", []) if isinstance(parsed_claims, dict) else []

    top_project = None
    for project in projects if isinstance(projects, list) else []:
        if not isinstance(project, dict):
            continue
        name = str(project.get("name") or "").strip()
        if not name:
            continue
        top_project = {
            "name": name,
            "description": str(project.get("description") or "").strip(),
            "technologies": project.get("technologies") if isinstance(project.get("technologies"), list) else [],
        }
        break

    if not out["verification_questions"]:
        claim = None
        state_name = None
        for item in validation_states if isinstance(validation_states, list) else []:
            if not isinstance(item, dict):
                continue
            if item.get("state") in ("CONTRADICTED", "UNVERIFIABLE"):
                claim = item.get("claim")
                state_name = item.get("state")
                break
        if claim:
            project_suffix = ""
            if isinstance(top_project, dict) and top_project.get("name"):
                project_suffix = f", especially in {top_project['name']}"
            out["verification_questions"].append(
                _normalize_question_item(
                    {
                        "question": f"Can you walk me through a concrete production example where you used {claim}{project_suffix}?",
                        "question_type": "verification",
                        "target_claim": claim,
                        "rationale": f"Claim marked as {state_name}; interviewer should verify depth and ownership.",
                        "what_good_looks_like": "Specific production use-case, architecture role, and measurable impact.",
                        "red_flags": "Generic statements with no project-level evidence.",
                    }
                )
            )

    if not out["depth_questions"]:
        best = None
        best_score = -1.0
        for item in technical_scores if isinstance(technical_scores, list) else []:
            if not isinstance(item, dict):
                continue
            score = item.get("adjusted_score")
            try:
                score = float(score)
            except Exception:
                continue
            if score > best_score:
                best_score = score
                best = item
        if best and best.get("criterion"):
            criterion = best["criterion"]
            project_target = ""
            if isinstance(top_project, dict) and top_project.get("name"):
                project_target = f" in {top_project['name']}"
            out["depth_questions"].append(
                _normalize_question_item(
                    {
                        "question": f"What was the hardest architectural tradeoff you handled related to {criterion}{project_target}, and why did you choose that design?",
                        "question_type": "depth",
                        "target_claim": criterion,
                        "rationale": "Top-scoring technical area should be pressure-tested for true ceiling.",
                        "what_good_looks_like": "Discusses constraints, alternatives considered, and measurable outcome.",
                        "red_flags": "Cannot explain tradeoffs beyond tool-level descriptions.",
                    }
                )
            )

    if not out["gap_questions"]:
        lowest = None
        lowest_score = 2.0
        for item in technical_scores if isinstance(technical_scores, list) else []:
            if not isinstance(item, dict):
                continue
            score = item.get("adjusted_score")
            try:
                score = float(score)
            except Exception:
                continue
            if score < lowest_score:
                lowest_score = score
                lowest = item

        target = (lowest or {}).get("criterion")
        if not target and isinstance(meta_scores, list) and meta_scores:
            target = (meta_scores[0] or {}).get("criterion")
        target = target or "role-critical criteria"
        project_reference = ""
        if isinstance(top_project, dict) and top_project.get("name"):
            project_reference = f" based on your experience in {top_project['name']}"

        out["gap_questions"].append(
            _normalize_question_item(
                {
                    "question": f"What steps would you take in your first 60 days to close gaps around {target} for this role{project_reference}?",
                    "question_type": "gap",
                    "target_claim": target,
                    "rationale": "Assesses coachability and ramp-up strategy for weaker dimensions.",
                    "what_good_looks_like": "Structured plan with milestones, learning approach, and risk mitigation.",
                    "red_flags": "No plan, hand-wavy response, or unrealistic timelines.",
                }
            )
        )

    return out


async def generate_interview_questions(screening_context: dict) -> InterviewQuestions:
    response = await ainvoke_with_limit(
        chain_3b_generator,
        {"screening_context_json": json.dumps(screening_context, default=str, separators=(",", ":"))},
    )

    content = getattr(response, "content", "")
    if isinstance(content, list):
        content = " ".join(
            [part.get("text", "") if isinstance(part, dict) else str(part) for part in content]
        )
    if not isinstance(content, str):
        content = str(content)

    debug_enabled = os.environ.get("CHAIN_3B_DEBUG_RAW", "1").lower() in {"1", "true", "yes"}
    if debug_enabled:
        preview = content[:2000].replace("\n", "\\n")
        print(f"[CHAIN3B_RAW] chars={len(content)} preview={preview}")

    parsed = _extract_json_payload(content)
    normalized = _coerce_interview_questions_payload(parsed)
    normalized = _ensure_minimum_question_coverage(screening_context, normalized)
    if debug_enabled:
        counts = {k: len(normalized.get(k, [])) for k in ("verification_questions", "depth_questions", "gap_questions")}
        print(f"[CHAIN3B_PARSED] counts={counts}")
    return InterviewQuestions.model_validate(normalized)

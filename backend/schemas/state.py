from typing import TypedDict, Annotated, Optional
from operator import add
import os

# ── JOB-LEVEL STATE (outer graph) ────────────────────────────────
class JobState(TypedDict):
    job_id:         str
    tenant_id:      str
    hiring_manager_id: str
    raw_jd:         str
    jd_criteria:    dict        # filled by extract_jd_criteria node
    candidates:     list        # filled by load_candidates node
    all_results:    Annotated[list, add]  # appended by candidate_subgraph
    final_ranking:  list        # filled by rank_and_reason node
    status:         str         # queued | processing | complete | failed
    progress:       int         # 0–100

# ── CANDIDATE-LEVEL STATE (inner subgraph) ───────────────────────
class CandidateState(TypedDict):
    # Identity
    job_id:             str
    candidate_id:       str
    tenant_id:          str

    # Inputs
    resume_text:        str
    raw_resume_text:    str
    github_url:         str | None
    jd_criteria:        dict

    # Progressively filled by nodes
    parsed_claims:      dict        # parse_resume output
    github_signals:     dict        # github_enrichment output
    embeddings:         dict        # embed_resume output
    validation_states:  dict        # cross_validate output
    scores:             dict        # technical + merged final scoring output
    chain3a_output:     dict        # meta scores + HR assessment + qualitative reasoning
    reasoning:          dict        # qualitative reasoning for UI
    interview_questions: dict       # generate_questions output
    candidate_result:   dict        # final output payload for API/UI

    # Status
    enrichment_status:  str         # completed | sparse | failed | no_github
    github_extraction_status: str
    scoring_path:       str
    consistency_report: Optional[dict]
    depth_signals:      Optional[dict]
    quantitative_claims: Optional[dict]
    writing_quality:    Optional[dict]
    criterion_llm_scores: Optional[dict]
    parse_status:       str         # parsed | manual_review_required | failed
    errors:             Annotated[list, add]

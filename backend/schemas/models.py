from enum import Enum
from typing import Literal, Any, Optional
from pydantic import BaseModel, Field


# ── GitHub Extraction ────────────────────────────────────────────
class GitHubExtractionStatus(str, Enum):
    FOUND_IN_RESUME = "found_in_resume"
    NOT_IN_RESUME = "not_in_resume"


class ScoringPath(str, Enum):
    GITHUB_AND_TEXT = "github_and_text"
    TEXT_ONLY = "text_only"


# ── Chain 1: JD Extraction ─────────────────────────────────────────────
class JDCriterion(BaseModel):
    name: str
    weight: float = Field(ge=0.0, le=1.0)
    type: Literal["technical", "meta"]


class JDCriteria(BaseModel):
    criteria: list[JDCriterion]
    role_type: Literal["technical", "non_technical"]
    seniority: Literal["junior", "mid", "senior", "lead", "staff", "executive", "entry", "unknown"]


# ── Chain 2: Resume claims ──────────────────────────────────────────────
class Skill(BaseModel):
    name: str
    claimed_years: float | None = None
    context: str | None = None


class Company(BaseModel):
    name: str = ""
    title: str = ""
    start_date: str | None = None
    end_date: str | None = None
    duration_years: float | None = None


class Project(BaseModel):
    name: str
    description: str = ""
    technologies: list[str] = []


class Education(BaseModel):
    institution: str = ""
    degree: str = ""
    graduation_year: str | None = None


class ResumeClaims(BaseModel):
    name: str
    email: str
    github_url: str | None = Field(
        None,
        description="The candidate's GitHub URL or username extracted from the resume.",
    )
    linkedin_url: str | None = Field(
        None,
        description="The candidate's LinkedIn profile URL extracted from the resume.",
    )
    skills: list[Skill] = []
    companies: list[Company] = []
    projects: list[Project] = []
    education: list[Education] = []


# ── Cross-validation + scoring artifacts ───────────────────────────────
class ValidationResult(BaseModel):
    claim: str
    state: Literal[
        "CONFIRMED",
        "SELF_REPORTED_STRONG",
        "SELF_REPORTED",
        "SELF_REPORTED_WEAK",
        "NEUTRAL",
        "UNVERIFIABLE",
        "CONTRADICTED",
    ]
    multiplier: float
    evidence: str


# ── Consistency Analysis (Method 2) ─────────────────────────────
class ConsistencyFlagType(str, Enum):
    TIMELINE_GAP = "timeline_gap"
    SENIORITY_INFLATION = "seniority_inflation"
    TECHNOLOGY_IMPOSSIBLE = "technology_impossible"
    ROLE_SKILL_MISMATCH = "role_skill_mismatch"


class ConsistencyFlag(BaseModel):
    type: ConsistencyFlagType
    severity: Literal["HIGH", "MEDIUM", "LOW", "UNKNOWN"]
    description: str = ""
    affected_criteria: list[str] = []
    penalty: float = 0.0


class ConsistencyReport(BaseModel):
    flags: list[ConsistencyFlag] = []
    overall_credibility: float = Field(default=1.0, ge=0.0, le=1.0)
    has_critical_flags: bool = False
    summary: str = ""


# ── Depth Signal Extraction (Method 3) ──────────────────────────
class DepthLevel(str, Enum):
    EXPERT = "expert"
    PRACTITIONER = "practitioner"
    SURFACE = "surface"
    NOT_MENTIONED = "not_mentioned"


class SkillDepth(BaseModel):
    skill_name: str
    level: DepthLevel
    evidence: str = ""
    multiplier_github_path: float = 1.0
    multiplier_text_path: float = 1.0


class DepthSignals(BaseModel):
    per_skill: dict[str, SkillDepth]


# ── Quantitative Evidence Mining (Method 4) ──────────────────────
class QuantitativeClaim(BaseModel):
    metric: str
    context: str = ""
    type: Literal["scale", "performance", "business", "team", "other", "N/A"] = "other"
    plausibility: Literal["HIGH", "MEDIUM", "LOW", "IMPLAUSIBLE", "UNKNOWN"] = "UNKNOWN"
    plausibility_reason: str = ""
    boost: float = 0.0


class QuantitativeClaims(BaseModel):
    claims: list[QuantitativeClaim] = []
    scale_score: float = Field(default=0.3, ge=0.0, le=1.0)
    impact_score: float = Field(default=0.3, ge=0.0, le=1.0)
    has_implausible_claims: bool = False
    total_boost: float = 0.0


# ── Writing Quality (Method 5) ───────────────────────────────────
class WritingQualityScore(BaseModel):
    score: float = Field(default=0.6, ge=0.0, le=1.0)
    level: Literal["excellent", "good", "mediocre", "poor", "unknown"] = "unknown"
    positive_signals: list[str] = []
    red_flags: list[str] = []
    global_modifier: float = 1.0


class CriterionScore(BaseModel):
    criterion: str
    criterion_type: Literal["technical", "meta"]
    weight: float = Field(default=1.0, ge=0.0, le=1.0)
    matched_claim: str | None = None
    validation_state: str | None = None
    base_score: float | None = None
    multiplier: float | None = None
    depth_multiplier: float | None = None
    quantitative_boost: float | None = None
    consistency_penalty: float | None = None
    adjusted_score: float | None = None
    llm_explanation: str | None = None
    key_evidence: list[str] | None = None
    gap: str | None = None
    pending_chain3a: bool = False
    evidence: str


class MetaCriterionScore(BaseModel):
    criterion: str
    score: float = Field(ge=0.0, le=1.0)
    reasoning: str


# ── Chain 3A: Meta scoring + HR reasoning ──────────────────────────────
class ExperienceAssessment(BaseModel):
    total_relevant_years: float = Field(default=0.0, ge=0.0)
    company_quality: Literal["startup", "smb", "enterprise", "top-tier", "mixed", "unknown"] = "unknown"
    seniority_progression: Literal["strong", "steady", "lateral", "declining", "unclear"] = "unclear"
    employment_gaps: Literal["none", "minor", "significant", "unclear"] = "unclear"
    recent_role_relevance: Literal["high", "medium", "low", "unknown"] = "unknown"


class EducationAssessment(BaseModel):
    degree: str = ""
    institution: str = ""
    institution_tier: Literal["world-class", "strong-regional", "average", "unknown"] = "unknown"
    relevance: Literal["high", "medium", "low", "unknown"] = "unknown"
    graduation_year: str = ""


class LocationAssessment(BaseModel):
    candidate_location: str | None = None
    location_flag: Literal["none", "remote-possible", "relocation-needed", "unknown"] = "unknown"


class TrajectoryAssessment(BaseModel):
    direction: Literal["toward-role", "lateral", "away-from-role", "unclear"] = "unclear"
    risk: Literal["overqualified", "well-matched", "underqualified", "unclear"] = "unclear"


class HRAssessment(BaseModel):
    experience: ExperienceAssessment
    education: EducationAssessment
    location: LocationAssessment
    trajectory: TrajectoryAssessment


class Chain3AInput(BaseModel):
    job_title: str
    jd_criteria: list[JDCriterion]
    meta_criteria: list[str]
    candidate_name: str
    scoring_path: str | None = None
    parsed_claims: ResumeClaims
    github_signals: dict[str, Any]
    technical_scores: list[CriterionScore]
    validation_states: list[ValidationResult]
    all_candidates_summary: list[dict[str, Any]]


class Chain3AOutput(BaseModel):
    meta_scores: list[MetaCriterionScore] = []
    hr_assessment: HRAssessment
    standout_signals: list[str] = []
    concerns: list[str] = []
    pool_context: str = ""
    recommendation: Literal["Prioritise", "Consider", "Probe Before Deciding"] = "Consider"
    hire_recommendation_points: list[str] = []
    linkedin_url: Optional[str] = None


# ── Chain 3B: Questions ─────────────────────────────────────────────────
class Question(BaseModel):
    question: str = ""
    question_type: Literal["verification", "depth", "gap", "other", "unknown"] = "unknown"
    target_claim: str = ""
    rationale: str = ""
    what_good_looks_like: str = ""
    red_flags: str = ""


class InterviewQuestions(BaseModel):
    verification_questions: list[Question] = []
    depth_questions: list[Question] = []
    gap_questions: list[Question] = []


# ── Candidate output contract ────────────────────────────────────────────
class CandidateResult(BaseModel):
    candidate_id: str
    candidate_name: str
    final_score: float = Field(ge=0.0, le=1.0)
    technical_score: float = Field(ge=0.0, le=1.0)
    meta_score: float = Field(ge=0.0, le=1.0)
    hr_modifier: float = Field(ge=0.8, le=1.15)
    technical_criteria: list[CriterionScore]
    meta_criteria: list[MetaCriterionScore]
    hr_assessment: HRAssessment
    standout_signals: list[str]
    concerns: list[str]
    pool_context: str
    recommendation: str
    interview_questions: list[str]
    validation_states: list[ValidationResult]
    github_enrichment_status: str
    scoring_path: ScoringPath
    github_extraction_status: GitHubExtractionStatus
    consistency_report: Optional[ConsistencyReport] = None
    depth_signals: Optional[DepthSignals] = None
    quantitative_claims: Optional[QuantitativeClaims] = None
    writing_quality: Optional[WritingQualityScore] = None
    scoring_note: str
    resume_url: Optional[str] = None
    hire_recommendation_points: list[str] = []
    linkedin_url: Optional[str] = None


# ── Post-MVP: Chain 4 Standardised Feedback ────────────────────────────
class CriterionOutcome(BaseModel):
    criterion: str
    substantiated: bool
    interviewer_rating: float
    note: str


class ScreeningAccuracy(BaseModel):
    contradictions_confirmed: bool | None = None
    overall_score_accurate: bool


class StandardisedFeedback(BaseModel):
    hire_decision: Literal["strong_yes", "yes", "no", "strong_no"]
    seniority_match: Literal["above", "match", "below"]
    criterion_outcomes: list[CriterionOutcome]
    screening_accuracy: ScreeningAccuracy
    flags_raised: list[str]

export type Recommendation = 'Prioritise' | 'Consider' | 'Probe Before Deciding'
export type CandidateStatus = 'active' | 'shortlisted' | 'skipped'

export interface JDCriterion {
  name: string
  weight: number
  type: 'technical' | 'meta'
}

export interface ExtractedCriteria {
  criteria: JDCriterion[]
  role_type?: 'technical' | 'non_technical'
  seniority?: 'junior' | 'mid' | 'senior'
}

export interface Job {
  id: string
  tenant_id?: string
  title: string
  department: string
  location?: string
  created: string
  created_at?: string
  status?: string
  progress?: number
  current_step?: string | null
  raw_jd?: string
  extracted_criteria?: ExtractedCriteria | Record<string, unknown>
  candidates: number
  prioritise: number
  consider: number
  probe: number
}

export interface ValidationResult {
  claim: string
  state:
    | 'CONFIRMED'
    | 'SELF_REPORTED_STRONG'
    | 'SELF_REPORTED'
    | 'SELF_REPORTED_WEAK'
    | 'NEUTRAL'
    | 'UNVERIFIABLE'
    | 'CONTRADICTED'
    | 'UNVERIFIED'
    | string
  multiplier: number
  evidence: string
}

export interface TechnicalCriterionScore {
  criterion: string
  criterion_type?: 'technical' | 'meta'
  weight?: number
  matched_claim?: string | null
  validation_state?: string | null
  base_score?: number | null
  multiplier?: number | null
  depth_multiplier?: number | null
  quantitative_boost?: number | null
  consistency_penalty?: number | null
  adjusted_score?: number | null
  llm_explanation?: string | null
  key_evidence?: string[] | null
  gap?: string | null
  pending_chain3a?: boolean
  evidence?: string
}

export interface MetaCriterionScore {
  criterion: string
  score?: number
  adjusted_score?: number
  reasoning?: string
  evidence?: string
}

export interface ExperienceAssessment {
  total_relevant_years?: number
  company_quality?: string
  seniority_progression?: string
  employment_gaps?: string
  recent_role_relevance?: string
}

export interface EducationAssessment {
  degree?: string
  institution?: string
  institution_tier?: string
  relevance?: string
  graduation_year?: string
}

export interface LocationAssessment {
  candidate_location?: string | null
  location_flag?: string
}

export interface TrajectoryAssessment {
  direction?: string
  risk?: string
}

export interface HRAssessment {
  experience?: ExperienceAssessment
  education?: EducationAssessment
  location?: LocationAssessment
  trajectory?: TrajectoryAssessment
}

export interface InterviewQuestion {
  question: string
  question_type?: 'verification' | 'depth' | 'gap' | string
  target_claim?: string
  rationale?: string
  what_good_looks_like?: string
  red_flags?: string
}

export interface InterviewQuestionsStructured {
  verification_questions: InterviewQuestion[]
  depth_questions: InterviewQuestion[]
  gap_questions: InterviewQuestion[]
}

export interface BackendCandidateResult {
  candidate_id: string
  candidate_name: string
  final_score: number
  technical_score: number
  meta_score: number
  hr_modifier: number
  technical_criteria: TechnicalCriterionScore[]
  meta_criteria: MetaCriterionScore[]
  hr_assessment: HRAssessment
  standout_signals: string[]
  concerns: string[]
  pool_context: string
  recommendation: Recommendation
  interview_questions: string[]
  validation_states: ValidationResult[]
  github_enrichment_status: string
  scoring_path?: 'github_and_text' | 'text_only'
  github_extraction_status?: 'found_in_resume' | 'not_in_resume'
  scoring_note?: string
  resume_url?: string | null
  hire_recommendation_points?: string[]
  linkedin_url?: string | null
}

export interface ParsedClaims {
  name?: string
  email?: string
  github_url?: string | null
  skills?: Array<{ name?: string; claimed_years?: number; context?: string }>
  companies?: Array<{
    name?: string
    title?: string
    duration_years?: number
    start_date?: string
    end_date?: string
  }>
  projects?: Array<{ name?: string; description?: string; technologies?: string[] }>
  education?: Array<{ institution?: string; degree?: string; graduation_year?: string }>
}

export interface CandidateResult {
  id: string
  candidate_id: string
  candidate_name: string
  name: string
  email?: string
  title: string
  company: string
  years: number
  score: number
  technical: number
  meta: number
  hr_modifier: number
  recommendation: Recommendation
  github: string
  github_url?: string
  confirmed_skills: string[]
  unverifiable_skills: string[]
  gap_skills: string[]
  standout: string
  concern: string
  rank: number
  education?: string
  location?: string
  status?: CandidateStatus

  created_at?: string
  aggregate_score?: number | null
  parse_status?: string | null
  enrichment_status?: string | null
  github_enrichment_status?: string | null
  resume_url?: string | null
  hire_recommendation_points?: string[]
  linkedin_url?: string | null

  candidate_result?: BackendCandidateResult
  technical_criteria?: TechnicalCriterionScore[]
  meta_criteria?: MetaCriterionScore[]
  hr_assessment?: HRAssessment
  standout_signals?: string[]
  concerns?: string[]
  pool_context?: string
  interview_questions?: string[]
  interview_questions_structured?: InterviewQuestionsStructured
  validation_states?: ValidationResult[]
  parsed_claims?: ParsedClaims
  github_signals?: Record<string, unknown>
}

export type Candidate = CandidateResult

export interface PublicJobInfo {
  title: string
  company: string
  summary: string
}

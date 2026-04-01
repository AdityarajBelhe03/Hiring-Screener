import type {
  Candidate,
  CandidateResult,
  InterviewQuestion,
  InterviewQuestionsStructured,
  Job,
  ParsedClaims,
  TechnicalCriterionScore,
  ValidationResult,
} from '@/lib/types'

// Legacy exports kept for components that still import from this module.
// Page-level data now comes from API calls.
export const jobs: Job[] = []
export const candidates: Candidate[] = []

export const technicalCriteria: Array<{
  name: string
  weight: number
  score: number
  match: string | null
  status: 'confirmed' | 'unverified' | 'unverifiable'
}> = []

export const metaCriteria: Array<{ name: string; weight: number }> = [
  { name: 'Learning velocity', weight: 8 },
  { name: 'Cross-functional collaboration', weight: 8 },
]

export const githubValidation = {
  confirmed: [] as Array<{ skill: string; source?: string; confidence?: number }>,
  unverifiable: [] as string[],
  stats: {
    accountAge: '0yr',
    repos: 0,
    topLanguages: [] as string[],
    commitsLast90Days: 0,
  },
}

export const interviewQuestions = {
  verify: [] as Array<{ question: string; targetClaim: string; rationale?: string; goodAnswer?: string; redFlags?: string }>,
  depth: [] as Array<{ question: string; targetClaim: string; rationale?: string; goodAnswer?: string; redFlags?: string }>,
  gaps: [] as Array<{ question: string; targetClaim: string; rationale?: string; goodAnswer?: string; redFlags?: string }>,
}

export function getJob(id: string): Job | undefined {
  return jobs.find((job) => job.id === id)
}

export function getCandidate(id: string): Candidate | undefined {
  return candidates.find((candidate) => candidate.id === id)
}

export function getCandidatesForJob(_jobId: string): Candidate[] {
  return candidates
}

function toPercent(value: number | undefined | null): number {
  if (value == null) return 0
  if (value <= 1.0001) return Math.round(value * 100)
  return Math.round(value)
}

function deriveTitleCompany(parsedClaims?: ParsedClaims): { title: string; company: string } {
  const firstCompany = parsedClaims?.companies?.[0]
  return {
    title: firstCompany?.title || 'Candidate',
    company: firstCompany?.name || '',
  }
}

function deriveEducation(parsedClaims?: ParsedClaims): string {
  const edu = parsedClaims?.education?.[0]
  if (!edu) return ''
  const degree = edu.degree || ''
  const institution = edu.institution || ''
  if (degree && institution) return `${degree} · ${institution}`
  return degree || institution
}

function deriveSkills(validationStates: ValidationResult[] | undefined) {
  const confirmed: string[] = []
  const unverifiable: string[] = []
  const gap: string[] = []

  for (const item of validationStates || []) {
    if (!item?.claim) continue
    const state = String(item.state || '').toUpperCase()
    if (state === 'CONFIRMED') confirmed.push(item.claim)
    else if (state === 'UNVERIFIABLE') unverifiable.push(item.claim)
    else if (state === 'CONTRADICTED') gap.push(item.claim)
  }

  return {
    confirmed: confirmed.slice(0, 8),
    unverifiable: unverifiable.slice(0, 8),
    gap: gap.slice(0, 8),
  }
}

function flattenQuestionBucket(items: InterviewQuestion[] | undefined) {
  return (items || []).map((q) => ({
    question: q.question,
    targetClaim: q.target_claim || 'unspecified',
    rationale: q.rationale,
    goodAnswer: q.what_good_looks_like,
    redFlags: q.red_flags,
  }))
}

export function toInterviewQuestionTabs(structured?: InterviewQuestionsStructured) {
  return {
    verify: flattenQuestionBucket(structured?.verification_questions),
    depth: flattenQuestionBucket(structured?.depth_questions),
    gaps: flattenQuestionBucket(structured?.gap_questions),
  }
}

export function toTechnicalCriteriaRows(criteria: TechnicalCriterionScore[] | undefined) {
  return (criteria || []).map((criterion) => {
    const validation = String(criterion.validation_state || '').toUpperCase()
    const status = validation === 'CONFIRMED'
      ? 'confirmed'
      : validation === 'UNVERIFIABLE' || validation === 'UNVERIFIED'
      ? 'unverifiable'
      : 'unverified'

    return {
      name: criterion.criterion,
      weight: Math.round((criterion.weight || 1) * 100),
      score: Number(criterion.adjusted_score || 0),
      match: criterion.matched_claim || null,
      status: status as 'confirmed' | 'unverified' | 'unverifiable',
    }
  })
}

export function normalizeCandidate(input: CandidateResult): Candidate {
  const backend = input.candidate_result
  const parsedClaims = input.parsed_claims
  const titleCompany = deriveTitleCompany(parsedClaims)
  const skills = deriveSkills(input.validation_states || backend?.validation_states)

  return {
    ...input,
    id: input.id || input.candidate_id,
    candidate_id: input.candidate_id || input.id,
    candidate_name: input.candidate_name || input.name,
    name: input.name || input.candidate_name,
    title: input.title || titleCompany.title,
    company: input.company || titleCompany.company,
    years: Number(input.years ?? backend?.hr_assessment?.experience?.total_relevant_years ?? 0),
    score: Number(input.score || toPercent(backend?.final_score || input.aggregate_score || 0)),
    technical: Number(input.technical || toPercent(backend?.technical_score || 0)),
    meta: Number(input.meta || toPercent(backend?.meta_score || 0)),
    hr_modifier: Number(input.hr_modifier || backend?.hr_modifier || 1),
    recommendation: input.recommendation || backend?.recommendation || 'Probe Before Deciding',
    github: input.github || '',
    github_url: input.github_url || '',
    confirmed_skills: input.confirmed_skills?.length ? input.confirmed_skills : skills.confirmed,
    unverifiable_skills: input.unverifiable_skills?.length ? input.unverifiable_skills : skills.unverifiable,
    gap_skills: input.gap_skills?.length ? input.gap_skills : skills.gap,
    standout: input.standout || backend?.standout_signals?.[0] || '',
    concern: input.concern || backend?.concerns?.[0] || '',
    rank: Number(input.rank || 0),
    education: input.education || deriveEducation(parsedClaims),
    location:
      input.location ||
      input.hr_assessment?.location?.candidate_location ||
      backend?.hr_assessment?.location?.candidate_location ||
      'Unknown',
    resume_url: input.candidate_result?.resume_url ?? input.resume_url ?? null,
    hire_recommendation_points: input.candidate_result?.hire_recommendation_points ?? input.hire_recommendation_points ?? [],
    linkedin_url: input.candidate_result?.linkedin_url ?? input.linkedin_url ?? null,
  }
}

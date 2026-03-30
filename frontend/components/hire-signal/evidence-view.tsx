'use client'

import { useState } from 'react'
import {
  Github,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Copy,
  Check,
  ArrowUpRight,
  ArrowRight,
  ArrowDownRight,
} from 'lucide-react'

import { SkillBadge } from '@/components/hire-signal/skill-badge'
import { Collapsible, CollapsibleTrigger } from '@/components/ui/collapsible'
import { AnimatedHeight } from '@/components/hire-signal/animated-height'
import { useToast } from '@/components/hire-signal/toast-provider'
import { toInterviewQuestionTabs } from '@/lib/data'
import type { BackendCandidateResult, Candidate, TechnicalCriterionScore, MetaCriterionScore, ValidationResult } from '@/lib/types'

/* ─── helpers ───────────────────────────────────────────────── */

function pctColor(score: number): string {
  if (score >= 65) return '#10B981'
  if (score >= 40) return '#F59E0B'
  return '#EF4444'
}

function statusIndicator(state: string): { dot: string; label: string } {
  const s = state.toUpperCase()
  if (s === 'CONFIRMED') return { dot: 'bg-[#10B981]', label: 'Found in GitHub' }
  if (s === 'CONTRADICTED') return { dot: 'bg-[#EF4444]', label: 'Contradicted by GitHub' }
  if (s === 'NEUTRAL') return { dot: 'bg-[#A6A7A8]', label: 'Not clearly found in resume' }
  if (s === 'UNVERIFIABLE') return { dot: 'bg-[#A6A7A8]', label: 'No GitHub provided' }
  if (s.startsWith('SELF_REPORTED')) return { dot: 'bg-[#3353E3]', label: 'Self-reported in resume' }
  return { dot: 'bg-[#A6A7A8]', label: 'Weak or indirect match only' }
}

function directionIcon(dir: string | undefined) {
  const d = (dir || '').toLowerCase()
  if (d.includes('upward') || d.includes('toward')) return <ArrowUpRight size={14} className="text-[#10B981]" />
  if (d.includes('away') || d.includes('downward')) return <ArrowDownRight size={14} className="text-[#EF4444]" />
  return <ArrowRight size={14} className="text-[#606163]" />
}

function riskColor(risk: string | undefined): string {
  const r = (risk || '').toLowerCase()
  if (r === 'well-matched') return 'bg-[#10B981]/10 text-[#059669]'
  if (r === 'overqualified') return 'bg-[#F59E0B]/10 text-[#D97706]'
  if (r === 'underqualified') return 'bg-[#EF4444]/10 text-[#DC2626]'
  return 'bg-[#F7F8F9] text-[#606163]'
}

function locFlagColor(flag: string | undefined): string {
  const f = (flag || '').toLowerCase()
  if (f === 'none') return 'bg-[#10B981]/10 text-[#059669]'
  if (f === 'remote-possible') return 'bg-[#3353E3]/10 text-[#3353E3]'
  return 'bg-[#F59E0B]/10 text-[#D97706]'
}

/* ─── props ─────────────────────────────────────────────────── */

interface EvidenceViewProps {
  candidate: Candidate
  backendResult: BackendCandidateResult | null
  onBack: () => void
}

/* ═══════════════════════════════════════════════════════════════
   EVIDENCE VIEW
   ═══════════════════════════════════════════════════════════════ */

export function EvidenceView({ candidate, backendResult, onBack }: EvidenceViewProps) {
  const br = backendResult
  const techCriteria = (br?.technical_criteria || candidate.technical_criteria || [])
    .filter((c) => (c?.criterion_type || 'technical') === 'technical')
  const metaCriteria = br?.meta_criteria || candidate.meta_criteria || []
  const validationStates = br?.validation_states || candidate.validation_states || []
  const hrAssessment = br?.hr_assessment || candidate.hr_assessment
  const githubSignals = (candidate.github_signals || {}) as Record<string, unknown>

  const scoringPath = br?.scoring_path === 'github_and_text' ? 'github_and_text' : 'text_only'
  const isGithubPath = scoringPath === 'github_and_text'
  const techWeight = isGithubPath ? 45 : 40
  const metaWeight = isGithubPath ? 30 : 35
  const hrWeight = isGithubPath ? 20 : 25

  const hrModifier = typeof candidate.hr_modifier === 'number' ? candidate.hr_modifier : 1.0
  const hrComponent = Math.max(0, Math.min(1, (hrModifier - 0.80) / 0.35))
  const hrContribution = Math.round(hrComponent * hrWeight)

  const githubNotProvided =
    candidate.github_enrichment_status === 'not_provided' ||
    candidate.enrichment_status === 'not_provided' ||
    br?.github_extraction_status === 'not_in_resume'

  const confirmed = validationStates.filter((v) => v.state === 'CONFIRMED')
  const unverifiable = validationStates.filter((v) => v.state === 'UNVERIFIABLE')
  const contradicted = validationStates.filter((v) => v.state === 'CONTRADICTED')

  const languageProfile = (githubSignals['language_profile'] as Record<string, unknown> | undefined) || {}

  const structuredQuestions =
    candidate.interview_questions_structured ||
    { verification_questions: [], depth_questions: [], gap_questions: (candidate.interview_questions || []).map((q) => ({ question: q, question_type: 'gap', target_claim: 'unspecified' })) }
  const interviewQuestions = toInterviewQuestionTabs(structuredQuestions)

  // Consistency report (if present on the backend result)
  const consistencyReport = (br as Record<string, unknown> | null)?.consistency_report as
    | { has_critical_flags?: boolean; overall_credibility?: number; flags?: Array<{ severity?: string; flag_type?: string; description?: string; affected_criteria?: string[] }> }
    | undefined

  return (
    <div className="max-w-[900px] mx-auto space-y-4">
      {/* A. TECHNICAL CRITERIA */}
      <TechnicalCriteriaSection criteria={techCriteria} weight={techWeight} />

      {/* B. META CRITERIA */}
      <MetaCriteriaSection criteria={metaCriteria} weight={metaWeight} />

      {/* C. GITHUB VALIDATION */}
      <GitHubValidationSection
        githubNotProvided={githubNotProvided}
        confirmed={confirmed}
        unverifiable={unverifiable}
        contradicted={contradicted}
        githubSignals={githubSignals}
        languageProfile={languageProfile}
      />

      {/* D. HR ASSESSMENT */}
      <HRAssessmentSection
        hrAssessment={hrAssessment}
        hrWeight={hrWeight}
        hrModifier={hrModifier}
        hrContribution={hrContribution}
        candidate={candidate}
      />

      {/* E. FULL INTERVIEW QUESTIONS */}
      <InterviewQuestionsSection interviewQuestions={interviewQuestions} />

      {/* F. CONSISTENCY FLAGS */}
      {consistencyReport?.has_critical_flags && (
        <ConsistencySection report={consistencyReport} />
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   A — TECHNICAL CRITERIA
   ═══════════════════════════════════════════════════════════════ */

function TechnicalCriteriaSection({ criteria, weight }: { criteria: TechnicalCriterionScore[]; weight: number }) {
  return (
    <div className="bg-white rounded-2xl shadow-card border border-gray-100 p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-heading font-semibold text-[#17181A]">Technical Criteria</h2>
        <span className="text-xs text-[#A6A7A8]">{weight}% of final score</span>
      </div>

      {/* Table header */}
      <div className="grid grid-cols-[40%_45%_15%] gap-4 border-b border-gray-100 pb-2 mb-2">
        <span className="text-xs uppercase tracking-wide text-[#A6A7A8] font-semibold">JD Requirement</span>
        <span className="text-xs uppercase tracking-wide text-[#A6A7A8] font-semibold">What We Found</span>
        <span className="text-xs uppercase tracking-wide text-[#A6A7A8] font-semibold text-right">Score</span>
      </div>

      {criteria.map((criterion, idx) => (
        <TechCriterionRow key={`${criterion.criterion}-${idx}`} criterion={criterion} />
      ))}

      {criteria.length === 0 && (
        <p className="text-sm text-[#A6A7A8] text-center py-6">No technical criteria data available.</p>
      )}
    </div>
  )
}

function TechCriterionRow({ criterion }: { criterion: TechnicalCriterionScore }) {
  const [expanded, setExpanded] = useState(false)
  const score = Math.round((criterion.adjusted_score || 0) * 100)
  const color = pctColor(score)
  const st = statusIndicator(criterion.validation_state || '')

  return (
    <div className="border-b border-gray-50 last:border-0 hover:bg-[#F7F8F9]/50 transition-colors">
      <div className="grid grid-cols-[40%_45%_15%] gap-4 py-4 cursor-pointer" onClick={() => setExpanded(!expanded)}>
        {/* Col 1 */}
        <p className="text-sm font-medium text-[#17181A]">{criterion.criterion}</p>

        <div>
          <div className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${st.dot} shrink-0`} />
            <span className="text-xs text-[#606163]">{st.label}</span>
          </div>
          {criterion.matched_claim && (
            <p className="text-xs text-[#606163] mt-1">Match: {criterion.matched_claim}</p>
          )}
          {criterion.llm_explanation && (
            <p className="text-xs text-[#606163] italic mt-1">&quot;{criterion.llm_explanation}&quot;</p>
          )}
          {criterion.key_evidence && criterion.key_evidence.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1.5">
              {criterion.key_evidence.map((ev, i) => (
                <span key={i} className="bg-[#F7F8F9] text-[#606163] text-xs px-2 py-0.5 rounded">{ev}</span>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col items-end gap-1">
          <span className="text-sm font-bold" style={{ color }}>{score}/100</span>
          <div className="w-full h-1 rounded-full bg-[#F7F8F9] overflow-hidden">
            <div className="h-full rounded-full transition-all" style={{ width: `${score}%`, backgroundColor: color }} />
          </div>
          <span className="text-[10px] text-[#A6A7A8]">{expanded ? '▲' : '▼'}</span>
        </div>
      </div>

      <AnimatedHeight isOpen={expanded}>
        <div className="bg-[#F7F8F9] rounded-lg p-3 mb-2 text-xs text-[#606163] space-y-1">
          <p><span className="font-medium">Evidence:</span> {criterion.evidence || 'No detailed evidence available.'}</p>
          {criterion.base_score != null && <p>Base score: {Math.round(criterion.base_score * 100)}</p>}
          {criterion.depth_multiplier != null && criterion.depth_multiplier !== 1 && <p>Depth multiplier: ×{criterion.depth_multiplier.toFixed(2)}</p>}
          {criterion.consistency_penalty != null && Number(criterion.consistency_penalty) > 0 && (
            <p className="text-[#EF4444]">Consistency penalty: -{Math.round(Number(criterion.consistency_penalty) * 100)}</p>
          )}
          {criterion.quantitative_boost != null && Number(criterion.quantitative_boost) > 0 && (
            <p className="text-[#10B981]">Evidence boost: +{Math.round(Number(criterion.quantitative_boost) * 100)}</p>
          )}
          {criterion.gap && (criterion.adjusted_score || 0) < 0.5 && (
            <p className="text-[#EF4444]">Gap: {criterion.gap}</p>
          )}
        </div>
      </AnimatedHeight>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   B — META CRITERIA
   ═══════════════════════════════════════════════════════════════ */

function MetaCriteriaSection({ criteria, weight }: { criteria: MetaCriterionScore[]; weight: number }) {
  if (!criteria.length) return null

  return (
    <div className="bg-white rounded-2xl shadow-card border border-gray-100 p-6">
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-heading font-semibold text-[#17181A]">Meta Criteria</h2>
        <span className="text-xs text-[#A6A7A8]">{weight}% of final score</span>
      </div>
      <p className="text-sm text-[#606163] mb-4">
        Leadership, teamwork, communication, domain experience — assessed from work history and projects.
      </p>

      <div className="grid grid-cols-[35%_50%_15%] gap-4 border-b border-gray-100 pb-2 mb-2">
        <span className="text-xs uppercase tracking-wide text-[#A6A7A8] font-semibold">Criterion</span>
        <span className="text-xs uppercase tracking-wide text-[#A6A7A8] font-semibold">Evidence / Reasoning</span>
        <span className="text-xs uppercase tracking-wide text-[#A6A7A8] font-semibold text-right">Score</span>
      </div>

      {criteria.map((item, idx) => (
        <MetaCriterionRow key={`${item.criterion}-${idx}`} criterion={item} />
      ))}
    </div>
  )
}

function MetaCriterionRow({ criterion }: { criterion: MetaCriterionScore }) {
  const [expanded, setExpanded] = useState(false)
  const rawScore = typeof criterion.adjusted_score === 'number' ? criterion.adjusted_score : (typeof criterion.score === 'number' ? criterion.score : 0)
  const score = Math.round(rawScore * 100)
  const color = pctColor(score)
  const evidence = (typeof criterion.evidence === 'string' ? criterion.evidence : typeof criterion.reasoning === 'string' ? criterion.reasoning : '') || 'Assessed from candidate profile.'
  const isLong = evidence.length > 120

  return (
    <div className="grid grid-cols-[35%_50%_15%] gap-4 py-4 border-b border-gray-50 last:border-0">
      <p className="text-sm font-medium text-[#17181A]">{criterion.criterion}</p>
      <div>
        <p className={`text-sm text-[#606163] leading-relaxed ${!expanded && isLong ? 'line-clamp-2' : ''}`}>{evidence}</p>
        {isLong && (
          <button onClick={() => setExpanded(!expanded)} className="text-xs text-[#3353E3] mt-1 hover:underline">
            {expanded ? 'Show less' : 'Show more'}
          </button>
        )}
      </div>
      <div className="flex flex-col items-end gap-1">
        <span className="text-sm font-bold" style={{ color }}>{score}/100</span>
        <div className="w-full h-1 rounded-full bg-[#F7F8F9] overflow-hidden">
          <div className="h-full rounded-full transition-all" style={{ width: `${score}%`, backgroundColor: color }} />
        </div>
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   C — GITHUB VALIDATION
   ═══════════════════════════════════════════════════════════════ */

function GitHubValidationSection({ githubNotProvided, confirmed, unverifiable, contradicted, githubSignals, languageProfile }: {
  githubNotProvided: boolean
  confirmed: ValidationResult[]
  unverifiable: ValidationResult[]
  contradicted: ValidationResult[]
  githubSignals: Record<string, unknown>
  languageProfile: Record<string, unknown>
}) {
  return (
    <div className="bg-white rounded-2xl shadow-card border border-gray-100 p-6">
      <h2 className="text-heading font-semibold text-[#17181A] mb-4">GitHub Validation</h2>

      {githubNotProvided ? (
        <div className="text-center py-8">
          <Github size={32} className="mx-auto text-[#A6A7A8] mb-3" />
          <p className="text-sm text-[#A6A7A8]">No GitHub profile provided</p>
          <p className="text-xs text-[#A6A7A8] mt-1">Candidate was scored on resume only</p>
        </div>
      ) : (
        <>
          {confirmed.length > 0 && (
            <div className="mb-4">
              <h3 className="text-xs uppercase text-[#10B981] font-semibold mb-2">Confirmed</h3>
              <div className="flex flex-wrap gap-1.5">
                {confirmed.map((v) => (
                  <SkillBadge key={v.claim} skill={`${v.claim} (×${v.multiplier})`} status="CONFIRMED" />
                ))}
              </div>
            </div>
          )}

          {unverifiable.length > 0 && (
            <div className="mb-4">
              <h3 className="text-xs uppercase text-[#F59E0B] font-semibold mb-2">Unverifiable</h3>
              <div className="flex flex-wrap gap-1.5">
                {unverifiable.map((v) => (
                  <SkillBadge key={v.claim} skill={v.claim} status="UNVERIFIABLE" />
                ))}
              </div>
            </div>
          )}

          {contradicted.length > 0 && (
            <div className="mb-4">
              <h3 className="text-xs uppercase text-[#EF4444] font-semibold mb-2">Contradicted</h3>
              <div className="flex flex-wrap gap-1.5">
                {contradicted.map((v) => (
                  <div key={v.claim} className="space-y-1">
                    <SkillBadge skill={v.claim} status="UNVERIFIED" />
                    {v.evidence && <p className="text-xs text-[#606163] ml-1">{v.evidence}</p>}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4 pt-4 border-t border-gray-100">
            <div>
              <p className="text-xs uppercase text-[#A6A7A8] font-semibold">Account age</p>
              <p className="text-sm font-semibold text-[#17181A]">{String(githubSignals['account_age_years'] || 0)}yr</p>
            </div>
            <div>
              <p className="text-xs uppercase text-[#A6A7A8] font-semibold">Repos</p>
              <p className="text-sm font-semibold text-[#17181A]">{Number(githubSignals['original_repos'] || 0)}</p>
            </div>
            <div>
              <p className="text-xs uppercase text-[#A6A7A8] font-semibold">Top languages</p>
              <p className="text-sm font-semibold text-[#17181A]">{Object.keys(languageProfile).slice(0, 4).join(', ') || 'N/A'}</p>
            </div>
            <div>
              <p className="text-xs uppercase text-[#A6A7A8] font-semibold">Commits (90 days)</p>
              <p className="text-sm font-semibold text-[#17181A]">{Number(githubSignals['commits_last_90_days'] || 0)}</p>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   D — HR ASSESSMENT
   ═══════════════════════════════════════════════════════════════ */

function HRAssessmentSection({ hrAssessment, hrWeight, hrModifier, hrContribution, candidate }: {
  hrAssessment: Candidate['hr_assessment']
  hrWeight: number; hrModifier: number; hrContribution: number
  candidate: Candidate
}) {
  return (
    <div className="bg-white rounded-2xl shadow-card border border-gray-100 p-6">
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-3">
          <h2 className="text-heading font-semibold text-[#17181A]">HR Assessment</h2>
          <span className="text-xs text-[#A6A7A8]">{hrWeight}% of final score</span>
        </div>
        {hrContribution > 0 && (
          <span className="bg-[#10B981]/10 text-[#059669] text-xs px-2 py-0.5 rounded-full font-medium">+{hrContribution} pts</span>
        )}
      </div>
      <p className="text-sm text-[#606163] mb-4">
        Work history quality, seniority progression, education, and career trajectory.
      </p>

      <div className="grid md:grid-cols-2 gap-4">
        {/* Experience */}
        <div className="bg-[#F7F8F9] rounded-xl p-4">
          <p className="text-xs uppercase text-[#A6A7A8] font-semibold mb-2">Experience</p>
          <p className="text-sm font-semibold text-[#17181A]">{candidate.years}yr total</p>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {hrAssessment?.experience?.company_quality && (
              <span className="bg-white border border-gray-100 text-xs text-[#606163] px-2 py-0.5 rounded">{hrAssessment.experience.company_quality} companies</span>
            )}
            {hrAssessment?.experience?.seniority_progression && (
              <span className="bg-white border border-gray-100 text-xs text-[#606163] px-2 py-0.5 rounded">{hrAssessment.experience.seniority_progression} progression</span>
            )}
            {hrAssessment?.experience?.employment_gaps && hrAssessment.experience.employment_gaps !== 'none' && (
              <span className="bg-[#F59E0B]/10 text-xs text-[#D97706] px-2 py-0.5 rounded">gaps: {hrAssessment.experience.employment_gaps}</span>
            )}
            {hrAssessment?.experience?.recent_role_relevance && (
              <span className="bg-white border border-gray-100 text-xs text-[#606163] px-2 py-0.5 rounded">relevance: {hrAssessment.experience.recent_role_relevance}</span>
            )}
          </div>
        </div>

        {/* Education */}
        <div className="bg-[#F7F8F9] rounded-xl p-4">
          <p className="text-xs uppercase text-[#A6A7A8] font-semibold mb-2">Education</p>
          <p className="text-sm font-medium text-[#17181A]">
            {hrAssessment?.education?.degree || candidate.education || 'Unknown'}
          </p>
          {hrAssessment?.education?.institution && (
            <p className="text-xs text-[#606163] mt-0.5">{hrAssessment.education.institution}</p>
          )}
          <div className="flex flex-wrap gap-1.5 mt-2">
            {hrAssessment?.education?.institution_tier && (
              <span className="bg-white border border-gray-100 text-xs text-[#606163] px-2 py-0.5 rounded">{hrAssessment.education.institution_tier}</span>
            )}
            {hrAssessment?.education?.relevance && (
              <span className="bg-white border border-gray-100 text-xs text-[#606163] px-2 py-0.5 rounded">relevance: {hrAssessment.education.relevance}</span>
            )}
          </div>
          {hrAssessment?.education?.graduation_year && (
            <p className="text-xs text-[#A6A7A8] mt-1">Graduated {hrAssessment.education.graduation_year}</p>
          )}
        </div>

        {/* Career Trajectory */}
        <div className="bg-[#F7F8F9] rounded-xl p-4">
          <p className="text-xs uppercase text-[#A6A7A8] font-semibold mb-2">Career Trajectory</p>
          <div className="flex items-center gap-2">
            {directionIcon(hrAssessment?.trajectory?.direction)}
            <p className="text-sm font-medium text-[#17181A]">
              {hrAssessment?.trajectory?.direction?.replace(/-/g, ' ') || 'lateral'}
            </p>
          </div>
          {hrAssessment?.trajectory?.risk && (
            <span className={`inline-block mt-2 text-xs px-2 py-0.5 rounded ${riskColor(hrAssessment.trajectory.risk)}`}>
              {hrAssessment.trajectory.risk}
            </span>
          )}
        </div>

        {/* Location */}
        <div className="bg-[#F7F8F9] rounded-xl p-4">
          <p className="text-xs uppercase text-[#A6A7A8] font-semibold mb-2">Location</p>
          <p className="text-sm font-medium text-[#17181A]">{candidate.location || 'Unknown'}</p>
          {hrAssessment?.location?.location_flag && (
            <span className={`inline-block mt-2 text-xs px-2 py-0.5 rounded ${locFlagColor(hrAssessment.location.location_flag)}`}>
              {hrAssessment.location.location_flag.replace(/-/g, ' ')}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   E — FULL INTERVIEW QUESTIONS
   ═══════════════════════════════════════════════════════════════ */

function InterviewQuestionsSection({ interviewQuestions }: {
  interviewQuestions: { verify: QuestionItem[]; depth: QuestionItem[]; gaps: QuestionItem[] }
}) {
  const { addToast } = useToast()
  const [activeTab, setActiveTab] = useState<'verify' | 'depth' | 'gaps'>('verify')
  const [copied, setCopied] = useState(false)
  const [copiedQ, setCopiedQ] = useState<number | null>(null)

  const all = [...interviewQuestions.verify, ...interviewQuestions.depth, ...interviewQuestions.gaps]
  const activeQuestions = interviewQuestions[activeTab]

  const handleCopyAll = () => {
    navigator.clipboard.writeText(all.map((q) => q.question).join('\n\n'))
    setCopied(true)
    addToast('success', 'All questions copied')
    setTimeout(() => setCopied(false), 2000)
  }

  const handleCopyQ = (idx: number, text: string) => {
    navigator.clipboard.writeText(text)
    setCopiedQ(idx)
    setTimeout(() => setCopiedQ(null), 2000)
  }

  const tabs: Array<{ key: 'verify' | 'depth' | 'gaps'; label: string; count: number }> = [
    { key: 'verify', label: 'Verify', count: interviewQuestions.verify.length },
    { key: 'depth', label: 'Depth', count: interviewQuestions.depth.length },
    { key: 'gaps', label: 'Gaps', count: interviewQuestions.gaps.length },
  ]

  return (
    <div className="bg-white rounded-2xl shadow-card border border-gray-100 p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-heading font-semibold text-[#17181A]">Interview Questions</h2>
        <button onClick={handleCopyAll}
          className="p-2 rounded-lg text-[#606163] hover:text-[#17181A] hover:bg-[#F7F8F9] transition-all flex items-center gap-1.5 text-xs">
          {copied ? <Check size={14} className="text-[#059669]" /> : <Copy size={14} />}
          {copied ? 'Copied' : 'Copy All Questions'}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-4 border-b border-gray-100 mb-4">
        {tabs.map((tab) => (
          <button key={tab.key} onClick={() => setActiveTab(tab.key)}
            className={`pb-2 text-sm font-medium transition-all border-b-2 ${activeTab === tab.key ? 'text-[#3353E3] border-[#3353E3] font-semibold' : 'text-[#606163] border-transparent hover:text-[#17181A]'}`}>
            {tab.label} ({tab.count})
          </button>
        ))}
      </div>

      {/* Questions */}
      <div className="space-y-3">
        {activeQuestions.map((q, i) => {
          const globalIdx = activeTab === 'verify' ? i : activeTab === 'depth' ? 100 + i : 200 + i
          return (
            <EvidenceQuestionCard key={globalIdx} question={q} index={globalIdx}
              copiedQuestion={copiedQ} onCopy={() => handleCopyQ(globalIdx, q.question)} />
          )
        })}
        {activeQuestions.length === 0 && (
          <p className="text-sm text-[#A6A7A8] text-center py-4">No questions in this category.</p>
        )}
      </div>
    </div>
  )
}

type QuestionItem = { question: string; targetClaim: string; rationale?: string; goodAnswer?: string; redFlags?: string }

function EvidenceQuestionCard({ question, index, copiedQuestion, onCopy }: {
  question: QuestionItem; index: number; copiedQuestion: number | null; onCopy: () => void
}) {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div className="bg-[#F7F8F9] rounded-xl p-4 border border-gray-100">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="bg-[#3353E3]/10 text-[#3353E3] text-xs font-medium px-2 py-0.5 rounded-full">
            {question.targetClaim}
          </span>
        </div>
        <button onClick={onCopy}
          className="shrink-0 p-1.5 rounded-lg text-[#A6A7A8] hover:text-[#17181A] hover:bg-white transition-all" title="Copy question">
          {copiedQuestion === index ? <Check size={14} className="text-[#059669]" /> : <Copy size={14} />}
        </button>
      </div>
      <p className="text-sm font-medium text-[#17181A] mt-2 leading-relaxed">{question.question}</p>

      {(question.goodAnswer || question.redFlags) && (
        <Collapsible open={isOpen} onOpenChange={setIsOpen}>
          <CollapsibleTrigger className="mt-2 text-xs text-[#3353E3] hover:underline flex items-center gap-1 cursor-pointer">
            {isOpen ? 'Hide details' : 'Show details'} {isOpen ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
          </CollapsibleTrigger>
          <AnimatedHeight isOpen={isOpen}>
            <div className="pt-2 space-y-2">
              {question.goodAnswer && (
                <div>
                  <p className="text-xs font-semibold text-[#606163] uppercase">What good looks like:</p>
                  <p className="text-xs text-[#606163] mt-1">{question.goodAnswer}</p>
                </div>
              )}
              {question.redFlags && (
                <div>
                  <p className="text-xs font-semibold text-[#606163] uppercase">Red flags:</p>
                  <p className="text-xs text-[#EF4444] mt-1">{question.redFlags}</p>
                </div>
              )}
            </div>
          </AnimatedHeight>
        </Collapsible>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   F — CONSISTENCY FLAGS
   ═══════════════════════════════════════════════════════════════ */

function ConsistencySection({ report }: {
  report: { has_critical_flags?: boolean; overall_credibility?: number; flags?: Array<{ severity?: string; flag_type?: string; description?: string; affected_criteria?: string[] }> }
}) {
  return (
    <div className="bg-[#EF4444]/5 rounded-2xl border border-[#EF4444]/20 p-6">
      <div className="flex items-center gap-2 mb-3">
        <AlertTriangle size={18} className="text-[#EF4444]" />
        <h2 className="text-heading font-semibold text-[#EF4444]">Consistency Flags</h2>
      </div>

      {report.overall_credibility != null && (
        <p className="text-sm text-[#17181A] mb-4">
          Overall credibility score: <span className="font-bold">{Math.round(report.overall_credibility * 100)}%</span>
        </p>
      )}

      <div className="space-y-2">
        {(report.flags || []).map((flag, idx) => {
          const severityColor = flag.severity?.toUpperCase() === 'HIGH'
            ? 'bg-[#EF4444]/10 text-[#EF4444]'
            : 'bg-[#F59E0B]/10 text-[#D97706]'
          const typeLabel = (flag.flag_type || 'unknown').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

          return (
            <div key={idx} className="bg-white rounded-xl p-4 border border-[#EF4444]/10">
              <div className="flex items-center gap-2 mb-1">
                <span className={`text-xs font-medium px-2 py-0.5 rounded ${severityColor}`}>{flag.severity?.toUpperCase()}</span>
                <span className="text-sm font-medium text-[#17181A]">{typeLabel}</span>
              </div>
              {flag.description && <p className="text-sm text-[#606163] mt-1">{flag.description}</p>}
              {flag.affected_criteria && flag.affected_criteria.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-2">
                  {flag.affected_criteria.map((c, i) => (
                    <span key={i} className="bg-[#F7F8F9] text-[#606163] text-xs px-2 py-0.5 rounded">{c}</span>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

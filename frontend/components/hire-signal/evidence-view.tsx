'use client'

import { useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Lightbulb,
  Copy,
  Check,
  ArrowUpRight,
  ArrowRight,
  ArrowDownRight,
  ExternalLink,
  CheckCircle2,
  XCircle,
  HelpCircle,
} from 'lucide-react'

import { RecommendationBadge } from '@/components/hire-signal/recommendation-badge'
import { Collapsible, CollapsibleTrigger } from '@/components/ui/collapsible'
import { AnimatedHeight } from '@/components/hire-signal/animated-height'
import { useToast } from '@/components/hire-signal/toast-provider'
import { toInterviewQuestionTabs } from '@/lib/data'
import type {
  BackendCandidateResult,
  Candidate,
  TechnicalCriterionScore,
  MetaCriterionScore,
  ValidationResult,
  Recommendation,
} from '@/lib/types'

/* ─── helpers ───────────────────────────────────────────────── */

function pctColor(score: number): string {
  if (score >= 70) return 'var(--success)'
  if (score >= 50) return 'var(--warning)'
  return 'var(--destructive)'
}

function statusIndicator(state: string): { dot: string; label: string } {
  const s = state.toUpperCase()
  if (s === 'CONFIRMED') return { dot: 'bg-success', label: 'Found in GitHub' }
  if (s === 'CONTRADICTED') return { dot: 'bg-destructive', label: 'Contradicted by GitHub' }
  if (s === 'NEUTRAL') return { dot: 'bg-muted-foreground', label: 'Not clearly found in resume' }
  if (s === 'UNVERIFIABLE') return { dot: 'bg-muted-foreground', label: 'No GitHub provided' }
  if (s.startsWith('SELF_REPORTED')) return { dot: 'bg-primary', label: 'Found in resume' }
  return { dot: 'bg-muted-foreground', label: 'Weak or indirect match only' }
}

function directionIcon(dir: string | undefined) {
  const d = (dir || '').toLowerCase()
  if (d.includes('upward') || d.includes('toward')) return <ArrowUpRight size={14} className="text-success" />
  if (d.includes('away') || d.includes('downward')) return <ArrowDownRight size={14} className="text-destructive" />
  return <ArrowRight size={14} className="text-muted-foreground" />
}

function riskColor(risk: string | undefined): string {
  const r = (risk || '').toLowerCase()
  if (r === 'well-matched') return 'bg-success/10 text-success'
  if (r === 'overqualified') return 'bg-warning/10 text-warning'
  if (r === 'underqualified') return 'bg-destructive/10 text-destructive'
  return 'bg-background text-muted-foreground'
}

function toScore(val: number | undefined | null): number {
  if (val == null) return 0
  return val <= 1.01 ? Math.round(val * 100) : Math.round(val)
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

  const consistencyReport = (br as Record<string, unknown> | null)?.consistency_report as
    | { has_critical_flags?: boolean; overall_credibility?: number; flags?: Array<{ severity?: string; flag_type?: string; description?: string; affected_criteria?: string[] }> }
    | undefined

  const finalScore = toScore(br?.final_score ?? candidate.score)
  const technicalScore = toScore(br?.technical_score ?? candidate.technical)
  const metaScore = toScore(br?.meta_score ?? candidate.meta)
  const recommendation = br?.recommendation || candidate.recommendation
  const standoutSignals = br?.standout_signals || (candidate.standout ? [candidate.standout] : [])
  const standoutSignal = standoutSignals[0] || null
  const confirmedSkills = candidate.confirmed_skills?.slice(0, 3) || []

  // Build concerns list: explicit concerns + consistency flag descriptions
  const baseConcerns = br?.concerns || (candidate.concern ? [candidate.concern] : [])
  const flagConcerns: Array<{ text: string; severity?: string }> = baseConcerns.map((c) => ({ text: c }))
  if (consistencyReport?.has_critical_flags && consistencyReport.flags) {
    for (const flag of consistencyReport.flags) {
      if (flag.description) {
        flagConcerns.push({ text: flag.description, severity: flag.severity })
      }
    }
  }

  return (
    <div className="max-w-[1200px] mx-auto">
      {/* STICKY VERDICT BAR */}
      <StickyVerdictBar
        score={finalScore}
        recommendation={recommendation}
        confirmedSkills={confirmedSkills}
        standoutSignal={standoutSignal}
        isGithubPath={isGithubPath}
      />

      {/* TWO-COLUMN LAYOUT */}
      <div className="grid grid-cols-1 lg:grid-cols-[60%_40%] gap-6 mt-4">
        {/* Left column */}
        <div className="space-y-6">
          <AIInsightsSection standoutSignals={standoutSignals} concerns={flagConcerns} />
          <InterviewQuestionsSection interviewQuestions={interviewQuestions} />
          <TechnicalCriteriaSection criteria={techCriteria} weight={techWeight} />
          <MetaCriteriaSection criteria={metaCriteria} weight={metaWeight} />
        </div>

        {/* Right sidebar */}
        <div className="lg:sticky lg:top-[120px] lg:self-start space-y-6">
          <ScoreAnatomySection
            finalScore={finalScore}
            technicalScore={technicalScore}
            metaScore={metaScore}
            hrContribution={hrContribution}
            techWeight={techWeight}
            metaWeight={metaWeight}
            hrWeight={hrWeight}
            isGithubPath={isGithubPath}
            scoringNote={br?.scoring_note}
          />
          <GitHubProfileSection
            githubNotProvided={githubNotProvided}
            confirmed={confirmed}
            unverifiable={unverifiable}
            contradicted={contradicted}
            githubSignals={githubSignals}
            languageProfile={languageProfile}
            githubUrl={candidate.github_url || candidate.github || null}
          />
          <HRAssessmentSection
            hrAssessment={hrAssessment}
            hrContribution={hrContribution}
            candidate={candidate}
          />
        </div>
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   STICKY VERDICT BAR
   ═══════════════════════════════════════════════════════════════ */

function StickyVerdictBar({ score, recommendation, confirmedSkills, standoutSignal, isGithubPath }: {
  score: number
  recommendation: Recommendation
  confirmedSkills: string[]
  standoutSignal: string | null
  isGithubPath: boolean
}) {
  const color = pctColor(score)

  return (
    <div className="sticky top-16 z-30 bg-card/95 backdrop-blur border-b border-border -mx-4 px-4">
      <div className="flex items-center gap-4 h-14 max-w-[1200px] mx-auto">
        {/* Score */}
        <span className="text-sm font-semibold shrink-0" style={{ color }}>
          {score}/100
        </span>

        {/* Recommendation */}
        <RecommendationBadge recommendation={recommendation} className="shrink-0" />

        {/* Confirmed skills */}
        {confirmedSkills.length > 0 && (
          <div className="hidden sm:flex items-center gap-1.5 shrink-0">
            {confirmedSkills.map((skill) => (
              <span key={skill} className="bg-background text-muted-foreground text-xs px-2 py-0.5 rounded">
                {skill}
              </span>
            ))}
          </div>
        )}

        {/* Standout signal */}
        {standoutSignal && (
          <p className="text-xs text-muted-foreground truncate min-w-0 flex-1">
            {standoutSignal}
          </p>
        )}

        {/* Scoring path chip */}
        <span className="bg-background text-muted-foreground text-xs px-2 py-0.5 rounded shrink-0">
          {isGithubPath ? 'GitHub + Resume' : 'Resume Only'}
        </span>
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   AI INSIGHTS (Left Column — bottom)
   ═══════════════════════════════════════════════════════════════ */

function AIInsightsSection({ standoutSignals, concerns }: {
  standoutSignals: string[]
  concerns: Array<{ text: string; severity?: string }>
}) {
  const hasStandouts = standoutSignals.length > 0
  const hasConcerns = concerns.length > 0
  if (!hasStandouts && !hasConcerns) return null

  return (
    <div className="bg-card rounded-2xl shadow-card border border-border p-6">
      <h2 className="text-base font-semibold text-foreground mb-4">AI Insights</h2>

      {/* Standout Signals */}
      {hasStandouts && (
        <div className={hasConcerns ? 'mb-6' : ''}>
          <div className="flex items-center gap-2 border-b border-border pb-2 mb-3">
            <Lightbulb size={14} className="text-success" />
            <span className="text-xs font-bold uppercase tracking-widest text-success">
              Standout Signals
            </span>
          </div>
          <div className="space-y-2">
            {standoutSignals.map((signal, idx) => (
              <div key={idx} className="bg-background rounded-xl px-4 py-3">
                <p className="text-sm text-foreground font-medium">{signal}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Concerns */}
      {hasConcerns && (
        <div>
          <div className="flex items-center gap-2 border-b border-border pb-2 mb-3">
            <AlertTriangle size={14} className="text-warning" />
            <span className="text-xs font-bold uppercase tracking-widest text-warning">
              Concerns
            </span>
          </div>
          <div className="space-y-2">
            {concerns.map((concern, idx) => {
              const isHigh = concern.severity?.toUpperCase() === 'HIGH'
              return (
                <div
                  key={idx}
                  className={
                    isHigh
                      ? 'bg-destructive/10 rounded-xl px-4 py-3 border border-destructive/15'
                      : 'bg-warning/10 rounded-xl px-4 py-3 border border-warning/15'
                  }
                >
                  <p className="text-sm text-foreground font-medium">{concern.text}</p>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   SCORE ANATOMY (Right Sidebar)
   ═══════════════════════════════════════════════════════════════ */

function ScoreAnatomySection({ finalScore, technicalScore, metaScore, hrContribution, techWeight, metaWeight, hrWeight, isGithubPath, scoringNote }: {
  finalScore: number
  technicalScore: number
  metaScore: number
  hrContribution: number
  techWeight: number
  metaWeight: number
  hrWeight: number
  isGithubPath: boolean
  scoringNote?: string | null
}) {
  const [showFormula, setShowFormula] = useState(false)
  const color = pctColor(finalScore)

  const techPoints = Math.round((technicalScore / 100) * techWeight)
  const metaPoints = Math.round((metaScore / 100) * metaWeight)
  const hrPoints = hrContribution
  const githubBonusWeight = isGithubPath ? 5 : 0
  const githubBonusPoints = isGithubPath ? Math.max(0, finalScore - techPoints - metaPoints - hrPoints) : 0

  const components = [
    { label: 'Technical', weight: techWeight, points: techPoints, color: 'var(--primary)' },
    { label: 'Meta', weight: metaWeight, points: metaPoints, color: 'var(--accent)' },
    { label: 'HR Factor', weight: hrWeight, points: hrPoints, color: 'var(--warning)' },
    ...(isGithubPath ? [{ label: 'GitHub bonus', weight: githubBonusWeight, points: githubBonusPoints, color: 'var(--success)' }] : []),
  ]

  return (
    <div className="bg-card rounded-2xl shadow-card border border-border p-6">
      <div className="flex items-baseline justify-between mb-1">
        <h2 className="text-base font-semibold text-foreground">Score Anatomy</h2>
        <span className="text-4xl font-bold" style={{ color }}>{finalScore}</span>
      </div>
      <p className="text-xs text-muted-foreground mb-5">
        {isGithubPath ? 'GitHub + Resume path' : 'Resume Only path'}
      </p>

      <div className="space-y-4">
        {components.map((comp) => (
          <div key={comp.label}>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-medium text-muted-foreground">{comp.label}</span>
              <span className="text-xs text-muted-foreground">
                <span className="font-medium text-muted-foreground">{comp.weight}%</span>
                {' '}
                <span className="font-semibold text-foreground">{comp.points}pts</span>
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-background overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: comp.weight > 0 ? `${Math.min(100, (comp.points / comp.weight) * 100)}%` : '0%',
                  backgroundColor: comp.color,
                }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Formula toggle */}
      {scoringNote && (
        <Collapsible open={showFormula} onOpenChange={setShowFormula}>
          <CollapsibleTrigger className="mt-4 text-xs text-primary hover:underline flex items-center gap-1 cursor-pointer">
            {showFormula ? 'Hide calculation' : 'How this score was calculated'}
            {showFormula ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
          </CollapsibleTrigger>
          <AnimatedHeight isOpen={showFormula}>
            <div className="bg-background rounded-lg p-3 mt-2 font-mono text-xs text-muted-foreground whitespace-pre-wrap">
              {scoringNote}
            </div>
          </AnimatedHeight>
        </Collapsible>
      )}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   TECHNICAL CRITERIA (Left Column)
   ═══════════════════════════════════════════════════════════════ */

function TechnicalCriteriaSection({ criteria, weight }: { criteria: TechnicalCriterionScore[]; weight: number }) {
  const scored = criteria.map((c) => ({ ...c, _score: toScore(c.adjusted_score) }))
  const useGroups = scored.length >= 6

  const strong = scored.filter((c) => c._score >= 70)
  const moderate = scored.filter((c) => c._score >= 40 && c._score < 70)
  const weak = scored.filter((c) => c._score < 40)

  return (
    <div className="bg-card rounded-2xl shadow-card border border-border p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-semibold text-foreground">Technical Criteria</h2>
        <span className="text-xs text-muted-foreground">{weight}% of final score</span>
      </div>

      {criteria.length === 0 && (
        <p className="text-sm text-muted-foreground text-center py-6">No technical criteria data available.</p>
      )}

      {useGroups ? (
        <div className="space-y-6">
          {strong.length > 0 && (
            <CriteriaGroup label={`Strong (${strong.length})`} criteria={strong} />
          )}
          {moderate.length > 0 && (
            <CriteriaGroup label={`Moderate (${moderate.length})`} criteria={moderate} />
          )}
          {weak.length > 0 && (
            <CriteriaGroup label={`Weak (${weak.length})`} criteria={weak} />
          )}
        </div>
      ) : (
        <div className="space-y-1">
          {scored.map((criterion, idx) => (
            <TechCriterionCard key={`${criterion.criterion}-${idx}`} criterion={criterion} />
          ))}
        </div>
      )}
    </div>
  )
}

function CriteriaGroup({ label, criteria }: { label: string; criteria: (TechnicalCriterionScore & { _score: number })[] }) {
  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground border-b border-border pb-2 mb-3">
        {label}
      </p>
      <div className="space-y-1">
        {criteria.map((criterion, idx) => (
          <TechCriterionCard key={`${criterion.criterion}-${idx}`} criterion={criterion} />
        ))}
      </div>
    </div>
  )
}

function TechCriterionCard({ criterion }: { criterion: TechnicalCriterionScore & { _score: number } }) {
  const [expanded, setExpanded] = useState(false)
  const score = criterion._score
  const color = pctColor(score)
  const st = statusIndicator(criterion.validation_state || '')

  // Strip wrapping quotes from LLM explanation
  const explanation = criterion.llm_explanation
    ? criterion.llm_explanation.replace(/^["']|["']$/g, '')
    : null

  return (
    <div className="border-b border-border last:border-0 py-4">
      {/* Header: name + score */}
      <div className="flex items-start justify-between gap-4">
        <h3 className="text-base font-semibold text-foreground">{criterion.criterion}</h3>
        <span className="text-lg font-bold shrink-0" style={{ color }}>{score}/100</span>
      </div>

      {/* Score bar */}
      <div className="w-full h-2 rounded-full bg-background overflow-hidden mt-2">
        <div className="h-full rounded-full transition-all" style={{ width: `${score}%`, backgroundColor: color }} />
      </div>

      {/* Status */}
      <div className="flex items-center gap-2 mt-3">
        <span className={`w-2 h-2 rounded-full ${st.dot} shrink-0`} />
        <span className="text-sm text-muted-foreground">{st.label}</span>
      </div>

      {/* Evidence explanation */}
      {explanation && (
        <p className="text-sm text-muted-foreground leading-relaxed mt-2">{explanation}</p>
      )}

      {/* Evidence tags */}
      {criterion.key_evidence && criterion.key_evidence.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-2">
          {criterion.key_evidence.map((ev, i) => (
            <span key={i} className="bg-background text-muted-foreground text-xs px-2 py-0.5 rounded">{ev}</span>
          ))}
        </div>
      )}

      {/* Show technical details toggle */}
      <Collapsible open={expanded} onOpenChange={setExpanded}>
        <CollapsibleTrigger className="mt-2 text-xs text-primary hover:underline flex items-center gap-1 cursor-pointer">
          {expanded ? 'Hide technical details' : 'Show technical details'}
          {expanded ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
        </CollapsibleTrigger>
        <AnimatedHeight isOpen={expanded}>
          <div className="bg-background rounded-lg p-3 mt-2 font-mono text-xs text-muted-foreground space-y-1">
            <p>Scoring internals</p>
            {criterion.base_score != null && <p>Base score: {Math.round(criterion.base_score * 100)}</p>}
            {criterion.depth_multiplier != null && criterion.depth_multiplier !== 1 && (
              <p>Depth multiplier: x{criterion.depth_multiplier.toFixed(2)}</p>
            )}
            {criterion.consistency_penalty != null && Number(criterion.consistency_penalty) > 0 && (
              <p>Consistency penalty: -{Math.round(Number(criterion.consistency_penalty) * 100)}</p>
            )}
            {criterion.quantitative_boost != null && Number(criterion.quantitative_boost) > 0 && (
              <p>Evidence boost: +{Math.round(Number(criterion.quantitative_boost) * 100)}</p>
            )}
            {criterion.evidence && <p>Evidence: {criterion.evidence}</p>}
            {criterion.gap && score < 50 && <p>Gap: {criterion.gap}</p>}
          </div>
        </AnimatedHeight>
      </Collapsible>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   META CRITERIA (Left Column)
   ═══════════════════════════════════════════════════════════════ */

function MetaCriteriaSection({ criteria, weight }: { criteria: MetaCriterionScore[]; weight: number }) {
  if (!criteria.length) return null

  const names = criteria.map((c) => c.criterion).join(' \u00B7 ')

  return (
    <div className="bg-card rounded-2xl shadow-card border border-border p-6">
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-base font-semibold text-foreground">Meta Criteria</h2>
        <span className="text-xs text-muted-foreground">{weight}% of score</span>
      </div>
      <p className="text-xs text-muted-foreground mb-4">{names}</p>

      {criteria.map((item, idx) => {
        const rawScore = typeof item.adjusted_score === 'number' ? item.adjusted_score : (typeof item.score === 'number' ? item.score : 0)
        const score = toScore(rawScore)
        const color = pctColor(score)
        const evidence = (typeof item.evidence === 'string' ? item.evidence : typeof item.reasoning === 'string' ? item.reasoning : '') || 'Assessed from candidate profile.'

        return (
          <div key={`${item.criterion}-${idx}`} className="border-b border-border last:border-0 py-4">
            <div className="flex items-start justify-between gap-4">
              <h3 className="text-sm font-semibold text-foreground">{item.criterion}</h3>
              <span className="text-lg font-bold shrink-0" style={{ color }}>{score}/100</span>
            </div>
            <div className="w-full h-2 rounded-full bg-background overflow-hidden mt-2">
              <div className="h-full rounded-full transition-all" style={{ width: `${score}%`, backgroundColor: color }} />
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed mt-2">{evidence}</p>
          </div>
        )
      })}
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   INTERVIEW QUESTIONS (Left Column)
   ═══════════════════════════════════════════════════════════════ */

type QuestionItem = { question: string; targetClaim: string; rationale?: string; goodAnswer?: string; redFlags?: string }

function InterviewQuestionsSection({ interviewQuestions }: {
  interviewQuestions: { verify: QuestionItem[]; depth: QuestionItem[]; gaps: QuestionItem[] }
}) {
  const { addToast } = useToast()
  const [copied, setCopied] = useState(false)
  const [copiedQ, setCopiedQ] = useState<number | null>(null)

  const all = [...interviewQuestions.verify, ...interviewQuestions.depth, ...interviewQuestions.gaps]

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

  const categories: Array<{ key: string; label: string; items: QuestionItem[]; offset: number }> = [
    { key: 'verification', label: 'Verification', items: interviewQuestions.verify, offset: 0 },
    { key: 'depth', label: 'Depth', items: interviewQuestions.depth, offset: 100 },
    { key: 'gaps', label: 'Gaps', items: interviewQuestions.gaps, offset: 200 },
  ]

  return (
    <div className="bg-card rounded-2xl shadow-card border border-border p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-semibold text-foreground">Interview Questions</h2>
        <button onClick={handleCopyAll}
          className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-background transition-all flex items-center gap-1.5 text-xs">
          {copied ? <Check size={14} className="text-success" /> : <Copy size={14} />}
          {copied ? 'Copied' : `Copy all ${all.length}`}
        </button>
      </div>

      <div className="space-y-6">
        {categories.map((cat) => (
          <div key={cat.key}>
            <div className="flex items-center justify-between border-b border-border pb-2 mb-3">
              <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                {cat.label}
              </span>
              <span className="text-xs text-muted-foreground">{cat.items.length} questions</span>
            </div>
            {cat.items.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-2">No questions in this category.</p>
            ) : (
              <div className="space-y-3">
                {cat.items.map((q, i) => {
                  const globalIdx = cat.offset + i
                  return (
                    <EvidenceQuestionCard
                      key={globalIdx}
                      question={q}
                      index={globalIdx}
                      copiedQuestion={copiedQ}
                      onCopy={() => handleCopyQ(globalIdx, q.question)}
                    />
                  )
                })}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function EvidenceQuestionCard({ question, index, copiedQuestion, onCopy }: {
  question: QuestionItem; index: number; copiedQuestion: number | null; onCopy: () => void
}) {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div className="bg-background rounded-xl p-4 border border-border">
      <div className="flex items-start justify-between gap-2">
        <span className="bg-primary/10 text-primary text-xs font-medium px-2 py-0.5 rounded-full">
          {question.targetClaim}
        </span>
        <button onClick={onCopy}
          className="shrink-0 p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-card transition-all" title="Copy question">
          {copiedQuestion === index ? <Check size={14} className="text-success" /> : <Copy size={14} />}
        </button>
      </div>
      <p className="text-sm font-medium text-foreground mt-2 leading-relaxed">{question.question}</p>

      {(question.goodAnswer || question.redFlags) && (
        <Collapsible open={isOpen} onOpenChange={setIsOpen}>
          <CollapsibleTrigger className="mt-2 text-xs text-primary hover:underline flex items-center gap-1 cursor-pointer">
            {isOpen ? 'Hide details' : 'Show details'} {isOpen ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
          </CollapsibleTrigger>
          <AnimatedHeight isOpen={isOpen}>
            <div className="pt-2 space-y-2">
              {question.goodAnswer && (
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">What good looks like</p>
                  <p className="text-xs text-muted-foreground mt-1">{question.goodAnswer}</p>
                </div>
              )}
              {question.redFlags && (
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Red flags</p>
                  <p className="text-xs text-destructive mt-1">{question.redFlags}</p>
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
   GITHUB PROFILE (Right Sidebar)
   ═══════════════════════════════════════════════════════════════ */

function GitHubProfileSection({ githubNotProvided, confirmed, unverifiable, contradicted, githubSignals, languageProfile, githubUrl }: {
  githubNotProvided: boolean
  confirmed: ValidationResult[]
  unverifiable: ValidationResult[]
  contradicted: ValidationResult[]
  githubSignals: Record<string, unknown>
  languageProfile: Record<string, unknown>
  githubUrl: string | null
}) {
  if (githubNotProvided) {
    return (
      <div className="bg-card rounded-2xl shadow-card border border-border p-6">
        <h2 className="text-base font-semibold text-foreground mb-4">GitHub Profile</h2>
        <div className="text-center py-6">
          <ExternalLink size={28} className="mx-auto text-muted-foreground mb-2" />
          <p className="text-sm text-muted-foreground">No GitHub profile provided</p>
          <p className="text-xs text-muted-foreground mt-1">Scored on resume only</p>
        </div>
      </div>
    )
  }

  // Derive language percentages
  const langEntries = Object.entries(languageProfile)
  const langValues = langEntries.map(([name, val]) => ({
    name,
    value: typeof val === 'number' ? val : Number((val as Record<string, unknown>)?.bytes || (val as Record<string, unknown>)?.repo_count || 0),
  }))
  const langTotal = langValues.reduce((s, l) => s + l.value, 0)
  const langBars = langValues
    .sort((a, b) => b.value - a.value)
    .slice(0, 5)
    .map((l) => ({ name: l.name, pct: langTotal > 0 ? Math.round((l.value / langTotal) * 100) : 0 }))

  const langBarColors = ['var(--primary)', 'var(--accent)', 'var(--success)', 'var(--warning)', 'var(--destructive)']

  const commits = Number(githubSignals['commits_last_90_days'] || 0)
  const repos = Number(githubSignals['original_repos'] || 0)
  const accountAge = String(githubSignals['account_age_years'] || '0')

  return (
    <div className="bg-card rounded-2xl shadow-card border border-border p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-semibold text-foreground">GitHub Profile</h2>
        {githubUrl && (
          <a
            href={githubUrl.startsWith('http') ? githubUrl : `https://github.com/${githubUrl}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-primary hover:underline flex items-center gap-1"
          >
            View <ExternalLink size={12} />
          </a>
        )}
      </div>

      {/* Languages */}
      {langBars.length > 0 && (
        <div className="mb-4">
          <p className="text-xs font-medium text-muted-foreground mb-2">Languages</p>
          <div className="space-y-2">
            {langBars.map((lang, i) => (
              <div key={lang.name} className="flex items-center gap-3">
                <span className="text-xs text-foreground w-20 shrink-0 truncate">{lang.name}</span>
                <div className="flex-1 h-2 rounded-full bg-background overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${lang.pct}%`, backgroundColor: langBarColors[i % langBarColors.length] }}
                  />
                </div>
                <span className="text-xs text-muted-foreground w-8 text-right shrink-0">{lang.pct}%</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Activity */}
      <div className="mb-4">
        <p className="text-xs font-medium text-muted-foreground mb-1">Activity</p>
        <p className="text-sm text-foreground">{commits} commits &middot; last 90 days</p>
        <p className="text-sm text-foreground">{repos} repos &middot; {accountAge}yr account</p>
      </div>

      {/* Validation summary */}
      <div>
        <p className="text-xs font-medium text-muted-foreground mb-2">Validation</p>
        <div className="space-y-1.5">
          {confirmed.length > 0 && (
            <div className="flex items-center gap-2">
              <CheckCircle2 size={14} className="text-success" />
              <span className="text-sm text-foreground">{confirmed.length} confirmed</span>
            </div>
          )}
          {contradicted.length > 0 && (
            <div className="flex items-center gap-2">
              <XCircle size={14} className="text-destructive" />
              <span className="text-sm text-foreground">{contradicted.length} contradicted</span>
            </div>
          )}
          {unverifiable.length > 0 && (
            <div className="flex items-center gap-2">
              <HelpCircle size={14} className="text-muted-foreground" />
              <span className="text-sm text-foreground">{unverifiable.length} unverifiable</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   HR ASSESSMENT (Right Sidebar)
   ═══════════════════════════════════════════════════════════════ */

function HRAssessmentSection({ hrAssessment, hrContribution, candidate }: {
  hrAssessment: Candidate['hr_assessment']
  hrContribution: number
  candidate: Candidate
}) {
  const exp = hrAssessment?.experience
  const edu = hrAssessment?.education
  const traj = hrAssessment?.trajectory
  const loc = hrAssessment?.location

  return (
    <div className="bg-card rounded-2xl shadow-card border border-border p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-semibold text-foreground">HR Assessment</h2>
        {hrContribution > 0 && (
          <span className="bg-success/10 text-success text-xs px-2 py-0.5 rounded-full font-medium">+{hrContribution} pts</span>
        )}
      </div>

      <div className="space-y-4">
        {/* Experience */}
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-1">Experience</p>
          <p className="text-sm font-semibold text-foreground">
            {[
              candidate.years ? `${candidate.years}yr` : null,
              exp?.company_quality ? `${exp.company_quality} companies` : null,
              exp?.seniority_progression ? `${exp.seniority_progression} progression` : null,
              exp?.recent_role_relevance ? `${exp.recent_role_relevance} relevance` : null,
            ].filter(Boolean).join(' \u00B7 ') || 'Not available'}
          </p>
          {exp?.employment_gaps && exp.employment_gaps !== 'none' && (
            <p className="text-xs text-warning mt-0.5">Gaps: {exp.employment_gaps}</p>
          )}
        </div>

        {/* Education */}
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-1">Education</p>
          <p className="text-sm font-semibold text-foreground">
            {edu?.degree || candidate.education || 'Unknown'}
          </p>
          <p className="text-sm text-muted-foreground">
            {[
              edu?.institution,
              edu?.institution_tier,
              edu?.graduation_year,
            ].filter(Boolean).join(' \u00B7 ')}
          </p>
        </div>

        {/* Trajectory */}
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-1">Trajectory</p>
          <div className="flex items-center gap-2">
            {directionIcon(traj?.direction)}
            <span className="text-sm font-semibold text-foreground">
              {traj?.direction?.replace(/-/g, ' ') || 'Lateral'}
            </span>
            {traj?.risk && (
              <span className={`text-xs px-2 py-0.5 rounded ${riskColor(traj.risk)}`}>
                {traj.risk}
              </span>
            )}
          </div>
        </div>

        {/* Location */}
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-1">Location</p>
          <p className="text-sm font-semibold text-foreground">
            {candidate.location || 'Unknown'}
            {loc?.location_flag && loc.location_flag !== 'none' && (
              <span className="text-muted-foreground font-normal"> &middot; {loc.location_flag.replace(/-/g, ' ')}</span>
            )}
          </p>
        </div>
      </div>
    </div>
  )
}

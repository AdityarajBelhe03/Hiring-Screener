'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import {
  ArrowLeft,
  ArrowRight,
  Github,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  AlertTriangle,
  Users,
  Copy,
  Check,
  Flag,
  Calendar,
  Loader2,
  ExternalLink,
  FileText,
  Linkedin,
} from 'lucide-react'

import { Navbar } from '@/components/hire-signal/navbar'
import { SkillBadge } from '@/components/hire-signal/skill-badge'
import { RecommendationBadge } from '@/components/hire-signal/recommendation-badge'
import { ScoreDisplay } from '@/components/hire-signal/score-display'
import { Collapsible, CollapsibleTrigger } from '@/components/ui/collapsible'
import { PageTransition } from '@/components/hire-signal/page-transition'
import { ViewTransition } from '@/components/hire-signal/view-transition'
import { AnimatedHeight } from '@/components/hire-signal/animated-height'
import { EvidenceView } from '@/components/hire-signal/evidence-view'
import { useToast } from '@/components/hire-signal/toast-provider'
import { api } from '@/lib/api'
import { normalizeCandidate, toInterviewQuestionTabs } from '@/lib/data'
import type { BackendCandidateResult, Candidate, InterviewQuestionsStructured, Job } from '@/lib/types'

/* ═══════════════════════════════════════════════════════════════
   HELPER
   ═══════════════════════════════════════════════════════════════ */

function fallbackStructuredQuestions(flat: string[] | undefined): InterviewQuestionsStructured {
  return {
    verification_questions: [],
    depth_questions: [],
    gap_questions: (flat || []).map((question) => ({
      question,
      question_type: 'gap',
      target_claim: 'unspecified',
    })),
  }
}

function renderBold(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, i) =>
    part.startsWith('**') && part.endsWith('**')
      ? <strong key={i}>{part.slice(2, -2)}</strong>
      : part
  )
}

function scoreColor(score: number): string {
  if (score >= 75) return 'text-success'
  if (score >= 55) return 'text-primary'
  if (score >= 35) return 'text-warning'
  return 'text-destructive'
}

type ExperienceRange = { min: number; max: number } | null

function _formatYears(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '')
}

function extractExperienceRangeFromJd(rawJd?: string | null): ExperienceRange {
  const text = String(rawJd || '').toLowerCase()
  if (!text.trim()) return null

  // Prefer explicit ranges like "1-3 years" / "1 to 3 yrs"
  const rangeMatch = text.match(
    /(\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?)\s*(?:\+)?\s*(?:years?|yrs?)/
  )
  if (rangeMatch) {
    const min = Number(rangeMatch[1])
    const max = Number(rangeMatch[2])
    if (!Number.isNaN(min) && !Number.isNaN(max)) {
      return { min: Math.min(min, max), max: Math.max(min, max) }
    }
  }

  // Fallback for forms like "minimum 5 years" / "5+ years"
  const floorMatch = text.match(
    /(?:at\s+least|min(?:imum)?(?:\s+of)?|over|more\s+than)?\s*(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)/
  )
  if (floorMatch) {
    const min = Number(floorMatch[1])
    if (!Number.isNaN(min)) return { min, max: min + 99 }
  }

  return null
}

function sanitizeHireRecommendationPoints(
  points: string[] | undefined,
  candidateYears: number,
  range: ExperienceRange
): string[] {
  const source = (points || []).map((p) => String(p || '').trim()).filter(Boolean)
  if (source.length === 0) return []

  const cleaned: string[] = []
  for (const point of source) {
    const plain = point.replace(/^[✓✗]\s*/, '')
    const mentionsJdYears =
      /(?:jd|job|role)\s+requires?/i.test(plain) && /(year|yr)/i.test(plain)

    if (mentionsJdYears && range) {
      const tolerance = 0.5
      const aligned =
        candidateYears >= range.min - tolerance && candidateYears <= range.max + tolerance

      if (range.max >= range.min + 90) {
        cleaned.push(
          aligned
            ? `✓ Experience aligns with role baseline (minimum ${_formatYears(range.min)} years).`
            : `✗ Role baseline is minimum ${_formatYears(range.min)} years; profile indicates ${_formatYears(candidateYears)} years.`
        )
      } else {
        cleaned.push(
          aligned
            ? `✓ Experience aligns with role target (${_formatYears(range.min)}-${_formatYears(range.max)} years).`
            : `✗ Role target is ${_formatYears(range.min)}-${_formatYears(range.max)} years; profile indicates ${_formatYears(candidateYears)} years.`
        )
      }
      continue
    }

    cleaned.push(point)
  }

  // Deduplicate after replacement while preserving order.
  return Array.from(new Set(cleaned))
}

/* ═══════════════════════════════════════════════════════════════
   MAIN PAGE
   ═══════════════════════════════════════════════════════════════ */

export default function CandidateDetailPage() {
  const params = useParams()
  const jobId = params.id as string
  const candId = params.candId as string
  const { addToast } = useToast()

  const [view, setView] = useState<'decision' | 'evidence' | 'resume'>('decision')
  const [candidate, setCandidate] = useState<Candidate | null>(null)
  const [backendResult, setBackendResult] = useState<BackendCandidateResult | null>(null)
  const [job, setJob] = useState<Job | null>(null)
  const [allCandidates, setAllCandidates] = useState<Candidate[]>([])
  const [loading, setLoading] = useState(true)

  const [isFlagged, setIsFlagged] = useState(false)
  const [isShortlisting, setIsShortlisting] = useState(false)
  const [isShortlisted, setIsShortlisted] = useState(false)

  useEffect(() => {
    Promise.all([api.getJob(jobId), api.getCandidate(jobId, candId), api.listCandidates(jobId)])
      .then(([jobData, candidateData, listData]) => {
        setJob(jobData)
        const normalized = normalizeCandidate(candidateData)
        setCandidate(normalized)
        setBackendResult(candidateData.candidate_result || null)
        setAllCandidates(listData.map(normalizeCandidate))
        setIsShortlisted(normalized.status === 'shortlisted')
      })
      .catch((e) => addToast('error', e instanceof Error ? e.message : 'Failed to load candidate'))
      .finally(() => setLoading(false))
  }, [addToast, candId, jobId])

  const currentIndex = allCandidates.findIndex((c) => c.id === candId)
  const nextCandidate = currentIndex < allCandidates.length - 1 ? allCandidates[currentIndex + 1] : null

  const handleShortlist = async () => {
    setIsShortlisting(true)
    try {
      await api.shortlistCandidate(jobId, candId)
      setIsShortlisted(true)
      addToast('success', 'Added to shortlist')
    } catch {
      addToast('error', 'Failed to shortlist candidate')
    } finally {
      setIsShortlisting(false)
    }
  }

  const handleSkip = async () => {
    if (!window.confirm('Skip this candidate?')) return
    try {
      await api.skipCandidate(jobId, candId)
      addToast('warning', 'Candidate skipped')
    } catch {
      addToast('error', 'Failed to skip candidate')
    }
  }

  const handleFlag = () => {
    setIsFlagged(!isFlagged)
    addToast('info', isFlagged ? 'Flag removed' : 'Flagged for review')
  }

  /* ── states ────────────────────────────────────────────────── */
  if (loading) return <PageSkeleton />
  if (!candidate) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="bg-card rounded-2xl p-12 text-center shadow-card border border-border">
          <p className="text-heading font-semibold text-foreground">Candidate not found</p>
          <Link href={`/jobs/${jobId}/pipeline`} className="mt-4 inline-block text-sm text-primary hover:underline">← Back to Pipeline</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <PageTransition>
        <main className="pt-16">
          {/* ── STICKY HEADER ────────────────────────────────── */}
          <div className="sticky top-16 z-40 bg-card border-b border-border shadow-sm">
            <div className="max-w-[1280px] mx-auto px-6 py-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Link href={`/jobs/${jobId}/pipeline`} className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-background transition-all">
                    <ArrowLeft size={18} />
                  </Link>
                  <span className="text-lg font-semibold text-foreground">{candidate.name}</span>
                  <RecommendationBadge recommendation={candidate.recommendation} />
                  <span className={`text-sm font-bold ${scoreColor(candidate.score)}`}>{candidate.score}/100</span>
                  {isFlagged && (
                    <span className="px-2 py-0.5 text-xs font-medium rounded bg-warning/10 text-warning flex items-center gap-1">
                      <Flag size={10} /> Flagged
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {nextCandidate && (
                    <Link href={`/jobs/${jobId}/candidates/${nextCandidate.id}`}
                      className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-background transition-all text-sm flex items-center gap-1">
                      Next <ArrowRight size={14} />
                    </Link>
                  )}
                  <span className="w-px h-6 bg-border" />
                  <Link href={`/jobs/${jobId}/candidates/${candId}/feedback`}
                    className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-background transition-all text-sm hidden sm:flex items-center gap-1.5">
                    <Calendar size={14} />
                    <span className="hidden md:inline">Post-Interview Feedback</span>
                  </Link>
                  <button onClick={handleFlag}
                    className={`p-2 rounded-lg transition-all ${isFlagged ? 'text-warning bg-warning/10' : 'text-muted-foreground hover:text-foreground hover:bg-background'}`}>
                    <Flag size={14} />
                  </button>
                  <span className="w-px h-6 bg-border" />
                  <button className="hidden sm:inline-flex items-center gap-1.5 border border-primary text-primary hover:bg-primary/5 px-4 py-2 rounded-lg font-medium text-sm transition-all">
                    <Calendar size={14} /> Schedule Interview
                  </button>
                  {isShortlisted ? (
                    <span className="inline-flex items-center gap-1 bg-success/10 text-success px-4 py-2 rounded-lg text-sm font-medium">
                      <Check size={14} /> Shortlisted
                    </span>
                  ) : (
                    <button onClick={handleShortlist} disabled={isShortlisting}
                      className="bg-primary text-white hover:bg-primary/90 active:scale-[0.98] px-4 py-2 rounded-lg font-medium text-sm transition-all disabled:opacity-50">
                      {isShortlisting ? <Loader2 className="size-4 animate-spin" /> : 'Shortlist'}
                    </button>
                  )}
                  <button onClick={handleSkip}
                    className="text-destructive hover:bg-destructive/10 px-3 py-2 rounded-lg text-sm font-medium transition-all hidden sm:block">
                    Skip
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* ── LAYER TOGGLE ─────────────────────────────────── */}
          <div className="bg-card border-b border-border py-2">
            <div className="max-w-[1280px] mx-auto px-6 flex gap-6">
              <button
                onClick={() => setView('decision')}
                className={`pb-2 text-sm font-medium transition-all border-b-2 ${view === 'decision' ? 'text-primary border-primary font-semibold' : 'text-muted-foreground border-transparent hover:text-foreground'}`}
              >
                Decision View
              </button>
              <button
                onClick={() => setView('evidence')}
                className={`pb-2 text-sm font-medium transition-all border-b-2 ${view === 'evidence' ? 'text-primary border-primary font-semibold' : 'text-muted-foreground border-transparent hover:text-foreground'}`}
              >
                Full Breakdown
              </button>
              <button
                onClick={() => setView('resume')}
                className={`pb-2 text-sm font-medium transition-all border-b-2 ${view === 'resume' ? 'text-primary border-primary font-semibold' : 'text-muted-foreground border-transparent hover:text-foreground'}`}
              >
                Resume
              </button>
            </div>
          </div>

          {/* ── MAIN CONTENT ─────────────────────────────────── */}
          <div className="bg-background pt-4 pb-16">
            <div className="max-w-[1280px] mx-auto px-6">
              <ViewTransition viewKey={view}>
                {view === 'decision' ? (
                  <DecisionView candidate={candidate} backendResult={backendResult} setView={setView} jobId={jobId} job={job} />
                ) : view === 'evidence' ? (
                  <EvidenceView
                    candidate={candidate}
                    backendResult={backendResult}
                  />
                ) : (
                  <ResumeView resumeUrl={candidate.resume_url} candidateName={candidate.name} />
                )}
              </ViewTransition>
            </div>
          </div>
        </main>
      </PageTransition>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   DECISION VIEW
   ═══════════════════════════════════════════════════════════════ */

function DecisionView({ candidate, backendResult, setView, jobId, job }: {
  candidate: Candidate
  backendResult: BackendCandidateResult | null
  setView: (v: 'decision' | 'evidence') => void
  jobId: string
  job?: Job | null
}) {
  const { addToast } = useToast()
  const [copied, setCopied] = useState(false)
  const [copiedQuestion, setCopiedQuestion] = useState<number | null>(null)
  const [showFormula, setShowFormula] = useState(false)

  const br = backendResult
  const standoutSignals = br?.standout_signals || (candidate.standout ? [candidate.standout] : [])
  const concerns = br?.concerns || (candidate.concern ? [candidate.concern] : [])
  const poolContext = br?.pool_context || candidate.pool_context || ''

  const structuredQuestions =
    candidate.interview_questions_structured ||
    fallbackStructuredQuestions(candidate.interview_questions)
  const interviewQuestions = toInterviewQuestionTabs(structuredQuestions)
  const upfrontQuestions = [
    ...interviewQuestions.verify,
    ...interviewQuestions.depth,
    ...interviewQuestions.gaps,
  ].slice(0, 3)

  const scoringPath = br?.scoring_path === 'github_and_text' ? 'github_and_text' : 'text_only'
  const isGithubPath = scoringPath === 'github_and_text'
  const techWeight = isGithubPath ? 45 : 40
  const metaWeight = isGithubPath ? 30 : 35
  const hrWeight = isGithubPath ? 20 : 25

  const hrModifier = typeof candidate.hr_modifier === 'number' ? candidate.hr_modifier : 1.0
  const hrComponent = Math.max(0, Math.min(1, (hrModifier - 0.80) / 0.35))

  const githubSignals = (candidate.github_signals || {}) as Record<string, unknown>
  const commits90 = Number(githubSignals['commits_last_90_days'] || 0)
  const originalRepos = Number(githubSignals['original_repos'] || 0)
  const githubBonus = isGithubPath ? (commits90 > 10 ? 0.05 : originalRepos >= 3 ? 0.03 : 0.01) : 0
  const githubBonusPct = Math.round(githubBonus * 100)

  const recColor = candidate.recommendation === 'Prioritise' ? 'text-success' : candidate.recommendation === 'Consider' ? 'text-warning' : 'text-destructive'
  const experienceRange = extractExperienceRangeFromJd(job?.raw_jd ?? '')
  const safeHireRecommendationPoints = sanitizeHireRecommendationPoints(
    candidate.hire_recommendation_points,
    Number(candidate.years || 0),
    experienceRange
  )

  const handleCopyAll = () => {
    const all = [...interviewQuestions.verify, ...interviewQuestions.depth, ...interviewQuestions.gaps].map((q) => q.question).join('\n\n')
    navigator.clipboard.writeText(all)
    setCopied(true)
    addToast('success', 'Questions copied to clipboard')
    setTimeout(() => setCopied(false), 2000)
  }

  const handleCopyQuestion = (idx: number, text: string) => {
    navigator.clipboard.writeText(text)
    setCopiedQuestion(idx)
    addToast('success', 'Question copied')
    setTimeout(() => setCopiedQuestion(null), 2000)
  }

  const initials = candidate.name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()

  return (
    <div className="grid lg:grid-cols-[1fr_380px] gap-6">
      {/* ── LEFT COLUMN ─────────────────────────────────── */}
      <div className="space-y-4">
        {/* A. VERDICT CARD */}
        <div className="bg-card rounded-2xl shadow-card border border-border p-6">
          <div className="flex items-center gap-3 mb-3">
            <span className={`text-2xl font-bold ${recColor}`}>{candidate.recommendation}</span>
            <RecommendationBadge recommendation={candidate.recommendation} />
          </div>

          {/* Tier-aware primary reason — tells the hiring manager WHY upfront */}
          {candidate.recommendation === 'Probe Before Deciding' && concerns[0] && (
            <div className="mb-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-destructive mb-1">Key concern</p>
              <p className="text-base text-foreground font-medium">{concerns[0]}</p>
            </div>
          )}
          {candidate.recommendation === 'Consider' && (
            <div className="mb-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-warning mb-1">Why consider</p>
              <p className="text-base text-foreground font-medium">{standoutSignals[0] || poolContext}</p>
            </div>
          )}
          {candidate.recommendation === 'Prioritise' && standoutSignals[0] && (
            <div className="mb-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-success mb-1">Top signal</p>
              <p className="text-base text-foreground font-medium">{standoutSignals[0]}</p>
            </div>
          )}


          {(safeHireRecommendationPoints.length ?? 0) > 0 && (
            <div className="mt-4 pt-4 border-t border-border">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">
                Fit for this role
              </p>
              <ul className="space-y-2">
                {safeHireRecommendationPoints.map((point, i) => {
                  const isPositive = point.startsWith('✓')
                  return (
                    <li key={i} className="flex items-start gap-2">
                      <span className={`text-sm font-bold shrink-0 mt-0.5 ${
                        isPositive ? 'text-success' : 'text-destructive'
                      }`}>
                        {isPositive ? '✓' : '✗'}
                      </span>
                      <span className="text-sm text-foreground leading-relaxed">
                        {renderBold(point.replace(/^[✓✗]\s*/, ''))}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>

        {/* B. THREE SIGNAL PILLS */}
        <div className="grid md:grid-cols-3 gap-3">
          <div className="border-l-4 border-success bg-card rounded-xl shadow-card p-4">
            <div className="flex items-center gap-2 mb-1">
              <Lightbulb size={16} className="text-success" />
              <span className="text-xs uppercase font-semibold text-success">Standout Signal</span>
            </div>
            <p className="text-sm text-foreground">{standoutSignals[1] || standoutSignals[0] || 'No standout signals'}</p>
          </div>
          <div className="border-l-4 border-warning bg-card rounded-xl shadow-card p-4">
            <div className="flex items-center gap-2 mb-1">
              <AlertTriangle size={16} className="text-warning" />
              <span className="text-xs uppercase font-semibold text-warning">Key Concern</span>
            </div>
            <p className="text-sm text-foreground">{concerns[0] || 'No concerns flagged'}</p>
          </div>
          <div className="border-l-4 border-primary bg-card rounded-xl shadow-card p-4">
            <div className="flex items-center gap-2 mb-1">
              <Users size={16} className="text-primary" />
              <span className="text-xs uppercase font-semibold text-primary">Pool Context</span>
            </div>
            <p className="text-sm text-foreground leading-relaxed mt-2">{poolContext || 'No pool context available'}</p>
          </div>
        </div>

        {/* C. INTERVIEW QUESTIONS CARD */}
        <div className="bg-card rounded-2xl shadow-card border border-border p-6">
          <div className="flex items-center justify-between mb-1">
            <h2 className="text-heading font-semibold text-foreground">Interview Questions</h2>
            <button onClick={handleCopyAll}
              className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-background transition-all flex items-center gap-1.5 text-xs">
              {copied ? <Check size={14} className="text-success" /> : <Copy size={14} />}
              {copied ? 'Copied' : 'Copy All'}
            </button>
          </div>
          <p className="text-sm text-muted-foreground mb-4">Start with these verification questions</p>

          <div className="space-y-3">
            {upfrontQuestions.map((q, i) => (
              <QuestionCard key={i} question={q} index={i} copiedQuestion={copiedQuestion}
                onCopy={() => handleCopyQuestion(i, q.question)} />
            ))}
            {upfrontQuestions.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-4">No interview questions generated.</p>
            )}
          </div>

          <button onClick={() => setView('evidence')}
            className="mt-4 text-sm text-primary hover:underline cursor-pointer flex items-center gap-1">
            See all questions in Full Breakdown <ArrowRight size={14} />
          </button>
        </div>
      </div>

      {/* ── RIGHT COLUMN ────────────────────────────────── */}
      <div className="space-y-4">
        {/* D. SCORE BREAKDOWN CARD */}
        <div className="bg-card rounded-2xl shadow-card border border-border p-6">
          <div className="flex items-center justify-between mb-4">
            <span className="text-base font-semibold text-foreground">Score Breakdown</span>
            <span className="text-xs bg-background text-muted-foreground px-2 py-1 rounded-full">
              {isGithubPath ? 'GitHub + Resume' : 'Resume Only'}
            </span>
          </div>

          <div className="flex flex-col items-center mb-4">
            <ScoreDisplay score={candidate.score} size="lg" />
            <span className="text-xs text-muted-foreground uppercase tracking-wide mt-2">Final Score</span>
          </div>

          {/* Score components */}
          <div className="space-y-3 mt-4">
            <ScoreComponentRow label="Technical" weight={`${techWeight}%`} value={candidate.technical} color="var(--primary)" />
            <ScoreComponentRow label="Meta" weight={`${metaWeight}%`} value={candidate.meta} color="var(--secondary)" />
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground w-20">HR Factor</span>
              <span className="text-xs text-muted-foreground">{hrWeight}%</span>
              <span className="text-xs bg-background text-muted-foreground px-1.5 py-0.5 rounded">
                {(hrModifier || 1.0).toFixed(2)} → {Math.round(hrComponent * 100)}%
              </span>
              <div className="flex-1 h-1.5 rounded-full bg-background overflow-hidden">
                <div className="h-full bg-success rounded-full transition-all" style={{ width: `${Math.round(hrComponent * 100)}%` }} />
              </div>
              <span className="text-sm font-semibold text-foreground">{Math.round(hrComponent * 100)}%</span>
            </div>
            {isGithubPath && (
              <ScoreComponentRow label="GitHub" weight="5%" value={githubBonusPct} color="var(--warning)" />
            )}
          </div>

          {/* Expandable formula */}
          <Collapsible open={showFormula} onOpenChange={setShowFormula}>
            <CollapsibleTrigger className="mt-4 text-xs text-primary hover:underline flex items-center gap-1 cursor-pointer">
              How this score was calculated {showFormula ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </CollapsibleTrigger>
            <AnimatedHeight isOpen={showFormula}>
              <div className="text-xs text-muted-foreground bg-background rounded-lg p-3 mt-3 leading-relaxed">
                Technical ({techWeight}%) × validation multipliers + Meta ({metaWeight}%) from work history + HR modifier ({hrWeight}%){isGithubPath ? ' + GitHub activity (5%)' : ''}
              </div>
            </AnimatedHeight>
          </Collapsible>
        </div>

        {/* E. CANDIDATE SUMMARY CARD */}
        <div className="bg-card rounded-2xl shadow-card border border-border p-6">
          {/* Avatar row */}
          <div className="flex items-center gap-3 mb-4">
            <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
              <span className="text-lg font-bold text-primary">{initials}</span>
            </div>
            <div>
              <p className="text-base font-semibold text-foreground">{candidate.name}</p>
              <p className="text-sm text-muted-foreground">{candidate.title} · {candidate.company}</p>
            </div>
          </div>

          {/* Details grid */}
          <div className="grid grid-cols-2 gap-3 mt-4">
            <div>
              <p className="text-xs uppercase text-muted-foreground font-semibold">Experience</p>
              <p className="text-sm font-medium text-foreground">{candidate.years} years</p>
            </div>
            <div>
              <p className="text-xs uppercase text-muted-foreground font-semibold">Location</p>
              <p className="text-sm font-medium text-foreground">{candidate.location || 'Unknown'}</p>
            </div>
            <div>
              <p className="text-xs uppercase text-muted-foreground font-semibold">Education</p>
              <p className="text-sm font-medium text-foreground leading-tight">{candidate.education || 'Not provided'}</p>
            </div>
            <div>
              <p className="text-xs uppercase text-muted-foreground font-semibold">GitHub</p>
              {candidate.github_url ? (
                <a href={candidate.github_url} target="_blank" rel="noopener noreferrer"
                  className="text-sm font-medium text-primary hover:underline flex items-center gap-1">
                  <Github size={12} /> Profile <ExternalLink size={10} />
                </a>
              ) : (
                <p className="text-sm text-muted-foreground">Not provided</p>
              )}
            </div>
            <div>
              <p className="text-xs uppercase text-muted-foreground font-semibold">LinkedIn</p>
              {candidate.linkedin_url ? (
                <a href={candidate.linkedin_url} target="_blank" rel="noopener noreferrer"
                  className="text-sm font-medium text-primary hover:underline flex items-center gap-1">
                  <Linkedin size={12} /> Profile <ExternalLink size={10} />
                </a>
              ) : (
                <p className="text-sm text-muted-foreground">Not provided</p>
              )}
            </div>
            <div className="col-span-2">
              <p className="text-xs uppercase text-muted-foreground font-semibold">Scoring Path</p>
              <p className="text-sm font-medium text-foreground">{isGithubPath ? 'GitHub + Resume' : 'Resume Only'}</p>
            </div>
          </div>

          {/* Confirmed Skills */}
          {candidate.confirmed_skills.length > 0 && (
            <div className="mt-4">
              <p className="text-xs uppercase text-muted-foreground font-semibold mb-2">Confirmed Skills</p>
              <div className="flex flex-wrap gap-1.5">
                {candidate.confirmed_skills.slice(0, 6).map((s) => (
                  <SkillBadge key={s} skill={s} status="CONFIRMED" />
                ))}
              </div>
            </div>
          )}

          {/* Contradicted Claims */}
          {candidate.gap_skills.length > 0 && (
            <div className="mt-3">
              <p className="text-xs uppercase text-destructive font-semibold mb-2">Contradicted Claims</p>
              <div className="flex flex-wrap gap-1.5">
                {candidate.gap_skills.map((s) => (
                  <SkillBadge key={s} skill={s} status="UNVERIFIED" />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   SCORE COMPONENT ROW
   ═══════════════════════════════════════════════════════════════ */

function ScoreComponentRow({ label, weight, value, color }: {
  label: string; weight: string; value: number; color: string
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-sm text-muted-foreground w-20">{label}</span>
      <span className="text-xs text-muted-foreground">{weight}</span>
      <div className="flex-1 h-1.5 rounded-full bg-background overflow-hidden">
        <div className="h-full rounded-full transition-all" style={{ width: `${value}%`, backgroundColor: color }} />
      </div>
      <span className="text-sm font-semibold text-foreground">{value}%</span>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   QUESTION CARD
   ═══════════════════════════════════════════════════════════════ */

function QuestionCard({ question, index, copiedQuestion, onCopy }: {
  question: { question: string; targetClaim: string; rationale?: string; goodAnswer?: string; redFlags?: string }
  index: number; copiedQuestion: number | null; onCopy: () => void
}) {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div className="bg-background rounded-xl p-4 border border-border">
      <div className="flex items-start justify-between gap-2">
        <span className="bg-primary/10 text-primary text-xs font-medium px-2 py-1 rounded-lg">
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
                  <p className="text-xs font-semibold text-muted-foreground uppercase">What good looks like:</p>
                  <p className="text-xs text-muted-foreground mt-1">{question.goodAnswer}</p>
                </div>
              )}
              {question.redFlags && (
                <div>
                  <p className="text-xs font-semibold text-muted-foreground uppercase">Red flags:</p>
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
   RESUME VIEW
   ═══════════════════════════════════════════════════════════════ */

function ResumeView({
  resumeUrl,
  candidateName,
}: {
  resumeUrl: string | null | undefined
  candidateName: string
}) {
  if (!resumeUrl) {
    return (
      <div className="flex flex-col items-center justify-center py-24 bg-card rounded-2xl border border-border shadow-card">
        <div className="w-16 h-16 bg-muted rounded-2xl flex items-center justify-center mb-4">
          <FileText size={28} className="text-muted-foreground" />
        </div>
        <p className="text-base font-semibold text-foreground mb-1">
          No resume available
        </p>
        <p className="text-sm text-muted-foreground">
          This candidate's PDF was not stored during upload
        </p>
      </div>
    )
  }

  return (
    <div className="bg-card rounded-2xl border border-border shadow-card overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-border">
        <div>
          <p className="text-base font-semibold text-foreground">
            {candidateName}
          </p>
          <p className="text-xs text-muted-foreground">Original resume</p>
        </div>
        <a
          href={resumeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          <ExternalLink size={14} />
          Open in new tab
        </a>
      </div>

      {/* PDF iframe */}
      <div className="w-full" style={{ height: 'calc(100vh - 280px)' }}>
        <iframe
          src={`${resumeUrl}#toolbar=0&navpanes=0`}
          className="w-full h-full border-0"
          title={`${candidateName} resume`}
        />
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   PAGE SKELETON
   ═══════════════════════════════════════════════════════════════ */

function PageSkeleton() {
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="pt-16">
        {/* Header skeleton */}
        <div className="bg-card border-b border-border shadow-sm">
          <div className="max-w-[1280px] mx-auto px-6 py-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-background rounded-lg animate-pulse" />
                <div className="h-6 w-40 bg-background rounded animate-pulse" />
                <div className="h-5 w-20 bg-background rounded animate-pulse" />
              </div>
              <div className="flex items-center gap-2">
                <div className="h-9 w-24 bg-background rounded-lg animate-pulse" />
                <div className="h-9 w-24 bg-background rounded-lg animate-pulse" />
              </div>
            </div>
          </div>
        </div>
        {/* Tab skeleton */}
        <div className="bg-card border-b border-border py-2">
          <div className="max-w-[1280px] mx-auto px-6 flex gap-6">
            <div className="h-5 w-24 bg-background rounded animate-pulse" />
            <div className="h-5 w-24 bg-background rounded animate-pulse" />
          </div>
        </div>
        {/* Content skeleton */}
        <div className="max-w-[1280px] mx-auto px-6 py-6">
          <div className="grid lg:grid-cols-[1fr_380px] gap-6">
            <div className="space-y-4">
              <div className="bg-card rounded-2xl shadow-card border border-border p-6 animate-pulse">
                <div className="h-8 w-48 bg-background rounded mb-3" />
                <div className="h-4 w-full bg-background rounded mb-2" />
                <div className="h-4 w-3/4 bg-background rounded" />
              </div>
              <div className="grid md:grid-cols-3 gap-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="bg-card rounded-xl shadow-card p-4 animate-pulse">
                    <div className="h-4 w-20 bg-background rounded mb-2" />
                    <div className="h-3 w-full bg-background rounded" />
                  </div>
                ))}
              </div>
              <div className="bg-card rounded-2xl shadow-card border border-border p-6 animate-pulse">
                <div className="h-6 w-40 bg-background rounded mb-4" />
                {[1, 2, 3].map((i) => (
                  <div key={i} className="bg-background rounded-xl p-4 mb-3">
                    <div className="h-4 w-24 bg-card rounded mb-2" />
                    <div className="h-3 w-full bg-card rounded" />
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-4">
              <div className="bg-card rounded-2xl shadow-card border border-border p-6 animate-pulse">
                <div className="h-6 w-32 bg-background rounded mb-4" />
                <div className="flex justify-center"><div className="w-24 h-24 bg-background rounded-full" /></div>
                <div className="mt-4 space-y-3">
                  {[1, 2, 3, 4].map((i) => (<div key={i} className="h-3 w-full bg-background rounded" />))}
                </div>
              </div>
              <div className="bg-card rounded-2xl shadow-card border border-border p-6 animate-pulse">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-12 h-12 bg-background rounded-full" />
                  <div>
                    <div className="h-5 w-32 bg-background rounded mb-1" />
                    <div className="h-4 w-24 bg-background rounded" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 mt-4">
                  {[1, 2, 3, 4].map((i) => (
                    <div key={i}><div className="h-3 w-16 bg-background rounded mb-1" /><div className="h-4 w-20 bg-background rounded" /></div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}

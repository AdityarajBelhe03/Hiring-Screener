'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import {
  ArrowLeft,
  ArrowRight,
  Github,
  MapPin,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  AlertTriangle,
  Copy,
  Check,
  Flag,
  Calendar,
  Loader2,
} from 'lucide-react'

import { Navbar } from '@/components/hire-signal/navbar'
import { SkillBadge } from '@/components/hire-signal/skill-badge'
import { RecommendationBadge } from '@/components/hire-signal/recommendation-badge'
import { ScoreDisplay } from '@/components/hire-signal/score-display'
import { AnimatedNumber } from '@/components/hire-signal/animated-number'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useToast } from '@/components/hire-signal/toast-provider'
import { api } from '@/lib/api'
import { normalizeCandidate, toInterviewQuestionTabs } from '@/lib/data'
import type { Candidate, InterviewQuestionsStructured, Job, MetaCriterionScore, TechnicalCriterionScore } from '@/lib/types'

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

export default function CandidateDetailPage() {
  const params = useParams()
  const jobId = params.id as string
  const candId = params.candId as string
  const { addToast } = useToast()

  const [job, setJob] = useState<Job | null>(null)
  const [candidate, setCandidate] = useState<Candidate | null>(null)
  const [allCandidates, setAllCandidates] = useState<Candidate[]>([])
  const [loading, setLoading] = useState(true)

  const [showFormula, setShowFormula] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copiedQuestion, setCopiedQuestion] = useState<number | null>(null)
  const [isInterviewScheduled, setIsInterviewScheduled] = useState(false)
  const [isFlagged, setIsFlagged] = useState(false)
  const [isShortlisting, setIsShortlisting] = useState(false)
  const [isShortlisted, setIsShortlisted] = useState(false)

  useEffect(() => {
    Promise.all([api.getJob(jobId), api.getCandidate(jobId, candId), api.listCandidates(jobId)])
      .then(([jobData, candidateData, listData]) => {
        setJob(jobData)
        setCandidate(normalizeCandidate(candidateData))
        setAllCandidates(listData.map(normalizeCandidate))
      })
      .catch((e) => addToast('error', e instanceof Error ? e.message : 'Failed to load candidate'))
      .finally(() => setLoading(false))
  }, [addToast, candId, jobId])

  const technicalCriteria = useMemo(
    () =>
      (
        candidate?.technical_criteria ||
        candidate?.candidate_result?.technical_criteria ||
        []
      ).filter((criterion) => (criterion?.criterion_type || 'technical') === 'technical'),
    [candidate]
  )
  const scoringPath = candidate?.candidate_result?.scoring_path === 'github_and_text' ? 'github_and_text' : 'text_only'

  const validationStates = candidate?.validation_states || candidate?.candidate_result?.validation_states || []
  const githubConfirmed = validationStates
    .filter((item) => item.state === 'CONFIRMED')
    .map((item) => ({ skill: item.claim, source: 'GitHub', confidence: item.multiplier }))
  const githubUnverifiable = validationStates
    .filter((item) => item.state === 'UNVERIFIABLE')
    .map((item) => item.claim)

  const githubSignals = (candidate?.github_signals || {}) as Record<string, unknown>
  const languageProfile = (githubSignals['language_profile'] as Record<string, unknown> | undefined) || {}
  const githubNotProvided =
    candidate?.github_enrichment_status === 'not_provided' ||
    candidate?.enrichment_status === 'not_provided' ||
    candidate?.candidate_result?.github_extraction_status === 'not_in_resume'

  const structuredQuestions =
    candidate?.interview_questions_structured ||
    fallbackStructuredQuestions(candidate?.interview_questions)
  const interviewQuestions = toInterviewQuestionTabs(structuredQuestions)

  if (loading) {
    return (
      <div className="min-h-screen bg-background dark flex items-center justify-center text-muted-foreground">
        Loading candidate profile...
      </div>
    )
  }

  if (!candidate || !job) {
    return <div className="min-h-screen bg-background dark flex items-center justify-center text-foreground">Not found</div>
  }

  const currentIndex = allCandidates.findIndex((c) => c.id === candId)
  const prevCandidate = currentIndex > 0 ? allCandidates[currentIndex - 1] : null
  const nextCandidate = currentIndex < allCandidates.length - 1 ? allCandidates[currentIndex + 1] : null

  // Path-dependent weights matching the backend
  const isGithubPath = scoringPath === 'github_and_text'
  const techWeight = isGithubPath ? 45 : 40
  const metaWeight = isGithubPath ? 30 : 35
  const hrWeight   = isGithubPath ? 20 : 25

  // Normalize HR modifier the same way the backend does: (modifier - 0.80) / 0.35, clamped 0–1
  const hrModifier  = typeof candidate.hr_modifier === 'number' ? candidate.hr_modifier : 1.0
  const hrComponent = Math.max(0, Math.min(1, (hrModifier - 0.80) / 0.35))

  const technicalContribution = Math.round((candidate.technical / 100) * techWeight)
  const metaContribution      = Math.round((candidate.meta / 100) * metaWeight)
  const hrContribution        = Math.round(hrComponent * hrWeight)

  // GitHub bonus — mirrors backend merge_final_score logic exactly
  const commits90    = Number((githubSignals as Record<string, unknown>)['commits_last_90_days'] || 0)
  const originalRepos = Number((githubSignals as Record<string, unknown>)['original_repos'] || 0)
  const githubBonus  = isGithubPath
    ? (commits90 > 10 ? 0.05 : originalRepos >= 3 ? 0.03 : 0.01)
    : 0
  const githubBonusPct        = Math.round(githubBonus * 100)
  const githubBonusContribution = Math.round(githubBonus * 0.05 * 100)

  const handleCopyQuestions = () => {
    const allQuestions = [
      ...interviewQuestions.verify.map((q) => q.question),
      ...interviewQuestions.depth.map((q) => q.question),
      ...interviewQuestions.gaps.map((q) => q.question),
    ].join('\n\n')

    navigator.clipboard.writeText(allQuestions)
    setCopied(true)
    addToast('success', 'Questions copied to clipboard')
    setTimeout(() => setCopied(false), 2000)
  }

  const handleCopyQuestion = (index: number, question: string) => {
    navigator.clipboard.writeText(question)
    setCopiedQuestion(index)
    addToast('success', 'Question copied')
    setTimeout(() => setCopiedQuestion(null), 2000)
  }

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

  return (
    <div className="min-h-screen bg-background dark">
      <Navbar />
      <main className="pt-16">
        <div className="sticky top-16 z-40 bg-card border-b border-border">
          <div className="max-w-[1400px] mx-auto px-6 py-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <Link href={`/jobs/${jobId}/pipeline`} className="text-muted-foreground hover:text-foreground transition-colors">
                  <ArrowLeft className="size-5" />
                </Link>
                <span className="font-semibold text-foreground">{candidate.name}</span>
                {isInterviewScheduled ? (
                  <span className="px-2 py-0.5 text-xs font-medium rounded bg-accent/20 text-accent">
                    Interview Scheduled
                  </span>
                ) : (
                  <RecommendationBadge recommendation={candidate.recommendation} />
                )}
                {isFlagged && (
                  <span className="px-2 py-0.5 text-xs font-medium rounded bg-warning/20 text-warning flex items-center gap-1">
                    <Flag className="size-3" /> Flagged
                  </span>
                )}
                <span className="text-sm font-medium text-foreground bg-secondary px-2 py-0.5 rounded">
                  {candidate.score}/100
                </span>
              </div>
              <div className="flex items-center gap-2">
                {prevCandidate && (
                  <Button asChild variant="ghost" size="sm" className="text-muted-foreground">
                    <Link href={`/jobs/${jobId}/candidates/${prevCandidate.id}`}>
                      <ArrowLeft className="size-4 mr-1" />
                      Previous
                    </Link>
                  </Button>
                )}
                {nextCandidate && (
                  <Button asChild variant="ghost" size="sm" className="text-muted-foreground">
                    <Link href={`/jobs/${jobId}/candidates/${nextCandidate.id}`}>
                      Next
                      <ArrowRight className="size-4 ml-1" />
                    </Link>
                  </Button>
                )}
                <div className="w-px h-6 bg-border mx-2" />
                <Button asChild variant="outline" size="sm" className="border-border text-foreground">
                  <Link href={`/jobs/${jobId}/candidates/${candId}/feedback`}>
                    <Calendar className="size-4 mr-1" />
                    Post-Interview Feedback
                  </Link>
                </Button>
                <Button variant="ghost" size="sm" onClick={handleFlag} className={isFlagged ? 'text-warning' : 'text-muted-foreground'}>
                  <Flag className="size-4" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsInterviewScheduled(!isInterviewScheduled)}
                  className="border-border text-foreground"
                >
                  {isInterviewScheduled ? 'Unschedule' : 'Schedule Interview'}
                </Button>
                {isShortlisted ? (
                  <Button disabled size="sm" className="bg-success/20 text-success">
                    <Check className="size-4 mr-1" />
                    Shortlisted
                  </Button>
                ) : (
                  <Button onClick={handleShortlist} disabled={isShortlisting} className="bg-primary hover:bg-primary/90">
                    {isShortlisting ? <Loader2 className="size-4 animate-spin" /> : 'Shortlist'}
                  </Button>
                )}
                <Button variant="ghost" className="text-destructive hover:text-destructive hover:bg-destructive/10" onClick={handleSkip}>
                  Skip
                </Button>
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-[1400px] mx-auto px-6 py-6 space-y-6">
          <div className="flex items-start justify-between">
            <div>
              <h1 className="text-2xl font-bold text-foreground mb-1">{candidate.name}</h1>
              <p className="text-muted-foreground mb-1">{candidate.title} · {candidate.company}</p>
              <p className="text-sm text-muted-foreground mb-3">{candidate.education}</p>
              <div className="flex items-center gap-4">
                <a
                  href={candidate.github_url || `https://github.com/${candidate.github}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-sm text-primary hover:underline"
                >
                  <Github className="size-4" />
                  {candidate.github || 'GitHub Profile'}
                </a>
                <span className="flex items-center gap-1 text-sm text-muted-foreground">
                  <MapPin className="size-4" />
                  {candidate.location}
                </span>
              </div>
            </div>
          </div>

          <Card className="bg-card border-border py-4">
            <CardHeader className="px-4 pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg">Score Breakdown</CardTitle>
                <span className="text-xs text-muted-foreground px-2 py-0.5 rounded bg-secondary">
                  {isGithubPath ? 'GitHub + Resume' : 'Resume only'}
                </span>
              </div>
            </CardHeader>
            <CardContent className="px-4 py-0 space-y-4">
              <div className="space-y-3">
                <ScoreRow label="Technical" weight={techWeight} score={candidate.technical} color="bg-primary" />
                <ScoreRow label="Meta / Soft" weight={metaWeight} score={candidate.meta} color="bg-accent" />
                <div className="flex items-center gap-4">
                  <span className="w-24 text-sm text-foreground">HR Factor</span>
                  <span className="text-sm text-muted-foreground">{hrWeight}% weight</span>
                  <span className="text-xs text-muted-foreground bg-secondary px-2 py-0.5 rounded">
                    modifier {hrModifier.toFixed(2)} → {Math.round(hrComponent * 100)}%
                  </span>
                  <div className="flex-1 max-w-48">
                    <div className="h-2 rounded-full bg-secondary overflow-hidden">
                      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.round(hrComponent * 100)}%` }} />
                    </div>
                  </div>
                  <span className="text-sm text-muted-foreground"><AnimatedNumber value={Math.round(hrComponent * 100)} suffix="%" /></span>
                </div>
                {isGithubPath && (
                  <div className="flex items-center gap-4">
                    <span className="w-24 text-sm text-foreground">GitHub Bonus</span>
                    <span className="text-sm text-muted-foreground">5% weight</span>
                    <span className="text-xs text-muted-foreground bg-secondary px-2 py-0.5 rounded">
                      {commits90 > 10 ? `${commits90} commits → active` : originalRepos >= 3 ? `${originalRepos} repos → contributing` : 'sparse activity'}
                    </span>
                    <div className="flex-1 max-w-48">
                      <div className="h-2 rounded-full bg-secondary overflow-hidden">
                        <div className="h-full rounded-full bg-violet-500" style={{ width: `${githubBonusPct * 2}%` }} />
                      </div>
                    </div>
                    <span className="text-sm text-muted-foreground"><AnimatedNumber value={githubBonusPct} suffix="%" /></span>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-border flex items-center justify-between">
                <span className="font-semibold text-foreground">Final Score</span>
                <span className="text-2xl font-bold text-foreground">
                  <AnimatedNumber value={candidate.score} />
                </span>
              </div>

              <Collapsible open={showFormula} onOpenChange={setShowFormula}>
                <CollapsibleTrigger className="text-sm text-primary hover:underline flex items-center gap-1">
                  How this score was calculated
                  {showFormula ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
                </CollapsibleTrigger>
                <CollapsibleContent className="pt-3">
                  <div className="text-sm text-muted-foreground bg-secondary/50 p-3 rounded font-mono space-y-1">
                    {isGithubPath ? (
                      <>
                        <div>Score = (Tech × {techWeight/100}) + (Meta × {metaWeight/100}) + (normalize(HR) × {hrWeight/100}) + (GitHub bonus × 0.05)</div>
                        <div>normalize(HR) = clamp((modifier − 0.80) / 0.35, 0, 1) = {hrComponent.toFixed(2)}</div>
                        <div>Score = ({candidate.technical} × {techWeight/100}) + ({candidate.meta} × {metaWeight/100}) + ({Math.round(hrComponent * 100)} × {hrWeight/100}) + ({githubBonusPct} × 0.05)</div>
                        <div className="pt-1 border-t border-border/50">= {technicalContribution} + {metaContribution} + {hrContribution} + {githubBonusContribution} ≈ {candidate.score}</div>
                      </>
                    ) : (
                      <>
                        <div>Score = (Tech × {techWeight/100}) + (Meta × {metaWeight/100}) + (normalize(HR) × {hrWeight/100})</div>
                        <div>normalize(HR) = clamp((modifier − 0.80) / 0.35, 0, 1) = {hrComponent.toFixed(2)}</div>
                        <div>Score = ({candidate.technical} × {techWeight/100}) + ({candidate.meta} × {metaWeight/100}) + ({Math.round(hrComponent * 100)} × {hrWeight/100})</div>
                        <div className="pt-1 border-t border-border/50">= {technicalContribution} + {metaContribution} + {hrContribution} ≈ {candidate.score}</div>
                      </>
                    )}
                  </div>
                </CollapsibleContent>
              </Collapsible>
            </CardContent>
          </Card>

          <Card className="bg-card border-border py-4">
            <CardHeader className="px-4 pb-2">
              <CardTitle className="text-lg">Technical Criteria</CardTitle>
            </CardHeader>
            <CardContent className="px-4 py-0">
              <TechnicalCriteriaSection
                technicalCriteria={technicalCriteria}
                scoringPath={scoringPath}
              />
            </CardContent>
          </Card>

          {/* Meta Criteria — scored by Chain 3A */}
          {(candidate.meta_criteria || []).length > 0 && (
            <Card className="bg-card border-border py-4">
              <CardHeader className="px-4 pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg">Meta Criteria</CardTitle>
                  <span className="text-xs text-muted-foreground">{metaWeight}% of final score</span>
                </div>
                <p className="text-xs text-muted-foreground pt-1">
                  Leadership, teamwork, communication, domain experience — assessed from work history and projects.
                </p>
              </CardHeader>
              <CardContent className="px-4 py-0">
                <MetaCriteriaSection metaCriteria={candidate.meta_criteria || []} />
              </CardContent>
            </Card>
          )}

          <Card className="bg-card border-border py-4">
            <CardHeader className="px-4 pb-2">
              <CardTitle className="text-lg">GitHub Validation</CardTitle>
            </CardHeader>
            <CardContent className="px-4 py-0 space-y-4">
              {!githubNotProvided && (
                <>
                  <div>
                    <h4 className="text-sm font-medium text-success mb-2">Confirmed</h4>
                    <div className="flex flex-wrap gap-1.5">
                      {githubConfirmed.map((item) => (
                        <SkillBadge key={item.skill} skill={`${item.skill} (${item.source}${item.confidence ? `, ${item.confidence}` : ''})`} status="CONFIRMED" />
                      ))}
                    </div>
                  </div>

                  <div>
                    <h4 className="text-sm font-medium text-warning mb-2">Unverifiable</h4>
                    <div className="flex flex-wrap gap-1.5">
                      {githubUnverifiable.map((skill) => (
                        <SkillBadge key={skill} skill={skill} status="UNVERIFIABLE" />
                      ))}
                    </div>
                  </div>
                </>
              )}

              {githubNotProvided ? (
                <div className="mt-4 p-4 rounded border border-border bg-secondary/40 text-center">
                  <p className="text-sm text-muted-foreground">
                    GitHub profile not included in resume
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Scoring based on resume text analysis only
                  </p>
                </div>
              ) : (
                <div className="pt-3 border-t border-border grid grid-cols-4 gap-4 text-sm">
                  <div>
                    <span className="text-muted-foreground">Account age</span>
                    <p className="font-medium text-foreground">{String(githubSignals['account_age_years'] || 0)}yr</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Repos</span>
                    <p className="font-medium text-foreground">{Number(githubSignals['original_repos'] || 0)}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Top languages</span>
                    <p className="font-medium text-foreground">{Object.keys(languageProfile).slice(0, 4).join(', ')}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Commits (90 days)</span>
                    <p className="font-medium text-foreground">{Number(githubSignals['commits_last_90_days'] || 0)}</p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="bg-card border-border py-4">
            <CardHeader className="px-4 pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg">HR Assessment</CardTitle>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">{hrWeight}% of final score</span>
                  <span className="text-sm font-semibold text-foreground bg-secondary px-2 py-0.5 rounded">
                    +{hrContribution} pts
                  </span>
                </div>
              </div>
              <p className="text-xs text-muted-foreground pt-1">
                Work history quality, seniority progression, education, and career trajectory.
              </p>
            </CardHeader>
            <CardContent className="px-4 py-0">
              <div className="grid grid-cols-2 gap-3">
                {/* Experience */}
                <div className="p-3 bg-secondary/50 rounded space-y-1">
                  <h4 className="text-xs font-semibold text-foreground uppercase tracking-wide">Experience</h4>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{candidate.years}yr total</span>
                    <HRSignalBadge value={candidate.hr_assessment?.experience?.recent_role_relevance} label="relevance" />
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <span className="text-xs px-2 py-0.5 rounded bg-secondary text-foreground">
                      {candidate.hr_assessment?.experience?.company_quality || 'mixed'} companies
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded bg-secondary text-foreground">
                      {candidate.hr_assessment?.experience?.seniority_progression || 'steady'} progression
                    </span>
                    {candidate.hr_assessment?.experience?.employment_gaps && candidate.hr_assessment.experience.employment_gaps !== 'none' && (
                      <span className="text-xs px-2 py-0.5 rounded bg-warning/20 text-warning">
                        gaps: {candidate.hr_assessment.experience.employment_gaps}
                      </span>
                    )}
                  </div>
                </div>

                {/* Education */}
                <div className="p-3 bg-secondary/50 rounded space-y-1">
                  <h4 className="text-xs font-semibold text-foreground uppercase tracking-wide">Education</h4>
                  <p className="text-sm text-muted-foreground">
                    {candidate.hr_assessment?.education?.degree || candidate.education || 'Unknown'}
                  </p>
                  {candidate.hr_assessment?.education?.institution && (
                    <p className="text-xs text-muted-foreground">{candidate.hr_assessment.education.institution}</p>
                  )}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {candidate.hr_assessment?.education?.institution_tier && (
                      <span className="text-xs px-2 py-0.5 rounded bg-secondary text-foreground">
                        {candidate.hr_assessment.education.institution_tier}
                      </span>
                    )}
                    {candidate.hr_assessment?.education?.relevance && (
                      <HRSignalBadge value={candidate.hr_assessment.education.relevance} label="relevance" />
                    )}
                  </div>
                </div>

                {/* Trajectory */}
                <div className="p-3 bg-secondary/50 rounded space-y-1">
                  <h4 className="text-xs font-semibold text-foreground uppercase tracking-wide">Career Trajectory</h4>
                  <p className="text-sm text-muted-foreground">
                    {candidate.hr_assessment?.trajectory?.direction?.replace(/-/g, ' ') || 'lateral'}
                  </p>
                  <span className={`text-xs px-2 py-0.5 rounded inline-block ${
                    candidate.hr_assessment?.trajectory?.risk === 'well-matched'
                      ? 'bg-success/20 text-success'
                      : candidate.hr_assessment?.trajectory?.risk === 'overqualified'
                      ? 'bg-warning/20 text-warning'
                      : 'bg-secondary text-muted-foreground'
                  }`}>
                    {candidate.hr_assessment?.trajectory?.risk || 'unclear'}
                  </span>
                </div>

                {/* Location */}
                <div className="p-3 bg-secondary/50 rounded space-y-1">
                  <h4 className="text-xs font-semibold text-foreground uppercase tracking-wide">Location</h4>
                  <p className="text-sm text-muted-foreground">{candidate.location}</p>
                  {candidate.hr_assessment?.location?.location_flag && (
                    <span className={`text-xs px-2 py-0.5 rounded inline-block ${
                      candidate.hr_assessment.location.location_flag === 'none'
                        ? 'bg-success/20 text-success'
                        : candidate.hr_assessment.location.location_flag === 'remote-possible'
                        ? 'bg-accent/20 text-accent'
                        : 'bg-warning/20 text-warning'
                    }`}>
                      {candidate.hr_assessment.location.location_flag.replace(/-/g, ' ')}
                    </span>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-card border-border py-4">
            <CardHeader className="px-4 pb-2">
              <CardTitle className="text-lg">AI Insights</CardTitle>
            </CardHeader>
            <CardContent className="px-4 py-0 space-y-4">
              <div>
                <h4 className="text-sm font-medium text-success mb-2 flex items-center gap-2">
                  <Lightbulb className="size-4" />
                  Standout Signals
                </h4>
                <div className="space-y-2">
                  {(candidate.standout_signals || [candidate.standout]).filter(Boolean).map((item, idx) => (
                    <div key={`${item}-${idx}`} className="p-3 bg-success/10 border border-success/20 rounded text-sm text-foreground">
                      {item}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-sm font-medium text-warning mb-2 flex items-center gap-2">
                  <AlertTriangle className="size-4" />
                  Concerns
                </h4>
                <div className="space-y-2">
                  {(candidate.concerns || [candidate.concern]).filter(Boolean).map((item, idx) => (
                    <div key={`${item}-${idx}`} className="p-3 bg-warning/10 border border-warning/20 rounded text-sm text-foreground">
                      {item}
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-card border-border py-4">
            <CardHeader className="px-4 pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg">Interview Questions</CardTitle>
                <Button variant="outline" size="sm" onClick={handleCopyQuestions} className="border-border text-foreground">
                  {copied ? <Check className="size-4 mr-1" /> : <Copy className="size-4 mr-1" />}
                  {copied ? 'Copied' : 'Copy All Questions'}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="px-4 py-0">
              <Tabs defaultValue="verify">
                <TabsList className="bg-secondary">
                  <TabsTrigger value="verify">Verify ({interviewQuestions.verify.length})</TabsTrigger>
                  <TabsTrigger value="depth">Depth ({interviewQuestions.depth.length})</TabsTrigger>
                  <TabsTrigger value="gaps">Gaps ({interviewQuestions.gaps.length})</TabsTrigger>
                </TabsList>

                <TabsContent value="verify" className="mt-4 space-y-3">
                  {interviewQuestions.verify.map((q, i) => (
                    <QuestionCard key={i} question={q} index={i} copiedQuestion={copiedQuestion} onCopy={() => handleCopyQuestion(i, q.question)} />
                  ))}
                </TabsContent>

                <TabsContent value="depth" className="mt-4 space-y-3">
                  {interviewQuestions.depth.map((q, i) => (
                    <QuestionCard key={i} question={q} index={100 + i} copiedQuestion={copiedQuestion} onCopy={() => handleCopyQuestion(100 + i, q.question)} />
                  ))}
                </TabsContent>

                <TabsContent value="gaps" className="mt-4 space-y-3">
                  {interviewQuestions.gaps.map((q, i) => (
                    <QuestionCard key={i} question={q} index={200 + i} copiedQuestion={copiedQuestion} onCopy={() => handleCopyQuestion(200 + i, q.question)} />
                  ))}
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  )
}

function ScoreRow({
  label,
  weight,
  score,
  color,
}: {
  label: string
  weight: number
  score: number
  color: string
}) {
  return (
    <div className="flex items-center gap-4">
      <span className="w-24 text-sm text-foreground">{label}</span>
      <span className="text-sm text-muted-foreground">{weight}% weight</span>
      <div className="flex-1 max-w-48">
        <div className="h-2 rounded-full bg-secondary overflow-hidden">
          <div className={`h-full rounded-full ${color}`} style={{ width: `${score}%` }} />
        </div>
      </div>
      <span className="text-sm text-muted-foreground"><AnimatedNumber value={score} suffix="%" /></span>
    </div>
  )
}

function HRSignalBadge({ value, label }: { value?: string | null; label?: string }) {
  if (!value) return null
  const v = value.toLowerCase()
  const color =
    v === 'high' || v === 'strong' || v === 'world-class'
      ? 'bg-success/20 text-success'
      : v === 'medium' || v === 'average' || v === 'steady' || v === 'strong-regional'
      ? 'bg-accent/20 text-accent'
      : 'bg-warning/20 text-warning'
  return (
    <span className={`text-xs px-2 py-0.5 rounded ${color}`}>
      {label ? `${label}: ` : ''}{value}
    </span>
  )
}

function MetaEvidenceCell({ evidence }: { evidence: string }) {
  const [expanded, setExpanded] = useState(false)
  const isLong = evidence.length > 120
  return (
    <div>
      <p className={`text-xs text-[#9CA3AF] leading-relaxed${!expanded && isLong ? ' line-clamp-2' : ''}`}>
        {evidence}
      </p>
      {isLong && (
        <button
          onClick={(e) => { e.stopPropagation(); setExpanded(!expanded) }}
          className="text-xs text-[#6366F1] mt-1 hover:underline focus:outline-none"
        >
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  )
}

function MetaCriteriaSection({ metaCriteria }: { metaCriteria: MetaCriterionScore[] }) {
  if (!metaCriteria.length) return null
  return (
    <div className="rounded-lg border border-[#2A2F3A] overflow-hidden">
      <div className="grid grid-cols-[1fr_260px_100px] gap-4 px-4 py-3 bg-[#1A1D27] border-b border-[#2A2F3A]">
        <span className="text-xs font-medium text-[#6B7280] uppercase tracking-wide">Criterion</span>
        <span className="text-xs font-medium text-[#6B7280] uppercase tracking-wide">Evidence / Reasoning</span>
        <span className="text-xs font-medium text-[#6B7280] uppercase tracking-wide text-right">Score</span>
      </div>
      {metaCriteria.map((item, index) => {
        const rawScore =
          typeof item.adjusted_score === 'number'
            ? item.adjusted_score
            : typeof item.score === 'number'
              ? item.score
              : 0
        const score = Math.round(rawScore * 100)
        const scoreColor = score >= 65 ? '#10B981' : score >= 40 ? '#F59E0B' : '#EF4444'
        const evidence =
          typeof item.evidence === 'string'
            ? item.evidence
            : typeof item.reasoning === 'string'
              ? item.reasoning
              : ''
        const criterion = typeof item.criterion === 'string' ? item.criterion : String(item.criterion ?? '')
        return (
          <div key={`${criterion}-${index}`} className="grid grid-cols-[1fr_260px_100px] gap-4 px-4 py-4 border-b border-[#2A2F3A] last:border-0 hover:bg-[#1F2230] transition-colors">
            <p className="text-sm font-medium text-[#E5E7EB] leading-snug">{criterion}</p>
            <MetaEvidenceCell evidence={evidence || 'Assessed from candidate profile.'} />
            <div className="flex flex-col items-end gap-1.5">
              <span className="text-sm font-semibold" style={{ color: scoreColor }}>{score}/100</span>
              <div className="w-16 h-1.5 bg-[#2A2F3A] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${score}%`, backgroundColor: scoreColor }}
                />
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function TechnicalCriteriaSection({
  technicalCriteria,
  scoringPath,
}: {
  technicalCriteria: TechnicalCriterionScore[]
  scoringPath: 'github_and_text' | 'text_only'
}) {
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set())

  const toggleRow = (index: number) => {
    setExpandedRows((prev) => {
      const next = new Set(prev)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })
  }

  return (
    <div className="rounded-lg border border-[#2A2F3A] overflow-hidden">
      <div className="grid grid-cols-[1fr_240px_100px] gap-4 px-4 py-3 bg-[#1A1D27] border-b border-[#2A2F3A]">
        <span className="text-xs font-medium text-[#6B7280] uppercase tracking-wide">JD Requirement</span>
        <span className="text-xs font-medium text-[#6B7280] uppercase tracking-wide">What We Found</span>
        <span className="text-xs font-medium text-[#6B7280] uppercase tracking-wide text-right">Score</span>
      </div>

      {technicalCriteria.map((criterion, index) => (
        <CriterionRow
          key={`${criterion.criterion}-${index}`}
          criterion={criterion}
          scoringPath={scoringPath}
          isExpanded={expandedRows.has(index)}
          onToggle={() => toggleRow(index)}
        />
      ))}
    </div>
  )
}

function CriterionRow({
  criterion,
  scoringPath,
  isExpanded,
  onToggle,
}: {
  criterion: TechnicalCriterionScore
  scoringPath: 'github_and_text' | 'text_only'
  isExpanded: boolean
  onToggle: () => void
}) {
  const score = Math.round((criterion.adjusted_score || 0) * 100)
  const scoreColor = score >= 65 ? '#10B981' : score >= 40 ? '#F59E0B' : '#EF4444'
  const foundSummary = buildFoundSummary(criterion, scoringPath)
  const consistencyPenalty = Number(criterion.consistency_penalty || 0)
  const quantitativeBoost = Number(criterion.quantitative_boost || 0)
  const depthMultiplier = Number(criterion.depth_multiplier || 1)

  return (
    <div className="border-b border-[#2A2F3A] last:border-0">
      <div
        className="grid grid-cols-[1fr_240px_100px] gap-4 px-4 py-4 cursor-pointer hover:bg-[#1F2230] transition-colors"
        onClick={onToggle}
      >
        <div>
          <p className="text-sm font-medium text-[#E5E7EB] leading-snug">{criterion.criterion}</p>
        </div>

        <div className="space-y-1">
          {foundSummary.map((line, i) => (
            <div key={i} className="flex items-start gap-1.5">
              <span className="text-sm mt-0.5 flex-shrink-0">{line.icon}</span>
              <span className={`text-xs leading-relaxed ${line.color}`}>{line.text}</span>
            </div>
          ))}
          {criterion.llm_explanation && (
            <div className="mt-2 pt-2 border-t border-[#2A2F3A]">
              <p className="text-xs text-[#E5E7EB] leading-relaxed italic">"{criterion.llm_explanation}"</p>
            </div>
          )}
          {criterion.gap && (criterion.adjusted_score || 0) < 0.5 && (
            <div className="mt-1">
              <p className="text-xs text-[#EF4444]">Gap: {criterion.gap}</p>
            </div>
          )}
        </div>

        <div className="flex flex-col items-end gap-1.5">
          <span className="text-sm font-semibold" style={{ color: scoreColor }}>
            {score}/100
          </span>
          <div className="w-16 h-1.5 bg-[#2A2F3A] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${score}%`,
                backgroundColor: scoreColor,
              }}
            />
          </div>
          <span className="text-[#6B7280] text-xs mt-1">{isExpanded ? '▲' : '▼'}</span>
        </div>
      </div>

      {isExpanded && (
        <div className="px-4 pb-4 bg-[#0F1117]">
          <div className="rounded border border-[#2A2F3A] p-3 space-y-2">
            <p className="text-xs text-[#6B7280] font-medium uppercase tracking-wide">Evidence Detail</p>
            <p className="text-xs text-[#9CA3AF] leading-relaxed">
              {criterion.evidence || 'No detailed evidence available.'}
            </p>
            <div className="flex items-center gap-4 pt-1 border-t border-[#2A2F3A]">
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-[#6B7280]">Base score:</span>
                <span className="text-xs text-[#E5E7EB] font-mono">
                  {((criterion.base_score || 0) * 100).toFixed(0)}
                </span>
              </div>
              {depthMultiplier !== 1 && (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-[#6B7280]">Depth:</span>
                  <span className="text-xs text-[#E5E7EB] font-mono">×{depthMultiplier.toFixed(2)}</span>
                </div>
              )}
              {consistencyPenalty > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-[#EF4444]">Consistency flag:</span>
                  <span className="text-xs text-[#EF4444] font-mono">-{(consistencyPenalty * 100).toFixed(0)}</span>
                </div>
              )}
              {quantitativeBoost > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-[#10B981]">Evidence boost:</span>
                  <span className="text-xs text-[#10B981] font-mono">+{(quantitativeBoost * 100).toFixed(0)}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function buildFoundSummary(
  criterion: TechnicalCriterionScore,
  scoringPath: 'github_and_text' | 'text_only'
): Array<{ icon: string; text: string; color: string }> {
  const lines: Array<{ icon: string; text: string; color: string }> = []
  const state = String(criterion.validation_state || '').toUpperCase()
  const matchedClaim = criterion.matched_claim || null
  const score = (criterion.adjusted_score || 0) * 100

  if (state === 'CONFIRMED') {
    lines.push({
      icon: '✅',
      text: matchedClaim ? `${matchedClaim} — confirmed in GitHub` : 'Confirmed in GitHub',
      color: 'text-[#10B981]',
    })
  } else if (state === 'CONTRADICTED') {
    lines.push({
      icon: '❌',
      text: matchedClaim ? `${matchedClaim} claimed — GitHub contradicts this` : 'GitHub contradicts resume claim',
      color: 'text-[#EF4444]',
    })
  } else if (state === 'SELF_REPORTED_STRONG') {
    lines.push({
      icon: '✓',
      text: matchedClaim ? `${matchedClaim} — strong evidence in resume` : 'Strong resume evidence',
      color: 'text-[#6366F1]',
    })
    if (scoringPath === 'text_only') {
      lines.push({
        icon: '⚠',
        text: 'No GitHub provided — resume-based only',
        color: 'text-[#9CA3AF]',
      })
    }
  } else if (state === 'SELF_REPORTED') {
    lines.push({
      icon: '✓',
      text: matchedClaim ? `${matchedClaim} — mentioned in resume` : 'Mentioned in resume',
      color: 'text-[#6366F1]',
    })
    if (scoringPath === 'text_only') {
      lines.push({
        icon: '⚠',
        text: 'No GitHub provided — resume-based only',
        color: 'text-[#9CA3AF]',
      })
    }
  } else if (state === 'SELF_REPORTED_WEAK') {
    lines.push({
      icon: '~',
      text: matchedClaim ? `${matchedClaim} — briefly mentioned` : 'Briefly mentioned in resume',
      color: 'text-[#F59E0B]',
    })
    if (scoringPath === 'text_only') {
      lines.push({
        icon: '⚠',
        text: 'No GitHub provided — resume-based only',
        color: 'text-[#9CA3AF]',
      })
    }
  } else if (state === 'NEUTRAL') {
    lines.push({
      icon: '○',
      text: matchedClaim ? `${matchedClaim} — in resume, not verified` : 'Not clearly found in resume',
      color: 'text-[#9CA3AF]',
    })
    lines.push({
      icon: '—',
      text: 'No GitHub provided',
      color: 'text-[#6B7280]',
    })
  } else if (state === 'UNVERIFIABLE') {
    lines.push({
      icon: '○',
      text: matchedClaim ? `${matchedClaim} — GitHub shows no evidence` : 'Not found in GitHub',
      color: 'text-[#9CA3AF]',
    })
  } else if (score < 20) {
    lines.push({
      icon: '✗',
      text: 'Not mentioned anywhere in resume',
      color: 'text-[#EF4444]',
    })
  } else {
    lines.push({
      icon: '—',
      text: 'Weak or indirect match only',
      color: 'text-[#9CA3AF]',
    })
  }

  return lines
}

function QuestionCard({
  question,
  index,
  copiedQuestion,
  onCopy,
}: {
  question: { question: string; targetClaim: string; rationale?: string; goodAnswer?: string; redFlags?: string }
  index: number
  copiedQuestion: number | null
  onCopy: () => void
}) {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div className="p-3 bg-secondary/50 rounded">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1">
          <p className="text-sm text-foreground mb-2">{question.question}</p>
          <p className="text-xs text-muted-foreground mb-2">Target: {question.targetClaim}</p>
        </div>
        <button
          onClick={onCopy}
          className="shrink-0 p-1.5 text-muted-foreground hover:text-foreground rounded hover:bg-secondary transition-colors"
          title="Copy question"
        >
          {copiedQuestion === index ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
        </button>
      </div>

      {(question.rationale || question.goodAnswer || question.redFlags) && (
        <Collapsible open={isOpen} onOpenChange={setIsOpen}>
          <CollapsibleTrigger className="text-xs text-primary hover:underline flex items-center gap-1">
            {isOpen ? 'Hide details' : 'Show details'}
            {isOpen ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-2 space-y-2 text-xs text-muted-foreground">
            {question.rationale && (
              <div>
                <span className="font-medium">Rationale:</span> {question.rationale}
              </div>
            )}
            {question.goodAnswer && (
              <div>
                <span className="font-medium">Good Answer:</span> {question.goodAnswer}
              </div>
            )}
            {question.redFlags && (
              <div>
                <span className="font-medium">Red Flags:</span> {question.redFlags}
              </div>
            )}
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  )
}

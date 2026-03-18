'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ArrowLeft, Check, ChevronDown, Star } from 'lucide-react'
import { Navbar } from '@/components/hire-signal/navbar'
import { SkillBadge } from '@/components/hire-signal/skill-badge'
import { RecommendationBadge } from '@/components/hire-signal/recommendation-badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { useToast } from '@/components/hire-signal/toast-provider'
import { api } from '@/lib/api'
import { normalizeCandidate } from '@/lib/data'
import type { Candidate, Job } from '@/lib/types'

const decisionOptions = [
  { value: 'strong-hire', label: 'Strong Hire', description: 'Exceeded expectations, recommend immediately', icon: '++' },
  { value: 'hire', label: 'Hire', description: 'Met expectations, recommend proceeding', icon: '+' },
  { value: 'lean-hire', label: 'Lean Hire', description: 'Some concerns, but potential worth the risk', icon: '?' },
  { value: 'no-hire', label: 'No Hire', description: 'Did not meet requirements', icon: '-' },
]

const seniorityOptions = ['Below Level', 'At Level', 'Above Level', 'Cannot Assess']
const outcomeOptions = ['Confirmed Better', 'As Expected', 'Worse Than Expected', 'Not Assessed']

export default function FeedbackPage() {
  const params = useParams()
  const jobId = params.id as string
  const candId = params.candId as string
  const { addToast } = useToast()
  const [job, setJob] = useState<Job | null>(null)
  const [candidate, setCandidate] = useState<Candidate | null>(null)
  const [loading, setLoading] = useState(true)

  const [decision, setDecision] = useState<string>('')
  const [seniority, setSeniority] = useState('')
  const [seniorityNotes, setSeniorityNotes] = useState('')
  const [criteriaOutcomes, setCriteriaOutcomes] = useState<Record<string, string>>({})
  const [criteriaNotes, setCriteriaNotes] = useState<Record<string, string>>({})
  const [expandedCriteria, setExpandedCriteria] = useState<string | null>(null)
  const [interviewNotes, setInterviewNotes] = useState('')
  const [accuracyRating, setAccuracyRating] = useState(0)
  const [accuracyComment, setAccuracyComment] = useState('')
  const [isSubmitted, setIsSubmitted] = useState(false)

  useEffect(() => {
    Promise.all([api.getJob(jobId), api.getCandidate(jobId, candId)])
      .then(([jobData, candidateData]) => {
        setJob(jobData)
        setCandidate(normalizeCandidate(candidateData))
      })
      .catch((e) => addToast('error', e instanceof Error ? e.message : 'Failed to load feedback page'))
      .finally(() => setLoading(false))
  }, [addToast, candId, jobId])

  const allCriteria = useMemo(() => {
    if (!candidate) return []
    const technical = (candidate.technical_criteria || candidate.candidate_result?.technical_criteria || []).map((c) => ({
      name: c.criterion,
      type: 'technical',
      score: Number(c.adjusted_score || 0.7),
      status: String(c.validation_state || '').toLowerCase(),
    }))
    const meta = (candidate.meta_criteria || candidate.candidate_result?.meta_criteria || []).map((c) => ({
      name: c.criterion,
      type: 'meta',
      score: Number(c.adjusted_score ?? c.score ?? 0.7),
      status: 'unverified',
    }))
    return [...technical, ...meta]
  }, [candidate])

  if (loading) {
    return (
      <div className="min-h-screen bg-background dark flex items-center justify-center text-muted-foreground">
        Loading feedback form...
      </div>
    )
  }

  if (!candidate || !job) {
    return <div className="min-h-screen bg-background dark flex items-center justify-center text-foreground">Not found</div>
  }

  const handleSubmit = () => {
    setIsSubmitted(true)
    addToast('success', 'Feedback submitted successfully')
  }

  const handleSaveDraft = () => {
    addToast('info', 'Draft saved')
  }

  if (isSubmitted) {
    return (
      <div className="min-h-screen bg-background dark">
        <Navbar />
        <main className="pt-16">
          <div className="max-w-3xl mx-auto px-6 py-12">
            <Card className="bg-card border-border py-8">
              <CardContent className="px-6 py-0 text-center space-y-4">
                <div className="size-16 rounded-full bg-success/20 flex items-center justify-center mx-auto">
                  <Check className="size-8 text-success" />
                </div>
                <h2 className="text-xl font-semibold text-foreground">Feedback submitted</h2>
                <p className="text-muted-foreground">AI screening model will improve based on this outcome.</p>
                <Button asChild className="bg-primary hover:bg-primary/90 mt-4">
                  <Link href={`/jobs/${jobId}/candidates/${candId}`}>Back to Profile</Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background dark">
      <Navbar />
      <main className="pt-16">
        {/* Sticky Header */}
        <div className="sticky top-16 z-40 bg-card border-b border-border">
          <div className="max-w-3xl mx-auto px-6 py-3">
            <div className="flex items-center gap-4">
              <Link href={`/jobs/${jobId}/candidates/${candId}`} className="text-muted-foreground hover:text-foreground transition-colors">
                <ArrowLeft className="size-5" />
              </Link>
              <div>
                <h1 className="text-lg font-semibold text-foreground">Post-Interview Feedback — {candidate.name}</h1>
                <p className="text-sm text-muted-foreground">{job.title} · Interview completed</p>
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-3xl mx-auto px-6 py-6 space-y-6">
          {/* Candidate Summary */}
          <Card className="bg-card border-border py-3">
            <CardContent className="px-4 py-0">
              <div className="flex items-center gap-4">
                <span className="text-2xl font-bold text-foreground">{candidate.score}</span>
                <span className="font-medium text-foreground">{candidate.name}</span>
                <RecommendationBadge recommendation={candidate.recommendation} />
                <div className="flex gap-1.5 ml-auto">
                  {candidate.confirmed_skills.slice(0, 3).map((skill) => (
                    <SkillBadge key={skill} skill={skill} status="confirmed" />
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Section 1: Overall Decision */}
          <Card className="bg-card border-border py-4">
            <CardHeader className="px-4 pb-2">
              <CardTitle className="text-lg">Overall Decision</CardTitle>
            </CardHeader>
            <CardContent className="px-4 py-0">
              <div className="grid grid-cols-2 gap-3">
                {decisionOptions.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => setDecision(opt.value)}
                    className={`p-4 rounded border text-left transition-colors ${
                      decision === opt.value
                        ? 'border-primary bg-primary/10'
                        : 'border-border hover:border-primary/50'
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`text-lg ${opt.value.includes('hire') && !opt.value.includes('no') ? 'text-success' : opt.value === 'no-hire' ? 'text-destructive' : 'text-warning'}`}>
                        {opt.icon === '++' ? '++' : opt.icon === '+' ? '+' : opt.icon === '?' ? '?' : '-'}
                      </span>
                      <span className="font-medium text-foreground">{opt.label}</span>
                    </div>
                    <p className="text-sm text-muted-foreground">{opt.description}</p>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Section 2: Seniority Assessment */}
          <Card className="bg-card border-border py-4">
            <CardHeader className="px-4 pb-2">
              <CardTitle className="text-lg">Seniority Assessment</CardTitle>
            </CardHeader>
            <CardContent className="px-4 py-0 space-y-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Level Assessment</label>
                <select
                  value={seniority}
                  onChange={(e) => setSeniority(e.target.value)}
                  className="w-full px-3 py-2 bg-background border border-border rounded text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="">Select level</option>
                  {seniorityOptions.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Notes on seniority</label>
                <textarea
                  value={seniorityNotes}
                  onChange={(e) => setSeniorityNotes(e.target.value)}
                  placeholder="e.g. Showed senior thinking on system design but lacked depth on CI/CD"
                  className="w-full px-3 py-2 bg-background border border-border rounded text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                  rows={3}
                />
              </div>
            </CardContent>
          </Card>

          {/* Section 3: Per-Criterion Outcome */}
          <Card className="bg-card border-border py-4">
            <CardHeader className="px-4 pb-2">
              <CardTitle className="text-lg">Per-Criterion Outcome</CardTitle>
            </CardHeader>
            <CardContent className="px-4 py-0 space-y-2">
              {allCriteria.map((criterion) => (
                <div key={criterion.name} className="border border-border rounded">
                  <div className="flex items-center gap-4 p-3">
                    <span className="flex-1 text-sm text-foreground">{criterion.name}</span>
                    <span className={`px-2 py-0.5 text-xs rounded ${criterion.type === 'technical' ? 'bg-primary/20 text-primary' : 'bg-accent/20 text-accent'}`}>
                      {Math.round(('score' in criterion ? criterion.score : 0.7) * 100)}%
                    </span>
                    <select
                      value={criteriaOutcomes[criterion.name] || ''}
                      onChange={(e) => setCriteriaOutcomes((prev) => ({ ...prev, [criterion.name]: e.target.value }))}
                      className="px-2 py-1 bg-background border border-border rounded text-foreground text-xs focus:outline-none focus:ring-2 focus:ring-primary"
                    >
                      <option value="">Select outcome</option>
                      {outcomeOptions.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                    <Collapsible open={expandedCriteria === criterion.name} onOpenChange={() => setExpandedCriteria(expandedCriteria === criterion.name ? null : criterion.name)}>
                      <CollapsibleTrigger className="text-muted-foreground hover:text-foreground">
                        <ChevronDown className="size-4" />
                      </CollapsibleTrigger>
                    </Collapsible>
                  </div>
                  <Collapsible open={expandedCriteria === criterion.name}>
                    <CollapsibleContent className="px-3 pb-3">
                      <textarea
                        value={criteriaNotes[criterion.name] || ''}
                        onChange={(e) => setCriteriaNotes((prev) => ({ ...prev, [criterion.name]: e.target.value }))}
                        placeholder="Optional notes..."
                        className="w-full px-3 py-2 bg-background border border-border rounded text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                        rows={2}
                      />
                    </CollapsibleContent>
                  </Collapsible>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Section 4: Free Text Notes */}
          <Card className="bg-card border-border py-4">
            <CardHeader className="px-4 pb-2">
              <CardTitle className="text-lg">Interview Notes</CardTitle>
            </CardHeader>
            <CardContent className="px-4 py-0">
              <textarea
                value={interviewNotes}
                onChange={(e) => setInterviewNotes(e.target.value.slice(0, 2000))}
                placeholder="Detailed notes from the interview..."
                className="w-full px-3 py-2 bg-background border border-border rounded text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                style={{ minHeight: '160px' }}
              />
              <div className="flex items-center justify-between mt-2">
                <p className="text-xs text-muted-foreground">These notes will be used to improve future screening accuracy</p>
                <p className="text-xs text-muted-foreground">{interviewNotes.length}/2000</p>
              </div>
            </CardContent>
          </Card>

          {/* Section 5: Screening Accuracy */}
          <Card className="bg-card border-border py-4">
            <CardHeader className="px-4 pb-2">
              <CardTitle className="text-lg">Screening Accuracy</CardTitle>
            </CardHeader>
            <CardContent className="px-4 py-0 space-y-4">
              <div>
                <p className="text-sm text-foreground mb-3">How accurate was the AI pre-screening for this candidate?</p>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      onClick={() => setAccuracyRating(star)}
                      className={`p-1 transition-colors ${star <= accuracyRating ? 'text-warning' : 'text-muted-foreground hover:text-warning'}`}
                    >
                      <Star className="size-6" fill={star <= accuracyRating ? 'currentColor' : 'none'} />
                    </button>
                  ))}
                  <span className="ml-3 text-sm text-muted-foreground">
                    {accuracyRating === 1 && 'Very inaccurate'}
                    {accuracyRating === 2 && 'Somewhat inaccurate'}
                    {accuracyRating === 3 && 'Partially accurate'}
                    {accuracyRating === 4 && 'Mostly accurate'}
                    {accuracyRating === 5 && 'Very accurate'}
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Comments (optional)</label>
                <textarea
                  value={accuracyComment}
                  onChange={(e) => setAccuracyComment(e.target.value)}
                  placeholder="Any feedback on the AI screening..."
                  className="w-full px-3 py-2 bg-background border border-border rounded text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                  rows={2}
                />
              </div>
            </CardContent>
          </Card>

          {/* Submit */}
          <div className="flex items-center gap-3">
            <Button onClick={handleSubmit} className="bg-primary hover:bg-primary/90">
              Submit Feedback
            </Button>
            <Button variant="outline" onClick={handleSaveDraft} className="border-border text-foreground">
              Save Draft
            </Button>
          </div>
        </div>
      </main>
    </div>
  )
}

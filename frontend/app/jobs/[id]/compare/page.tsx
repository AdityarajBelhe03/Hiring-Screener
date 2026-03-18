'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams, useSearchParams } from 'next/navigation'
import { ArrowLeft, Printer, Plus, Info } from 'lucide-react'

import { Navbar } from '@/components/hire-signal/navbar'
import { RecommendationBadge } from '@/components/hire-signal/recommendation-badge'
import { AnimatedNumber } from '@/components/hire-signal/animated-number'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useToast } from '@/components/hire-signal/toast-provider'
import { api } from '@/lib/api'
import { normalizeCandidate } from '@/lib/data'
import type { Candidate, Job } from '@/lib/types'

function toStatus(validationState?: string) {
  const upper = String(validationState || '').toUpperCase()
  if (upper === 'CONFIRMED') return 'confirmed' as const
  if (upper === 'UNVERIFIABLE' || upper === 'UNVERIFIED') return 'unverifiable' as const
  return 'gap' as const
}

export default function ComparePage() {
  const params = useParams()
  const searchParams = useSearchParams()
  const jobId = params.id as string
  const candidateAId = searchParams.get('a')
  const candidateBId = searchParams.get('b')
  const candidateCId = searchParams.get('c')

  const { addToast } = useToast()

  const [job, setJob] = useState<Job | null>(null)
  const [candidateA, setCandidateA] = useState<Candidate | null>(null)
  const [candidateB, setCandidateB] = useState<Candidate | null>(null)
  const [candidateC, setCandidateC] = useState<Candidate | null>(null)
  const [allCandidates, setAllCandidates] = useState<Candidate[]>([])
  const [loading, setLoading] = useState(true)

  const [showAddCandidate, setShowAddCandidate] = useState(false)
  const [hoveredCriterion, setHoveredCriterion] = useState<string | null>(null)

  useEffect(() => {
    if (!candidateAId || !candidateBId) {
      setLoading(false)
      return
    }

    Promise.all([
      api.getJob(jobId),
      api.getCandidate(jobId, candidateAId),
      api.getCandidate(jobId, candidateBId),
      candidateCId ? api.getCandidate(jobId, candidateCId) : Promise.resolve(null),
      api.listCandidates(jobId),
    ])
      .then(([jobData, a, b, c, list]) => {
        setJob(jobData)
        setCandidateA(normalizeCandidate(a))
        setCandidateB(normalizeCandidate(b))
        setCandidateC(c ? normalizeCandidate(c) : null)
        setAllCandidates(list.map(normalizeCandidate))
      })
      .catch((e) => addToast('error', e instanceof Error ? e.message : 'Failed to load comparison'))
      .finally(() => setLoading(false))
  }, [addToast, candidateAId, candidateBId, candidateCId, jobId])

  const candidates = useMemo(
    () => [candidateA, candidateB, candidateC].filter(Boolean) as Candidate[],
    [candidateA, candidateB, candidateC]
  )

  const criteria = useMemo(() => {
    const names = Array.from(
      new Set(
        candidates.flatMap((candidate) =>
          (candidate.technical_criteria || candidate.candidate_result?.technical_criteria || []).map((row) => row.criterion)
        )
      )
    )

    return names.map((name) => {
      const scores = candidates.map((candidate) => {
        const row = (candidate.technical_criteria || candidate.candidate_result?.technical_criteria || []).find(
          (criterion) => criterion.criterion === name
        )
        return Number(row?.adjusted_score || 0)
      })

      const statuses = candidates.map((candidate) => {
        const row = (candidate.technical_criteria || candidate.candidate_result?.technical_criteria || []).find(
          (criterion) => criterion.criterion === name
        )
        return toStatus(row?.validation_state || undefined)
      })

      const evidence = candidates.map((candidate) => {
        const row = (candidate.technical_criteria || candidate.candidate_result?.technical_criteria || []).find(
          (criterion) => criterion.criterion === name
        )
        return row?.evidence || 'No direct evidence available.'
      })

      return { name, scores, statuses, evidence }
    })
  }, [candidates])

  if (loading) {
    return (
      <div className="min-h-screen bg-background dark flex items-center justify-center text-muted-foreground">
        Loading comparison...
      </div>
    )
  }

  if (!job || !candidateA || !candidateB) {
    return <div className="min-h-screen bg-background dark flex items-center justify-center text-foreground">Not found</div>
  }

  const availableCandidates = allCandidates.filter(
    (c) => c.id !== candidateAId && c.id !== candidateBId && c.id !== candidateCId
  )

  const handlePrint = () => {
    addToast('info', 'Preparing print view...')
    setTimeout(() => window.print(), 500)
  }

  const getComparisonColumns = () => {
    if (candidateC) return 'grid-cols-[1fr_1fr_1fr_1fr]'
    return 'grid-cols-[1fr_1fr_1fr]'
  }

  return (
    <div className="min-h-screen bg-background dark print:bg-white print:text-black">
      <Navbar />
      <main className="pt-16 print:pt-0">
        <div className="bg-card border-b border-border print:hidden">
          <div className="max-w-[1400px] mx-auto px-6 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <Link href={`/jobs/${jobId}/pipeline`} className="text-muted-foreground hover:text-foreground transition-colors">
                  <ArrowLeft className="size-5" />
                </Link>
                <div>
                  <h1 className="text-lg font-semibold text-foreground">Comparing {candidates.length} Candidates</h1>
                  <p className="text-sm text-muted-foreground">{job.title}</p>
                </div>
              </div>
              <Button variant="outline" onClick={handlePrint} className="border-border text-foreground">
                <Printer className="size-4 mr-2" />
                Print Comparison
              </Button>
            </div>
          </div>
        </div>

        <div className="max-w-[1400px] mx-auto px-6 py-6">
          <div className={`grid ${getComparisonColumns()} gap-4 md:gap-6 mb-6`}>
            <div />
            {candidates.map((candidate) => (
              <Card key={candidate.id} className="bg-card border-border py-4">
                <CardContent className="px-4 py-0">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h2 className="font-semibold text-foreground text-lg">{candidate.name}</h2>
                      <RecommendationBadge recommendation={candidate.recommendation} className="mt-1" />
                    </div>
                    <div className="text-right">
                      <div className="text-3xl font-bold text-foreground">
                        <AnimatedNumber value={candidate.score} />
                      </div>
                    </div>
                  </div>
                  <Button className="w-full bg-primary hover:bg-primary/90">Add to Shortlist</Button>
                </CardContent>
              </Card>
            ))}
            {!candidateC && (
              <Card className="bg-card border-border border-dashed py-4">
                <CardContent className="px-4 py-0 h-full flex flex-col items-center justify-center">
                  <div className="relative">
                    <Button
                      variant="ghost"
                      onClick={() => setShowAddCandidate(!showAddCandidate)}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <Plus className="size-5 mr-2" />
                      Add candidate
                    </Button>
                    {showAddCandidate && (
                      <div className="absolute top-full left-0 mt-2 w-48 bg-card border border-border rounded-lg shadow-xl z-10">
                        {availableCandidates.map((c) => (
                          <Link
                            key={c.id}
                            href={`/jobs/${jobId}/compare?a=${candidateAId}&b=${candidateBId}&c=${c.id}`}
                            className="block px-4 py-2 text-sm text-foreground hover:bg-secondary transition-colors"
                          >
                            {c.name} ({c.score})
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          <Card className="bg-card border-border py-4 mb-6">
            <CardContent className="px-4 py-0 space-y-4">
              <CompareRow
                label="Overall Score"
                columns={getComparisonColumns()}
                values={candidates.map((c) => (
                  <div key={c.id} className="text-2xl font-bold text-foreground">
                    <AnimatedNumber value={c.score} />
                  </div>
                ))}
                highlights={candidates.map((_, i) => {
                  const maxScore = Math.max(...candidates.map((c) => c.score))
                  return candidates[i].score === maxScore
                })}
                hasThird={!!candidateC}
              />

              <CompareRow
                label="Technical Score"
                columns={getComparisonColumns()}
                values={candidates.map((c) => (
                  <div key={c.id} className="flex items-center gap-2">
                    <div className="w-24 h-2 rounded-full bg-secondary overflow-hidden">
                      <div className="h-full bg-primary rounded-full" style={{ width: `${c.technical}%` }} />
                    </div>
                    <span className="text-sm text-foreground"><AnimatedNumber value={c.technical} suffix="%" /></span>
                  </div>
                ))}
                highlights={candidates.map((_, i) => {
                  const maxTech = Math.max(...candidates.map((c) => c.technical))
                  return candidates[i].technical === maxTech
                })}
                hasThird={!!candidateC}
              />

              <CompareRow
                label="Meta Score"
                columns={getComparisonColumns()}
                values={candidates.map((c) => (
                  <div key={c.id} className="flex items-center gap-2">
                    <div className="w-24 h-2 rounded-full bg-secondary overflow-hidden">
                      <div className="h-full bg-accent rounded-full" style={{ width: `${c.meta}%` }} />
                    </div>
                    <span className="text-sm text-foreground"><AnimatedNumber value={c.meta} suffix="%" /></span>
                  </div>
                ))}
                highlights={candidates.map((_, i) => {
                  const maxMeta = Math.max(...candidates.map((c) => c.meta))
                  return candidates[i].meta === maxMeta
                })}
                hasThird={!!candidateC}
              />

              <CompareRow
                label="HR Modifier"
                columns={getComparisonColumns()}
                values={candidates.map((c) => (
                  <span key={c.id} className="text-sm text-foreground">x{c.hr_modifier}</span>
                ))}
                highlights={candidates.map((_, i) => {
                  const maxHr = Math.max(...candidates.map((c) => c.hr_modifier))
                  return candidates[i].hr_modifier === maxHr
                })}
                hasThird={!!candidateC}
              />

              <div className="pt-4 border-t border-border">
                <h3 className="text-sm font-medium text-foreground mb-3">JD Criteria Match</h3>
                <div className="space-y-2">
                  {criteria.map((c) => {
                    const maxScore = Math.max(...c.scores.slice(0, candidates.length))
                    return (
                      <div
                        key={c.name}
                        className={`grid ${getComparisonColumns()} gap-4 items-center relative`}
                        onMouseEnter={() => setHoveredCriterion(c.name)}
                        onMouseLeave={() => setHoveredCriterion(null)}
                      >
                        <span className="text-sm text-muted-foreground text-right flex items-center justify-end gap-1">
                          {c.name}
                          <Info className="size-3 opacity-50" />
                        </span>
                        {candidates.map((_, i) => (
                          <div key={i} className={`flex items-center gap-2 p-2 rounded relative ${c.scores[i] === maxScore ? 'bg-success/10' : ''}`}>
                            <span className="text-sm text-foreground">{c.scores[i].toFixed(2)}</span>
                            <StatusBadge status={c.statuses[i]} />
                            {hoveredCriterion === c.name && (
                              <div className="absolute top-full left-0 mt-1 p-2 bg-popover border border-border rounded text-xs text-muted-foreground z-10 whitespace-nowrap shadow-lg">
                                {c.evidence[i]}
                              </div>
                            )}
                          </div>
                        ))}
                        {!candidateC && <div />}
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="pt-4 border-t border-border space-y-3">
                <CompareRow
                  label="Top Standout"
                  columns={getComparisonColumns()}
                  values={candidates.map((c) => (
                    <span key={c.id} className="text-sm text-muted-foreground">{c.standout}</span>
                  ))}
                  hasThird={!!candidateC}
                />
                <CompareRow
                  label="Top Concern"
                  columns={getComparisonColumns()}
                  values={candidates.map((c) => (
                    <span key={c.id} className="text-sm text-muted-foreground">{c.concern}</span>
                  ))}
                  hasThird={!!candidateC}
                />
              </div>

              <div className="pt-4 border-t border-border space-y-3">
                <CompareRow
                  label="Experience"
                  columns={getComparisonColumns()}
                  values={candidates.map((c) => (
                    <span key={c.id} className="text-sm text-foreground">{c.years}yr - {c.company || 'N/A'}</span>
                  ))}
                  hasThird={!!candidateC}
                />
                <CompareRow
                  label="Education"
                  columns={getComparisonColumns()}
                  values={candidates.map((c) => (
                    <span key={c.id} className="text-sm text-foreground">{c.education?.split(' · ')[0]}</span>
                  ))}
                  hasThird={!!candidateC}
                />
              </div>
            </CardContent>
          </Card>

          <Card className="bg-primary/10 border-primary/20 py-4 print:border print:border-gray-300">
            <CardContent className="px-4 py-0">
              <p className="text-sm text-foreground text-center">
                <strong>Comparison insight:</strong> use technical criteria + concerns to decide interview order.
              </p>
            </CardContent>
          </Card>
        </div>
      </main>

      <style jsx global>{`
        @media print {
          .print\:hidden { display: none !important; }
          .print\:bg-white { background: white !important; }
          .print\:text-black { color: black !important; }
          .print\:pt-0 { padding-top: 0 !important; }
          .print\:border { border: 1px solid #ccc !important; }
        }
      `}</style>
    </div>
  )
}

function CompareRow({
  label,
  columns,
  values,
  highlights,
  hasThird,
}: {
  label: string
  columns: string
  values: React.ReactNode[]
  highlights?: boolean[]
  hasThird?: boolean
}) {
  return (
    <div className={`grid ${columns} gap-4 items-center`}>
      <span className="text-sm font-medium text-foreground text-right">{label}</span>
      {values.map((value, i) => (
        <div key={i} className={`p-2 rounded ${highlights?.[i] ? 'bg-success/10' : ''}`}>
          {value}
        </div>
      ))}
      {!hasThird && values.length === 2 && <div />}
    </div>
  )
}

function StatusBadge({ status }: { status: 'confirmed' | 'unverifiable' | 'gap' }) {
  const config = {
    confirmed: { bg: 'bg-success/20', text: 'text-success', icon: '+' },
    unverifiable: { bg: 'bg-warning/20', text: 'text-warning', icon: '?' },
    gap: { bg: 'bg-destructive/20', text: 'text-destructive', icon: '-' },
  }

  const c = config[status]

  return <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 text-xs font-medium rounded ${c.bg} ${c.text}`}>{c.icon}</span>
}

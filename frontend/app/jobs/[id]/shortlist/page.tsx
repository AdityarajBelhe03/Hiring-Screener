'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ArrowLeft, Download, Calendar, RotateCcw, Trash2, FileText } from 'lucide-react'
import { Navbar } from '@/components/hire-signal/navbar'
import { SkillBadge } from '@/components/hire-signal/skill-badge'
import { RecommendationBadge } from '@/components/hire-signal/recommendation-badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/components/hire-signal/toast-provider'
import { ConfirmModal } from '@/components/hire-signal/confirm-modal'
import { api } from '@/lib/api'
import { normalizeCandidate } from '@/lib/data'
import type { Candidate, Job } from '@/lib/types'

export default function ShortlistPage() {
  const params = useParams()
  const jobId = params.id as string
  const { addToast } = useToast()
  const [job, setJob] = useState<Job | null>(null)
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<string[]>([])
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([api.getJob(jobId), api.listCandidates(jobId)])
      .then(([jobData, candidateData]) => {
        setJob(jobData)
        setCandidates(candidateData.map(normalizeCandidate))
      })
      .catch((e) => addToast('error', e instanceof Error ? e.message : 'Failed to load shortlist'))
      .finally(() => setLoading(false))
  }, [addToast, jobId])

  const shortlistedCandidates = useMemo(
    () =>
      candidates
        .filter((candidate) => candidate.status === 'shortlisted')
        .map((candidate) => ({ ...candidate, shortlistedAt: 'recently' })),
    [candidates]
  )

  const skippedCandidates = useMemo(
    () =>
      candidates
        .filter((candidate) => candidate.status === 'skipped')
        .map((candidate) => ({ ...candidate, skippedAt: 'recently', reason: candidate.concern || 'Skipped' })),
    [candidates]
  )

  const allActioned = [...shortlistedCandidates, ...skippedCandidates]

  if (loading) {
    return (
      <div className="min-h-screen bg-background dark flex items-center justify-center text-muted-foreground">
        Loading shortlist...
      </div>
    )
  }

  if (!job) {
    return <div className="min-h-screen bg-background dark flex items-center justify-center text-foreground">Job not found</div>
  }

  const toggleSelect = (id: string) => {
    setSelected((prev) => prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id])
  }

  const handleExportCSV = () => {
    addToast('info', `Exporting ${shortlistedCandidates.length} candidates...`)
    setTimeout(() => {
      addToast('success', 'Export ready — shortlist.csv downloaded')
    }, 1500)
  }

  const handleExportPDF = () => {
    addToast('info', 'Generating PDF...')
    setTimeout(() => {
      addToast('success', 'PDF ready — shortlist.pdf downloaded')
    }, 1500)
  }

  return (
    <div className="min-h-screen bg-background dark">
      <Navbar />
      <main className="pt-16">
        {/* Header */}
        <div className="sticky top-16 z-40 bg-card border-b border-border">
          <div className="max-w-[1400px] mx-auto px-6 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <Link href={`/jobs/${jobId}/pipeline`} className="text-muted-foreground hover:text-foreground transition-colors">
                  <ArrowLeft className="size-5" />
                </Link>
                <div>
                  <h1 className="text-lg font-semibold text-foreground">{job.title}</h1>
                  <p className="text-sm text-muted-foreground">Shortlist ({shortlistedCandidates.length})</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" onClick={handleExportCSV} className="border-border text-foreground">
                  <Download className="size-4 mr-2" />
                  Export CSV
                </Button>
                <Button variant="outline" onClick={handleExportPDF} className="border-border text-foreground">
                  <FileText className="size-4 mr-2" />
                  Export PDF
                </Button>
                <Button className="bg-primary hover:bg-primary/90">
                  <Calendar className="size-4 mr-2" />
                  Schedule Interviews
                </Button>
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-[1400px] mx-auto px-6 py-6">
          <Tabs defaultValue="shortlisted">
            <TabsList className="bg-secondary mb-6">
              <TabsTrigger value="shortlisted">Shortlisted ({shortlistedCandidates.length})</TabsTrigger>
              <TabsTrigger value="skipped">Skipped ({skippedCandidates.length})</TabsTrigger>
              <TabsTrigger value="all">All Actioned ({allActioned.length})</TabsTrigger>
            </TabsList>

            <TabsContent value="shortlisted">
              {shortlistedCandidates.length === 0 ? (
                <EmptyState type="shortlist" jobId={jobId} />
              ) : (
                <div className="space-y-3">
                  {shortlistedCandidates.map((c) => (
                    <ShortlistCard
                      key={c.id}
                      candidate={c}
                      jobId={jobId}
                      isSelected={selected.includes(c.id)}
                      onToggle={() => toggleSelect(c.id)}
                      onRemove={() => setConfirmRemove(c.id)}
                    />
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="skipped">
              {skippedCandidates.length === 0 ? (
                <EmptyState type="skipped" jobId={jobId} />
              ) : (
                <div className="space-y-3">
                  {skippedCandidates.map((c) => (
                    <SkippedCard key={c.id} candidate={c} />
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="all">
              <div className="space-y-3">
                {allActioned.map((c) => (
                  'shortlistedAt' in c ? (
                    <ShortlistCard
                      key={c.id}
                      candidate={c}
                      jobId={jobId}
                      isSelected={selected.includes(c.id)}
                      onToggle={() => toggleSelect(c.id)}
                      onRemove={() => setConfirmRemove(c.id)}
                    />
                  ) : (
                    <SkippedCard key={c.id} candidate={c} />
                  )
                ))}
              </div>
            </TabsContent>
          </Tabs>

          {/* Bulk Actions */}
          {selected.length > 0 && (
            <div className="fixed bottom-0 left-0 right-0 bg-card border-t border-border py-3 z-50">
              <div className="max-w-[1400px] mx-auto px-6 flex items-center justify-between">
                <span className="text-sm text-foreground">{selected.length} selected</span>
                <div className="flex items-center gap-2">
                  <Button className="bg-primary hover:bg-primary/90">Schedule Interview</Button>
                  <Button variant="outline" className="border-border text-foreground">Export Selected</Button>
                  <Button variant="ghost" className="text-destructive hover:text-destructive">Remove Selected</Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      <ConfirmModal
        isOpen={!!confirmRemove}
        onClose={() => setConfirmRemove(null)}
        onConfirm={() => {
          addToast('success', 'Removed from shortlist')
          setConfirmRemove(null)
        }}
        title="Remove from shortlist"
        description="Are you sure you want to remove this candidate from the shortlist? They will return to the pipeline."
        confirmText="Remove"
        variant="danger"
      />
    </div>
  )
}

function ShortlistCard({
  candidate,
  jobId,
  isSelected,
  onToggle,
  onRemove,
}: {
  candidate: Candidate & { shortlistedAt: string }
  jobId: string
  isSelected: boolean
  onToggle: () => void
  onRemove: () => void
}) {
  if (!candidate) return null

  return (
    <Card className="bg-card border-border py-4 hover:border-primary/50 transition-colors">
      <CardContent className="px-4 py-0">
        <div className="flex items-center gap-4">
          <Checkbox checked={isSelected} onCheckedChange={onToggle} />
          <div className="size-10 rounded-full bg-secondary flex items-center justify-center shrink-0">
            <span className="text-lg font-bold text-muted-foreground">#{candidate.rank}</span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3 mb-1">
              <h3 className="font-semibold text-foreground">{candidate.name}</h3>
              <span className="text-2xl font-bold text-foreground">{candidate.score}</span>
              <RecommendationBadge recommendation={candidate.recommendation} />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {candidate.confirmed_skills.slice(0, 3).map((skill) => (
                <SkillBadge key={skill} skill={skill} status="confirmed" />
              ))}
            </div>
          </div>
          <div className="text-right shrink-0">
            <p className="text-xs text-muted-foreground mb-2">Shortlisted {candidate.shortlistedAt}</p>
            <div className="flex items-center gap-2">
              <Button asChild variant="outline" size="sm" className="border-border text-foreground">
                <Link href={`/jobs/${jobId}/candidates/${candidate.id}`}>View Profile</Link>
              </Button>
              <Button variant="ghost" size="sm" onClick={onRemove} className="text-destructive hover:text-destructive hover:bg-destructive/10">
                <Trash2 className="size-4" />
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function SkippedCard({ candidate }: { candidate: Candidate & { skippedAt: string; reason: string } }) {
  if (!candidate) return null
  const { addToast } = useToast()

  return (
    <Card className="bg-card border-border py-4 opacity-70">
      <CardContent className="px-4 py-0">
        <div className="flex items-center gap-4">
          <div className="size-10 rounded-full bg-secondary flex items-center justify-center shrink-0">
            <span className="text-lg font-bold text-muted-foreground">#{candidate.rank}</span>
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-foreground mb-1">{candidate.name}</h3>
            <p className="text-sm text-muted-foreground">
              Score: {candidate.score} — Skipped: {candidate.reason}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-xs text-muted-foreground mb-2">Skipped {candidate.skippedAt}</p>
            <Button
              variant="outline"
              size="sm"
              className="border-border text-foreground"
              onClick={() => addToast('success', 'Restored to pipeline')}
            >
              <RotateCcw className="size-4 mr-1" />
              Restore to Pipeline
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function EmptyState({ type, jobId }: { type: 'shortlist' | 'skipped'; jobId: string }) {
  return (
    <Card className="bg-card border-border py-12">
      <CardContent className="px-4 py-0 text-center">
        <div className="size-16 rounded-full bg-secondary flex items-center justify-center mx-auto mb-4">
          <FileText className="size-8 text-muted-foreground" />
        </div>
        <h3 className="text-lg font-medium text-foreground mb-2">
          {type === 'shortlist' ? 'No candidates shortlisted yet' : 'No candidates skipped'}
        </h3>
        <p className="text-sm text-muted-foreground mb-4">
          {type === 'shortlist' ? 'Start reviewing candidates in the pipeline to build your shortlist.' : 'Skipped candidates will appear here.'}
        </p>
        <Button asChild className="bg-primary hover:bg-primary/90">
          <Link href={`/jobs/${jobId}/pipeline`}>Go to Pipeline</Link>
        </Button>
      </CardContent>
    </Card>
  )
}

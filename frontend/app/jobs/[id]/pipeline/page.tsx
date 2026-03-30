'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ArrowLeft, ChevronDown, ChevronUp, Lightbulb, AlertTriangle, Users, Github, LayoutGrid, List, Check, Loader2, X, Upload } from 'lucide-react'
import { Navbar } from '@/components/hire-signal/navbar'
import { SkillBadge } from '@/components/hire-signal/skill-badge'
import { RecommendationBadge } from '@/components/hire-signal/recommendation-badge'
import { ScoreDisplay } from '@/components/hire-signal/score-display'
import { Checkbox } from '@/components/ui/checkbox'
import { Slider } from '@/components/ui/slider'
import { Collapsible, CollapsibleTrigger } from '@/components/ui/collapsible'
import { LoaderFive } from '@/components/ui/loader'
import { PageTransition } from '@/components/hire-signal/page-transition'
import { AnimatedHeight } from '@/components/hire-signal/animated-height'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/components/hire-signal/toast-provider'
import { ConfirmModal } from '@/components/hire-signal/confirm-modal'
import { api } from '@/lib/api'
import { normalizeCandidate } from '@/lib/data'
import { supabase } from '@/lib/supabase'
import type { Candidate, Job } from '@/lib/types'

type UploadQueueItem = {
  id: string
  file: File
  error?: string
}

export default function PipelinePage() {
  const params = useParams()
  const jobId = params.id as string
  const { addToast } = useToast()
  const [loading, setLoading] = useState(true)
  const [job, setJob] = useState<Job | null>(null)
  const [allCandidates, setAllCandidates] = useState<Candidate[]>([])

  const [selectedCandidates, setSelectedCandidates] = useState<string[]>([])
  const [shortlistedIds, setShortlistedIds] = useState<string[]>([])
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards')
  const [sortBy, setSortBy] = useState<'score' | 'name' | 'date' | 'experience'>('score')
  const [filters, setFilters] = useState({
    prioritise: true,
    consider: true,
    probe: true,
    scoreRange: [0, 100] as [number, number],
    experienceRange: [0, 10] as [number, number],
  })
  const [showMobileFilters, setShowMobileFilters] = useState(false)
  const [confirmSkip, setConfirmSkip] = useState<string | null>(null)
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false)
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([])
  const [sharedGithubUrl, setSharedGithubUrl] = useState('')
  const [isUploadingResumes, setIsUploadingResumes] = useState(false)
  const [uploadProgressText, setUploadProgressText] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [tierStates, setTierStates] = useState({
    strong: true,
    good: true,
    possible: true,
    weak: true,
  })

  const loadPageData = useCallback(async () => {
    const [jobData, candidateData] = await Promise.all([api.getJob(jobId), api.listCandidates(jobId)])
    const normalized = candidateData.map(normalizeCandidate)
    setJob(jobData)
    setAllCandidates(normalized)
    setShortlistedIds(normalized.filter((cand) => cand.status === 'shortlisted').map((cand) => cand.id))
  }, [jobId])

  useEffect(() => {
    loadPageData()
      .catch((e) => addToast('error', e instanceof Error ? e.message : 'Failed to load pipeline'))
      .finally(() => setLoading(false))
  }, [addToast, loadPageData])

  useEffect(() => {
    const jobChannel = supabase
      .channel(`job-${jobId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'jobs', filter: `id=eq.${jobId}` },
        (payload) => {
          setJob((prev) =>
            prev
              ? {
                  ...prev,
                  status: (payload.new.status as string) || prev.status,
                  progress: (payload.new.progress as number) ?? prev.progress,
                  current_step: (payload.new.current_step as string) ?? prev.current_step,
                }
              : prev
          )
        }
      )
      .subscribe()

    const candidateChannel = supabase
      .channel(`candidates-${jobId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'candidates', filter: `job_id=eq.${jobId}` },
        () => {
          void api
            .listCandidates(jobId)
            .then((rows) => {
              const normalized = rows.map(normalizeCandidate)
              setAllCandidates(normalized)
              setShortlistedIds(normalized.filter((cand) => cand.status === 'shortlisted').map((cand) => cand.id))
            })
            .catch(() => {})
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(jobChannel)
      void supabase.removeChannel(candidateChannel)
    }
  }, [jobId])

  const visibleCandidates = useMemo(
    () => allCandidates.filter(
      (candidate) => candidate.status !== 'skipped' && candidate.aggregate_score !== null && candidate.aggregate_score !== undefined
    ),
    [allCandidates]
  )

  const pendingCandidates = useMemo(
    () =>
      allCandidates.filter((candidate) => {
        const parseStatus = String(candidate.parse_status || '').toLowerCase()
        const enrichmentStatus = String(candidate.enrichment_status || '').toLowerCase()
        const aggregateScore = candidate.aggregate_score
        return (
          aggregateScore === null
          || aggregateScore === undefined
          || parseStatus === 'processing'
          || enrichmentStatus === 'processing'
        )
      }),
    [allCandidates]
  )
  const activelyProcessingCandidates = useMemo(
    () =>
      allCandidates.filter((candidate) => {
        const parseStatus = String(candidate.parse_status || '').toLowerCase()
        const enrichmentStatus = String(candidate.enrichment_status || '').toLowerCase()
        return parseStatus === 'processing' || enrichmentStatus === 'processing'
      }),
    [allCandidates]
  )
  const parseProcessingCandidates = useMemo(
    () =>
      allCandidates.filter((candidate) => {
        const parseStatus = String(candidate.parse_status || '').toLowerCase()
        return parseStatus === 'processing'
      }),
    [allCandidates]
  )
  const pendingCandidateCount = pendingCandidates.length
  const processedCandidateCount = allCandidates.filter(
    (candidate) => candidate.aggregate_score !== null && candidate.aggregate_score !== undefined
  ).length
  const totalCandidateCount = allCandidates.length
  const hasCandidates = allCandidates.length > 0
  const activeParseProcessingCount = parseProcessingCandidates.length
  const isRunning = activelyProcessingCandidates.length > 0
  const processingProgress = job?.progress ?? (isRunning ? 35 : 100)
  const canScreenMore = hasCandidates && pendingCandidateCount > 0 && !isRunning

  useEffect(() => {
    if (!isRunning) return
    const interval = setInterval(() => { void loadPageData() }, 5000)
    return () => clearInterval(interval)
  }, [isRunning, loadPageData])

  const prevIsRunning = useRef(isRunning)
  useEffect(() => {
    if (prevIsRunning.current && !isRunning && !loading) {
      addToast('success', 'Processing completed for this job!')
    }
    prevIsRunning.current = isRunning
  }, [isRunning, loading, addToast])

  const filteredCandidates = useMemo(
    () =>
      visibleCandidates.filter((c) => {
        if (c.recommendation === 'Prioritise' && !filters.prioritise) return false
        if (c.recommendation === 'Consider' && !filters.consider) return false
        if (c.recommendation === 'Probe Before Deciding' && !filters.probe) return false
        if (c.score < filters.scoreRange[0] || c.score > filters.scoreRange[1]) return false
        if (c.years < filters.experienceRange[0] || c.years > filters.experienceRange[1]) return false
        return true
      }),
    [visibleCandidates, filters]
  )

  const sortedCandidates = useMemo(
    () =>
      [...filteredCandidates].sort((a, b) => {
        if (sortBy === 'score') return b.score - a.score
        if (sortBy === 'name') return a.name.localeCompare(b.name)
        if (sortBy === 'experience') return b.years - a.years
        if (sortBy === 'date') return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
        return 0
      }),
    [filteredCandidates, sortBy]
  )

  const tiers = useMemo(() => {
    const scored = [...sortedCandidates].sort((a, b) => b.score - a.score)
    const total = scored.length
    if (total === 0) return { strong: [], good: [], possible: [], weak: [] }
    const q1 = Math.ceil(total * 0.25)
    const q2 = Math.ceil(total * 0.50)
    const q3 = Math.ceil(total * 0.75)
    return {
      strong: scored.slice(0, q1),
      good: scored.slice(q1, q2),
      possible: scored.slice(q2, q3),
      weak: scored.slice(q3),
    }
  }, [sortedCandidates])

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <LoaderFive text="Loading pipeline..." />
      </div>
    )
  }

  if (!job) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="bg-card rounded-2xl p-12 text-center shadow-card border border-border">
          <p className="text-heading font-semibold text-foreground">Job not found</p>
          <Link href="/dashboard" className="mt-4 inline-block text-sm text-primary hover:underline">
            ← Back to Dashboard
          </Link>
        </div>
      </div>
    )
  }

  const avgScore = visibleCandidates.length > 0
    ? Math.round(visibleCandidates.reduce((sum, c) => sum + c.score, 0) / visibleCandidates.length)
    : 0
  const topScore = visibleCandidates.length > 0
    ? Math.max(...visibleCandidates.map((c) => c.score))
    : 0

  const toggleCandidate = (id: string) => {
    setSelectedCandidates((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    )
  }

  const handleShortlist = async (id: string) => {
    setShortlistedIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
    setAllCandidates((prev) => prev.map((c) => (c.id === id ? { ...c, status: 'shortlisted' } : c)))
    try {
      await api.shortlistCandidate(jobId, id)
      addToast('success', 'Added to shortlist')
    } catch {
      setShortlistedIds((prev) => prev.filter((candId) => candId !== id))
      setAllCandidates((prev) => prev.map((c) => (c.id === id ? { ...c, status: 'active' } : c)))
      addToast('error', 'Failed to shortlist candidate')
    }
  }

  const handleSkip = (candidate: Candidate) => { setConfirmSkip(candidate.id) }

  const confirmSkipCandidate = async () => {
    if (!confirmSkip) return
    const candidateId = confirmSkip
    setAllCandidates((prev) => prev.map((c) => (c.id === candidateId ? { ...c, status: 'skipped' } : c)))
    setShortlistedIds((prev) => prev.filter((id) => id !== candidateId))
    try {
      await api.skipCandidate(jobId, candidateId)
      addToast('warning', 'Candidate skipped')
    } catch {
      setAllCandidates((prev) => prev.map((c) => (c.id === candidateId ? { ...c, status: 'active' } : c)))
      addToast('error', 'Failed to skip candidate')
    } finally {
      setConfirmSkip(null)
    }
  }

  const handleScreenMore = async () => {
    if (!hasCandidates) { setIsUploadModalOpen(true); addToast('info', 'No candidates found. Upload resumes first.'); return }
    if (pendingCandidateCount === 0) { addToast('info', 'All candidates are already screened.'); return }
    if (isRunning) { addToast('info', 'Screening is already in progress.'); return }
    try {
      const response = await api.screenJob(jobId)
      if (response.status === 'complete') {
        setJob((prev) => prev ? { ...prev, status: 'complete', progress: 100, current_step: 'Screening complete' } : prev)
        addToast('info', response.message || 'All candidates are already screened.')
        return
      }
      if (response.status === 'idle') { setIsUploadModalOpen(true); addToast('info', response.message || 'No candidates to screen. Upload resumes first.'); return }
      setJob((prev) => prev ? { ...prev, status: 'processing', progress: Math.max(prev.progress || 0, 35), current_step: 'Screening candidates' } : prev)
      addToast('info', response.message || 'Screening started')
    } catch (e) {
      addToast('error', e instanceof Error ? e.message : 'Failed to start screening')
    }
  }

  const resetFilters = () => {
    setFilters({ prioritise: true, consider: true, probe: true, scoreRange: [0, 100], experienceRange: [0, 10] })
  }

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  const appendFiles = (files: FileList | File[]) => {
    const incoming = Array.from(files)
    if (incoming.length === 0) return
    const allowed = incoming.filter((file) => {
      const lower = file.name.toLowerCase()
      return lower.endsWith('.pdf') || lower.endsWith('.docx')
    })
    const rejectedCount = incoming.length - allowed.length
    if (rejectedCount > 0) addToast('warning', `${rejectedCount} file(s) skipped. Only .pdf and .docx are allowed.`)
    if (allowed.length === 0) return
    setUploadQueue((prev) => [...prev, ...allowed.map((file) => ({ id: `${file.name}-${file.size}-${Date.now()}-${Math.random()}`, file }))])
  }

  const removeQueuedFile = (id: string) => { setUploadQueue((prev) => prev.filter((item) => item.id !== id)) }

  const uploadSingleQueuedFile = async (item: UploadQueueItem) => {
    setUploadQueue((prev) => prev.map((queued) => (queued.id === item.id ? { ...queued, error: undefined } : queued)))
    setIsUploadingResumes(true)
    setUploadProgressText(`Uploading ${item.file.name}...`)
    try {
      await api.uploadResume(jobId, item.file, sharedGithubUrl.trim() || undefined)
      setUploadQueue((prev) => prev.filter((queued) => queued.id !== item.id))
      addToast('success', `${item.file.name} queued for screening`)
      void loadPageData()
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Upload failed'
      setUploadQueue((prev) => prev.map((queued) => (queued.id === item.id ? { ...queued, error: message } : queued)))
    } finally {
      setIsUploadingResumes(false)
      setUploadProgressText('')
    }
  }

  const handleStartResumeUpload = async () => {
    if (uploadQueue.length === 0) return
    setIsUploadingResumes(true)
    const queueSnapshot = [...uploadQueue]
    let successCount = 0
    let failedCount = 0
    try {
      for (let i = 0; i < queueSnapshot.length; i += 1) {
        const item = queueSnapshot[i]
        setUploadProgressText(`Uploading resume ${i + 1} of ${queueSnapshot.length}...`)
        try {
          await api.uploadResume(jobId, item.file, sharedGithubUrl.trim() || undefined)
          successCount += 1
          setUploadQueue((prev) => prev.filter((queued) => queued.id !== item.id))
        } catch (e) {
          failedCount += 1
          const message = e instanceof Error ? e.message : 'Upload failed'
          setUploadQueue((prev) => prev.map((queued) => (queued.id === item.id ? { ...queued, error: message } : queued)))
        }
      }
    } finally {
      setIsUploadingResumes(false)
      setUploadProgressText('')
    }
    if (successCount > 0) { addToast('success', `${successCount} resume${successCount === 1 ? '' : 's'} queued for screening`); void loadPageData() }
    if (failedCount > 0) { addToast('error', `${failedCount} file${failedCount === 1 ? '' : 's'} failed. Retry them below.`) }
    else { setIsUploadModalOpen(false); setUploadQueue([]); setSharedGithubUrl('') }
  }

  const handleResumeDrop = (e: DragEvent<HTMLDivElement>) => { e.preventDefault(); appendFiles(e.dataTransfer.files) }
  const handleResumeFileSelect = (e: ChangeEvent<HTMLInputElement>) => { if (!e.target.files) return; appendFiles(e.target.files); e.target.value = '' }
  const handleUploadDialogChange = (open: boolean) => {
    if (isUploadingResumes && !open) return
    setIsUploadModalOpen(open)
    if (!open) { setUploadQueue([]); setSharedGithubUrl(''); setUploadProgressText('') }
  }

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <PageTransition>
        <main className="pt-16">
          {/* Sticky Header */}
          <div className="sticky top-16 z-40 bg-card border-b border-border shadow-sm">
            <div className="max-w-[1280px] mx-auto px-6 py-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <Link href="/dashboard" className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-background transition-all">
                    <ArrowLeft size={18} />
                  </Link>
                  <div>
                    <h1 className="text-heading font-semibold text-foreground">{job.title}</h1>
                    <p className="text-sm text-muted-foreground">{visibleCandidates.length} candidates</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                    className="bg-card border border-border rounded-lg px-4 py-2.5 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary text-sm transition-all duration-150"
                  >
                    <option value="score">Sort by Score</option>
                    <option value="name">Sort by Name</option>
                    <option value="experience">Sort by Experience</option>
                    <option value="date">Sort by Date Added</option>
                  </select>
                  <div className="flex items-center border border-border rounded-lg overflow-hidden">
                    <button
                      onClick={() => setViewMode('cards')}
                      className={`p-2.5 transition-all ${viewMode === 'cards' ? 'bg-primary text-white' : 'bg-card text-muted-foreground hover:text-foreground'}`}
                    >
                      <LayoutGrid size={14} />
                    </button>
                    <button
                      onClick={() => setViewMode('table')}
                      className={`p-2.5 transition-all ${viewMode === 'table' ? 'bg-primary text-white' : 'bg-card text-muted-foreground hover:text-foreground'}`}
                    >
                      <List size={14} />
                    </button>
                  </div>
                  <button
                    onClick={() => setIsUploadModalOpen(true)}
                    className="hidden sm:inline-flex items-center gap-2 border border-primary text-primary hover:bg-primary/5 px-5 py-2.5 rounded-lg font-medium text-sm transition-all"
                  >
                    <Upload size={14} />
                    Upload Resumes
                  </button>
                  <button
                    onClick={handleScreenMore}
                    disabled={!canScreenMore}
                    className="bg-primary text-white hover:bg-primary/90 active:scale-[0.98] px-5 py-2.5 rounded-lg font-medium text-sm transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isRunning ? 'Screening...' : pendingCandidateCount === 0 && hasCandidates ? 'All Screened' : 'Screen Candidates'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Pool Stats Bar */}
          <div className="bg-card border-b border-border py-3">
            <div className="max-w-[1280px] mx-auto px-6">
              <div className="flex items-center gap-6 text-sm flex-wrap">
                <div className="flex items-center gap-2">
                  <Users size={14} className="text-muted-foreground" />
                  <span className="text-muted-foreground">Total</span>
                  <span className="font-semibold text-foreground">{visibleCandidates.length}</span>
                </div>
                <span className="text-border">|</span>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-success" />
                  <span className="text-muted-foreground">Prioritise</span>
                  <span className="font-semibold text-foreground">{job.prioritise}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-warning" />
                  <span className="text-muted-foreground">Consider</span>
                  <span className="font-semibold text-foreground">{job.consider}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-destructive" />
                  <span className="text-muted-foreground">Probe</span>
                  <span className="font-semibold text-foreground">{job.probe}</span>
                </div>
                <div className="ml-auto flex items-center gap-6">
                  <div><span className="text-muted-foreground">Avg Score </span><span className="font-semibold text-foreground">{avgScore}/100</span></div>
                  <div><span className="text-muted-foreground">Top Score </span><span className="font-semibold text-foreground">{topScore}/100</span></div>
                </div>
              </div>
            </div>
          </div>

          {/* Running Banner */}
          {isRunning && (
            <div className="bg-primary/5 border-b border-primary/10">
              <div className="max-w-[1280px] mx-auto px-6 py-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="w-3 h-3 bg-primary rounded-full animate-pulse" />
                    <span className="text-sm font-medium text-foreground">
                      Screening in progress — {pendingCandidateCount} candidate{pendingCandidateCount === 1 ? '' : 's'} currently processing
                    </span>
                  </div>
                  {activeParseProcessingCount > 0 && (
                    <span className="text-xs text-muted-foreground">
                      {activeParseProcessingCount} candidate{activeParseProcessingCount === 1 ? '' : 's'} actively parsing
                    </span>
                  )}
                </div>
                <div className="mt-2 h-2 rounded-full bg-primary/10 overflow-hidden">
                  <div className="h-full bg-primary rounded-full transition-all duration-500" style={{ width: `${processingProgress}%` }} />
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {job.current_step ? `Current step: ${job.current_step}` : 'Analysing candidates...'}
                </p>
              </div>
            </div>
          )}

          {/* Main Content: Sidebar + List */}
          <div className="max-w-[1280px] mx-auto px-6 py-6">
            <div className="flex gap-6">
              {/* Filter Sidebar */}
              <aside className="w-[260px] shrink-0 hidden md:block">
                <div className="bg-card rounded-2xl shadow-card border border-border p-5 sticky top-40 space-y-6">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">Recommendation</h3>
                    <div className="space-y-2.5">
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <Checkbox checked={filters.prioritise} onCheckedChange={(checked) => setFilters((f) => ({ ...f, prioritise: !!checked }))} />
                        <span className="w-2.5 h-2.5 rounded bg-success" />
                        <span className="text-sm text-foreground">Prioritise</span>
                      </label>
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <Checkbox checked={filters.consider} onCheckedChange={(checked) => setFilters((f) => ({ ...f, consider: !!checked }))} />
                        <span className="w-2.5 h-2.5 rounded bg-warning" />
                        <span className="text-sm text-foreground">Consider</span>
                      </label>
                      <label className="flex items-center gap-2.5 cursor-pointer">
                        <Checkbox checked={filters.probe} onCheckedChange={(checked) => setFilters((f) => ({ ...f, probe: !!checked }))} />
                        <span className="w-2.5 h-2.5 rounded bg-destructive" />
                        <span className="text-sm text-foreground">Probe Before Deciding</span>
                      </label>
                    </div>
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-1">Score Range</h3>
                    <p className="text-xs font-medium text-primary mb-3">{filters.scoreRange[0]} – {filters.scoreRange[1]}</p>
                    <Slider value={filters.scoreRange} onValueChange={(value) => setFilters((f) => ({ ...f, scoreRange: value as [number, number] }))} min={0} max={100} step={1} />
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-1">Experience</h3>
                    <p className="text-xs font-medium text-primary mb-3">{filters.experienceRange[0]} – {filters.experienceRange[1]} years</p>
                    <Slider value={filters.experienceRange} onValueChange={(value) => setFilters((f) => ({ ...f, experienceRange: value as [number, number] }))} min={0} max={10} step={0.5} />
                  </div>
                  <button onClick={resetFilters} className="text-xs text-primary hover:underline cursor-pointer">Reset Filters</button>
                </div>
              </aside>

              {/* Mobile Filters Button */}
              <button
                className="md:hidden fixed bottom-20 left-4 z-40 bg-card border border-border rounded-lg px-4 py-2.5 text-sm text-foreground shadow-card"
                onClick={() => setShowMobileFilters(true)}
              >
                Filters
              </button>

              {/* Candidate List */}
              <div className="flex-1 space-y-3">
                {/* Processing cards */}
                {isRunning && (
                  <div className="space-y-3 mb-4">
                    <div className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Currently Processing</div>
                    {activelyProcessingCandidates.length > 0 ? activelyProcessingCandidates.map((c) => (
                      <div key={c.id} className="bg-card rounded-2xl shadow-card border border-border p-5 animate-pulse">
                        <div className="flex items-start gap-4">
                          <div className="w-10 h-10 rounded-full bg-background flex justify-center items-center text-muted-foreground font-semibold text-sm">
                            {c.name ? c.name.charAt(0).toUpperCase() : '?'}
                          </div>
                          <div className="flex-1 space-y-2 py-1">
                            <div className="text-sm font-medium text-foreground">{c.name || 'Parsing resume...'}</div>
                            <div className="text-xs text-muted-foreground">{c.email || 'Extracting details...'}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Loader2 className="size-4 text-primary animate-spin" />
                            <span className="text-xs text-muted-foreground">
                              {c.parse_status === 'processing' ? 'Parsing...' : 'Enriching...'}
                            </span>
                          </div>
                        </div>
                      </div>
                    )) : [1].map((i) => (
                      <div key={i} className="bg-card rounded-2xl shadow-card border border-border p-5 animate-pulse">
                        <div className="flex items-start gap-4">
                          <div className="w-10 h-10 rounded-full bg-background" />
                          <div className="flex-1 space-y-3">
                            <div className="h-4 bg-background rounded w-32" />
                            <div className="h-3 bg-background rounded w-48" />
                          </div>
                          <div className="flex items-center gap-2">
                            <Loader2 className="size-4 text-primary animate-spin" />
                            <span className="text-xs text-muted-foreground">Starting...</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {viewMode === 'cards' ? (
                  <>
                    <TierSection title="Strong Fit" candidates={tiers.strong} isOpen={tierStates.strong}
                      onToggle={() => setTierStates((s) => ({ ...s, strong: !s.strong }))}
                      selectedCandidates={selectedCandidates} onToggleCandidate={toggleCandidate}
                      jobId={jobId} shortlistedIds={shortlistedIds} onShortlist={handleShortlist} onSkip={handleSkip} />
                    <TierSection title="Good Fit" candidates={tiers.good} isOpen={tierStates.good}
                      onToggle={() => setTierStates((s) => ({ ...s, good: !s.good }))}
                      selectedCandidates={selectedCandidates} onToggleCandidate={toggleCandidate}
                      jobId={jobId} shortlistedIds={shortlistedIds} onShortlist={handleShortlist} onSkip={handleSkip} />
                    <TierSection title="Possible Fit" candidates={tiers.possible} isOpen={tierStates.possible}
                      onToggle={() => setTierStates((s) => ({ ...s, possible: !s.possible }))}
                      selectedCandidates={selectedCandidates} onToggleCandidate={toggleCandidate}
                      jobId={jobId} shortlistedIds={shortlistedIds} onShortlist={handleShortlist} onSkip={handleSkip} />
                    <TierSection title="Weak Fit" candidates={tiers.weak} isOpen={tierStates.weak}
                      onToggle={() => setTierStates((s) => ({ ...s, weak: !s.weak }))}
                      selectedCandidates={selectedCandidates} onToggleCandidate={toggleCandidate}
                      jobId={jobId} shortlistedIds={shortlistedIds} onShortlist={handleShortlist} onSkip={handleSkip} />
                  </>
                ) : (
                  <TableView candidates={sortedCandidates} jobId={jobId} shortlistedIds={shortlistedIds} onShortlist={handleShortlist} onSkip={handleSkip} />
                )}
              </div>
            </div>
          </div>

          {/* Compare Bar */}
          {selectedCandidates.length === 2 && (
            <div className="fixed bottom-0 left-0 right-0 bg-card border-t border-border shadow-card-lg py-3 z-50">
              <div className="max-w-[1280px] mx-auto px-6 flex items-center justify-between">
                <span className="text-sm text-foreground">2 candidates selected</span>
                <Link
                  href={`/jobs/${jobId}/compare?a=${selectedCandidates[0]}&b=${selectedCandidates[1]}`}
                  className="bg-primary text-white hover:bg-primary/90 active:scale-[0.98] px-5 py-2.5 rounded-lg font-medium text-sm transition-all duration-150"
                >
                  Compare
                </Link>
              </div>
            </div>
          )}
        </main>
      </PageTransition>

      <ConfirmModal isOpen={!!confirmSkip} onClose={() => setConfirmSkip(null)} onConfirm={confirmSkipCandidate}
        title="Skip candidate?" description="Are you sure you want to skip this candidate? This cannot be undone."
        confirmText="Skip" variant="danger" />

      {/* Upload Modal */}
      <Dialog open={isUploadModalOpen} onOpenChange={handleUploadDialogChange}>
        <DialogContent className="sm:max-w-2xl bg-card rounded-2xl shadow-card-lg border border-border">
          <DialogHeader>
            <DialogTitle className="text-foreground">Upload Resumes</DialogTitle>
            <p className="text-sm text-muted-foreground">Upload one or more resumes to screen for this job</p>
          </DialogHeader>
          <div className="space-y-4">
            <div
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleResumeDrop}
              className="border-2 border-dashed border-border hover:border-primary bg-background rounded-xl p-8 text-center cursor-pointer transition-colors"
            >
              <input ref={fileInputRef} type="file" multiple accept=".pdf,.docx" onChange={handleResumeFileSelect} className="hidden" />
              <Upload className="size-8 mx-auto text-muted-foreground mb-2" />
              {uploadQueue.length > 0 ? (
                <p className="text-sm text-foreground">{uploadQueue.length} file{uploadQueue.length === 1 ? '' : 's'} selected</p>
              ) : (
                <>
                  <p className="text-sm text-foreground">Drop resumes here or click to upload</p>
                  <p className="text-xs text-muted-foreground mt-1">PDF or DOCX</p>
                </>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-foreground mb-1.5">GitHub Profile URL (optional)</label>
              <input
                type="url" value={sharedGithubUrl} onChange={(e) => setSharedGithubUrl(e.target.value)}
                className="w-full bg-card border border-border rounded-lg px-4 py-2.5 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary text-sm transition-all duration-150"
                placeholder="https://github.com/username"
              />
              <p className="text-xs text-muted-foreground mt-1.5">Applied to all uploaded resumes. Candidates can also provide their own.</p>
            </div>
            {uploadQueue.length > 0 && (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {uploadQueue.map((item) => (
                  <div key={item.id} className="bg-background rounded-lg border border-border p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm text-foreground break-all">{item.file.name}</p>
                        <p className="text-xs text-muted-foreground">{formatFileSize(item.file.size)}</p>
                      </div>
                      <button type="button" onClick={() => removeQueuedFile(item.id)} disabled={isUploadingResumes}
                        className="text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50" aria-label={`Remove ${item.file.name}`}>
                        <X size={14} />
                      </button>
                    </div>
                    {item.error && (
                      <div className="mt-2 flex items-center justify-between gap-3">
                        <p className="text-xs text-destructive">{item.error}</p>
                        <button type="button" disabled={isUploadingResumes}
                          onClick={() => { void uploadSingleQueuedFile(item) }}
                          className="text-xs font-medium text-primary hover:underline disabled:opacity-50">
                          Retry
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            {uploadProgressText && <p className="text-sm text-muted-foreground">{uploadProgressText}</p>}
            <div className="flex items-center justify-end gap-2">
              <button type="button" onClick={() => handleUploadDialogChange(false)} disabled={isUploadingResumes}
                className="border border-primary text-primary hover:bg-primary/5 px-5 py-2.5 rounded-lg font-medium text-sm transition-all disabled:opacity-50">
                Cancel
              </button>
              <button type="button" onClick={() => { void handleStartResumeUpload() }}
                disabled={uploadQueue.length === 0 || isUploadingResumes}
                className="bg-primary text-white hover:bg-primary/90 active:scale-[0.98] px-5 py-2.5 rounded-lg font-medium text-sm transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed">
                {isUploadingResumes ? 'Uploading...' : 'Start Screening'}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   TIER SECTION
   ═══════════════════════════════════════════════════════════════ */

function TierSection({ title, candidates, isOpen, onToggle, selectedCandidates, onToggleCandidate, jobId, shortlistedIds, onShortlist, onSkip }: {
  title: string; candidates: Candidate[]; isOpen: boolean; onToggle: () => void
  selectedCandidates: string[]; onToggleCandidate: (id: string) => void
  jobId: string; shortlistedIds: string[]; onShortlist: (id: string) => void; onSkip: (candidate: Candidate) => void
}) {
  return (
    <Collapsible open={isOpen} onOpenChange={onToggle}>
      <CollapsibleTrigger className="w-full">
        <div className="flex items-center justify-between bg-card rounded-xl px-4 py-3 border border-border hover:shadow-card transition-shadow mb-2">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-foreground">{title}</span>
            <span className="bg-background text-muted-foreground px-2 py-0.5 rounded-full text-xs font-medium">{candidates.length}</span>
          </div>
          {isOpen ? <ChevronUp size={16} className="text-muted-foreground" /> : <ChevronDown size={16} className="text-muted-foreground" />}
        </div>
      </CollapsibleTrigger>
      <AnimatedHeight isOpen={isOpen}>
        {candidates.length === 0 ? (
          <div className="py-6 text-center text-muted-foreground text-sm">No candidates in this tier</div>
        ) : (
          <div className="space-y-3 mb-4">
            {candidates.map((candidate) => (
              <CandidateCard key={candidate.id} candidate={candidate}
                isSelected={selectedCandidates.includes(candidate.id)}
                onToggleSelect={() => onToggleCandidate(candidate.id)}
                jobId={jobId} isShortlisted={shortlistedIds.includes(candidate.id)}
                onShortlist={() => onShortlist(candidate.id)} onSkip={() => onSkip(candidate)} />
            ))}
          </div>
        )}
      </AnimatedHeight>
    </Collapsible>
  )
}

/* ═══════════════════════════════════════════════════════════════
   CANDIDATE CARD
   ═══════════════════════════════════════════════════════════════ */

function CandidateCard({ candidate, isSelected, onToggleSelect, jobId, isShortlisted, onShortlist, onSkip }: {
  candidate: Candidate; isSelected: boolean; onToggleSelect: () => void
  jobId: string; isShortlisted: boolean; onShortlist: () => void; onSkip: () => void
}) {
  const [isShortlisting, setIsShortlisting] = useState(false)
  const handleShortlist = () => { setIsShortlisting(true); setTimeout(() => { setIsShortlisting(false); onShortlist() }, 500) }

  const allSkills = [
    ...candidate.confirmed_skills.slice(0, 2).map((s) => ({ skill: s, status: 'CONFIRMED' as const })),
    ...candidate.unverifiable_skills.slice(0, 2).map((s) => ({ skill: s, status: 'UNVERIFIABLE' as const })),
    ...candidate.gap_skills.slice(0, 2).map((s) => ({ skill: s, status: 'UNVERIFIED' as const })),
  ].slice(0, 6)

  return (
    <div className="bg-card rounded-2xl shadow-card border border-border hover:shadow-card-md hover:border-primary/20 hover:-translate-y-1 transition-all duration-200 p-5 group">
      <div className="flex items-start gap-4">
        {/* Col 1: Checkbox + Rank */}
        <div className="flex flex-col items-center gap-2 pt-1">
          <Checkbox checked={isSelected} onCheckedChange={onToggleSelect} />
          <span className="text-sm font-bold text-muted-foreground">#{candidate.rank}</span>
        </div>

        {/* Col 2: Main Info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 mb-1 flex-wrap">
            <h3 className="text-base font-semibold text-foreground">{candidate.name}</h3>
            <RecommendationBadge recommendation={candidate.recommendation} />
            {candidate.github_url && (
              <a href={candidate.github_url} target="_blank" rel="noopener noreferrer"
                className="text-muted-foreground hover:text-primary transition-colors" title="View GitHub">
                <Github size={14} />
              </a>
            )}
          </div>
          <p className="text-sm text-muted-foreground mb-3">
            {candidate.title} · {candidate.company} · {candidate.years} years
          </p>

          {/* Score bars */}
          <div className="flex items-center gap-6 mb-3">
            <div className="flex-1 max-w-32">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-muted-foreground">Technical</span>
                <span className="font-medium text-foreground">{candidate.technical}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-background overflow-hidden">
                <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${candidate.technical}%` }} />
              </div>
            </div>
            <div className="flex-1 max-w-32">
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-muted-foreground">Meta</span>
                <span className="font-medium text-foreground">{candidate.meta}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-background overflow-hidden">
                <div className="h-full bg-secondary rounded-full transition-all" style={{ width: `${candidate.meta}%` }} />
              </div>
            </div>
          </div>

          {/* Skills */}
          <div className="flex flex-wrap gap-1.5 mb-3">
            {allSkills.map(({ skill, status }) => (
              <SkillBadge key={skill} skill={skill} status={status} />
            ))}
          </div>

          {/* Signals — hidden on mobile */}
          <div className="space-y-1.5 hidden md:block">
            {candidate.standout && (
              <div className="flex items-start gap-2 text-sm">
                <Lightbulb size={14} className="text-success shrink-0 mt-0.5" />
                <span className="text-muted-foreground">{candidate.standout}</span>
              </div>
            )}
            {candidate.concern && (
              <div className="flex items-start gap-2 text-sm">
                <AlertTriangle size={14} className="text-warning shrink-0 mt-0.5" />
                <span className="text-muted-foreground">{candidate.concern}</span>
              </div>
            )}
          </div>
        </div>

        {/* Col 3: Score + Actions */}
        <div className="shrink-0 flex flex-col items-center gap-3">
          <ScoreDisplay score={candidate.score} size="lg" />
          <div className="flex flex-col gap-1.5 w-full">
            <Link href={`/jobs/${jobId}/candidates/${candidate.id}`}
              className="inline-flex items-center justify-center border border-primary text-primary hover:bg-primary/5 px-3 py-1.5 rounded-lg font-medium text-xs transition-all w-full">
              View Profile
            </Link>
            {isShortlisted ? (
              <span className="inline-flex items-center justify-center gap-1 bg-success/10 text-success px-3 py-1.5 rounded-lg text-xs font-medium w-full">
                <Check size={12} /> Shortlisted
              </span>
            ) : (
              <button onClick={handleShortlist} disabled={isShortlisting}
                className="bg-primary text-white hover:bg-primary/90 active:scale-[0.98] px-3 py-1.5 rounded-lg font-medium text-xs transition-all w-full disabled:opacity-50">
                {isShortlisting ? <Loader2 className="size-3 animate-spin mx-auto" /> : 'Shortlist'}
              </button>
            )}
            <button onClick={onSkip}
              className="text-destructive hover:bg-destructive/10 px-3 py-1.5 rounded-lg text-xs font-medium transition-all w-full hidden md:block">
              Skip
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/* ═══════════════════════════════════════════════════════════════
   TABLE VIEW
   ═══════════════════════════════════════════════════════════════ */

function TableView({ candidates, jobId, shortlistedIds, onShortlist, onSkip }: {
  candidates: Candidate[]; jobId: string; shortlistedIds: string[]
  onShortlist: (id: string) => void; onSkip: (candidate: Candidate) => void
}) {
  return (
    <div className="bg-card rounded-2xl shadow-card border border-border overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="bg-background">
              <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Rank</th>
              <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Name</th>
              <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Role</th>
              <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Score</th>
              <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Tech%</th>
              <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Meta%</th>
              <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recommendation</th>
              <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Skills</th>
              <th className="text-right px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Actions</th>
            </tr>
          </thead>
          <tbody>
            {candidates.map((c) => (
              <tr key={c.id} className="border-b border-border last:border-0 hover:bg-background transition-colors">
                <td className="px-4 py-3 text-sm font-bold text-muted-foreground">#{c.rank}</td>
                <td className="px-4 py-3">
                  <Link href={`/jobs/${jobId}/candidates/${c.id}`} className="text-sm font-medium text-foreground hover:text-primary transition-colors">
                    {c.name}
                  </Link>
                </td>
                <td className="px-4 py-3 text-sm text-muted-foreground">{c.title}</td>
                <td className="px-4 py-3 text-sm font-bold text-foreground">{c.score}</td>
                <td className="px-4 py-3 text-sm text-muted-foreground">{c.technical}%</td>
                <td className="px-4 py-3 text-sm text-muted-foreground">{c.meta}%</td>
                <td className="px-4 py-3"><RecommendationBadge recommendation={c.recommendation} /></td>
                <td className="px-4 py-3">
                  <div className="flex gap-1">
                    {c.confirmed_skills.slice(0, 2).map((s) => (<SkillBadge key={s} skill={s} status="CONFIRMED" />))}
                  </div>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex items-center justify-end gap-1">
                    {shortlistedIds.includes(c.id) ? (
                      <span className="text-xs text-success flex items-center gap-1 font-medium">
                        <Check size={12} /> Shortlisted
                      </span>
                    ) : (
                      <>
                        <button onClick={() => onShortlist(c.id)}
                          className="text-muted-foreground hover:text-foreground hover:bg-background px-2 py-1 rounded text-xs font-medium transition-all">
                          Shortlist
                        </button>
                        <button onClick={() => onSkip(c)}
                          className="text-destructive hover:bg-destructive/10 px-2 py-1 rounded text-xs font-medium transition-all">
                          Skip
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

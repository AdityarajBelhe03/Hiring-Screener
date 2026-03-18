'use client'

import { useEffect, useRef, useState } from 'react'
import { useParams } from 'next/navigation'
import { Upload, Github, Lock, Check } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { api } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import { useToast } from '@/components/hire-signal/toast-provider'

const analysisSteps = ['Parsing Resume', 'Checking GitHub', 'Scoring', 'Done']

function getProgressFromStep(step: string | undefined) {
  if (!step) return { progress: 15, index: 0 }
  const text = step.toLowerCase()
  if (text.includes('processing') || text.includes('parse')) return { progress: 25, index: 0 }
  if (text.includes('github') || text.includes('enrichment')) return { progress: 50, index: 1 }
  if (text.includes('score') || text.includes('chain')) return { progress: 75, index: 2 }
  if (text.includes('complete') || text.includes('parsed')) return { progress: 100, index: 3 }
  return { progress: 35, index: 1 }
}

export default function ApplyPage() {
  const params = useParams()
  const jobId = params.jobId as string
  const { addToast } = useToast()

  const [jobInfo, setJobInfo] = useState<{ title: string; company: string; summary: string } | null>(null)
  const [jobNotFound, setJobNotFound] = useState(false)

  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phone: '',
    linkedin: '',
    github: '',
    coverNote: '',
  })
  const [resumeFile, setResumeFile] = useState<File | null>(null)

  const [stage, setStage] = useState<'form' | 'processing' | 'success'>('form')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [analysisProgress, setAnalysisProgress] = useState(0)
  const [currentStep, setCurrentStep] = useState(0)
  const [candidateId, setCandidateId] = useState('')

  const fileInputRef = useRef<HTMLInputElement>(null)
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null)

  useEffect(() => {
    api
      .getJobPublic(jobId)
      .then((res) => setJobInfo(res))
      .catch(() => setJobNotFound(true))
  }, [jobId])

  useEffect(() => {
    return () => {
      if (channelRef.current) {
        void supabase.removeChannel(channelRef.current)
      }
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!resumeFile) {
      addToast('warning', 'Please upload a resume file')
      return
    }

    setIsSubmitting(true)

    const payload = new FormData()
    payload.append('name', formData.fullName)
    payload.append('email', formData.email)
    if (formData.phone) payload.append('phone', formData.phone)
    if (formData.linkedin) payload.append('linkedin', formData.linkedin)
    if (formData.github) payload.append('github_url', formData.github)
    payload.append('file', resumeFile)
    if (formData.coverNote) payload.append('cover_note', formData.coverNote)

    try {
      const result = await api.submitApplication(jobId, payload)
      setCandidateId(result.candidate_id)
      setStage('processing')

      const initial = getProgressFromStep('processing')
      setAnalysisProgress(initial.progress)
      setCurrentStep(initial.index)

      const channel = supabase
        .channel(`apply-${result.candidate_id}`)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'candidates',
            filter: `id=eq.${result.candidate_id}`,
          },
          (payloadEvent) => {
            const stepName = String(payloadEvent.new.parse_status || payloadEvent.new.enrichment_status || 'processing')
            const mapping = getProgressFromStep(stepName)
            setAnalysisProgress(mapping.progress)
            setCurrentStep(mapping.index)

            if (payloadEvent.new.aggregate_score !== null && payloadEvent.new.aggregate_score !== undefined) {
              setAnalysisProgress(100)
              setCurrentStep(3)
              setStage('success')
              if (channelRef.current) {
                void supabase.removeChannel(channelRef.current)
                channelRef.current = null
              }
            }
          }
        )
        .subscribe()

      channelRef.current = channel
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Submission failed'
      addToast('error', message)
      setStage('form')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleFileDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const file = e.dataTransfer.files[0]
    if (file) setResumeFile(file)
  }

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) setResumeFile(file)
  }

  if (jobNotFound) {
    return (
      <div className="min-h-screen bg-[#FFFFFF] flex items-center justify-center text-[#111827]">
        Job not found.
      </div>
    )
  }

  if (stage === 'success') {
    return (
      <div className="min-h-screen bg-[#FFFFFF]">
        <div className="max-w-[820px] mx-auto px-6 py-12">
          <Card className="bg-[#F8FAFC] border-[#E5E7EB] py-8">
            <CardContent className="px-6 py-0 text-center space-y-4">
              <div className="size-16 rounded-full bg-[#10B981]/20 flex items-center justify-center mx-auto">
                <Check className="size-8 text-[#10B981]" />
              </div>
              <h2 className="text-xl font-semibold text-[#111827]">Application received</h2>
              <p className="text-[#6B7280]">Your profile has been analysed.</p>
              <div className="bg-[#E5E7EB] px-4 py-2 rounded inline-block">
                <span className="text-sm text-[#6B7280]">Reference: </span>
                <span className="text-sm font-mono text-[#111827]">{candidateId || 'N/A'}</span>
              </div>
              <p className="text-sm text-[#6B7280]">The hiring team will review your results shortly.</p>
              <Button className="bg-[#6366F1] hover:bg-[#6366F1]/90 text-white mt-4">Done</Button>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  if (stage === 'processing') {
    return (
      <div className="min-h-screen bg-[#FFFFFF]">
        <div className="max-w-[820px] mx-auto px-6 py-12">
          <Card className="bg-[#F8FAFC] border-[#E5E7EB] py-8">
            <CardContent className="px-6 py-0 text-center space-y-6">
              <h2 className="text-xl font-semibold text-[#111827]">Analysing your profile...</h2>
              <p className="text-[#6B7280]">This takes about 2 minutes</p>
              <Progress value={analysisProgress} className="w-full [&_[data-slot=progress-indicator]]:bg-[#6366F1]" />
              <div className="flex justify-center gap-4">
                {analysisSteps.map((step, i) => (
                  <div key={step} className="flex items-center gap-2">
                    <div
                      className={`size-5 rounded-full flex items-center justify-center text-xs ${
                        i < currentStep
                          ? 'bg-[#10B981] text-white'
                          : i === currentStep
                          ? 'bg-[#6366F1] text-white'
                          : 'bg-[#E5E7EB] text-[#6B7280]'
                      }`}
                    >
                      {i < currentStep ? <Check className="size-3" /> : i + 1}
                    </div>
                    <span className={`text-sm ${i <= currentStep ? 'text-[#111827]' : 'text-[#6B7280]'}`}>{step}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#FFFFFF]">
      <div className="max-w-[820px] mx-auto px-6 py-12">
        <div className="mb-8">
          <div className="size-12 rounded-lg bg-[#E5E7EB] mb-4" />
          <h1 className="text-2xl font-bold text-[#111827] mb-1">{jobInfo?.title || 'Loading role...'}</h1>
          <p className="text-[#6B7280] mb-4">{jobInfo?.company || ''}</p>
          <p className="text-[#6B7280] text-sm leading-relaxed">{jobInfo?.summary || ''}</p>
        </div>

        <form onSubmit={handleSubmit}>
          <Card className="bg-[#F8FAFC] border-[#E5E7EB] py-4 mb-4">
            <CardContent className="px-4 py-0 space-y-4">
              <div>
                <label className="block text-sm font-medium text-[#111827] mb-1.5">
                  Full Name <span className="text-[#EF4444]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.fullName}
                  onChange={(e) => setFormData((f) => ({ ...f, fullName: e.target.value }))}
                  className="w-full px-3 py-2 bg-white border border-[#E5E7EB] rounded text-[#111827] text-sm placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#6366F1]"
                  placeholder="John Doe"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#111827] mb-1.5">
                  Email <span className="text-[#EF4444]">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData((f) => ({ ...f, email: e.target.value }))}
                  className="w-full px-3 py-2 bg-white border border-[#E5E7EB] rounded text-[#111827] text-sm placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#6366F1]"
                  placeholder="john@example.com"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#111827] mb-1.5">
                  Phone <span className="text-[#9CA3AF] font-normal">(optional)</span>
                </label>
                <input
                  type="tel"
                  value={formData.phone}
                  onChange={(e) => setFormData((f) => ({ ...f, phone: e.target.value }))}
                  className="w-full px-3 py-2 bg-white border border-[#E5E7EB] rounded text-[#111827] text-sm placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#6366F1]"
                  placeholder="+1 (555) 123-4567"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#111827] mb-1.5">
                  LinkedIn URL <span className="text-[#9CA3AF] font-normal">(optional)</span>
                </label>
                <input
                  type="url"
                  value={formData.linkedin}
                  onChange={(e) => setFormData((f) => ({ ...f, linkedin: e.target.value }))}
                  className="w-full px-3 py-2 bg-white border border-[#E5E7EB] rounded text-[#111827] text-sm placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#6366F1]"
                  placeholder="https://linkedin.com/in/johndoe"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-[#111827] mb-1.5">
                  <span className="flex items-center gap-2">
                    <Github className="size-4" />
                    GitHub URL
                  </span>
                </label>
                <input
                  type="url"
                  value={formData.github}
                  onChange={(e) => setFormData((f) => ({ ...f, github: e.target.value }))}
                  className="w-full px-3 py-2 bg-white border border-[#E5E7EB] rounded text-[#111827] text-sm placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#6366F1]"
                  placeholder="https://github.com/johndoe"
                />
                <p className="text-xs text-[#6366F1] mt-1.5 flex items-center gap-1">
                  Adding your GitHub helps us verify your technical skills — strongly recommended
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#111827] mb-1.5">Resume</label>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleFileDrop}
                  className="border-2 border-dashed border-[#E5E7EB] rounded-lg p-6 text-center cursor-pointer hover:border-[#6366F1] transition-colors"
                >
                  <input ref={fileInputRef} type="file" accept=".pdf,.docx,.txt" onChange={handleFileSelect} className="hidden" />
                  <Upload className="size-8 mx-auto text-[#9CA3AF] mb-2" />
                  {resumeFile ? (
                    <p className="text-sm text-[#111827]">{resumeFile.name}</p>
                  ) : (
                    <>
                      <p className="text-sm text-[#111827]">Drop your resume here or click to upload</p>
                      <p className="text-xs text-[#9CA3AF] mt-1">PDF or DOCX, max 10MB</p>
                    </>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-[#111827] mb-1.5">
                  Cover Note <span className="text-[#9CA3AF] font-normal">(optional, 500 chars max)</span>
                </label>
                <textarea
                  value={formData.coverNote}
                  onChange={(e) => setFormData((f) => ({ ...f, coverNote: e.target.value.slice(0, 500) }))}
                  className="w-full px-3 py-2 bg-white border border-[#E5E7EB] rounded text-[#111827] text-sm placeholder:text-[#9CA3AF] focus:outline-none focus:ring-2 focus:ring-[#6366F1] resize-none"
                  rows={4}
                  placeholder="Tell us why you're excited about this role..."
                />
                <p className="text-xs text-[#9CA3AF] text-right mt-1">{formData.coverNote.length}/500</p>
              </div>

              <Button type="submit" disabled={isSubmitting} className="w-full bg-[#6366F1] hover:bg-[#6366F1]/90 text-white">
                {isSubmitting ? 'Submitting...' : 'Submit Application →'}
              </Button>
            </CardContent>
          </Card>
        </form>

        <Card className="bg-[#F8FAFC] border-[#E5E7EB] py-3">
          <CardContent className="px-4 py-0">
            <div className="flex items-start gap-3">
              <Lock className="size-4 text-[#9CA3AF] mt-0.5 shrink-0" />
              <p className="text-xs text-[#6B7280]">
                Your GitHub is used only to verify technical skills mentioned in your resume. We never read your code.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

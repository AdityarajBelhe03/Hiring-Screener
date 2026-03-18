'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, X, GripVertical } from 'lucide-react'
import { Navbar } from '@/components/hire-signal/navbar'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Slider } from '@/components/ui/slider'
import { useToast } from '@/components/hire-signal/toast-provider'
import { api } from '@/lib/api'
import type { ExtractedCriteria, JDCriterion } from '@/lib/types'

const departments = ['Engineering', 'Design', 'Infrastructure', 'AI Lab', 'Product', 'Marketing']

const initialCriteria = [
  { id: '1', name: 'GitHub presence', type: 'Technical', weight: 15 },
  { id: '2', name: 'AI-assisted tools', type: 'Technical', weight: 12 },
  { id: '3', name: 'Backend expertise', type: 'Technical', weight: 14 },
  { id: '4', name: 'Fullstack development', type: 'Technical', weight: 13 },
  { id: '5', name: 'Cloud & CI/CD', type: 'Technical', weight: 12 },
  { id: '6', name: 'AI/ML integration', type: 'Technical', weight: 10 },
  { id: '7', name: 'Automation tools', type: 'Technical', weight: 8 },
  { id: '8', name: 'Learning velocity', type: 'Meta', weight: 8 },
  { id: '9', name: 'Cross-functional collaboration', type: 'Meta', weight: 8 },
]

export default function NewJobPage() {
  const router = useRouter()
  const { addToast } = useToast()
  const [step, setStep] = useState(1)
  const [isExtracting, setIsExtracting] = useState(false)
  const [extractionProgress, setExtractionProgress] = useState(0)
  const [extractionStep, setExtractionStep] = useState('')
  const [criteria, setCriteria] = useState(initialCriteria)
  const [createdJobId, setCreatedJobId] = useState<string>('')
  const extractionIntervalRef = useRef<number | null>(null)

  const [formData, setFormData] = useState({
    title: '',
    department: '',
    location: '',
    employmentType: 'Full-time',
    jd: '',
  })

  const totalWeight = criteria.reduce((sum, c) => sum + c.weight, 0)

  useEffect(() => {
    return () => {
      if (extractionIntervalRef.current !== null) {
        window.clearInterval(extractionIntervalRef.current)
      }
    }
  }, [])

  const stopExtractionAnimation = () => {
    if (extractionIntervalRef.current !== null) {
      window.clearInterval(extractionIntervalRef.current)
      extractionIntervalRef.current = null
    }
  }

  const startExtractionAnimation = () => {
    const steps = [
      { progress: 25, message: 'Extracting criteria...' },
      { progress: 55, message: 'Classifying technical/meta...' },
      { progress: 85, message: 'Generating embeddings...' },
    ]

    let i = 0
    extractionIntervalRef.current = window.setInterval(() => {
      const current = steps[Math.min(i, steps.length - 1)]
      setExtractionProgress(current.progress)
      setExtractionStep(current.message)
      if (i < steps.length - 1) i += 1
    }, 650)
  }

  const normalizeExtractedCriteria = (criteriaPayload: ExtractedCriteria | Record<string, unknown> | undefined) => {
    const typed = criteriaPayload as ExtractedCriteria | undefined
    const list = typed?.criteria
    if (!Array.isArray(list) || list.length === 0) return initialCriteria

    return list.map((criterion: JDCriterion, idx: number) => ({
      id: String(idx + 1),
      name: criterion.name,
      type: criterion.type === 'meta' ? 'Meta' : 'Technical',
      weight: Math.max(1, Math.min(25, Math.round((criterion.weight || 0.1) * 100))),
    }))
  }

  const handleContinue = async () => {
    if (!formData.title.trim() || !formData.jd.trim()) {
      addToast('warning', 'Please fill in job title and job description')
      return
    }

    setIsExtracting(true)
    setExtractionProgress(0)
    setExtractionStep('Extracting criteria...')
    startExtractionAnimation()

    try {
      const job = await api.createJob({
        title: formData.title,
        raw_jd: formData.jd,
        department: formData.department,
        location: formData.location,
      })

      stopExtractionAnimation()
      setExtractionProgress(100)
      setExtractionStep('Extraction complete')
      setCreatedJobId(job.id)
      setCriteria(normalizeExtractedCriteria(job.extracted_criteria))
      setStep(2)
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Failed to create job'
      addToast('error', `Failed to create job. ${message}`)
    } finally {
      stopExtractionAnimation()
      setIsExtracting(false)
    }
  }

  const handleCreate = () => {
    if (!createdJobId) {
      addToast('error', 'Missing created job ID. Please retry.')
      return
    }
    router.push(`/jobs/${createdJobId}/pipeline`)
  }

  const updateCriterionWeight = (id: string, weight: number) => {
    setCriteria((prev) =>
      prev.map((c) => (c.id === id ? { ...c, weight } : c))
    )
  }

  const deleteCriterion = (id: string) => {
    setCriteria((prev) => prev.filter((c) => c.id !== id))
  }

  const addCriterion = () => {
    const newId = String(Date.now())
    setCriteria((prev) => [
      ...prev,
      { id: newId, name: 'New criterion', type: 'Technical', weight: 5 },
    ])
  }

  return (
    <div className="min-h-screen bg-background dark">
      <Navbar />
      <main className="pt-16">
        <div className="max-w-3xl mx-auto px-6 py-6">
          {/* Header */}
          <div className="flex items-center gap-4 mb-6">
            <Link href="/dashboard" className="text-muted-foreground hover:text-foreground transition-colors">
              <ArrowLeft className="size-5" />
            </Link>
            <div>
              <h1 className="text-xl font-bold text-foreground">Create New Job</h1>
            </div>
          </div>

          {/* Step Indicator */}
          <div className="flex items-center gap-4 mb-8">
            <div className="flex items-center gap-2">
              <div className={`size-8 rounded-full flex items-center justify-center text-sm font-medium ${step >= 1 ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground'}`}>
                1
              </div>
              <span className={`text-sm ${step >= 1 ? 'text-foreground' : 'text-muted-foreground'}`}>Job Details</span>
            </div>
            <div className="flex-1 h-px bg-border" />
            <div className="flex items-center gap-2">
              <div className={`size-8 rounded-full flex items-center justify-center text-sm font-medium ${step >= 2 ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground'}`}>
                2
              </div>
              <span className={`text-sm ${step >= 2 ? 'text-foreground' : 'text-muted-foreground'}`}>Review Criteria</span>
            </div>
          </div>

          {/* Extraction Loading */}
          {isExtracting && (
            <Card className="bg-card border-border py-6">
              <CardContent className="px-6 py-0 text-center space-y-4">
                <div className="text-lg font-medium text-foreground">{extractionStep}</div>
                <Progress value={extractionProgress} className="w-full" />
                <p className="text-sm text-muted-foreground">Analysing your job description...</p>
              </CardContent>
            </Card>
          )}

          {/* Step 1 */}
          {step === 1 && !isExtracting && (
            <Card className="bg-card border-border py-4">
              <CardContent className="px-4 py-0 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1.5">Job Title</label>
                  <input
                    type="text"
                    value={formData.title}
                    onChange={(e) => setFormData((f) => ({ ...f, title: e.target.value }))}
                    placeholder="e.g. Software Engineer (AI/Fullstack)"
                    className="w-full px-3 py-2 bg-background border border-border rounded text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-foreground mb-1.5">Department</label>
                  <select
                    value={formData.department}
                    onChange={(e) => setFormData((f) => ({ ...f, department: e.target.value }))}
                    className="w-full px-3 py-2 bg-background border border-border rounded text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                  >
                    <option value="">Select department</option>
                    {departments.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-foreground mb-1.5">Location</label>
                  <input
                    type="text"
                    value={formData.location}
                    onChange={(e) => setFormData((f) => ({ ...f, location: e.target.value }))}
                    placeholder="e.g. Remote, San Francisco, London"
                    className="w-full px-3 py-2 bg-background border border-border rounded text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-foreground mb-1.5">Employment Type</label>
                  <div className="flex items-center rounded border border-border overflow-hidden">
                    {['Full-time', 'Contract', 'Intern'].map((type) => (
                      <button
                        key={type}
                        onClick={() => setFormData((f) => ({ ...f, employmentType: type }))}
                        className={`flex-1 px-4 py-2 text-sm font-medium transition-colors ${
                          formData.employmentType === type
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-background text-foreground hover:bg-secondary'
                        }`}
                      >
                        {type}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-foreground mb-1.5">
                    Job Description
                    <span className="ml-2 text-muted-foreground font-normal">
                      ({formData.jd.length} characters)
                    </span>
                  </label>
                  <textarea
                    value={formData.jd}
                    onChange={(e) => setFormData((f) => ({ ...f, jd: e.target.value }))}
                    placeholder="Paste your full job description here..."
                    className="w-full px-3 py-2 bg-background border border-border rounded text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary resize-none"
                    style={{ minHeight: '280px' }}
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Paste your full job description — our AI will extract criteria automatically.
                  </p>
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <Button onClick={handleContinue} className="bg-primary hover:bg-primary/90">
                    Continue →
                  </Button>
                  <Button asChild variant="ghost" className="text-muted-foreground">
                    <Link href="/dashboard">Cancel</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Step 2 */}
          {step === 2 && (
            <Card className="bg-card border-border py-4">
              <CardContent className="px-4 py-0 space-y-4">
                <p className="text-sm text-muted-foreground">
                  Review and confirm AI-extracted criteria
                </p>

                <div className="space-y-2">
                  {criteria.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center gap-3 p-3 bg-secondary/50 rounded"
                    >
                      <GripVertical className="size-4 text-muted-foreground cursor-grab" />
                      <input
                        type="text"
                        value={c.name}
                        onChange={(e) => {
                          setCriteria((prev) =>
                            prev.map((cr) =>
                              cr.id === c.id ? { ...cr, name: e.target.value } : cr
                            )
                          )
                        }}
                        className="flex-1 px-2 py-1 bg-transparent text-foreground text-sm border-b border-transparent focus:border-primary focus:outline-none"
                      />
                      <span className={`px-2 py-0.5 text-xs font-medium rounded ${c.type === 'Technical' ? 'bg-primary/20 text-primary' : 'bg-accent/20 text-accent'}`}>
                        {c.type}
                      </span>
                      <div className="flex items-center gap-2 w-40">
                        <Slider
                          value={[c.weight]}
                          onValueChange={([v]) => updateCriterionWeight(c.id, v)}
                          min={1}
                          max={25}
                          step={1}
                          className="flex-1 [&_[data-slot=slider-range]]:bg-primary"
                        />
                        <span className="text-sm text-foreground w-8 text-right">{c.weight}%</span>
                      </div>
                      <button
                        onClick={() => deleteCriterion(c.id)}
                        className="text-muted-foreground hover:text-destructive transition-colors"
                      >
                        <X className="size-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <button
                  onClick={addCriterion}
                  className="w-full py-2 border border-dashed border-border rounded text-sm text-muted-foreground hover:text-foreground hover:border-foreground transition-colors"
                >
                  + Add criterion
                </button>

                <div className="flex items-center justify-between pt-2 border-t border-border">
                  <span className="text-sm text-foreground">Total weight</span>
                  <span className={`text-sm font-medium ${totalWeight === 100 ? 'text-success' : 'text-warning'}`}>
                    {totalWeight}% {totalWeight !== 100 && '(should be 100%)'}
                  </span>
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <Button onClick={handleCreate} className="bg-primary hover:bg-primary/90">
                    Looks good, create job →
                  </Button>
                  <Button onClick={() => setStep(1)} variant="outline" className="border-border text-foreground">
                    ← Back
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </main>
    </div>
  )
}

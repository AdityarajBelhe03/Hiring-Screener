'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Briefcase, Users, Clock, CheckCircle, MoreVertical, ChevronRight } from 'lucide-react'

import { Navbar } from '@/components/hire-signal/navbar'
import { AnimatedNumber } from '@/components/hire-signal/animated-number'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { api } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import type { Job } from '@/lib/types'

export default function DashboardPage() {
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.listJobs()
      .then(setJobs)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    const channel = supabase
      .channel('jobs-updates')
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'jobs',
        },
        (payload) => {
          setJobs((prev) =>
            prev.map((j) =>
              j.id === payload.new.id
                ? {
                    ...j,
                    status: (payload.new.status as string) || j.status,
                    progress: (payload.new.progress as number) ?? j.progress,
                    current_step: (payload.new.current_step as string) ?? j.current_step,
                  }
                : j
            )
          )
        }
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [])

  const stats = useMemo(() => {
    const totalActiveJobs = jobs.length
    const candidatesThisMonth = jobs.reduce((sum, job) => sum + (job.candidates || 0), 0)
    const screenedToday = jobs.filter((job) => job.status === 'complete').length
    const avgProgress = jobs.length
      ? Math.round(jobs.reduce((sum, job) => sum + (job.progress || 0), 0) / jobs.length)
      : 0

    return [
      { label: 'Total Active Jobs', value: totalActiveJobs, icon: Briefcase, sparkline: [3, 5, 4, 7, 6, 9, Math.max(1, totalActiveJobs)] },
      { label: 'Candidates This Month', value: candidatesThisMonth, icon: Users, sparkline: [40, 52, 68, 95, 120, 156, Math.max(1, candidatesThisMonth)] },
      { label: 'Avg Pipeline Progress', value: `${avgProgress}%`, icon: Clock, sparkline: [10, 18, 29, 35, 48, 64, Math.max(1, avgProgress)] },
      { label: 'Completed Jobs', value: screenedToday, icon: CheckCircle, sparkline: [1, 2, 2, 3, 4, 5, Math.max(1, screenedToday)] },
    ]
  }, [jobs])

  if (loading) return <DashboardSkeleton />
  if (error) return <ErrorState message={error} />

  return (
    <div className="min-h-screen bg-background dark">
      <Navbar />
      <main className="pt-16">
        <div className="max-w-[1400px] mx-auto px-6 py-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-2xl font-bold text-foreground">Active Jobs</h1>
              <p className="text-sm text-muted-foreground">Track screening pipelines in real time</p>
            </div>
            <Button asChild className="bg-primary hover:bg-primary/90">
              <Link href="/jobs/new">+ New Job</Link>
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {stats.map((stat) => (
              <Card key={stat.label} className="bg-card border-border py-4">
                <CardContent className="px-4 py-0">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded bg-primary/10">
                        <stat.icon className="size-4 text-primary" />
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">{stat.label}</p>
                        <p className="text-xl font-bold text-foreground">
                          {typeof stat.value === 'number' ? <AnimatedNumber value={stat.value} /> : stat.value}
                        </p>
                      </div>
                    </div>
                    <Sparkline data={stat.sparkline} />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {jobs.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </div>
        </div>
      </main>
    </div>
  )
}

function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-background dark">
      <Navbar />
      <main className="pt-16">
        <div className="max-w-[1400px] mx-auto px-6 py-6 space-y-6">
          <div className="h-8 w-56 bg-secondary rounded animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((idx) => (
              <Card key={idx} className="bg-card border-border py-4 animate-pulse">
                <CardContent className="px-4 py-0 space-y-3">
                  <div className="h-4 w-28 bg-secondary rounded" />
                  <div className="h-8 w-16 bg-secondary rounded" />
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((idx) => (
              <Card key={idx} className="bg-card border-border py-4 animate-pulse">
                <CardContent className="px-4 py-0 space-y-3">
                  <div className="h-5 w-48 bg-secondary rounded" />
                  <div className="h-3 w-36 bg-secondary rounded" />
                  <div className="h-3 w-full bg-secondary rounded" />
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </main>
    </div>
  )
}

function ErrorState({ message }: { message: string }) {
  return (
    <div className="min-h-screen bg-background dark">
      <Navbar />
      <main className="pt-16">
        <div className="max-w-[900px] mx-auto px-6 py-16 text-center">
          <h1 className="text-2xl font-bold text-foreground mb-2">Could not load dashboard</h1>
          <p className="text-sm text-muted-foreground mb-4">{message}</p>
          <Button asChild className="bg-primary hover:bg-primary/90">
            <Link href="/jobs/new">Create a Job</Link>
          </Button>
        </div>
      </main>
    </div>
  )
}

function Sparkline({ data }: { data: number[] }) {
  const max = Math.max(...data)
  const min = Math.min(...data)
  const range = max - min || 1
  const height = 24
  const width = 48
  const points = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * width
      const y = height - ((v - min) / range) * height
      return `${x},${y}`
    })
    .join(' ')

  return (
    <svg width={width} height={height} className="text-primary">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {data.map((v, i) => {
        const x = (i / (data.length - 1)) * width
        const y = height - ((v - min) / range) * height
        return <circle key={i} cx={x} cy={y} r="2" fill="currentColor" />
      })}
    </svg>
  )
}

function JobCard({ job }: { job: Job }) {
  const total = Math.max(1, job.prioritise + job.consider + job.probe)
  const prioritisePercent = (job.prioritise / total) * 100
  const considerPercent = (job.consider / total) * 100
  const probePercent = (job.probe / total) * 100

  const dominantColor =
    job.prioritise >= job.consider && job.prioritise >= job.probe
      ? 'border-t-success'
      : job.consider >= job.probe
      ? 'border-t-warning'
      : 'border-t-destructive'

  const lastScreened = job.status === 'complete' ? 'recently' : 'in progress'

  return (
    <Card className={`bg-card border-border border-t-4 ${dominantColor} py-4 hover:-translate-y-0.5 transition-all group`}>
      <CardContent className="px-4 py-0">
        <div className="flex items-start justify-between mb-3">
          <div>
            <h3 className="font-semibold text-foreground text-lg">{job.title}</h3>
            <p className="text-sm text-muted-foreground">
              {job.department} · {job.created}
            </p>
            <p className="text-xs text-muted-foreground mt-1">Last screened {lastScreened}</p>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="opacity-0 group-hover:opacity-100 transition-opacity">
                <MoreVertical className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="bg-card border-border">
              <DropdownMenuItem className="text-foreground">Edit</DropdownMenuItem>
              <DropdownMenuItem className="text-foreground">Duplicate</DropdownMenuItem>
              <DropdownMenuItem className="text-foreground">Archive</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="flex items-center gap-2 mb-4">
          <Users className="size-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">{job.candidates} candidates</span>
        </div>

        <div className="mb-2">
          <div className="h-2 rounded-full overflow-hidden flex bg-secondary">
            <div className="bg-success h-full" style={{ width: `${prioritisePercent}%` }} />
            <div className="bg-warning h-full" style={{ width: `${considerPercent}%` }} />
            <div className="bg-destructive h-full" style={{ width: `${probePercent}%` }} />
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs mb-4">
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-full bg-success" />
            <span className="text-muted-foreground">Prioritise</span>
            <span className="font-medium text-foreground">{job.prioritise}</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-full bg-warning" />
            <span className="text-muted-foreground">Consider</span>
            <span className="font-medium text-foreground">{job.consider}</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-full bg-destructive" />
            <span className="text-muted-foreground">Probe</span>
            <span className="font-medium text-foreground">{job.probe}</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Button asChild variant="outline" className="flex-1 border-border text-foreground hover:bg-secondary">
            <Link href={`/jobs/${job.id}/pipeline`}>
              View Pipeline
              <ChevronRight className="size-4 ml-1" />
            </Link>
          </Button>
          <Button asChild variant="ghost" size="sm" className="text-muted-foreground hover:text-foreground">
            <Link href={`/jobs/${job.id}/shortlist`}>Shortlist</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

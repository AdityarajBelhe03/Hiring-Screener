'use client'

import React, { useState, useEffect, useMemo } from 'react'
import {
  Briefcase,
  Users,
  CheckCircle,
  TrendingUp,
  MoreHorizontal,
  ArrowRight,
  Bookmark,
  Upload,
  Plus,
  Settings,
  CheckCircle2,
  Minus,
} from 'lucide-react'
import { Navbar } from '@/components/hire-signal/navbar'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { api } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import type { Job } from '@/lib/types'
import {
  Expandable,
  ExpandableCard,
  ExpandableCardContent,
  ExpandableCardHeader,
  ExpandableCardFooter,
  ExpandableContent,
  ExpandableTrigger,
} from "@/components/ui/expandable"
import NeumorphButton from "@/components/ui/neumorph-button"

const colors = {
  primaryBlue: 'var(--primary)',
  darkBlue: 'var(--primary-hover)',
  nearBlack: 'var(--foreground)',
  lightGray: 'var(--background)',
  mediumGray: 'var(--muted-foreground)',
  darkGray: 'var(--muted-foreground)',
  periwinkle: 'var(--secondary)',
  successGreen: 'var(--success)',
  successDark: 'var(--success)',
  warningAmber: 'var(--warning)',
  warningDark: 'var(--warning)',
  dangerRed: 'var(--destructive)',
  dangerDark: 'var(--destructive)',
  infoIndigo: 'var(--info)',
  infoHover: 'var(--info-hover)',
  white: 'var(--card)',
  border: 'var(--border)',
  surfaceMuted: 'var(--surface-muted)',
  surfaceSubtle: 'var(--surface-subtle)',
}

const tinted = {
  primary10: 'rgba(var(--primary-rgb), 0.10)',
  primary08: 'rgba(var(--primary-rgb), 0.08)',
  primary15: 'rgba(var(--primary-rgb), 0.15)',
  primary20: 'rgba(var(--primary-rgb), 0.20)',
  success10: 'rgba(var(--success-rgb), 0.10)',
  success15: 'rgba(var(--success-rgb), 0.15)',
  success20: 'rgba(var(--success-rgb), 0.20)',
  success25: 'rgba(var(--success-rgb), 0.25)',
  warning10: 'rgba(var(--warning-rgb), 0.10)',
  warning15: 'rgba(var(--warning-rgb), 0.15)',
  warning20: 'rgba(var(--warning-rgb), 0.20)',
  warning25: 'rgba(var(--warning-rgb), 0.25)',
  danger10: 'rgba(var(--destructive-rgb), 0.10)',
  danger20: 'rgba(var(--destructive-rgb), 0.20)',
  danger25: 'rgba(var(--destructive-rgb), 0.25)',
  info10: 'rgba(var(--info-rgb), 0.10)',
  info20: 'rgba(var(--info-rgb), 0.20)',
}

export default function HireSignalDashboard() {
  const router = useRouter()
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(true)

  /* ── data fetch ────────────────────────────────────────────── */
  useEffect(() => {
    api.listJobs()
      .then(setJobs)
      .catch((e) => console.error('Failed to load jobs:', e))
      .finally(() => setLoading(false))
  }, [])

  /* ── supabase realtime ─────────────────────────────────────── */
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
                    candidates: (payload.new.candidates as number) ?? j.candidates,
                    prioritise: (payload.new.prioritise as number) ?? j.prioritise,
                    consider: (payload.new.consider as number) ?? j.consider,
                    probe: (payload.new.probe as number) ?? j.probe,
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

  // Computed Stat cards data
  const statCardsData = useMemo(() => {
    const totalActiveRoles = jobs.length
    const totalCandidates = jobs.reduce((sum, j) => sum + (j.candidates || 0), 0)
    const shortlistedCount = jobs.reduce((sum, j) => sum + (j.prioritise || 0), 0)
    const avgMatchScore = 0 // hardcode for now

    return [
      {
        id: 1,
        title: 'Total Active Roles',
        icon: Briefcase,
        value: totalActiveRoles,
        trend: `+${totalActiveRoles > 0 ? 1 : 0} this month`,
        iconColor: colors.primaryBlue,
        bgColor: colors.primaryBlue,
      },
      {
        id: 2,
        title: 'Total Candidates',
        icon: Users,
        value: totalCandidates,
        trend: '+8 this week',
        iconColor: colors.infoIndigo,
        bgColor: colors.infoIndigo,
      },
      {
        id: 3,
        title: 'Shortlisted',
        icon: CheckCircle,
        value: shortlistedCount,
        trend: '+3 today',
        iconColor: colors.successGreen,
        bgColor: colors.successGreen,
      },
      {
        id: 4,
        title: 'Avg Match Score',
        icon: TrendingUp,
        value: avgMatchScore,
        suffix: '/100',
        trend: '+4pts',
        iconColor: colors.warningAmber,
        bgColor: colors.warningAmber,
      },
    ]
  }, [jobs])

  // Activity data
  const activityItems = [
    { id: 1, text: 'Mani Pal shortlisted for Senior SWE', time: '2m ago', color: colors.successGreen },
    { id: 2, text: '12 candidates screened — Senior Full Stack', time: '1h ago', color: colors.primaryBlue },
    { id: 3, text: 'New application: Pooja Kesari', time: '3h ago', color: colors.warningAmber },
    { id: 4, text: 'Shashikant Sethiya moved to Consider', time: '5h ago', color: colors.successGreen },
    { id: 5, text: 'Product Designer JD created', time: '1d ago', color: colors.primaryBlue },
  ]

  const getTierColor = (job: Job) => {
    if (job.prioritise > 0 && job.prioritise >= job.consider) return colors.successGreen
    if (job.consider > 0) return colors.warningAmber
    if (job.probe > 0) return colors.dangerRed
    return colors.border
  }

  const TopCandidatesList = ({ jobId, totalCandidates }: { jobId: string, totalCandidates: number }) => {
    const [candidates, setCandidates] = useState<any[]>([])
    const [loading, setLoading] = useState(false)

    useEffect(() => {
      if (totalCandidates > 0) {
        setLoading(true)
        api.listCandidates(jobId)
          .then((data) => {
            const top3 = data
              .sort((a, b) => (b.score || 0) - (a.score || 0))
              .slice(0, 3)
              .map((c, idx) => ({
                rank: idx + 1,
                name: c.name,
                rec: c.recommendation || 'Consider',
                score: c.score ? `${Math.round(c.score)}` : '--'
              }))
            setCandidates(top3)
          })
          .catch(console.error)
          .finally(() => setLoading(false))
      }
    }, [jobId, totalCandidates])

    if (totalCandidates === 0) {
      return (
        <p style={{ fontSize: '12px', color: colors.mediumGray, fontStyle: 'italic' }}>
          No candidates yet — upload resumes to start screening
        </p>
      )
    }

    if (loading && candidates.length === 0) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {[1, 2, 3].map((i) => (
            <div key={i} style={{ height: '28px', backgroundColor: colors.surfaceSubtle, borderRadius: '4px', animation: 'pulse 2s infinite' }} />
          ))}
        </div>
      )
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {candidates.map((c, idx) => (
          <div key={idx} style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '6px 0',
            borderBottom: idx < candidates.length - 1 ? `1px solid ${colors.surfaceSubtle}` : 'none',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '11px', color: colors.mediumGray, fontWeight: 600 }}>#{c.rank}</span>
              <span style={{ fontSize: '13px', color: colors.nearBlack, fontWeight: 500 }}>{c.name}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{
                backgroundColor: c.rec === 'Prioritise' ? tinted.success15 : tinted.warning15,
                color: c.rec === 'Prioritise' ? colors.successDark : colors.warningDark,
                border: c.rec === 'Prioritise' ? `1px solid ${tinted.success25}` : `1px solid ${tinted.warning25}`,
                padding: '2px 8px',
                borderRadius: '20px',
                fontSize: '11px',
                fontWeight: 600,
              }}>
                {c.rec}
              </div>
              <span style={{ fontSize: '13px', fontWeight: 700, color: colors.mediumGray }}>{c.score}</span>
            </div>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div style={{ backgroundColor: colors.lightGray, minHeight: '100vh' }}>
      <Navbar />

      {/* Main Content */}
      <div style={{ paddingTop: '64px' }}>
        <div
          style={{
            maxWidth: '1280px',
            margin: '0 auto',
            padding: '24px',
          }}
        >
          {/* SECTION 1: PAGE HEADER */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              marginBottom: '32px',
              gap: '16px',
            }}
            className="flex-col md:flex-row"
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
                <h2 style={{ fontSize: '32px', fontWeight: 700, color: colors.nearBlack }}>Active Jobs</h2>
                {!loading && (
                  <div
                    style={{
                      backgroundColor: tinted.primary10,
                      color: colors.primaryBlue,
                      padding: '4px 12px',
                      borderRadius: '20px',
                      fontSize: '12px',
                      fontWeight: 600,
                    }}
                  >
                    {jobs.length} active
                  </div>
                )}
              </div>
              <p style={{ fontSize: '14px', color: colors.mediumGray }}>Manage your hiring pipeline</p>
            </div>
            <div style={{ display: 'flex', gap: '12px' }} className="w-full md:w-auto flex-col md:flex-row">
              <button
                style={{
                  border: `1px solid ${colors.primaryBlue}`,
                  color: colors.primaryBlue,
                  padding: '8px 16px',
                  borderRadius: '8px',
                  fontSize: '14px',
                  fontWeight: 500,
                  backgroundColor: 'transparent',
                  cursor: 'pointer',
                  transition: 'all 200ms',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = 'rgba(var(--primary-rgb), 0.05)'
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = 'transparent'
                }}
              >
                Import Candidates
              </button>
              <Link
                href="/jobs/new"
                style={{
                  backgroundColor: colors.primaryBlue,
                  color: 'var(--primary-foreground)',
                  padding: '8px 16px',
                  borderRadius: '8px',
                  fontSize: '14px',
                  fontWeight: 500,
                  border: 'none',
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  transition: 'all 200ms',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = colors.darkBlue
                  e.currentTarget.style.transform = 'scale(0.98)'
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = colors.primaryBlue
                  e.currentTarget.style.transform = 'scale(1)'
                }}
              >
                + New Job
              </Link>
            </div>
          </div>

          {/* SECTION 2: STAT CARDS */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
              gap: '16px',
              marginBottom: '32px',
            }}
          >
            {loading ? (
              [1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  style={{
                    backgroundColor: colors.white,
                    borderRadius: '16px',
                    padding: '24px',
                    border: `1px solid ${colors.border}`,
                    height: '160px',
                    animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
                  }}
                />
              ))
            ) : (
              statCardsData.map((card) => {
                const Icon = card.icon
                return (
                  <div
                    key={card.id}
                    style={{
                      backgroundColor: colors.white,
                      borderRadius: '16px',
                      padding: '24px',
                      border: `1px solid ${colors.border}`,
                      boxShadow: '0 1px 3px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.04)',
                    }}
                  >
                    {/* Top Row */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
                      <div
                        style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: '50%',
                          backgroundColor: card.id === 1 ? tinted.primary20 : card.id === 2 ? tinted.info20 : card.id === 3 ? tinted.success20 : tinted.warning20,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Icon size={20} color={card.iconColor} />
                      </div>
                      <div
                        style={{
                          backgroundColor: tinted.success20,
                          color: colors.successDark,
                          padding: '4px 8px',
                          borderRadius: '12px',
                          fontSize: '12px',
                          fontWeight: 600,
                        }}
                      >
                        {card.trend}
                      </div>
                    </div>

                    {/* Value */}
                    <div style={{ marginBottom: '8px' }}>
                      <div
                        style={{
                          fontSize: '36px',
                          fontWeight: 700,
                          color: colors.nearBlack,
                          display: 'flex',
                          alignItems: 'baseline',
                          gap: '4px',
                        }}
                      >
                        {card.value}
                        {card.suffix && <span style={{ fontSize: '24px', color: colors.mediumGray }}>{card.suffix}</span>}
                      </div>
                    </div>

                    {/* Label */}
                    <p style={{ fontSize: '12px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', color: colors.mediumGray }}>
                      {card.title}
                    </p>
                  </div>
                )
              })
            )}
          </div>

          {/* SECTION 3: TWO COLUMN LAYOUT */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: '24px' }} className="grid-cols-1 lg:grid-cols-[1fr_320px]">
            {/* LEFT COLUMN: JOBS GRID */}
            <div>
              {/* Section Header */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '16px',
                }}
              >
                <h3 style={{ fontSize: '18px', fontWeight: 600, color: colors.nearBlack }}>Active Pipelines</h3>
                <a
                  href="#"
                  style={{
                    fontSize: '14px',
                    color: colors.primaryBlue,
                    textDecoration: 'none',
                    cursor: 'pointer',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.textDecoration = 'underline'
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.textDecoration = 'none'
                  }}
                >
                  View all
                </a>
              </div>

              {/* Jobs Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '16px', alignItems: 'start' }}>
                {loading ? (
                  [1, 2, 3].map((i) => (
                    <div
                      key={i}
                      style={{
                        backgroundColor: colors.white,
                        borderRadius: '16px',
                        height: '340px',
                        border: `1px solid ${colors.border}`,
                        animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
                      }}
                    />
                  ))
                ) : (
                  jobs.map((job) => (
                    <Expandable
                      key={job.id}
                      expandDirection="vertical"
                      expandBehavior="replace"
                      initialDelay={150}
                    >
                      {({ isExpanded }) => (
                        <ExpandableTrigger>
                          <ExpandableCard
                            collapsedSize={{ height: 340 }}
                            expandedSize={{ height: undefined }}
                            hoverToExpand={false}
                            className="w-full"
                            style={{
                              backgroundColor: colors.white,
                              borderRadius: '16px',
                              border: `1px solid ${colors.border}`,
                              boxShadow: '0 1px 3px rgba(0,0,0,0.18), 0 1px 2px rgba(0,0,0,0.10)',
                              overflow: 'hidden',
                              cursor: 'pointer',
                            }}
                          >
                            <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                              {/* All content */}
                              <div style={{ padding: '20px', flex: 1 }}>
                              <ExpandableCardHeader style={{ padding: '0' }}>
                                {/* Top Row */}
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px', width: '100%' }}>
                                  <div style={{ flex: 1 }}>
                                    <h4
                                      style={{
                                        fontSize: '16px',
                                        fontWeight: 600,
                                        color: colors.nearBlack,
                                        marginBottom: '4px',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                      }}
                                    >
                                      {job.title}
                                    </h4>
                                    <p style={{ fontSize: '12px', color: colors.mediumGray }}>
                                      {job.department} • {job.created}
                                    </p>
                                  </div>
                                  <button
                                    style={{
                                      background: 'transparent',
                                      border: 'none',
                                      cursor: 'pointer',
                                      padding: '4px',
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <MoreHorizontal size={16} color={colors.mediumGray} />
                                  </button>
                                </div>
                              </ExpandableCardHeader>

                              {/* Status */}
                              <div style={{ marginBottom: '12px' }}>
                                {job.status === 'processing' && (
                                  <div
                                    style={{
                                      backgroundColor: tinted.primary10,
                                      color: colors.primaryBlue,
                                      padding: '4px 8px',
                                      borderRadius: '6px',
                                      fontSize: '12px',
                                      fontWeight: 600,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '6px',
                                    }}
                                  >
                                    <div
                                      style={{
                                        width: '6px',
                                        height: '6px',
                                        borderRadius: '50%',
                                        backgroundColor: colors.primaryBlue,
                                        animation: 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
                                      }}
                                    />
                                    Screening
                                  </div>
                                )}
                                {job.status === 'complete' && (
                                  <div
                                    style={{
                                      backgroundColor: tinted.success20,
                                      color: colors.successDark,
                                      padding: '4px 8px',
                                      borderRadius: '6px',
                                      fontSize: '12px',
                                      fontWeight: 600,
                                    }}
                                  >
                                    All Screened
                                  </div>
                                )}
                                {!job.status && (
                                  <div
                                    style={{
                                      backgroundColor: colors.lightGray,
                                      color: colors.mediumGray,
                                      padding: '4px 8px',
                                      borderRadius: '6px',
                                      fontSize: '12px',
                                      fontWeight: 600,
                                    }}
                                  >
                                    Empty
                                  </div>
                                )}
                              </div>

                              <ExpandableCardContent style={{ padding: '0', overflow: 'visible' }}>
                                {/* ALWAYS VISIBLE */}
                                <div>
                                  {/* Divider */}
                                  <div style={{ borderTop: `1px solid ${colors.border}`, margin: '0 0 12px 0' }} />

                                  {/* Metric Pills */}
                                  <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                                    {/* Prioritise */}
                                    <div
                                      style={{
                                        flex: 1,
                                        borderRadius: '12px',
                                        padding: '10px',
                                        textAlign: 'center',
                                        border: `1px solid ${tinted.success25}`,
                                        backgroundColor: tinted.success10,
                                      }}
                                    >
                                      <div style={{ fontSize: '20px', fontWeight: 700, color: colors.successDark }}>{job.prioritise}</div>
                                      <div
                                        style={{
                                          fontSize: '10px',
                                          fontWeight: 600,
                                          textTransform: 'uppercase',
                                          letterSpacing: '0.08em',
                                          color: colors.successDark,
                                          marginTop: '4px',
                                        }}
                                      >
                                        Prioritise
                                      </div>
                                    </div>

                                    {/* Consider */}
                                    <div
                                      style={{
                                        flex: 1,
                                        borderRadius: '12px',
                                        padding: '10px',
                                        textAlign: 'center',
                                        border: `1px solid ${tinted.warning25}`,
                                        backgroundColor: tinted.warning10,
                                      }}
                                    >
                                      <div style={{ fontSize: '20px', fontWeight: 700, color: colors.warningDark }}>{job.consider}</div>
                                      <div
                                        style={{
                                          fontSize: '10px',
                                          fontWeight: 600,
                                          textTransform: 'uppercase',
                                          letterSpacing: '0.08em',
                                          color: colors.warningDark,
                                          marginTop: '4px',
                                        }}
                                      >
                                        Consider
                                      </div>
                                    </div>

                                    {/* Probe */}
                                    <div
                                      style={{
                                        flex: 1,
                                        borderRadius: '12px',
                                        padding: '10px',
                                        textAlign: 'center',
                                        border: `1px solid ${tinted.danger25}`,
                                        backgroundColor: tinted.danger10,
                                      }}
                                    >
                                      <div style={{ fontSize: '20px', fontWeight: 700, color: colors.dangerDark }}>{job.probe}</div>
                                      <div
                                        style={{
                                          fontSize: '10px',
                                          fontWeight: 600,
                                          textTransform: 'uppercase',
                                          letterSpacing: '0.08em',
                                          color: colors.dangerDark,
                                          marginTop: '4px',
                                        }}
                                      >
                                        Probe
                                      </div>
                                    </div>
                                  </div>

                                  {/* Candidate Count */}
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '6px',
                                      fontSize: '12px',
                                      color: colors.darkGray,
                                      marginBottom: '12px',
                                    }}
                                  >
                                    <Users size={12} />
                                    {job.candidates} candidates screened
                                  </div>
                                </div>

                                {/* EXPANDED ONLY content wrapped in ExpandableContent */}
                                <ExpandableContent preset="blur-md">
                                  {/* Divider */}
                                  <div style={{ borderTop: `1px solid ${colors.border}`, margin: '12px 0' }} />

                                  {/* Top Candidates section */}
                                  <div style={{ marginBottom: '12px' }}>
                                    <p style={{
                                      fontSize: '11px',
                                      fontWeight: 600,
                                      textTransform: 'uppercase',
                                      letterSpacing: '0.08em',
                                      color: colors.mediumGray,
                                      marginBottom: '8px',
                                    }}>
                                      Top Candidates
                                    </p>
                                    <TopCandidatesList jobId={job.id} totalCandidates={job.candidates} />
                                  </div>

                                  {/* Key Criteria section */}
                                  {job.extracted_criteria && (
                                    <div style={{ marginBottom: '12px', overflow: 'visible' }}>
                                      <p style={{
                                        fontSize: '11px',
                                        fontWeight: 600,
                                        textTransform: 'uppercase',
                                        letterSpacing: '0.08em',
                                        color: colors.mediumGray,
                                        marginBottom: '8px',
                                      }}>
                                        Key Criteria
                                      </p>
                                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', overflow: 'visible' }}>
                                        {((job.extracted_criteria as any)?.criteria || []).map((c: any, idx: number) => (
                                          <div key={idx} style={{
                                            backgroundColor: tinted.primary08,
                                            color: colors.primaryBlue,
                                            border: `1px solid ${tinted.primary15}`,
                                            padding: '3px 10px',
                                            borderRadius: '20px',
                                            fontSize: '11px',
                                            fontWeight: 500,
                                          }}>
                                            {c.name}
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </ExpandableContent>

                              </ExpandableCardContent>

                              {/* Divider for footer actions */}
                              <div style={{ borderTop: `1px solid ${colors.border}`, margin: '12px 0' }} />

                              {/* Bottom Row Actions (Always visible) */}
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    router.push(`/jobs/${job.id}/pipeline`)
                                  }}
                                  style={{
                                    backgroundColor: colors.infoIndigo,
                                    color: 'var(--primary-foreground)',
                                    padding: '6px 14px',
                                    borderRadius: '8px',
                                    fontSize: '12px',
                                    fontWeight: 600,
                                    border: 'none',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    transition: 'all 200ms',
                                  }}
                                  onMouseEnter={(e) => {
                                    e.currentTarget.style.backgroundColor = colors.infoHover
                                    e.currentTarget.style.transform = 'scale(0.98)'
                                  }}
                                  onMouseLeave={(e) => {
                                    e.currentTarget.style.backgroundColor = colors.infoIndigo
                                    e.currentTarget.style.transform = 'scale(1)'
                                  }}
                                >
                                  View Candidates →
                                </button>
                                <NeumorphButton
                                  intent="secondary"
                                  size="small"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    // Handle shortlist logic placeholder
                                    console.log('Shortlist job clicked:', job.id)
                                  }}
                                >
                                  Shortlist
                                </NeumorphButton>
                              </div>
                            </div>
                            </div>
                          </ExpandableCard>
                        </ExpandableTrigger>
                      )}
                    </Expandable>
                  ))
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: SIDEBAR */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Card 1: Recent Activity */}
              <div
                style={{
                  backgroundColor: colors.white,
                  borderRadius: '16px',
                  border: `1px solid ${colors.border}`,
                  boxShadow: '0 1px 3px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.04)',
                  padding: '16px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                  <h4 style={{ fontSize: '14px', fontWeight: 600, color: colors.nearBlack }}>Recent Activity</h4>
                  <a
                    href="#"
                    style={{
                      fontSize: '12px',
                      color: colors.primaryBlue,
                      textDecoration: 'none',
                      cursor: 'pointer',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.textDecoration = 'underline'
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.textDecoration = 'none'
                    }}
                  >
                    View all
                  </a>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {activityItems.map((item) => (
                    <div key={item.id} style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                      <div
                        style={{
                          width: '10px',
                          height: '10px',
                          borderRadius: '50%',
                          backgroundColor: item.color,
                          marginTop: '4px',
                          flexShrink: 0,
                        }}
                      />
                      <div>
                        <p style={{ fontSize: '12px', color: colors.nearBlack, lineHeight: '1.4' }}>{item.text}</p>
                        <p style={{ fontSize: '12px', color: colors.mediumGray, marginTop: '2px' }}>{item.time}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Card 2: Quick Actions */}
              <div
                style={{
                  backgroundColor: colors.white,
                  borderRadius: '16px',
                  border: `1px solid ${colors.border}`,
                  boxShadow: '0 1px 3px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.04)',
                  padding: '16px',
                }}
              >
                <h4 style={{ fontSize: '14px', fontWeight: 600, color: colors.nearBlack, marginBottom: '12px' }}>Quick Actions</h4>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  {[
                    { icon: Upload, label: 'Upload Resume', color: colors.primaryBlue, baseBg: tinted.primary10, hoverBg: tinted.primary20, href: null },
                    { icon: Plus, label: 'New Job', color: colors.successGreen, baseBg: tinted.success10, hoverBg: tinted.success20, href: '/jobs/new' },
                    { icon: Bookmark, label: 'View Shortlist', color: colors.infoIndigo, baseBg: tinted.info10, hoverBg: tinted.info20, href: '/dashboard' },
                    { icon: Settings, label: 'Settings', color: colors.darkGray, baseBg: 'rgba(var(--info-rgb), 0.07)', hoverBg: 'rgba(var(--info-rgb), 0.14)', href: '/settings' },
                  ].map((action, idx) => {
                    const Icon = action.icon
                    const content = (
                      <div
                        style={{
                          borderRadius: '12px',
                          padding: '12px',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: '6px',
                          backgroundColor: action.baseBg,
                          cursor: 'pointer',
                          transition: 'all 200ms',
                          width: '100%',
                          height: '100%',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.transform = 'scale(1.02)'
                          e.currentTarget.style.backgroundColor = action.hoverBg
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.transform = 'scale(1)'
                          e.currentTarget.style.backgroundColor = action.baseBg
                        }}
                      >
                        <div
                          style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '50%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Icon size={16} color={action.color} />
                        </div>
                        <p style={{ fontSize: '12px', fontWeight: 500, color: action.color, textAlign: 'center' }}>{action.label}</p>
                      </div>
                    )

                    if (action.href) {
                      return (
                        <Link key={idx} href={action.href} style={{ textDecoration: 'none', border: 'none', padding: 0, background: 'none' }}>
                          {content}
                        </Link>
                      )
                    }

                    return (
                      <button key={idx} style={{ textDecoration: 'none', border: 'none', padding: 0, background: 'none' }}>
                        {content}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Card 3: Pipeline Health */}
              <div
                style={{
                  backgroundColor: colors.white,
                  borderRadius: '16px',
                  border: `1px solid ${colors.border}`,
                  boxShadow: '0 1px 3px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.04)',
                  padding: '16px',
                }}
              >
                <h4 style={{ fontSize: '14px', fontWeight: 600, color: colors.nearBlack, marginBottom: '12px' }}>Pipeline Health</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {[
                    { label: 'Prioritise Rate', value: '20%', color: colors.successGreen },
                    { label: 'Avg Score', value: '64/100', color: colors.primaryBlue },
                    { label: 'Screening Speed', value: '85%', color: colors.infoIndigo },
                  ].map((item, idx) => (
                    <div key={idx}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', marginBottom: '6px' }}>
                        <p style={{ fontSize: '12px', color: colors.darkGray }}>{item.label}</p>
                        <p style={{ fontSize: '12px', fontWeight: 600, color: colors.nearBlack }}>{item.value}</p>
                      </div>
                      <div
                        style={{
                          height: '6px',
                          borderRadius: '9999px',
                          backgroundColor: colors.surfaceMuted,
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            borderRadius: '9999px',
                            backgroundColor: item.color,
                            width: idx === 0 ? '20%' : idx === 1 ? '64%' : '85%',
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* CSS for pulse animation */}
      <style>{`
        @keyframes pulse {
          0%, 100% {
            opacity: 1;
          }
          50% {
            opacity: 0.5;
          }
        }
      `}</style>
    </div>
  )
}

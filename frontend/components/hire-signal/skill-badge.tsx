'use client'

import { cn } from '@/lib/utils'

type SkillStatus =
  | 'confirmed'
  | 'unverifiable'
  | 'gap'
  | 'CONFIRMED'
  | 'SELF_REPORTED_STRONG'
  | 'SELF_REPORTED'
  | 'SELF_REPORTED_WEAK'
  | 'NEUTRAL'
  | 'UNVERIFIABLE'
  | 'CONTRADICTED'
  | 'UNVERIFIED'

interface SkillBadgeProps {
  skill: string
  status: SkillStatus
  className?: string
}

const BADGE_CONFIG = {
  CONFIRMED: { icon: '✅', bg: '#064E3B', text: '#10B981', label: 'GitHub verified' },
  SELF_REPORTED_STRONG: { icon: '✓', bg: '#1E1B4B', text: '#6366F1', label: 'Strong evidence' },
  SELF_REPORTED: { icon: '✓', bg: '#1E1B4B', text: '#818CF8', label: 'Resume evidence' },
  SELF_REPORTED_WEAK: { icon: '~', bg: '#1C1917', text: '#F59E0B', label: 'Weak evidence' },
  NEUTRAL: { icon: '○', bg: '#111827', text: '#9CA3AF', label: 'Not verified' },
  UNVERIFIABLE: { icon: '?', bg: '#111827', text: '#9CA3AF', label: 'Unverifiable' },
  CONTRADICTED: { icon: '✗', bg: '#450A0A', text: '#EF4444', label: 'Contradicted' },
  UNVERIFIED: { icon: '—', bg: '#111827', text: '#6B7280', label: 'Not assessed' },
} as const

const LEGACY_STATUS_MAP: Record<'confirmed' | 'unverifiable' | 'gap', keyof typeof BADGE_CONFIG> = {
  confirmed: 'CONFIRMED',
  unverifiable: 'UNVERIFIABLE',
  gap: 'UNVERIFIED',
}

export function SkillBadge({ skill, status, className }: SkillBadgeProps) {
  const normalizedStatus =
    status in LEGACY_STATUS_MAP
      ? LEGACY_STATUS_MAP[status as keyof typeof LEGACY_STATUS_MAP]
      : (status as keyof typeof BADGE_CONFIG)
  const config = BADGE_CONFIG[normalizedStatus] || BADGE_CONFIG.UNVERIFIED

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded border',
        className
      )}
      style={{
        backgroundColor: config.bg,
        borderColor: config.text,
        color: config.text,
      }}
      title={config.label}
    >
      <span aria-hidden="true">{config.icon}</span>
      {skill}
    </span>
  )
}

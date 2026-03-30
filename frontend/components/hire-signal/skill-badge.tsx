'use client'

import { cn } from '@/lib/utils'
import { CheckCircle2, Check, Minus, Circle, HelpCircle, XCircle } from 'lucide-react'
import type { ComponentType } from 'react'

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

interface BadgeConfig {
  icon: ComponentType<{ size?: number; className?: string }>
  classes: string
  label: string
}

const BADGE_CONFIG: Record<string, BadgeConfig> = {
  CONFIRMED: {
    icon: CheckCircle2,
    classes: 'bg-success/10 text-successDark border border-success/20',
    label: 'GitHub verified',
  },
  SELF_REPORTED_STRONG: {
    icon: Check,
    classes: 'bg-info/10 text-info border border-info/20',
    label: 'Strong evidence',
  },
  SELF_REPORTED: {
    icon: Check,
    classes: 'bg-info/10 text-info/80 border border-info/10',
    label: 'Resume evidence',
  },
  SELF_REPORTED_WEAK: {
    icon: Minus,
    classes: 'bg-warning/10 text-warningDark border border-warning/20',
    label: 'Weak evidence',
  },
  NEUTRAL: {
    icon: Circle,
    classes: 'bg-surface text-subtle border border-gray-200',
    label: 'Not verified',
  },
  UNVERIFIABLE: {
    icon: HelpCircle,
    classes: 'bg-surface text-subtle border border-gray-200',
    label: 'Unverifiable',
  },
  CONTRADICTED: {
    icon: XCircle,
    classes: 'bg-danger/10 text-dangerDark border border-danger/20',
    label: 'Contradicted',
  },
  UNVERIFIED: {
    icon: Minus,
    classes: 'bg-surface text-subtle border border-gray-200',
    label: 'Not assessed',
  },
}

const LEGACY_STATUS_MAP: Record<'confirmed' | 'unverifiable' | 'gap', string> = {
  confirmed: 'CONFIRMED',
  unverifiable: 'UNVERIFIABLE',
  gap: 'UNVERIFIED',
}

export function SkillBadge({ skill, status, className }: SkillBadgeProps) {
  const normalizedStatus =
    status in LEGACY_STATUS_MAP
      ? LEGACY_STATUS_MAP[status as keyof typeof LEGACY_STATUS_MAP]
      : status

  const config = BADGE_CONFIG[normalizedStatus] || BADGE_CONFIG.UNVERIFIED
  const Icon = config.icon

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium',
        config.classes,
        className
      )}
      title={config.label}
    >
      <Icon size={12} className="shrink-0" />
      {skill}
    </span>
  )
}

import { cn } from '@/lib/utils'
import { ArrowUpCircle, CircleDot, AlertCircle } from 'lucide-react'
import type { Recommendation } from '@/lib/types'
import type { ComponentType } from 'react'

interface RecommendationBadgeProps {
  recommendation: Recommendation
  className?: string
}

interface BadgeConfig {
  icon: ComponentType<{ size?: number; className?: string }>
  classes: string
}

const CONFIG: Record<Recommendation, BadgeConfig> = {
  'Prioritise': {
    icon: ArrowUpCircle,
    classes: 'bg-success/10 text-successDark border border-success/20',
  },
  'Consider': {
    icon: CircleDot,
    classes: 'bg-warning/10 text-warningDark border border-warning/20',
  },
  'Probe Before Deciding': {
    icon: AlertCircle,
    classes: 'bg-danger/10 text-dangerDark border border-danger/20',
  },
}

const FALLBACK = CONFIG['Probe Before Deciding']

export function RecommendationBadge({ recommendation, className }: RecommendationBadgeProps) {
  const config = CONFIG[recommendation] || FALLBACK
  const Icon = config.icon

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border',
        config.classes,
        className
      )}
    >
      <Icon size={14} className="shrink-0" />
      {recommendation}
    </span>
  )
}

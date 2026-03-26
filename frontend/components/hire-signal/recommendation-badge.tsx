import { cn } from '@/lib/utils'

type Recommendation = 'Prioritise' | 'Consider' | 'Probe Before Deciding'

interface RecommendationBadgeProps {
  recommendation: Recommendation
  className?: string
}

const config: Record<string, { bg: string; border: string; text: string }> = {
  'Prioritise': {
    bg: 'bg-success/20',
    border: 'border-success/30',
    text: 'text-success',
  },
  'Consider': {
    bg: 'bg-warning/20',
    border: 'border-warning/30',
    text: 'text-warning',
  },
  'Probe Before Deciding': {
    bg: 'bg-destructive/20',
    border: 'border-destructive/30',
    text: 'text-destructive',
  },
}

const fallbackStyle = config['Probe Before Deciding']

export function RecommendationBadge({ recommendation, className }: RecommendationBadgeProps) {
  const style = config[recommendation] || fallbackStyle

  return (
    <span
      className={cn(
        'inline-flex items-center px-2.5 py-0.5 text-xs font-medium rounded-full border',
        style.bg,
        style.border,
        style.text,
        className
      )}
    >
      {recommendation}
    </span>
  )
}

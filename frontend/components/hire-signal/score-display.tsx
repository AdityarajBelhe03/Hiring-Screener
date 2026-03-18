import { cn } from '@/lib/utils'

interface ScoreDisplayProps {
  score: number
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

export function ScoreDisplay({ score, size = 'md', className }: ScoreDisplayProps) {
  const sizeClasses = {
    sm: 'text-sm',
    md: 'text-lg',
    lg: 'text-2xl',
  }

  return (
    <span className={cn('font-semibold', sizeClasses[size], className)}>
      {Math.round(score)}
      <span className="text-muted-foreground font-normal">/100</span>
    </span>
  )
}

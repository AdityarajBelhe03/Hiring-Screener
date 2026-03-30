'use client'

import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'

interface ScoreDisplayProps {
  score: number
  size?: 'sm' | 'md' | 'lg'
  showLabel?: boolean
  className?: string
}

const SIZE_CONFIG = {
  sm:  { px: 64, strokeWidth: 5, scoreFontSize: 14, labelFontSize: 10 },
  md:  { px: 80, strokeWidth: 6, scoreFontSize: 18, labelFontSize: 11 },
  lg:  { px: 96, strokeWidth: 7, scoreFontSize: 22, labelFontSize: 12 },
} as const

function getScoreColor(score: number): string {
  if (score >= 80) return 'var(--success)'
  if (score >= 60) return 'var(--primary)'
  if (score >= 40) return 'var(--warning)'
  return 'var(--destructive)'
}

export function ScoreDisplay({ score, size = 'md', showLabel = true, className }: ScoreDisplayProps) {
  const config = SIZE_CONFIG[size]
  const radius = (config.px - config.strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const [offset, setOffset] = useState(circumference)

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)))
  const finalOffset = circumference - (clampedScore / 100) * circumference

  useEffect(() => {
    const timer = setTimeout(() => {
      setOffset(finalOffset)
    }, 50)
    return () => clearTimeout(timer)
  }, [finalOffset])

  return (
    <div className={cn('relative inline-flex items-center justify-center', className)} style={{ width: config.px, height: config.px }}>
      <svg
        width={config.px}
        height={config.px}
        viewBox={`0 0 ${config.px} ${config.px}`}
        style={{ transform: 'rotate(-90deg)' }}
      >
        {/* Background track */}
        <circle
          cx={config.px / 2}
          cy={config.px / 2}
          r={radius}
          fill="none"
          stroke="var(--muted)"
          strokeWidth={config.strokeWidth}
        />
        <circle
          cx={config.px / 2}
          cy={config.px / 2}
          r={radius}
          fill="none"
          stroke={getScoreColor(clampedScore)}
          strokeWidth={config.strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="hs-score-arc"
          style={{
            transform: 'rotate(-90deg)',
            transformOrigin: 'center'
          }}
        />
      </svg>
      {/* Center text */}
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className="font-bold text-foreground leading-none"
          style={{ fontSize: config.scoreFontSize }}
        >
          {clampedScore}
        </span>
        {showLabel && (
          <span
            className="text-muted-foreground leading-none mt-0.5"
            style={{ fontSize: config.labelFontSize }}
          >
            /100
          </span>
        )}
      </div>
    </div>
  )
}

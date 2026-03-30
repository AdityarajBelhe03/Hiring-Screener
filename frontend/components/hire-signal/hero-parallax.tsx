'use client'

import React from 'react'
import {
  motion,
  useScroll,
  useTransform,
  useSpring,
  MotionValue,
} from 'framer-motion'
import { Lightbulb, AlertTriangle } from 'lucide-react'
import { SkillBadge } from '@/components/hire-signal/skill-badge'
import { ScoreDisplay } from '@/components/hire-signal/score-display'
import { RecommendationBadge } from '@/components/hire-signal/recommendation-badge'

// ─── Candidate data ──────────────────────────────────────────────────────────

type Skill = { name: string; status: 'CONFIRMED' | 'UNCONFIRMED' }
type Candidate = {
  name: string
  role: string
  score: number
  tech: number
  meta: number
  skills: Skill[]
  recommendation: 'Prioritise' | 'Interview' | 'Reject'
  insight: string
  insightType: 'good' | 'warn'
  color: string // tailwind bg class
}

const CANDIDATES: Candidate[] = [
  {
    name: 'Priya Nair',
    role: 'Senior SWE',
    score: 81,
    tech: 79,
    meta: 83,
    skills: [
      { name: 'React', status: 'CONFIRMED' },
      { name: 'Go', status: 'CONFIRMED' },
      { name: 'Docker', status: 'UNCONFIRMED' },
    ],
    recommendation: 'Prioritise',
    insight: 'Led infra migration at Series B startup',
    insightType: 'good',
    color: 'bg-violet-500',
  },
  {
    name: 'James Okafor',
    role: 'Backend Eng',
    score: 74,
    tech: 72,
    meta: 76,
    skills: [
      { name: 'Node.js', status: 'CONFIRMED' },
      { name: 'Postgres', status: 'CONFIRMED' },
      { name: 'Redis', status: 'UNCONFIRMED' },
    ],
    recommendation: 'Interview',
    insight: 'Strong API design, verify Redis depth',
    insightType: 'warn',
    color: 'bg-emerald-500',
  },
  {
    name: 'Lena Vogel',
    role: 'Full Stack',
    score: 68,
    tech: 65,
    meta: 71,
    skills: [
      { name: 'Vue', status: 'CONFIRMED' },
      { name: 'Python', status: 'UNCONFIRMED' },
    ],
    recommendation: 'Interview',
    insight: 'Vue confirmed, Python claims unclear',
    insightType: 'warn',
    color: 'bg-blue-500',
  },
  {
    name: 'Rohan Mehta',
    role: 'Founding Eng',
    score: 88,
    tech: 85,
    meta: 91,
    skills: [
      { name: 'TypeScript', status: 'CONFIRMED' },
      { name: 'Rust', status: 'CONFIRMED' },
      { name: 'K8s', status: 'CONFIRMED' },
    ],
    recommendation: 'Prioritise',
    insight: '$4M ARR product, sole engineer',
    insightType: 'good',
    color: 'bg-rose-500',
  },
  {
    name: 'Sofia Reyes',
    role: 'ML Engineer',
    score: 55,
    tech: 58,
    meta: 52,
    skills: [
      { name: 'Python', status: 'CONFIRMED' },
      { name: 'TensorFlow', status: 'UNCONFIRMED' },
    ],
    recommendation: 'Reject',
    insight: 'TensorFlow claims not found on GitHub',
    insightType: 'warn',
    color: 'bg-amber-500',
  },
  {
    name: 'Tom Brandt',
    role: 'SRE',
    score: 77,
    tech: 80,
    meta: 74,
    skills: [
      { name: 'Go', status: 'CONFIRMED' },
      { name: 'Terraform', status: 'CONFIRMED' },
    ],
    recommendation: 'Prioritise',
    insight: 'On-call owner for 99.99% uptime system',
    insightType: 'good',
    color: 'bg-cyan-500',
  },
  {
    name: 'Yuki Tanaka',
    role: 'Frontend Dev',
    score: 62,
    tech: 60,
    meta: 64,
    skills: [
      { name: 'React', status: 'CONFIRMED' },
      { name: 'CSS', status: 'UNCONFIRMED' },
    ],
    recommendation: 'Interview',
    insight: 'Good component depth, verify CSS mastery',
    insightType: 'warn',
    color: 'bg-indigo-500',
  },
  {
    name: 'Ama Owusu',
    role: 'Platform Eng',
    score: 83,
    tech: 81,
    meta: 85,
    skills: [
      { name: 'K8s', status: 'CONFIRMED' },
      { name: 'Helm', status: 'CONFIRMED' },
      { name: 'ArgoCD', status: 'CONFIRMED' },
    ],
    recommendation: 'Prioritise',
    insight: 'Built internal dev platform from scratch',
    insightType: 'good',
    color: 'bg-pink-500',
  },
  {
    name: 'Dev Patel',
    role: 'Backend Eng',
    score: 49,
    tech: 45,
    meta: 53,
    skills: [
      { name: 'Django', status: 'UNCONFIRMED' },
      { name: 'MySQL', status: 'UNCONFIRMED' },
    ],
    recommendation: 'Reject',
    insight: 'No public repos match stated experience',
    insightType: 'warn',
    color: 'bg-teal-500',
  },
  {
    name: 'Clara Schmidt',
    role: 'Staff Eng',
    score: 91,
    tech: 93,
    meta: 89,
    skills: [
      { name: 'TypeScript', status: 'CONFIRMED' },
      { name: 'GraphQL', status: 'CONFIRMED' },
      { name: 'AWS', status: 'CONFIRMED' },
    ],
    recommendation: 'Prioritise',
    insight: 'OSS maintainer, 2k+ GitHub stars',
    insightType: 'good',
    color: 'bg-orange-500',
  },
  {
    name: 'Marcus Lee',
    role: 'Data Eng',
    score: 70,
    tech: 68,
    meta: 72,
    skills: [
      { name: 'Spark', status: 'CONFIRMED' },
      { name: 'Airflow', status: 'UNCONFIRMED' },
    ],
    recommendation: 'Interview',
    insight: 'Spark verified, Airflow needs probe',
    insightType: 'warn',
    color: 'bg-purple-500',
  },
  {
    name: 'Nina Johansson',
    role: 'Security Eng',
    score: 66,
    tech: 69,
    meta: 63,
    skills: [
      { name: 'Rust', status: 'CONFIRMED' },
      { name: 'C++', status: 'UNCONFIRMED' },
    ],
    recommendation: 'Interview',
    insight: 'Rust depth confirmed via audit tooling',
    insightType: 'good',
    color: 'bg-lime-500',
  },
  {
    name: 'Arjun Rao',
    role: 'iOS Eng',
    score: 58,
    tech: 55,
    meta: 61,
    skills: [
      { name: 'Swift', status: 'CONFIRMED' },
      { name: 'Obj-C', status: 'UNCONFIRMED' },
    ],
    recommendation: 'Reject',
    insight: 'Only tutorial-level Swift repos found',
    insightType: 'warn',
    color: 'bg-red-500',
  },
  {
    name: 'Chloe Martin',
    role: 'DevOps',
    score: 79,
    tech: 82,
    meta: 76,
    skills: [
      { name: 'Docker', status: 'CONFIRMED' },
      { name: 'K8s', status: 'CONFIRMED' },
    ],
    recommendation: 'Prioritise',
    insight: 'Cut deploy times by 70% at prev role',
    insightType: 'good',
    color: 'bg-sky-500',
  },
  {
    name: 'Kwame Asante',
    role: 'API Eng',
    score: 73,
    tech: 71,
    meta: 75,
    skills: [
      { name: 'Node.js', status: 'CONFIRMED' },
      { name: 'OpenAPI', status: 'CONFIRMED' },
    ],
    recommendation: 'Interview',
    insight: 'Consistent commit history, good patterns',
    insightType: 'good',
    color: 'bg-fuchsia-500',
  },
]

// ─── Avatar with animated ping ring ─────────────────────────────────────────

function Avatar({ name, color }: { name: string; color: string }) {
  const initials = name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()
  // derive a light ring color from the bg color
  const ring = color.replace('bg-', 'bg-').replace('500', '200')

  return (
    <div className="relative shrink-0">
      {/* ping ring */}
      <span className={`absolute inset-0 rounded-full ${color} opacity-25 animate-ping`} />
      {/* avatar */}
      <div
        className={`relative w-10 h-10 rounded-full ${color} flex items-center justify-center text-white text-sm font-bold z-10`}
      >
        {initials}
      </div>
    </div>
  )
}

// ─── Candidate card ───────────────────────────��───────────────────────────────

function CandidateCard({
  candidate,
  translate,
}: {
  candidate: Candidate
  translate: MotionValue<number>
}) {
  return (
    <motion.div
      style={{ x: translate }}
      whileHover={{ y: -8, scale: 1.02 }}
      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
      className="w-[280px] shrink-0 bg-card text-card-foreground rounded-2xl p-5 border border-border shadow-lg cursor-default"
    >
      {/* Header row */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-3">
          <Avatar name={candidate.name} color={candidate.color} />
          <div>
            <p className="text-sm font-semibold text-foreground leading-tight">{candidate.name}</p>
            <p className="text-[11px] text-muted-foreground">{candidate.role}</p>
          </div>
        </div>
        <RecommendationBadge recommendation={candidate.recommendation} />
      </div>

      {/* Score + bars */}
      <div className="flex items-center gap-4 mb-3">
        <ScoreDisplay score={candidate.score} size="sm" />
        <div className="flex-1 space-y-1.5">
          {[
            { label: 'Technical', val: candidate.tech },
            { label: 'Meta', val: candidate.meta },
          ].map(({ label, val }) => (
            <div key={label}>
              <div className="flex justify-between text-[10px] mb-0.5">
                <span className="text-muted-foreground">{label}</span>
                <span className="font-medium text-foreground">{val}</span>
              </div>
              <div className="h-1 bg-background rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full"
                  style={{ width: `${val}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Skill badges */}
      <div className="flex flex-wrap gap-1 mb-3">
        {candidate.skills.map((s) => (
          <SkillBadge key={s.name} skill={s.name} status={s.status} />
        ))}
      </div>

      {/* Insight */}
      <div className="flex items-start gap-1.5">
        {candidate.insightType === 'good' ? (
          <Lightbulb size={12} className="text-success mt-0.5 shrink-0" />
        ) : (
          <AlertTriangle size={12} className="text-warning mt-0.5 shrink-0" />
        )}
        <span className="text-[11px] text-muted-foreground leading-tight">{candidate.insight}</span>
      </div>
    </motion.div>
  )
}

// ─── Main HeroParallax ────────────────────────────────────────────────────────

export function HeroParallax() {
  const firstRow = CANDIDATES.slice(0, 5)
  const secondRow = CANDIDATES.slice(5, 10)
  const thirdRow = CANDIDATES.slice(10, 15)

  const ref = React.useRef(null)
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start start', 'end start'],
  })

  // ── Identical spring config to Aceternity ──
  const springConfig = { stiffness: 300, damping: 30, bounce: 100 }

  const translateX = useSpring(
    useTransform(scrollYProgress, [0, 1], [0, 1000]),
    springConfig
  )
  const translateXReverse = useSpring(
    useTransform(scrollYProgress, [0, 1], [0, -1000]),
    springConfig
  )
  const rotateX = useSpring(
    useTransform(scrollYProgress, [0, 0.2], [15, 0]),
    springConfig
  )
  const opacity = useSpring(
    useTransform(scrollYProgress, [0, 0.2], [0.2, 1]),
    springConfig
  )
  const rotateZ = useSpring(
    useTransform(scrollYProgress, [0, 0.2], [20, 0]),
    springConfig
  )
  const translateY = useSpring(
    useTransform(scrollYProgress, [0, 0.2], [-700, 500]),
    springConfig
  )

  return (
    <div
      ref={ref}
      className="h-[300vh] py-40 overflow-hidden antialiased flex flex-col [perspective:1000px] [transform-style:preserve-3d] bg-[#17181A]"
      style={{ position: 'relative' }}
    >
      {/* Glow */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[300px] bg-[#3353E3]/20 rounded-full blur-3xl pointer-events-none" />

      {/* Header */}
      <div className="max-w-7xl relative mx-auto py-20 md:py-40 px-4 w-full left-0 top-0">
        <h2 className="text-3xl md:text-6xl font-bold text-white leading-tight">
          Every candidate. <br />
          <span className="text-[#3353E3]">Scored. Verified. Ranked.</span>
        </h2>
        <p className="max-w-2xl text-base md:text-xl mt-6 text-neutral-400">
          HireSignal processes hundreds of applicants and surfaces the signal from the noise — 
          automatically, deterministically, and in seconds.
        </p>
      </div>

      {/* Card grid with Aceternity's exact motion values */}
      <motion.div style={{ rotateX, rotateZ, translateY, opacity }}>
        {/* Row 1 — moves right */}
        <motion.div className="flex flex-row-reverse space-x-reverse space-x-5 mb-5">
          {firstRow.map((c) => (
            <CandidateCard key={c.name} candidate={c} translate={translateX} />
          ))}
        </motion.div>

        {/* Row 2 — moves left */}
        <motion.div className="flex flex-row space-x-5 mb-5">
          {secondRow.map((c) => (
            <CandidateCard key={c.name} candidate={c} translate={translateXReverse} />
          ))}
        </motion.div>

        {/* Row 3 — moves right */}
        <motion.div className="flex flex-row-reverse space-x-reverse space-x-5">
          {thirdRow.map((c) => (
            <CandidateCard key={c.name} candidate={c} translate={translateX} />
          ))}
        </motion.div>
      </motion.div>
    </div>
  )
}

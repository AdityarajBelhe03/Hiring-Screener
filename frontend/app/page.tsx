'use client'

import Link from 'next/link'
import { useScroll, useTransform, motion } from 'framer-motion'
import { useRef } from 'react'
import { ArrowRight, CheckCircle2, Lightbulb } from 'lucide-react'
import { HoverBorderGradient } from '@/components/ui/hover-border-gradient'
import { Navbar } from '@/components/hire-signal/navbar'
import { ScoreDisplay } from '@/components/hire-signal/score-display'
import { SkillBadge } from '@/components/hire-signal/skill-badge'
import { RecommendationBadge } from '@/components/hire-signal/recommendation-badge'
import { PageTransition } from '@/components/hire-signal/page-transition'
import { ScrollReveal } from '@/components/hire-signal/scroll-reveal'
import { HeroParallax } from '@/components/hire-signal/hero-parallax'
import { VerticalCarousel } from '@/components/hire-signal/vertical-carousel'
import { TypewriterEffect } from '@/components/ui/typewriter-effect'
import { AuroraBackground } from '@/components/ui/aurora-background'
import { Timeline } from '@/components/ui/timeline'
import type { Recommendation } from '@/lib/types'

interface CandidateCardData {
  key: string
  name: string
  role: string
  score: number
  tech: number
  meta: number
  skills: [string, string, string]
  rec: Recommendation
  insight: string
}

const CANDIDATE_DATA: CandidateCardData[] = [
  { key: 'mani', name: 'Mani Pal', role: 'Founding Engineer', score: 73, tech: 68, meta: 78, skills: ['TypeScript', 'Node.js', 'Redis'], rec: 'Prioritise', insight: 'Founding Engineer, $2M+ volume' },
  { key: 'priya', name: 'Priya Nair', role: 'Senior SWE', score: 81, tech: 79, meta: 83, skills: ['React', 'Go', 'Docker'], rec: 'Prioritise', insight: 'Led 3 production migrations in 18mo' },
  { key: 'rohan', name: 'Rohan Mehta', role: 'Founding Eng', score: 88, tech: 85, meta: 91, skills: ['TypeScript', 'Rust', 'K8s'], rec: 'Prioritise', insight: 'Open-source maintainer, 2k+ stars' },
  { key: 'james', name: 'James Okafor', role: 'Backend Eng', score: 74, tech: 72, meta: 76, skills: ['Node.js', 'Postgres', 'Redis'], rec: 'Consider', insight: 'Strong DB optimization background' },
  { key: 'sofia', name: 'Sofia Reyes', role: 'ML Engineer', score: 55, tech: 58, meta: 52, skills: ['Python', 'TensorFlow', 'SQL'], rec: 'Probe Before Deciding', insight: 'Research focus, limited production exp' },
  { key: 'clara', name: 'Clara Schmidt', role: 'Staff Eng', score: 91, tech: 93, meta: 89, skills: ['TypeScript', 'GraphQL', 'AWS'], rec: 'Prioritise', insight: 'Scaled API to 10M req/day' },
]

function CandidateCard({ c }: { c: CandidateCardData }) {
  return (
    <div
      className="bg-card rounded-[24px] p-6 w-full max-w-[340px] mx-auto border border-border"
      style={{ boxShadow: '0 20px 40px rgba(0,0,0,0.12)' }}
    >
      <div className="flex items-center justify-between mb-4">
        <div>
          <p className="text-lg font-semibold text-foreground">{c.name}</p>
          <p className="text-xs text-muted-foreground">{c.role}</p>
        </div>
        <RecommendationBadge recommendation={c.rec} />
      </div>
      <div className="flex items-center gap-5 mb-5">
        <ScoreDisplay score={c.score} size="lg" />
        <div className="flex-1 space-y-2">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-muted-foreground">Technical</span>
              <span className="font-medium text-foreground">{c.tech}</span>
            </div>
            <div className="h-1.5 bg-background rounded-full overflow-hidden">
              <div className="h-full bg-primary rounded-full" style={{ width: `${c.tech}%` }} />
            </div>
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-muted-foreground">Meta</span>
              <span className="font-medium text-foreground">{c.meta}</span>
            </div>
            <div className="h-1.5 bg-background rounded-full overflow-hidden">
              <div className="h-full bg-primary rounded-full" style={{ width: `${c.meta}%` }} />
            </div>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 mb-4">
        {c.skills.map((s) => (
          <SkillBadge key={s} skill={s} status="CONFIRMED" />
        ))}
      </div>
      <div className="flex items-start gap-2 text-sm">
        <Lightbulb size={14} className="text-success mt-0.5 shrink-0" />
        <span className="text-foreground">{c.insight}</span>
      </div>
    </div>
  )
}

function ParallaxHeading() {
  const ref = useRef(null)
  const { scrollY } = useScroll({
    target: ref,
    offset: ['start start', 'end center'],
  })

  const opacity = useTransform(scrollY, [500, 800], [1, 0])
  const scale = useTransform(scrollY, [500, 800], [1, 0.95])

  return (
    <motion.div ref={ref} style={{ opacity, scale }} className="relative">
      <div className="absolute top-0 right-0 w-64 h-64 bg-white/5 rounded-full -translate-y-1/2 translate-x-1/2" />
      <div className="absolute bottom-0 left-0 w-48 h-48 bg-white/5 rounded-full translate-y-1/2 -translate-x-1/2" />
    </motion.div>
  )
}

export default function LandingPage() {
  return (
    <PageTransition>
      <div className="min-h-screen bg-white">
        <Navbar />

        {/* HERO SECTION */}
        <AuroraBackground className="pt-32 pb-24 border-b border-gray-50 !bg-white"
          showRadialGradient={true}
          >
          <section className="relative overflow-hidden w-full">
            <div className="max-w-[1280px] mx-auto px-6 grid lg:grid-cols-5 gap-12 items-center">
            {/* Left column */}
            <div className="lg:col-span-3">
              <ScrollReveal delay={0} direction="up">
                <div className="flex items-center gap-2 mb-6">
                  <span className="w-2 h-2 rounded-full bg-[#3353E3]" />
                  <span className="text-xs font-semibold uppercase tracking-widest text-[#3353E3]">
                    AI-Powered Hiring Intelligence
                  </span>
                </div>
              </ScrollReveal>

              <TypewriterEffect
                words={[
                  { text: "Stop" },
                  { text: "trusting" },
                  { text: "resumes." },
                  { text: "Start" },
                  { text: "trusting" },
                  { text: "evidence.", className: "text-[#3353E3]" },
                ]}
              />

              <ScrollReveal delay={0.24} direction="up">
                <div className="flex items-center gap-3 mt-8">
                  <HoverBorderGradient
                    as={Link}
                    href="/dashboard"
                    containerClassName="rounded-xl"
                    className="bg-[#3353E3] text-white px-8 py-4 rounded-xl font-bold text-base flex items-center gap-2"
                    duration={1.5}
                  >
                    Get Started Free <ArrowRight size={18} />
                  </HoverBorderGradient>
                </div>
              </ScrollReveal>

              <ScrollReveal delay={0.32} direction="up">
                <div className="mt-12 flex items-center gap-8">
                  <div className="flex -space-x-3">
                    {[1, 2, 3, 4].map((i) => (
                      <div key={i} className="w-10 h-10 rounded-full border-2 border-white bg-gray-100 flex items-center justify-center text-xs font-bold text-gray-400">
                        {String.fromCharCode(64 + i)}
                      </div>
                    ))}
                  </div>
                  <p className="text-sm text-[#A6A7A8] font-medium">
                    Trusted by engineering teams at <br />
                    <span className="text-[#606163]">Linear, Vercel, and Supabase</span>
                  </p>
                </div>
              </ScrollReveal>
            </div>

            {/* Right column — rotating candidate carousel */}
            <div className="lg:col-span-2 flex justify-center items-center">
              <div className="w-full max-w-[360px]">
                <VerticalCarousel
                  slides={CANDIDATE_DATA.map((c) => ({
                    key: c.key,
                    content: <CandidateCard c={c} />,
                  }))}
                />
              </div>
            </div>
          </div>
          </section>
        </AuroraBackground>

        {/* SOCIAL PROOF BAR */}
        <ScrollReveal direction="up" delay={0} distance={16}>
          <section className="bg-gray-50/50 py-12 border-b border-gray-100">
            <div className="max-w-[1280px] mx-auto px-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
                {[
                  { label: 'Time saved', val: '85%' },
                  { label: 'Signal-to-noise', val: '10x' },
                  { label: 'Cost reduction', val: '60%' },
                  { label: 'Candidates verified', val: '50k+' },
                ].map((stat, i) => (
                  <div key={i} className="text-center">
                    <p className="text-3xl font-bold text-[#17181A] mb-1">{stat.val}</p>
                    <p className="text-sm font-medium text-[#A6A7A8] uppercase tracking-wider">{stat.label}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </ScrollReveal>

        {/* HERO PARALLAX — 3D scrolling candidate cards */}
        <HeroParallax />

        {/* HOW IT WORKS */}
        <section id="how-it-works">
          <Timeline data={[
            {
              title: (
                <img
                  src="/Gemini_Generated_Image_o5dnl5o5dnl5o5dn (1).png"
                  alt="Define Role Dashboard"
                  className="rounded-xl shadow-lg border border-gray-200 w-full object-cover"
                />
              ),
              content: (
                <div>
                  <p className="text-[#17181A] text-lg md:text-xl font-medium tracking-tight mb-4 leading-relaxed max-w-2xl mt-4 md:mt-0">
                    Automate your intake process. Our logic engine instantly extracts technical requirements, exact seniority expectations, and non-negotiable skills directly from your job descriptions.
                  </p>
                </div>
              ),
            },
            {
              title: (
                <img
                  src="/Gemini_Generated_Image_lnc39zlnc39zlnc3.png"
                  alt="Bulk Index Interface"
                  className="rounded-xl shadow-lg border border-gray-200 w-full object-cover"
                />
              ),
              content: (
                <div>
                  <p className="text-[#17181A] text-lg md:text-xl font-medium tracking-tight mb-4 leading-relaxed max-w-2xl mt-4 md:mt-0">
                    Process talent at enterprise scale. We parse candidate pipelines concurrently and extract structured data automatically from any standard document format.
                  </p>
                </div>
              ),
            },
            {
              title: (
                <img
                  src="/Gemini_Generated_Image_dn8qkdn8qkdn8qkd.png"
                  alt="Verify Claims Process"
                  className="rounded-xl shadow-lg border border-gray-200 w-full object-cover"
                />
              ),
              content: (
                <div>
                  <p className="text-[#17181A] text-lg md:text-xl font-medium tracking-tight mb-4 leading-relaxed max-w-2xl mt-4 md:mt-0">
                    Eliminate resume embellishment. Every technical claim undergoes rigorous cross-validation against verifiable public coding activity and true contribution depth.
                  </p>
                </div>
              ),
            },
            {
              title: (
                <img
                  src="/gemi.png"
                  alt="Rank Candidate Scores"
                  className="rounded-xl shadow-lg border border-gray-200 w-full object-cover"
                />
              ),
              content: (
                <div>
                  <p className="text-[#17181A] text-lg md:text-xl font-medium tracking-tight mb-4 leading-relaxed max-w-2xl mt-4 md:mt-0">
                    Accelerate hiring decisions with deterministic scoring. Your engineering team receives a strictly ranked shortlist complete with targeted technical probes for the interview.
                  </p>
                </div>
              ),
            },
          ]} />
        </section>

        {/* FEATURE HIGHLIGHT */}
        <section className="py-24 bg-gray-50/30">
          <div className="max-w-[1280px] mx-auto px-6">
            <div className="grid lg:grid-cols-2 gap-16 items-center">
              <ScrollReveal direction="left" distance={32} duration={0.4}>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-[#3353E3] mb-4">Evidence-Based Assessment</p>
                  <h2 className="text-display font-bold text-[#17181A] mb-6 leading-tight">
                    Never ask "Do you know React?" again.
                  </h2>
                  <p className="text-lg text-[#606163] mb-8 leading-relaxed">
                    HireSignal doesn't just read words on a page. It looks for technical depth 
                    and consistency. We identify if a candidate has actually used a technology, 
                    or if it's just a keyword they added for the ATS.
                  </p>
                  <ul className="space-y-4">
                    {[
                      'Quantify skill depth via commit analysis',
                      'Identify technical consistency across multiple sources',
                      'Map candidate trajectory and growth potential',
                      'Flag contradictions in experience timelines'
                    ].map((item, i) => (
                      <li key={i} className="flex items-center gap-3 text-sm font-medium text-[#17181A]">
                        <div className="w-5 h-5 rounded-full bg-emerald-100 flex items-center justify-center shrink-0">
                          <CheckCircle2 size={12} className="text-emerald-600" />
                        </div>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </ScrollReveal>
              
              <ScrollReveal direction="right" distance={32} duration={0.4}>
                <div className="grid gap-4">
                  {[
                    { skill: 'React.js', level: 'Expert', desc: 'Active in 12 repos, 400+ commits' },
                    { skill: 'Kubernetes', level: 'Intermediate', desc: 'Last seen in 2022, limited original work' },
                    { skill: 'Golang', level: 'Novice', desc: 'Recently started. Multiple tutorial forks.' }
                  ].map((s, i) => (
                    <div key={i} className="bg-white p-6 rounded-2xl border border-gray-100 shadow-card hover:-translate-y-1 hover:shadow-card-md transition-all duration-200 cursor-default">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-bold text-[#17181A]">{s.skill}</span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                          s.level === 'Expert' ? 'bg-emerald-100 text-emerald-700' :
                          s.level === 'Intermediate' ? 'bg-blue-100 text-blue-700' :
                          'bg-amber-100 text-amber-700'
                        }`}>
                          {s.level}
                        </span>
                      </div>
                      <p className="text-xs text-[#A6A7A8]">{s.desc}</p>
                    </div>
                  ))}
                </div>
              </ScrollReveal>
            </div>
          </div>
        </section>

        {/* CTA SECTION */}
        <section className="py-24 relative">
          <div className="max-w-[1280px] mx-auto px-6">
            <ScrollReveal direction="up" delay={0} distance={20}>
              <div className="bg-[#3353E3] rounded-3xl p-16 text-center text-white relative overflow-hidden">
                <ParallaxHeading />
                
                <h2 className="text-4xl font-bold mb-6 relative z-10">Ready to transform your hiring?</h2>
                <p className="text-xl text-blue-100 mb-10 max-w-[600px] mx-auto relative z-10">
                  Join hundreds of engineering managers using AI to build their dream teams faster.
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-4 relative z-10">
                  <div className="w-full sm:w-auto">
                    <HoverBorderGradient
                      as={Link}
                      href="/dashboard"
                      containerClassName="rounded-xl"
                      className="bg-white text-[#3353E3] px-8 py-4 rounded-xl font-bold text-base flex items-center gap-2"
                      duration={1.5}
                    >
                      Get Started Free <ArrowRight size={18} />
                    </HoverBorderGradient>
                  </div>
                  <div className="w-full sm:w-auto">
                    <HoverBorderGradient
                      containerClassName="rounded-xl"
                      className="bg-[#3353E3]/50 text-white px-8 py-4 rounded-xl font-bold text-base"
                      duration={1.5}
                    >
                      Talk to Sales
                    </HoverBorderGradient>
                  </div>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </section>

        {/* FOOTER */}
        <footer className="bg-[#17181A] py-12">
          <div className="max-w-[1280px] mx-auto px-6">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6 mb-8">
              <div className="flex items-center gap-2">
                <div className="w-[28px] h-[28px] bg-[#3353E3] rounded-lg flex items-center justify-center">
                  <span className="text-white font-bold text-sm">H</span>
                </div>
                <div>
                  <span className="text-white font-bold text-lg">HireSignal</span>
                  <p className="text-[#A6A7A8] text-sm">
                    Cross-validated hiring intelligence
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-8 text-[#A6A7A8]">
                <Link href="#" className="text-sm hover:text-white transition-colors">Privacy</Link>
                <Link href="#" className="text-sm hover:text-white transition-colors">Terms</Link>
                <Link href="#" className="text-sm hover:text-white transition-colors">Dashboard</Link>
              </div>
            </div>
            <div className="border-t border-[#606163]/30 pt-6">
              <p className="text-[#606163] text-xs">© 2026 HireSignal. Built on evidence.</p>
            </div>
          </div>
        </footer>
      </div>
    </PageTransition>
  )
}

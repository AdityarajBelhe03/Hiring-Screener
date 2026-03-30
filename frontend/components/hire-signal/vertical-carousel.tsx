'use client'

import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

interface Slide {
  key: string
  content: React.ReactNode
}

interface VerticalCarouselProps {
  slides: Slide[]
  interval?: number
}

const spring = { type: 'spring' as const, stiffness: 260, damping: 20 }

function getSlideStyle(offset: number) {
  if (offset === 0) {
    return { scale: 1, opacity: 1, y: 0, zIndex: 10 }
  }
  const abs = Math.abs(offset)
  if (abs === 1) {
    return {
      scale: 0.88,
      opacity: 0.7,
      y: offset * 160,
      zIndex: 5,
    }
  }
  if (abs === 2) {
    return {
      scale: 0.78,
      opacity: 0.35,
      y: offset * 140,
      zIndex: 2,
    }
  }
  return {
    scale: 0.7,
    opacity: 0,
    y: offset * 140,
    zIndex: 1,
  }
}

export function VerticalCarousel({ slides, interval = 2500 }: VerticalCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const count = slides.length

  const advance = useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % count)
  }, [count])

  useEffect(() => {
    if (paused) return
    const id = setInterval(advance, interval)
    return () => clearInterval(id)
  }, [paused, advance, interval])

  return (
    <div
      className="relative w-full h-[420px]"
      style={{ perspective: '1000px' }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {slides.map((slide, i) => {
        // Calculate shortest circular offset from activeIndex
        let offset = i - activeIndex
        if (offset > count / 2) offset -= count
        if (offset < -count / 2) offset += count

        const style = getSlideStyle(offset)

        return (
          <motion.div
            key={slide.key}
            className="absolute left-0 right-0 mx-auto top-1/2"
            animate={{
              scale: style.scale,
              opacity: style.opacity,
              y: style.y,
              zIndex: style.zIndex,
            }}
            transition={spring}
            style={{
              translateY: '-50%',
              width: '100%',
              maxWidth: 340,
              zIndex: style.zIndex,
            }}
          >
            {slide.content}
          </motion.div>
        )
      })}
    </div>
  )
}

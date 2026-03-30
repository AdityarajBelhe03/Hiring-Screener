'use client'

import { AnimatePresence, motion } from 'framer-motion'
import type { ReactNode } from 'react'

interface ViewTransitionProps {
  viewKey: string
  children: ReactNode
  direction?: 'horizontal' | 'vertical'
}

export function ViewTransition({
  viewKey,
  children,
  direction = 'horizontal',
}: ViewTransitionProps) {
  const isHorizontal = direction === 'horizontal'

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={viewKey}
        initial={{
          opacity: 0,
          x: isHorizontal ? 16 : 0,
          y: isHorizontal ? 0 : 8,
        }}
        animate={{
          opacity: 1,
          x: 0,
          y: 0,
        }}
        exit={{
          opacity: 0,
          x: isHorizontal ? -16 : 0,
          y: isHorizontal ? 0 : -8,
        }}
        transition={{
          duration: 0.18,
          ease: [0.25, 0.1, 0.25, 1],
        }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  )
}

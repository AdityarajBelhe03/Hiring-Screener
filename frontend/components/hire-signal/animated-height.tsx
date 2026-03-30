'use client'

import { motion, AnimatePresence } from 'framer-motion'
import type { ReactNode } from 'react'

interface AnimatedHeightProps {
  isOpen: boolean
  children: ReactNode
  className?: string
}

export function AnimatedHeight({
  isOpen,
  children,
  className,
}: AnimatedHeightProps) {
  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.div
          key="content"
          initial={{ height: 0, opacity: 0 }}
          animate={{
            height: 'auto',
            opacity: 1,
            transition: {
              height: { duration: 0.22, ease: [0.25, 0.1, 0.25, 1] },
              opacity: { duration: 0.18, delay: 0.04 },
            },
          }}
          exit={{
            height: 0,
            opacity: 0,
            transition: {
              height: { duration: 0.18, ease: [0.25, 0.1, 0.25, 1] },
              opacity: { duration: 0.12 },
            },
          }}
          className={`overflow-hidden ${className ?? ''}`}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

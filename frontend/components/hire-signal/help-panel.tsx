'use client'

import { useState } from 'react'
import { HelpCircle, X, ExternalLink } from 'lucide-react'

const helpLinks = [
  { label: 'How scoring works', href: '#' },
  { label: 'GitHub validation explained', href: '#' },
  { label: 'Contact support', href: '#' },
]

export function HelpPanel() {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className="fixed bottom-4 left-4 z-50 size-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-lg hover:bg-primary/90 transition-colors"
        aria-label="Help"
      >
        <HelpCircle className="size-5" />
      </button>

      {isOpen && (
        <div className="fixed bottom-16 left-4 z-50 w-64 bg-card border border-border rounded-lg shadow-xl animate-in slide-in-from-bottom-2 fade-in duration-200">
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <span className="text-sm font-medium text-foreground">Help</span>
            <button onClick={() => setIsOpen(false)} className="text-muted-foreground hover:text-foreground">
              <X className="size-4" />
            </button>
          </div>
          <div className="p-2">
            {helpLinks.map((link) => (
              <a
                key={link.label}
                href={link.href}
                className="flex items-center justify-between px-3 py-2 text-sm text-muted-foreground hover:text-foreground hover:bg-secondary rounded transition-colors"
              >
                {link.label}
                <ExternalLink className="size-3" />
              </a>
            ))}
          </div>
        </div>
      )}
    </>
  )
}

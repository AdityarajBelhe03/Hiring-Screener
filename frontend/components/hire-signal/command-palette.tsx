'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { Search, Briefcase, Users, Zap, ArrowRight } from 'lucide-react'
import { jobs, candidates } from '@/lib/data'

interface CommandItem {
  id: string
  label: string
  group: 'Recent Jobs' | 'Candidates' | 'Actions'
  href?: string
  shortcut?: string
  icon: React.ReactNode
}

export function CommandPalette() {
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const router = useRouter()

  const items: CommandItem[] = useMemo(() => [
    { id: 'dashboard', label: 'Go to Dashboard', group: 'Actions', href: '/dashboard', shortcut: 'G D', icon: <Zap className="size-4" /> },
    { id: 'new-job', label: 'New Job', group: 'Actions', href: '/jobs/new', shortcut: 'N', icon: <Zap className="size-4" /> },
    { id: 'settings', label: 'Settings', group: 'Actions', href: '/settings', shortcut: 'G S', icon: <Zap className="size-4" /> },
    ...jobs.map((job) => ({
      id: job.id,
      label: job.title,
      group: 'Recent Jobs' as const,
      href: `/jobs/${job.id}/pipeline`,
      icon: <Briefcase className="size-4" />,
    })),
    ...candidates.map((cand) => ({
      id: cand.id,
      label: cand.name,
      group: 'Candidates' as const,
      href: `/jobs/job-001/candidates/${cand.id}`,
      icon: <Users className="size-4" />,
    })),
  ], [])

  const filteredItems = useMemo(() => {
    if (!query) return items
    const lower = query.toLowerCase()
    return items.filter((item) =>
      item.label.toLowerCase().includes(lower) ||
      item.group.toLowerCase().includes(lower)
    )
  }, [items, query])

  const groupedItems = useMemo(() => {
    const groups: Record<string, CommandItem[]> = {}
    filteredItems.forEach((item) => {
      if (!groups[item.group]) groups[item.group] = []
      groups[item.group].push(item)
    })
    return groups
  }, [filteredItems])

  const flatItems = useMemo(() => filteredItems, [filteredItems])

  const handleSelect = useCallback((item: CommandItem) => {
    if (item.href) {
      router.push(item.href)
    }
    setIsOpen(false)
    setQuery('')
  }, [router])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setIsOpen((prev) => !prev)
      }
      if (e.key === 'Escape') {
        setIsOpen(false)
        setQuery('')
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSelectedIndex((i) => Math.min(i + 1, flatItems.length - 1))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSelectedIndex((i) => Math.max(i - 1, 0))
      } else if (e.key === 'Enter' && flatItems[selectedIndex]) {
        e.preventDefault()
        handleSelect(flatItems[selectedIndex])
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, selectedIndex, flatItems, handleSelect])

  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-[100]">
      <div className="absolute inset-0 bg-black/60 animate-in fade-in duration-150" onClick={() => setIsOpen(false)} />
      <div className="relative max-w-xl mx-auto mt-[15vh] animate-in slide-in-from-top-4 fade-in duration-200">
        <div className="bg-card border border-border rounded-lg shadow-2xl overflow-hidden">
          <div className="flex items-center gap-3 px-4 py-3 border-b border-border">
            <Search className="size-5 text-muted-foreground" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search jobs, candidates, or actions..."
              className="flex-1 bg-transparent text-foreground placeholder:text-muted-foreground focus:outline-none"
              autoFocus
            />
            <kbd className="px-2 py-0.5 text-xs text-muted-foreground bg-secondary rounded">ESC</kbd>
          </div>
          <div className="max-h-[60vh] overflow-y-auto p-2">
            {Object.entries(groupedItems).map(([group, groupItems]) => (
              <div key={group} className="mb-3 last:mb-0">
                <div className="px-2 py-1 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                  {group}
                </div>
                {groupItems.map((item) => {
                  const globalIndex = flatItems.indexOf(item)
                  return (
                    <button
                      key={item.id}
                      onClick={() => handleSelect(item)}
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded transition-colors ${
                        globalIndex === selectedIndex
                          ? 'bg-primary/10 text-foreground'
                          : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                      }`}
                    >
                      {item.icon}
                      <span className="flex-1 text-left text-sm">{item.label}</span>
                      {item.shortcut && (
                        <kbd className="px-1.5 py-0.5 text-xs bg-secondary rounded">{item.shortcut}</kbd>
                      )}
                      <ArrowRight className="size-4 opacity-50" />
                    </button>
                  )
                })}
              </div>
            ))}
            {filteredItems.length === 0 && (
              <div className="py-8 text-center text-muted-foreground text-sm">
                No results found for &quot;{query}&quot;
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

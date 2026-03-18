'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Bell, Settings, Gift, X } from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'

const notifications = [
  {
    id: '1',
    title: 'Pipeline complete',
    subtitle: 'Software Engineer screened 14 candidates',
    time: '2 min ago',
    icon: '🎯',
    unread: true,
  },
  {
    id: '2',
    title: 'New application',
    subtitle: 'Priya Sharma applied for Senior Platform Engineer',
    time: '18 min ago',
    icon: '📝',
    unread: true,
  },
  {
    id: '3',
    title: 'Rate limit warning',
    subtitle: 'Gemini API at 80% daily quota',
    time: '1 hr ago',
    icon: '⚠️',
    unread: true,
  },
]

const changelog = [
  { title: 'Compare up to 3 candidates', date: 'Mar 14' },
  { title: 'New feedback form for interviewers', date: 'Mar 12' },
  { title: 'Pipeline running state improvements', date: 'Mar 10' },
]

export function Navbar() {
  const [showNotifications, setShowNotifications] = useState(false)
  const [showWhatsNew, setShowWhatsNew] = useState(false)
  const [notifs, setNotifs] = useState(notifications)

  const unreadCount = notifs.filter((n) => n.unread).length

  const markAllRead = () => {
    setNotifs((prev) => prev.map((n) => ({ ...n, unread: false })))
  }

  return (
    <header className="fixed top-0 left-0 right-0 h-16 bg-card border-b border-border z-50">
      <div className="h-full max-w-[1400px] mx-auto px-6 flex items-center justify-between">
        <Link href="/dashboard" className="text-xl font-bold text-foreground hover:text-primary transition-colors">
          HireSignal
        </Link>
        <div className="flex items-center gap-2">
          {/* What's New */}
          <div className="relative">
            <button
              onClick={() => { setShowWhatsNew(!showWhatsNew); setShowNotifications(false) }}
              className="relative p-2 text-muted-foreground hover:text-foreground transition-colors"
            >
              <Gift className="size-5" />
              <span className="absolute top-1.5 right-1.5 size-2 bg-success rounded-full" />
            </button>
            {showWhatsNew && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowWhatsNew(false)} />
                <div className="absolute right-0 top-full mt-2 w-72 bg-card border border-border rounded-lg shadow-xl z-50 animate-in slide-in-from-top-2 fade-in duration-200">
                  <div className="px-4 py-3 border-b border-border">
                    <span className="text-sm font-medium text-foreground">{"What's New"}</span>
                  </div>
                  <div className="p-2">
                    {changelog.map((item) => (
                      <div key={item.title} className="px-3 py-2 hover:bg-secondary rounded">
                        <p className="text-sm text-foreground">{item.title}</p>
                        <p className="text-xs text-muted-foreground">{item.date}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Notifications */}
          <div className="relative">
            <button
              onClick={() => { setShowNotifications(!showNotifications); setShowWhatsNew(false) }}
              className="relative p-2 text-muted-foreground hover:text-foreground transition-colors"
            >
              <Bell className="size-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 size-4 bg-destructive text-destructive-foreground text-xs rounded-full flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>
            {showNotifications && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setShowNotifications(false)} />
                <div className="absolute right-0 top-full mt-2 w-80 bg-card border border-border rounded-lg shadow-xl z-50 animate-in slide-in-from-top-2 fade-in duration-200">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-border">
                    <span className="text-sm font-medium text-foreground">Notifications</span>
                    <button onClick={markAllRead} className="text-xs text-primary hover:underline">
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto">
                    {notifs.map((n) => (
                      <div key={n.id} className="flex items-start gap-3 px-4 py-3 hover:bg-secondary/50 transition-colors">
                        <span className="text-lg">{n.icon}</span>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-foreground">{n.title}</p>
                          <p className="text-xs text-muted-foreground truncate">{n.subtitle}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">{n.time}</p>
                        </div>
                        {n.unread && <span className="size-2 bg-primary rounded-full mt-1.5 shrink-0" />}
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Settings */}
          <Link href="/settings" className="p-2 text-muted-foreground hover:text-foreground transition-colors">
            <Settings className="size-5" />
          </Link>

          {/* User */}
          <div className="flex items-center gap-3 ml-2">
            <span className="text-sm text-muted-foreground hidden md:block">Adityaraj Belhe</span>
            <Avatar className="size-8">
              <AvatarFallback className="bg-primary text-primary-foreground text-xs">AB</AvatarFallback>
            </Avatar>
          </div>
        </div>
      </div>
    </header>
  )
}

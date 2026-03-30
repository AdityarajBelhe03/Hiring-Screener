'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Bell, Settings, Gift } from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'

const initialNotifications = [
  {
    id: '1',
    title: 'Pipeline complete',
    subtitle: 'Software Engineer screened 14 candidates',
    time: '2 min ago',
    dotColor: '#10B981', // success green
    unread: true,
  },
  {
    id: '2',
    title: 'New application',
    subtitle: 'Priya Sharma applied for Senior Platform Engineer',
    time: '18 min ago',
    dotColor: '#3353E3', // primary blue
    unread: true,
  },
  {
    id: '3',
    title: 'Rate limit warning',
    subtitle: 'Gemini API at 80% daily quota',
    time: '1 hr ago',
    dotColor: '#F59E0B', // warning amber
    unread: true,
  },
]

const changelog = [
  { title: 'Compare up to 3 candidates', date: 'Mar 14' },
  { title: 'New feedback form for interviewers', date: 'Mar 12' },
  { title: 'Pipeline running state improvements', date: 'Mar 10' },
]

export function Navbar() {
  const [activeDropdown, setActiveDropdown] = useState<'notifications' | 'whats-new' | null>(null)
  const [notifs, setNotifs] = useState(initialNotifications)

  const unreadCount = notifs.filter((n) => n.unread).length

  const markAllRead = () => {
    setNotifs((prev) => prev.map((n) => ({ ...n, unread: false })))
  }

  const toggleDropdown = (type: 'notifications' | 'whats-new') => {
    setActiveDropdown(prev => prev === type ? null : type)
  }

  return (
    <header className="fixed top-0 left-0 right-0 h-16 bg-white border-b border-gray-100 shadow-sm z-50">
      <div className="max-w-[1280px] mx-auto px-6 h-full flex items-center justify-between">
        
        {/* Left side: Logo + Brand */}
        <Link href="/dashboard" className="hs-nav-link flex items-center gap-2 group">
          <div className="w-[28px] h-[28px] bg-[#3353E3] rounded-lg flex items-center justify-center transition-transform group-hover:scale-105 active:scale-95">
            <span className="text-white font-bold text-sm">H</span>
          </div>
          <span className="text-xl font-bold text-[#17181A] tracking-tight">
            HireSignal
          </span>
        </Link>

        {/* Right side: Actions */}
        <div className="flex items-center gap-1">
          
          {/* What's New */}
          <div className="relative">
            <button
              onClick={() => toggleDropdown('whats-new')}
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-[#606163] hover:text-[#17181A] hover:bg-[#F7F8F9] transition-all"
            >
              <Gift size={16} />
              <span className="hidden sm:block">What&apos;s New</span>
            </button>

            {activeDropdown === 'whats-new' && (
              <>
                <div 
                  className="fixed inset-0 z-40" 
                  onClick={() => setActiveDropdown(null)} 
                />
                <div className="absolute right-0 top-full mt-2 w-[320px] bg-white rounded-xl shadow-card-lg border border-gray-100 z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="px-5 py-4 border-b border-gray-50 bg-gray-50/30">
                    <h3 className="text-sm font-semibold text-[#17181A]">Changelog</h3>
                  </div>
                  <div className="py-2">
                    {changelog.map((item, i) => (
                      <div 
                        key={i} 
                        className="px-5 py-3 hover:bg-[#F7F8F9] transition-colors flex items-start gap-3"
                      >
                        <div className="w-2 h-2 rounded-full bg-[#3353E3] mt-1.5 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-[#17181A] font-medium leading-tight">
                            {item.title}
                          </p>
                          <p className="text-xs text-[#A6A7A8] mt-1">
                            {item.date}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="px-5 py-3 bg-gray-50/50 border-top border-gray-100 mt-1">
                    <button className="text-xs font-semibold text-[#3353E3] hover:underline">
                      View all updates
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Notifications */}
          <div className="relative">
            <button
              onClick={() => toggleDropdown('notifications')}
              className="relative p-2 rounded-lg text-[#606163] hover:text-[#17181A] hover:bg-[#F7F8F9] transition-all"
            >
              <Bell size={16} />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-[#EF4444] text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center ring-2 ring-white">
                  {unreadCount}
                </span>
              )}
            </button>

            {activeDropdown === 'notifications' && (
              <>
                <div 
                  className="fixed inset-0 z-40" 
                  onClick={() => setActiveDropdown(null)} 
                />
                <div className="absolute right-0 top-full mt-2 w-[320px] bg-white rounded-xl shadow-card-lg border border-gray-100 z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="px-5 py-4 border-b border-gray-50 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[#17181A]">Notifications</h3>
                    <button 
                      onClick={markAllRead}
                      className="text-xs font-semibold text-[#3353E3] hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-[380px] overflow-y-auto py-1">
                    {notifs.map((n) => (
                      <div 
                        key={n.id} 
                        className="px-5 py-3.5 hover:bg-[#F7F8F9] transition-colors flex items-start gap-3 relative"
                      >
                        <div 
                          className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0" 
                          style={{ backgroundColor: n.dotColor }}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className={`text-sm leading-tight transition-colors ${n.unread ? 'text-[#17181A] font-semibold' : 'text-[#606163]'}`}>
                              {n.title}
                            </p>
                            <span className="text-[10px] text-[#A6A7A8] shrink-0 font-medium">
                              {n.time}
                            </span>
                          </div>
                          <p className="text-xs text-[#606163] mt-1 leading-snug">
                            {n.subtitle}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="px-5 py-3 bg-gray-50/50 border-top border-gray-100 mt-1 flex justify-center">
                    <button className="text-xs font-semibold text-[#606163] hover:text-[#17181A]">
                      View all activity
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Settings */}
          <Link 
            href="/settings"
            className="p-2 rounded-lg text-[#606163] hover:text-[#17181A] hover:bg-[#F7F8F9] transition-all"
          >
            <Settings size={16} />
          </Link>

          {/* User Section */}
          <div className="flex items-center gap-3 ml-2 pl-3 border-l border-gray-100">
            <span className="hidden md:block text-sm font-medium text-[#17181A]">
              Adityaraj Belhe
            </span>
            <Avatar className="w-8 h-8 rounded-full bg-[#3353E3]/10 ring-2 ring-white shadow-sm flex items-center justify-center transition-transform hover:scale-105">
              <AvatarFallback className="bg-transparent text-[#3353E3] font-semibold text-xs">
                AB
              </AvatarFallback>
            </Avatar>
          </div>
        </div>
      </div>
    </header>
  )
}

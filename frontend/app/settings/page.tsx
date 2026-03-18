'use client'

import { useState } from 'react'
import { Eye, EyeOff, Copy, Check, Trash2, MoreVertical, Plus, X } from 'lucide-react'
import { Navbar } from '@/components/hire-signal/navbar'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Progress } from '@/components/ui/progress'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useToast } from '@/components/hire-signal/toast-provider'
import { ConfirmModal } from '@/components/hire-signal/confirm-modal'

const sections = [
  { id: 'team', label: 'Team Members' },
  { id: 'api', label: 'API Keys' },
  { id: 'billing', label: 'Billing' },
  { id: 'danger', label: 'Danger Zone' },
]

const teamMembers = [
  { id: '1', name: 'Adityaraj Belhe', email: 'adityarajbelhe007@gmail.com', role: 'Admin', status: 'active', isYou: true },
  { id: '2', name: 'Preet Shah', email: 'preet@wednesday.is', role: 'Member', status: 'active', lastSeen: '2hr ago' },
  { id: '3', name: 'Rahul Joshi', email: 'rahul@wednesday.is', role: 'Member', status: 'invited' },
]

const apiKeys = [
  { id: '1', name: 'OPENROUTER_API_KEY', value: 'sk-or-', added: 'Mar 1', status: 'working' },
  { id: '2', name: 'OPENROUTER_MODEL_NAME', value: 'openai/gpt-oss-120b:free', added: 'Mar 1', status: 'working' },
  { id: '3', name: 'GITHUB_PAT_1', value: 'ghp_', added: 'Mar 1', status: 'working' },
  { id: '4', name: 'GITHUB_PAT_2', value: 'ghp_', added: 'Mar 1', status: 'working' },
  { id: '5', name: 'GEMINI_API_KEY', value: 'AIzaSy', added: 'Mar 12', status: 'working' },
]

const usageData = [
  { name: 'OpenRouter API', used: 847, total: 1500, unit: 'requests today', percent: 56 },
  { name: 'GPT-OSS 120B', used: 234, total: 14400, unit: 'requests today', percent: 2 },
  { name: 'GitHub API', used: 1247, total: 5000, unit: 'requests/hr', percent: 25 },
  { name: 'Gemini Embeddings', used: 0.08, total: 0.1, unit: 'monthly credits', percent: 80, warning: true },
]

export default function SettingsPage() {
  const [activeSection, setActiveSection] = useState('team')
  const [showInviteModal, setShowInviteModal] = useState(false)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [revealedKeys, setRevealedKeys] = useState<string[]>([])
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const { addToast } = useToast()

  const toggleReveal = (id: string) => {
    setRevealedKeys((prev) => prev.includes(id) ? prev.filter((k) => k !== id) : [...prev, id])
  }

  const copyKey = (id: string, value: string) => {
    navigator.clipboard.writeText(value + '••••••••')
    setCopiedKey(id)
    addToast('success', 'API key copied to clipboard')
    setTimeout(() => setCopiedKey(null), 2000)
  }

  return (
    <div className="min-h-screen bg-background dark">
      <Navbar />
      <main className="pt-16">
        <div className="max-w-[1200px] mx-auto px-6 py-6">
          <div className="flex gap-6">
            {/* Sidebar */}
            <aside className="w-[220px] shrink-0">
              <div className="mb-6 p-4 bg-card border border-border rounded-lg">
                <div className="flex items-center gap-3">
                  <Avatar className="size-10">
                    <AvatarFallback className="bg-primary text-primary-foreground">AB</AvatarFallback>
                  </Avatar>
                  <div>
                    <p className="text-sm font-medium text-foreground">Adityaraj Belhe</p>
                    <p className="text-xs text-muted-foreground truncate">adityaraj...@gmail.com</p>
                  </div>
                </div>
              </div>
              <nav className="space-y-1">
                {sections.map((section) => (
                  <button
                    key={section.id}
                    onClick={() => setActiveSection(section.id)}
                    className={`w-full text-left px-4 py-2 rounded text-sm transition-colors ${
                      activeSection === section.id
                        ? 'bg-primary/10 text-primary font-medium'
                        : 'text-muted-foreground hover:text-foreground hover:bg-secondary'
                    } ${section.id === 'danger' ? 'text-destructive hover:text-destructive' : ''}`}
                  >
                    {section.label}
                  </button>
                ))}
              </nav>
            </aside>

            {/* Content */}
            <div className="flex-1">
              {activeSection === 'team' && (
                <Card className="bg-card border-border py-4">
                  <CardHeader className="px-4 pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-lg">Team Members</CardTitle>
                      <Button onClick={() => setShowInviteModal(true)} className="bg-primary hover:bg-primary/90">
                        <Plus className="size-4 mr-2" />
                        Invite Member
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="px-4 py-0">
                    <div className="border border-border rounded overflow-hidden">
                      <table className="w-full">
                        <thead>
                          <tr className="border-b border-border bg-secondary/50">
                            <th className="text-left px-4 py-2 text-xs font-medium text-muted-foreground">Member</th>
                            <th className="text-left px-4 py-2 text-xs font-medium text-muted-foreground">Role</th>
                            <th className="text-left px-4 py-2 text-xs font-medium text-muted-foreground">Status</th>
                            <th className="text-right px-4 py-2 text-xs font-medium text-muted-foreground"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {teamMembers.map((member) => (
                            <tr key={member.id} className="border-b border-border last:border-0">
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-3">
                                  <Avatar className="size-8">
                                    <AvatarFallback className="bg-secondary text-foreground text-xs">
                                      {member.name.split(' ').map((n) => n[0]).join('')}
                                    </AvatarFallback>
                                  </Avatar>
                                  <div>
                                    <p className="text-sm font-medium text-foreground">
                                      {member.name}
                                      {member.isYou && <span className="ml-2 px-1.5 py-0.5 text-xs bg-primary/20 text-primary rounded">You</span>}
                                    </p>
                                    <p className="text-xs text-muted-foreground">{member.email}</p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <span className={`px-2 py-0.5 text-xs rounded ${member.role === 'Admin' ? 'bg-primary/20 text-primary' : 'bg-secondary text-muted-foreground'}`}>
                                  {member.role}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                {member.status === 'active' ? (
                                  <span className="text-xs text-muted-foreground">
                                    {member.lastSeen ? `last seen ${member.lastSeen}` : 'Active'}
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 text-xs bg-warning/20 text-warning rounded">Pending</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right">
                                {!member.isYou && (
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <Button variant="ghost" size="icon-sm">
                                        <MoreVertical className="size-4" />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="bg-card border-border">
                                      <DropdownMenuItem className="text-foreground">Change Role</DropdownMenuItem>
                                      <DropdownMenuItem className="text-destructive">Remove</DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              )}

              {activeSection === 'api' && (
                <Card className="bg-card border-border py-4">
                  <CardHeader className="px-4 pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-lg">API Keys</CardTitle>
                      <Button className="bg-primary hover:bg-primary/90">
                        <Plus className="size-4 mr-2" />
                        Add New Key
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="px-4 py-0 space-y-4">
                    <div className="p-3 bg-warning/10 border border-warning/20 rounded text-sm text-warning">
                      Keep these secret. Never commit to version control.
                    </div>
                    <div className="border border-border rounded overflow-hidden">
                      <table className="w-full">
                        <thead>
                          <tr className="border-b border-border bg-secondary/50">
                            <th className="text-left px-4 py-2 text-xs font-medium text-muted-foreground">Name</th>
                            <th className="text-left px-4 py-2 text-xs font-medium text-muted-foreground">Value</th>
                            <th className="text-left px-4 py-2 text-xs font-medium text-muted-foreground">Added</th>
                            <th className="text-left px-4 py-2 text-xs font-medium text-muted-foreground">Status</th>
                            <th className="text-right px-4 py-2 text-xs font-medium text-muted-foreground"></th>
                          </tr>
                        </thead>
                        <tbody>
                          {apiKeys.map((key) => (
                            <tr key={key.id} className="border-b border-border last:border-0">
                              <td className="px-4 py-3 text-sm font-mono text-foreground">{key.name}</td>
                              <td className="px-4 py-3 text-sm font-mono text-muted-foreground">
                                {revealedKeys.includes(key.id) ? key.value + '••••••••' : key.value.slice(0, 4) + '••••••••'}
                              </td>
                              <td className="px-4 py-3 text-sm text-muted-foreground">{key.added}</td>
                              <td className="px-4 py-3">
                                <span className="px-2 py-0.5 text-xs bg-success/20 text-success rounded flex items-center gap-1 w-fit">
                                  <Check className="size-3" /> Working
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center justify-end gap-1">
                                  <Button variant="ghost" size="icon-sm" onClick={() => copyKey(key.id, key.value)}>
                                    {copiedKey === key.id ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}
                                  </Button>
                                  <Button variant="ghost" size="icon-sm" onClick={() => toggleReveal(key.id)}>
                                    {revealedKeys.includes(key.id) ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              )}

              {activeSection === 'billing' && (
                <div className="space-y-4">
                  <Card className="bg-card border-border py-4">
                    <CardHeader className="px-4 pb-2">
                      <div className="flex items-center gap-2">
                        <CardTitle className="text-lg">Current Plan</CardTitle>
                        <span className="px-2 py-0.5 text-xs bg-secondary text-muted-foreground rounded">Free Tier</span>
                      </div>
                    </CardHeader>
                    <CardContent className="px-4 py-0 space-y-4">
                      {usageData.map((usage) => (
                        <div key={usage.name}>
                          <div className="flex items-center justify-between text-sm mb-1">
                            <span className="text-foreground">{usage.name}</span>
                            <span className={usage.warning ? 'text-warning' : 'text-muted-foreground'}>
                              {usage.used.toLocaleString()} / {usage.total.toLocaleString()} {usage.unit}
                            </span>
                          </div>
                          <Progress
                            value={usage.percent}
                            className={`h-2 ${usage.warning ? '[&_[data-slot=progress-indicator]]:bg-warning' : ''}`}
                          />
                        </div>
                      ))}
                    </CardContent>
                  </Card>

                  <Card className="bg-primary/10 border-primary/20 py-4">
                    <CardContent className="px-4 py-0">
                      <h3 className="font-semibold text-foreground mb-2">Upgrade to Pro</h3>
                      <ul className="text-sm text-muted-foreground space-y-1 mb-4">
                        <li>- Unlimited API requests</li>
                        <li>- Priority support</li>
                        <li>- Advanced analytics</li>
                        <li>- Custom integrations</li>
                      </ul>
                      <Button className="bg-primary hover:bg-primary/90">Upgrade for $9/month</Button>
                    </CardContent>
                  </Card>
                </div>
              )}

              {activeSection === 'danger' && (
                <Card className="bg-card border-destructive/50 py-4">
                  <CardHeader className="px-4 pb-2">
                    <CardTitle className="text-lg text-destructive">Danger Zone</CardTitle>
                  </CardHeader>
                  <CardContent className="px-4 py-0 space-y-4">
                    <div className="flex items-center justify-between p-4 border border-destructive/30 rounded">
                      <div>
                        <p className="text-sm font-medium text-foreground">Delete all jobs and candidates</p>
                        <p className="text-xs text-muted-foreground">This will permanently delete all your data.</p>
                      </div>
                      <Button variant="outline" onClick={() => setShowDeleteModal(true)} className="border-destructive text-destructive hover:bg-destructive/10">
                        Delete
                      </Button>
                    </div>
                    <div className="flex items-center justify-between p-4 border border-destructive/30 rounded">
                      <div>
                        <p className="text-sm font-medium text-foreground">Delete account</p>
                        <p className="text-xs text-muted-foreground">Permanently delete your account and all associated data.</p>
                      </div>
                      <Button variant="outline" className="border-destructive text-destructive hover:bg-destructive/10">
                        Delete
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Invite Modal */}
      {showInviteModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60" onClick={() => setShowInviteModal(false)} />
          <div className="relative bg-card border border-border rounded-lg p-6 max-w-md w-full mx-4">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-foreground">Invite Team Member</h2>
              <button onClick={() => setShowInviteModal(false)} className="text-muted-foreground hover:text-foreground">
                <X className="size-5" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Email</label>
                <input
                  type="email"
                  placeholder="colleague@company.com"
                  className="w-full px-3 py-2 bg-background border border-border rounded text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">Role</label>
                <select className="w-full px-3 py-2 bg-background border border-border rounded text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <Button onClick={() => { setShowInviteModal(false); addToast('success', 'Invitation sent') }} className="w-full bg-primary hover:bg-primary/90">
                Send Invite
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/60" onClick={() => setShowDeleteModal(false)} />
          <div className="relative bg-card border border-border rounded-lg p-6 max-w-md w-full mx-4">
            <h2 className="text-lg font-semibold text-foreground mb-2">Delete all data?</h2>
            <p className="text-sm text-muted-foreground mb-4">
              This action cannot be undone. Type <span className="font-mono text-destructive">DELETE</span> to confirm.
            </p>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="Type DELETE"
              className="w-full px-3 py-2 bg-background border border-border rounded text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-destructive mb-4"
            />
            <div className="flex items-center justify-end gap-3">
              <Button variant="outline" onClick={() => setShowDeleteModal(false)} className="border-border text-foreground">
                Cancel
              </Button>
              <Button
                onClick={() => { setShowDeleteModal(false); addToast('success', 'All data deleted') }}
                disabled={deleteConfirmText !== 'DELETE'}
                className="bg-destructive hover:bg-destructive/90 disabled:opacity-50"
              >
                Delete Everything
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

import type { Metadata, Viewport } from 'next'
import { Inter } from 'next/font/google'
import { Analytics } from '@vercel/analytics/next'
import { ToastProvider } from '@/components/hire-signal/toast-provider'
import { CommandPalette } from '@/components/hire-signal/command-palette'
import { HelpPanel } from '@/components/hire-signal/help-panel'
import './globals.css'

const inter = Inter({ 
  subsets: ['latin'],
  variable: '--font-inter',
})

export const metadata: Metadata = {
  title: 'HireSignal',
  description: 'Hiring intelligence platform',
  icons: {
    icon: '/favicon.svg',
  },
}

export const viewport: Viewport = {
  themeColor: '#F7F8F9',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="font-sans antialiased">
        <ToastProvider>
          {children}
          <CommandPalette />
          <HelpPanel />
        </ToastProvider>
        <Analytics />
      </body>
    </html>
  )
}

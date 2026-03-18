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
  title: 'HireSignal - AI-Powered Hiring Screener',
  description: 'Screen candidates faster with AI-powered technical validation',
  icons: {
    icon: '/favicon.svg',
  },
}

export const viewport: Viewport = {
  themeColor: '#0F1117',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <body className={`${inter.variable} font-sans antialiased`}>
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

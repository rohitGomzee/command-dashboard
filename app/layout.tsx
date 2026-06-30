import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ModalProvider } from '@/components/modal-provider'
import { PWAInstaller } from '@/components/pwa-installer'
import { QueryProvider } from '@/lib/query-client'
import './globals.css'

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] })
const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  title: 'Command Dashboard — Trading & Operations',
  description:
    'Professional trading and operations dashboard with real-time KPIs, system health, and trade execution monitoring.',
  generator: 'v0.app',
  applicationName: 'Command Dashboard',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Command Dashboard',
  },
  other: {
    // Android: force portrait orientation for the PWA shell
    'screen-orientation': 'portrait',
    // Disable iOS auto-rotation tricks + tap highlight that bleeds into "rotation feels"
    'format-detection': 'telephone=no',
    'mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-status-bar-style': 'black-translucent',
    'theme-color': '#0D0F14',
  },
  icons: {
    icon: [
      { url: '/icons/favicon-16.png', sizes: '16x16', type: 'image/png' },
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { url: '/icons/icon.svg', type: 'image/svg+xml' },
    ],
    apple: [
      { url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
  formatDetection: { telephone: false },
}

export const viewport: Viewport = {
  themeColor: '#0D0F14',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      className={`dark ${geistSans.variable} ${geistMono.variable} bg-background`}
    >
      <body className="font-sans antialiased">
        {/* Skip-link for keyboard users — invisible until focused (Tab key) */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-[#00E5FF] focus:px-4 focus:py-2 focus:font-mono focus:text-sm focus:text-[#0D0F14] focus:shadow-lg"
        >
          Skip to main content
        </a>
        <QueryProvider>
          <TooltipProvider>
            <ModalProvider>
              {children}
              <PWAInstaller />
            </ModalProvider>
          </TooltipProvider>
        </QueryProvider>
      </body>
    </html>
  )
}

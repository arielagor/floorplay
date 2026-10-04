import type { Metadata, Viewport } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import './globals.css'

export const metadata: Metadata = {
  title: { default: 'Floorplay console', template: '%s | Floorplay console' },
  description: 'Operator console for CTV floor-price rules: edit, preview the plan, apply, audit.',
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  colorScheme: 'light dark',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <header className="site-header">
          <div className="wrap header-row">
            <Link href="/rules" className="wordmark">
              Floorplay
            </Link>
            <nav aria-label="Main">
              <ul>
                <li>
                  <Link href="/rules">Rules</Link>
                </li>
                <li>
                  <Link href="/plans">Plans</Link>
                </li>
                <li>
                  <Link href="/audit">Audit log</Link>
                </li>
              </ul>
            </nav>
          </div>
        </header>
        <main id="main" className="wrap" tabIndex={-1}>
          {children}
        </main>
        <footer className="wrap site-footer">
          Work sample. The ad server behind this console is synthetic.
        </footer>
      </body>
    </html>
  )
}

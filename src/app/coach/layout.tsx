import type { Metadata } from 'next'

// the coach area (2026-12-11): never indexed
export const metadata: Metadata = { title: 'Coach · Mat Whizzer', robots: { index: false, follow: false } }

export default function CoachRoot({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-slate-100 text-slate-900">{children}</div>
}

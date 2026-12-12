import type { Metadata } from 'next'

// parent live scoring (2026-12-11): never indexed
export const metadata: Metadata = { title: 'Live scoring · Mat Whizzer', robots: { index: false, follow: false } }

export default function ScoreRoot({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-slate-100 text-slate-900">{children}</div>
}

import type { Metadata } from 'next'
import { ScoreCourse } from './ScoreCourse'

// How to score (Kyle 2026-12-14): the course every scorer takes once. Its own page; never indexed.
export const metadata: Metadata = { title: 'Whizzer Scoring 101 · Mat Whizzer', robots: { index: false, follow: false } }

export default function Page() {
  return <div className="min-h-screen bg-slate-100 text-slate-900"><ScoreCourse /></div>
}

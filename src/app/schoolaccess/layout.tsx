import type { Metadata } from 'next'
import { DemoFrame } from '@/components/coach/demo/DemoFrame'

// The coach-area demo (Kyle 2026-12-11: "a demo page to show coaches potential access ... matwhizzer.com/schoolaccess").
// Anyone can open it, no sign-in; not indexed.
export const metadata: Metadata = {
  title: 'Your program on Mat Whizzer · Demo',
  description: 'See what a school gets with a Mat Whizzer coach account: roster, schedule, live scoring, stats, Coaches Corner and more.',
  robots: { index: false, follow: false },
}

export default function SchoolAccessLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-slate-100 text-slate-900"><DemoFrame>{children}</DemoFrame></div>
}

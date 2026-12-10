'use client'
// The Weekly Report's week (Kyle 2026-12-08): pick any day; the page shows its Monday–Sunday week.
import { useRouter } from 'next/navigation'

// base: the page's address up to &week= (a function can't be handed from the server page to this one)
export function WeekPicker({ base, week }: { base: string; week: string }) {
  const router = useRouter()
  const monday = (d: string) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7)); return t.toISOString().slice(0, 10) }
  return (
    <label className="flex items-center gap-1 text-xs text-slate-500">Week of
      <input type="date" value={week} onChange={e => e.target.value && router.push(`${base}&week=${monday(e.target.value)}`)} className="border border-slate-300 bg-white px-2 py-1 font-mono text-sm text-slate-800" />
    </label>
  )
}

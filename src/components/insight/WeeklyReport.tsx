// Insight → Daily Report → Weekly Report (Kyle 2026-12-08), listed by week (Monday–Sunday), two tabs:
//   Upcoming Week          what Kyle published for the week (usually Sunday); a line drops off once its day has passed
//   This Week's Report     the lines marked "Weekly" on the week's Daily Reports, as each day's edition goes out
// Default week: the newest Upcoming Week that's out (from Sunday, the coming week's), else this week.
import Link from 'next/link'
import { currentUpcomingWeek, mondayOf, todayEastern, upcomingWeek, weekResults } from '@/lib/sevenThingsPublic'
import { DailyReport } from '@/components/site/rankings/SevenThingsEdition'
import { weekName } from '@/lib/challenge'   // Week 1 = Dec 7–13 (the season's weeks, as the Daily Challenge counts them)
import { WeekPicker } from './WeekPicker'

const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const plus = (d: string, n: number) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }

export async function WeeklyReport({ side, tab, week: asked }: { side: 'boys' | 'girls'; tab: string | undefined; week: string | undefined }) {
  const g = side === 'girls' ? 'F' : 'M'
  // This Week's Report first, Upcoming Week second (Kyle 2026-12-08: "that makes more sense"); it opens on the first
  const current = tab === 'upcoming' && !asked ? await currentUpcomingWeek(g).catch(() => null) : null
  const view = tab === 'upcoming' ? 'upcoming' : 'week'
  const week = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? mondayOf(asked)
    : view === 'upcoming' ? current ?? mondayOf(todayEastern()) : mondayOf(todayEastern())
  const base = `/${side}/insight/daily-report?view=weekly`
  const href = (v: string, w: string) => `${base}&tab=${v}&week=${w}`
  const up = view === 'upcoming' ? await upcomingWeek(g, week).catch(() => null) : null
  const res = view === 'week' ? await weekResults(g, week).catch(() => null) : null
  const report = view === 'upcoming' ? up?.report : res
  const tabCls = (on: boolean) => `border px-3 py-1.5 text-sm font-semibold ${on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`
  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={href('week', week)} className={tabCls(view === 'week')}>This Week&apos;s Report</Link>
        <Link href={href('upcoming', week)} className={tabCls(view === 'upcoming')}>Upcoming Week</Link>
        <div className="ml-auto flex items-center gap-2">
          <Link href={href(view, plus(week, -7))} className="text-sm text-slate-500 hover:text-slate-900" aria-label="The week before">‹</Link>
          <WeekPicker base={`${base}&tab=${view}`} week={week} />
          <Link href={href(view, plus(week, 7))} className="text-sm text-slate-500 hover:text-slate-900" aria-label="The week after">›</Link>
        </div>
      </div>
      <section className="border border-slate-200 bg-white">
        <p className="border-b border-slate-200 px-4 py-2 text-sm font-bold text-slate-800">{view === 'upcoming' ? 'Upcoming Week' : "This Week's Report"} · {weekName(week)} · {fmt(week)} – {fmt(plus(week, 6))}</p>
        {report?.tables.length ? <div className="pt-4"><DailyReport report={report} bare /></div>
          : <p className="px-4 py-8 text-center text-sm text-slate-400">{view === 'upcoming' ? (up ? 'Everything on this week’s report has happened.' : 'No Upcoming Week report for this week.') : 'Nothing on This Week’s Report yet.'}</p>}
      </section>
    </div>
  )
}

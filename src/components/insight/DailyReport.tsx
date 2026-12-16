// Insight → Daily Report is the 7 Things (Kyle 2026-12-08: "remove the two tabs under daily report and just make it the 7
// things tab. the report is inside the 7 things article. make it look the same as the home page"): the edition drawn
// exactly as the home card draws it, its Daily Report on the edition's own Article | Daily Report tabs. The date in its
// header opens a calendar: ?date= shows the article published that day ("you select a date and it shows you the article
// published that day"); a day with none says so and shows the one before it. No date: the newest. Before the first
// edition: the Preseason Rankings (No. 1).
import Link from 'next/link'
import { liveEditions, tournamentReport, tournamentReportWeeks } from '@/lib/sevenThingsPublic'
import { TournamentReportView } from './TournamentReportView'
import { SiteTabs } from '@/components/site/SiteTabs'
import { InsightSevenThings } from './InsightSevenThings'
import { WeeklyReport } from './WeeklyReport'

const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

// two tabs (Kyle 2026-12-08): 7 Things, and the Weekly Report (src/components/insight/WeeklyReport.tsx)
export async function DailyReport({ side, date, view, tab, week }: { side: 'boys' | 'girls'; date: string | undefined; view?: string; tab?: string; week?: string }) {
  const base = `/${side}/insight/daily-report`
  const g = side === 'girls' ? 'F' : 'M'
  // the Tournament Report tab (Kyle 2026-12-16) is there once a week of it has been posted
  const tWeeks = await tournamentReportWeeks(g).catch(() => [] as string[])
  const active = view === 'weekly' ? 'weekly' : view === 'tournaments' && tWeeks.length ? 'tournaments' : '7-things'
  const tabs = <div className="-mt-2 mb-6"><SiteTabs level={2} active={active} items={[{ key: '7-things', label: '7 Things', href: base }, { key: 'weekly', label: 'Weekly Report', href: `${base}?view=weekly` },
    ...(tWeeks.length ? [{ key: 'tournaments', label: 'Tournament Report', href: `${base}?view=tournaments` }] : [])]} /></div>
  if (active === 'weekly') return <>{tabs}<WeeklyReport side={side} tab={tab} week={week} /></>
  if (active === 'tournaments') {
    const wk = week && tWeeks.includes(week) ? week : tWeeks[0]
    const rep = await tournamentReport(g, wk).catch(() => null)
    const i = tWeeks.indexOf(wk), newer = tWeeks[i - 1], older = tWeeks[i + 1]
    const short = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
    const end = new Date(`${wk}T12:00:00Z`); end.setUTCDate(end.getUTCDate() + 6)
    return (
      <>{tabs}
      <div className="mx-auto max-w-3xl">
        <section className="border border-slate-200 bg-white">
          <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-2 text-sm">
            <b className="text-slate-800">Tournament Report · {short(wk)} – {short(end.toISOString().slice(0, 10))}</b>
            <span className="ml-auto flex gap-3">
              {older && <Link href={`${base}?view=tournaments&week=${older}`} className="text-slate-500 hover:text-slate-900">‹ Earlier</Link>}
              {newer && <Link href={`${base}?view=tournaments&week=${newer}`} className="text-slate-500 hover:text-slate-900">Later ›</Link>}
            </span>
          </div>
          {rep ? <TournamentReportView g={g} data={rep.data} settings={rep.settings} /> : <p className="px-4 py-8 text-center text-sm text-slate-400">No Tournament Report for this week.</p>}
        </section>
      </div>
      </>
    )
  }
  const editions = await liveEditions(g).catch(() => [])          // newest first
  const want = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null
  const exact = want ? editions.find(e => e.date === want) ?? null : null
  const shown = want ? exact ?? editions.find(e => e.date < want) ?? null : editions[0] ?? null
  const newest = editions[0]?.date
  return (
    <>{tabs}
    <div className="mx-auto max-w-3xl space-y-3">
      {want && !exact && (
        <p className="border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          No 7 Things was published on {fmt(want)}{shown ? ' — here is the one before it.' : ' — here are the Preseason Rankings.'}
        </p>
      )}
      <InsightSevenThings gender={g} base={`/${side}/insight/daily-report`} edition={shown} value={shown?.date ?? want ?? ''} max={newest} />
    </div>
    </>
  )
}

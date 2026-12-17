// Insight → Daily Report is the 7 Things (Kyle 2026-12-08: "remove the two tabs under daily report and just make it the 7
// things tab. the report is inside the 7 things article. make it look the same as the home page"): the edition drawn
// exactly as the home card draws it, its Daily Report on the edition's own Article | Daily Report tabs. The date in its
// header opens a calendar: ?date= shows the article published that day ("you select a date and it shows you the article
// published that day"); a day with none says so and shows the one before it. No date: the newest. Before the first
// edition: the Preseason Rankings (No. 1).
import { liveEditions, withTournaments } from '@/lib/sevenThingsPublic'
import { SiteTabs } from '@/components/site/SiteTabs'
import { InsightSevenThings } from './InsightSevenThings'
import { WeeklyReport } from './WeeklyReport'

const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

// two tabs (Kyle 2026-12-08): 7 Things, and the Weekly Report (src/components/insight/WeeklyReport.tsx)
export async function DailyReport({ side, date, view, tab, week }: { side: 'boys' | 'girls'; date: string | undefined; view?: string; tab?: string; week?: string }) {
  const base = `/${side}/insight/daily-report`
  const g = side === 'girls' ? 'F' : 'M'
  const active = view === 'weekly' ? 'weekly' : '7-things'
  const tabs = <div className="-mt-2 mb-6"><SiteTabs level={2} active={active} items={[{ key: '7-things', label: '7 Things', href: base }, { key: 'weekly', label: 'Weekly Report', href: `${base}?view=weekly` }]} /></div>
  if (active === 'weekly') return <>{tabs}<WeeklyReport side={side} tab={tab} week={week} /></>
  const editions = await liveEditions(g).catch(() => [])          // newest first
  const want = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null
  const exact = want ? editions.find(e => e.date === want) ?? null : null
  // its match day's Tournament Report rides inside the edition (Kyle 2026-12-16), as a tab beside Article and Daily Report
  const shown = await withTournaments(g, want ? exact ?? editions.find(e => e.date < want) ?? null : editions[0] ?? null)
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

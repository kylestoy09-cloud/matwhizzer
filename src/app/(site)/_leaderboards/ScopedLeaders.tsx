// The Leaderboards tab of a conference or section/group page (Kyle 2026-12-04): the regular-season Individual and Team
// leaderboards held to the conference's or the group's schools, for this season and last season. The same tables as the
// Leaders page (src/app/(site)/_leaderboards/LeaderboardsPage.tsx); the filter is fixed, so there's no filter box.
import { getSeasons } from '@/lib/seasons-server'
import { liveSeasonId } from '@/lib/seasons'
import { RS_INDIVIDUAL, RS_TEAM, WEIGHTS, hrefFor, readParams, type Gender } from '@/lib/leaderboards/config'
import { TabRow } from '@/components/leaderboards/LbParts'
import { InlineSeasonPicker } from '@/components/SeasonPicker'
import { IndividualTable, TeamTable } from './LeaderboardsPage'

type Raw = Record<string, string | string[] | undefined>

export async function ScopedLeaders({ gender, raw, path, keep, scope }: {
  gender: Gender
  raw: Raw
  path: string                       // the page's path
  keep: Record<string, string>       // the page's own settings, kept on every link (gender, tab)
  scope: { conf?: string[]; sec?: string[]; grp?: string[] }
}) {
  const seasons = await getSeasons()
  const live = liveSeasonId(seasons, gender) ?? seasons[0].id
  const options = [live, live - 1].filter(id => seasons.some(s => s.id === id))
  // the standard season picker (Kyle 2026-12-04: "a drop down accompanied by arrows"), held to this season and last;
  // it rides in ?season= like every season page
  const pick = Number(Array.isArray(raw.season) ? raw.season[0] : raw.season)
  const season = options.includes(pick) ? pick : live

  const p = { ...readParams({ ...raw, tab: 'regular' }, gender), conf: scope.conf ?? [], sec: scope.sec ?? [], grp: scope.grp ?? [] }
  const tail = (s: number) => `&${new URLSearchParams({ ...keep, ...(s === live ? {} : { season: String(s) }) }).toString()}`
  // the page's settings ride after the leaderboard's own; the fixed scope never goes in the address
  const L = (patch: Parameters<typeof hrefFor>[2]) => hrefFor(path, p, { tab: null, conf: null, sec: null, grp: null, ...patch }) + tail(season)
  const base = gender === 'M' ? '/boys' : '/girls'
  const fresh = { sort: null, n: null }
  const cats = p.side === 'team' ? RS_TEAM : RS_INDIVIDUAL
  const cat = cats.find(c => c.key === p.cat) ?? cats[0]

  const sideTabs = (['individual', 'team'] as const).map(s => ({ key: s, label: s === 'team' ? 'Team' : 'Individual', href: L({ side: s, cat: null, wt: null, ...fresh }) }))
  const catTabs = cats.map(c => ({ key: c.key, label: c.label, href: L({ cat: c.key, ...fresh }) }))
  const wtTabs = [{ key: 'all', label: 'All Weights', href: L({ wt: null, n: null }) },
    ...WEIGHTS[gender].map(w => ({ key: String(w), label: String(w), href: L({ wt: w, n: null }) }))]

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm text-slate-600">
        <span className="font-medium">Season</span>
        <InlineSeasonPicker arrows urlParam gender={gender} activeSeason={season} seasons={options} />
      </div>
      <TabRow items={sideTabs} active={p.side} level={2} />
      <TabRow items={catTabs} active={cat.key} level={2} />
      {cat.weights && <TabRow items={wtTabs} active={p.wt ? String(p.wt) : 'all'} level={3} />}
      <div className="pt-2">
        {p.side === 'individual'
          ? await IndividualTable({ gender, season, p, base, L, rs: true })
          : await TeamTable({ gender, season, p, base, L, rs: true })}
      </div>
    </div>
  )
}

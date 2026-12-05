// A section/group page, e.g. North I Group 3 (Kyle 2026-12-04): the school-style header in the section's color, then
// Standings (Power Points; before any are released everyone is 0-0 in last season's order), Leaderboards (this season
// and last season, held to the group's schools) and History (the group's champions for all of history: the section's
// sectional champion and the group's state champion, from src/lib/teamHistory.ts).
import { notFound } from 'next/navigation'
import { supabase } from '@/lib/supabase/public-cached'
import { withSeasonNames } from '@/lib/schoolSeasonNames'
import { sectionFromSlug, groupFromSlugRaw, formatSectionGroup } from '@/lib/sections'
import { getActiveSeason } from '@/lib/get-season'
import { buildPowerPointStandings } from '@/lib/standings'
import { boysTeamHistory } from '@/lib/teamHistory'
import { getSiteLook } from '@/lib/siteLookServer'
import { lookAccent, lookTile } from '@/lib/siteLook'
import { OrgHeader } from '@/components/site/OrgHeader'
import { SiteTabs } from '@/components/site/SiteTabs'
import { PowerPointTable } from '@/components/StandingsTable'
import { SchoolTag } from '@/components/SchoolTag'
import { NjwhLink } from '@/components/site/NjwhLink'
import type { TeamChamp } from '@/lib/teamHistory'
import { ScopedLeaders } from '@/app/(site)/_leaderboards/ScopedLeaders'

type Raw = Record<string, string | string[] | undefined>
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? ''
const SECTIONS = ['North I', 'North II', 'Central', 'South']
const HISTORY_KEY: Record<string, string> = { '1': '1', '2': '2', '3': '3', '4': '4', '5': '5', A: 'npa', B: 'npb' }

export async function GroupPageCore({ secSlug, grpSlug, raw, path, keep = {} }: { secSlug: string; grpSlug: string; raw: Raw; path: string; keep?: Record<string, string> }) {
  const section = sectionFromSlug(secSlug)
  const group = groupFromSlugRaw(grpSlug)
  if (!section || !group) notFound()
  const gender = one(raw.gender) === 'girls' ? 'girls' : 'boys'
  const g = gender === 'girls' ? 'F' : 'M'
  const t = one(raw.tab)
  const tab = t === 'leaders' || t === 'history' ? t : 'standings'
  const season = await getActiveSeason(g)
  const title = formatSectionGroup(section, group) ?? `${section} ${group}`

  const { data } = await supabase.from('schools').select('id, display_name, mascot, primary_color, logo_url, header_background')
    .eq('section', section).eq('classification', group).eq('is_combined', false).order('display_name')
  const schools = await withSeasonNames(supabase as never, (data ?? []) as { id: number; display_name: string; mascot: string | null; primary_color: string | null; logo_url: string | null; header_background: string | null }[], season, g)
  if (!schools.length) notFound()

  // the section's color, as on the Standings buttons (Non-Public: the accent)
  const look = await getSiteLook()
  const i = SECTIONS.indexOf(section)
  const { bg, fg } = i >= 0 ? lookTile(look, 'boys', i + 1) : lookAccent(look, 'boys')
  const href = (tb: string, gd = gender) => `${path}?${new URLSearchParams({ ...keep, gender: gd, ...(tb === 'standings' ? {} : { tab: tb }) }).toString()}`
  const tabs = [{ key: 'standings', label: 'Standings', href: href('standings') }, { key: 'leaders', label: 'Leaderboards', href: href('leaders') },
    ...(gender === 'boys' ? [{ key: 'history', label: 'History', href: href('history') }] : [])]

  let body: React.ReactNode
  if (tab === 'leaders') {
    body = <ScopedLeaders gender={g} raw={raw} path={path} keep={{ ...keep, gender, tab: 'leaders' }} scope={{ sec: [section], grp: [group] }} />
  } else if (tab === 'history' && gender === 'boys') {
    const hist = (await boysTeamHistory()).find(h => h.key === HISTORY_KEY[group])
    if (!hist) body = <p className="text-sm text-slate-500">No champions on file yet.</p>
    else {
      // Non-Public: all of its rows (A/B is its own championship); a public group: only this section's sectional
      // champion — the statewide group title is not the section's (Kyle 2026-12-04)
      const keep = section === 'Non-Public' ? hist.rows : [section]
      const name = (r: string) => (r === 'State' ? `${hist.label} State` : section === 'Non-Public' ? r : `${section} Sectional`)
      body = <GroupHistory label={section === 'Non-Public' ? hist.label : title} cols={keep.map(name)}
        champs={hist.champs.filter(c => keep.includes(c.row)).map(c => ({ ...c, row: name(c.row) }))} />
    }
  } else {
    const standings = await buildPowerPointStandings(schools, gender, season)
    body = (
      <>
        {standings[0]?.from_prior && <p className="text-xs text-slate-500 mb-4">No Power Points released yet this season: every team is 0-0, listed in the order they finished last season.</p>}
        <PowerPointTable standings={standings} gender={gender} />
      </>
    )
  }

  return (
    <div>
      <OrgHeader name={title} subtitle={`${schools.length} schools · ${gender === 'girls' ? 'Girls' : 'Boys'} Wrestling`} bg={bg} fg={fg}
        gender={gender} season={season} otherHref={href(tab === 'history' ? 'standings' : tab, gender === 'boys' ? 'girls' : 'boys')}
        back={{ href: `/${gender}/standings?view=group`, label: 'All Groups' }} />
      <div className="max-w-5xl mx-auto px-4 pt-4 pb-10">
        <div className="mb-6"><SiteTabs items={tabs} active={tab} /></div>
        {body}
      </div>
    </div>
  )
}

// the group's champions as a list down the page, newest year first (Kyle 2026-12-04: "a vertical list by year instead
// of a horizontal table"): one row a year, a column for each title (a public group: its sectional only; Non-Public: State/North/South)
function GroupHistory({ label, cols, champs }: { label: string; cols: string[]; champs: TeamChamp[] }) {
  const years = [...new Set(champs.map(c => c.year))].sort((a, b) => b - a)
  if (!years.length) return <p className="text-sm text-slate-500">No champions on file yet.</p>
  const at = new Map(champs.map(c => [`${c.row}|${c.year}`, c]))
  const season = (y: number) => `${y - 1}-${String(y).slice(-2)}`
  const ours = champs.filter(c => !c.njwh).map(c => c.year)
  return (
    <section>
      <h2 className="mb-0.5 text-base font-semibold text-slate-800">{label} Team Champions</h2>
      <p className="mb-3 text-xs font-medium text-slate-500">Goes back to {season(years[years.length - 1])}.</p>
      <div className="overflow-x-auto border border-black bg-white">
        <table className="w-full text-sm">
          <thead><tr className="bg-slate-900 text-white">
            <th className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide w-24">Season</th>
            {cols.map(c => <th key={c} className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide">{c}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-slate-100">
            {years.map(y => (
              <tr key={y} className="hover:bg-slate-50">
                <td className="px-3 py-1 font-semibold text-slate-700 tabular-nums whitespace-nowrap">{season(y)}</td>
                {cols.map(c => { const x = at.get(`${c}|${y}`); return (
                  <td key={c} className="px-3 py-1 whitespace-nowrap">
                    {x ? (x.school_id != null ? <SchoolTag id={x.school_id} name={x.school} /> : <span>{x.school}</span>) : <span className="text-slate-300">—</span>}
                  </td>) })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {champs.some(c => c.njwh) && <p className="mt-2 text-xs text-slate-500">Team champions {ours.length ? `before ${season(Math.min(...ours))} ` : ''}are from <NjwhLink />.</p>}
    </section>
  )
}

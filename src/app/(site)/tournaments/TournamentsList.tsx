// The Tournaments page for one side (2026-11-07): the standard header (title, season picker, summary)
// with Tournaments / Jamborees tabs on the girls side (Kyle 2026-11-11; the boys have no jamborees) and month
// tabs under them, then the table for the
// picked season, kind and month: Tournament, Date, Winner (from the copied standings), or Jamboree, Date,
// Teams, Top Team, Pts, Record (team points by standard dual scoring, src/lib/jamboreeResults.ts).
// The page opens on the month of the latest event that has started (else the first month).
import Link from 'next/link'
import { supabase } from '@/lib/supabase/public-cached'
import { SchoolTag } from '@/components/SchoolTag'
import { InlineSeasonPicker } from '@/components/SeasonPicker'
import { SiteTabs } from '@/components/site/SiteTabs'
import { StdHeader } from '@/components/site/StdPage'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { getActiveSeason } from '@/lib/get-season'
import { getSeasonLabel } from '@/lib/seasons-server'
import { jamboreeTeams, jamboreeRecord, type JamboreeTeam } from '@/lib/jamboreeResults'

function formatDateRange(start: string, end: string | null): string {
  const s = new Date(start + 'T12:00:00')
  if (!end || end === start) {
    return s.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  }
  const e = new Date(end + 'T12:00:00')
  if (s.getFullYear() === e.getFullYear()) {
    if (s.getMonth() === e.getMonth()) {
      return `${s.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}–${e.getDate()}, ${s.getFullYear()}`
    }
    return `${s.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${e.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
  }
  return `${s.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} – ${e.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
}

const monthName = (ym: string) => new Date(`${ym}-15T12:00:00`).toLocaleDateString('en-US', { month: 'long' })

// preview.stars (Kyle 2026-12-03, live the same day): the month's tournaments grouped by star rating, from the point value —
// 20 = 5 stars, 15 = 4, 10 = 3, 5 = 2, below 5 (and not rated yet) = 1; dual tournaments a group of their own
// the weekend a date falls in: its week's Sunday (Monday through Sunday count as one weekend)
const weekendOf = (d: string) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + ((7 - t.getUTCDay()) % 7)); return t.toISOString().slice(0, 10) }
const starsOf = (pv: number | null) => (pv == null ? 1 : pv >= 20 ? 5 : pv >= 15 ? 4 : pv >= 10 ? 3 : pv >= 5 ? 2 : 1)
export async function TournamentsList({ gender, month, kind, preview }: { gender: 'M' | 'F'; month: string | undefined; kind: 'tournaments' | 'jamborees'; preview?: { stars?: boolean } }) {
  const side = gender === 'F' ? 'girls' : 'boys'
  const season = await getActiveSeason(gender)
  const label = await getSeasonLabel(season)
  const [{ data: tournsData }, { data: winnersData }] = await Promise.all([
    supabase
      .from(gender === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments')
      .select('id, name, start_date, end_date, tournament_type, point_value, kind, source_format')
      .eq('season', label ?? '')
      .order('start_date', { ascending: false }),
    // the top NJSIAA team (Kyle 2026-11-20: a CT school topped Sam Cali) — the best-placed NJ school per tournament
    supabase
      .from('in_season_tournament_team_scores')
      .select('tournament_id, place, score, school:schools!school_id(id, display_name, logo_url, header_background, is_nj)')
      .lte('place', 10)
      .order('place'),
  ])

  const isJam = gender === 'F' && kind === 'jamborees'   // jamborees are girls only (Kyle 2026-11-11)
  const { data: jamsData } = isJam
    ? await supabase.from('jamborees_girls')
        .select('id, name, start_date, end_date').eq('season', label ?? '').order('start_date', { ascending: false })
    : { data: null }
  // marked inactive for the season (Tournament Hub): not listed. Asked apart so the list still loads before the column exists
  const { data: off } = isJam ? { data: null } : await supabase.from(gender === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments').select('id').eq('season', label ?? '').not('inactive_at', 'is', null)
  const offIds = new Set((off ?? []).map(r => r.id as string))
  const rows = (isJam ? jamsData ?? [] : (tournsData ?? []).filter(t => !offIds.has(t.id))) as { id: string; name: string; start_date: string; end_date: string | null; tournament_type?: string | null; point_value?: number | null; kind?: string | null }[]
  type Winner = { tournament_id: string; place: number; score: number; school: { id: number; display_name: string; logo_url: string | null; header_background: string | null; is_nj: boolean } | null }
  const winnersMap = new Map<string, Winner>()
  for (const w of (winnersData ?? []) as unknown as Winner[]) {
    if (w.school?.is_nj && !winnersMap.has(w.tournament_id)) winnersMap.set(w.tournament_id, w)
  }
  // a tournament with no bracket (results copied team by team) and no copied standings: the NJ team with the most wins
  // (Kyle 2026-12-14); a tie goes to the team with fewer losses. Copied standings, where there are any, still decide it.
  const listIds = isJam ? [] : ((tournsData ?? []) as { id: string; source_format?: string | null }[]).filter(t => t.source_format === 'school_tracking' && !winnersMap.has(t.id)).map(t => t.id)
  if (listIds.length) {
    const { data: lb } = await fetchAllRows<{ id: string; in_season_tournament_id: string; winner: number | null; wrestler1_school_id: number | null; wrestler2_school_id: number | null }>((from, to) =>
      supabase.from(gender === 'F' ? 'tournament_bouts_girls' : 'tournament_bouts').select('id, in_season_tournament_id, winner, wrestler1_school_id, wrestler2_school_id').in('in_season_tournament_id', listIds).order('id').range(from, to))
    const tally = new Map<string, Map<number, { w: number; l: number }>>()
    for (const b of lb) {
      if (b.winner !== 1 && b.winner !== 2) continue
      const m = tally.get(b.in_season_tournament_id) ?? tally.set(b.in_season_tournament_id, new Map()).get(b.in_season_tournament_id)!
      for (const [sid, won] of [[b.wrestler1_school_id, b.winner === 1], [b.wrestler2_school_id, b.winner === 2]] as const) {
        if (sid == null) continue
        const r = m.get(sid) ?? m.set(sid, { w: 0, l: 0 }).get(sid)!
        if (won) r.w++; else r.l++
      }
    }
    const sids = [...new Set([...tally.values()].flatMap(m => [...m.keys()]))]
    const { data: sch } = sids.length ? await supabase.from('schools').select('id, display_name, logo_url, header_background, is_nj').in('id', sids) : { data: [] }
    const njSchool = new Map(((sch ?? []) as NonNullable<Winner['school']>[]).filter(s => s.is_nj).map(s => [s.id, s]))
    for (const [tid, m] of tally) {
      const best = [...m.entries()].filter(([sid, r]) => njSchool.has(sid) && r.w > 0).sort((a, b) => b[1].w - a[1].w || a[1].l - b[1].l || njSchool.get(a[0])!.display_name.localeCompare(njSchool.get(b[0])!.display_name))[0]
      if (best) winnersMap.set(tid, { tournament_id: tid, place: 1, score: best[1].w, school: njSchool.get(best[0])! })
    }
  }

  const months = [...new Set(rows.map(r => r.start_date.slice(0, 7)))].sort()
  const today = new Date().toISOString().slice(0, 10)
  const started = rows.filter(r => r.start_date <= today).map(r => r.start_date.slice(0, 7)).sort()
  const active = month && months.includes(month) ? month : (started.at(-1) ?? months[0])
  const shown = rows.filter(r => r.start_date.slice(0, 7) === active)
  const base = `/${side}/tournaments`
  const kindQ = isJam ? 'kind=jamborees&' : ''

  // Jamborees: each shown jamboree's teams, from its pairings
  const jamTeams = new Map<string, JamboreeTeam[]>()
  const schoolNames = new Map<number, string>()
  if (isJam && shown.length) {
    const { data: pairings } = await supabase.from('dual_meets_girls')
      .select('id, jamboree_id, team1_school_id, team2_school_id, team1_score, team2_score')
      .in('jamboree_id', shown.map(r => r.id)).order('id').range(0, 4999)
    for (const r of shown) jamTeams.set(r.id, jamboreeTeams((pairings ?? []).filter(p => p.jamboree_id === r.id)))
    const tops = [...new Set([...jamTeams.values()].flatMap(ts => ts.filter(t => t.pts === ts[0]?.pts).map(t => t.school_id)))]
    if (tops.length) {
      const { data: sch } = await supabase.from('schools').select('id, display_name').in('id', tops)
      for (const x of sch ?? []) schoolNames.set(x.id, x.display_name)
    }
  }

  // weekendLines: a darker line where a new weekend starts (Kyle 2026-12-03; the star groups, earliest first)
  const tournTable = (list: typeof shown, title?: React.ReactNode, weekendLines = false) => (
        <div className="border border-black rounded-none overflow-x-auto">
          <table className="min-w-max w-full text-[13px]">
            <thead>
              {/* the star rating (or Dual Tournaments) on its own row above the column names (Kyle 2026-12-03) */}
              {title && (
                <tr className="bg-black text-white">
                  <th colSpan={3} className="text-center px-3 py-1.5 text-xs font-bold whitespace-nowrap">{title}</th>
                </tr>
              )}
              <tr className="bg-slate-900 text-white">
                <th className="text-left px-3 py-1 text-xs font-bold uppercase tracking-wide whitespace-nowrap">Tournament</th>
                <th className="text-left px-3 py-1 text-xs font-bold uppercase tracking-wide whitespace-nowrap">Date</th>
                <th className="text-left px-3 py-1 text-xs font-bold uppercase tracking-wide whitespace-nowrap">Top NJ Team</th>
              </tr>
            </thead>
            <tbody>
              {/* rows a touch tighter than the standard py-1 (Kyle 2026-12-03: "shave them down a tad") */}
              {list.map((t, i) => {
                const winner = winnersMap.get(t.id)
                return (
                  <tr key={t.id} className={`border-t ${weekendLines && i > 0 && weekendOf(t.start_date) !== weekendOf(list[i - 1].start_date) ? 'border-t-2 border-slate-500' : 'border-slate-100'} ${i % 2 === 0 ? 'bg-white' : 'bg-slate-50'}`}>
                    <td className="px-3 py-0.5 leading-tight">
                      <Link href={`/tournaments/${t.id}`} className="font-medium text-slate-800 hover:underline">
                        {t.name}
                      </Link>
                      {t.tournament_type === 'outside' && (
                        <span className="ml-2 text-[10px] leading-none px-1.5 py-0.5 rounded-full bg-blue-900 text-white">Out of State</span>
                      )}
                    </td>
                    <td className="px-3 py-0.5 leading-tight text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDateRange(t.start_date, t.end_date)}
                    </td>
                    <td className="px-3 py-0.5 leading-tight text-slate-700 whitespace-nowrap">
                      {winner?.school ? <SchoolTag id={winner.school.id} name={winner.school.display_name} className="" /> : <span className="text-slate-300">—</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
  )

  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <StdHeader title={`${gender === 'F' ? 'Girls' : 'Boys'} Tournaments`} summaryKey="tournaments"
        picker={<InlineSeasonPicker gender={gender} activeSeason={season} arrows />}
        tabs={<>
          {gender === 'F' && <SiteTabs items={[{ key: 'tournaments', label: 'Tournaments', href: base }, { key: 'jamborees', label: 'Jamborees', href: `${base}?kind=jamborees` }]} active={isJam ? 'jamborees' : 'tournaments'} />}
          {months.length > 0 && <SiteTabs level={gender === 'F' ? 2 : 1} items={months.map(m => ({ key: m, label: monthName(m), href: `${base}?${kindQ}month=${m}` }))} active={active} />}
        </>} />

      {shown.length === 0 ? (
        <div className="border border-black rounded-none bg-white p-8 text-center">
          <p className="text-sm text-slate-500">No {isJam ? 'jamborees' : 'tournaments'} yet this season.</p>
        </div>
      ) : isJam ? (
        <div className="border border-black rounded-none overflow-x-auto">
          <table className="min-w-max w-full text-[13px]">
            <thead>
              <tr className="bg-slate-900 text-white">
                {['Jamboree', 'Date', 'Teams', 'Top Team', 'Pts', 'Record'].map(c => (
                  <th key={c} className="text-left px-3 py-1 text-xs font-bold uppercase tracking-wide whitespace-nowrap">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((j, i) => {
                const teams = jamTeams.get(j.id) ?? []
                const top = teams.filter(t => t.pts === teams[0]?.pts)
                return (
                  <tr key={j.id} className={`border-t border-slate-100 ${i % 2 === 0 ? 'bg-white' : 'bg-slate-50'}`}>
                    <td className="px-3 py-1">
                      <Link href={`/jamborees/${j.id}`} className="font-medium text-slate-800 hover:underline">{j.name}</Link>
                    </td>
                    <td className="px-3 py-1 text-slate-500 whitespace-nowrap tabular-nums">{formatDateRange(j.start_date, j.end_date)}</td>
                    <td className="px-3 py-1 text-slate-700 tabular-nums">{teams.length || '—'}</td>
                    <td className="px-3 py-1 text-slate-700 whitespace-nowrap">
                      {top.length === 0 ? <span className="text-slate-300">—</span> : (
                        <span className="inline-flex items-center gap-2">
                          {top.map((t, k) => <span key={t.school_id} className="inline-flex items-center gap-2">{k > 0 && <span className="text-slate-400">/</span>}<SchoolTag id={t.school_id} name={schoolNames.get(t.school_id)} className="" /></span>)}
                          {top.length > 1 && <span className="text-xs text-slate-400">(tie)</span>}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-1 text-slate-700 tabular-nums">{top[0]?.pts ?? '—'}</td>
                    <td className="px-3 py-1 text-slate-700 tabular-nums whitespace-nowrap">{top.length === 1 ? jamboreeRecord(top[0]) : top.length > 1 ? top.map(jamboreeRecord).join(' / ') : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : preview?.stars ? (
        <div className="space-y-4">
          {[5, 4, 3, 2, 1].map(n => {
            // earliest first (Kyle 2026-12-03)
            const list = shown.filter(t => t.kind !== 'dual_tournament' && starsOf(t.point_value ?? null) === n).sort((a, b) => a.start_date.localeCompare(b.start_date) || a.name.localeCompare(b.name))
            return list.length ? <div key={n}>{tournTable(list, <span className="inline-flex items-center gap-2"><span className="text-sm leading-none tracking-tight"><span className="text-amber-300">{'★'.repeat(n)}</span><span className="text-slate-600">{'★'.repeat(5 - n)}</span></span><span className="uppercase tracking-wide">{n}-Star</span><span className="text-xs font-normal text-slate-400">{list.length}</span></span>, true)}</div> : null
          })}
          {/* dual tournaments by date, earliest first (Kyle 2026-12-03) */}
          {shown.some(t => t.kind === 'dual_tournament') && <div>{tournTable(shown.filter(t => t.kind === 'dual_tournament').sort((a, b) => a.start_date.localeCompare(b.start_date) || a.name.localeCompare(b.name)), <span className="inline-flex items-center gap-2"><span className="uppercase tracking-wide">Dual Tournaments</span> <span className="text-xs font-normal text-slate-400">{shown.filter(t => t.kind === 'dual_tournament').length}</span></span>, true)}</div>}
        </div>
      ) : tournTable(shown)}
    </div>
  )
}

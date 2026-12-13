'use client'

import { useState, useEffect, useCallback, useMemo, Fragment, type ReactNode } from 'react'
import Link from 'next/link'
import { SchoolTagView, badgeOfSchool } from '@/components/SchoolTagView'
import { useRouter } from 'next/navigation'
import { createSupabaseBrowser } from '@/lib/supabase/client'
import { getAllConferences } from '@/lib/conferences'
import { getAllSections, getAllGroups } from '@/lib/sections'
import { StdHeader } from '@/components/site/StdPage'
import { FilterDrop } from '@/components/site/FilterDrop'
import type { ScheduledEvent } from '@/app/api/schedule/events/route'

// ── Types ─────────────────────────────────────────────────────────────────────


type DualMeet = {
  id: string
  meet_date: string
  team1_score: number | null
  team2_score: number | null
  status: string
  is_playoff: boolean
  team1: { id: number; display_name: string; logo_url: string | null; header_background: string | null } | null
  team2: { id: number; display_name: string; logo_url: string | null; header_background: string | null } | null
}

type Tournament = {
  id: string
  name: string
  start_date: string
  end_date: string | null
}

type TournamentWinner = {
  tournament_id: string
  school: { id: number; display_name: string; logo_url: string | null; header_background: string | null } | null
}

type CalendarEvent = {
  id: number
  label: string
  event_category: string
  event_type: string | null
}

type PostseasonTourney = {
  id: number
  name: string
  tournament_type: string
}

// ── Constants ─────────────────────────────────────────────────────────────────

const CONFERENCES = getAllConferences().map(c => c.name)
const SECTIONS    = getAllSections().map(s => s.name)
const GROUPS      = getAllGroups().map(g => ({ value: g.name, label: g.label }))

function todayLocal(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ── Section header row ────────────────────────────────────────────────────────

function SectionHeader({ label, count }: { label: string; count: number }) {
  return (
    <tr className="border-t border-slate-200 bg-slate-100">
      <td colSpan={3} className="px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-slate-500">
        {label}{count > 0 ? ` — ${count}` : ''}
      </td>
    </tr>
  )
}

// ── Main component ─────────────────────────────────────────────────────────────

// preview.splitTables (Kyle 2026-12-03, Aesthetic mock first): one table per kind of event
// preview.groups (Kyle 2026-12-03, live the same day): a Dual Tournaments table, and each dual tournament / quad / tri drops down
// to its duals — results once in (from Duals), else each pairing's match card
// preview.results (Kyle 2026-12-07; live the same day — "looks good ship it"): wrestled duals in their own Final table, apart from the ones still
// to come (each table its own color), and a result reads winner first — "Collingswood over Audubon 42–21"
export function ScheduleClient({ gender = 'M', preview }: { gender?: 'M' | 'F'; preview?: { splitTables?: boolean; groups?: boolean; ranks?: boolean; yourSchools?: boolean; results?: boolean } }) {
  const split = !!preview?.splitTables
  const resultsOn = split && !!preview?.results
  const groupsOn = split && !!preview?.groups
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set())
  // team rankings by the names (Kyle 2026-12-06, mock first): the State rank; with sections picked, one Duals table per
  // section and each team's own section rank with its section ("2 (South)" vs "4 (Central)")
  const ranksOn = !!preview?.ranks
  const [ranks, setRanks] = useState<Record<number, { state: number | null; section: { name: string; rank: number } | null }>>({})
  const [schoolSection, setSchoolSection] = useState<Map<number, string>>(new Map())
  // Your Schools (Kyle 2026-12-06, mock first): the signed-in fan's schools (theirs, followed, followed wrestlers')
  // get their own table on top with the day's tournaments, tris / quads and duals; silent when there are none
  const yourOn = !!preview?.yourSchools
  const [yourIds, setYourIds] = useState<number[]>([])
  useEffect(() => { if (yourOn) fetch(`/api/me/schools?gender=${gender}`).then(r => r.json()).then(d => setYourIds(d.ids ?? [])).catch(() => {}) }, [yourOn, gender])
  const supabase = useMemo(() => createSupabaseBrowser(), [])

  const [date, setDate]           = useState(todayLocal)
  const [loading, setLoading]     = useState(false)

  // In-season tournaments
  const [tournaments, setTournaments]     = useState<Tournament[]>([])
  const [tournWinners, setTournWinners]   = useState<Map<string, TournamentWinner['school']>>(new Map())

  // Dual meets (non-playoff)
  const [dualMeets, setDualMeets]         = useState<DualMeet[]>([])
  // the master schedule (Schedule Import, pushed): events not wrestled yet (Kyle 2026-11-30)
  const [scheduled, setScheduled]         = useState<ScheduledEvent[]>([])

  // New sections
  const [calendarEvents,     setCalendarEvents]     = useState<CalendarEvent[]>([])
  const [playoffMeets,       setPlayoffMeets]       = useState<DualMeet[]>([])
  const [postseasonTourneys, setPostseasonTourneys] = useState<PostseasonTourney[]>([])

  // Filter state
  const [openDrop, setOpenDrop] = useState<string | null>(null)
  const [selConfs,    setSelConfs]    = useState<Set<string>>(new Set())
  const [selGroups,   setSelGroups]   = useState<Set<string>>(new Set())
  const [selSections, setSelSections] = useState<Set<string>>(new Set())

  // the whole day's schedule and the fan's own duals, whatever filter is picked: the Your Schools table is in addition to
  // the page, never a filter of it (Kyle 2026-12-06: the old "My Schools" checkbox is gone)
  const [schedAll, setSchedAll] = useState<ScheduledEvent[]>([])
  const [yourMeets, setYourMeets] = useState<DualMeet[]>([])

  // Resolve school IDs from active filters
  const resolveSchoolIds = useCallback(async (): Promise<number[] | null> => {
    // Conference on its own; Group and Section narrow together (Group 3 + North II = North II's Group 3)
    if (!selConfs.size && !selGroups.size && !selSections.size) return null

    let q = supabase.from('schools').select('id').eq('is_nj', true)
    if (selConfs.size) q = q.in('athletic_conference', [...selConfs])
    else {
      if (selGroups.size)   q = q.in('classification', [...selGroups])
      if (selSections.size) q = q.in('section', [...selSections])
    }
    const { data } = await q

    return (data ?? []).map((r: { id: number }) => r.id)
  }, [selConfs, selGroups, selSections, supabase])

  useEffect(() => {
    if (!ranksOn) return
    fetch(`/api/rankings/insight?gender=${gender}&mode=ranks`).then(r => r.json()).then(d => setRanks(d.ranks ?? {})).catch(() => {})
    // the rankings' sections (whizRank.schoolSections): a Non-Public school by its home section, so a dual's table and its
    // rank tag agree (review 2026-12-06)
    supabase.from('schools').select('id, section, locale_section').eq('is_nj', true).limit(2000).then(({ data }) => setSchoolSection(new Map((data ?? []).map(r => [r.id as number, (r.section === 'Non-Public' ? r.locale_section : r.section) as string | null]).filter((x): x is [number, string] => !!x[1]))))
  }, [ranksOn, gender, supabase])

  // Fetch events
  const fetchEvents = useCallback(async () => {
    setLoading(true)
    try {
      const schoolIds = await resolveSchoolIds()
      const schedP = fetch(`/api/schedule/events?gender=${gender}&date=${date}`).then(r => r.json()).then(d => (d.events ?? []) as ScheduledEvent[]).catch(() => [] as ScheduledEvent[])

      const tournTable = gender === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments'
      const boutTable  = gender === 'F' ? 'tournament_bouts_girls'     : 'tournament_bouts'
      const dualTable  = gender === 'F' ? 'dual_meets_girls'            : 'dual_meets'

      // In-season tournament queries (may be filtered by school later)
      let multiDayQuery = supabase
        .from(tournTable)
        .select('id, name, start_date, end_date')
        .lte('start_date', date)
        .gte('end_date', date)
        .order('name')

      let singleDayQuery = supabase
        .from(tournTable)
        .select('id, name, start_date, end_date')
        .eq('start_date', date)
        .is('end_date', null)
        .order('name')

      // Dual meets: all for this date (split into playoff / non-playoff after fetch)
      let meetQuery = (supabase as any)
        .from(dualTable)
        .select(`
          id, meet_date, team1_score, team2_score, status, is_playoff,
          team1:schools!team1_school_id(id, display_name, logo_url, header_background),
          team2:schools!team2_school_id(id, display_name, logo_url, header_background)
        `)
        .eq('meet_date', date)
        .order('meet_date')

      // NJSIAA calendar events — exact date (no end_date)
      const calExactQuery = supabase
        .from('season_calendar')
        .select('id, label, event_category, event_type')
        .eq('event_date', date)
        .is('event_date_end', null)

      // NJSIAA calendar events — range covering this date
      const calRangeQuery = supabase
        .from('season_calendar')
        .select('id, label, event_category, event_type')
        .lte('event_date', date)
        .gte('event_date_end', date)

      // Postseason tournaments — gender-specific, multi-day
      const psMultiQuery = supabase
        .from('tournaments')
        .select('id, name, tournament_type')
        .eq('gender', gender)
        .lte('start_date', date)
        .gte('end_date', date)

      // Postseason tournaments — gender-specific, single-day
      const psSingleQuery = supabase
        .from('tournaments')
        .select('id, name, tournament_type')
        .eq('gender', gender)
        .eq('start_date', date)
        .is('end_date', null)

      // If school filter active, filter dual meets and look up matching tournament IDs
      let skipInSeasonTournaments = false

      if (schoolIds !== null) {
        meetQuery = meetQuery.or(
          schoolIds.map(id => `team1_school_id.eq.${id},team2_school_id.eq.${id}`).join(',')
        )

        const { data: boutSchools } = await supabase
          .from(boutTable)
          .select('in_season_tournament_id')
          .or(schoolIds.map(id => `wrestler1_school_id.eq.${id},wrestler2_school_id.eq.${id}`).join(','))

        const tidSet = [...new Set((boutSchools ?? []).map((b: { in_season_tournament_id: string }) => b.in_season_tournament_id))]

        if (tidSet.length === 0) {
          skipInSeasonTournaments = true
        } else {
          multiDayQuery  = multiDayQuery.in('id', tidSet)
          singleDayQuery = singleDayQuery.in('id', tidSet)
        }
      }

      // Run all queries in parallel (calendar + postseason always; in-season only if needed)
      const [meetRes, calExactRes, calRangeRes, psMultiRes, psSingleRes] = await Promise.all([
        meetQuery,
        calExactQuery,
        calRangeQuery,
        psMultiQuery,
        psSingleQuery,
      ])

      // Calendar banners — deduplicate by id
      const seenCal = new Set<number>()
      const mergedCal: CalendarEvent[] = []
      for (const e of [...(calExactRes.data ?? []), ...(calRangeRes.data ?? [])]) {
        if (!seenCal.has(e.id)) { seenCal.add(e.id); mergedCal.push(e as CalendarEvent) }
      }
      setCalendarEvents(mergedCal)

      // Postseason tournaments — deduplicate
      const seenPs = new Set<number>()
      const mergedPs: PostseasonTourney[] = []
      for (const t of [...(psMultiRes.data ?? []), ...(psSingleRes.data ?? [])]) {
        const row = t as PostseasonTourney
        if (!seenPs.has(row.id)) { seenPs.add(row.id); mergedPs.push(row) }
      }
      mergedPs.sort((a, b) => a.name.localeCompare(b.name))
      setPostseasonTourneys(mergedPs)

      // the master schedule for the date (the school filter applies to its teams too)
      const sched = await schedP
      setScheduled(schoolIds === null ? sched : sched.filter(e => e.teams.some(t => schoolIds.includes(t.id))))
      setSchedAll(sched)

      // Dual meets — split into playoff vs regular
      const allMeets = (meetRes.data ?? []) as unknown as DualMeet[]
      setDualMeets(allMeets.filter(m => !m.is_playoff))
      setPlayoffMeets(allMeets.filter(m => m.is_playoff))
      // the fan's duals that day, even when the filter leaves them out
      if (yourOn && yourIds.length && schoolIds !== null) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data: ym } = await (supabase as any).from(dualTable).select(`
          id, meet_date, team1_score, team2_score, status, is_playoff,
          team1:schools!team1_school_id(id, display_name, logo_url, header_background),
          team2:schools!team2_school_id(id, display_name, logo_url, header_background)
        `).eq('meet_date', date).or(yourIds.map(id => `team1_school_id.eq.${id},team2_school_id.eq.${id}`).join(','))
        setYourMeets(((ym ?? []) as DualMeet[]).filter(m => !m.is_playoff))
      } else setYourMeets([])

      // In-season tournaments
      if (skipInSeasonTournaments) {
        setTournaments([])
        setTournWinners(new Map())
        return
      }

      const [multiDayRes, singleDayRes] = await Promise.all([multiDayQuery, singleDayQuery])
      // marked inactive for the season (Tournament Hub): not shown. Asked apart so the day still loads before the column exists
      const dayIds = [...(multiDayRes.data ?? []), ...(singleDayRes.data ?? [])].map(t => (t as Tournament).id)
      const { data: offRows } = dayIds.length ? await supabase.from(tournTable).select('id').in('id', dayIds).not('inactive_at', 'is', null) : { data: null }
      const off = new Set((offRows ?? []).map(r => r.id as string))

      const seen = new Set<string>()
      const merged: Tournament[] = []
      for (const t of [...(multiDayRes.data ?? []), ...(singleDayRes.data ?? [])]) {
        const row = t as Tournament
        if (!seen.has(row.id) && !off.has(row.id)) { seen.add(row.id); merged.push(row) }
      }
      merged.sort((a, b) => a.name.localeCompare(b.name))
      setTournaments(merged)

      if (merged.length > 0) {
        const { data: wData } = await supabase
          .from('in_season_tournament_team_scores')
          .select('tournament_id, school:schools!school_id(id, display_name, logo_url, header_background)')
          .in('tournament_id', merged.map(t => t.id))
          .eq('place', 1)
        const wMap = new Map<string, TournamentWinner['school']>()
        for (const w of (wData ?? []) as unknown as TournamentWinner[]) {
          wMap.set(w.tournament_id, w.school)
        }
        setTournWinners(wMap)
      } else {
        setTournWinners(new Map())
      }
    } finally {
      setLoading(false)
    }
  }, [date, resolveSchoolIds, supabase, gender, yourOn, yourIds])

  useEffect(() => { fetchEvents() }, [fetchEvents])


  const activeFilterCount = selConfs.size + selGroups.size + selSections.size
  const clearFilters = () => { setSelConfs(new Set()); setSelGroups(new Set()); setSelSections(new Set()); setOpenDrop(null) }
  const isFiltered = activeFilterCount > 0

  const router = useRouter()

  // scheduled events not wrestled yet: a dual drops once its result is in (same two schools that day); a tournament once
  // its page is listed above (Kyle 2026-11-30, the master schedule)
  const wrestledPairs = new Set([...dualMeets, ...playoffMeets].map(m => [m.team1?.id ?? 0, m.team2?.id ?? 0].sort((a, b) => a - b).join('|')))
  const schedDuals = scheduled.filter(e => e.kind === 'dual' && !(e.teams.length === 2 && wrestledPairs.has(e.teams.map(t => t.id).sort((a, b) => a - b).join('|'))))
  const schedMulti = scheduled.filter(e => e.kind === 'tri' || e.kind === 'quad' || e.kind === 'jamboree')
  const schedTourneys = scheduled.filter(e => (e.kind === 'tournament' || (e.kind === 'dual_tournament' && !groupsOn)) && !(e.tournament_id && tournaments.some(t => t.id === e.tournament_id)))
  // the groups (dual tournaments, quads, tris) and the wrestled duals inside each: both schools among its teams
  const groupEvents = groupsOn ? scheduled.filter(e => e.kind === 'dual_tournament' || e.kind === 'tri' || e.kind === 'quad') : []
  const allDuals = [...dualMeets, ...yourMeets.filter(y => !dualMeets.some(m => m.id === y.id))]
  const meetsOf = (e: ScheduledEvent) => { const ids = new Set(e.teams.map(t => t.id)); return allDuals.filter(m => m.team1 && m.team2 && ids.has(m.team1.id) && ids.has(m.team2.id)) }
  const inGroup = new Set(groupEvents.flatMap(e => meetsOf(e).map(m => m.id)))
  const hasAnyContent = postseasonTourneys.length > 0 || playoffMeets.length > 0 || tournaments.length > 0 || dualMeets.length > 0 || schedDuals.length > 0 || schedMulti.length > 0 || schedTourneys.length > 0

  return (
    <div className="max-w-4xl mx-auto px-4 py-10">
      <StdHeader title={`${gender === 'F' ? 'Girls' : 'Boys'} Scores`} summaryKey="schedule" />

      {/* Controls box */}
      <div className="border border-slate-200 bg-slate-50 p-4 mb-6 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-start gap-3">
          {/* Date picker */}
          <input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            className="border border-black px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-500 rounded-none shrink-0"
          />

          {/* Conference, Group, Section: three dropdowns (Kyle, 2026-11-06). Conference alone; Group and
              Section together */}
              <FilterDrop label="Conference" options={CONFERENCES.map(c => ({ value: c, label: c }))} picked={selConfs}
                onChange={v => { setSelConfs(v); setSelGroups(new Set()); setSelSections(new Set()) }}
                disabled={selGroups.size + selSections.size > 0} open={openDrop === 'c'} setOpen={v => setOpenDrop(v ? 'c' : null)} />
              <FilterDrop label="Group" options={GROUPS} picked={selGroups} onChange={setSelGroups}
                disabled={selConfs.size > 0} open={openDrop === 'g'} setOpen={v => setOpenDrop(v ? 'g' : null)} />
              <FilterDrop label="Section" options={SECTIONS.map(x => ({ value: x, label: x }))} picked={selSections} onChange={setSelSections}
                disabled={selConfs.size > 0} open={openDrop === 's'} setOpen={v => setOpenDrop(v ? 's' : null)} />
        </div>

        {isFiltered && (
          <div className="flex justify-end">
            <button onClick={clearFilters} className="text-xs text-slate-400 hover:text-slate-700 underline">Clear — show all NJSIAA</button>
          </div>
        )}
      </div>

      {/* NJSIAA Calendar Banners */}
      {calendarEvents.length > 0 && (
        <div className="mb-4 space-y-1.5">
          {calendarEvents.map(ev => (
            <div
              key={ev.id}
              className={`flex items-center gap-2 px-3 py-2 text-sm border-l-4 ${
                /^(team_|individual_|state_)/.test(ev.event_category)
                  ? 'border-amber-500 bg-amber-50 text-amber-900'
                  : 'border-blue-400 bg-blue-50 text-blue-900'
              }`}
            >
              <span className="font-semibold">NJSIAA</span>
              <span className="text-slate-500">·</span>
              <span>{ev.label}</span>
            </div>
          ))}
        </div>
      )}

      {/* Results */}
      {loading ? (
        <div className="text-center py-12 text-slate-400 text-sm">Loading…</div>
      ) : !hasAnyContent ? (
        <div className="border border-slate-200 px-4 py-8 text-center text-slate-400 text-sm">
          No events on this date.
        </div>
      ) : (
        (() => {
          // each section's rows, as before; one table per kind (preview.splitTables, Kyle 2026-12-03: "a table to
          // tournaments a table to tris a table to quads and a table to duals. if a table is empty for a given day, don't
          // list it"), else the one table with section rows
          const stripe = (i: number) => (i % 2 === 0 ? 'bg-white' : 'bg-slate-50')
          const psRows = postseasonTourneys.map((t, i) => (
            <tr key={t.id} className={`border-t border-slate-100 ${stripe(i)}`}>
              <td className="px-3 py-1 font-medium text-slate-800 whitespace-nowrap">{t.name}</td>
              <td className="px-3 py-1 text-right text-slate-300">—</td>
              <td className="px-3 py-1"></td>
            </tr>
          ))
          // a team's rank in front of its name: the State top 25, or in a section's table its section rank and section
          const rankTag = (id: number | null | undefined, bySection: boolean) => {
            if (!ranksOn || id == null) return null
            const r = ranks[id]
            const txt = bySection ? (r?.section ? `${r.section.rank} (${r.section.name})` : null) : r?.state != null ? String(r.state) : null
            return txt ? <span className="mr-1 text-[11px] font-bold text-slate-500 tabular-nums">{txt}</span> : null
          }
          const meetRow = (m: typeof dualMeets[number], i: number, bySection = false) => {
            const t1 = m.team1?.display_name ?? 'TBD'
            const t2 = m.team2?.display_name ?? 'TBD'
            const hasScore = m.team1_score != null && m.team2_score != null
            if (resultsOn && hasScore) {
              // winner first; a tie keeps the listed order
              const firstWins = m.team1_score! >= m.team2_score!
              const [w, l] = firstWins ? [m.team1, m.team2] : [m.team2, m.team1]
              const [ws, ls] = firstWins ? [m.team1_score!, m.team2_score!] : [m.team2_score!, m.team1_score!]
              const tie = ws === ls
              return (
                <tr key={m.id} onClick={() => router.push(`/meets/${m.id}`)}
                  className={`border-t border-emerald-100 cursor-pointer hover:bg-emerald-100/60 transition-colors ${i % 2 === 0 ? 'bg-white' : 'bg-emerald-50/50'}`}>
                  <td className="px-3 py-1 whitespace-nowrap">
                    <Link prefetch={false} href={`/meets/${m.id}`} className={`${tie ? 'font-medium' : 'font-bold'} text-slate-900 hover:underline`} onClick={e => e.stopPropagation()}>
                      {rankTag(w?.id, bySection)}<SchoolTagView id={w?.id} name={w?.display_name ?? 'TBD'} badge={badgeOfSchool(w)} className="" />
                    </Link>
                    <span className="text-slate-500 mx-1.5 text-xs">{tie ? 'tied' : 'over'}</span>
                    <Link prefetch={false} href={`/meets/${m.id}`} className="font-medium text-slate-600 hover:underline" onClick={e => e.stopPropagation()}>
                      {rankTag(l?.id, bySection)}<SchoolTagView id={l?.id} name={l?.display_name ?? 'TBD'} badge={badgeOfSchool(l)} className="" />
                    </Link>
                  </td>
                  <td className="px-3 py-1 text-right font-mono font-bold text-emerald-800 whitespace-nowrap tabular-nums">{ws}–{ls}</td>
                  <td className="px-3 py-1 text-right text-slate-300 text-xs">→</td>
                </tr>
              )
            }
            return (
              <tr key={m.id} onClick={() => router.push(`/meets/${m.id}`)}
                className={`border-t border-slate-100 cursor-pointer hover:bg-slate-100 transition-colors ${stripe(i)}`}>
                <td className="px-3 py-1 whitespace-nowrap">
                  <Link prefetch={false} href={`/meets/${m.id}`} className="font-medium text-slate-800 hover:underline" onClick={e => e.stopPropagation()}>
                    {rankTag(m.team1?.id, bySection)}<SchoolTagView id={m.team1?.id} name={t1} badge={badgeOfSchool(m.team1)} className="" />
                  </Link>
                  <span className="text-slate-400 mx-1.5 text-xs">vs</span>
                  <Link prefetch={false} href={`/meets/${m.id}`} className="font-medium text-slate-800 hover:underline" onClick={e => e.stopPropagation()}>
                    {rankTag(m.team2?.id, bySection)}<SchoolTagView id={m.team2?.id} name={t2} badge={badgeOfSchool(m.team2)} className="" />
                  </Link>
                </td>
                <td className="px-3 py-1 text-right font-mono text-slate-500 whitespace-nowrap tabular-nums">
                  {hasScore ? `${m.team1_score}–${m.team2_score}` : '—'}
                </td>
                <td className="px-3 py-1 text-right text-slate-300 text-xs">→</td>
              </tr>
            )
          }
          const playoffRows = playoffMeets.map((m, i) => meetRow(m, i))
          const tournRows = [
            ...tournaments.map((t, i) => (
              <tr key={t.id} onClick={() => router.push(`/tournaments/${t.id}`)}
                className={`border-t border-slate-100 cursor-pointer hover:bg-slate-100 transition-colors ${stripe(i)}`}>
                <td className="px-3 py-1 font-medium text-slate-800 whitespace-nowrap">
                  <Link href={`/tournaments/${t.id}`} className="hover:underline" onClick={e => e.stopPropagation()}>{t.name}</Link>
                </td>
                <td className="px-3 py-1 text-right text-slate-600 whitespace-nowrap">
                  {tournWinners.get(t.id)
                    ? <SchoolTagView id={tournWinners.get(t.id)!.id} name={tournWinners.get(t.id)!.display_name} badge={badgeOfSchool(tournWinners.get(t.id))} className="" />
                    : <span className="text-slate-300">—</span>}
                </td>
                <td className="px-3 py-1 text-right text-slate-300 text-xs">→</td>
              </tr>
            )),
            ...schedTourneys.map((e, i) => (
              <tr key={e.id} className={`border-t border-slate-100 ${stripe(tournaments.length + i)}`}>
                <td className="px-3 py-1 font-medium text-slate-800 whitespace-nowrap">
                  {e.tournament_id ? <Link href={`/tournaments/${e.tournament_id}`} className="hover:underline">{e.name}</Link> : e.name}
                  {split && e.kind === 'dual_tournament' && <span className="ml-2 border border-slate-300 px-1 text-[10px] uppercase text-slate-500">Duals</span>}
                </td>
                <td className="px-3 py-1 text-right text-xs text-slate-400 whitespace-nowrap">{split ? (e.meet_time ?? 'Scheduled') : 'Scheduled'}</td>
                <td className="px-3 py-1"></td>
              </tr>
            )),
          ]
          const multiRow = (e: ScheduledEvent, i: number) => {
            const names = [...e.teams.map(t => t.display_name), ...e.other_teams]
            // the split tables name a tri / quad as the match card will (Kyle 2026-12-02): its own name, else "<Host> Quad",
            // no host yet "Quad · host TBD"; its teams under it
            const word = e.kind === 'quad' ? 'Quad' : e.kind === 'tri' ? 'Tri' : 'Jamboree'
            const host = e.teams.find(t => t.id === e.host_school_id)
            const label = e.title ?? (host ? `${host.display_name} ${word}` : `${word} · host TBD`)
            return (
              <tr key={e.id} title={names.join(', ')} className={`border-t border-slate-100 ${stripe(i)}`}>
                <td className="px-3 py-1 whitespace-nowrap">
                  {split ? (
                    <><span className="font-medium text-slate-800">{label}</span><div className="text-xs text-slate-500">{names.filter(n => n !== host?.display_name).join(', ')}{host ? ` @ ${host.display_name}` : ''}</div></>
                  ) : (<>
                    <span className="mr-2 border border-slate-300 px-1 text-[10px] uppercase text-slate-500">{e.kind === 'quad' ? 'Quad' : e.kind === 'tri' ? 'Tri' : 'Multi'}</span>
                    {/* a named one: its name, the teams under it (Kyle 2026-12-01: "yes to first option") */}
                    {e.title ? <><span className="font-medium text-slate-800">{e.title}</span><div className="text-xs text-slate-500">{e.name}</div></> : <span className="font-medium text-slate-800">{e.name}</span>}
                  </>)}
                </td>
                <td className="px-3 py-1 text-right text-xs text-slate-400 whitespace-nowrap">{e.host_school_id == null && !split ? 'Venue TBD · ' : ''}{e.meet_time ?? 'Scheduled'}</td>
                <td className="px-3 py-1"></td>
              </tr>
            )
          }
          const schedDualRow = (e: ScheduledEvent, i: number, bySection = false) => {
            // the home team: stored, else the team named after "@" ("St. Joseph Metuchen @ Monsignor Farrell (NY)")
            const atName = (e.name.split(' @ ')[1] ?? '').toLowerCase().replace(/,\s*[a-z]{2}$/, '').trim()
            const home = e.teams.find(t => t.id === e.home_school_id)
              ?? (atName ? e.teams.find(t => t.display_name.toLowerCase().replace(/\s*\([a-z]{2}\)$/, '').trim() === atName) : undefined) ?? null
            const away = e.teams.filter(t => t.id !== home?.id)
            const side = (t: ScheduledEvent['teams'][number]) => <span key={t.id}>{rankTag(t.id, bySection)}<SchoolTagView id={t.id} name={t.display_name} badge={badgeOfSchool(t)} className="" /></span>
            const others = e.other_teams.map(n => <span key={n} className="font-medium text-slate-700">{n}</span>)
            // an out-of-state host ("St. Joseph Metuchen @ Monsignor Farrell"): ours @ theirs
            const oosHome = !home && e.other_teams.find(n => e.name.endsWith(`@ ${n}`))
            const left = home ? [...away.map(side), ...others] : oosHome ? e.teams.map(side) : [...e.teams.slice(0, 1).map(side)]
            const right = home ? [side(home)] : oosHome ? others : [...e.teams.slice(1).map(side), ...others]
            return (
              <tr key={e.id} className={`border-t border-slate-100 ${stripe(i)}`}>
                <td className="px-3 py-1 whitespace-nowrap font-medium text-slate-800">
                  {left}
                  <span className="text-slate-400 mx-1.5 text-xs">{home || oosHome ? '@' : 'vs'}</span>
                  {right}
                </td>
                <td className="px-3 py-1 text-right text-xs text-slate-400 whitespace-nowrap">{e.meet_time ?? 'Scheduled'}</td>
                <td className="px-3 py-1"></td>
              </tr>
            )
          }
          const looseMeets = dualMeets.filter(m => !inGroup.has(m.id))
          const dualRows = [...looseMeets.map((m, i) => meetRow(m, i)), ...schedDuals.map((e, i) => schedDualRow(e, looseMeets.length + i))]
          // results on: the wrestled duals (with a score) in a Final table, the rest in a Scheduled table
          const scoredOf = (ms: typeof looseMeets) => ms.filter(m => m.team1_score != null && m.team2_score != null)
          const unscoredOf = (ms: typeof looseMeets) => ms.filter(m => m.team1_score == null || m.team2_score == null)
          const dualSplit = (ms: typeof looseMeets, es: typeof schedDuals, label: string, bySection = false): { label: string; rows: ReactNode[]; tone?: string }[] => [
            { label: `${label} · Final`, rows: scoredOf(ms).map((m, i) => meetRow(m, i, bySection)), tone: 'bg-emerald-800' },
            { label: `${label} · Scheduled`, rows: [...unscoredOf(ms).map((m, i) => meetRow(m, i, bySection)), ...es.map((e, i) => schedDualRow(e, unscoredOf(ms).length + i, bySection))] },
          ]
          // sections picked (ranks on): one Duals table per section, a dual in each table one of its teams is from
          // boys only: the girls rank by North / South, not these sections (code review 2026-12-07)
          const bySectionTables = ranksOn && gender === 'M' && split && selSections.size > 0 && !selConfs.size
          const sectionDuals = bySectionTables ? [...selSections].map(sec => {
            const inSec = (id: number | null | undefined) => id != null && schoolSection.get(id) === sec
            const ms = looseMeets.filter(m => inSec(m.team1?.id) || inSec(m.team2?.id))
            const es = schedDuals.filter(e => e.teams.some(t => inSec(t.id)))
            return resultsOn ? dualSplit(ms, es, `${sec} Duals`, true) : [{ label: `${sec} Duals`, rows: [...ms.map((m, i) => meetRow(m, i, true)), ...es.map((e, i) => schedDualRow(e, ms.length + i, true))] }]
          }).flat() : null
          // a group's row and, dropped down, its duals (Kyle 2026-12-03)
          const groupRow = (e: ScheduledEvent, i: number) => {
            const open = openGroups.has(e.id)
            const meets = meetsOf(e)
            const word = e.kind === 'quad' ? 'Quad' : e.kind === 'tri' ? 'Tri' : ''
            const host = e.teams.find(t => t.id === e.host_school_id)
            const label = e.kind === 'dual_tournament' ? e.name : e.title ?? (host ? `${host.display_name} ${word}` : `${word} · host TBD`)
            const names = [...e.teams.map(t => t.display_name), ...e.other_teams]
            // not wrestled yet: each pairing's match card (a tri / quad); a dual tournament's pairings come as it's wrestled
            const done = new Set(meets.map(m => [m.team1!.id, m.team2!.id].sort((a, b) => a - b).join('|')))
            const nm = new Map(e.teams.map(t => [t.id, t.display_name]))
            const left = (e.pairs ?? []).filter(p => !done.has([p.a, p.b].sort((a, b) => a - b).join('|')))
            const total = e.kind === 'dual_tournament' ? null : (e.pairs ?? []).length
            return [
              <tr key={e.id} onClick={() => setOpenGroups(s => { const n = new Set(s); if (n.has(e.id)) n.delete(e.id); else n.add(e.id); return n })}
                className={`border-t border-slate-100 cursor-pointer hover:bg-slate-100 ${stripe(i)}`}>
                <td className="px-3 py-1 whitespace-nowrap">
                  <span className="mr-1 text-[10px] text-slate-400">{open ? '▾' : '▸'}</span>
                  {e.kind === 'dual_tournament' && e.tournament_id ? <Link href={`/tournaments/${e.tournament_id}`} onClick={ev => ev.stopPropagation()} className="font-medium text-slate-800 hover:underline">{label}</Link> : <span className="font-medium text-slate-800">{label}</span>}
                  <div className="pl-4 text-xs text-slate-500">{names.filter(n => n !== host?.display_name).join(', ')}{host ? ` @ ${host.display_name}` : ''}</div>
                </td>
                <td className="px-3 py-1 text-right text-xs text-slate-500 whitespace-nowrap">{meets.length ? `${meets.length}${total ? ` of ${total}` : ''} dual${meets.length === 1 ? '' : 's'} in` : e.meet_time ?? 'Scheduled'}</td>
                <td className="px-3 py-1 text-right text-slate-300 text-xs">{open ? '▴' : '▾'}</td>
              </tr>,
              ...(open ? [
                ...meets.map(m => (
                  <tr key={`${e.id}-${m.id}`} onClick={() => router.push(`/meets/${m.id}`)} className="cursor-pointer bg-slate-50 hover:bg-slate-100">
                    <td className="py-0.5 pl-8 pr-3 text-[12px] whitespace-nowrap"><Link prefetch={false} href={`/meets/${m.id}`} onClick={ev => ev.stopPropagation()} className="hover:underline">{(() => {
                      const scored = m.team1_score != null && m.team2_score != null
                      if (!resultsOn || !scored) return <>{m.team1?.display_name} <span className="text-slate-400">vs</span> {m.team2?.display_name}</>
                      const f = m.team1_score! >= m.team2_score!, tie = m.team1_score === m.team2_score
                      return <><b>{(f ? m.team1 : m.team2)?.display_name}</b> <span className="text-slate-400">{tie ? 'tied' : 'over'}</span> {(f ? m.team2 : m.team1)?.display_name}</>
                    })()}</Link></td>
                    <td className="px-3 py-0.5 text-right font-mono text-[12px] text-slate-600 tabular-nums">{m.team1_score != null && m.team2_score != null ? (resultsOn ? `${Math.max(m.team1_score, m.team2_score)}–${Math.min(m.team1_score, m.team2_score)}` : `${m.team1_score}–${m.team2_score}`) : '—'}</td>
                    <td className="px-3 py-0.5 text-right text-xs text-slate-300">→</td>
                  </tr>
                )),
                ...left.map(p => (
                  <tr key={`${e.id}-${p.id}`} onClick={() => router.push(`/meets/${p.id}`)} className="cursor-pointer bg-slate-50 hover:bg-slate-100">
                    <td className="py-0.5 pl-8 pr-3 text-[12px] whitespace-nowrap"><Link prefetch={false} href={`/meets/${p.id}`} onClick={ev => ev.stopPropagation()} className="hover:underline">{nm.get(p.a) ?? 'TBD'} <span className="text-slate-400">vs</span> {nm.get(p.b) ?? 'TBD'}</Link></td>
                    <td className="px-3 py-0.5 text-right text-[11px] text-slate-400">match card</td>
                    <td className="px-3 py-0.5 text-right text-xs text-slate-300">→</td>
                  </tr>
                )),
                ...(!meets.length && !left.length ? [<tr key={`${e.id}-none`} className="bg-slate-50"><td colSpan={3} className="py-0.5 pl-8 text-[12px] text-slate-400">{e.kind === 'dual_tournament' ? 'Its duals show here as they come in.' : 'No pairings set yet.'}</td></tr>] : []),
              ] : []),
            ]
          }
          const tris = schedMulti.filter(e => e.kind === 'tri'), quads = schedMulti.filter(e => e.kind === 'quad'), jams = schedMulti.filter(e => e.kind === 'jamboree')
          // Your Schools: everything today with one of the fan's schools in it, on its own table first
          const mine = (id: number | null | undefined) => id != null && yourIds.includes(id)
          // from the whole day (schedAll, the fan's own duals), so a Conference / Group / Section pick never hides them
          const yWrestled = new Set(allDuals.map(m => [m.team1?.id ?? 0, m.team2?.id ?? 0].sort((a, b) => a - b).join('|')))
          const yInGroup = new Set((groupsOn ? schedAll.filter(e => e.kind === 'dual_tournament' || e.kind === 'tri' || e.kind === 'quad') : []).flatMap(e => meetsOf(e).map(m => m.id)))
          const yourRows: ReactNode[] = yourOn && yourIds.length ? [
            ...schedAll.filter(e => (e.kind === 'tournament' || (e.kind === 'dual_tournament' && !groupsOn)) && !(e.tournament_id && tournaments.some(t => t.id === e.tournament_id)) && e.teams.some(t => mine(t.id))).map(e => (
              <tr key={`y-${e.id}`} className="border-t border-slate-100 bg-white">
                <td className="px-3 py-1 font-medium text-slate-800 whitespace-nowrap">{e.tournament_id ? <Link href={`/tournaments/${e.tournament_id}`} className="hover:underline">{e.name}</Link> : e.name}</td>
                <td className="px-3 py-1 text-right text-xs text-slate-400 whitespace-nowrap">{e.meet_time ?? 'Scheduled'}</td>
                <td className="px-3 py-1"></td>
              </tr>
            )),
            ...(groupsOn ? schedAll.filter(e => (e.kind === 'dual_tournament' || e.kind === 'tri' || e.kind === 'quad') && e.teams.some(t => mine(t.id))).flatMap((e, i) => groupRow(e, i))
              : schedAll.filter(e => (e.kind === 'tri' || e.kind === 'quad' || e.kind === 'jamboree') && e.teams.some(t => mine(t.id))).map(multiRow)),
            ...allDuals.filter(m => !yInGroup.has(m.id) && (mine(m.team1?.id) || mine(m.team2?.id))).map((m, i) => meetRow(m, i)),
            ...schedAll.filter(e => e.kind === 'dual' && !(e.teams.length === 2 && yWrestled.has(e.teams.map(t => t.id).sort((a, b) => a - b).join('|'))) && e.teams.some(t => mine(t.id))).map((e, i) => schedDualRow(e, i)),
          ] : []
          const sections: { label: string; rows: ReactNode[]; n?: number; tone?: string }[] = split ? [
            { label: 'Your Schools', rows: yourRows },
            { label: 'Post Season Tournaments', rows: psRows },
            { label: 'Team Playoffs', rows: playoffRows },
            { label: 'Tournaments', rows: tournRows },
            ...(groupsOn ? [{ label: 'Dual Tournaments', rows: groupEvents.filter(e => e.kind === 'dual_tournament').flatMap(groupRow), n: groupEvents.filter(e => e.kind === 'dual_tournament').length }] : []),
            { label: 'Jamborees', rows: jams.map(multiRow) },
            { label: 'Quads', rows: groupsOn ? quads.flatMap(groupRow) : quads.map(multiRow), n: quads.length },
            { label: 'Tris', rows: groupsOn ? tris.flatMap(groupRow) : tris.map(multiRow), n: tris.length },
            ...(sectionDuals ?? (resultsOn ? dualSplit(looseMeets, schedDuals, 'Duals') : [{ label: 'Duals', rows: dualRows }])),
          ] : [
            { label: 'Post Season Tournaments', rows: psRows },
            { label: 'Team Playoffs', rows: playoffRows },
            { label: 'Tournaments', rows: tournRows },
            { label: 'Tri / Quad Meets', rows: schedMulti.map(multiRow) },
            { label: 'Dual Meets', rows: dualRows },
          ]
          const shown = sections.filter(x => x.rows.length > 0)
          const head = (label: string, n?: number, tone?: string) => (
            <thead>
              <tr className={`${tone ?? 'bg-slate-900'} text-white`}>
                <th className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap">{label}{n != null ? <span className="ml-1.5 font-normal text-slate-400">{n}</span> : null}</th>
                <th className="px-3 py-1 text-right text-xs font-bold uppercase tracking-wide whitespace-nowrap">Score</th>
                <th className="px-3 py-1 w-6"></th>
              </tr>
            </thead>
          )
          return split ? (
            <div className="space-y-4">
              {shown.map(x => (
                <div key={x.label} className="border border-black rounded-none overflow-x-auto">
                  <table className="min-w-max w-full text-[13px]">{head(x.label, x.n ?? x.rows.length, x.tone)}<tbody>{x.rows}</tbody></table>
                </div>
              ))}
            </div>
          ) : (
            <div className="border border-black rounded-none overflow-x-auto">
              <table className="min-w-max w-full text-[13px]">
                {head('Event / Match')}
                <tbody>
                  {shown.map(x => <Fragment key={x.label}><SectionHeader label={x.label} count={x.rows.length} />{x.rows}</Fragment>)}
                </tbody>
              </table>
            </div>
          )
        })()
      )}
    </div>
  )
}

'use client'
import { AllTimeLineup } from '@/components/site/AllTimeLineup'

import { ProfileNews } from '@/components/site/ProfileNews'
import { demoFeed } from '@/components/site/SponsorBanner'
import type { Ad } from '@/lib/sponsorPages'
import type { ProfileNewsItem } from '@/lib/sevenThingsNews'
import { StatBoard, BoardCell } from '@/components/site/StatBoard'
import { NjwhLink } from '@/components/site/NjwhLink'
import { groupTrophyRows, cleanTrophyName } from '@/lib/trophyRows'
import { Fragment, useEffect, useMemo, useState } from 'react'
import type { TrophyCaseData } from '@/lib/trophyCase'
import type { SchoolGrads } from '@/lib/schoolGrads'
import type { RankBox } from '@/lib/schoolRankBoxes'
import Link from 'next/link'
import { personLabel } from '@/lib/personName'
import { SHOW_WRESTLER_TEAM_POINTS } from '@/lib/wrestlerTeamPoints'
import { SchoolTagView, badgeOfSchool } from '@/components/SchoolTagView'
import type { UpcomingEvent } from '@/lib/schoolUpcoming'
import { StatsTable } from '@/components/StatsTable'
import { supabase } from '@/lib/supabase/browser-cached'
import { fetchAllRows } from '@/lib/fetchAllRows'
import { useSeasons } from '@/components/SeasonsProvider'

type WrestlerRow = {
  wrestler_id: string
  wrestler_name: string
  primary_weight: number
  districts_placement: string | null
  districts_short: string | null
  regions_placement: string | null
  regions_short: string | null
  state_placement: string | null
  home?: { name: string; logo: string | null } | null
  listedOnly?: boolean   // on the school's own roster, no results yet: listed on the Roster tab only, a name with no link
}

type BreakdownRow = { tournament_type: string; total_points: number; win_count: number }

type LeaderRow = {
  wrestler_id: string; wrestler_name: string; primary_weight: number
  win_count: number; fall_count: number; fastest_fall_sec: number | null
  bonus_pct: number; district_points: number; region_points: number
  state_points: number; total_points: number
}

type DualMeet = {
  id: string
  team1_school_id: number
  team2_school_id: number
  meet_date: string
  team1_score: number | null
  team2_score: number | null
  status: string
  team1: { display_name: string; is_nj: boolean } | null
  team2: { display_name: string; is_nj: boolean } | null
  // Girls only (dual_meets_girls). Absent for boys, which always count.
  meet_kind?: 'dual' | 'partial' | 'jamboree'
  counts_toward_record?: boolean
}

// Meets with counts_toward_record = false (jamboree pairings, and any partial
// meet switched off) keep their bouts but never move a school's team W-L or
// per-dual averages.
const countsForRecord = (m: { counts_toward_record?: boolean }) => m.counts_toward_record !== false

type TournamentEvent = {
  id: string
  name: string
  start_date: string
  end_date: string | null
}

type MeetMatch = {
  id: string
  weight_class: number
  result_type: string | null
  result_detail: string | null
  fall_time_seconds: number | null
  is_double_forfeit: boolean
  is_forfeit_win: boolean
  winner_id: string | null
  wrestler_a_id: string | null
  wrestler_b_id: string | null
  school_a_id: number | null
  school_b_id: number | null
  wrestler_a_name: string | null
  wrestler_b_name: string | null
}

type TourBout = {
  id: string
  weight_class: number
  round: string
  winner: 1 | 2 | null
  result_type: string | null
  fall_time_seconds: number | null
  winner_score: number | null
  loser_score: number | null
  wrestler1_name: string
  wrestler2_name: string
  wrestler1_school_id: number | null
  wrestler2_school_id: number | null
  wrestler1_school: { id: number; display_name: string; logo_url: string | null; header_background: string | null } | null
  wrestler2_school: { id: number; display_name: string; logo_url: string | null; header_background: string | null } | null
}

type SeasonStat = {
  wrestlerName: string
  weight: number
  wins: number
  losses: number
  pins: number
  pinTimeSecs: number
  techs: number
  techTimeSecs: number
  mds: number
  teamPts: number
}

function BestFinish({ w }: { w: WrestlerRow }) {
  if (w.state_placement)    return <PlaceBadge placement={w.state_placement}    short="State" />
  if (w.regions_placement)  return <PlaceBadge placement={w.regions_placement}  short={w.regions_short ?? 'Reg'} />
  if (w.districts_placement) return <PlaceBadge placement={w.districts_placement} short={w.districts_short ?? 'Dist'} />
  return <span className="text-slate-300 text-xs">—</span>
}

function placeBadgeClass(p: string | null): string {
  switch (p) {
    case '1st': return 'bg-amber-100 text-amber-800'
    case '2nd': return 'bg-slate-200 text-slate-700'
    case '3rd': return 'bg-orange-100 text-orange-800'
    case '4th': case '5th': case '6th': return 'bg-emerald-50 text-emerald-700'
    default: return 'bg-slate-50 text-slate-500'
  }
}

function PlaceBadge({ placement, short }: { placement: string | null; short?: string | null }) {
  if (!placement) return <span className="text-slate-300 text-xs">—</span>
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${placeBadgeClass(placement)}`}>{placement}</span>
      {short && <span className="text-slate-400 text-xs">{short}</span>}
    </span>
  )
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`

// a Power / Conference Rankings box: the place, the list it's in underneath (a link to that list)
// the stats board's boxes: navy headers (src/components/site/StatBoard.tsx; live 2026-11-18)
function BoardStat({ label, value, rank }: { label: string; value: string | null; rank?: number | null }) {
  return (
    <BoardCell label={label} sub={rank != null && rank <= 100 ? `#${rank} State` : null}>
      {value !== null ? value : <span className="inline-block h-6 w-12 bg-slate-100 animate-pulse rounded align-middle" />}
    </BoardCell>
  )
}
function BoardRank({ label, box }: { label: string; box: RankBox | null | undefined }) {
  return (
    <BoardCell label={label} sub={box ? <span className="block text-[8px] leading-[1.15]">{box.href ? <a href={box.href} className="hover:underline">{box.label}</a> : box.label}</span> : null}>
      {box ? <>{ordinal(box.place)}<span className="text-sm font-bold text-slate-400"> / {box.of}</span></> : '—'}
    </BoardCell>
  )
}

function fmtTime(secs: number): string {
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
}

function fmtBoutResult(rt: string | null, fallSecs: number | null, winScore: number | null, loseScore: number | null, detail?: string | null): string {
  const t = (rt ?? '').toUpperCase()
  const scoreStr = winScore !== null && loseScore !== null ? `${winScore}-${loseScore}` : (detail ?? null)
  if (t === 'FALL') return fallSecs ? `Fall ${fmtTime(fallSecs)}` : 'Fall'
  if (t === 'TF')   return [scoreStr ? `TF ${scoreStr}` : 'TF', fallSecs ? fmtTime(fallSecs) : ''].filter(Boolean).join(', ')
  if (t === 'MD')   return scoreStr ? `MD ${scoreStr}` : 'MD'
  if (t === 'DEC')  return scoreStr ? `Dec ${scoreStr}` : 'Dec'
  if (t === 'DFF')  return 'DFF'
  if (t === 'FFT' || t === 'FORFEIT') return 'FFT'
  return rt ?? '—'
}

function meetMatchPoints(m: MeetMatch, weAreA: boolean): { our: number; their: number } {
  if (m.is_double_forfeit) return { our: 0, their: 0 }
  const rt = (m.result_type ?? '').toLowerCase()
  const pts = m.is_forfeit_win ? 6
    : rt === 'fall' || rt === 'f' || rt === 'fft' || rt === 'forfeit' ? 6
    : rt === 'tf' ? 5
    : rt === 'md' || rt.startsWith('major') ? 4
    : 3
  const aWins = m.winner_id !== null && m.winner_id === m.wrestler_a_id
  const weWon = weAreA ? aWins : !aWins && m.winner_id !== null
  return weWon ? { our: pts, their: 0 } : { our: 0, their: pts }
}

function roundLabel(r: string): string {
  const map: Record<string, string> = {
    F: 'Final', SF: 'Semis', QF: 'Quarters',
    R1: 'Rd 1', R2: 'Rd 2', R3: 'Rd 3', R4: 'Rd 4',
    '3rd_Place': '3rd Place', '5th_Place': '5th Place', '7th_Place': '7th Place',
    CF: 'Cons. Final', CSF: 'Cons. Semis', CQF: 'Cons. Quarters',
  }
  return map[r] ?? r
}

const TABS = [
  { id: 'schedule',   label: 'Schedule'   },
  { id: 'roster',     label: 'Roster'     },
  { id: 'leaders',    label: 'Leaders'    },
  { id: 'postseason', label: 'Post Season' },
]

type TeamScoreData = { district_points: number; region_points: number; state_points: number; total_points: number } | null

type SchoolData = {
  display_name: string
  primary_color: string | null
  secondary_color: string | null
  logo_url: string | null
}

export function SchoolTabs({
  school, gender, activeTab, primaryColor,
  schoolData,
  wrestlers, roster: rosterAll, breakdown, leaders, teamScore, dataSchoolId,
  totalPts, totalWins, stateMedalists, tourneyLabel,
  activeSeason: activeSeason,
  basePath,
  trophy, grads = null, localTabs = false, rankBoxes, upcoming = null, rankedTab = false, rankedSchoolId, news = null, allTimeTab = false, sponsors = null, sponsorsSample = false,
}: {
  school: string; gender: string; activeTab: string; primaryColor: string
  schoolData: SchoolData
  wrestlers: WrestlerRow[]
  // a school that is part of a team of several schools (src/lib/homeSchools.ts): the team whose results, schedule and
  // records this page shows
  dataSchoolId?: number
  roster: WrestlerRow[]     // everyone who wrestled for the school that season (Roster tab, season leaders)
  breakdown: BreakdownRow[]; leaders: LeaderRow[]
  teamScore: TeamScoreData
  totalPts: number; totalWins: number; stateMedalists: number
  tourneyLabel: Record<string, string>
  activeSeason: number
  basePath?: string
  // preview (Aesthetic mock only until Kyle approves, 2026-11-13): the Trophy Case tab, and tabs that switch in
  // place (the mock can't follow the site's tab links)
  // the Ranked tab, after Leaders (Kyle 2026-12-07; the Aesthetic Tool mock first)
  rankedTab?: boolean
  // the All-time Lineup tab, after Post Season (Kyle 2026-12-10; the Aesthetic Tool mock first)
  allTimeTab?: boolean
  rankedSchoolId?: number
  // the News tab, after Schedule (Kyle 2026-12-09; the Aesthetic Tool mock first): 7 Things items that tag the school and
  // its weekly team rankings, newest first (null = no tab)
  news?: ProfileNewsItem[] | null
  // the Sponsors tab, last (Kyle 2026-12-15): every sponsor the school entered in School Profile → Sponsor Banners. Only
  // for a school with one; sponsorsSample (Aesthetic Tool) fills in made-up ones
  sponsors?: Ad[] | null
  sponsorsSample?: boolean
  trophy?: TrophyCaseData | null
  grads?: SchoolGrads | null
  localTabs?: boolean
  rankBoxes?: { power: RankBox | null; conference: RankBox | null; section?: RankBox | null; state?: RankBox | null; group?: RankBox | null }   // place in the section/group and conference division lists; section: the team ranking (undefined = not shown)
  // the season's scheduled events (Kyle 2026-12-02 season turnover; Aesthetic mock first): shown in Schedule until wrestled
  upcoming?: UpcomingEvent[] | null
}) {
  const { label: seasonLabelOf } = useSeasons()
  // the tabs switch in the browser (every tab's data is already on the page) and the address follows without a
  // server round trip (2026-12-01: a tab click rebuilt the whole page; a cold build took 6–10 s with nothing on screen)
  const [localTab, setLocalTab] = useState(activeTab)
  activeTab = localTab
  // Grads (Kyle 2026-12-01): only for a school with a wrestler in the college or world data
  const hasGrads = !!grads && (grads.college.length > 0 || grads.world.length > 0)
  const base = TABS.flatMap(t => (t.id === 'leaders' && rankedTab ? [t, { id: 'ranked', label: 'Ranked' }] : t.id === 'schedule' && news ? [t, { id: 'news', label: 'News' }] : t.id === 'postseason' && allTimeTab ? [t, { id: 'alltime', label: 'All-time Lineup' }] : [t]))
  const sponsorList = sponsors?.length ? sponsors : sponsorsSample ? demoFeed(['Sample sponsor 1', 'Sample sponsor 2', 'Sample sponsor 3']).schools.flatMap(x => x.ads) : []
  const tabs = [...base, ...(trophy ? [{ id: 'trophy', label: 'Trophy Case' }] : []), ...(hasGrads ? [{ id: 'grads', label: 'Grads' }] : []), ...(sponsorList.length ? [{ id: 'sponsors', label: 'Sponsors' }] : [])]
  const [gradsSub, setGradsSub] = useState<'college' | 'world'>(grads?.college.length ? 'college' : 'world')
  const [gradsLevel, setGradsLevel] = useState('year')   // By year first (2026-12-01)
  const [trophySub, setTrophySub] = useState<'team' | 'individual'>('team')
  // Individual: All, then one tab per level (Kyle 2026-11-14)
  const [trophyLevel, setTrophyLevel] = useState<'all' | 'district' | 'region' | 'state'>('all')
  const resolvedBase = basePath ?? `/schools/${school}`

  // Always name the tab: the default differs by side (boys open on Schedule, girls on Post
  // Season), so leaving it out sent girls' Schedule clicks back to Post Season
  function tabUrl(tabId: string) {
    const params = new URLSearchParams()
    params.set('tab', tabId)
    const qs = params.toString()
    return `${resolvedBase}${qs ? `?${qs}` : ''}`
  }

  const stateChamps    = wrestlers.filter(r => r.state_placement === '1st').sort((a, b) => a.primary_weight - b.primary_weight)
  const regionChamps   = wrestlers.filter(r => r.regions_placement === '1st').sort((a, b) => a.primary_weight - b.primary_weight)
  const districtChamps = wrestlers.filter(r => r.districts_placement === '1st').sort((a, b) => a.primary_weight - b.primary_weight)

  const byWeight = new Map<number, WrestlerRow[]>()
  for (const w of wrestlers) {
    const wt = w.primary_weight ?? 0
    if (!byWeight.has(wt)) byWeight.set(wt, [])
    byWeight.get(wt)!.push(w)
  }
  const weights = [...byWeight.keys()].sort((a, b) => a - b)

  // ── Schedule tab state ──────────────────────────────────────────────────────
  const schoolIdNum = dataSchoolId ?? parseInt(school, 10)
  // the Roster tab lists everyone; the leaders, lineups and records use the ones who have wrestled or are returning varsity
  const roster = useMemo(() => rosterAll.filter(w => !w.listedOnly), [rosterAll])
  const genderCode  = gender === 'girls' ? 'F' : 'M'
  const dualTable  = genderCode === 'F' ? 'dual_meets_girls'             : 'dual_meets'
  const matchTable = genderCode === 'F' ? 'dual_meet_matches_girls'      : 'dual_meet_matches'
  const boutTable  = genderCode === 'F' ? 'tournament_bouts_girls'       : 'tournament_bouts'
  const istTable   = genderCode === 'F' ? 'in_season_tournaments_girls'  : 'in_season_tournaments'
  const recordCols = genderCode === 'F' ? ', meet_kind, counts_toward_record' : ''
  const [meets,          setMeets]          = useState<DualMeet[]>([])
  const [tourEvents,     setTourEvents]     = useState<TournamentEvent[]>([])
  const [tourPlaces,     setTourPlaces]     = useState<Map<string, number>>(new Map())
  const [meetsLoading,   setMeetsLoading]   = useState(false)

  // ── Expandable row state ────────────────────────────────────────────────────
  const [expandedId,     setExpandedId]     = useState<string | null>(null)
  const [expandLoading,  setExpandLoading]  = useState(false)
  const [meetMatchCache, setMeetMatchCache] = useState<Map<string, MeetMatch[]>>(new Map())
  const [tourBoutCache,  setTourBoutCache]  = useState<Map<string, TourBout[]>>(new Map())
  const [tourWeightSel,  setTourWeightSel]  = useState<Map<string, number>>(new Map())

  // ── Roster tab state ────────────────────────────────────────────────────────
  const [rosterRecords, setRosterRecords] = useState<Map<string, { wins: number; losses: number }>>(new Map())
  const [rosterLoading, setRosterLoading] = useState(false)
  const [rosterLoaded,  setRosterLoaded]  = useState(false)

  // ── Leaders tab state ────────────────────────────────────────────────────────
  const [leadersSubTab,  setLeadersSubTab]  = useState<'season' | 'postseason'>('season')
  const [seasonStatsMap, setSeasonStatsMap] = useState<Map<string, SeasonStat>>(new Map())
  const [seasonLoading,  setSeasonLoading]  = useState(false)
  const [seasonLoaded,   setSeasonLoaded]   = useState(false)
  const [seasonSort,     setSeasonSort]     = useState<{ key: string; dir: 'asc' | 'desc' }>({ key: 'wins', dir: 'desc' })
  const [psSubTab,         setPsSubTab]         = useState<'individual' | 'team'>('individual')
  const [psSort,           setPsSort]           = useState<{ key: string; dir: 'asc' | 'desc' }>({ key: SHOW_WRESTLER_TEAM_POINTS ? 'total' : 'wins', dir: 'desc' })
  const [postseasonSubTab, setPostseasonSubTab] = useState<'individual' | 'team'>('individual')

  // ── Stats board — dual meet team record + pts/dual + bonus stat state rankings
  type DualStats = {
    teamWins: number; teamLosses: number; teamTies: number; totalPts: number; meets: number
    ptsDualRank:   number | null
    pinsRank:      number | null
    techsRank:     number | null
    bonusPctRank:  number | null
  }
  const [dualStats, setDualStats] = useState<DualStats | null>(null)

  async function toggleExpand(id: string, kind: 'meet' | 'tournament') {
    if (expandedId === id) { setExpandedId(null); return }
    setExpandedId(id)
    if (kind === 'meet' && !meetMatchCache.has(id)) {
      setExpandLoading(true)
      const { data } = await (supabase as any)
        .from(matchTable)
        .select('id, weight_class, result_type, result_detail, fall_time_seconds, is_double_forfeit, is_forfeit_win, winner_id, wrestler_a_id, wrestler_b_id, school_a_id, school_b_id, wrestler_a_name_raw, wrestler_b_name_raw, wa:wrestlers!wrestler_a_id(first_name, last_name, graduation_year), wb:wrestlers!wrestler_b_id(first_name, last_name, graduation_year)')
        .eq('dual_meet_id', id)
        .order('order_index', { ascending: true })
      // names from profiles, never the imported text; an empty side stays empty (forfeit)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rows = (data ?? []).map(({ wrestler_a_name_raw, wrestler_b_name_raw, wa, wb, ...m }: any) => ({
        ...m, wrestler_a_name: personLabel(wa, wrestler_a_name_raw, activeSeason) || null, wrestler_b_name: personLabel(wb, wrestler_b_name_raw, activeSeason) || null,
      })) as MeetMatch[]
      setMeetMatchCache(prev => new Map(prev).set(id, rows))
      setExpandLoading(false)
    } else if (kind === 'tournament' && !tourBoutCache.has(id)) {
      setExpandLoading(true)
      const { data } = await supabase
        .from(boutTable)
        .select('id, weight_class, round, winner, result_type, fall_time_seconds, winner_score, loser_score, wrestler1_name_raw, wrestler2_name_raw, wrestler1_school_id, wrestler2_school_id, w1:wrestlers!wrestler1_id(first_name, last_name, graduation_year), w2:wrestlers!wrestler2_id(first_name, last_name, graduation_year), wrestler1_school:schools!wrestler1_school_id(id, display_name, logo_url, header_background), wrestler2_school:schools!wrestler2_school_id(id, display_name, logo_url, header_background)')
        .eq('in_season_tournament_id', id)
        .or(`wrestler1_school_id.eq.${schoolIdNum},wrestler2_school_id.eq.${schoolIdNum}`)
        .order('weight_class').order('round')
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const bouts = (data ?? []).map(({ wrestler1_name_raw, wrestler2_name_raw, w1, w2, ...b }: any) => ({
        ...b, wrestler1_name: personLabel(w1, wrestler1_name_raw, activeSeason), wrestler2_name: personLabel(w2, wrestler2_name_raw, activeSeason),
      })) as TourBout[]
      setTourBoutCache(prev => new Map(prev).set(id, bouts))
      const firstWt = bouts[0]?.weight_class ?? null
      if (firstWt) setTourWeightSel(prev => new Map(prev).set(id, firstWt))
      setExpandLoading(false)
    }
  }

  // Sticky tab bar — pins below the sticky school logo bar (measured via data-school-bar)
  const [tabStickyTop, setTabStickyTop] = useState(247) // the header (--header-h) + ~80 logo bar
  useEffect(() => {
    const bar = document.querySelector('[data-school-bar]')
    if (!bar) return
    // on a phone the school bar scrolls away (it isn't pinned there), so the tabs pin right under the site header.
    // Adding the bar's height anyway left the tabs floating mid-screen over the page (Kyle 2026-12-17)
    const compute = () => setTabStickyTop((parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 167) + (getComputedStyle(bar).position === 'sticky' ? (bar as HTMLElement).offsetHeight : 0))
    compute()
    const ro = new ResizeObserver(compute)
    ro.observe(bar)
    window.addEventListener('resize', compute)
    return () => { ro.disconnect(); window.removeEventListener('resize', compute) }
  }, [])

  // Loads on mount: all meets for this season to derive team W-L, pts/dual, and state ranks
  useEffect(() => {
    if (dualStats) return
    let cancelled = false
    ;(async () => {
      type MeetRow = { team1_school_id: number; team2_school_id: number; team1_score: number | null; team2_score: number | null; counts_toward_record?: boolean }
      const base = { season_id: activeSeason, gender: genderCode }

      const [schoolMeetsRes, allMeetsRes, bonusRes, officialRes] = await Promise.all([
        // School-specific query — always complete regardless of season size
        (supabase as any)
          .from(dualTable)
          .select(`team1_school_id, team2_school_id, team1_score, team2_score${recordCols}`)
          .eq('season_id', base.season_id)
          .or(`team1_school_id.eq.${schoolIdNum},team2_school_id.eq.${schoolIdNum}`),
        // All-schools query for pts/dual ranking — paged, the API caps each request at 1,000 rows
        fetchAllRows<MeetRow>((from, to) => (supabase as any)
          .from(dualTable)
          .select(`team1_school_id, team2_school_id, team1_score, team2_score${recordCols}`)
          .eq('season_id', base.season_id)
          .order('id')
          .range(from, to)),
        supabase.rpc('dual_meet_bonus_ranks', {
          p_school_id:    schoolIdNum,
          p_season_id:    activeSeason,
          p_gender:       genderCode,
          p_season_label: seasonLabelOf(activeSeason) ?? '',
        }),
        // Official released record (Power Points) — shown instead of our computed
        // W-L whenever it exists for this school / season / gender
        supabase.from('power_points')
          .select('overall_wins, overall_losses, overall_ties')
          .eq('school_id', schoolIdNum).eq('season_id', activeSeason).eq('gender', genderCode)
          .maybeSingle(),
      ])
      if (cancelled) return

      // W-L from school-specific rows (complete)
      let teamWins = 0, teamLosses = 0, teamTies = 0
      for (const m of (schoolMeetsRes.data ?? []) as MeetRow[]) {
        const s1 = m.team1_score; const s2 = m.team2_score
        if (s1 === null || s2 === null || !countsForRecord(m)) continue
        const mine   = m.team1_school_id === schoolIdNum ? s1 : s2
        const theirs = m.team1_school_id === schoolIdNum ? s2 : s1
        if (mine > theirs) teamWins++
        else if (mine < theirs) teamLosses++
        else teamTies++
      }
      const official = officialRes.data as { overall_wins: number; overall_losses: number; overall_ties: number | null } | null
      if (official) {
        teamWins = official.overall_wins; teamLosses = official.overall_losses; teamTies = official.overall_ties ?? 0
      }

      // Per-school pts/meets aggregation for ranking (uses all-schools rows)
      const agg = new Map<number, { pts: number; meets: number }>()
      const touch = (sid: number) => { if (!agg.has(sid)) agg.set(sid, { pts: 0, meets: 0 }) }
      for (const m of (allMeetsRes.data ?? []) as MeetRow[]) {
        const s1 = m.team1_score; const s2 = m.team2_score
        if (s1 === null || s2 === null || !countsForRecord(m)) continue
        touch(m.team1_school_id); touch(m.team2_school_id)
        agg.get(m.team1_school_id)!.pts += s1; agg.get(m.team1_school_id)!.meets++
        agg.get(m.team2_school_id)!.pts += s2; agg.get(m.team2_school_id)!.meets++
      }

      const myAgg = agg.get(schoolIdNum)
      const myAvg = myAgg && myAgg.meets > 0 ? myAgg.pts / myAgg.meets : 0
      const allAvgs = [...agg.values()].map(s => s.meets > 0 ? s.pts / s.meets : 0)
      const ptsDualRank = myAvg > 0 ? allAvgs.filter(a => a > myAvg).length + 1 : null

      const br = (bonusRes.data as { pins_rank: number | null; techs_rank: number | null; bonus_pct_rank: number | null }[] | null)?.[0] ?? null

      if (!cancelled) setDualStats({
        teamWins, teamLosses, teamTies,
        totalPts: myAgg?.pts ?? 0,
        meets:    myAgg?.meets ?? 0,
        ptsDualRank,
        pinsRank:     br?.pins_rank     ?? null,
        techsRank:    br?.techs_rank    ?? null,
        bonusPctRank: br?.bonus_pct_rank ?? null,
      })
    })()
    return () => { cancelled = true }
  }, [dualStats, schoolIdNum, activeSeason, genderCode])

  useEffect(() => {
    if (activeTab !== 'schedule') return
    let cancelled = false
    setMeetsLoading(true)
    ;(async () => {
      const [meetsRes, boutsRes] = await Promise.all([
        (supabase as any)
          .from(dualTable)
          .select(`
            id, team1_school_id, team2_school_id, meet_date,
            team1_score, team2_score, status${recordCols},
            team1:schools!team1_school_id(display_name, is_nj),
            team2:schools!team2_school_id(display_name, is_nj)
          `)
          .or(`team1_school_id.eq.${schoolIdNum},team2_school_id.eq.${schoolIdNum}`)
          .eq('season_id', activeSeason)
          .order('meet_date', { ascending: true }),
        supabase
          .from(boutTable)
          .select('in_season_tournament_id')
          .or(`wrestler1_school_id.eq.${schoolIdNum},wrestler2_school_id.eq.${schoolIdNum}`),
      ])

      if (cancelled) return
      if (!meetsRes.error) setMeets((meetsRes.data ?? []) as unknown as DualMeet[])

      const tidSet = new Set(
        (boutsRes.data ?? []).map((b: { in_season_tournament_id: string }) => b.in_season_tournament_id),
      )
      if (tidSet.size > 0) {
        const seasonLabel = seasonLabelOf(activeSeason) ?? ''
        const { data: tours } = await supabase
          .from(istTable)
          .select('id, name, start_date, end_date')
          .in('id', [...tidSet])
          .eq('season', seasonLabel)
        if (!cancelled) setTourEvents((tours ?? []) as TournamentEvent[])

        // Fetch school's place in each tournament
        const { data: placeData } = await supabase
          .from('in_season_tournament_team_scores')
          .select('tournament_id, place')
          .in('tournament_id', [...tidSet])
          .eq('school_id', schoolIdNum)
        if (!cancelled) {
          const pm = new Map<string, number>()
          for (const p of (placeData ?? []) as { tournament_id: string; place: number }[]) {
            pm.set(p.tournament_id, p.place)
          }
          setTourPlaces(pm)
        }
      } else {
        if (!cancelled) setTourEvents([])
        if (!cancelled) setTourPlaces(new Map())
      }

      if (!cancelled) setMeetsLoading(false)
    })()
    return () => { cancelled = true }
  }, [activeTab, activeSeason, schoolIdNum, genderCode])

  // ── Roster records (W-L) — lazy-load on first roster tab visit ─────────────
  useEffect(() => {
    if (activeTab !== 'roster' || rosterLoaded || roster.length === 0) return
    let cancelled = false
    setRosterLoading(true)
    ;(async () => {
      const seasonStr = seasonLabelOf(activeSeason) ?? ''

      // Dual meet IDs for this school in the selected season
      const { data: meetData } = await (supabase as any)
        .from(dualTable)
        .select('id')
        .or(`team1_school_id.eq.${schoolIdNum},team2_school_id.eq.${schoolIdNum}`)
        .eq('season_id', activeSeason)
      const dualMeetIds = (meetData ?? []).map((m: { id: string }) => m.id)

      // In-season tournament IDs for this school in the selected season
      const { data: boutTourData } = await supabase
        .from(boutTable)
        .select('in_season_tournament_id')
        .or(`wrestler1_school_id.eq.${schoolIdNum},wrestler2_school_id.eq.${schoolIdNum}`)
      const allTourIds = [...new Set((boutTourData ?? []).map((b: { in_season_tournament_id: string }) => b.in_season_tournament_id))]
      let curTourIds: string[] = []
      if (allTourIds.length > 0) {
        const { data: tours } = await supabase
          .from(istTable).select('id').in('id', allTourIds).eq('season', seasonStr)
        curTourIds = (tours ?? []).map((t: { id: string }) => t.id)
      }

      // Postseason tournament entry IDs for this school in the selected season
      const { data: psTourData } = await supabase
        .from('tournaments').select('id')
        .eq('season_id', activeSeason).eq('gender', genderCode)
      const psTourIds = (psTourData ?? []).map((t: { id: string }) => t.id)
      const entryToWrestler = new Map<string, string>()
      if (psTourIds.length > 0) {
        const { data: psEntries } = await supabase
          .from('tournament_entries').select('id, wrestler_id')
          .eq('school_id', schoolIdNum).in('tournament_id', psTourIds)
        for (const e of (psEntries ?? []) as { id: string; wrestler_id: string }[]) {
          entryToWrestler.set(e.id, e.wrestler_id)
        }
      }
      const entryIds = [...entryToWrestler.keys()]

      const [dualRes, tourRes, psRes] = await Promise.all([
        dualMeetIds.length > 0
          ? (supabase as any).from(matchTable)
              .select('wrestler_a_id, wrestler_b_id, winner_id, is_double_forfeit')
              .in('dual_meet_id', dualMeetIds)
          : Promise.resolve({ data: [] as { wrestler_a_id: string | null; wrestler_b_id: string | null; winner_id: string | null; is_double_forfeit: boolean }[] }),
        curTourIds.length > 0
          ? supabase.from(boutTable)
              .select('wrestler1_id, wrestler2_id, winner')
              .in('in_season_tournament_id', curTourIds)
              .or(`wrestler1_school_id.eq.${schoolIdNum},wrestler2_school_id.eq.${schoolIdNum}`)
          : Promise.resolve({ data: [] as { wrestler1_id: string | null; wrestler2_id: string | null; winner: number | null }[] }),
        entryIds.length > 0
          ? supabase.from('matches')
              .select('winner_entry_id, loser_entry_id')
              .or(`winner_entry_id.in.(${entryIds.join(',')}),loser_entry_id.in.(${entryIds.join(',')})`)
              .eq('validated', true)
              .neq('win_type', 'BYE')
          : Promise.resolve({ data: [] as { winner_entry_id: string | null; loser_entry_id: string | null }[] }),
      ])

      if (cancelled) return

      const records = new Map<string, { wins: number; losses: number }>()
      const touch = (id: string) => { if (!records.has(id)) records.set(id, { wins: 0, losses: 0 }) }

      for (const m of (dualRes.data ?? [])) {
        if (m.is_double_forfeit) continue
        if (m.wrestler_a_id && m.winner_id !== null) {
          touch(m.wrestler_a_id)
          if (m.winner_id === m.wrestler_a_id) records.get(m.wrestler_a_id)!.wins++
          else records.get(m.wrestler_a_id)!.losses++
        }
        if (m.wrestler_b_id && m.winner_id !== null) {
          touch(m.wrestler_b_id)
          if (m.winner_id === m.wrestler_b_id) records.get(m.wrestler_b_id)!.wins++
          else records.get(m.wrestler_b_id)!.losses++
        }
      }

      for (const b of (tourRes.data ?? [])) {
        if (b.winner === null) continue
        if (b.wrestler1_id) {
          touch(b.wrestler1_id)
          if (b.winner === 1) records.get(b.wrestler1_id)!.wins++
          else records.get(b.wrestler1_id)!.losses++
        }
        if (b.wrestler2_id) {
          touch(b.wrestler2_id)
          if (b.winner === 2) records.get(b.wrestler2_id)!.wins++
          else records.get(b.wrestler2_id)!.losses++
        }
      }

      for (const m of (psRes.data ?? [])) {
        const wId = entryToWrestler.get(m.winner_entry_id ?? '')
        const lId = entryToWrestler.get(m.loser_entry_id ?? '')
        if (wId) { touch(wId); records.get(wId)!.wins++ }
        if (lId) { touch(lId); records.get(lId)!.losses++ }
      }

      setRosterRecords(records)
      setRosterLoading(false)
      setRosterLoaded(true)
    })()
    return () => { cancelled = true }
  }, [activeTab, rosterLoaded, schoolIdNum, genderCode, activeSeason, roster])

  // ── Season stats — loads on mount (also powers the stats board) ────────────
  useEffect(() => {
    if (seasonLoaded || roster.length === 0) return
    let cancelled = false
    setSeasonLoading(true)
    ;(async () => {
      const seasonStr = seasonLabelOf(activeSeason) ?? ''

      const [dualMeetRes, boutTourRes, psTourRes] = await Promise.all([
        (supabase as any).from(dualTable).select('id')
          .or(`team1_school_id.eq.${schoolIdNum},team2_school_id.eq.${schoolIdNum}`)
          .eq('season_id', activeSeason),
        supabase.from(boutTable).select('in_season_tournament_id')
          .or(`wrestler1_school_id.eq.${schoolIdNum},wrestler2_school_id.eq.${schoolIdNum}`),
        supabase.from('tournaments').select('id').eq('season_id', activeSeason).eq('gender', genderCode),
      ])
      if (cancelled) return

      const dualMeetIds = (dualMeetRes.data ?? []).map((m: { id: string }) => m.id)
      const allInSeasonIds = [...new Set((boutTourRes.data ?? []).map((b: { in_season_tournament_id: string }) => b.in_season_tournament_id))]
      const psTourIds = (psTourRes.data ?? []).map((t: { id: string }) => t.id)

      let curInSeasonIds: string[] = []
      if (allInSeasonIds.length > 0) {
        const { data: tours } = await supabase
          .from(istTable).select('id').in('id', allInSeasonIds).eq('season', seasonStr)
        curInSeasonIds = (tours ?? []).map((t: { id: string }) => t.id)
      }

      const entryToWrestler = new Map<string, string>()
      if (psTourIds.length > 0) {
        const { data: entries } = await supabase
          .from('tournament_entries').select('id, wrestler_id')
          .eq('school_id', schoolIdNum).in('tournament_id', psTourIds)
        for (const e of (entries ?? []) as { id: string; wrestler_id: string }[]) {
          entryToWrestler.set(e.id, e.wrestler_id)
        }
      }
      const entryIds = [...entryToWrestler.keys()]

      const [dualMatchRes, inSeasonRes, psMatchRes] = await Promise.all([
        dualMeetIds.length > 0
          ? (supabase as any).from(matchTable)
              .select('wrestler_a_id, wrestler_b_id, winner_id, result_type, fall_time_seconds, is_double_forfeit')
              .in('dual_meet_id', dualMeetIds)
          : Promise.resolve({ data: [] as { wrestler_a_id: string | null; wrestler_b_id: string | null; winner_id: string | null; result_type: string | null; fall_time_seconds: number | null; is_double_forfeit: boolean }[] }),
        curInSeasonIds.length > 0
          ? supabase.from(boutTable)
              .select('wrestler1_id, wrestler2_id, winner, result_type, fall_time_seconds')
              .in('in_season_tournament_id', curInSeasonIds)
              .or(`wrestler1_school_id.eq.${schoolIdNum},wrestler2_school_id.eq.${schoolIdNum}`)
          : Promise.resolve({ data: [] as { wrestler1_id: string | null; wrestler2_id: string | null; winner: number | null; result_type: string | null; fall_time_seconds: number | null }[] }),
        entryIds.length > 0
          ? supabase.from('matches')
              .select('winner_entry_id, loser_entry_id, result_type, fall_time_seconds')
              .or(`winner_entry_id.in.(${entryIds.join(',')}),loser_entry_id.in.(${entryIds.join(',')})`)
              .eq('validated', true)
          : Promise.resolve({ data: [] as { winner_entry_id: string | null; loser_entry_id: string | null; result_type: string | null; fall_time_seconds: number | null }[] }),
      ])
      if (cancelled) return

      const stats = new Map<string, SeasonStat>()
      for (const w of roster) {
        stats.set(w.wrestler_id, {
          wrestlerName: w.wrestler_name, weight: w.primary_weight,
          wins: 0, losses: 0, pins: 0, pinTimeSecs: 0,
          techs: 0, techTimeSecs: 0, mds: 0, teamPts: 0,
        })
      }

      function applyBout(wid: string, won: boolean, rt: string | null, fallSecs: number | null, pts = 0) {
        const s = stats.get(wid); if (!s) return
        if (won) {
          s.wins++; s.teamPts += pts
          const t = (rt ?? '').toUpperCase()
          if (t === 'FALL') { s.pins++; s.pinTimeSecs += fallSecs ?? 0 }
          else if (t === 'TF') { s.techs++; s.techTimeSecs += fallSecs ?? 0 }
          else if (t === 'MD') { s.mds++ }
        } else { s.losses++ }
      }

      function dualPtsFor(rt: string | null): number {
        const t = (rt ?? '').toUpperCase()
        if (t === 'FALL' || t === 'FFT' || t === 'FORFEIT') return 6
        if (t === 'TF') return 5
        if (t === 'MD') return 4
        return 3
      }

      for (const m of (dualMatchRes.data ?? [])) {
        if (m.is_double_forfeit || !m.winner_id) continue
        const pts = dualPtsFor(m.result_type)
        if (m.wrestler_a_id) applyBout(m.wrestler_a_id, m.winner_id === m.wrestler_a_id, m.result_type, m.fall_time_seconds, m.winner_id === m.wrestler_a_id ? pts : 0)
        if (m.wrestler_b_id) applyBout(m.wrestler_b_id, m.winner_id === m.wrestler_b_id, m.result_type, m.fall_time_seconds, m.winner_id === m.wrestler_b_id ? pts : 0)
      }

      for (const b of (inSeasonRes.data ?? [])) {
        if (b.winner === null) continue
        if (b.wrestler1_id) applyBout(b.wrestler1_id, b.winner === 1, b.result_type, b.fall_time_seconds)
        if (b.wrestler2_id) applyBout(b.wrestler2_id, b.winner === 2, b.result_type, b.fall_time_seconds)
      }

      for (const m of (psMatchRes.data ?? [])) {
        const wId = entryToWrestler.get(m.winner_entry_id ?? '')
        const lId = entryToWrestler.get(m.loser_entry_id ?? '')
        if (wId) applyBout(wId, true,  m.result_type, m.fall_time_seconds)
        if (lId) applyBout(lId, false, m.result_type, m.fall_time_seconds)
      }

      if (!cancelled) { setSeasonStatsMap(stats); setSeasonLoading(false); setSeasonLoaded(true) }
    })()
    return () => { cancelled = true }
  }, [seasonLoaded, schoolIdNum, genderCode, activeSeason, roster])

  const seasonTotals = useMemo(() => {
    let wins = 0, losses = 0, pins = 0, techs = 0, mds = 0
    for (const s of seasonStatsMap.values()) {
      wins += s.wins; losses += s.losses
      pins += s.pins; techs += s.techs; mds += s.mds
    }
    const bonusPct = (wins + losses) > 0 ? Math.round((pins + techs + mds) / (wins + losses) * 100) : 0
    return { wins, losses, pins, techs, mds, bonusPct }
  }, [seasonStatsMap])

  // a scheduled event drops off once its result is in: a dual or a tri / quad when a dual with a listed opponent is on
  // file that day, a tournament when the school has bouts in it
  const wrestledOn = new Set(meets.flatMap(m => [`${m.meet_date}|${m.team1_school_id}`, `${m.meet_date}|${m.team2_school_id}`]))
  const doneTour = new Set(tourEvents.map(t => t.id))
  const upcomingLeft = (upcoming ?? []).filter(u => u.tournamentId ? !doneTour.has(u.tournamentId)
    : !u.opponents.some(o => wrestledOn.has(`${u.date}|${o.id}`)))

  return (
    <>
      {/* Stats board */}
      <StatBoard cols={rankBoxes?.section !== undefined ? (rankBoxes?.group !== undefined ? 'grid-cols-4 sm:grid-cols-5 lg:grid-cols-10' : 'grid-cols-3 sm:grid-cols-5 lg:grid-cols-9') : 'grid-cols-4 sm:grid-cols-7'}>
        <BoardStat
          label="Record"
          value={dualStats ? `${dualStats.teamWins}-${dualStats.teamLosses}${dualStats.teamTies ? `-${dualStats.teamTies}` : ''}` : null}
        />
        <BoardRank label="Power Rankings" box={rankBoxes?.power} />
        <BoardRank label="Conf. Rankings" box={rankBoxes?.conference} />
        {rankBoxes?.state !== undefined && <BoardRank label="State Rank" box={rankBoxes.state} />}
        {rankBoxes?.group !== undefined && <BoardRank label="Group Rank" box={rankBoxes.group} />}
        {rankBoxes?.section !== undefined && <BoardRank label="Section Rank" box={rankBoxes.section} />}
        <BoardStat label="Pts / Dual" value={dualStats ? (dualStats.meets > 0 ? (dualStats.totalPts / dualStats.meets).toFixed(1) : '—') : null} rank={dualStats?.ptsDualRank} />
        <BoardStat label="Pins" value={seasonLoaded ? String(seasonTotals.pins) : null} rank={dualStats?.pinsRank} />
        <BoardStat label="Tech Falls" value={seasonLoaded ? String(seasonTotals.techs) : null} rank={dualStats?.techsRank} />
        <BoardStat label="Bonus %" value={seasonLoaded ? `${seasonTotals.bonusPct}%` : null} rank={dualStats?.bonusPctRank} />
      </StatBoard>

      {/* Tab nav — sticky, pins below the school logo bar */}
      <div
        className="flex gap-1 border-b border-slate-200 mb-6 overflow-x-auto sticky z-10 bg-white"
        style={{ top: tabStickyTop }}
      >
        {tabs.map(t => (
          <button
            key={t.id}
            onClick={() => { setLocalTab(t.id); if (!localTabs) window.history.replaceState(window.history.state, '', tabUrl(t.id)) }}
            className={`cursor-pointer px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors border-b-2 -mb-px ${
              activeTab === t.id
                ? 'text-slate-900'
                : 'border-transparent text-slate-400 hover:text-slate-600'
            }`}
            style={activeTab === t.id ? { borderBottomColor: primaryColor } : undefined}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ── Tab: Trophy Case (preview) ── */}
      {/* Grads (Kyle 2026-12-01): College (a tab per level) and World (only when the school has world data) */}
      {activeTab === 'grads' && hasGrads && grads && (
        <div className="space-y-4">
          <div className="flex border-b border-slate-200">
            {([['college', 'College'], ['world', 'World']] as const).filter(([k]) => k === 'college' ? grads.college.length > 0 : grads.world.length > 0).map(([k, label]) => (
              <button key={k} onClick={() => setGradsSub(k)} className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${gradsSub === k ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-400 hover:text-slate-600'}`}>{label}</button>
            ))}
          </div>
          {gradsSub === 'college' && grads.college.length > 0 && (() => {
            const byYear = gradsLevel === 'year'
            const lv = grads.college.find(l => l.level === gradsLevel) ?? grads.college[0]
            const btn = (on: boolean) => `px-3 py-1 text-sm border ${on ? 'bg-slate-900 text-white border-slate-900' : 'border-slate-300 text-slate-600 hover:border-slate-900'}`
            const finish = (p: number | null) => (p == null ? 'Qualifier' : p === 1 ? 'Champion' : `${p}${['th', 'st', 'nd', 'rd'][p % 10 > 3 ? 0 : p % 10] ?? 'th'}`)
            return (
              <div className="space-y-2">
                <div className="flex flex-wrap gap-1">
                  <button onClick={() => setGradsLevel('year')} className={btn(byYear)}>By year <span className="opacity-60">· {grads.byYear.length}</span></button>
                  {grads.college.map(l => (
                    <button key={l.level} onClick={() => setGradsLevel(l.level)} className={btn(!byYear && lv.level === l.level)}>{l.tab} <span className="opacity-60">· {l.rows.length}</span></button>
                  ))}
                </div>
                {byYear ? (
                  <>
                    {/* the totals (Kyle 2026-12-01: "how many college wrestlers, how many podiums and how many titles") */}
                    <div className="border border-black overflow-x-auto max-w-md">
                      <table className="w-full text-[13px]">
                        <thead><tr className="bg-slate-900 text-white">{['College wrestlers', 'Podiums', 'Titles'].map(h => <th key={h} className="px-3 py-1 text-center text-xs font-bold uppercase tracking-wide whitespace-nowrap">{h}</th>)}</tr></thead>
                        <tbody><tr className="bg-white">{[grads.totals.wrestlers, grads.totals.podiums, grads.totals.titles].map((n, i) => <td key={i} className="px-3 py-1.5 text-center text-lg font-bold tabular-nums text-slate-900">{n}</td>)}</tr></tbody>
                      </table>
                    </div>
                    <div className="border border-black overflow-x-auto">
                      <table className="w-full text-[13px]">
                        <thead><tr className="bg-slate-900 text-white">{['Year', 'Level', 'Wrestler', 'College', 'Wt', 'Finish'].map(h => <th key={h} className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap">{h}</th>)}</tr></thead>
                        <tbody>{grads.byYear.flatMap((y, yi) => y.rows.map((r, i) => (
                          <tr key={`${y.year}-${r.level}-${r.wrestler_id}-${r.weight}`} className={`${i === 0 ? 'border-t-2 border-slate-300' : 'border-t border-slate-100'} ${yi % 2 ? 'bg-slate-50' : 'bg-white'}`}>
                            <td className="px-3 py-1 font-semibold tabular-nums text-slate-700">{i === 0 ? y.year : ''}</td>
                            <td className="px-3 py-1 text-slate-600">{i === 0 || y.rows[i - 1].level !== r.level ? r.tab : ''}</td>
                            <td className="px-3 py-1 whitespace-nowrap"><Link prefetch={false} href={`/${gender}/wrestler/${r.wrestler_id}`} className="font-medium text-slate-900 hover:underline">{r.name}</Link></td>
                            <td className="px-3 py-1 whitespace-nowrap text-slate-700">{r.college}</td>
                            <td className="px-3 py-1 tabular-nums">{r.weight}</td>
                            <td className={`px-3 py-1 whitespace-nowrap ${r.place === 1 ? 'font-semibold text-amber-700' : r.place != null ? 'text-slate-800' : 'text-slate-400'}`}>{finish(r.place)}</td>
                          </tr>
                        )))}</tbody>
                      </table>
                    </div>
                    <p className="text-xs text-slate-400">Every year this school’s grads reached the college championships, by level. Podiums: top-8 finishes. Titles: champions.</p>
                  </>
                ) : (<>
                <div className="border border-black overflow-x-auto">
                  <table className="w-full text-[13px]">
                    <thead><tr className="bg-slate-900 text-white">{['Wrestler', 'College', 'Years', 'W-L', 'AA', 'Titles', 'Finishes'].map(h => <th key={h} className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap">{h}</th>)}</tr></thead>
                    <tbody>{lv.rows.map((r, i) => (
                      <tr key={r.wrestler_id} className={`border-t border-slate-100 ${i % 2 ? 'bg-slate-50' : 'bg-white'}`}>
                        <td className="px-3 py-1 whitespace-nowrap"><Link prefetch={false} href={`/${gender}/wrestler/${r.wrestler_id}`} className="font-medium text-slate-900 hover:underline">{r.name}</Link></td>
                        <td className="px-3 py-1 whitespace-nowrap text-slate-700">{r.college}</td>
                        <td className="px-3 py-1 text-center tabular-nums">{r.years}</td>
                        <td className="px-3 py-1 text-center tabular-nums">{r.wl}</td>
                        <td className="px-3 py-1 text-center tabular-nums">{r.aa || ''}</td>
                        <td className="px-3 py-1 text-center tabular-nums">{r.titles || ''}</td>
                        <td className="px-3 py-1 text-slate-600">{r.finishes}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
                <p className="text-xs text-slate-400">{lv.full} Championships only — not the full college season. Finishes: placings at the championships.</p>
                </>)}
              </div>
            )
          })()}
          {gradsSub === 'world' && grads.world.length > 0 && (
            <div className="space-y-2">
              <div className="border border-black overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead><tr className="bg-slate-900 text-white">{['Wrestler', 'Olympics', 'Worlds', 'Medals', 'W-L'].map(h => <th key={h} className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap">{h}</th>)}</tr></thead>
                  <tbody>{grads.world.map((r, i) => (
                    <tr key={r.wrestler_id} className={`border-t border-slate-100 ${i % 2 ? 'bg-slate-50' : 'bg-white'}`}>
                      <td className="px-3 py-1 whitespace-nowrap"><Link prefetch={false} href={`/${gender}/wrestler/${r.wrestler_id}`} className="font-medium text-slate-900 hover:underline">{r.name}</Link></td>
                      <td className="px-3 py-1 tabular-nums text-slate-700">{r.olympics}</td>
                      <td className="px-3 py-1 tabular-nums text-slate-700">{r.worlds}</td>
                      <td className="px-3 py-1 whitespace-nowrap">{[r.gold ? `${r.gold} gold` : '', r.silver ? `${r.silver} silver` : '', r.bronze ? `${r.bronze} bronze` : ''].filter(Boolean).join(' · ') || '—'}</td>
                      <td className="px-3 py-1 tabular-nums">{r.wl}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <p className="text-xs text-slate-400">Team USA at the senior World Championships and Olympic Games — men&apos;s freestyle.{grads.world.some(r => r.olympics.includes('*')) ? ' * 1980 Olympic Team (the US boycotted the Moscow Games).' : ''}</p>
            </div>
          )}
        </div>
      )}

      {activeTab === 'alltime' && allTimeTab && <AllTimeLineup schoolId={schoolIdNum} gender={genderCode as 'M' | 'F'} />}

      {activeTab === 'trophy' && trophy && (
        <div className="space-y-4">
          <div className="flex gap-1 border-b border-slate-200">
            {(['team', 'individual'] as const).map(st => (
              <button key={st} onClick={() => setTrophySub(st)}
                className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${trophySub === st ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-400 hover:text-slate-600'}`}>
                {st === 'team' ? 'Team' : 'Individual'}
              </button>
            ))}
          </div>
          {trophySub === 'team' ? (
            trophy.team.length === 0 ? <p className="text-sm text-slate-500">No sectional or state team titles on file.</p> : (
              <div className="overflow-x-auto border border-black">
                <table className="w-full text-[13px]">
                  <thead><tr className="bg-slate-900 text-white"><th className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide">Year</th><th className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide">Title</th></tr></thead>
                  {/* one row a year, the highest title: a state title means the sectional was won too (Kyle 2026-11-13) */}
                  <tbody>{trophy.team.filter((t, j) => trophy.team.findIndex(x => x.year === t.year) === j).map((t, i) => (
                    <tr key={t.year} className={i % 2 ? 'bg-slate-50' : 'bg-white'}>
                      <td className="px-3 py-1 tabular-nums">{t.year}</td>
                      <td className="px-3 py-1">{t.kind === 'group' ? <><span className="font-semibold">👑 State champion</span> · {t.grp}</> : <>Sectional champion · {[t.section, t.grp].filter(Boolean).join(' ')}</>}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )
          ) : (
            <div className="space-y-3">
            <div className="flex gap-1 flex-wrap">
              {([['all', 'All'], ['district', 'District Champs'], ['region', 'Region Champs'], ['state', 'States']] as const).map(([k, label]) => (
                <button key={k} onClick={() => setTrophyLevel(k)}
                  className={`px-3 py-1 text-sm border ${trophyLevel === k ? 'bg-slate-900 text-white border-slate-900' : 'border-slate-300 text-slate-600 hover:border-slate-900'}`}>{label}</button>
              ))}
            </div>
            {(() => { const rows = trophyLevel === 'all' ? trophy.individual : trophy.individual.filter(f => f.level === trophyLevel); return rows.length === 0 ? <p className="text-sm text-slate-500">{({ all: 'No state podiums, region titles or district titles on file.', district: 'No district titles on file.', region: 'No region titles on file.', state: 'No state podiums on file.' })[trophyLevel]}</p> : (
              <div className="overflow-x-auto border border-black">
                <table className="w-full text-[13px]">
                  <thead><tr className="bg-slate-900 text-white">{['Year', 'Wrestler', 'Wt', 'Finish'].map(h => <th key={h} className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide">{h}</th>)}</tr></thead>
                  {/* one row per wrestler a year, every achievement on it: state, then region, then district; 👑 = a state
                      title (Kyle 2026-11-13). Rows join by year, weight and a close last name (groupTrophyRows) */}
                  <tbody>{groupTrophyRows(rows).map((fs, i) => {
                    const LEVEL = { state: 0, region: 1, district: 2 }
                    const sorted = [...fs].sort((a, b) => LEVEL[a.level] - LEVEL[b.level])
                    return (
                      <tr key={i} className={i % 2 ? 'bg-slate-50' : 'bg-white'}>
                        <td className="px-3 py-1 tabular-nums">{fs[0].year}</td>
                        <td className="px-3 py-1 font-medium">{(() => { const wid = sorted.find(f => f.wid)?.wid; const nm = cleanTrophyName(sorted[0].name); return wid ? <Link prefetch={false} href={`/${gender}/wrestler/${wid}`} className="hover:underline">{nm}</Link> : nm })()}{sorted[0].as && <span className="ml-1.5 text-xs font-normal text-slate-500">{sorted[0].as}</span>}</td>
                        <td className="px-3 py-1 tabular-nums">{sorted[0].weight}</td>
                        <td className="px-3 py-1">{sorted.map((f, j) => (
                          <span key={j}>{j > 0 && <span className="text-slate-400"> · </span>}{f.level === 'state'
                            ? <span className={f.place === 1 ? 'font-semibold' : ''}>{f.place === 1 ? '👑 State champion' : `State ${f.tie ?? ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][f.place] ?? f.place}`}</span>
                            : f.level === 'region' ? <>{f.region ?? 'Region'} champion</>
                            : <>{f.region ?? 'District'} champion<span className="text-slate-400">*</span></>}</span>
                        ))}</td>
                      </tr>
                    )
                  })}</tbody>
                </table>
              </div>
            ) })()}
            </div>
          )}
          {trophySub === 'individual' && (trophyLevel === 'all' || trophyLevel === 'district') && trophy.individual.some(f => f.level === 'district') && <p className="text-xs text-slate-400">* District champions are on file from 2013 on.</p>}
          {trophy.credit && <p className="text-xs text-slate-400">Historical results courtesy of <NjwhLink />.</p>}
        </div>
      )}

      {/* ── Tab: Post Season ── */}
      {activeTab === 'postseason' && (
        <div className="space-y-4">
          {/* Team / Individual toggle */}
          <div className="flex gap-1 border-b border-slate-200">
            {(['individual', 'team'] as const).map(st => (
              <button key={st} onClick={() => setPostseasonSubTab(st)}
                className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                  postseasonSubTab === st ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-400 hover:text-slate-600'
                }`}>
                {st === 'individual' ? 'Individual' : 'Team'}
              </button>
            ))}
          </div>

          {/* Team */}
          {postseasonSubTab === 'team' && (
            <p className="text-sm text-slate-400 py-4">Team postseason stats coming soon.</p>
          )}

          {/* Individual */}
          {postseasonSubTab === 'individual' && (
            <div className="space-y-8">
              {/* Quick stats strip */}
              <StatsTable
                columns={[
                  { key: 'wrestlers',    label: 'Wrestlers',       align: 'center' },
                  { key: 'wins',         label: 'PS Wins',         align: 'center' },
                  { key: 'points',       label: 'Points',          align: 'center' },
                  { key: 'distChamps',   label: 'Dist. Champs',    align: 'center' },
                  { key: 'regionChamps', label: 'Region Champs',   align: 'center' },
                  { key: 'stateMeds',    label: 'State Medalists', align: 'center' },
                ]}
                rows={[{
                  wrestlers:    wrestlers.length,
                  wins:         totalWins,
                  points:       Math.round(totalPts * 10) / 10,
                  distChamps:   districtChamps.length,
                  regionChamps: regionChamps.length,
                  stateMeds:    stateMedalists,
                }]}
              />

              {/* Points breakdown */}
              {teamScore && (
                <section>
                  <h3 className="text-sm font-semibold text-slate-800 mb-2">Points Breakdown</h3>
                  <StatsTable
                    columns={[
                      { key: 'tournament', label: 'Tournament', numeric: false },
                      { key: 'pts',        label: 'Points',     align: 'right' },
                      { key: 'wins',       label: 'Wins',       align: 'right' },
                    ]}
                    rows={[
                      { label: 'Districts', pts: teamScore.district_points, type: gender === 'girls' ? 'girls_districts' : 'boys_districts' },
                      { label: 'Regions',   pts: teamScore.region_points,   type: gender === 'girls' ? 'girls_regions'   : 'regions'        },
                      { label: 'State',     pts: teamScore.state_points,    type: gender === 'girls' ? 'girls_state'     : 'boys_state'     },
                    ].filter(r => r.pts > 0).map(r => ({
                      tournament: r.label,
                      pts:  r.pts,
                      wins: breakdown.find(b => b.tournament_type === r.type)?.win_count ?? '\u2014',
                    }))}
                    footer={{ tournament: 'Total', pts: teamScore.total_points, wins: totalWins }}
                  />
                </section>
              )}

              {/* Champions */}
              {(stateChamps.length > 0 || regionChamps.length > 0 || districtChamps.length > 0) && (
                <section>
                  <h3 className="text-sm font-semibold text-slate-800 mb-2">Champions</h3>
                  <div className="border border-black overflow-hidden">
                    <table className="w-full text-[13px]">
                      <thead>
                        <tr className="bg-slate-900 text-white">
                          <th className="px-3 py-1.5 text-right text-xs font-bold uppercase tracking-wide whitespace-nowrap w-12">Wt</th>
                          <th className="px-3 py-1.5 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap">Wrestler</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          { label: 'State',    list: stateChamps    },
                          { label: 'Region',   list: regionChamps   },
                          { label: 'District', list: districtChamps },
                        ].filter(s => s.list.length > 0).flatMap(sec => [
                          <tr key={`${sec.label}-hdr`}>
                            <td colSpan={2} className="px-3 py-1 bg-amber-50 text-xs font-semibold text-amber-700 uppercase tracking-wide border-t border-amber-100">{sec.label}</td>
                          </tr>,
                          ...sec.list.map((w, i) => (
                            <tr key={w.wrestler_id} className={`border-t border-slate-100 ${i % 2 === 0 ? 'bg-white' : 'bg-slate-50'}`}>
                              <td className="px-3 py-1.5 tabular-nums text-right text-slate-400">{w.primary_weight}</td>
                              <td className="px-3 py-1.5">
                                <Link prefetch={false} href={`/${gender}/wrestler/${w.wrestler_id}`} className="font-medium text-slate-800 hover:underline">{w.wrestler_name}</Link>
                              </td>
                            </tr>
                          )),
                        ])}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* State / Regions / Districts placement tables */}
              {wrestlers.filter(w => w.state_placement || w.regions_placement || w.districts_placement).length === 0 ? (
                <p className="text-sm text-slate-500">No postseason results found for the current season.</p>
              ) : (
                ['State', 'Regions', 'Districts'].map(level => {
                  const filtered = wrestlers.filter(w => {
                    if (level === 'State')   return w.state_placement
                    if (level === 'Regions') return w.regions_placement
                    return w.districts_placement
                  }).sort((a, b) => {
                    const place = (w: WrestlerRow) => {
                      const p = level === 'State' ? w.state_placement : level === 'Regions' ? w.regions_placement : w.districts_placement
                      return parseInt(p ?? '99')
                    }
                    return place(a) - place(b) || a.primary_weight - b.primary_weight
                  })
                  if (filtered.length === 0) return null
                  return (
                    <section key={level}>
                      <h3 className="text-sm font-semibold text-slate-800 mb-2">{level}</h3>
                      <div className="border border-black overflow-hidden">
                        <table className="w-full text-[13px]">
                          <thead>
                            <tr className="bg-slate-900 text-white">
                              <th className="px-3 py-1.5 text-right text-xs font-bold uppercase tracking-wide whitespace-nowrap w-12">Wt</th>
                              <th className="px-3 py-1.5 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap">Wrestler</th>
                              <th className="px-3 py-1.5 text-right text-xs font-bold uppercase tracking-wide whitespace-nowrap">Place</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filtered.map((w, i) => (
                              <tr key={`${level}-${w.wrestler_id}`} className={`border-t border-slate-100 ${i % 2 === 0 ? 'bg-white' : 'bg-slate-50'}`}>
                                <td className="px-3 py-1.5 tabular-nums text-right text-slate-400">{w.primary_weight}</td>
                                <td className="px-3 py-1.5">
                                  <Link prefetch={false} href={`/${gender}/wrestler/${w.wrestler_id}`} className="font-medium text-slate-800 hover:underline">{w.wrestler_name}</Link>
                                </td>
                                <td className="px-3 py-1.5 text-right">
                                  <PlaceBadge placement={level === 'State' ? w.state_placement : level === 'Regions' ? w.regions_placement : w.districts_placement} />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  )
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Tab: Roster ── */}
      {activeTab === 'roster' && (
        <div>
          {rosterAll.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">No roster data available.</p>
          ) : (
            <div className="border border-black overflow-hidden">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="bg-slate-900 text-white">
                    <th className="px-3 py-1.5 text-right text-xs font-bold uppercase tracking-wide whitespace-nowrap w-12">Wt</th>
                    <th className="px-3 py-1.5 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap">Wrestler</th>
                    <th className="px-3 py-1.5 text-center text-xs font-bold uppercase tracking-wide whitespace-nowrap">Record</th>
                    <th className="px-3 py-1.5 text-right text-xs font-bold uppercase tracking-wide whitespace-nowrap">Postseason</th>
                  </tr>
                </thead>
                <tbody>
                  {rosterLoading ? (
                    <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-400">Loading records…</td></tr>
                  ) : (
                    rosterAll
                      .slice()
                      .sort((a, b) => (a.primary_weight || 999) - (b.primary_weight || 999) || a.wrestler_name.localeCompare(b.wrestler_name))
                      .map((w, i) => {
                        const rec = rosterRecords.get(w.wrestler_id)
                        return (
                          <tr key={w.wrestler_id} className={`border-t border-slate-100 ${i % 2 === 0 ? 'bg-white' : 'bg-slate-50'}`}>
                            <td className="px-3 py-1.5 text-right text-slate-400 tabular-nums">{w.primary_weight || ''}</td>
                            <td className="px-3 py-1.5">
                              {w.listedOnly ? <span className="font-medium text-slate-900">{w.wrestler_name}</span> : <Link prefetch={false} href={`/${gender}/wrestler/${w.wrestler_id}`} className="font-medium text-slate-900 hover:underline">{w.wrestler_name}</Link>}
                              {/* her own school on a team of several schools (Kyle 2026-12-15) */}
                              {w.home && (
                                <span className="ml-2 inline-flex items-center gap-1 align-middle text-xs text-slate-500">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  {w.home.logo && <img src={w.home.logo} alt="" className="h-4 w-4 object-contain" />}
                                  {w.home.name}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-1.5 text-center tabular-nums text-slate-600">
                              {rec ? `${rec.wins}-${rec.losses}` : '—'}
                            </td>
                            <td className="px-3 py-1.5 text-right">
                              <BestFinish w={w} />
                            </td>
                          </tr>
                        )
                      })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Tab: Sponsors ── */}
      {activeTab === 'sponsors' && sponsorList.length > 0 && (
        <div>
          <h2 className="text-lg font-bold text-slate-900">{schoolData.display_name} sponsors</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {sponsorList.map(a => {
              const card = (<>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.img} alt={a.name} className="block aspect-[728/90] w-full border border-slate-200 object-contain" />
                <span className="mt-1 block text-sm font-semibold text-slate-900">{a.name}</span>
              </>)
              return a.link
                ? <a key={a.id} href={`/api/sponsors/go?id=${a.id}&p=school`} target="_blank" rel="noopener sponsored nofollow" className="block hover:opacity-90">{card}</a>
                : <div key={a.id}>{card}</div>
            })}
          </div>
        </div>
      )}

      {/* ── Tab: News (preview) ── */}
      {activeTab === 'news' && news && <ProfileNews items={news} who="school" gender={genderCode === 'F' ? 'F' : 'M'} />}

      {/* ── Tab: Ranked (preview) ── */}
      {activeTab === 'ranked' && rankedTab && <RankedTab schoolId={rankedSchoolId ?? schoolIdNum} gender={genderCode} />}

      {/* ── Tab: Leaders ── */}
      {activeTab === 'leaders' && (
        <div className="space-y-4">
          {/* Sub-tab switcher */}
          <div className="flex gap-1 border-b border-slate-200">
            {(['season', 'postseason'] as const).map(st => (
              <button key={st} onClick={() => setLeadersSubTab(st)}
                className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                  leadersSubTab === st ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-400 hover:text-slate-600'
                }`}>
                {st === 'season' ? 'Season' : 'Post Season'}
              </button>
            ))}
          </div>

          {/* ── Season sub-tab ── */}
          {leadersSubTab === 'season' && (
            seasonLoading ? (
              <div className="bg-white border border-black p-8 text-center">
                <p className="text-sm text-slate-400">Loading season stats...</p>
              </div>
            ) : (() => {
              const rows = roster
                .map(w => ({ w, s: seasonStatsMap.get(w.wrestler_id) }))
                .filter((r): r is { w: WrestlerRow; s: SeasonStat } => r.s !== undefined)

              const sortedRows = [...rows].sort((a, b) => {
                const sa = a.s, sb = b.s
                const dir = seasonSort.dir === 'desc' ? -1 : 1
                switch (seasonSort.key) {
                  case 'wins':    return (sa.wins - sb.wins) * dir
                  case 'winPct': {
                    const va = sa.wins + sa.losses > 0 ? sa.wins / (sa.wins + sa.losses) : -1
                    const vb = sb.wins + sb.losses > 0 ? sb.wins / (sb.wins + sb.losses) : -1
                    return (va - vb) * dir
                  }
                  case 'pins':   return (sa.pins - sb.pins) * dir
                  case 'pinTime': {
                    if (!sa.pins && !sb.pins) return 0
                    if (!sa.pins) return 1; if (!sb.pins) return -1
                    return (sa.pinTimeSecs / sa.pins - sb.pinTimeSecs / sb.pins) * dir
                  }
                  case 'techs':  return (sa.techs - sb.techs) * dir
                  case 'techTime': {
                    if (!sa.techs && !sb.techs) return 0
                    if (!sa.techs) return 1; if (!sb.techs) return -1
                    return (sa.techTimeSecs / sa.techs - sb.techTimeSecs / sb.techs) * dir
                  }
                  case 'bonus': {
                    const va = (sa.wins + sa.losses) > 0 ? (sa.pins + sa.techs + sa.mds) / (sa.wins + sa.losses) : -1
                    const vb = (sb.wins + sb.losses) > 0 ? (sb.pins + sb.techs + sb.mds) / (sb.wins + sb.losses) : -1
                    return (va - vb) * dir
                  }
                  case 'teamPts': return (sa.teamPts - sb.teamPts) * dir
                  default: return 0
                }
              })

              function SortTh({ sortKey, label, defaultDir = 'desc' }: { sortKey: string; label: string; defaultDir?: 'asc' | 'desc' }) {
                const active = seasonSort.key === sortKey
                return (
                  <th
                    onClick={() => setSeasonSort(prev => prev.key === sortKey ? { key: sortKey, dir: prev.dir === 'desc' ? 'asc' : 'desc' } : { key: sortKey, dir: defaultDir })}
                    className="px-2 py-1.5 text-xs font-bold uppercase tracking-wide whitespace-nowrap text-right cursor-pointer select-none hover:opacity-80"
                  >
                    {label}{active ? (seasonSort.dir === 'desc' ? ' ↓' : ' ↑') : ''}
                  </th>
                )
              }

              return (
                <div className="border border-black overflow-x-auto">
                  <table className="min-w-max w-full text-[12px]">
                    <thead>
                      <tr className="bg-slate-900 text-white">
                        <th className="px-2 py-1.5 text-xs font-bold uppercase tracking-wide text-right">Wt</th>
                        <th className="px-2 py-1.5 text-xs font-bold uppercase tracking-wide text-left">Wrestler</th>
                        <SortTh sortKey="wins"     label="W-L"      />
                        <SortTh sortKey="winPct"   label="Win%"     />
                        <SortTh sortKey="pins"     label="Pins"     />
                        <SortTh sortKey="pinTime"  label="Avg Pin" defaultDir="asc" />
                        <SortTh sortKey="techs"    label="TF"       />
                        <SortTh sortKey="techTime" label="Avg TF"   defaultDir="asc" />
                        <SortTh sortKey="bonus"    label="Bonus%"   />
                        <SortTh sortKey="teamPts"  label="Team Pts" />
                      </tr>
                    </thead>
                    <tbody>
                      {sortedRows.map(({ w, s }, i) => {
                        const total   = s.wins + s.losses
                        const winPct  = total > 0 ? (s.wins / total * 100).toFixed(1) + '%' : '—'
                        const avgPin  = s.pins  > 0 ? fmtTime(Math.round(s.pinTimeSecs  / s.pins))  : '—'
                        const avgTf   = s.techs > 0 ? fmtTime(Math.round(s.techTimeSecs / s.techs)) : '—'
                        const bonus   = (s.wins + s.losses) > 0 ? Math.round((s.pins + s.techs + s.mds) / (s.wins + s.losses) * 100) + '%' : '—'
                        return (
                          <tr key={w.wrestler_id} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                            <td className="px-2 py-1.5 tabular-nums text-right text-slate-400">{w.primary_weight}</td>
                            <td className="px-2 py-1.5 font-medium text-slate-800">
                              <Link prefetch={false} href={`/${gender}/wrestler/${w.wrestler_id}`} className="hover:underline">{w.wrestler_name}</Link>
                            </td>
                            <td className="px-2 py-1.5 tabular-nums text-right text-slate-700">{total > 0 ? `${s.wins}-${s.losses}` : '—'}</td>
                            <td className="px-2 py-1.5 tabular-nums text-right text-slate-700">{winPct}</td>
                            <td className="px-2 py-1.5 tabular-nums text-right text-slate-700">{s.pins  || '—'}</td>
                            <td className="px-2 py-1.5 tabular-nums text-right text-slate-700">{avgPin}</td>
                            <td className="px-2 py-1.5 tabular-nums text-right text-slate-700">{s.techs || '—'}</td>
                            <td className="px-2 py-1.5 tabular-nums text-right text-slate-700">{avgTf}</td>
                            <td className="px-2 py-1.5 tabular-nums text-right text-slate-700">{bonus}</td>
                            <td className="px-2 py-1.5 tabular-nums text-right text-slate-700">{s.teamPts || '—'}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )
            })()
          )}

          {/* ── Post Season sub-tab ── */}
          {leadersSubTab === 'postseason' && (
            <div className="space-y-4">
              {/* Team / Individual toggle */}
              <div className="flex gap-1 border-b border-slate-100">
                {(['individual', 'team'] as const).map(st => (
                  <button key={st} onClick={() => setPsSubTab(st)}
                    className={`px-3 py-1.5 text-xs font-medium border-b-2 -mb-px transition-colors ${
                      psSubTab === st ? 'border-slate-700 text-slate-700' : 'border-transparent text-slate-400 hover:text-slate-500'
                    }`}>
                    {st === 'individual' ? 'Individual' : 'Team'}
                  </button>
                ))}
              </div>

              {/* Team — placeholder */}
              {psSubTab === 'team' && (
                <p className="text-sm text-slate-400 py-4">Team postseason stats coming soon.</p>
              )}

              {/* Individual — sortable postseason leaders */}
              {psSubTab === 'individual' && (
                leaders.length === 0 ? (
                  <p className="text-sm text-slate-500 p-4">No postseason leaderboard data available.</p>
                ) : (() => {
                  const sortedLeaders = [...leaders].sort((a, b) => {
                    const dir = psSort.dir === 'desc' ? -1 : 1
                    switch (psSort.key) {
                      case 'wins':    return (a.win_count    - b.win_count)    * dir
                      case 'falls':   return (a.fall_count   - b.fall_count)   * dir
                      case 'fastPin': {
                        const av = a.fastest_fall_sec ?? 99999, bv = b.fastest_fall_sec ?? 99999
                        if (av === 99999 && bv === 99999) return 0
                        if (av === 99999) return 1; if (bv === 99999) return -1
                        return (av - bv) * dir
                      }
                      case 'bonus':   return (a.bonus_pct       - b.bonus_pct)       * dir
                      case 'dist':    return (a.district_points  - b.district_points) * dir
                      case 'reg':     return (a.region_points    - b.region_points)   * dir
                      case 'state':   return (a.state_points     - b.state_points)    * dir
                      case 'total':   return (a.total_points     - b.total_points)    * dir
                      default: return 0
                    }
                  })

                  function PsSortTh({ sortKey, label, defaultDir = 'desc' }: { sortKey: string; label: string; defaultDir?: 'asc' | 'desc' }) {
                    const active = psSort.key === sortKey
                    return (
                      <th
                        onClick={() => setPsSort(prev => prev.key === sortKey ? { key: sortKey, dir: prev.dir === 'desc' ? 'asc' : 'desc' } : { key: sortKey, dir: defaultDir })}
                        className="px-2 py-1 text-xs font-bold uppercase tracking-wide whitespace-nowrap cursor-pointer select-none hover:opacity-80"
                      >
                        {label}{active ? (psSort.dir === 'desc' ? ' ↓' : ' ↑') : ''}
                      </th>
                    )
                  }

                  return (
                    <div className="border border-black overflow-x-auto">
                      <table className="min-w-max w-full text-[12px]">
                        <thead>
                          <tr className="bg-slate-900 text-white">
                            <th className="px-2 py-1 text-xs font-bold uppercase tracking-wide text-right">Wt</th>
                            <th className="px-2 py-1 text-xs font-bold uppercase tracking-wide text-left">Wrestler</th>
                            <PsSortTh sortKey="wins"    label="Wins"     />
                            <PsSortTh sortKey="falls"   label="Falls"    />
                            <PsSortTh sortKey="fastPin" label="Fast Pin" defaultDir="asc" />
                            <PsSortTh sortKey="bonus"   label="Bonus%"   />
                            {/* per-wrestler team points: hidden (src/lib/wrestlerTeamPoints.ts) */}
                            {SHOW_WRESTLER_TEAM_POINTS && <>
                            <PsSortTh sortKey="dist"    label="Dist"     />
                            <PsSortTh sortKey="reg"     label="Reg"      />
                            <PsSortTh sortKey="state"   label="State"    />
                            <PsSortTh sortKey="total"   label="Total"    />
                            </>}
                          </tr>
                        </thead>
                        <tbody>
                          {sortedLeaders.map((r, i) => {
                            const fastPin = r.fastest_fall_sec != null
                              ? fmtTime(r.fastest_fall_sec) : '—'
                            return (
                              <tr key={r.wrestler_id} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                                <td className="px-2 py-1 tabular-nums text-right text-slate-400">{r.primary_weight}</td>
                                <td className="px-2 py-1 font-medium text-slate-800">
                                  <Link prefetch={false} href={`/${gender}/wrestler/${r.wrestler_id}`} className="hover:underline">{r.wrestler_name}</Link>
                                </td>
                                <td className="px-2 py-1 tabular-nums text-right text-slate-700">{r.win_count    || '—'}</td>
                                <td className="px-2 py-1 tabular-nums text-right text-slate-700">{r.fall_count   || '—'}</td>
                                <td className="px-2 py-1 tabular-nums text-right text-slate-700">{fastPin}</td>
                                <td className="px-2 py-1 tabular-nums text-right text-slate-700">{r.bonus_pct ? `${r.bonus_pct}%` : '—'}</td>
                                {SHOW_WRESTLER_TEAM_POINTS && <>
                                <td className="px-2 py-1 tabular-nums text-right text-slate-700">{r.district_points || '—'}</td>
                                <td className="px-2 py-1 tabular-nums text-right text-slate-700">{r.region_points   || '—'}</td>
                                <td className="px-2 py-1 tabular-nums text-right text-slate-700">{r.state_points    || '—'}</td>
                                <td className="px-2 py-1 tabular-nums text-right text-slate-700 font-semibold">{r.total_points || '—'}</td>
                                </>}
                              </tr>
                            )
                          })}
                        </tbody>
                        {SHOW_WRESTLER_TEAM_POINTS && <tfoot>
                          <tr className="bg-slate-50 border-t-2 border-slate-200 font-semibold text-slate-700">
                            <td className="px-2 py-1" colSpan={2}></td>
                            <td className="px-2 py-1 tabular-nums text-right"></td>
                            <td className="px-2 py-1 tabular-nums text-right"></td>
                            <td className="px-2 py-1 tabular-nums text-right"></td>
                            <td className="px-2 py-1 tabular-nums text-right"></td>
                            <td className="px-2 py-1 tabular-nums text-right">{leaders.reduce((s, r) => s + Number(r.district_points), 0) || '—'}</td>
                            <td className="px-2 py-1 tabular-nums text-right">{leaders.reduce((s, r) => s + Number(r.region_points),   0) || '—'}</td>
                            <td className="px-2 py-1 tabular-nums text-right">{leaders.reduce((s, r) => s + Number(r.state_points),    0) || '—'}</td>
                            <td className="px-2 py-1 tabular-nums text-right">{leaders.reduce((s, r) => s + Number(r.total_points),    0)}</td>
                          </tr>
                        </tfoot>}
                      </table>
                    </div>
                  )
                })()
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Tab: Team Scores ── */}
      {activeTab === 'scores' && (
        <div>
          {!teamScore && breakdown.length === 0 ? (
            <p className="text-sm text-slate-500">No team score data available.</p>
          ) : (
            <div className="space-y-6">
              {teamScore && (
                <StatsTable
                  columns={[
                    { key: 'tournament', label: 'Tournament', numeric: false },
                    { key: 'pts',        label: 'Points',     align: 'right' },
                  ]}
                  rows={[
                    { tournament: 'Districts', pts: teamScore.district_points },
                    { tournament: 'Regions',   pts: teamScore.region_points   },
                    { tournament: 'State',     pts: teamScore.state_points    },
                  ]}
                  footer={{ tournament: 'Total', pts: teamScore.total_points }}
                />
              )}

              {breakdown.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-slate-800 mb-2">Win Breakdown</h3>
                  <StatsTable
                    columns={[
                      { key: 'tournament', label: 'Tournament', numeric: false },
                      { key: 'wins',       label: 'Wins',       align: 'right' },
                    ]}
                    rows={breakdown.map(r => ({
                      tournament: tourneyLabel[r.tournament_type] ?? r.tournament_type,
                      wins:       r.win_count,
                    }))}
                    footer={{ tournament: 'Total', wins: totalWins }}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Tab: Schedule ── */}
      {activeTab === 'schedule' && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-800">Schedule</h3>

          {meetsLoading ? (
            <div className="bg-white border border-black p-8 text-center">
              <p className="text-sm text-slate-400">Loading...</p>
            </div>
          ) : meets.length === 0 && tourEvents.length === 0 && !upcomingLeft.length ? (
            <div className="bg-white border border-black p-8 text-center">
              <p className="text-sm text-slate-500">No schedule results for this season.</p>
            </div>
          ) : (() => {
            type ScheduleItem =
              | { kind: 'meet';       date: string; id: string; meet:  DualMeet       }
              | { kind: 'tournament'; date: string; id: string; event: TournamentEvent }
              | { kind: 'upcoming';   date: string; id: string; up:    UpcomingEvent  }

            const items: ScheduleItem[] = [
              ...meets.map(m      => ({ kind: 'meet'       as const, date: m.meet_date,  id: m.id,      meet:  m })),
              ...tourEvents.map(t => ({ kind: 'tournament' as const, date: t.start_date, id: t.id,      event: t })),
              ...upcomingLeft.map(u => ({ kind: 'upcoming'  as const, date: u.date,       id: u.id,      up:    u })),
            ].sort((a, b) => a.date.localeCompare(b.date))

            // Pre-compute running W-L record through dual meets in chronological order
            let runW = 0, runL = 0
            const runningRecord = new Map<string, { w: number; l: number } | null>()
            for (const item of items) {
              if (item.kind !== 'meet') continue
              const m = item.meet
              const isHome = m.team1_school_id === schoolIdNum
              const myScore    = isHome ? m.team1_score    : m.team2_score
              const theirScore = isHome ? m.team2_score    : m.team1_score
              if (!countsForRecord(m)) {
                runningRecord.set(item.id, null)
              } else if (myScore !== null && theirScore !== null) {
                if (myScore > theirScore) runW++
                else if (myScore < theirScore) runL++
                runningRecord.set(item.id, { w: runW, l: runL })
              } else {
                runningRecord.set(item.id, null)
              }
            }

            return (
              <div className="border border-black overflow-x-auto">
                <table className="min-w-max w-full text-[13px]">
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="text-left px-3 py-1.5 text-xs font-bold uppercase tracking-wide whitespace-nowrap">Date</th>
                      <th className="text-left px-3 py-1.5 text-xs font-bold uppercase tracking-wide whitespace-nowrap">Opponent / Event</th>
                      <th className="text-right px-3 py-1.5 text-xs font-bold uppercase tracking-wide whitespace-nowrap">Score</th>
                      <th className="text-left px-3 py-1.5 text-xs font-bold uppercase tracking-wide whitespace-nowrap">Result</th>
                      <th className="text-right px-3 py-1.5 text-xs font-bold uppercase tracking-wide whitespace-nowrap">Record</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item, i) => {
                      const isExpanded = expandedId === item.id
                      const rowBg = isExpanded ? 'bg-slate-900 text-white' : i % 2 === 0 ? 'bg-white' : 'bg-slate-50'

                      if (item.kind === 'upcoming') return <UpcomingRow key={item.id} u={item.up} bg={rowBg} siteBase={resolvedBase.replace(/\/schools\/.*$/, '')} schoolId={schoolIdNum} gender={genderCode} />

                      if (item.kind === 'tournament') {
                        const place = tourPlaces.get(item.event.id)
                        const placeLabel = place ? (place === 1 ? '1st' : place === 2 ? '2nd' : place === 3 ? '3rd' : `${place}th`) : null
                        const placeBg = place === 1 ? 'bg-amber-100 text-amber-800'
                          : place === 2 ? 'bg-slate-200 text-slate-700'
                          : place === 3 ? 'bg-orange-100 text-orange-800'
                          : place && place <= 8 ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                        const dateStr = new Date(item.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                        const tourBouts = tourBoutCache.get(item.id) ?? []
                        const tourWeights = [...new Set(tourBouts.map(b => b.weight_class))].sort((a, b) => a - b)
                        const selWt = tourWeightSel.get(item.id) ?? tourWeights[0] ?? null
                        const selBouts = tourBouts.filter(b => b.weight_class === selWt)

                        return (
                          <>
                            <tr
                              key={item.id}
                              className={`border-t border-slate-100 cursor-pointer hover:bg-slate-100 transition-colors ${rowBg}`}
                              onClick={() => toggleExpand(item.id, 'tournament')}
                            >
                              <td className={`px-3 py-2 whitespace-nowrap text-xs ${isExpanded ? 'text-slate-300' : 'text-slate-400'}`}>{dateStr}</td>
                              <td className="px-3 py-2 font-medium">
                                <Link href={`/tournaments/${item.event.id}`} onClick={e => e.stopPropagation()} className={`hover:underline ${isExpanded ? 'text-white' : 'text-slate-800'}`}>{item.event.name}</Link>
                                <span className={`ml-2 text-xs px-1.5 py-0.5 rounded-full ${isExpanded ? 'bg-slate-700 text-slate-300' : 'bg-slate-100 text-slate-500'}`}>Tournament</span>
                              </td>
                              <td className="px-3 py-2 text-right">
                                {placeLabel ? (
                                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${isExpanded ? 'bg-slate-700 text-white' : placeBg}`}>{placeLabel}</span>
                                ) : <span className={isExpanded ? 'text-slate-500' : 'text-slate-300'}>—</span>}
                              </td>
                              <td className="px-3 py-2">
                                <span className={`text-xs ${isExpanded ? 'text-slate-400' : 'text-slate-400'}`}>{isExpanded ? '▲' : '▼'}</span>
                              </td>
                              <td className="px-3 py-2" />
                            </tr>
                            {isExpanded && (
                              <tr key={`${item.id}-expand`} className="border-t border-slate-700 bg-slate-50">
                                <td colSpan={5} className="px-4 py-3">
                                  {expandLoading ? (
                                    <p className="text-xs text-slate-400 py-2">Loading...</p>
                                  ) : tourWeights.length === 0 ? (
                                    <p className="text-xs text-slate-400 py-2">No bout data available.</p>
                                  ) : (
                                    <>
                                      <div className="flex flex-wrap gap-1 mb-3">
                                        {tourWeights.map(wt => (
                                          <button
                                            key={wt}
                                            onClick={e => { e.stopPropagation(); setTourWeightSel(prev => new Map(prev).set(item.id, wt)) }}
                                            className={`px-2.5 py-0.5 text-xs font-medium border transition-colors ${
                                              selWt === wt ? 'bg-black text-white border-black' : 'bg-white text-slate-600 border-slate-300 hover:border-black'
                                            }`}
                                          >
                                            {wt}
                                          </button>
                                        ))}
                                      </div>
                                      <table className="w-full text-[12px]">
                                        <thead>
                                          <tr className="text-left border-b border-slate-200">
                                            <th className="pb-1 pr-4 text-xs font-semibold text-slate-400 uppercase tracking-wide">Round</th>
                                            <th className="pb-1 pr-4 text-xs font-semibold text-slate-400 uppercase tracking-wide">Our Wrestler</th>
                                            <th className="pb-1 pr-4 text-xs font-semibold text-slate-400 uppercase tracking-wide">Result</th>
                                            <th className="pb-1 text-xs font-semibold text-slate-400 uppercase tracking-wide">Opponent</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {selBouts.map(b => {
                                            const weAre1 = b.wrestler1_school_id === schoolIdNum
                                            const ourName  = weAre1 ? b.wrestler1_name : b.wrestler2_name
                                            const oppName  = weAre1 ? b.wrestler2_name : b.wrestler1_name
                                            const oppSch   = weAre1 ? b.wrestler2_school : b.wrestler1_school
                                            const weWon    = (weAre1 && b.winner === 1) || (!weAre1 && b.winner === 2)
                                            const resultStr = fmtBoutResult(b.result_type, b.fall_time_seconds, b.winner_score, b.loser_score)
                                            const isDff = (b.result_type ?? '').toUpperCase() === 'DFF'
                                            return (
                                              <tr key={b.id} className="border-b border-slate-100 last:border-0">
                                                <td className="py-1.5 pr-4 text-slate-400">{roundLabel(b.round)}</td>
                                                <td className="py-1.5 pr-4 font-medium text-slate-800">{ourName}</td>
                                                <td className="py-1.5 pr-4">
                                                  {isDff ? (
                                                    <span className="text-slate-400">DFF</span>
                                                  ) : (
                                                    <span className={`font-semibold ${weWon ? 'text-emerald-700' : 'text-red-600'}`}>
                                                      {weWon ? 'W' : 'L'} · {resultStr}
                                                    </span>
                                                  )}
                                                </td>
                                                <td className="py-1.5 text-slate-500">
                                                  {oppName}
                                                  {oppName && oppName !== 'Forfeit' && oppName !== 'Unknown' && (
                                                    <span className="ml-1.5 inline-flex align-middle"><SchoolTagView id={oppSch?.id} name={oppSch?.display_name} badge={badgeOfSchool(oppSch)} className="text-[11px] text-slate-400" /></span>
                                                  )}
                                                </td>
                                              </tr>
                                            )
                                          })}
                                        </tbody>
                                      </table>
                                    </>
                                  )}
                                </td>
                              </tr>
                            )}
                          </>
                        )
                      }

                      // Dual meet row
                      const meet        = item.meet
                      const isHome      = meet.team1_school_id === schoolIdNum
                      const opponentTeam = isHome ? meet.team2 : meet.team1
                      const opponentName = opponentTeam?.display_name
                      const opponentIsNJ = opponentTeam?.is_nj ?? true
                      const myScore     = isHome ? meet.team1_score : meet.team2_score
                      const theirScore  = isHome ? meet.team2_score : meet.team1_score
                      const hasScore    = myScore !== null && theirScore !== null
                      const result      = hasScore ? (myScore! > theirScore! ? 'W' : myScore! < theirScore! ? 'L' : 'T') : null
                      const dateStr     = new Date(meet.meet_date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                      const matches     = meetMatchCache.get(item.id) ?? []

                      return (
                        <>
                          <tr
                            key={item.id}
                            className={`border-t border-slate-100 cursor-pointer hover:bg-slate-100 transition-colors ${rowBg}`}
                            onClick={() => toggleExpand(item.id, 'meet')}
                          >
                            <td className={`px-3 py-2 whitespace-nowrap text-xs ${isExpanded ? 'text-slate-300' : 'text-slate-400'}`}>{dateStr}</td>
                            <td className="px-3 py-2 font-medium">
                              {opponentIsNJ ? (
                                // the dual's own page (its result / match card), not the other school's (Kyle 2026-12-03)
                                <Link prefetch={false} href={`/meets/${meet.id}`} onClick={e => e.stopPropagation()} className={`hover:underline ${isExpanded ? 'text-white' : 'text-slate-800'}`}>
                                  {!isHome && <span className="mr-0.5">@</span>}{opponentName ?? '—'}
                                </Link>
                              ) : (
                                <span className={isExpanded ? 'text-white' : 'text-slate-800'}>
                                  {!isHome && <span className="mr-0.5">@</span>}{opponentName ?? '—'}
                                  <span className={`ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full whitespace-nowrap ${isExpanded ? 'bg-blue-800 text-blue-100' : 'bg-blue-900 text-white'}`}>Non-NJSIAA</span>
                                </span>
                              )}
                              {!countsForRecord(item.meet) && (
                                <span
                                  title="Bouts count for wrestlers; not a team dual, so the team record is unchanged"
                                  className={`ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full whitespace-nowrap ${isExpanded ? 'bg-slate-700 text-slate-300' : 'bg-slate-100 text-slate-500'}`}
                                >
                                  {item.meet.meet_kind === 'jamboree' ? 'Jamboree' : 'Bouts only'}
                                </span>
                              )}
                            </td>
                            <td className={`px-3 py-2 text-right tabular-nums ${isExpanded ? 'text-slate-300' : 'text-slate-600'}`}>
                              {hasScore ? `${myScore}–${theirScore}` : <span className="text-slate-300">—</span>}
                            </td>
                            <td className="px-3 py-2">
                              {result ? (
                                <span className={`inline-block text-xs font-bold px-2 py-0.5 rounded-full ${
                                  isExpanded ? 'bg-slate-700 text-white'
                                    : result === 'W' ? 'bg-emerald-100 text-emerald-800'
                                    : result === 'L' ? 'bg-red-100 text-red-700'
                                    : 'bg-slate-100 text-slate-600'
                                }`}>{result}</span>
                              ) : (
                                <span className={`text-xs ${isExpanded ? 'text-slate-400' : 'text-slate-400'}`}>{isExpanded ? '▲' : '▼'}</span>
                              )}
                            </td>
                            <td className={`px-3 py-2 text-right tabular-nums text-xs ${isExpanded ? 'text-slate-300' : 'text-slate-500'}`}>
                              {(() => {
                                const rec = runningRecord.get(item.id)
                                return rec ? `${rec.w}-${rec.l}` : <span className="text-slate-300">—</span>
                              })()}
                            </td>
                          </tr>
                          {isExpanded && (
                            <tr key={`${item.id}-expand`} className="border-t border-slate-700 bg-slate-50">
                              <td colSpan={5} className="px-4 py-3">
                                {expandLoading ? (
                                  <p className="text-xs text-slate-400 py-2">Loading...</p>
                                ) : matches.length === 0 ? (
                                  <p className="text-xs text-slate-400 py-2">No match data available.</p>
                                ) : (
                                  <table className="w-full text-[12px]">
                                    <thead>
                                      <tr className="text-left border-b border-slate-200">
                                        <th className="pb-1 pr-3 text-xs font-semibold text-slate-400 uppercase tracking-wide w-10">Wt</th>
                                        <th className="pb-1 pr-3 text-xs font-semibold text-slate-400 uppercase tracking-wide">Our Wrestler</th>
                                        <th className="pb-1 pr-3 text-xs font-semibold text-slate-400 uppercase tracking-wide">Result</th>
                                        <th className="pb-1 pr-3 text-xs font-semibold text-slate-400 uppercase tracking-wide">Opponent</th>
                                        <th className="pb-1 text-xs font-semibold text-slate-400 uppercase tracking-wide text-right">Score</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {(() => {
                                        let runOur = 0, runTheir = 0
                                        return matches.map(m => {
                                          const weAreA   = m.school_a_id === schoolIdNum
                                          const ourName  = weAreA ? m.wrestler_a_name : m.wrestler_b_name
                                          const oppName  = weAreA ? m.wrestler_b_name : m.wrestler_a_name
                                          const dff      = m.is_double_forfeit
                                          const weWon    = !dff && m.winner_id !== null && (
                                            (weAreA && m.winner_id === m.wrestler_a_id) ||
                                            (!weAreA && m.winner_id === m.wrestler_b_id)
                                          )
                                          const resultStr = dff ? 'DFF'
                                            : m.is_forfeit_win && ourName && !oppName ? 'W FFT'
                                            : m.is_forfeit_win && !ourName ? 'L FFT'
                                            : fmtBoutResult(m.result_type, m.fall_time_seconds, null, null, m.result_detail)
                                          const pts = meetMatchPoints(m, weAreA)
                                          runOur += pts.our
                                          runTheir += pts.their
                                          const scoreColor = runOur > runTheir ? 'text-emerald-700' : runOur < runTheir ? 'text-red-600' : 'text-slate-500'
                                          return (
                                            <tr key={m.id} className="border-b border-slate-100 last:border-0">
                                              <td className="py-1.5 pr-3 text-slate-400 tabular-nums">{m.weight_class}</td>
                                              <td className="py-1.5 pr-3 font-medium text-slate-800">{ourName ?? <span className="text-slate-300">—</span>}</td>
                                              <td className="py-1.5 pr-3">
                                                {dff ? (
                                                  <span className="text-slate-400">DFF</span>
                                                ) : (
                                                  <span className={`font-semibold ${weWon ? 'text-emerald-700' : m.winner_id ? 'text-red-600' : 'text-slate-400'}`}>
                                                    {resultStr}
                                                  </span>
                                                )}
                                              </td>
                                              <td className="py-1.5 pr-3 text-slate-500">{oppName ?? <span className="text-slate-300">—</span>}</td>
                                              <td className={`py-1.5 text-right tabular-nums font-semibold ${scoreColor}`}>{runOur}–{runTheir}</td>
                                            </tr>
                                          )
                                        })
                                      })()}
                                    </tbody>
                                  </table>
                                )}
                              </td>
                            </tr>
                          )}
                        </>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )
          })()}
        </div>
      )}
    </>
  )
}

// a scheduled event in the Schedule tab (Kyle 2026-12-02): date, what it is (a dual's opponent as the result rows show it;
// a tri / quad by its name with the school's pairings; a tournament linking to its page), the start time, "Upcoming"
const UP_PILL: Record<string, string> = { tri: 'Tri', quad: 'Quad', tournament: 'Tournament', dual_tournament: 'Dual Tournament', jamboree: 'Jamboree' }
// Kyle 2026-12-06: "on the school schedule, last season, you could drop down and look at the match ups there. add that
// ... tris and quads should drop down to the duals and then the duals can drop down further. clicking on the school
// should still open the match card". A dual opens to its projected bouts (the match card's lineups and predictions); a
// tri / quad opens to its duals, each of which opens to its bouts.
function UpcomingRow({ u, bg, siteBase, schoolId, gender }: { u: UpcomingEvent; bg: string; siteBase: string; schoolId: number; gender: 'M' | 'F' }) {
  const [open, setOpen] = useState(false)
  // open: navy like an opened past result, so the matchups under it read as its own (Kyle 2026-12-06: "it all blends")
  const ink = open ? 'text-white' : 'text-slate-800', dim = open ? 'text-slate-300' : 'text-slate-400'
  const dateStr = new Date(u.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  // each opponent opens its match card (Kyle 2026-12-03: "links to the match card or tournament table. not the other
  // school's page"); siteBase kept for the signature
  void siteBase
  const opp = (o: UpcomingEvent['opponents'][number]) => (
    u.cards?.[o.id]
      ? <Link prefetch={false} key={o.id} href={`/meets/${u.cards[o.id]}`} onClick={e => e.stopPropagation()} className={`hover:underline ${ink}`}>{o.display_name}</Link>
      : <span key={o.id} className={ink}>{o.display_name}</span>
  )
  const join = (parts: React.ReactNode[]) => parts.flatMap((p, i) => (i ? [<span key={`c${i}`}>, </span>, p] : [p]))
  const pairs = u.opponents.filter(o => u.cards?.[o.id])
  const canOpen = (u.kind === 'dual' || u.kind === 'tri' || u.kind === 'quad') && pairs.length > 0
  return (
    <>
      <tr className={`border-t border-slate-100 ${open ? 'bg-slate-900' : bg} ${canOpen ? `cursor-pointer ${open ? '' : 'hover:bg-slate-100'}` : ''}`} onClick={canOpen ? () => setOpen(o => !o) : undefined}>
        <td className={`px-3 py-2 whitespace-nowrap text-xs ${dim}`}>{dateStr}</td>
        <td className="px-3 py-2 font-medium">
          {u.kind === 'dual' ? (
            <span className={ink}>
              {u.where === 'away' && <span className="mr-0.5">@</span>}
              {u.opponents.length ? join(u.opponents.map(opp)) : u.others.join(', ') || '—'}
            </span>
          ) : u.tournamentId ? (
            <Link href={`/tournaments/${u.tournamentId}`} onClick={e => e.stopPropagation()} className={`hover:underline ${ink}`}>{u.label}</Link>
          ) : (
            <span className={ink}>{u.label}</span>
          )}
          {u.kind !== 'dual' && <span className={`ml-2 text-xs px-1.5 py-0.5 rounded-full ${open ? 'bg-slate-700 text-slate-200' : 'bg-slate-100 text-slate-500'}`}>{UP_PILL[u.kind] ?? u.kind}</span>}
          {(u.kind === 'tri' || u.kind === 'quad') && (u.opponents.length > 0 || u.others.length > 0) && (
            <span className={`block text-xs font-normal mt-0.5 ${open ? 'text-slate-300' : 'text-slate-500'}`}>vs {join([...u.opponents.map(opp), ...u.others.map(n => <span key={n}>{n}</span>)])}</span>
          )}
        </td>
        <td className={`px-3 py-2 text-right tabular-nums text-xs whitespace-nowrap ${open ? 'text-slate-300' : 'text-slate-500'}`}>{u.time ?? <span className="text-slate-300">—</span>}</td>
        <td className="px-3 py-2"><span className={`text-xs ${dim}`}>Upcoming</span>{canOpen && <span className={`ml-2 text-xs ${dim}`}>{open ? '▲' : '▼'}</span>}</td>
        <td className="px-3 py-2" />
      </tr>
      {open && u.kind === 'dual' && (
        <tr className="bg-slate-200"><td colSpan={5} className="px-3 py-3 sm:px-5"><ProjectedBouts card={u.cards[pairs[0].id]} schoolId={schoolId} gender={gender} /></td></tr>
      )}
      {open && u.kind !== 'dual' && pairs.map(o => <PairRow key={o.id} o={o} card={u.cards[o.id]} schoolId={schoolId} gender={gender} />)}
    </>
  )
}

/** one dual of a tri / quad: the opponent opens the match card; the row opens its projected bouts */
function PairRow({ o, card, schoolId, gender }: { o: UpcomingEvent['opponents'][number]; card: string; schoolId: number; gender: 'M' | 'F' }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <tr className={`border-t border-slate-300 cursor-pointer ${open ? 'bg-slate-700' : 'bg-slate-100 hover:bg-slate-200'}`} onClick={() => setOpen(v => !v)}>
        <td className="px-3 py-1.5" />
        <td className="py-1.5 pl-6 pr-3 text-[12px]"><span className={open ? 'text-slate-300' : 'text-slate-500'}>↳ vs </span><Link prefetch={false} href={`/meets/${card}`} onClick={e => e.stopPropagation()} className={`font-semibold hover:underline ${open ? 'text-white' : 'text-slate-800'}`}>{o.display_name}</Link></td>
        <td className="px-3 py-1.5" />
        <td className={`px-3 py-1.5 text-xs ${open ? 'text-slate-300' : 'text-slate-500'}`}>Dual {open ? '▲' : '▼'}</td>
        <td className="px-3 py-1.5" />
      </tr>
      {open && <tr className="bg-slate-200"><td colSpan={5} className="py-3 pl-6 pr-3 sm:pl-10 sm:pr-5"><ProjectedBouts card={card} schoolId={schoolId} gender={gender} /></td></tr>}
    </>
  )
}

const boutPoints = (label: string) => { const l = label.toLowerCase(); return l.includes('pin') || l.includes('fall') || l.includes('forfeit') ? 6 : l.includes('tech') ? 5 : l.includes('major') ? 4 : 3 }
type CardSide = { id: string; name: string } | null
/** a scheduled dual's projected bouts, from the school's side: the match card's lineups (/api/card-bouts) and each
 *  bout's head-to-head (/api/h2h), added up as the card does */
function ProjectedBouts({ card, schoolId, gender }: { card: string; schoolId: number; gender: 'M' | 'F' }) {
  const [d, setD] = useState<{ usName: string; themName: string; rows: { weight: number; us: CardSide; them: CardSide; fav: 'us' | 'them' | 'even' | null; how: string }[] } | null | 'none'>(null)
  useEffect(() => {
    let stop = false
    ;(async () => {
      const c = await fetch(`/api/card-bouts?id=${card}&gender=${gender}`).then(r => r.json()).catch(() => null)
      if (!c?.bouts) { if (!stop) setD('none'); return }
      const weAway = Number(c.away?.id) === schoolId
      const rows = (c.bouts as { weight: number; a: CardSide; b: CardSide }[]).map(b => ({ weight: b.weight, us: weAway ? b.a : b.b, them: weAway ? b.b : b.a }))
      const preds = await Promise.all(rows.map(r => (r.us?.id && r.them?.id
        ? fetch(`/api/h2h?a=${r.us.id}&b=${r.them.id}&gender=${gender}&edge=${weAway ? 'b' : 'a'}&weight=${r.weight}`).then(x => x.json()).then(j => j.prediction ?? null).catch(() => null)
        : Promise.resolve(null))))
      if (stop) return
      setD({
        usName: weAway ? c.away.name : c.home.name, themName: weAway ? c.home.name : c.away.name,
        rows: rows.map((r, k) => { const p = preds[k] as { favoredWrestler: 'a' | 'b' | 'even'; outcomeLabel: string } | null; return { ...r, fav: p ? (p.favoredWrestler === 'even' ? 'even' : p.favoredWrestler === 'a' ? 'us' : 'them') : null, how: p?.outcomeLabel ?? '' } }),
      })
    })()
    return () => { stop = true }
  }, [card, schoolId, gender])
  if (d === null) return <p className="text-xs text-slate-500">Loading the projected lineups…</p>
  if (d === 'none') return <p className="text-xs text-slate-500">No lineups to project yet.</p>
  let us = 0, them = 0
  for (const r of d.rows) { if (r.fav === 'us') us += boutPoints(r.how); else if (r.fav === 'them') them += boutPoints(r.how) }
  const name = (w: CardSide) => (w?.id ? <Link prefetch={false} href={`/${gender === 'F' ? 'girls' : 'boys'}/wrestler/${w.id}`} className="hover:underline">{w.name}</Link> : <span className="text-slate-300">—</span>)
  // its own card (Kyle 2026-12-06: "the match up needs to be more defined and set apart from the schedule")
  return (
    <div className="overflow-hidden border border-slate-300 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0b1f3f] px-3 py-2 text-white">
        <span className="text-[10px] font-bold uppercase tracking-widest text-white/70">Projected matchups</span>
        <span className="text-sm font-bold">{d.usName} <span className="tabular-nums">{us}</span> <span className="text-white/50">–</span> <span className="tabular-nums">{them}</span> {d.themName}</span>
      </div>
      <table className="w-full text-[12px]">
        <thead><tr className="border-b border-slate-200 bg-slate-50 text-left">
          <th className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Wt</th>
          <th className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">{d.usName}</th>
          <th className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Projection</th>
          <th className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">{d.themName}</th>
        </tr></thead>
        <tbody>{d.rows.map((r, k) => (
          <tr key={r.weight} className={`border-b border-slate-100 last:border-0 ${k % 2 ? 'bg-slate-50' : 'bg-white'}`}>
            <td className="px-3 py-1.5 font-bold tabular-nums text-slate-500">{r.weight}</td>
            <td className="px-3 py-1.5 font-medium text-slate-900">{name(r.us)}</td>
            <td className="px-3 py-1.5">{r.fav === 'us' ? <span className="font-semibold text-emerald-700">W · {r.how}</span> : r.fav === 'them' ? <span className="font-semibold text-red-600">L · {r.how}</span> : r.fav === 'even' ? <span className="text-slate-500">Toss-up</span> : <span className="text-slate-300">—</span>}</td>
            <td className="px-3 py-1.5 text-slate-700">{name(r.them)}</td>
          </tr>
        ))}</tbody>
      </table>
      <div className="border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-right"><Link prefetch={false} href={`/meets/${card}`} className="text-xs font-semibold text-[#d4192a] hover:underline">Open the match card →</Link></div>
    </div>
  )
}

// The Ranked tab (Kyle 2026-12-07): every wrestler of the school on a ranking list in the newest published week; each row
// shows the best ranking, and opens to the rest (lower levels, P4P). Data: /api/rankings/school
type Spot = { level: string; where: string; weight: string; rank: number }
type RankedW = { wrestler_id: string; name: string; grade: string | null; weight: string | null; best: Spot; others: Spot[] }
const spotText = (s: Spot) => `${ordinal(s.rank)} in ${s.where}${s.weight === 'P4P' ? ' · P4P' : ` at ${s.weight}`}`
function RankedTab({ schoolId, gender }: { schoolId: number; gender: 'M' | 'F' }) {
  const [d, setD] = useState<{ week: { week_number: number; week_date: string } | null; rows: RankedW[] } | null>(null)
  const [open, setOpen] = useState<Set<string>>(new Set())
  useEffect(() => { fetch(`/api/rankings/school?gender=${gender}&school_id=${schoolId}`).then(r => r.json()).then(setD).catch(() => setD({ week: null, rows: [] })) }, [schoolId, gender])
  if (!d) return <p className="text-sm text-slate-400">Loading…</p>
  if (!d.week) return <p className="text-sm text-slate-500">No rankings have been published yet this season.</p>
  if (!d.rows.length) return <p className="text-sm text-slate-500">No wrestlers ranked this week.</p>
  return (
    <section>
      <p className="mb-2 text-xs text-slate-500">{d.week.week_number === 1 ? 'Preseason rankings' : `Week ${d.week.week_number} rankings`} · {d.rows.length} ranked</p>
      {/* the school page's table look, as the Roster tab (Kyle 2026-12-07: "keep the format consistent") */}
      <div className="border border-black overflow-hidden">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="bg-slate-900 text-white">
              <th className="px-3 py-1.5 text-right text-xs font-bold uppercase tracking-wide whitespace-nowrap w-12">Wt</th>
              <th className="px-3 py-1.5 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap">Wrestler</th>
              <th className="px-3 py-1.5 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap">Ranking</th>
              <th className="px-3 py-1.5 text-right text-xs font-bold uppercase tracking-wide whitespace-nowrap"></th>
            </tr>
          </thead>
          <tbody>
            {[...d.rows].sort((a, b) => (Number(a.weight) || 9999) - (Number(b.weight) || 9999)).map((w, i) => {
              const on = open.has(w.wrestler_id), bg = i % 2 === 0 ? 'bg-white' : 'bg-slate-50'
              return (
                <Fragment key={w.wrestler_id}>
                  <tr className={`border-t border-slate-100 ${bg}`}>
                    <td className="px-3 py-1.5 text-right text-slate-400 tabular-nums">{w.weight ?? '—'}</td>
                    <td className="px-3 py-1.5"><Link prefetch={false} href={`/${gender === 'F' ? 'girls' : 'boys'}/wrestler/${w.wrestler_id}`} className="font-medium text-slate-900 hover:underline">{w.name}</Link>{w.grade && <span className="ml-1.5 text-xs text-slate-400">{w.grade}</span>}</td>
                    <td className="px-3 py-1.5 text-slate-700">{spotText(w.best)}</td>
                    <td className="px-3 py-1.5 text-right">{w.others.length > 0 && <button onClick={() => setOpen(o => { const n = new Set(o); if (n.has(w.wrestler_id)) n.delete(w.wrestler_id); else n.add(w.wrestler_id); return n })} className="text-xs text-slate-500 underline hover:text-slate-800">{on ? 'Hide' : `+${w.others.length} more`}</button>}</td>
                  </tr>
                  {on && w.others.map((o, k) => (
                    <tr key={k} className={`${bg}`}><td className="px-3 py-1" /><td className="px-3 py-1" /><td className="px-3 py-1 text-xs text-slate-500" colSpan={2}>{spotText(o)}</td></tr>
                  ))}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

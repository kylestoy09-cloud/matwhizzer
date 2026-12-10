// The finished dual's result page (/meets/<id>), moved here 2026-12-10 so the Aesthetic Tool can show it (preview).

import type { ReactNode } from 'react'
import { supabase } from '@/lib/supabase/public-cached'
import Link from 'next/link'
import { personLabel } from '@/lib/personName'
import { notFound, redirect } from 'next/navigation'
import { resolveCard } from '@/lib/matchCardSchedule'
import { MatchCardCore } from './MatchCardCore'
import { RankHover } from '@/components/site/RankHover'
import { teamRanksOn, wrestlerStateRanksOn } from '@/lib/publicRankings'
import { logoFlipStyle } from '@/lib/logo-direction'
import { MeetEditPanel } from '@/components/admin/MeetEditPanel'

/* eslint-disable @next/next/no-img-element */
type School = {
  id: number
  display_name: string
  logo_url: string | null
  is_nj: boolean
  primary_color: string | null
  logo_direction: 'left' | 'right' | null
}

type DualMeet = {
  id: string
  season_id: number
  meet_date: string
  team1_score: number | null
  team2_score: number | null
  gender: string
  status: string
  team1: School | null
  team2: School | null
}

type MatchRow = {
  id: string
  weight_class: number
  result_type: string | null
  result_detail: string | null
  fall_time_seconds: number | null
  is_double_forfeit: boolean
  is_forfeit_win: boolean
  team1_points: number | null
  team2_points: number | null
  winner_id: string | null
  wrestler_a_id: string | null
  wrestler_b_id: string | null
  wrestler_a_name_raw: string | null
  wrestler_b_name_raw: string | null
  wrestler_a: { id: string; first_name: string; last_name: string; is_stub: boolean } | null
  wrestler_b: { id: string; first_name: string; last_name: string; is_stub: boolean } | null
}


function formatTime(seconds: number): string {
  const min = Math.floor(seconds / 60)
  const sec = String(seconds % 60).padStart(2, '0')
  return `${min}:${sec}`
}

function resultType(m: MatchRow): string {
  if (m.is_double_forfeit) return 'Dbl Forf.'
  if (m.is_forfeit_win)    return 'Forfeit'
  if (!m.result_type)      return '—'
  const rt = m.result_type
  if (rt.toLowerCase() === 'fall') return 'Fall'
  if (rt.toUpperCase() === 'TF')   return 'TF'
  return rt
}

function resultScore(m: MatchRow): string {
  if (m.is_double_forfeit || m.is_forfeit_win || !m.result_type) return ''
  const rt = m.result_type
  if (rt.toLowerCase() === 'fall') {
    return m.fall_time_seconds ? formatTime(m.fall_time_seconds) : ''
  }
  if (rt.toUpperCase() === 'TF') {
    const score = m.result_detail ?? ''
    const time  = m.fall_time_seconds ? ` ${formatTime(m.fall_time_seconds)}` : ''
    return `${score}${time}`.trim()
  }
  return m.result_detail ?? ''
}

function matchPoints(m: MatchRow): { a: number; b: number } {
  if (m.is_double_forfeit) return { a: 0, b: 0 }
  // the team points the result sheet gave each side (team1 = side A); worked out only when missing
  if (m.team1_points != null && m.team2_points != null) return { a: m.team1_points, b: m.team2_points }
  const rt = (m.result_type ?? '').toLowerCase()
  const pts = m.is_forfeit_win ? 6
    : rt === 'fall' || rt === 'f' ? 6
    : rt === 'tf' ? 5
    : rt === 'md' || rt.startsWith('major') ? 4
    : 3
  const aWins = m.winner_id === m.wrestler_a_id
  return { a: aWins ? pts : 0, b: aWins ? 0 : pts }
}

// label: personLabel() of the side — the profile name, or Forfeit / Unknown for an empty side
function WrestlerName({
  wrestler,
  label,
  rank, won = false,
  side, split = false,
}: {
  wrestler: { id: string; first_name: string; last_name: string; is_stub: boolean } | null
  label: string
  rank?: number   // the State rank that stood the day of the dual (Kyle 2026-12-10): "#3 Name"
  won?: boolean   // the bout's winner: bold (Kyle 2026-12-08)
  side: 'boys' | 'girls'   // straight to the profile, not through the /wrestler/ redirect (2026-12-08)
  split?: boolean   // the tighter table (Kyle 2026-12-10, mock first): on a phone, first name over last name (rank with the first, class with the last)
}) {
  if (!label) return <span className="text-slate-300">—</span>
  const first = split && wrestler?.first_name && label.startsWith(wrestler.first_name) ? wrestler.first_name : null
  // on a phone (Kyle 2026-12-10): three lines — first (with the rank), last, then the class if there is one
  const rest = first ? label.slice(first.length).trim() : '', cut = rest.lastIndexOf(', ')
  const last = cut > 0 ? rest.slice(0, cut) : rest, grade = cut > 0 ? rest.slice(cut + 2) : ''
  const name: ReactNode = first
    ? <><span className="block leading-4 sm:inline">{rank ? `#${rank} ` : ''}{first}</span> <span className="block leading-4 sm:inline">{last}</span>{grade ? <><span className="hidden sm:inline">, </span><span className="block text-[11px] font-normal leading-4 text-slate-500 sm:inline">{grade}</span></> : null}</>
    : rank ? `#${rank} ${label}` : label
  if (wrestler && !wrestler.is_stub) {
    return (
      <Link prefetch={false} data-rank-ref={`wrestler:${wrestler.id}`} href={`/${side}/wrestler/${wrestler.id}`} className={`${won ? 'font-bold text-slate-900' : 'font-medium text-slate-800'} hover:underline`}>
        {name}
      </Link>
    )
  }
  return <span className={won ? 'font-bold text-slate-900' : 'font-medium text-slate-800'}>{name}</span>
}

/** the flatter header's logo (Kyle 2026-12-10): big, so logo + name stand as tall as the score beside them */
function BigLogo({ school, position }: { school: School | null; position: 'away' | 'home' }) {
  if (!school?.logo_url) return null
  return (
    <div className="mb-1 flex h-14 w-14 shrink-0 items-center justify-center rounded-full sm:h-20 sm:w-20" style={{ backgroundColor: school.primary_color ?? '#1e293b' }}>
      <img src={school.logo_url} alt="" aria-hidden style={logoFlipStyle(school.logo_direction, position)} className="h-10 w-10 object-contain sm:h-14 sm:w-14" />
    </div>
  )
}

// "-1" / "+1" for an adjustment's points
const fmtAdj = (n: number) => (n > 0 ? `+${n}` : String(n))

// The label as the scorer typed it, tidied: a bare weight ("157") reads as a deduction at that weight
function adjLabel(raw: string): string {
  const t = (raw ?? '').trim()
  if (/^\d{3}$/.test(t)) return `Team point deduction (${t})`
  if (!/[A-Za-z]/.test(t)) return 'Team score adjustment'
  return t.charAt(0).toUpperCase() + t.slice(1)
}

// the flatter header (Kyle 2026-12-10, approved from the mock: "ship that header its perfect"): the date over the box; one
// row: away score, away logo with its name under, vs, home logo and name, home score; the section rank under the name; no
// "A vs. B" line above
// tight (Kyle 2026-12-10, approved and live the same day; phones only): logos anchored to the header's top (an uneven bottom
// when one name wraps); a tighter table — Score | name | Wt over the result | name | Score — with first over last name on a phone
// joined (Kyle 2026-12-10, approved and live the same day; phones only): the school box and the bout
// list are one box — logos and names alone across the top with more room, then a two-cell row of the big scores, then the bouts
export async function DualResultCore({ id, preview }: { id: string; preview?: { tight?: boolean; joined?: boolean } }) {
  const tight = preview?.tight !== false   // live 2026-12-10 (Kyle: "ship the dual result"); phones only
  const joined = tight && preview?.joined !== false   // live 2026-12-10 (Kyle: "match result update looks good, ship it")

  const MEET_SELECT = `
    id, season_id, meet_date, team1_score, team2_score, status,
    team1:schools!team1_school_id(id, display_name, logo_url, is_nj, primary_color, logo_direction),
    team2:schools!team2_school_id(id, display_name, logo_url, is_nj, primary_color, logo_direction)
  `
  const MATCH_SELECT = `
    id, weight_class, result_type, result_detail, fall_time_seconds,
    is_double_forfeit, is_forfeit_win, winner_id, team1_points, team2_points,
    wrestler_a_id, wrestler_b_id, wrestler_a_name_raw, wrestler_b_name_raw,
    wrestler_a:wrestlers!wrestler_a_id(id, first_name, last_name, is_stub, graduation_year),
    wrestler_b:wrestlers!wrestler_b_id(id, first_name, last_name, is_stub, graduation_year)
  `


  const ADJ_SELECT = 'id, label, team1_points, team2_points'

  // Try boys table first; fall back to girls table (IDs are stable UUIDs across tables)
  let data: any = null
  let matchData: any[] | null = null
  // team-point adjustments listed after the bouts: deductions, tie-breaker criteria points, corrections
  let adjData: { id: number; label: string; team1_points: number | string; team2_points: number | string }[] | null = null
  let meetGender: 'M' | 'F' = 'M'

  const { data: boysData } = await supabase
    .from('dual_meets')
    .select(MEET_SELECT)
    .eq('id', id)
    .maybeSingle()

  if (boysData) {
    data = boysData
    const { data: md } = await supabase.from('dual_meet_matches').select(MATCH_SELECT).eq('dual_meet_id', id).order('order_index', { ascending: true })
    matchData = md
    const { data: ad } = await supabase.from('dual_meet_deductions').select(ADJ_SELECT).eq('dual_meet_id', id).order('id')
    adjData = ad
  } else {
    const { data: girlsData } = await supabase.from('dual_meets_girls').select(MEET_SELECT).eq('id', id).maybeSingle()
    if (girlsData) {
      data = girlsData
      meetGender = 'F'
      const { data: md } = await supabase.from('dual_meet_matches_girls').select(MATCH_SELECT).eq('dual_meet_id', id).order('order_index', { ascending: true })
      matchData = md
      const { data: ad } = await supabase.from('dual_meet_deductions_girls').select(ADJ_SELECT).eq('dual_meet_id', id).order('id')
      adjData = ad
    }
  }

  // not a wrestled dual: a scheduled dual / tri-quad pairing's match card (Kyle 2026-12-02: the card's address is the
  // dual's result address) — wrestled since → the result; otherwise the card
  if (!data) {
    const card = await resolveCard(id)
    if (!card) notFound()
    if (card.result) redirect(`/meets/${card.result}`)
    return <div className="px-4 py-8"><MatchCardCore id={id} /></div>
  }

  const meet    = { ...(data as unknown as DualMeet), gender: meetGender }
  const matches = (matchData ?? []) as unknown as MatchRow[]

  const team1Name = meet.team1?.display_name ?? 'TBD'
  const team2Name = meet.team2?.display_name ?? 'TBD'
  // the team ranks that stood the day it was wrestled, as the match card writes them (Kyle 2026-12-10: "team seeds should
  // lock at match time as well"): "#21 Kingsway · (#7-South)"
  const dayTeam = await teamRanksOn(meet.gender === 'F' ? 'F' : 'M', meet.season_id, meet.meet_date)
  const team1IsNJ = meet.team1?.is_nj ?? false
  const team2IsNJ = meet.team2?.is_nj ?? false

  const dateStr = new Date(meet.meet_date + 'T12:00:00').toLocaleDateString('en-US', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  })

  // the rankings that stood the day it was wrestled (Kyle 2026-12-10: "lock in that days ranking, not current")
  const dayRanks = await wrestlerStateRanksOn(meet.gender === 'F' ? 'F' : 'M', meet.season_id, meet.meet_date)
  const genderLabel = meet.gender === 'F' ? 'Girls' : 'Boys'

  const winner =
    meet.team1_score !== null && meet.team2_score !== null
      ? meet.team1_score > meet.team2_score ? 'team1'
        : meet.team2_score > meet.team1_score ? 'team2'
        : null
      : null

  // Running team scores per match
  let runA = 0, runB = 0
  const matchRows = matches.map(m => {
    const pts = matchPoints(m)
    runA += pts.a
    runB += pts.b
    return { match: m, scoreA: runA, scoreB: runB }
  })
  // adjustments continue the running score, so the last row equals the final. A set that nets to
  // zero for both teams (a "wrong score" line and its reversal) changes nothing and isn't shown.
  const adjNet = (adjData ?? []).reduce((t, d) => [t[0] + Number(d.team1_points), t[1] + Number(d.team2_points)], [0, 0])
  const adjShown = adjNet[0] === 0 && adjNet[1] === 0 ? [] : (adjData ?? [])
  const adjRows = adjShown.map(d => {
    const a = Number(d.team1_points), b = Number(d.team2_points)
    runA += a
    runB += b
    return { id: d.id, label: adjLabel(d.label), a, b, scoreA: runA, scoreB: runB }
  })

  return (
    <RankHover gender={meet.gender === 'F' ? 'F' : 'M'} asOf={{ date: meet.meet_date, season: meet.season_id }}>
    <div className="max-w-3xl mx-auto px-4 py-8">
      {/* Breadcrumb */}
      <nav className="text-xs text-slate-400 mb-6 flex items-center gap-1.5">
        <Link href="/" className="hover:text-slate-600">Home</Link>
        <span>/</span>
        <span>Dual Meet</span>
      </nav>

      {/* admins only: the meet's date, time, stream, premier label (the panel shows nothing to anyone else) */}
      <MeetEditPanel meetId={id} />

      {(() => {
        const sideOf = (t: 'team1' | 'team2') => {
          const sc = meet[t], name = t === 'team1' ? team1Name : team2Name, isNJ = t === 'team1' ? team1IsNJ : team2IsNJ
          const r = sc ? dayTeam[sc.id] : undefined
          const shown = `${r?.state ? `#${r.state} ` : ''}${name}`
          const nameEl = isNJ && sc
            ? <Link data-rank-ref={`school:${sc.id}`} href={`/${meet.gender === 'F' ? 'girls' : 'boys'}/schools/${sc.id}`} className="block text-sm font-bold leading-tight text-slate-900 hover:underline">{shown}</Link>
            : <span className="block text-sm font-bold leading-tight text-slate-900">{shown}</span>
          return (
            <div className={`flex min-w-0 flex-col items-center text-center ${tight ? 'justify-start self-start sm:justify-center sm:self-center' : 'justify-center'}`}>
              <BigLogo school={sc} position={t === 'team1' ? 'away' : 'home'} />
              {nameEl}
              {r?.section ? <span className="mt-0.5 block text-[11px] font-semibold text-slate-500">#{r.section.rank}-{r.section.name}</span>
                : !isNJ ? <span className="mt-0.5 inline-block rounded-full bg-blue-900 px-1.5 py-0.5 text-[10px] text-white">Non-NJSIAA</span> : null}
            </div>
          )
        }
        const score = (n: number | null, won: boolean) => (
          <p className={`${joined ? 'hidden sm:block ' : ''}text-5xl font-black leading-none tabular-nums sm:text-8xl ${tight ? 'self-start pt-1 sm:self-center sm:pt-0' : ''} ${won ? 'text-slate-900' : 'text-slate-400'}`}>{n ?? '—'}</p>
        )
        return (
          <div className={`${joined ? 'mb-0 sm:mb-8' : 'mb-8'} border border-black bg-slate-100`}>
            {/* the date as the box's header */}
            <p className="bg-slate-900 px-4 py-1.5 text-center text-xs font-semibold uppercase tracking-wide text-white">{dateStr} · {genderLabel}{meet.status !== 'final' ? ` · ${meet.status}` : ''}</p>
            <div className={`grid ${joined ? 'grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-3 px-4 py-5 sm:grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)_auto]' : 'grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)_auto] gap-2 px-3 py-4'} items-center sm:gap-4 sm:px-6 sm:py-4`}>
              {score(meet.team1_score, winner === 'team1')}
              {sideOf('team1')}
              <span className={`text-lg font-light text-slate-400 ${tight ? 'self-start pt-4 sm:self-center sm:pt-0' : ''}`}>vs</span>
              {sideOf('team2')}
              {score(meet.team2_score, winner === 'team2')}
            </div>
            {/* phones: the big scores in a two-cell row, joining the box to the bouts under it */}
            {joined && (
              <div className="grid grid-cols-2 border-t border-black sm:hidden">
                {([[meet.team1_score, winner === 'team1'], [meet.team2_score, winner === 'team2']] as const).map(([n, won], i) => (
                  <p key={i} className={`py-2 text-center text-6xl font-black leading-none tabular-nums ${i === 0 ? 'border-r border-black' : ''} ${won ? 'bg-white text-slate-900' : 'bg-white text-slate-400'}`}>{n ?? '—'}</p>
                ))}
              </div>
            )}
          </div>
        )
      })()}

      {/* Weight-by-weight results */}
      <section>
        {matches.length === 0 ? (
          <div className="border border-black bg-white rounded-none p-8 text-center">
            <p className="text-sm font-medium text-slate-600">No individual results recorded</p>
          </div>
        ) : tight ? (<>
          {/* phones only (Kyle 2026-12-10: "this update should be mobile only"); from sm up, the table as it is */}
          <div className={`border border-black rounded-none sm:hidden ${joined ? 'border-t-0' : ''}`}>
            <table className="w-full text-[12px]">
              <thead>
                <tr className="bg-slate-900 text-white text-[10px] font-bold uppercase tracking-wide">
                  {/* the team-score columns as narrow as their numbers (Kyle 2026-12-10: "squeeze the score before you squeeze name") */}
                  <th className="w-px px-0.5 py-1" aria-label="Team score" />
                  <th className="px-1 py-1 text-right">{team1Name}</th>
                  <th className="w-px px-1 py-1 text-center">Wt</th>
                  <th className="px-1 py-1 text-left">{team2Name}</th>
                  <th className="w-px px-0.5 py-1" aria-label="Team score" />
                </tr>
              </thead>
              <tbody>
                {matchRows.map(({ match: m, scoreA, scoreB }, ri) => {
                  const aWon = !m.is_double_forfeit && m.winner_id === m.wrestler_a_id
                  const bWon = !m.is_double_forfeit && m.winner_id === m.wrestler_b_id
                  const res = [resultType(m), resultScore(m)].filter(Boolean).join(' ')
                  return (
                    <tr key={m.id} className={`border-t border-slate-100 ${ri % 2 === 0 ? 'bg-white' : 'bg-slate-50'}`}>
                      <td className={`w-px px-0.5 py-1 text-right font-bold tabular-nums whitespace-nowrap ${aWon ? 'text-emerald-700' : 'text-slate-400'}`}>{scoreA}</td>
                      <td className="px-1 py-1 text-right align-top">
                        <WrestlerName split won={aWon} rank={m.wrestler_a ? dayRanks[(m.wrestler_a as { id: string }).id] : undefined} side={meet.gender === 'F' ? 'girls' : 'boys'} wrestler={m.wrestler_a as MatchRow['wrestler_a']} label={personLabel(m.wrestler_a as MatchRow['wrestler_a'], m.wrestler_a_name_raw, meet.season_id)} />
                      </td>
                      {/* three lines a bout (Kyle 2026-12-10): the weight centered on the first two (first and last names), the
                          result on the third (the class) */}
                      <td className="px-1 py-1 text-center align-top whitespace-nowrap">
                        <span className="flex h-8 items-center justify-center font-mono text-xs font-semibold tabular-nums text-slate-500">{m.weight_class}</span>
                        <span className="block text-[11px] leading-4 text-slate-600">{res || '—'}</span>
                      </td>
                      <td className="px-1 py-1 text-left align-top">
                        <WrestlerName split won={bWon} rank={m.wrestler_b ? dayRanks[(m.wrestler_b as { id: string }).id] : undefined} side={meet.gender === 'F' ? 'girls' : 'boys'} wrestler={m.wrestler_b as MatchRow['wrestler_b']} label={personLabel(m.wrestler_b as MatchRow['wrestler_b'], m.wrestler_b_name_raw, meet.season_id)} />
                      </td>
                      <td className={`w-px px-0.5 py-1 text-left font-bold tabular-nums whitespace-nowrap ${bWon ? 'text-emerald-700' : 'text-slate-400'}`}>{scoreB}</td>
                    </tr>
                  )
                })}
                {adjRows.map(r => (
                  <tr key={`adj-${r.id}`} className="border-t border-slate-300 bg-amber-50">
                    <td className="px-0.5 py-1 text-right font-bold tabular-nums text-slate-400">{r.scoreA}</td>
                    <td className="px-1 py-1 text-right tabular-nums text-slate-700">{r.a ? fmtAdj(r.a) : ''}</td>
                    <td className="px-1 py-1 text-center text-[11px] text-slate-600">{r.label}</td>
                    <td className="px-1 py-1 text-left tabular-nums text-slate-700">{r.b ? fmtAdj(r.b) : ''}</td>
                    <td className="px-0.5 py-1 text-left font-bold tabular-nums text-slate-400">{r.scoreB}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="hidden border border-black rounded-none overflow-x-auto sm:block">
            <table className="min-w-max w-full text-[13px]">
              <thead>
                <tr className="bg-slate-900 text-white">
                  {/* Away side */}
                  <th className="px-3 py-1 text-right text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    Score
                  </th>
                  <th className="px-3 py-1 text-right text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    {team1Name}
                  </th>
                  <th className="px-3 py-1 text-center text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    Wt
                  </th>
                  {/* Center */}
                  <th className="px-3 py-1 text-center text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    Result
                  </th>
                  <th className="px-3 py-1 text-center text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    Score
                  </th>
                  {/* Home side */}
                  <th className="px-3 py-1 text-center text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    Wt
                  </th>
                  <th className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    {team2Name}
                  </th>
                  <th className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    Score
                  </th>
                </tr>
              </thead>
              <tbody>
                {matchRows.map(({ match: m, scoreA, scoreB }, ri) => {
                  const aWon = !m.is_double_forfeit && m.winner_id === m.wrestler_a_id
                  const bWon = !m.is_double_forfeit && m.winner_id === m.wrestler_b_id
                  const rowBg = ri % 2 === 0 ? 'bg-white' : 'bg-slate-50'
                  return (
                    <tr key={m.id} className={`border-t border-slate-100 ${rowBg}`}>
                      {/* Away running score */}
                      <td className={`px-3 py-1 text-right font-bold tabular-nums whitespace-nowrap ${aWon ? 'text-emerald-700' : 'text-slate-400'}`}>
                        {scoreA}
                      </td>
                      {/* Away wrestler */}
                      {/* the bout's winner in bold (Kyle 2026-12-08: "you need to bolden match winners on the match card") */}
                      <td className="px-3 py-1 text-right whitespace-nowrap">
                        <WrestlerName won={aWon} rank={m.wrestler_a ? dayRanks[(m.wrestler_a as { id: string }).id] : undefined} side={meet.gender === 'F' ? 'girls' : 'boys'} wrestler={m.wrestler_a as MatchRow['wrestler_a']} label={personLabel(m.wrestler_a as MatchRow['wrestler_a'], m.wrestler_a_name_raw, meet.season_id)} />
                      </td>
                      {/* Wt (away side) */}
                      <td className="px-3 py-1 text-center font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                        {m.weight_class}
                      </td>
                      {/* Result type */}
                      <td className="px-3 py-1 text-center text-slate-600 whitespace-nowrap">
                        {resultType(m)}
                      </td>
                      {/* Match score detail */}
                      <td className="px-3 py-1 text-center font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {resultScore(m) || '—'}
                      </td>
                      {/* Wt (home side) */}
                      <td className="px-3 py-1 text-center font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                        {m.weight_class}
                      </td>
                      {/* Home wrestler */}
                      <td className="px-3 py-1 text-left whitespace-nowrap">
                        <WrestlerName won={bWon} rank={m.wrestler_b ? dayRanks[(m.wrestler_b as { id: string }).id] : undefined} side={meet.gender === 'F' ? 'girls' : 'boys'} wrestler={m.wrestler_b as MatchRow['wrestler_b']} label={personLabel(m.wrestler_b as MatchRow['wrestler_b'], m.wrestler_b_name_raw, meet.season_id)} />
                      </td>
                      {/* Home running score */}
                      <td className={`px-3 py-1 text-left font-bold tabular-nums whitespace-nowrap ${bWon ? 'text-emerald-700' : 'text-slate-400'}`}>
                        {scoreB}
                      </td>
                    </tr>
                  )
                })}
                {adjRows.map(r => (
                  <tr key={`adj-${r.id}`} className="border-t border-slate-300 bg-amber-50">
                    <td className="px-3 py-1 text-right font-bold tabular-nums whitespace-nowrap text-slate-400">{r.scoreA}</td>
                    <td className="px-3 py-1 text-right tabular-nums whitespace-nowrap text-slate-700">{r.a ? fmtAdj(r.a) : ''}</td>
                    <td colSpan={4} className="px-3 py-1 text-center text-slate-600 whitespace-nowrap">{r.label}</td>
                    <td className="px-3 py-1 text-left tabular-nums whitespace-nowrap text-slate-700">{r.b ? fmtAdj(r.b) : ''}</td>
                    <td className="px-3 py-1 text-left font-bold tabular-nums whitespace-nowrap text-slate-400">{r.scoreB}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>) : (
          <div className="border border-black rounded-none overflow-x-auto">
            <table className="min-w-max w-full text-[13px]">
              <thead>
                <tr className="bg-slate-900 text-white">
                  {/* Away side */}
                  <th className="px-3 py-1 text-right text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    Score
                  </th>
                  <th className="px-3 py-1 text-right text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    {team1Name}
                  </th>
                  <th className="px-3 py-1 text-center text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    Wt
                  </th>
                  {/* Center */}
                  <th className="px-3 py-1 text-center text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    Result
                  </th>
                  <th className="px-3 py-1 text-center text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    Score
                  </th>
                  {/* Home side */}
                  <th className="px-3 py-1 text-center text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    Wt
                  </th>
                  <th className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    {team2Name}
                  </th>
                  <th className="px-3 py-1 text-left text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    Score
                  </th>
                </tr>
              </thead>
              <tbody>
                {matchRows.map(({ match: m, scoreA, scoreB }, ri) => {
                  const aWon = !m.is_double_forfeit && m.winner_id === m.wrestler_a_id
                  const bWon = !m.is_double_forfeit && m.winner_id === m.wrestler_b_id
                  const rowBg = ri % 2 === 0 ? 'bg-white' : 'bg-slate-50'
                  return (
                    <tr key={m.id} className={`border-t border-slate-100 ${rowBg}`}>
                      {/* Away running score */}
                      <td className={`px-3 py-1 text-right font-bold tabular-nums whitespace-nowrap ${aWon ? 'text-emerald-700' : 'text-slate-400'}`}>
                        {scoreA}
                      </td>
                      {/* Away wrestler */}
                      {/* the bout's winner in bold (Kyle 2026-12-08: "you need to bolden match winners on the match card") */}
                      <td className="px-3 py-1 text-right whitespace-nowrap">
                        <WrestlerName won={aWon} rank={m.wrestler_a ? dayRanks[(m.wrestler_a as { id: string }).id] : undefined} side={meet.gender === 'F' ? 'girls' : 'boys'} wrestler={m.wrestler_a as MatchRow['wrestler_a']} label={personLabel(m.wrestler_a as MatchRow['wrestler_a'], m.wrestler_a_name_raw, meet.season_id)} />
                      </td>
                      {/* Wt (away side) */}
                      <td className="px-3 py-1 text-center font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                        {m.weight_class}
                      </td>
                      {/* Result type */}
                      <td className="px-3 py-1 text-center text-slate-600 whitespace-nowrap">
                        {resultType(m)}
                      </td>
                      {/* Match score detail */}
                      <td className="px-3 py-1 text-center font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
                        {resultScore(m) || '—'}
                      </td>
                      {/* Wt (home side) */}
                      <td className="px-3 py-1 text-center font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
                        {m.weight_class}
                      </td>
                      {/* Home wrestler */}
                      <td className="px-3 py-1 text-left whitespace-nowrap">
                        <WrestlerName won={bWon} rank={m.wrestler_b ? dayRanks[(m.wrestler_b as { id: string }).id] : undefined} side={meet.gender === 'F' ? 'girls' : 'boys'} wrestler={m.wrestler_b as MatchRow['wrestler_b']} label={personLabel(m.wrestler_b as MatchRow['wrestler_b'], m.wrestler_b_name_raw, meet.season_id)} />
                      </td>
                      {/* Home running score */}
                      <td className={`px-3 py-1 text-left font-bold tabular-nums whitespace-nowrap ${bWon ? 'text-emerald-700' : 'text-slate-400'}`}>
                        {scoreB}
                      </td>
                    </tr>
                  )
                })}
                {adjRows.map(r => (
                  <tr key={`adj-${r.id}`} className="border-t border-slate-300 bg-amber-50">
                    <td className="px-3 py-1 text-right font-bold tabular-nums whitespace-nowrap text-slate-400">{r.scoreA}</td>
                    <td className="px-3 py-1 text-right tabular-nums whitespace-nowrap text-slate-700">{r.a ? fmtAdj(r.a) : ''}</td>
                    <td colSpan={4} className="px-3 py-1 text-center text-slate-600 whitespace-nowrap">{r.label}</td>
                    <td className="px-3 py-1 text-left tabular-nums whitespace-nowrap text-slate-700">{r.b ? fmtAdj(r.b) : ''}</td>
                    <td className="px-3 py-1 text-left font-bold tabular-nums whitespace-nowrap text-slate-400">{r.scoreB}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
    </RankHover>
  )
}

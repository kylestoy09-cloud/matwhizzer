import { NextRequest, NextResponse } from 'next/server'
import { h2hEligibility } from '@/lib/h2hEligible'
import { getSeasons, getHistorySeasons } from '@/lib/seasons-server'
import { liveSeasonId, seasonLabel } from '@/lib/seasons'
import { gradeAbbr } from '@/lib/personName'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { PUBLIC_CDN_HEADERS } from '@/lib/supabase/public-cached'
import { project, V1_PARAMS, NO_FINISHES, type Finishes } from '@/lib/projection'
import { activeProjectionSettings } from '@/lib/projectionTrack'
import { STRENGTH_START, STRENGTH_PER_WRR } from '@/lib/strengthRating'
import { weightGroup } from '@/lib/weightGroups'

export const dynamic = 'force-dynamic'

export type DirectMatch = {
  date: string
  event: string
  eventType: 'dual' | 'tournament' | 'postseason'
  winner: 'a' | 'b'
  resultType: string | null
  detail: string | null
  weightClass: string | null
}

export type MatchDetail = {
  date: string
  event: string
  won: boolean
  resultType: string | null
  detail: string | null
  fallTimeSecs: number | null
  myScore: number | null
  oppScore: number | null
}

export type OpponentRecord = {
  opponent: { id: string; first_name: string; last_name: string; school_name: string | null; grade?: string | null }
  aWins: number
  aLosses: number
  bWins: number
  bLosses: number
  aMatches: MatchDetail[]
  bMatches: MatchDetail[]
}

export type PredictionResult = {
  favoredWrestler: 'a' | 'b' | 'even'
  outcomeLabel: string
  score: number
  hammerA: number | null
  hammerB: number | null
  componentHammer: number
  componentCommonOpp: number | null
  componentH2H: number | null
  weights: { hammer: number; commonOpp: number; h2h: number }
  /** the three likeliest outcomes, when the active projection version uses outcome odds */
  odds?: { winner: 'a' | 'b'; kind: string; pct: number }[]
}

export type H2HResponse = {
  // grade: this season's ("Sr"), shown after the name (Kyle 2026-12-09)
  wrestlerA: { id: string; first_name: string; last_name: string; grade?: string | null }
  wrestlerB: { id: string; first_name: string; last_name: string; grade?: string | null }
  directMatches: DirectMatch[]
  commonOpponents: OpponentRecord[]
  prediction: PredictionResult
}

// ── Prediction helpers ────────────────────────────────────────────────────────

function rankToScore(rank: number): number {
  if (rank <= 12) return 42 - 2 * rank          // 40 … 18
  if (rank <= 16) return 4 * (17 - rank)         // 16, 12, 8, 4
  if (rank <= 20) return -4 * (rank - 16)        // -4, -8, -12, -16
  return -2 * rank + 24                           // -18 … -40
}

function getMatchOutcomeScore(
  resultType: string | null,
  fallTimeSecs: number | null,
  myScore: number | null,
  oppScore: number | null,
  won: boolean,
): number | null {
  const rt = (resultType ?? '').toUpperCase()
  let rank: number
  if (rt === 'FALL') {
    const s = fallTimeSecs ?? 360
    const base = s < 60 ? 1 : s < 120 ? 3 : s < 180 ? 5 : s < 240 ? 7 : s < 300 ? 9 : 11
    rank = won ? base : 33 - base
  } else if (rt === 'TF' || rt === 'TF-1.5' || rt === 'TF-2') {
    const s = fallTimeSecs ?? 300
    const base = s < 60 ? 2 : s < 120 ? 4 : s < 180 ? 6 : s < 240 ? 8 : s < 300 ? 10 : 12
    rank = won ? base : 33 - base
  } else if (rt === 'MD') {
    rank = won ? 13 : 20
  } else if (rt === 'DEC') {
    const margin = Math.abs((myScore ?? 0) - (oppScore ?? 0))
    rank = won ? (margin >= 4 ? 14 : 15) : (margin >= 4 ? 19 : 18)
  } else if (rt === 'SV-1' || rt === 'UTB') {
    rank = won ? 16 : 17
  } else {
    return null
  }
  return rankToScore(rank)
}

function fmtDetail(resultType: string | null, winnerScore: number | null, loserScore: number | null, fallTimeSecs: number | null): string | null {
  if (!resultType) return null
  const rt = resultType.toUpperCase()
  if (rt === 'FALL' || rt === 'TF') {
    if (fallTimeSecs != null) {
      const m = Math.floor(fallTimeSecs / 60)
      const s = String(fallTimeSecs % 60).padStart(2, '0')
      const score = winnerScore != null && loserScore != null ? ` (${winnerScore}-${loserScore})` : ''
      return `${m}:${s}${score}`
    }
  }
  if (winnerScore != null && loserScore != null) return `${winnerScore}-${loserScore}`
  return null
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const idA = searchParams.get('a')
  const idB = searchParams.get('b')
  const excludeMeet = searchParams.get('exclude_meet') // exclude current meet from history
  const gender: 'M' | 'F' = searchParams.get('gender') === 'F' ? 'F' : 'M'
  const dualMatchesTable = gender === 'F' ? 'dual_meet_matches_girls' : 'dual_meet_matches'
  const dualMeetsTable   = gender === 'F' ? 'dual_meets_girls'        : 'dual_meets'
  if (!idA || !idB) return NextResponse.json({ error: 'Missing wrestler ids' }, { status: 400 })

  // Load test 2026-11-30 (season readiness): one lookup was 27 database calls in ~12 rounds one after another, ~1 s alone
  // and ~20 lookups/s at most. Everything that depends only on the two ids now starts at once; the season lists are
  // read once (they were read three times).
  const db = createSupabaseAdmin()
  const [seasons, historySeasons, { data: names }] = await Promise.all([
    getSeasons(), getHistorySeasons(gender === 'F' ? 'F' : 'M'),
    db.from('wrestlers').select('id, first_name, last_name, is_oos, graduation_year').in('id', [idA, idB]),
  ])
  const seasonById = new Map(seasons.map(x => [x.id, x]))
  const hammerSeasonLabel = seasonLabel(seasons, liveSeasonId(seasons, gender) ?? 0)
  // Playoff History seasons count only once switched on (they're left out of getSeasons until then)
  const shownSeasons = new Set([...seasonById.keys(), ...historySeasons.filter(h => h.public).map(h => h.id)])
  // the projection's inputs, started now and used at the end
  // (Promise.resolve runs a query now: the query builders wait until they're awaited)
  const hammerP = Promise.resolve(db.from('wrestler_hammer_scores').select('wrestler_id, hammer_score').in('wrestler_id', [idA, idB]).eq('season', hammerSeasonLabel ?? ''))
  const settingsP = activeProjectionSettings(db, gender)
  const logP = hammerSeasonLabel ? Promise.resolve(db.from('wrestler_match_score_log').select('wrestler_id, outcome_rank')
    .in('wrestler_id', [idA, idB]).eq('season', hammerSeasonLabel).gte('match_date', `${hammerSeasonLabel.slice(0, 4)}-08-01`)) : null
  const strengthP = hammerSeasonLabel ? Promise.resolve(db.from('wrestler_strength').select('wrestler_id, strength').in('wrestler_id', [idA, idB]).eq('season', hammerSeasonLabel)) : null

  const nameMap = new Map((names ?? []).map(w => [w.id as string, w as { id: string; first_name: string; last_name: string; is_oos: boolean }]))
  // the Head to Head page (tool=1): both wrestlers must be able to wrestle this season (Kyle 2026-12-08; src/lib/h2hEligible.ts).
  // Match cards, school pages and follow cards ask for past duals' bouts too, so only the tool is held to it.
  if (searchParams.get('tool') === '1') {
    const ok = await h2hEligibility(gender)
    const out = (names ?? []).filter(w => w.is_oos || !ok(w.id as string, w.graduation_year as number | null))
    if (out.length) return NextResponse.json({ error: `${out.map(w => `${w.first_name} ${w.last_name}`).join(' and ')} ${out.length === 1 ? "isn't" : "aren't"} wrestling this season — Head to Head is for this season's wrestlers`, inactive: out.map(w => w.id) }, { status: 400 })
  }
  const wrestlerA = nameMap.get(idA)
  const wrestlerB = nameMap.get(idB)
  if (!wrestlerA || !wrestlerB) return NextResponse.json({ error: 'Wrestler not found' }, { status: 404 })
  if (wrestlerA.is_oos || wrestlerB.is_oos) {
    return NextResponse.json({ error: 'H2H is only available between NJSIAA wrestlers' }, { status: 400 })
  }

  // ── Per-wrestler match history ────────────────────────────────────────────
  // Keyed by wrestler_id → array of { opponentId, date, event, won, resultType, detail }
  type MatchEntry = {
    opponentId: string
    date: string
    event: string
    eventType: 'dual' | 'tournament' | 'postseason'
    won: boolean
    resultType: string | null
    detail: string | null
    weightClass: string | null
    fallTimeSecs: number | null
    myScore: number | null
    oppScore: number | null
  }

  const historyA: MatchEntry[] = []
  const historyB: MatchEntry[] = []
  // duals, in-season tournaments and the postseason, all three at once
  let dualsP!: Promise<MatchEntry[][]>, boutsP!: Promise<MatchEntry[][]>, postP!: Promise<MatchEntry[][]>

  // ── 1. Dual meet matches ──────────────────────────────────────────────────
  {
    // Fetch all dual_meet_matches for either wrestler
    const fetchDuals = async (wId: string) => {
      const asSide = async (side: 'a' | 'b') => {
        const col = side === 'a' ? 'wrestler_a_id' : 'wrestler_b_id'
        const oppCol = side === 'a' ? 'wrestler_b_id' : 'wrestler_a_id'
        const baseQ = db
          .from(dualMatchesTable)
          .select(`id, wrestler_a_id, wrestler_b_id, winner_id, result_type, winner_score, loser_score, fall_time_seconds, weight_class, dual_meet_id, ${dualMeetsTable}(meet_date)`)
          .eq(col, wId)
          .not(oppCol, 'is', null)
        const { data } = excludeMeet
          ? await baseQ.neq('dual_meet_id', excludeMeet)
          : await baseQ
        return (data ?? []).map((m: any) => {
          const won = m.winner_id === wId
          return {
            opponentId: m[oppCol] as string,
            date: (m[dualMeetsTable] as any)?.meet_date ?? '',
            event: 'Dual Meet',
            eventType: 'dual' as const,
            won,
            resultType: m.result_type as string | null,
            detail: fmtDetail(m.result_type, won ? m.winner_score : m.loser_score, won ? m.loser_score : m.winner_score, m.fall_time_seconds),
            weightClass: m.weight_class as string | null,
            fallTimeSecs: m.fall_time_seconds as number | null,
            myScore: (won ? m.winner_score : m.loser_score) as number | null,
            oppScore: (won ? m.loser_score : m.winner_score) as number | null,
          }
        })
      }
      return (await Promise.all([asSide('a'), asSide('b')])).flat()
    }

    dualsP = Promise.all([fetchDuals(idA), fetchDuals(idB)])
  }

  // ── 2. In-season tournament bouts ─────────────────────────────────────────
  {
    const fetchBouts = async (wId: string) => {
      const asSide = async (side: 1 | 2) => {
        const col = side === 1 ? 'wrestler1_id' : 'wrestler2_id'
        const oppCol = side === 1 ? 'wrestler2_id' : 'wrestler1_id'
        const boutTable = gender === 'F' ? 'tournament_bouts_girls' : 'tournament_bouts'
        const tournAlias = gender === 'F'
          ? 'tourn:in_season_tournaments_girls(name, start_date)'
          : 'tourn:in_season_tournaments(name, start_date)'
        const { data } = await db
          .from(boutTable)
          .select(`id, wrestler1_id, wrestler2_id, winner, result_type, winner_score, loser_score, fall_time_seconds, weight_class, ${tournAlias}`)
          .eq(col, wId)
          .not(oppCol, 'is', null)
        return (data ?? []).map((b: any) => {
          const won = b.winner === side
          return {
            opponentId: b[oppCol] as string,
            date: (b.tourn as any)?.start_date ?? '',
            event: (b.tourn as any)?.name ?? 'Tournament',
            eventType: 'tournament' as const,
            won,
            resultType: b.result_type as string | null,
            detail: fmtDetail(b.result_type, won ? b.winner_score : b.loser_score, won ? b.loser_score : b.winner_score, b.fall_time_seconds),
            weightClass: b.weight_class as string | null,
            fallTimeSecs: b.fall_time_seconds as number | null,
            myScore: (won ? b.winner_score : b.loser_score) as number | null,
            oppScore: (won ? b.loser_score : b.winner_score) as number | null,
          }
        })
      }
      return (await Promise.all([asSide(1), asSide(2)])).flat()
    }

    boutsP = Promise.all([fetchBouts(idA), fetchBouts(idB)])
  }

  // ── 3. Postseason bracket matches ─────────────────────────────────────────
  {
    const fetchPostseason = async (wId: string) => {
      // Get all entry IDs for this wrestler
      let { data: entries } = await db
        .from('tournament_entries')
        .select('id, tournament_id, tournaments(tournament_type, season_id, district_id, region_id)')
        .eq('wrestler_id', wId)

      entries = (entries ?? []).filter(e => { const t = e.tournaments as unknown as { season_id?: number } | null; return t?.season_id == null || shownSeasons.has(t.season_id) })
      if (!entries?.length) return []

      const entryIds = entries.map(e => e.id as string)
      const entryToTournament = new Map(entries.map(e => [e.id as string, e.tournaments as any]))

      const results: MatchEntry[] = []
      const CHUNK = 50

      for (let i = 0; i < entryIds.length; i += CHUNK) {
        const chunk = entryIds.slice(i, i + CHUNK)
        const [{ data: wMatches }, { data: lMatches }] = await Promise.all([
          db.from('matches').select('id, winner_entry_id, loser_entry_id, round, win_type, winner_score, loser_score, fall_time_seconds')
            .in('winner_entry_id', chunk).eq('validated', true),
          db.from('matches').select('id, winner_entry_id, loser_entry_id, round, win_type, winner_score, loser_score, fall_time_seconds')
            .in('loser_entry_id', chunk).eq('validated', true),
        ])

        for (const m of [...(wMatches ?? []), ...(lMatches ?? [])]) {
          const won = entryIds.includes(m.winner_entry_id as string)
          const myEntryId = won ? m.winner_entry_id : m.loser_entry_id
          const oppEntryId = won ? m.loser_entry_id : m.winner_entry_id
          if (!oppEntryId) continue

          const t = entryToTournament.get(myEntryId as string)
          const tType = t?.tournament_type ?? 'postseason'
          const seasonId = t?.season_id
          const seasonRow = seasonId != null ? seasonById.get(seasonId) : undefined
          const season = seasonRow?.label ?? String(seasonId ?? '')
          const round =
            tType === 'boys_state' || tType === 'girls_state'   ? 'State'
          : tType === 'regions'    || tType === 'girls_regions' ? 'Regions'
          : tType === 'districts'                               ? 'Districts'
          : null
          const eventLabel = round ? `${season} ${round}` : 'Postseason'
          // Postseason bouts carry no date; approximate from the season so history sorts chronologically.
          const postseasonDate = seasonRow
            ? `${seasonRow.end_year}-${round === 'State' ? '03-13' : round === 'Regions' ? '03-06' : '02-27'}`
            : '1900-01-01'

          const rt = m.win_type as string | null
          results.push({
            opponentId: oppEntryId as string, // entry ID, resolved below
            date: postseasonDate,
            event: eventLabel,
            eventType: 'postseason',
            won,
            resultType: rt,
            detail: fmtDetail(rt, won ? m.winner_score : m.loser_score, won ? m.loser_score : m.winner_score, m.fall_time_seconds),
            weightClass: null,
            fallTimeSecs: m.fall_time_seconds as number | null,
            myScore: (won ? m.winner_score : m.loser_score) as number | null,
            oppScore: (won ? m.loser_score : m.winner_score) as number | null,
          })
        }
      }

      // Resolve entry IDs → wrestler IDs
      const oppEntryIds = [...new Set(results.map(r => r.opponentId))]
      const { data: oppEntries } = await db
        .from('tournament_entries')
        .select('id, wrestler_id')
        .in('id', oppEntryIds)
      const entryToWrestler = new Map((oppEntries ?? []).map(e => [e.id as string, e.wrestler_id as string]))
      for (const r of results) {
        r.opponentId = entryToWrestler.get(r.opponentId) ?? r.opponentId
      }

      return results
    }

    postP = Promise.all([fetchPostseason(idA), fetchPostseason(idB)])
  }
  for (const [a, b] of await Promise.all([dualsP, boutsP, postP])) { historyA.push(...a); historyB.push(...b) }

  // ── Direct matchups ───────────────────────────────────────────────────────
  const directMatches: DirectMatch[] = []
  for (const m of historyA) {
    if (m.opponentId === idB) {
      directMatches.push({
        date: m.date,
        event: m.event,
        eventType: m.eventType,
        winner: m.won ? 'a' : 'b',
        resultType: m.resultType,
        detail: m.detail,
        weightClass: m.weightClass,
      })
    }
  }
  directMatches.sort((a, b) => a.date.localeCompare(b.date))

  // ── Common opponents ──────────────────────────────────────────────────────
  const oppsA = new Set(historyA.filter(m => m.opponentId !== idB).map(m => m.opponentId))
  const oppsB = new Set(historyB.filter(m => m.opponentId !== idA).map(m => m.opponentId))
  const commonIds = [...oppsA].filter(id => oppsB.has(id))

  // Fetch names for all common opponents
  // wrestlers table has no FK to schools; get school via tournament_entries → schools
  const oppNames = new Map<string, { id: string; first_name: string; last_name: string; school_name: string | null; grade: string | null }>()
  for (let i = 0; i < commonIds.length; i += 100) {
    const chunk = commonIds.slice(i, i + 100)
    // Step 1: wrestler names
    const [{ data: wData }, { data: eData }] = await Promise.all([
      db.from('wrestlers').select('id, first_name, last_name, graduation_year').in('id', chunk),
      db.from('tournament_entries').select('wrestler_id, schools(display_name)').in('wrestler_id', chunk),
    ])
    for (const w of (wData ?? [])) {
      oppNames.set(w.id as string, {
        id: w.id as string,
        first_name: w.first_name as string,
        last_name: w.last_name as string,
        school_name: null,
        grade: gradeAbbr(w.graduation_year as number | null, liveSeasonId(seasons, gender)),
      })
    }
    // Step 2: school name via tournament_entries (use first match found per wrestler)
    for (const e of (eData ?? [])) {
      const wId = e.wrestler_id as string
      const existing = oppNames.get(wId)
      if (existing && existing.school_name === null) {
        existing.school_name = (e as any).schools?.display_name ?? null
      }
    }
  }

  const commonOpponents: OpponentRecord[] = commonIds
    .map(oppId => {
      const opp = oppNames.get(oppId)
      if (!opp) return null
      const aMs = historyA.filter(m => m.opponentId === oppId)
      const bMs = historyB.filter(m => m.opponentId === oppId)
      return {
        opponent: opp,
        aWins:   aMs.filter(m => m.won).length,
        aLosses: aMs.filter(m => !m.won).length,
        bWins:   bMs.filter(m => m.won).length,
        bLosses: bMs.filter(m => !m.won).length,
        aMatches: aMs.sort((a, b) => a.date.localeCompare(b.date)).map(m => ({ date: m.date, event: m.event, won: m.won, resultType: m.resultType, detail: m.detail, fallTimeSecs: m.fallTimeSecs, myScore: m.myScore, oppScore: m.oppScore })),
        bMatches: bMs.sort((a, b) => a.date.localeCompare(b.date)).map(m => ({ date: m.date, event: m.event, won: m.won, resultType: m.resultType, detail: m.detail, fallTimeSecs: m.fallTimeSecs, myScore: m.myScore, oppScore: m.oppScore })),
      }
    })
    .filter(Boolean) as OpponentRecord[]

  // Sort common opponents: most total matches first, then alphabetically
  commonOpponents.sort((a, b) => {
    const totalA = a.aMatches.length + a.bMatches.length
    const totalB = b.aMatches.length + b.bMatches.length
    if (totalB !== totalA) return totalB - totalA
    return a.opponent.last_name.localeCompare(b.opponent.last_name)
  })

  // ── Prediction ────────────────────────────────────────────────────────────
  const { data: hammerRows } = await hammerP

  const hammerMap = new Map((hammerRows ?? []).map(h => [h.wrestler_id as string, h.hammer_score as number]))
  const hammerA = hammerMap.get(idA) ?? null
  const hammerB = hammerMap.get(idB) ?? null


  // Common opponent component (avg of A_score - B_score per opponent)
  let componentCommonOpp: number | null = null
  {
    let totalDiff = 0; let count = 0
    for (const opp of commonOpponents) {
      const scoresA = opp.aMatches
        .map(m => getMatchOutcomeScore(m.resultType, m.fallTimeSecs, m.myScore, m.oppScore, m.won))
        .filter((s): s is number => s !== null)
      const scoresB = opp.bMatches
        .map(m => getMatchOutcomeScore(m.resultType, m.fallTimeSecs, m.myScore, m.oppScore, m.won))
        .filter((s): s is number => s !== null)
      if (!scoresA.length || !scoresB.length) continue
      const avgA = scoresA.reduce((a, b) => a + b, 0) / scoresA.length
      const avgB = scoresB.reduce((a, b) => a + b, 0) / scoresB.length
      totalDiff += avgA - avgB
      count++
    }
    if (count > 0) componentCommonOpp = totalDiff / count
  }

  // H2H component (avg outcome score from A's perspective)
  let componentH2H: number | null = null
  {
    const h2hScores = historyA
      .filter(m => m.opponentId === idB)
      .map(m => getMatchOutcomeScore(m.resultType, m.fallTimeSecs, m.myScore, m.oppScore, m.won))
      .filter((s): s is number => s !== null)
    if (h2hScores.length > 0) {
      componentH2H = h2hScores.reduce((a, b) => a + b, 0) / h2hScores.length
    }
  }

  // The blend, the ladder and the finish levers come from the active projection settings (src/lib/projection.ts,
  // Projection Accuracy) — the same function the tracker grades (match_projections)
  const settings = await settingsP
  const params = settings?.params ?? V1_PARAMS
  const levers = params.finishStyle.on || params.bonusCap.on || params.hardToPin.on || params.fromRecord.on || params.odds.on
  const finishes = new Map<string, Finishes>()
  if (levers && hammerSeasonLabel) {
    const { data: logRows } = await logP!
    for (const r of logRows ?? []) {
      const f = finishes.get(r.wrestler_id) ?? { ...NO_FINISHES }
      const k = r.outcome_rank as number
      if (k <= 16) { f.wins++; if (k <= 12) { if (k % 2) f.pins++; else f.techs++ } else if (k === 13) f.majors++ }
      else { f.losses++; const wr = 33 - k; if (wr <= 12) { if (wr % 2) f.pinned++; else f.teched++ } }
      finishes.set(r.wrestler_id, f)
    }
  }
  // strength ratings (src/lib/strengthRating.ts), when the active version blends them in
  const strengths = new Map<string, number>()
  if (params.strength.on && hammerSeasonLabel) {
    const { data: sr } = await strengthP!
    for (const r of sr ?? []) strengths.set(r.wrestler_id as string, Number(r.strength))
  }
  // a dead-even projection goes to someone (Kyle 2026-11-20): ?edge=a|b (the match card sends the home side), else at a
  // tournament ?seedA / ?seedB → the lower seed (the bigger number; unseeded counts lowest), else the second wrestler
  const edgeParam = searchParams.get('edge')
  const seedOf = (v: string | null) => (v && /^\d+$/.test(v) ? Number(v) : null)
  const sA = seedOf(searchParams.get('seedA')), sB = seedOf(searchParams.get('seedB'))
  const edge: 'a' | 'b' = edgeParam === 'a' || edgeParam === 'b' ? edgeParam
    : (sA != null || sB != null) ? ((sA ?? 999) > (sB ?? 999) ? 'a' : 'b')
    : 'b'
  // no strength yet this season (no bouts, or before the first rebuild): where the strength rating starts anyone —
  // 1500 + 8 × their WRR (src/lib/strengthRating.ts) — so the projection always has both
  const strengthOf = (id: string, wrr: number | null) => strengths.get(id) ?? (wrr != null ? STRENGTH_START + STRENGTH_PER_WRR * wrr : null)
  // the bout's weight (?weight=, the match card sends it) → its weight group, for a version that uses weight groups
  const wParam = parseInt(searchParams.get('weight') ?? '', 10)
  const proj = project({ edge, weightGroup: weightGroup(gender, Number.isFinite(wParam) ? wParam : null), wrrA: hammerA, wrrB: hammerB, common: componentCommonOpp, meetings: componentH2H,
    finA: finishes.get(idA) ?? NO_FINISHES, finB: finishes.get(idB) ?? NO_FINISHES,
    strA: strengthOf(idA, hammerA), strB: strengthOf(idB, hammerB) }, params)
  const componentHammer = proj.componentWrr
  const weights = proj.weights
  const rawScore = proj.score
  const favoredWrestler = proj.winner
  const outcomeLabel = proj.label
  // with outcome odds on (a saved version), the three likeliest outcomes and their chances
  const odds = proj.odds

  const prediction: PredictionResult = {
    favoredWrestler,
    outcomeLabel,
    score: rawScore,
    hammerA,
    hammerB,
    componentHammer,
    componentCommonOpp,
    componentH2H,
    weights,
    ...(odds ? { odds } : {}),
  }

  return NextResponse.json({
    wrestlerA: { ...wrestlerA, grade: gradeAbbr((wrestlerA as { graduation_year?: number | null }).graduation_year, liveSeasonId(seasons, gender)) },
    wrestlerB: { ...wrestlerB, grade: gradeAbbr((wrestlerB as { graduation_year?: number | null }).graduation_year, liveSeasonId(seasons, gender)) },
    directMatches,
    commonOpponents,
    prediction,
  } satisfies H2HResponse, { headers: PUBLIC_CDN_HEADERS })
}

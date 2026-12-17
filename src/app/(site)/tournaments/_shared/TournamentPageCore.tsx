/* eslint-disable @typescript-eslint/no-explicit-any -- moved as-is from the old page.tsx */
// One tournament's page (moved here from /tournaments/[id]/page.tsx on 2026-11-28 so the Aesthetic Tool's mock can show
// it with new parts switched on, as with the school and wrestler pages). The live page renders it with no preview.
import { supabase } from '@/lib/supabase/public-cached'
import Link from 'next/link'
import { fullBracket } from '@/lib/boutBracket'
import { notFound } from 'next/navigation'
import { TournamentPageClient } from '../[id]/TournamentPageClient'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { memorialTable, rootOf } from '@/lib/tournamentMemorials'
import { SchoolLogoBadge } from '@/components/SchoolLogoBadge'
import { RegionQualifierTable } from '@/components/site/RegionQualifierTable'
import { loadTournamentEntrants, type TournamentEntrants } from '@/lib/tournamentEntrants'
import { personLabel, seasonIdFromLabel } from '@/lib/personName'


// ── Color helpers (duplicated from SchoolHeader to avoid cross-import) ─────────
function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return null
  const n = parseInt(clean, 16)
  if (isNaN(n)) return null
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]
}
function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex)
  if (!rgb) return 0
  const [r, g, b] = rgb.map(c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4) })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hex1); const l2 = relativeLuminance(hex2)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}
function pickTextColor(bg: string, candidates: (string | null | undefined)[]): string {
  const valid = candidates.filter((c): c is string => !!c && c.toLowerCase() !== bg.toLowerCase())
  let best = { color: '#FFFFFF', ratio: 0 }
  for (const c of valid) { const r = contrastRatio(bg, c); if (r > best.ratio) best = { color: c, ratio: r } }
  if (best.ratio >= 4.5) return best.color
  return contrastRatio(bg, '#FFFFFF') >= contrastRatio(bg, '#000000') ? '#FFFFFF' : '#000000'
}

// preview.memorial (Kyle 2026-11-28, mock first): the memorial section — "In memory of …", the photo and write-up — shown
// only when the tournament is marked a memorial AND has something to show; with nothing entered the page stays the
// standard format
// preview.entrants (Kyle 2026-12-02 season turnover, mock first): the teams coming and last season's region qualifiers on them
// preview.qualifiersTop (Kyle 2026-12-13, mock first): once the tournament has bouts, last season's region qualifiers who
// actually wrestled in it are listed at the top (under the banner), at the weight they wrestled; the "potential" list goes
// a tournament copied team by team (source_format school_tracking) shows the leaders, then its matches by team or by
// weight: no bracket, podium or school picker (Kyle, live 2026-12-14)
export type TournamentPreview = { memorial?: boolean; entrants?: boolean; qualifiersTop?: boolean }

export async function TournamentPageCore({ id, preview }: { id: string; preview?: TournamentPreview }) {
  // edit links only for admins (fans have accounts too): worked out in the browser (src/components/useIsAdmin.ts), so the
  // page itself is the same for everyone and Vercel's network can keep it (season-readiness review 2026-11-30)

  const BOUT_SELECT = `
    id, weight_class, round, winner,
    result_type, result_detail, fall_time_seconds, result_time_estimated,
    winner_score, loser_score,
    wrestler1_id, wrestler1_name_raw, wrestler2_id, wrestler2_name_raw,
    w1:wrestlers!wrestler1_id(first_name, last_name, graduation_year),
    w2:wrestlers!wrestler2_id(first_name, last_name, graduation_year),
    wrestler1_school:schools!wrestler1_school_id(id, display_name, is_nj, logo_url, header_background),
    wrestler2_school:schools!wrestler2_school_id(id, display_name, is_nj, logo_url, header_background)
  `
  const TOURN_SELECT = 'id, name, season, start_date, end_date, location, source_format, tournament_type, podium_depth, is_oos'
  const PAGE = 1000

  // Try boys table first; fall back to girls table. IDs are globally unique UUIDs.
  const [{ data: boysTournBase }, { data: girlsTournBase }] = await Promise.all([
    supabase.from('in_season_tournaments').select(TOURN_SELECT).eq('id', id).maybeSingle(),
    supabase.from('in_season_tournaments_girls').select(TOURN_SELECT).eq('id', id).maybeSingle(),
  ])
  const isGirls  = !boysTournBase && !!girlsTournBase
  const boutTable  = isGirls ? 'tournament_bouts_girls'     : 'tournament_bouts'
  const istTable   = isGirls ? 'in_season_tournaments_girls' : 'in_season_tournaments'
  const tournBase  = boysTournBase ?? girlsTournBase
  // the page's stream link (20261118_meet_stream_and_details.sql) — read apart, so the page works before the column exists
  let streamUrl: string | null = null
  if (tournBase) {
    const { data: st, error: stErr } = await supabase.from(istTable).select('stream_url').eq('id', id).maybeSingle()
    if (!stErr) streamUrl = (st as { stream_url: string | null } | null)?.stream_url ?? null
  }

  // the edition before / after (Kyle 2026-11-19: "previous year and next year buttons"): linked by prior_id, which the
  // Tournament Registry fills as each season's slate is matched — read apart, so the page works without it
  let prevEdition: { id: string; season: string | null } | null = null, nextEdition: { id: string; season: string | null } | null = null
  if (tournBase) {
    const [{ data: me }, { data: after }] = await Promise.all([
      supabase.from(istTable).select('prior_id').eq('id', id).maybeSingle(),
      supabase.from(istTable).select('id, season, start_date').eq('prior_id', id).order('start_date', { ascending: false }).limit(1),
    ])
    const priorId = (me as { prior_id: string | null } | null)?.prior_id ?? null
    if (priorId) {
      const { data: p } = await supabase.from(istTable).select('id, season').eq('id', priorId).maybeSingle()
      if (p) prevEdition = p as { id: string; season: string | null }
    }
    if (after?.[0]) nextEdition = after[0] as { id: string; season: string | null }
  }

  const [
    { data: boutsPage0 },
    { data: boutsPage1 },
    { data: boutsPage2 },
    { data: placementsData },
    { count: bracketCount },
  ] = await Promise.all([
    supabase.from(boutTable).select(BOUT_SELECT)
      .eq('in_season_tournament_id', id).order('weight_class').order('round').range(0, PAGE - 1),
    supabase.from(boutTable).select(BOUT_SELECT)
      .eq('in_season_tournament_id', id).order('weight_class').order('round').range(PAGE, PAGE * 2 - 1),
    supabase.from(boutTable).select(BOUT_SELECT)
      .eq('in_season_tournament_id', id).order('weight_class').order('round').range(PAGE * 2, PAGE * 3 - 1),
    supabase
      .from('tournament_placements')
      .select(`
        weight_class, place, wrestler_name_raw, school_id, wrestler_id,
        wrestler:wrestlers!wrestler_id(first_name, last_name, graduation_year),
        school:schools!school_id(id, display_name, is_nj, logo_url, header_background)
      `)
      .eq('in_season_tournament_id', id)
      .lte('place', 8)
      .order('weight_class')
      .order('place'),
    supabase
      .from('tournament_bracket_slots')
      .select('*', { count: 'exact', head: true })
      .eq('in_season_tournament_id', id)
      .limit(1),
  ])
  const boutsData = [...(boutsPage0 ?? []), ...(boutsPage1 ?? []), ...(boutsPage2 ?? [])]

  if (!tournBase) notFound()

  // Try to fetch new venue/banner fields — gracefully no-op if migration not applied
  const [{ data: venueData }, { data: teamScoresData }] = await Promise.all([
    supabase
      .from(istTable)
      .select(`
        venue_name, venue_address, is_oos, banner_bg, banner_fg,
        location_school:schools!location_school_id(color_primary, color_secondary, color_tertiary, header_background)
      `)
      .eq('id', id)
      .single(),
    supabase
      .from('in_season_tournament_team_scores')
      .select('place, school_id, score, school:schools!school_id(id, is_nj, display_name, logo_url, header_background)')
      .eq('tournament_id', id)
      .order('place'),
  ])

  const tournData = { ...tournBase, ...(venueData ?? {}) }
  // a tournament seeded from its bracket (the Seed step's draw) has brackets from the first bout on: an out-of-state
  // event still going on isn't one connected group per weight yet, so the test on the bouts alone said "no bracket"
  // (Kyle 2026-12-17, Beast of the East loaded after Round 3)
  const { count: drawLines } = boutsData.length ? await createSupabaseAdmin().from(isGirls ? 'in_season_tournament_draws_girls' : 'in_season_tournament_draws').select('line', { count: 'exact', head: true }).eq('in_season_tournament_id', id) : { count: 0 }
  const seeded = (drawLines ?? 0) > 0
  const sid = seasonIdFromLabel((tournBase as { season?: string | null }).season)   // names carry the grade that season ("Name, Sr")

  // Names come from the wrestler's profile and schools from the school id; the imported text
  // never reaches the page. A side with no wrestler is a forfeit slot or an unknown opponent.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bouts = (boutsData ?? []).map(({ wrestler1_name_raw, wrestler2_name_raw, w1, w2, ...b }: any) => ({
    ...b, wrestler1_name: personLabel(w1, wrestler1_name_raw, sid), wrestler2_name: personLabel(w2, wrestler2_name_raw, sid),
  }))
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const placements = (placementsData ?? []).map(({ wrestler_name_raw, wrestler, ...p }: any) => ({
    ...p, wrestler_name: personLabel(wrestler, wrestler_name_raw, sid),
  }))

  // Compute banner colors server-side
  const t = tournData as any
  let bannerBg = '#475569'
  let bannerFg = '#FFFFFF'
  if (t.banner_bg) {
    bannerBg = t.banner_bg
    bannerFg = t.banner_fg ?? pickTextColor(bannerBg, [])
  } else if (t.location_school) {
    const s = t.location_school as any
    bannerBg = s.header_background ?? s.color_secondary ?? '#475569'
    bannerFg = pickTextColor(bannerBg, [s.color_primary, s.color_secondary, s.color_tertiary])
  }

  // the memorial section: live once pushed from the Tournament Hub's Memorials tab (Kyle 2026-12-03); the mock
  // (preview.memorial) shows any with a write-up or photo, for review. Kept against the tournament's first edition.
  let memorial: { honoree: string | null; story: string | null; photo_url: string | null } | null = null
  {
    const admin = createSupabaseAdmin()
    const g = isGirls ? 'F' : 'M'
    const root = await rootOf(admin as never, g, id)
    const { data: m } = await admin.from(memorialTable(g)).select(preview?.memorial ? 'is_memorial, honoree, story, photo_url' : 'is_memorial, honoree, story, photo_url, live').eq('root_id', root).maybeSingle()
    const row = m as { is_memorial: boolean; honoree: string | null; story: string | null; photo_url: string | null; live?: boolean } | null
    if (row?.is_memorial && (preview?.memorial || row.live) && (row.story?.trim() || row.photo_url)) memorial = { honoree: row.honoree, story: row.story, photo_url: row.photo_url }
  }

  // who wrestled here: wrestler → school and weight in this tournament
  const wrestledMap = new Map<string, { school_id: number; weight: number | null }>()
  if (preview?.qualifiersTop) for (const b of boutsData as unknown as { weight_class: number | null; wrestler1_id: string | null; wrestler2_id: string | null; wrestler1_school?: { id: number } | null; wrestler2_school?: { id: number } | null }[]) {
    if (b.wrestler1_id && b.wrestler1_school?.id && !wrestledMap.has(b.wrestler1_id)) wrestledMap.set(b.wrestler1_id, { school_id: b.wrestler1_school.id, weight: b.weight_class })
    if (b.wrestler2_id && b.wrestler2_school?.id && !wrestledMap.has(b.wrestler2_id)) wrestledMap.set(b.wrestler2_id, { school_id: b.wrestler2_school.id, weight: b.weight_class })
  }
  const entrants = preview?.entrants ? await loadTournamentEntrants(id, isGirls ? 'F' : 'M', wrestledMap.size ? wrestledMap : undefined) : null
  const wrestledQ = wrestledMap.size && entrants ? entrants.qualifiers.filter(q => q.wrestled) : []
  const topQualifiers = wrestledMap.size > 0 && entrants && wrestledQ.length > 0 ? (
    // closed when the page opens (Kyle 2026-12-13: "make that table collapsable and have it collapsed to open the page")
    <details className="group -mt-4 mb-6 border border-slate-300 bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 [&::-webkit-details-marker]:hidden">
        <span className="text-sm font-semibold text-slate-800">Region Qualifiers <span className="font-normal text-slate-400">({wrestledQ.length})</span></span>
        <span className="text-xs text-slate-500"><span className="group-open:hidden">Show ▾</span><span className="hidden group-open:inline">Hide ▴</span></span>
      </summary>
      <div className="border-t border-slate-200 px-3 py-2">
        <p className="text-xs text-slate-500 mb-2">{entrants.lastSeasonLabel} region qualifiers who wrestled in this tournament, at the weight they wrestled here</p>
        {wrestledQ.length ? <RegionQualifierTable rows={wrestledQ} lastSeason={entrants.lastSeasonLabel} base={isGirls ? '/girls' : '/boys'} /> : <p className="text-xs text-slate-400">None.</p>}
      </div>
    </details>
  ) : null

  return (
    <div className="max-w-4xl mx-auto px-4 py-10">
      <div className="flex items-center justify-between gap-3 mb-4">
        <Link
          href={isGirls ? '/girls/tournaments' : '/boys/tournaments'}
          className="text-sm text-slate-500 hover:text-slate-700 hover:underline inline-block"
        >
          ← All Tournaments
        </Link>
        {(prevEdition || nextEdition) && (
          <div className="flex items-center gap-1 text-sm">
            <Link href={`/tournaments/${id}/history`} className="px-2 py-0.5 border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 mr-1">History</Link>
            {prevEdition && <Link href={`/tournaments/${prevEdition.id}`} title="This tournament the season before" className="px-2 py-0.5 border border-amber-300 bg-amber-50 text-amber-800 font-semibold hover:bg-amber-100">‹ {prevEdition.season ?? 'Previous year'}</Link>}
            {nextEdition && <Link href={`/tournaments/${nextEdition.id}`} title="This tournament the season after" className="px-2 py-0.5 border border-amber-300 bg-amber-50 text-amber-800 font-semibold hover:bg-amber-100">{nextEdition.season ?? 'Next year'} ›</Link>}
          </div>
        )}
      </div>
      <TournamentPageClient
        tournament={tournData as any}
        allBouts={bouts as any}
        placements={placements as any}
        teamScores={(teamScoresData ?? []) as any}
        bannerBg={bannerBg}
        bannerFg={bannerFg}
        // the bracket is built from the bouts (src/lib/boutBracket.ts): only when they make full brackets — an event
        // loaded from NJ teams' results holds only our wrestlers' bouts (Kyle 2026-11-21)
        hasBracket={seeded || fullBracket(bouts as never, !!(tournData as { is_oos?: boolean | null } | null)?.is_oos || (tournData as { tournament_type?: string | null } | null)?.tournament_type === 'outside')}
        byTeam={(tournData as { source_format?: string | null } | null)?.source_format === 'school_tracking'}
        streamUrl={streamUrl}
        underBanner={memorial || topQualifiers ? <>{memorial && <MemorialSection m={memorial} />}{topQualifiers}</> : null}
        tournamentGender={isGirls ? 'F' : 'M'}
      />
      {(tournData as { source_format?: string | null } | null)?.source_format !== 'school_tracking' && entrants && entrants.teams.length > 0 && <EntrantsSection e={topQualifiers ? { ...entrants, qualifiers: [] } : entrants} base={isGirls ? '/girls' : '/boys'} />}
    </div>
  )
}

// the teams coming and last season's region qualifiers on their rosters (preview: entrants)
function EntrantsSection({ e, base }: { e: TournamentEntrants; base: string }) {
  return (
    <div className="mt-6 space-y-6">
      <section>
        <h3 className="text-sm font-semibold text-slate-800 mb-2">Teams <span className="font-normal text-slate-400">({e.teams.length})</span></h3>
        <div className="border border-black bg-white grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3">
          {e.teams.map(s => (
            <Link key={s.id} href={`${base}/schools/${s.id}`} className="flex items-center gap-2 px-3 py-1 text-[13px] text-slate-800 hover:bg-slate-50 hover:underline border-b border-slate-100">
              <SchoolLogoBadge logoUrl={s.logo_url} bgColor={s.header_background} placeholder />
              <span className="truncate">{s.display_name}</span>
            </Link>
          ))}
        </div>
      </section>
      {e.qualifiers.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold text-slate-800">Potential Region Qualifiers <span className="font-normal text-slate-400">({e.qualifiers.length})</span></h3>
          <p className="text-xs text-slate-500 mb-2">{e.lastSeasonLabel} region qualifiers on these teams&apos; rosters this season, at their roster weight</p>
          <RegionQualifierTable rows={e.qualifiers} lastSeason={e.lastSeasonLabel} base={base} />
        </section>
      )}
    </div>
  )
}

function MemorialSection({ m }: { m: { honoree: string | null; story: string | null; photo_url: string | null } }) {
  return (
    <section className="-mt-4 mb-6 border border-slate-200 bg-white">
      <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs font-bold uppercase tracking-wide text-slate-600">{m.honoree ? `In memory of ${m.honoree}` : 'In memory'}</div>
      <div className="flex flex-col gap-4 p-4 sm:flex-row">
        {m.photo_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.photo_url} alt={m.honoree ?? ''} className="h-40 w-32 shrink-0 object-cover border border-slate-200" />
        )}
        {m.story && <p className="text-sm leading-relaxed text-slate-700 whitespace-pre-line">{m.story}</p>}
      </div>
    </section>
  )
}

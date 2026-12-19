// The site data behind Social Media → From the site (Kyle 2026-12-18). Admin only.
//   GET ?kind=night&gender&date        → { map, ranks }  that day's schedule as the home page's night map has it; ranks = school id → { state, sec, secRank } team ranks; sections = the side's sections
//   GET ?kind=card&gender&date&home&away → { card: { homePts, awayPts, bouts } | null }  a dual's predicted lineups (null = no roster to project)
//   GET ?kind=tournaments&gender       → { tournaments: [{ id, name, date, depth, placed }] }  newest first
//   GET ?kind=tournament&gender&id     → { name, date, depth, rows: [{ weight, place, name, school, nj }] }
// Names come from the wrestler and school records only (an unresolved one is "TBD"; raw imported text never shows).
import { NextRequest, NextResponse } from 'next/server'
import { getAdminUser } from '@/lib/auth/isAdminUser'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { dayMap } from '@/lib/nightMap'
import { easternDate } from '@/lib/challenge'
import { teamRanks } from '@/lib/publicRankings'

export const dynamic = 'force-dynamic'
import { WHIZ_SECTIONS } from '@/lib/whizRank'
import { getWorkingSeason } from '@/lib/season-context'
import { predictUpcoming } from '@/lib/dualPredictions'
const bad = (m: string, status = 400) => NextResponse.json({ error: m }, { status })

export async function GET(req: NextRequest) {
  if (!(await getAdminUser())) return bad('Unauthorized', 401)
  const p = req.nextUrl.searchParams, g = p.get('gender') === 'F' ? 'F' as const : 'M' as const, kind = p.get('kind')
  const db = createSupabaseAdmin(), T = g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments'
  try {
    if (kind === 'night') {
      const date = /^\d{4}-\d{2}-\d{2}$/.test(p.get('date') ?? '') ? p.get('date')! : easternDate()
      // ranks: each school's place on the published State team list (Kyle 2026-12-18: "where i can check off matches,
      // can you put state rank in there too")
      const all = await teamRanks(g).catch(() => ({} as Awaited<ReturnType<typeof teamRanks>>))
      // + its section rank (Kyle 2026-12-18: "state ranking is highest, but we should also include the opposing team's
      // sectional ranking if they have it. then there will be a state ranked list then each section")
      const ranks: Record<number, { state: number | null; sec: string | null; secRank: number | null }> = {}
      for (const [id, r] of Object.entries(all)) if (r.state || r.section) ranks[Number(id)] = { state: r.state, sec: r.section?.name ?? null, secRank: r.section?.rank ?? null }
      return NextResponse.json({ map: { ...(await dayMap(g, date)), today: easternDate() }, ranks, sections: WHIZ_SECTIONS[g] })
    }
    if (kind === 'card') {
      // one dual's predicted lineups and score (the lineup game); names from the wrestler records
      const date = /^\d{4}-\d{2}-\d{2}$/.test(p.get('date') ?? '') ? p.get('date')! : easternDate()
      const homeId = Number(p.get('home')), awayId = Number(p.get('away'))
      if (!Number.isInteger(homeId) || !Number.isInteger(awayId) || homeId <= 0 || awayId <= 0) return bad('Pick a dual')
      const season = await getWorkingSeason(g)
      const x = (await predictUpcoming(db as never, g, season.id, [{ key: 'k', date, homeId, awayId }])).get('k')
      if (!x) return NextResponse.json({ card: null })
      return NextResponse.json({ card: { homePts: x.home, awayPts: x.away, bouts: x.lineup.map(b => ({ weight: b.weight, home: b.home?.name ?? null, away: b.away?.name ?? null, winner: b.winner, kind: b.kind, pts: b.pts })) } })
    }
    if (kind === 'tournaments') {
      const { data, error } = await db.from(T).select('id, name, start_date, podium_depth').lte('start_date', easternDate()).is('inactive_at', null).order('start_date', { ascending: false }).limit(80)
      if (error) return bad(error.message, 500)
      const ids = (data ?? []).map(t => t.id as string)
      const { data: pl } = ids.length ? await db.from('tournament_placements').select('in_season_tournament_id').in('in_season_tournament_id', ids).eq('place', 1).limit(5000) : { data: [] }
      const placed = new Set((pl ?? []).map(r => r.in_season_tournament_id as string))
      return NextResponse.json({ tournaments: (data ?? []).map(t => ({ id: t.id, name: t.name, date: t.start_date, depth: t.podium_depth ?? null, placed: placed.has(t.id as string) })) })
    }
    if (kind === 'tournament') {
      const id = p.get('id') ?? ''
      if (!/^[0-9a-f-]{36}$/i.test(id)) return bad('Bad tournament')
      const { data: t } = await db.from(T).select('id, name, start_date, podium_depth').eq('id', id).maybeSingle()
      if (!t) return bad('No such tournament', 404)
      const { data: pl, error } = await db.from('tournament_placements').select('weight_class, place, wrestler_id, school_id').eq('in_season_tournament_id', id).order('weight_class').order('place').limit(3000)
      if (error) return bad(error.message, 500)
      const wids = [...new Set((pl ?? []).map(r => r.wrestler_id as string | null).filter((x): x is string => !!x))]
      const sids = [...new Set((pl ?? []).map(r => r.school_id as number | null).filter((x): x is number => x != null))]
      const names = new Map<string, string>(), schools = new Map<number, { name: string; nj: boolean }>()
      for (let i = 0; i < wids.length; i += 150) for (const w of (await db.from('wrestlers').select('id, first_name, last_name, suffix').in('id', wids.slice(i, i + 150))).data ?? []) names.set(w.id as string, [w.first_name, w.last_name, w.suffix].filter(Boolean).join(' '))
      for (let i = 0; i < sids.length; i += 150) for (const s of (await db.from('schools').select('id, display_name, is_nj').in('id', sids.slice(i, i + 150))).data ?? []) schools.set(s.id as number, { name: s.display_name as string, nj: s.is_nj !== false })
      const rows = (pl ?? []).filter(r => r.place != null && r.weight_class != null).map(r => {
        const s = r.school_id != null ? schools.get(r.school_id as number) : undefined
        return { weight: Number(r.weight_class), place: Number(r.place), name: (r.wrestler_id && names.get(r.wrestler_id as string)) || 'TBD', school: s?.name ?? 'TBD', nj: s ? s.nj : false }
      })
      return NextResponse.json({ name: t.name, date: t.start_date, depth: t.podium_depth ?? null, rows })
    }
    return bad('Unknown kind')
  } catch (e) { return bad((e as Error).message, 500) }
}

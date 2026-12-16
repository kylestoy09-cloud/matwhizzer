// The Tournament Report: the database side (rules and types: src/lib/tournamentReportShared.ts).
// The report is built from what is on file when it is read (tournament_placements, in_season_tournament_team_scores), so
// a tournament imported later joins a week already posted. What Kyle chose (posted or not, sections and tournaments
// turned off) is one site_content row per side per week: key tournament_report:<M|F>:<Monday>, body_md = JSON.
import type { SupabaseClient } from '@supabase/supabase-js'
import { blankSettings, plusDays, trKey, type TournamentReportData, type TRSettings, type TRSide, type TRTournament } from '@/lib/tournamentReportShared'

export async function buildTournamentReport(db: SupabaseClient, g: TRSide, seasonLabel: string, week: string): Promise<TournamentReportData> {
  const side = g === 'F' ? 'girls' : 'boys'
  const { data: tours, error } = await db.from(g === 'F' ? 'in_season_tournaments_girls' : 'in_season_tournaments').select('id, name, start_date')
    .eq('season', seasonLabel).gte('start_date', week).lte('start_date', plusDays(week, 6)).is('inactive_at', null).order('start_date').order('name')
  if (error) throw new Error(`tournaments: ${error.message}`)
  const list = (tours ?? []) as { id: string; name: string; start_date: string }[]
  if (!list.length) return { week, tournaments: [] }
  const ids = list.map(t => t.id)
  type P = { in_season_tournament_id: string; weight_class: number; place: number; wrestler_id: string | null; school_id: number | null; wrestler: { first_name: string | null; last_name: string | null } | null }
  const places: P[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error: e } = await db.from('tournament_placements').select('in_season_tournament_id, weight_class, place, wrestler_id, school_id, wrestler:wrestlers!wrestler_id(first_name, last_name)')
      .in('in_season_tournament_id', ids).lte('place', 8).order('id').range(from, from + 999)
    if (e) throw new Error(`placements: ${e.message}`)
    places.push(...((data ?? []) as unknown as P[]))
    if (!data || data.length < 1000) break
  }
  const { data: scores, error: e2 } = await db.from('in_season_tournament_team_scores').select('tournament_id, place, school_id, score').in('tournament_id', ids).lte('place', 3).order('place').limit(2000)
  if (e2) throw new Error(`team scores: ${e2.message}`)
  const [{ data: sideSchools }, { data: all }] = await Promise.all([
    db.from(`${side}_schools`).select('school_id, display_name').limit(3000),
    db.from('schools').select('id, display_name, is_nj').limit(5000),
  ])
  const info = new Map(((all ?? []) as { id: number; display_name: string; is_nj: boolean | null }[]).map(x => [x.id, x]))
  const sideName = new Map(((sideSchools ?? []) as { school_id: number; display_name: string }[]).map(x => [x.school_id, x.display_name]))
  // a school not matched to one of ours is never shown by its tournament code: TBD
  const school = (id: number | null) => (id ? sideName.get(id) ?? info.get(id)?.display_name ?? 'TBD' : 'TBD')
  const tournaments: TRTournament[] = list.map(t => {
    const mine = places.filter(p => p.in_season_tournament_id === t.id)
    const weights = [...new Set(mine.map(p => Number(p.weight_class)))].sort((a, b) => a - b).map(weight => ({
      weight,
      places: mine.filter(p => Number(p.weight_class) === weight).sort((a, b) => a.place - b.place).map(p => ({
        place: p.place, wrestlerId: p.wrestler_id, schoolId: p.school_id, school: school(p.school_id), nj: !!(p.school_id && info.get(p.school_id)?.is_nj !== false),
        name: p.wrestler ? `${p.wrestler.first_name ?? ''} ${p.wrestler.last_name ?? ''}`.trim() || 'TBD' : 'TBD',
      })),
    }))
    const teams = ((scores ?? []) as { tournament_id: string; place: number; school_id: number | null; score: number | null }[]).filter(s => s.tournament_id === t.id)
      .map(s => ({ place: s.place, schoolId: s.school_id, school: school(s.school_id), score: s.score == null ? null : Number(s.score) }))
    return { id: t.id, name: t.name, date: t.start_date, teams, weights }
  }).filter(t => t.weights.length || t.teams.length)
  return { week, tournaments }
}

export async function readSettings(db: SupabaseClient, g: TRSide, week: string): Promise<TRSettings> {
  const { data } = await db.from('site_content').select('body_md').eq('key', trKey(g, week)).maybeSingle()
  if (!data?.body_md) return blankSettings()
  try {
    const j = JSON.parse(data.body_md as string) as Partial<TRSettings>
    return { status: j.status === 'published' ? 'published' : 'draft', published_at: j.published_at ?? null, offTournaments: (j.offTournaments ?? []).map(String), offSections: (j.offSections ?? []).map(String) }
  } catch { return blankSettings() }
}

export async function writeSettings(db: SupabaseClient, g: TRSide, week: string, s: TRSettings, by: string): Promise<void> {
  const { error } = await db.from('site_content').upsert({ key: trKey(g, week), body_md: JSON.stringify(s), updated_by: by, updated_at: new Date().toISOString() })
  if (error) throw new Error(`site_content: ${error.message}`)
}

/** the weeks with a posted report, newest first */
export async function publishedWeeks(db: SupabaseClient, g: TRSide): Promise<string[]> {
  const { data } = await db.from('site_content').select('key, body_md').like('key', `tournament_report:${g}:%`).limit(200)
  return ((data ?? []) as { key: string; body_md: string }[]).filter(r => { try { return JSON.parse(r.body_md).status === 'published' } catch { return false } })
    .map(r => r.key.split(':')[2]).filter(w => /^\d{4}-\d{2}-\d{2}$/.test(w)).sort().reverse()
}

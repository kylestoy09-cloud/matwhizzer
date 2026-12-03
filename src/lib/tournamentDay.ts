// One tournament day for the Seed Tournaments / Tournament Results tasks (Kyle 2026-12-03): the day's scheduled
// tournaments (seed: individual tournaments and dual tournaments; results: individual tournaments, by their last day),
// each with how far it's got — seeded (its draw / seeds are in), results (bouts in), placements, team scores.
import { createSupabaseAdmin } from '@/lib/supabase/service'

type Db = ReturnType<typeof createSupabaseAdmin>
export type DayTournament = {
  eventId: string; name: string; kind: 'tournament' | 'dual_tournament'; dateStart: string; dateEnd: string | null
  tournamentId: string | null; registryId: string | null
  seeds: number; bouts: number; placements: number; teamScores: number
  ranked: number   // a dual tournament's teams ranked (its seeding)
}

// one day (the tasks), or a span of days (the Hub's Seed / Results tabs: dateTo)
export async function tournamentDay(g: 'M' | 'F', date: string, mode: 'seed' | 'results', db: Db = createSupabaseAdmin(), dateTo?: string): Promise<DayTournament[]> {
  const side = g === 'F' ? 'girls' : 'boys'
  const to = dateTo ?? date
  let q = db.from(`${side}_schedule_events`).select('id, name, kind, date_start, date_end, tournament_id').eq('status', 'pushed')
  // results go by the last day (date_end, else date_start)
  q = mode === 'seed' ? q.gte('date_start', date).lte('date_start', to).in('kind', ['tournament', 'dual_tournament'])
    : q.eq('kind', 'tournament').or(`and(date_end.gte.${date},date_end.lte.${to}),and(date_end.is.null,date_start.gte.${date},date_start.lte.${to})`)
  const { data: evs } = await q.order('date_start').order('name')
  const tids = (evs ?? []).map(e => e.tournament_id).filter((x): x is string => !!x)
  const count = async (table: string, col: string) => {
    const m = new Map<string, number>()
    for (const t of tids) { const { count: c } = await db.from(table).select('*', { count: 'exact', head: true }).eq(col, t); m.set(t, c ?? 0) }
    return m
  }
  const [regs, seeds, bouts, places, scores] = tids.length ? await Promise.all([
    db.from('tournament_registry').select('id, in_season_tournament_id').in('in_season_tournament_id', tids).then(r => new Map((r.data ?? []).map(x => [x.in_season_tournament_id as string, x.id as string]))),
    count(g === 'F' ? 'in_season_tournament_seeds_girls' : 'in_season_tournament_seeds', 'in_season_tournament_id'),
    count(g === 'F' ? 'tournament_bouts_girls' : 'tournament_bouts', 'in_season_tournament_id'),
    count('tournament_placements', 'in_season_tournament_id'),
    count('in_season_tournament_team_scores', 'tournament_id'),
  ]) : [new Map<string, string>(), new Map<string, number>(), new Map<string, number>(), new Map<string, number>(), new Map<string, number>()]
  // a dual tournament is seeded by ranking its teams (team_seed; missing before its migration → 0)
  const ranked = new Map<string, number>()
  for (const e of (evs ?? []).filter(x => x.kind === 'dual_tournament' && x.tournament_id)) {
    const { count } = await db.from(g === 'F' ? 'in_season_tournament_participants_girls' : 'in_season_tournament_participants').select('*', { count: 'exact', head: true }).eq('in_season_tournament_id', e.tournament_id).not('team_seed', 'is', null)
    ranked.set(e.tournament_id, count ?? 0)
  }
  return (evs ?? []).map(e => ({
    ranked: e.tournament_id ? ranked.get(e.tournament_id) ?? 0 : 0,
    eventId: e.id, name: e.name, kind: e.kind, dateStart: e.date_start, dateEnd: e.date_end, tournamentId: e.tournament_id,
    registryId: e.tournament_id ? regs.get(e.tournament_id) ?? null : null,
    seeds: e.tournament_id ? seeds.get(e.tournament_id) ?? 0 : 0, bouts: e.tournament_id ? bouts.get(e.tournament_id) ?? 0 : 0,
    placements: e.tournament_id ? places.get(e.tournament_id) ?? 0 : 0, teamScores: e.tournament_id ? scores.get(e.tournament_id) ?? 0 : 0,
  }))
}

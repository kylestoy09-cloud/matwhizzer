// The tournament intake against the database, on a throwaway tournament (2026-12-03): seed from a real Flo PDF, results
// from its CSV, team scores calculated, then every row it wrote is counted and removed (only rows of the test id).
// No school codes kept, no profiles made (dryRun). npx tsx --tsconfig tsconfig.json --env-file=.env.local <this>
import fs from 'fs'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { createClient } from '@supabase/supabase-js'
import { pdfPages } from '@/lib/bracketIntake/pdfText'
import { readFloDraws } from '@/lib/bracketIntake/flo'
import { readFloResults } from '@/lib/bracketIntake/results'
import { reviewIntake } from '@/lib/bracketIntake/review'
import { guessCodes, saveDraw, saveResults, loadDraws, scoreTournament, saveTeamScores } from '@/lib/tournamentIntake'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } }) as never
const D = db as any
const H = '/Users/thebrain/Desktop/wrestling_brackets/History/2024-25'
const { data: t, error } = await D.from('in_season_tournaments').insert({ name: 'ZZ intake rehearsal (delete me)', season: '2024-25', start_date: '2025-01-11', end_date: '2025-01-11' }).select('id').single()
if (error) throw error
const tid = t.id as string
console.log('test tournament', tid)
try {
  const draws = readFloDraws(await pdfPages(pdfjs as never, new Uint8Array(fs.readFileSync(`${H}/2025 Union County Conference - Brackets - FloWrestling.pdf`))))
  const codes = await guessCodes('M', tid, [...new Set(draws.flatMap(d => d.lines.flatMap(l => (l ? [l.code] : []))))], db)
  console.log('codes', codes.length, 'matched', codes.filter(c => c.school_id).length, 'unmatched', codes.filter(c => !c.school_id).map(c => c.code).join(','))
  const seed = await saveDraw('M', tid, draws.map(d => ({ weight: d.weight, pool: d.pool, lines: d.lines })), Object.fromEntries(codes.map(c => [c.code, c.school_id])), 'rehearsal', db, { dryRun: true })
  console.log('seed', JSON.stringify(seed))
  const back = await loadDraws('M', tid, db)
  console.log('reloaded', back.draws.length, 'weights', back.rows.length, 'lines; sizes', [...new Set(back.draws.map(d => d.lines.length))].join(','))
  const { rows } = readFloResults(fs.readFileSync(`${H}/2025UnionCountyConference.csv`, 'utf8'))
  const rep = reviewIntake(back.draws, rows)
  const placed = rep.fits.flatMap(f => f.placed.map(p => ({ weight: f.weight, side: p.side, lines: p.lines, round: p.row.round, winType: p.row.winType, result: p.row.result })))
  console.log('fit on the saved draw:', placed.length, 'placed,', rep.items.length, 'to settle')
  const res = await saveResults('M', tid, placed as never, 'rehearsal', db, { dryRun: true })
  console.log('results', JSON.stringify(res))
  // the code review's guards (2026-12-03): a second load asks first; a replace keeps the same counts
  const again = await saveResults('M', tid, placed as never, 'rehearsal', db, { dryRun: true })
  console.log('load again without replace →', (again as any).error, '·', ((again as any).confirm ?? '').slice(0, 60))
  const replaced = await saveResults('M', tid, placed as never, 'rehearsal', db, { dryRun: true, replace: true })
  const { count: nb } = await D.from('tournament_bouts').select('*', { count: 'exact', head: true }).eq('in_season_tournament_id', tid)
  console.log('replace →', JSON.stringify(replaced), '· bouts now', nb)
  // re-seed keeps no duplicates (dryRun makes no profiles, so check the draw round-trips)
  const reseed = await saveDraw('M', tid, draws.map(d => ({ weight: d.weight, pool: d.pool, lines: d.lines })), Object.fromEntries(codes.map(c => [c.code, c.school_id])), 'rehearsal', db, { dryRun: true })
  console.log('re-seed', JSON.stringify(reseed))
  // official standings first, then the calculation: refused
  const calc = await scoreTournament('M', tid, db)
  const off = await saveTeamScores(tid, calc.map(c => ({ ...c, school_name: 'x' })), 'official', db)
  const calcSave = await saveTeamScores(tid, calc.map(c => ({ ...c, school_name: '' })), 'calculated', db)
  const { count: offLeft } = await D.from('in_season_tournament_team_scores').select('*', { count: 'exact', head: true }).eq('tournament_id', tid).eq('source', 'official')
  console.log('official saved', JSON.stringify(off), '· calculation after it →', JSON.stringify(calcSave), '· official rows still', offLeft)
  const { data: b } = await D.from('tournament_bouts').select('round, winner, result_type, wrestler1_id, wrestler2_id').eq('in_season_tournament_id', tid)
  const byRound: Record<string, number> = {}; for (const x of b ?? []) byRound[x.round] = (byRound[x.round] ?? 0) + 1
  console.log('bouts by round', JSON.stringify(byRound), '· both wrestlers linked', (b ?? []).filter((x: any) => x.wrestler1_id && x.wrestler2_id).length)
  const { data: pl } = await D.from('tournament_placements').select('weight_class, place').eq('in_season_tournament_id', tid)
  console.log('placements', (pl ?? []).length, 'weights with a 1st', new Set((pl ?? []).filter((p: any) => p.place === 1).map((p: any) => p.weight_class)).size)
} finally {
  const counts: Record<string, number> = {}
  for (const [tbl, col] of [['in_season_tournament_draws', 'in_season_tournament_id'], ['in_season_tournament_seeds', 'in_season_tournament_id'], ['in_season_tournament_participants', 'in_season_tournament_id'], ['tournament_bouts', 'in_season_tournament_id'], ['tournament_placements', 'in_season_tournament_id'], ['in_season_tournament_team_scores', 'tournament_id']]) {
    const { count } = await D.from(tbl).select('*', { count: 'exact', head: true }).eq(col, tid); counts[tbl] = count ?? 0
    await D.from(tbl).delete().eq(col, tid)
  }
  await D.from('in_season_tournaments').delete().eq('id', tid)
  const { count: left } = await D.from('in_season_tournaments').select('*', { count: 'exact', head: true }).eq('id', tid)
  console.log('removed test rows', JSON.stringify(counts), '· tournament gone:', left === 0)
}

// Live dual scoring end to end on a future card (2026-12-04), then everything it wrote removed: start, a second admin
// blocked then taking over, a lineup change, every bout (incl. a forfeit), finalize → the official dual, a Track import
// that disagrees → a disagreement. Only rows of this test are deleted (by the card / the dual it made).
import { createClient } from '@supabase/supabase-js'
import { claim, setLineup, setBout, finalize, liveState, recordDisagreements, heartbeat } from '@/lib/liveDual'
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } }) as never
const D = db as any
const CARD = process.argv[2] ?? '27cb3a6d-8451-47e2-8777-d0326b96e117'   // Bridgewater-Raritan @ Montgomery, 2027-01-02
const A = { id: '00000000-0000-0000-0000-00000000000a', email: 'rehearsal-a' }, B = { id: '00000000-0000-0000-0000-00000000000b', email: 'rehearsal-b' }
let dual: string | null = null
try {
  console.log('start', JSON.stringify(await claim(CARD, 'M', A, false, db)))
  console.log('B without take-over', JSON.stringify(await claim(CARD, 'M', B, false, db)))
  console.log('B takes over', JSON.stringify(await claim(CARD, 'M', B, true, db)))
  console.log('A writes after the take-over', JSON.stringify(await heartbeat(CARD, A.id, db)))
  let s = (await liveState(CARD, db))!
  console.log('bouts', s.bouts.length, '· lineup set', s.bouts.filter(b => b.away_wrestler_id && b.home_wrestler_id).length)
  // a lineup change: 106 away left open → a forfeit
  console.log('open 106 away', JSON.stringify(await setLineup(CARD, B.id, s.bouts[0].weight, 'a', null, db)))
  const types = ['DEC', 'MD', 'TF', 'FALL']
  for (const [i, b] of s.bouts.entries()) {
    const r = i === 0 ? { winner: 'b' as const, result_type: 'FORFEIT' } : { winner: (i % 2 ? 'a' : 'b') as 'a' | 'b', result_type: types[i % 4], winner_score: 7, loser_score: 2, fall_time_seconds: i % 4 === 3 ? 95 : null }
    const out = await setBout(CARD, B.id, b.weight, r, db); if ((out as any).error) console.log('bout error', b.weight, (out as any).error)
  }
  s = (await liveState(CARD, db))!
  console.log('live score', `${s.away_score}-${s.home_score}`, '· scored', s.bouts.filter(b => b.winner).length)
  const fin = await finalize(CARD, B, db)
  console.log('finalize', JSON.stringify(fin))
  dual = (fin as any).dual_meet_id ?? null
  if (dual) {
    const { data: dm } = await D.from('dual_meets').select('team1_score, team2_score, live_scored, live_card_id, meet_date, team1_school_id, team2_school_id').eq('id', dual).single()
    const { count } = await D.from('dual_meet_matches').select('*', { count: 'exact', head: true }).eq('dual_meet_id', dual)
    console.log('official dual', JSON.stringify(dm), '· bouts', count)
    const n = await recordDisagreements('M', dual, dm.meet_date, { team1Score: dm.team1_score + 3, team2Score: dm.team2_score, team1SchoolId: dm.team1_school_id, team2SchoolId: dm.team2_school_id }, db)
    console.log('import that differs → disagreements recorded:', n)
    console.log('a second claim after final', JSON.stringify(await claim(CARD, 'M', A, true, db)))
  }
} finally {
  const counts: Record<string, number> = {}
  if (dual) {
    for (const [t, c] of [['dual_import_disagreements', 'dual_meet_id'], ['dual_meet_matches', 'dual_meet_id']] as const) { const { count } = await D.from(t).select('*', { count: 'exact', head: true }).eq(c, dual); counts[t] = count ?? 0; await D.from(t).delete().eq(c, dual) }
    await D.from('dual_meets').delete().eq('id', dual).eq('live_card_id', CARD); counts.dual_meets = 1
  }
  const { count: lb } = await D.from('live_bouts').select('*', { count: 'exact', head: true }).eq('card_id', CARD); counts.live_bouts = lb ?? 0
  await D.from('live_duals').delete().eq('card_id', CARD)
  const { count: left } = await D.from('live_duals').select('*', { count: 'exact', head: true }).eq('card_id', CARD)
  console.log('removed', JSON.stringify(counts), '· live state gone:', left === 0)
}

// The match card's winner poll (Kyle 2026-12-03: keep it; "work on the poll infrastructure"). Open to everyone (Kyle
// 2026-12-03: "just make everything public to start ... i don't care if anyone votes a thousand times"): no sign-in, every
// vote counts, the split shown to all. GET ?card=<id>&gender=M|F → { locked, total, pct }; POST { card, gender, choice:
// 'a' | 'b' } adds a vote until the poll locks (the account is kept when someone is signed in).
// A card is a scheduled dual ({side}_schedule_events), a tri / quad pairing ({side}_schedule_matchups) or a wrestled dual
// (dual_meets(_girls)). The poll locks at the meet's start (Eastern), at the end of the meet day when no time is listed,
// and once a result is in. match_poll_votes is service-role only (docs/migrations/20261203_match_poll_votes.sql).
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'

export const dynamic = 'force-dynamic'

type Db = ReturnType<typeof createSupabaseAdmin>
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// now in Eastern as "YYYY-MM-DD HH:MM"
function easternNow() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).map(x => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`
}
// "5:00 p.m." / "9 AM" / "10:30am" → "17:00"; anything else → null
function clock(t: string | null): string | null {
  const m = /(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m\.?/i.exec(t ?? '')
  if (!m) return null
  let h = Number(m[1]) % 12
  if (m[3].toLowerCase() === 'p') h += 12
  return `${String(h).padStart(2, '0')}:${m[2] ?? '00'}`
}

/** The card: its lock (date / time, or a result) and every id its votes sit under — a scheduled card and the dual it
 *  became share one poll (code review 2026-12-03: votes cast on the card showed 0 on the result page). Only a public
 *  card takes votes: a pushed dual, a pushed tri / quad's pairing (not "didn't happen"), or a wrestled dual.
 *  null = no such card. */
// each id with the school its 'a' (left) side stands for: a scheduled card lists the away team first, a wrestled dual
// its team1 (home) — the votes are pooled by the school picked, not by side
type Linked = { id: string; aSchool: number | null }
const awayOf = (teams: (number | null)[], home: number | null) => (home != null && teams[0] === home ? teams[1] : teams[0]) ?? null
async function cardOf(db: Db, g: 'M' | 'F', card: string): Promise<{ locked: boolean; ids: Linked[] } | null> {
  const side = g === 'F' ? 'girls' : 'boys'
  const dmT = g === 'F' ? 'dual_meets_girls' : 'dual_meets'
  const { data: mu } = await db.from(`${side}_schedule_matchups`).select('event_id, school_a, school_b, dual_meet_id, status').eq('id', card).maybeSingle()
  const { data: ev } = await db.from(`${side}_schedule_events`).select('kind, status, date_start, meet_time, teams, home_school_id, host_school_id').eq('id', mu ? mu.event_id : card).maybeSingle()
  if (ev) {
    if (ev.status !== 'pushed' || (mu ? !['tri', 'quad'].includes(ev.kind) || mu.status === 'didnt_happen' : ev.kind !== 'dual')) return null
    // the dual it became: the pairing's link, else that date's dual between the two schools
    let dual: string | null = mu?.dual_meet_id ?? null
    const [a, b] = mu ? [mu.school_a, mu.school_b] : ((ev.teams ?? []) as number[])
    if (!dual && a != null && b != null) {
      const { data: dm } = await db.from(dmT).select('id, team1_school_id, team2_school_id').eq('meet_date', ev.date_start).or(`team1_school_id.eq.${a},team2_school_id.eq.${a}`)
      dual = (dm ?? []).find(d => [d.team1_school_id, d.team2_school_id].includes(b))?.id ?? null
    }
    const locked = !!dual || mu?.status === 'wrestled' || easternNow() >= `${ev.date_start} ${clock(ev.meet_time) ?? '23:59'}`
    const me = { id: card, aSchool: awayOf([a ?? null, b ?? null], mu ? ev.host_school_id : ev.home_school_id) }
    if (!dual) return { locked, ids: [me] }
    const { data: d } = await db.from(dmT).select('team1_school_id').eq('id', dual).maybeSingle()
    return { locked, ids: [me, { id: dual, aSchool: d?.team1_school_id ?? null }] }
  }
  const { data: dm } = await db.from(dmT).select('meet_date, team1_school_id, team2_school_id, team1_score, team2_score').eq('id', card).maybeSingle()
  if (!dm) return null
  // the scheduled card it came from (its pre-meet votes): a pairing linked to it, or that date's dual event between the two
  const ids: Linked[] = [{ id: card, aSchool: dm.team1_school_id }]
  const both = (x: number | null, y: number | null) => [x, y].includes(dm.team1_school_id) && [x, y].includes(dm.team2_school_id)
  if (dm.team1_school_id && dm.team2_school_id) {
    const { data: evs } = await db.from(`${side}_schedule_events`).select('id, teams, home_school_id').eq('kind', 'dual').eq('date_start', dm.meet_date).contains('teams', [dm.team1_school_id, dm.team2_school_id])
    for (const e of evs ?? []) ids.push({ id: e.id, aSchool: awayOf(e.teams as number[], e.home_school_id) })
    const { data: grp } = await db.from(`${side}_schedule_events`).select('id, host_school_id').in('kind', ['tri', 'quad']).eq('date_start', dm.meet_date).contains('teams', [dm.team1_school_id, dm.team2_school_id])
    if (grp?.length) {
      const { data: pm } = await db.from(`${side}_schedule_matchups`).select('id, event_id, school_a, school_b').in('event_id', grp.map(x => x.id))
      for (const p of (pm ?? []).filter(p => both(p.school_a, p.school_b))) ids.push({ id: p.id, aSchool: awayOf([p.school_a, p.school_b], grp.find(x => x.id === p.event_id)?.host_school_id ?? null) })
    }
  }
  const { data: linked } = await db.from(`${side}_schedule_matchups`).select('id').eq('dual_meet_id', card)
  for (const l of linked ?? []) if (!ids.some(x => x.id === l.id)) ids.push({ id: l.id, aSchool: null })
  return { locked: dm.team1_score != null || dm.team2_score != null || easternNow() >= `${dm.meet_date} 23:59`, ids }
}

async function state(db: Db, g: 'M' | 'F', card: string) {
  const c = await cardOf(db, g, card)
  if (!c) return null
  const n = async (id: string, choice: 'a' | 'b') => (await db.from('match_poll_votes').select('*', { count: 'exact', head: true }).eq('card_id', id).eq('gender', g).eq('choice', choice)).count ?? 0
  // every linked id's votes, turned to this card's sides by the school picked (an id whose side isn't known: as is)
  const mine = c.ids[0].aSchool
  let a = 0, total = 0
  for (const x of c.ids) {
    const [va, vb] = await Promise.all([n(x.id, 'a'), n(x.id, 'b')])
    const same = x.aSchool == null || mine == null || x.aSchool === mine
    a += same ? va : vb; total += va + vb
  }
  return { locked: c.locked, total, pct: total ? [Math.round((a / total) * 100), 100 - Math.round((a / total) * 100)] : null }
}

async function who() {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  return user?.id ?? null
}

export async function GET(req: NextRequest) {
  const card = req.nextUrl.searchParams.get('card') ?? ''
  const g = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  if (!UUID.test(card)) return NextResponse.json({ error: 'Bad card' }, { status: 400 })
  const s = await state(createSupabaseAdmin(), g, card)
  return s ? NextResponse.json(s, { headers: { 'Cache-Control': 'private, no-store' } }) : NextResponse.json({ error: 'No such match' }, { status: 404 })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const card = String(b.card ?? ''), g = b.gender === 'F' ? 'F' : 'M', choice = b.choice
  if (!UUID.test(card) || (choice !== 'a' && choice !== 'b')) return NextResponse.json({ error: 'Pick a team' }, { status: 400 })
  const db = createSupabaseAdmin()
  const before = await state(db, g, card)
  if (!before) return NextResponse.json({ error: 'No such match' }, { status: 404 })
  if (before.locked) return NextResponse.json({ error: 'Voting has closed', ...before }, { status: 409 })
  const { error } = await db.from('match_poll_votes').insert({ card_id: card, gender: g, user_id: await who(), choice })
  if (error) return NextResponse.json({ error: 'Couldn’t save your vote' }, { status: 500 })
  return NextResponse.json(await state(db, g, card))
}

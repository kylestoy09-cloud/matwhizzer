// The match card's winner poll (Kyle 2026-12-03: keep it; "work on the poll infrastructure"). One vote per account per
// card, as the daily polls: GET ?card=<id>&gender=M|F → { signedIn, locked, voted, total, pct } (the split only once you've
// voted or the poll has locked); POST { card, gender, choice: 'a' | 'b' } votes (signed in, not locked).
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

/** The card's lock: its date / time, or a result. null = no such card. */
async function lockOf(db: Db, g: 'M' | 'F', card: string): Promise<boolean | null> {
  const side = g === 'F' ? 'girls' : 'boys'
  const { data: mu } = await db.from(`${side}_schedule_matchups`).select('event_id, dual_meet_id, status').eq('id', card).maybeSingle()
  const { data: ev } = await db.from(`${side}_schedule_events`).select('date_start, meet_time').eq('id', mu ? mu.event_id : card).maybeSingle()
  if (ev) {
    if (mu && (mu.dual_meet_id || mu.status === 'wrestled')) return true
    const at = `${ev.date_start} ${clock(ev.meet_time) ?? '23:59'}`
    return easternNow() >= at
  }
  const { data: dm } = await db.from(g === 'F' ? 'dual_meets_girls' : 'dual_meets').select('meet_date, team1_score, team2_score').eq('id', card).maybeSingle()
  if (!dm) return null
  return dm.team1_score != null || dm.team2_score != null || easternNow() >= `${dm.meet_date} 23:59`
}

async function state(db: Db, g: 'M' | 'F', card: string, userId: string | null) {
  const locked = await lockOf(db, g, card)
  if (locked === null) return null
  const { data: votes } = await db.from('match_poll_votes').select('user_id, choice').eq('card_id', card).eq('gender', g)
  const voted = userId ? ((votes ?? []).find(v => v.user_id === userId)?.choice as 'a' | 'b' | undefined) ?? null : null
  const a = (votes ?? []).filter(v => v.choice === 'a').length, total = (votes ?? []).length
  const show = locked || voted !== null
  return { signedIn: !!userId, locked, voted, total: show ? total : null, pct: show && total ? [Math.round((a / total) * 100), 100 - Math.round((a / total) * 100)] : null }
}

async function who() {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  return user?.id ?? null
}

export async function GET(req: NextRequest) {
  const card = req.nextUrl.searchParams.get('card') ?? ''
  const g = req.nextUrl.searchParams.get('gender') === 'F' ? 'F' : 'M'
  if (!UUID.test(card)) return NextResponse.json({ error: 'Bad card' }, { status: 400 })
  const s = await state(createSupabaseAdmin(), g, card, await who())
  return s ? NextResponse.json(s, { headers: { 'Cache-Control': 'private, no-store' } }) : NextResponse.json({ error: 'No such match' }, { status: 404 })
}

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}))
  const card = String(b.card ?? ''), g = b.gender === 'F' ? 'F' : 'M', choice = b.choice
  if (!UUID.test(card) || (choice !== 'a' && choice !== 'b')) return NextResponse.json({ error: 'Pick a team' }, { status: 400 })
  const userId = await who()
  if (!userId) return NextResponse.json({ error: 'Sign in to vote' }, { status: 401 })
  const db = createSupabaseAdmin()
  const before = await state(db, g, card, userId)
  if (!before) return NextResponse.json({ error: 'No such match' }, { status: 404 })
  if (before.locked) return NextResponse.json({ error: 'Voting has closed', ...before }, { status: 409 })
  // one vote per account: a second vote doesn't change the first
  const { error } = await db.from('match_poll_votes').upsert({ card_id: card, gender: g, user_id: userId, choice }, { onConflict: 'card_id,user_id', ignoreDuplicates: true })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(await state(db, g, card, userId))
}

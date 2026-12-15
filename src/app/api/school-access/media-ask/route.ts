// "Have you added info@matwhizzer.com as a MEDIA CONTACT on TrackWrestling yet?" (Kyle 2026-12-15). Asked of an account
// with school access when it comes to the site signed in, once a day, until it says Yes or has been asked 10 times.
// After a Yes: if the program has wrestled a dual since and it still isn't marked a media contact (School Contacts →
// Media contact, which Kyle ticks when results arrive by email), the next pop-up says the results never reached us.
// A program that has live scored a match with our score tool is never asked (Kyle 2026-12-15: "if they live score one
// match through our scoring app, stop showing them this"): its own coach, assistant or approved parent scored at least
// one bout of one of its duals.
// Kept on the account (user_metadata.media_ask): { n, last, yes_at, miss_n, miss_last }.
//   GET  → { show: null | 'ask' | 'missing', schools: [names], left }
//   POST { answer: 'yes' | 'no' } → saved
// Read from the browser; never cached.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { logAdmin } from '@/lib/adminLog'

export const dynamic = 'force-dynamic'
const NO_STORE = { 'Cache-Control': 'private, no-store' }
const MAX_ASKS = 10
type Ask = { n?: number; last?: string; yes_at?: string | null; miss_n?: number; miss_last?: string }
// the day in New Jersey
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
const none = () => NextResponse.json({ show: null }, { headers: NO_STORE })

/** this account's programs that aren't marked a media contact yet */
async function open(db: ReturnType<typeof createSupabaseAdmin>, userId: string) {
  const { data: acc } = await db.from('school_access').select('school_id, program').eq('user_id', userId)
  if (!acc?.length) return []
  const { data: mc } = await db.from('school_program_partners').select('school_id, program, media_contact').in('school_id', acc.map(a => a.school_id as number))
  const done = new Set((mc ?? []).filter(m => m.media_contact).map(m => `${m.school_id}:${m.program}`))
  const left = acc.filter(a => !done.has(`${a.school_id}:${a.program}`)).map(a => ({ school_id: a.school_id as number, program: a.program as 'M' | 'F' }))
  const out: typeof left = []
  for (const p of left) if (!(await hasLiveScored(db, p.school_id, p.program))) out.push(p)
  return out
}

/** has this program live scored a match itself? (a dual of its own, scored by one of its people, with a bout decided) */
async function hasLiveScored(db: ReturnType<typeof createSupabaseAdmin>, schoolId: number, program: 'M' | 'F') {
  const { data: duals } = await db.from('live_duals').select('card_id, scorer_id').eq('gender', program).or(`away_school_id.eq.${schoolId},home_school_id.eq.${schoolId}`).not('scorer_id', 'is', null).limit(500)
  if (!duals?.length) return false
  const [{ data: coaches }, { data: team }] = await Promise.all([
    db.from('school_access').select('user_id').eq('school_id', schoolId).eq('program', program),
    db.from('school_team_members').select('user_id').eq('school_id', schoolId).eq('program', program).eq('can_score', true),
  ])
  const ours = new Set([...(coaches ?? []), ...(team ?? [])].map(r => r.user_id as string))
  const cards = duals.filter(d => ours.has(d.scorer_id as string)).map(d => d.card_id as string)
  if (!cards.length) return false
  const { count } = await db.from('live_bouts').select('card_id', { count: 'exact', head: true }).in('card_id', cards).not('winner', 'is', null)
  return (count ?? 0) > 0
}

export async function GET() {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user) return none()
  // the "your account now has school access" pop-up goes first
  if (user.user_metadata?.school_access_welcome) return none()
  const db = createSupabaseAdmin()
  const progs = await open(db, user.id)
  if (!progs.length) return none()
  const a = (user.user_metadata?.media_ask ?? {}) as Ask
  const { data: sch } = await db.from('schools').select('id, display_name').in('id', progs.map(p => p.school_id))
  const name = new Map((sch ?? []).map(s => [s.id as number, s.display_name as string]))
  if (a.yes_at) {
    // said Yes: has any of these programs wrestled a dual since, with us still not a media contact?
    if (a.miss_last === today() || (a.miss_n ?? 0) >= MAX_ASKS) return none()
    const since = a.yes_at.slice(0, 10)
    const missed: string[] = []
    for (const p of progs) {
      // boys and girls duals are separate tables
      const duals = p.program === 'F' ? db.from('dual_meets_girls').select('id', { count: 'exact', head: true }) : db.from('dual_meets').select('id', { count: 'exact', head: true }).eq('gender', 'M')
      const { count } = await duals.gt('meet_date', since).lte('meet_date', today())
        .not('team1_score', 'is', null).or(`team1_school_id.eq.${p.school_id},team2_school_id.eq.${p.school_id}`)
      if ((count ?? 0) > 0) missed.push(`${name.get(p.school_id) ?? 'your school'} ${p.program === 'F' ? 'girls' : 'boys'}`)
    }
    if (!missed.length) return none()
    return NextResponse.json({ show: 'missing', schools: missed }, { headers: NO_STORE })
  }
  if (a.last === today() || (a.n ?? 0) >= MAX_ASKS) return none()
  return NextResponse.json({ show: 'ask', schools: progs.map(p => `${name.get(p.school_id) ?? 'your school'} ${p.program === 'F' ? 'girls' : 'boys'}`), left: MAX_ASKS - (a.n ?? 0) }, { headers: NO_STORE })
}

export async function POST(req: NextRequest) {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user) return NextResponse.json({ ok: true }, { headers: NO_STORE })
  const b = await req.json().catch(() => ({})) as { answer?: string }
  const yes = b.answer === 'yes'
  const db = createSupabaseAdmin()
  const { data: au } = await db.auth.admin.getUserById(user.id)
  const meta = au?.user?.user_metadata ?? {}
  const a = (meta.media_ask ?? {}) as Ask
  const next: Ask = a.yes_at
    // answering the "results never reached us" pop-up: Yes again starts the watch over from today; No goes back to asking
    ? { ...a, miss_n: (a.miss_n ?? 0) + 1, miss_last: today(), yes_at: yes ? new Date().toISOString() : null, last: today() }
    : { ...a, n: (a.n ?? 0) + 1, last: today(), yes_at: yes ? new Date().toISOString() : null }
  await db.auth.admin.updateUserById(user.id, { user_metadata: { ...meta, media_ask: next } })
  await logAdmin(db, { admin_email: user.email ?? null, action: 'media_contact_answer', entity_type: 'user', entity_id: user.id, details: { answer: yes ? 'yes' : 'no', after_missing: !!a.yes_at, asked: next.n ?? 0 } })
  return NextResponse.json({ ok: true }, { headers: NO_STORE })
}

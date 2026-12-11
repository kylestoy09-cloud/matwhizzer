// The signed-in account's messages (Kyle 2026-12-11, message center; src/lib/userMessages.ts). Read from the browser
// so public pages stay cached; never cached itself.
//   GET           → { signedIn, messages: [...] }  the messages for this account that it hasn't closed
//   POST { id }   → closes one (it doesn't pop up again)
// Not live yet: only admin accounts get messages until MESSAGES_LIVE.
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { MESSAGES_LIVE, levelOf, messageFor, type UserMessage } from '@/lib/userMessages'

export const dynamic = 'force-dynamic'
const NO_STORE = { 'Cache-Control': 'private, no-store' }

async function me() {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  return user
}

export async function GET() {
  const user = await me()
  if (!user) return NextResponse.json({ signedIn: false, messages: [] }, { headers: NO_STORE })
  const db = createSupabaseAdmin()
  const { data: app } = await db.from('app_users').select('role').eq('id', user.id).maybeSingle()
  const level = levelOf(app?.role)
  if (!MESSAGES_LIVE && level !== 'admin') return NextResponse.json({ signedIn: true, messages: [] }, { headers: NO_STORE })
  const [{ data: msgs, error }, { data: reads }, { data: u }, { data: team }] = await Promise.all([
    db.from('user_messages').select('*').eq('active', true).order('created_at'),
    db.from('user_message_reads').select('message_id').eq('user_id', user.id),
    db.from('users').select('followed_school_ids, primary_school_id').eq('id', user.id).maybeSingle(),
    db.from('school_team_members').select('school_id, program').eq('user_id', user.id).eq('status', 'approved'),
  ])
  // a coach's messages go to its school's followers, or only the fans it approved
  const follows = new Set<number>([...((u?.followed_school_ids ?? []) as number[]), ...(u?.primary_school_id ? [u.primary_school_id as number] : [])])
  const ties = { follows, team: new Set((team ?? []).map(t => `${t.school_id}:${t.program}`)) }
  if (error) return NextResponse.json({ signedIn: true, messages: [] }, { headers: NO_STORE })
  const seen = new Set((reads ?? []).map(r => r.message_id as number))
  const messages = ((msgs ?? []) as UserMessage[]).filter(m => !seen.has(m.id) && messageFor(m, user.id, level, ties))
    .map(m => ({ id: m.id, title: m.title, body: m.body, link_text: m.link_text, link_href: m.link_href }))
  return NextResponse.json({ signedIn: true, messages }, { headers: NO_STORE })
}

export async function POST(req: NextRequest) {
  const user = await me()
  if (!user) return NextResponse.json({ error: 'Sign in' }, { status: 401, headers: NO_STORE })
  const { id } = await req.json().catch(() => ({}))
  if (!Number.isInteger(id)) return NextResponse.json({ error: 'id is required' }, { status: 400, headers: NO_STORE })
  const { error } = await createSupabaseAdmin().from('user_message_reads').upsert({ message_id: id, user_id: user.id }, { onConflict: 'message_id,user_id' })
  if (error) return NextResponse.json({ error: error.message }, { status: 500, headers: NO_STORE })
  return NextResponse.json({ ok: true }, { headers: NO_STORE })
}

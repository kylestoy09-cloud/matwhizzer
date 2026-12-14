// The score tool's Help button (Kyle 2026-12-14: "a help button they can click to send us an explanation of any issues
// they have - this will show in the notifications"). A signed-in scorer's note becomes a Help Desk ticket; the admin
// notifications list it until it's resolved there.
//   POST { text, page, mode } → { ok }
import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'

export const dynamic = 'force-dynamic'
const SCORE_HELP_TAG = '[Score tool]'

export async function POST(req: NextRequest) {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in to send a note' }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  const text = String(b.text ?? '').trim().slice(0, 2000)
  if (text.length < 5) return NextResponse.json({ error: 'Tell us a little more' }, { status: 400 })
  const page = String(b.page ?? '').replace(/[^\w\-/[\]]/g, '').slice(0, 200)
  const mode = String(b.mode ?? '').replace(/[^a-z]/g, '').slice(0, 20)
  const db = createSupabaseAdmin()
  // at most 5 open notes an hour from one account
  const { count } = await db.from('help_desk_tickets').select('*', { count: 'exact', head: true }).eq('submitted_by_email', user.email ?? user.id).gte('created_at', new Date(Date.now() - 3600_000).toISOString())
  if ((count ?? 0) >= 5) return NextResponse.json({ error: 'You’ve sent several already. We’ll get to them.' }, { status: 429 })
  const { data: app } = await db.from('app_users').select('display_name').eq('id', user.id).maybeSingle()
  const { error } = await db.from('help_desk_tickets').insert({
    description: `${SCORE_HELP_TAG} ${text}\n\nPage: ${page || '—'} · Scoring with: ${mode || '—'}`,
    is_urgent: false, submitted_by_email: user.email ?? user.id, submitted_by_name: (app?.display_name as string | null) ?? null,
  })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

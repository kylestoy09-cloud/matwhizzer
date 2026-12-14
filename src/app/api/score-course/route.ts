// The "How to score" course (Kyle 2026-12-14: "they will have to sit through this entire mini course once before
// being allowed to score"). Kept on the account (user_metadata.score_course_done), like the scoring mode.
//   GET  → { signedIn, done, mustTake }     POST → marks it done for the signed-in account
import { NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { COURSE_REQUIRED } from '@/lib/scoreModes'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user) return NextResponse.json({ signedIn: false, done: false, mustTake: false })
  const done = !!user.user_metadata?.score_course_done
  let mustTake = false
  if (COURSE_REQUIRED && !done) {
    // Mat Whizzer admins score without it
    const { data: app } = await createSupabaseAdmin().from('app_users').select('role').eq('id', user.id).maybeSingle()
    mustTake = app?.role !== 'admin'
  }
  return NextResponse.json({ signedIn: true, done, mustTake })
}

export async function POST() {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user) return NextResponse.json({ ok: true, saved: false })   // not signed in: nothing to keep
  const db = createSupabaseAdmin()
  const { data: u, error: ge } = await db.auth.admin.getUserById(user.id)
  if (ge || !u.user) return NextResponse.json({ error: ge?.message ?? 'No account' }, { status: 500 })
  if (u.user.user_metadata?.score_course_done) return NextResponse.json({ ok: true, saved: true })
  const { error } = await db.auth.admin.updateUserById(user.id, { user_metadata: { ...(u.user.user_metadata ?? {}), score_course_done: new Date().toISOString() } })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true, saved: true })
}

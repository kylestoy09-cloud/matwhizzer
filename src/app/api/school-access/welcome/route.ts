// "Your account now has school access" (Kyle 2026-12-14): shown once, the next time a school account signs in, with a
// short demo of where the School Access Panel is in the menu. Marked when access is given (schoolAccessGranted).
//   GET  → { show, title, body, school }   school: this account has a school area (the menu item shows)
//   POST → seen (it doesn't show again)
// Read from the browser; never cached.
import { NextResponse } from 'next/server'
import { createSupabaseServer } from '@/lib/supabase/server'
import { createSupabaseAdmin } from '@/lib/supabase/service'
import { loadTemplate } from '@/lib/approvalMessages'

export const dynamic = 'force-dynamic'
const NO_STORE = { 'Cache-Control': 'private, no-store' }

export async function GET() {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user) return NextResponse.json({ show: false, school: false }, { headers: NO_STORE })
  const db = createSupabaseAdmin()
  const { data: acc } = await db.from('school_access').select('school_id').eq('user_id', user.id).limit(1)
  const school = !!acc?.length
  if (!school || !user.user_metadata?.school_access_welcome) return NextResponse.json({ show: false, school }, { headers: NO_STORE })
  const t = await loadTemplate(db, 'access_popup')
  return NextResponse.json({ show: true, school, title: t.subject, body: t.body }, { headers: NO_STORE })
}

export async function POST() {
  const { data: { user } } = await (await createSupabaseServer()).auth.getUser()
  if (!user) return NextResponse.json({ ok: true }, { headers: NO_STORE })
  const db = createSupabaseAdmin()
  const { data: au } = await db.auth.admin.getUserById(user.id)
  if (au?.user?.user_metadata?.school_access_welcome) await db.auth.admin.updateUserById(user.id, { user_metadata: { ...au.user.user_metadata, school_access_welcome: false } })
  return NextResponse.json({ ok: true }, { headers: NO_STORE })
}
